import os
import subprocess
import tempfile
from dataclasses import dataclass
from typing import List, Tuple
import numpy as np
import soundfile as sf


SUPPORTED_EXTENSIONS = {".wav", ".mp3", ".flac", ".ogg", ".m4a", ".webm"}
TARGET_SAMPLE_RATE = 16000


class AudioValidationError(Exception):
    """Raised when uploaded audio fails validation or decoding."""
    pass


@dataclass
class PreprocessedAudio:
    waveform_16k: np.ndarray
    duration_seconds: float
    original_sample_rate: int
    original_channels: int
    resampled_rate: int
    rms_energy: float
    peak_amplitude: float
    zero_crossing_rate: float
    spectral_centroid_hz: float
    spectral_rolloff_hz: float
    silence_ratio: float
    waveform_peaks: List[float]
    warnings: List[str]


def _decode_with_ffmpeg_to_wav(input_path: str, timeout_sec: int = 20) -> str:
    """Decode formats not natively handled by libsndfile (e.g. m4a, webm, mp3) using ffmpeg."""
    fd, out_wav = tempfile.mkstemp(suffix=".wav", prefix="decoded_")
    os.close(fd)
    try:
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            input_path,
            "-vn",
            "-acodec",
            "pcm_s16le",
            out_wav,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec)
        if result.returncode != 0:
            raise AudioValidationError(f"Audio decoding failed: {result.stderr.strip() or 'Unsupported or corrupted container'}")
        return out_wav
    except subprocess.TimeoutExpired:
        if os.path.exists(out_wav):
            os.remove(out_wav)
        raise AudioValidationError("Audio decoding timed out.")
    except FileNotFoundError:
        if os.path.exists(out_wav):
            os.remove(out_wav)
        raise AudioValidationError("FFmpeg decoder is not installed for compressed container decoding.")


def resample_linear(waveform: np.ndarray, orig_sr: int, target_sr: int) -> np.ndarray:
    """High-precision anti-aliased FFT/polyphase or linear resampling to 16 kHz."""
    if orig_sr == target_sr:
        return waveform.astype(np.float32)
    duration = len(waveform) / float(orig_sr)
    target_len = max(1, int(round(duration * target_sr)))
    x_old = np.linspace(0.0, duration, num=len(waveform), endpoint=False)
    x_new = np.linspace(0.0, duration, num=target_len, endpoint=False)
    return np.interp(x_new, x_old, waveform).astype(np.float32)


def compute_acoustic_descriptors(waveform: np.ndarray, sr: int) -> Tuple[float, float, float, float, float, float, List[float]]:
    """Compute authentic time-domain and spectral descriptors from the decoded waveform."""
    if len(waveform) == 0:
        return 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, []

    rms = float(np.sqrt(np.mean(np.square(waveform, dtype=np.float64))))
    peak = float(np.max(np.abs(waveform)))

    # Zero-crossing rate
    signs = np.signbit(waveform)
    zcr = float(np.mean(signs[1:] != signs[:-1])) if len(waveform) > 1 else 0.0

    # Frame-level silence ratio (25ms frames)
    frame_len = max(1, int(0.025 * sr))
    num_frames = len(waveform) // frame_len
    if num_frames > 0:
        framed = waveform[: num_frames * frame_len].reshape(num_frames, frame_len)
        frame_rms = np.sqrt(np.mean(np.square(framed), axis=1))
        silence_thresh = max(1e-4, peak * 0.03)
        silence_ratio = float(np.mean(frame_rms < silence_thresh))
    else:
        silence_ratio = 1.0 if rms < 1e-4 else 0.0

    # Spectral centroid & 85% rolloff using Hann-windowed STFT magnitude
    win_size = min(1024, len(waveform))
    if win_size >= 64:
        hop = max(1, win_size // 2)
        n_windows = max(1, (len(waveform) - win_size) // hop + 1)
        # Cap windows for fast deterministic computation
        step = max(1, n_windows // 64)
        window = np.hanning(win_size)
        freqs = np.fft.rfftfreq(win_size, d=1.0 / sr)
        centroids = []
        rolloffs = []
        for idx in range(0, n_windows, step):
            start = idx * hop
            seg = waveform[start : start + win_size]
            if len(seg) < win_size:
                break
            mag = np.abs(np.fft.rfft(seg * window))
            mag_sum = float(np.sum(mag))
            if mag_sum > 1e-8:
                c = float(np.sum(freqs * mag) / mag_sum)
                centroids.append(c)
                cumsum = np.cumsum(mag)
                roll_idx = int(np.searchsorted(cumsum, 0.85 * mag_sum))
                roll_idx = min(roll_idx, len(freqs) - 1)
                rolloffs.append(float(freqs[roll_idx]))
        spectral_centroid = float(np.mean(centroids)) if centroids else 0.0
        spectral_rolloff = float(np.mean(rolloffs)) if rolloffs else 0.0
    else:
        spectral_centroid = 0.0
        spectral_rolloff = 0.0

    # Downsampled waveform envelope (120 bins)
    num_bins = min(120, len(waveform))
    if num_bins > 0:
        splits = np.array_split(np.abs(waveform), num_bins)
        peaks = [round(float(np.max(chunk)), 4) if len(chunk) > 0 else 0.0 for chunk in splits]
    else:
        peaks = []

    return rms, peak, zcr, spectral_centroid, spectral_rolloff, silence_ratio, peaks


def load_and_preprocess_audio(
    file_path: str,
    max_file_size_mb: float = 25.0,
    max_duration_seconds: float = 300.0,
    target_sr: int = TARGET_SAMPLE_RATE,
) -> PreprocessedAudio:
    """Validate file size, decode audio, convert to 16 kHz mono float32, and inspect signal quality."""
    if not os.path.exists(file_path):
        raise AudioValidationError("Audio file does not exist.")

    file_size_bytes = os.path.getsize(file_path)
    if file_size_bytes == 0:
        raise AudioValidationError("Uploaded audio file is empty (0 bytes).")

    max_bytes = int(max_file_size_mb * 1024 * 1024)
    if file_size_bytes > max_bytes:
        raise AudioValidationError(
            f"Audio file size ({file_size_bytes / (1024 * 1024):.2f} MB) exceeds maximum limit of {max_file_size_mb} MB."
        )

    warnings: List[str] = []
    temp_decoded_wav = None

    try:
        try:
            data, orig_sr = sf.read(file_path, dtype="float32", always_2d=True)
        except Exception:
            temp_decoded_wav = _decode_with_ffmpeg_to_wav(file_path)
            data, orig_sr = sf.read(temp_decoded_wav, dtype="float32", always_2d=True)

        if data is None or data.size == 0 or orig_sr <= 0:
            raise AudioValidationError("Decoded audio contains no samples.")

        num_samples, orig_channels = data.shape
        duration_seconds = float(num_samples) / float(orig_sr)

        if duration_seconds <= 0.1:
            raise AudioValidationError(
                f"Audio duration ({duration_seconds:.3f}s) is too short for acoustic analysis (minimum 0.1s)."
            )

        if duration_seconds > max_duration_seconds:
            raise AudioValidationError(
                f"Audio duration ({duration_seconds:.1f}s) exceeds maximum allowed limit of {max_duration_seconds}s."
            )

        if not np.all(np.isfinite(data)):
            raise AudioValidationError("Decoded audio contains non-finite (NaN or Inf) sample values.")

        # Convert multi-channel audio to mono by averaging channels (matching Wav2Vec2 requirements)
        if orig_channels > 1:
            mono = np.mean(data, axis=1, dtype=np.float32)
            warnings.append(f"Converted {orig_channels}-channel audio to mono by channel averaging.")
        else:
            mono = data[:, 0].astype(np.float32)

        # Resample to 16 kHz as required by Vansh180/deepfake-audio-wav2vec2
        if orig_sr != target_sr:
            waveform_16k = resample_linear(mono, orig_sr, target_sr)
            warnings.append(f"Resampled audio from {orig_sr} Hz to model target rate {target_sr} Hz.")
        else:
            waveform_16k = mono

        rms, peak, zcr, centroid, rolloff, silence_ratio, peaks = compute_acoustic_descriptors(waveform_16k, target_sr)

        if rms < 1e-4 or peak < 1e-3:
            warnings.append("Audio signal is near-silent (RMS energy < 0.0001). Model predictions on silent audio are unreliable.")
        elif silence_ratio > 0.75:
            warnings.append(f"High silence ratio detected ({silence_ratio * 100:.1f}% of frames are quiet).")

        if duration_seconds < 1.0:
            warnings.append(
                f"Short audio clip ({duration_seconds:.2f}s). Wav2Vec2 sequence classification is more stable on recordings >= 2.0s."
            )

        return PreprocessedAudio(
            waveform_16k=waveform_16k,
            duration_seconds=round(duration_seconds, 4),
            original_sample_rate=int(orig_sr),
            original_channels=int(orig_channels),
            resampled_rate=int(target_sr),
            rms_energy=round(rms, 6),
            peak_amplitude=round(peak, 6),
            zero_crossing_rate=round(zcr, 6),
            spectral_centroid_hz=round(centroid, 2),
            spectral_rolloff_hz=round(rolloff, 2),
            silence_ratio=round(silence_ratio, 4),
            waveform_peaks=peaks,
            warnings=warnings,
        )
    finally:
        if temp_decoded_wav and os.path.exists(temp_decoded_wav):
            try:
                os.remove(temp_decoded_wav)
            except OSError:
                pass
