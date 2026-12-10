from typing import List, Optional, Dict, Literal
from pydantic import BaseModel, Field


class SegmentResult(BaseModel):
    segment_index: int = Field(..., description="Zero-based index of the analyzed audio segment")
    start_seconds: float = Field(..., description="Start timestamp of the segment in seconds")
    end_seconds: float = Field(..., description="End timestamp of the segment in seconds")
    duration_seconds: float = Field(..., description="Duration of the segment in seconds")
    score: float = Field(..., description="Uncalibrated softmax score for the synthetic (fake) class [0.0, 1.0]")
    genuine_score: float = Field(..., description="Uncalibrated softmax score for the genuine (real) class [0.0, 1.0]")
    classification: Literal["likely_synthetic", "likely_genuine", "inconclusive"]
    rms_energy: float = Field(..., description="Root-mean-square amplitude of the segment")


class AudioFeaturesSummary(BaseModel):
    rms_energy: float
    peak_amplitude: float
    zero_crossing_rate: float
    spectral_centroid_hz: float
    spectral_rolloff_hz: float
    silence_ratio: float
    original_sample_rate_hz: int
    original_channels: int
    resampled_rate_hz: int
    waveform_peaks: List[float] = Field(default_factory=list, description="Downsampled envelope peaks for authentic visualization")


class PredictionResponse(BaseModel):
    analysis_id: str
    status: Literal["completed", "failed", "inconclusive"]
    classification: Literal["likely_synthetic", "likely_genuine", "inconclusive"]
    score: Optional[float] = Field(None, description="Uncalibrated softmax score for synthetic class (label 1 = fake)")
    genuine_score: Optional[float] = Field(None, description="Uncalibrated softmax score for genuine class (label 0 = real)")
    raw_logits: Optional[Dict[str, float]] = Field(None, description="Raw model output logits per class label")
    score_semantics: str
    threshold_synthetic: float
    threshold_genuine: float
    model_name: str
    model_version: str
    audio_duration_seconds: float
    sample_rate_hz: int
    processing_time_ms: float
    segments: List[SegmentResult] = Field(default_factory=list)
    acoustic_features: Optional[AudioFeaturesSummary] = None
    warnings: List[str] = Field(default_factory=list)
    error: Optional[str] = None


class ChunkPredictionResponse(BaseModel):
    session_id: str
    total_chunks: int
    overall_classification: Literal["likely_synthetic", "likely_genuine", "inconclusive"]
    mean_synthetic_score: Optional[float]
    model_name: str
    model_version: str
    total_processing_time_ms: float
    chunks: List[PredictionResponse]
    warnings: List[str] = Field(default_factory=list)


class ModelMetadataResponse(BaseModel):
    model_name: str
    model_version: str
    architecture: str
    base_model: str
    source_url: str
    license: str
    ready: bool
    device: str
    target_sample_rate_hz: int
    mono_required: bool
    normalization: str
    window_seconds: float
    threshold_synthetic: float
    threshold_genuine: float
    id2label: Dict[str, str]
    score_semantics: str
    supported_formats: List[str]
    max_file_size_mb: float
    max_duration_seconds: float
    initialization_error: Optional[str] = None
