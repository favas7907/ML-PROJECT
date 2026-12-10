import os
import time
import uuid
import tempfile
from contextlib import asynccontextmanager
from typing import List, Optional
from fastapi import FastAPI, File, UploadFile, Form, Header, HTTPException, status
from fastapi.responses import JSONResponse

from audio_preprocessing import (
    load_and_preprocess_audio,
    AudioValidationError,
    SUPPORTED_EXTENSIONS,
    TARGET_SAMPLE_RATE,
)
from model_loader import detector_adapter
from inference import run_audio_inference, SCORE_SEMANTICS, classify_score
from schemas import (
    PredictionResponse,
    ChunkPredictionResponse,
    ModelMetadataResponse,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize the HuggingFace Wav2Vec2 detector on startup
    detector_adapter.load()
    yield


app = FastAPI(
    title="Voice Authenticity Lab — ML Inference Service",
    description="Dedicated PyTorch + Hugging Face Transformers inference service for audio deepfake detection.",
    version="1.0.0",
    lifespan=lifespan,
)


def _verify_api_key(x_api_key: Optional[str], authorization: Optional[str] = None) -> None:
    expected = (
        os.getenv("SELF_HOSTED_DETECTOR_API_KEY", "").strip()
        or os.getenv("VOICE_DETECTOR_API_KEY", "").strip()
    )
    if expected and expected not in ("OPTIONAL_DETECTOR_API_KEY", "OPTIONAL_SELF_HOSTED_API_KEY"):
        bearer_key = ""
        if authorization and authorization.lower().startswith("bearer "):
            bearer_key = authorization[7:].strip()
        supplied = (x_api_key or bearer_key or "").strip()
        if not supplied or supplied != expected:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing API key for self-hosted ML inference service.",
            )


@app.get("/health")
@app.get("/healthz")
async def healthz():
    """Check whether the service process is running."""
    return {
        "status": "ok",
        "service": "voice-authenticity-ml-service",
        "ready": detector_adapter.ready,
        "model_name": detector_adapter.model_id,
        "model_version": detector_adapter.model_version,
        "device": detector_adapter.device,
        "timestamp": time.time(),
    }


@app.get("/ready")
@app.get("/readyz")
async def readyz():
    """Check whether the configured detector is initialized and ready for inference."""
    if not detector_adapter.ready:
        # Attempt lazy load if not initialized yet
        detector_adapter.load()

    if not detector_adapter.ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "ready": False,
                "model_name": detector_adapter.model_id,
                "model_version": detector_adapter.model_version,
                "error": detector_adapter.initialization_error or "Model not initialized",
            },
        )
    return {
        "ready": True,
        "model_name": detector_adapter.model_id,
        "model_version": detector_adapter.model_version,
        "device": detector_adapter.device,
    }


@app.get("/model-info", response_model=ModelMetadataResponse)
@app.get("/v1/model", response_model=ModelMetadataResponse)
async def get_model_metadata(
    x_api_key: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Return non-secret model metadata and supported input requirements."""
    _verify_api_key(x_api_key, authorization)
    max_mb = float(os.getenv("MAX_AUDIO_FILE_MB", "25"))
    max_dur = float(os.getenv("MAX_AUDIO_DURATION_SECONDS", "300"))
    win_sec = float(os.getenv("MODEL_WINDOW_SECONDS", "4.0"))
    thresh_syn = float(os.getenv("MODEL_THRESHOLD", "0.60"))
    thresh_gen = float(os.getenv("MODEL_GENUINE_THRESHOLD", "0.40"))

    return ModelMetadataResponse(
        model_name=detector_adapter.model_id,
        model_version=detector_adapter.model_version,
        architecture="Wav2Vec2ForSequenceClassification (7-layer CNN feature encoder + 12-layer Transformer + sequence classification head)",
        base_model="facebook/wav2vec2-base (fine-tuned on Balanced ASVspoof 2021 PA)",
        source_url="https://huggingface.co/Vansh180/deepfake-audio-wav2vec2",
        license="MIT",
        ready=detector_adapter.ready,
        device=detector_adapter.device,
        target_sample_rate_hz=TARGET_SAMPLE_RATE,
        mono_required=True,
        normalization="Zero-mean unit-variance per-utterance normalization via Wav2Vec2FeatureExtractor",
        window_seconds=win_sec,
        threshold_synthetic=thresh_syn,
        threshold_genuine=thresh_gen,
        id2label={str(k): v for k, v in detector_adapter.id2label.items()},
        score_semantics=SCORE_SEMANTICS,
        supported_formats=sorted([ext.lstrip(".").upper() for ext in SUPPORTED_EXTENSIONS]),
        max_file_size_mb=max_mb,
        max_duration_seconds=max_dur,
        initialization_error=detector_adapter.initialization_error,
    )


@app.post("/api/v1/analyze", response_model=PredictionResponse)
@app.post("/analyze/file", response_model=PredictionResponse)
@app.post("/analyze/chunk", response_model=PredictionResponse)
@app.post("/v1/predict", response_model=PredictionResponse)
async def predict_audio(
    file: UploadFile = File(...),
    analysis_id: Optional[str] = Form(default=None),
    x_api_key: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Accept a validated audio file and return genuine model output."""
    _verify_api_key(x_api_key, authorization)

    if not detector_adapter.ready and not detector_adapter.load():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Detector model is not ready: {detector_adapter.initialization_error}",
        )

    orig_filename = file.filename or "upload.wav"
    _, ext = os.path.splitext(orig_filename.lower())
    if not ext or ext not in SUPPORTED_EXTENSIONS:
        ext = ".wav"

    fd, tmp_path = tempfile.mkstemp(suffix=ext, prefix="val_audio_")
    os.close(fd)

    try:
        content = await file.read()
        with open(tmp_path, "wb") as f:
            f.write(content)

        max_mb = float(os.getenv("MAX_AUDIO_FILE_MB", "25"))
        max_dur = float(os.getenv("MAX_AUDIO_DURATION_SECONDS", "300"))

        preprocessed = load_and_preprocess_audio(
            tmp_path,
            max_file_size_mb=max_mb,
            max_duration_seconds=max_dur,
        )
        result = run_audio_inference(
            preprocessed,
            adapter=detector_adapter,
            analysis_id=analysis_id,
        )
        return result
    except AudioValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Inference execution failed: {type(exc).__name__}: {str(exc)}",
        )
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


@app.post("/v1/predict/chunks", response_model=ChunkPredictionResponse)
async def predict_audio_chunks(
    files: List[UploadFile] = File(...),
    session_id: Optional[str] = Form(default=None),
    x_api_key: Optional[str] = Header(default=None),
):
    """Analyze multiple sequential audio chunks using the configured Wav2Vec2 detector."""
    _verify_api_key(x_api_key)

    if not detector_adapter.ready and not detector_adapter.load():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Detector model is not ready: {detector_adapter.initialization_error}",
        )

    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one audio chunk file is required.",
        )

    start_time = time.perf_counter()
    sess_id = session_id or f"live-{uuid.uuid4().hex[:10]}"
    chunk_results: List[PredictionResponse] = []
    warnings: List[str] = []

    max_mb = float(os.getenv("MAX_AUDIO_FILE_MB", "25"))
    max_dur = float(os.getenv("MAX_AUDIO_DURATION_SECONDS", "300"))

    for idx, upload in enumerate(files):
        orig_filename = upload.filename or f"chunk_{idx}.wav"
        _, ext = os.path.splitext(orig_filename.lower())
        if not ext or ext not in SUPPORTED_EXTENSIONS:
            ext = ".wav"

        fd, tmp_path = tempfile.mkstemp(suffix=ext, prefix=f"val_chunk_{idx}_")
        os.close(fd)
        try:
            content = await upload.read()
            with open(tmp_path, "wb") as f:
                f.write(content)
            preprocessed = load_and_preprocess_audio(
                tmp_path,
                max_file_size_mb=max_mb,
                max_duration_seconds=max_dur,
            )
            res = run_audio_inference(
                preprocessed,
                adapter=detector_adapter,
                analysis_id=f"{sess_id}-c{idx}",
            )
            chunk_results.append(res)
        except AudioValidationError as exc:
            warnings.append(f"Chunk {idx} rejected: {str(exc)}")
        finally:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    if not chunk_results:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No valid audio chunks could be decoded.",
        )

    valid_scores = [c.score for c in chunk_results if c.score is not None]
    thresh_syn = float(os.getenv("MODEL_THRESHOLD", "0.60"))
    thresh_gen = float(os.getenv("MODEL_GENUINE_THRESHOLD", "0.40"))

    if valid_scores:
        mean_score = round(float(sum(valid_scores) / len(valid_scores)), 4)
        overall_class = classify_score(mean_score, thresh_syn, thresh_gen, is_usable_signal=True)
    else:
        mean_score = None
        overall_class = "inconclusive"

    total_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    return ChunkPredictionResponse(
        session_id=sess_id,
        total_chunks=len(chunk_results),
        overall_classification=overall_class,
        mean_synthetic_score=mean_score,
        model_name=detector_adapter.model_id,
        model_version=detector_adapter.model_version,
        total_processing_time_ms=total_ms,
        chunks=chunk_results,
        warnings=warnings,
    )
