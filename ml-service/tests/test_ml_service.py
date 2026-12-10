import os
import tempfile
import numpy as np
import soundfile as sf
import pytest
from fastapi.testclient import TestClient

from audio_preprocessing import (
    load_and_preprocess_audio,
    AudioValidationError,
    TARGET_SAMPLE_RATE,
)
from inference import classify_score
from main import app


def _create_sine_wav(duration_sec: float = 2.5, sr: int = 16000, amplitude: float = 0.25, channels: int = 1) -> str:
    fd, path = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    t = np.linspace(0, duration_sec, int(sr * duration_sec), endpoint=False)
    wave = (amplitude * np.sin(2 * np.pi * 220.0 * t) + 0.1 * amplitude * np.sin(2 * np.pi * 440.0 * t)).astype(np.float32)
    if channels > 1:
        wave = np.stack([wave] * channels, axis=1)
    sf.write(path, wave, sr)
    return path


def test_audio_validation_rejects_empty_file():
    fd, path = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        with pytest.raises(AudioValidationError, match="empty"):
            load_and_preprocess_audio(path)
    finally:
        if os.path.exists(path):
            os.remove(path)


def test_audio_preprocessing_resamples_and_mono_converts():
    path = _create_sine_wav(duration_sec=2.0, sr=44100, amplitude=0.3, channels=2)
    try:
        pre = load_and_preprocess_audio(path)
        assert pre.original_sample_rate == 44100
        assert pre.original_channels == 2
        assert pre.resampled_rate == TARGET_SAMPLE_RATE
        assert abs(pre.duration_seconds - 2.0) < 0.05
        assert len(pre.waveform_16k) == TARGET_SAMPLE_RATE * 2
        assert pre.rms_energy > 0.05
        assert any("Converted 2-channel" in w for w in pre.warnings)
        assert any("Resampled audio" in w for w in pre.warnings)
    finally:
        if os.path.exists(path):
            os.remove(path)


def test_threshold_classification_logic():
    assert classify_score(0.78, 0.60, 0.40, is_usable_signal=True) == "likely_synthetic"
    assert classify_score(0.21, 0.60, 0.40, is_usable_signal=True) == "likely_genuine"
    assert classify_score(0.51, 0.60, 0.40, is_usable_signal=True) == "inconclusive"
    assert classify_score(0.95, 0.60, 0.40, is_usable_signal=False) == "inconclusive"


def test_health_and_predict_endpoints():
    with TestClient(app) as client:
        h = client.get("/healthz")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        r = client.get("/readyz")
        assert r.status_code == 200
        assert r.json()["ready"] is True

        m = client.get("/v1/model")
        assert m.status_code == 200
        assert m.json()["model_name"] == "Vansh180/deepfake-audio-wav2vec2"

        wav_path = _create_sine_wav(duration_sec=2.5, sr=16000, amplitude=0.25)
        try:
            with open(wav_path, "rb") as f:
                resp = client.post(
                    "/v1/predict",
                    files={"file": ("test_sample.wav", f, "audio/wav")},
                )
            assert resp.status_code == 200
            data = resp.json()
            assert data["classification"] in ("likely_synthetic", "likely_genuine", "inconclusive")
            assert data["score"] is not None
            assert 0.0 <= data["score"] <= 1.0
            assert data["model_name"] == "Vansh180/deepfake-audio-wav2vec2"
            assert len(data["segments"]) >= 1
        finally:
            if os.path.exists(wav_path):
                os.remove(wav_path)
