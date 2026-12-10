import os
import time
import uuid
from typing import List, Tuple, Dict, Literal
import numpy as np
import torch

from audio_preprocessing import PreprocessedAudio, TARGET_SAMPLE_RATE
from model_loader import detector_adapter, DetectorModelAdapter
from schemas import PredictionResponse, SegmentResult, AudioFeaturesSummary


SCORE_SEMANTICS = (
    "Uncalibrated softmax posterior score for class 1 ('fake' / synthetic speech) "
    "from Wav2Vec2ForSequenceClassification logits. Class 0 represents 'real' (bona fide) speech."
)


def classify_score(
    synthetic_score: float,
    threshold_synthetic: float,
    threshold_genuine: float,
    is_usable_signal: bool = True,
) -> Literal["likely_synthetic", "likely_genuine", "inconclusive"]:
    """Map synthetic class score to classification contract with explicit uncertainty zone."""
    if not is_usable_signal:
        return "inconclusive"
    if synthetic_score >= threshold_synthetic:
        return "likely_synthetic"
    if synthetic_score <= threshold_genuine:
        return "likely_genuine"
    return "inconclusive"


def _run_forward_pass(
    adapter: DetectorModelAdapter,
    waveform_16k: np.ndarray,
) -> Tuple[float, float, Dict[str, float]]:
    """Run actual Wav2Vec2FeatureExtractor + Wav2Vec2ForSequenceClassification forward pass."""
    if not adapter.ready or adapter.model is None or adapter.feature_extractor is None:
        raise RuntimeError(
            f"Detector model is not ready: {adapter.initialization_error or 'Model not initialized'}"
        )

    inputs = adapter.feature_extractor(
        waveform_16k,
        sampling_rate=TARGET_SAMPLE_RATE,
        return_tensors="pt",
        padding=True,
    )
    inputs = {k: v.to(adapter.device) for k, v in inputs.items()}

    with torch.no_grad():
        outputs = adapter.model(**inputs)
        logits = outputs.logits[0].detach().cpu()
        probs = torch.softmax(logits, dim=-1)

    # Verify label mapping from config: {0: "real", 1: "fake"}
    fake_idx = 1
    real_idx = 0
    for idx, label in adapter.id2label.items():
        lbl_lower = label.lower()
        if "fake" in lbl_lower or "spoof" in lbl_lower:
            fake_idx = idx
        elif "real" in lbl_lower or "bonafide" in lbl_lower or "genuine" in lbl_lower:
            real_idx = idx

    p_fake = float(probs[fake_idx].item())
    p_real = float(probs[real_idx].item())
    raw_logits = {
        adapter.id2label.get(real_idx, "real"): round(float(logits[real_idx].item()), 6),
        adapter.id2label.get(fake_idx, "fake"): round(float(logits[fake_idx].item()), 6),
    }
    return p_fake, p_real, raw_logits


def run_audio_inference(
    preprocessed: PreprocessedAudio,
    adapter: DetectorModelAdapter = detector_adapter,
    analysis_id: str | None = None,
) -> PredictionResponse:
    """Execute whole-file and windowed segment-level inference on validated 16 kHz audio."""
    start_time = time.perf_counter()
    req_id = analysis_id or f"val-{uuid.uuid4().hex[:12]}"

    threshold_synthetic = float(os.getenv("MODEL_THRESHOLD", "0.60"))
    threshold_genuine = float(os.getenv("MODEL_GENUINE_THRESHOLD", "0.40"))
    window_seconds = float(os.getenv("MODEL_WINDOW_SECONDS", "4.0"))

    warnings = list(preprocessed.warnings)

    # Check if signal has enough usable energy and duration
    usable_duration = preprocessed.duration_seconds * (1.0 - preprocessed.silence_ratio)
    is_silent = preprocessed.rms_energy < 1e-4 or preprocessed.peak_amplitude < 1e-3
    is_too_short_for_reliable_decision = preprocessed.duration_seconds < 0.6 or usable_duration < 0.35

    features_summary = AudioFeaturesSummary(
        rms_energy=preprocessed.rms_energy,
        peak_amplitude=preprocessed.peak_amplitude,
        zero_crossing_rate=preprocessed.zero_crossing_rate,
        spectral_centroid_hz=preprocessed.spectral_centroid_hz,
        spectral_rolloff_hz=preprocessed.spectral_rolloff_hz,
        silence_ratio=preprocessed.silence_ratio,
        original_sample_rate_hz=preprocessed.original_sample_rate,
        original_channels=preprocessed.original_channels,
        resampled_rate_hz=preprocessed.resampled_rate,
        waveform_peaks=preprocessed.waveform_peaks,
    )

    if is_silent:
        elapsed_ms = (time.perf_counter() - start_time) * 1000.0
        return PredictionResponse(
            analysis_id=req_id,
            status="inconclusive",
            classification="inconclusive",
            score=None,
            genuine_score=None,
            raw_logits=None,
            score_semantics=SCORE_SEMANTICS,
            threshold_synthetic=threshold_synthetic,
            threshold_genuine=threshold_genuine,
            model_name=adapter.model_id,
            model_version=adapter.model_version,
            audio_duration_seconds=preprocessed.duration_seconds,
            sample_rate_hz=preprocessed.resampled_rate,
            processing_time_ms=round(elapsed_ms, 2),
            segments=[],
            acoustic_features=features_summary,
            warnings=warnings,
            error=None,
        )

    # Execute whole-file inference (capped at 30s per pass to bound memory, using segments for longer files)
    max_whole_samples = int(30.0 * TARGET_SAMPLE_RATE)
    whole_waveform = preprocessed.waveform_16k[:max_whole_samples]
    p_fake, p_real, raw_logits = _run_forward_pass(adapter, whole_waveform)

    # Execute segment-level inference across windows when audio >= 1.5s
    segments: List[SegmentResult] = []
    window_samples = max(int(1.0 * TARGET_SAMPLE_RATE), int(window_seconds * TARGET_SAMPLE_RATE))
    total_samples = len(preprocessed.waveform_16k)

    if total_samples > window_samples:
        seg_idx = 0
        for start_sample in range(0, total_samples, window_samples):
            end_sample = min(total_samples, start_sample + window_samples)
            seg_wave = preprocessed.waveform_16k[start_sample:end_sample]
            seg_dur = len(seg_wave) / float(TARGET_SAMPLE_RATE)
            # Only run segment inference if segment is at least 0.75s
            if seg_dur < 0.75:
                continue
            seg_rms = float(np.sqrt(np.mean(np.square(seg_wave, dtype=np.float64))))
            seg_usable = seg_rms >= 1e-4
            if seg_usable:
                s_fake, s_real, _ = _run_forward_pass(adapter, seg_wave)
            else:
                s_fake, s_real = 0.5, 0.5
            seg_class = classify_score(s_fake, threshold_synthetic, threshold_genuine, is_usable_signal=seg_usable)
            segments.append(
                SegmentResult(
                    segment_index=seg_idx,
                    start_seconds=round(start_sample / float(TARGET_SAMPLE_RATE), 2),
                    end_seconds=round(end_sample / float(TARGET_SAMPLE_RATE), 2),
                    duration_seconds=round(seg_dur, 2),
                    score=round(s_fake, 4),
                    genuine_score=round(s_real, 4),
                    classification=seg_class,
                    rms_energy=round(seg_rms, 6),
                )
            )
            seg_idx += 1
    else:
        segments.append(
            SegmentResult(
                segment_index=0,
                start_seconds=0.0,
                end_seconds=round(preprocessed.duration_seconds, 2),
                duration_seconds=round(preprocessed.duration_seconds, 2),
                score=round(p_fake, 4),
                genuine_score=round(p_real, 4),
                classification=classify_score(
                    p_fake,
                    threshold_synthetic,
                    threshold_genuine,
                    is_usable_signal=not is_too_short_for_reliable_decision,
                ),
                rms_energy=preprocessed.rms_energy,
            )
        )

    if is_too_short_for_reliable_decision:
        warnings.append(
            "Usable speech duration is below 0.60s; classification is marked Inconclusive due to insufficient temporal context."
        )

    overall_classification = classify_score(
        p_fake,
        threshold_synthetic,
        threshold_genuine,
        is_usable_signal=not is_too_short_for_reliable_decision,
    )

    if overall_classification == "inconclusive" and not is_too_short_for_reliable_decision:
        warnings.append(
            f"Model score ({p_fake:.4f}) falls within the inconclusive uncertainty interval ({threshold_genuine:.2f} to {threshold_synthetic:.2f})."
        )

    elapsed_ms = (time.perf_counter() - start_time) * 1000.0
    status_val: Literal["completed", "inconclusive"] = (
        "inconclusive" if overall_classification == "inconclusive" else "completed"
    )

    return PredictionResponse(
        analysis_id=req_id,
        status=status_val,
        classification=overall_classification,
        score=round(p_fake, 4),
        genuine_score=round(p_real, 4),
        raw_logits=raw_logits,
        score_semantics=SCORE_SEMANTICS,
        threshold_synthetic=threshold_synthetic,
        threshold_genuine=threshold_genuine,
        model_name=adapter.model_id,
        model_version=adapter.model_version,
        audio_duration_seconds=preprocessed.duration_seconds,
        sample_rate_hz=preprocessed.resampled_rate,
        processing_time_ms=round(elapsed_ms, 2),
        segments=segments,
        acoustic_features=features_summary,
        warnings=warnings,
        error=None,
    )
