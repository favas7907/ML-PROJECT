# Voice Authenticity Lab — Python ML Inference Service (`ml-service`)

This service provides genuine PyTorch + Hugging Face Transformers inference for audio deepfake and voice-cloning detection using [`Vansh180/deepfake-audio-wav2vec2`](https://huggingface.co/Vansh180/deepfake-audio-wav2vec2).

## Model Details & Output Semantics

- **Model Repository**: `Vansh180/deepfake-audio-wav2vec2`
- **Architecture**: `Wav2Vec2ForSequenceClassification` (`facebook/wav2vec2-base` fine-tuned on Balanced ASVspoof 2021 PA)
- **License**: MIT
- **Input Requirements**: 16,000 Hz mono float32 waveform, normalized per utterance via `Wav2Vec2FeatureExtractor`
- **Class Mapping**:
  - `0`: `real` (bona fide human speech)
  - `1`: `fake` (synthetic / spoofed / cloned speech)
- **Score Semantics**: Uncalibrated softmax score for class `1` (`fake`), ranging from `0.0` to `1.0`.
- **Classification Rules**:
  - `score >= MODEL_THRESHOLD` (default `0.60`) → `likely_synthetic`
  - `score <= MODEL_GENUINE_THRESHOLD` (default `0.40`) → `likely_genuine`
  - `MODEL_GENUINE_THRESHOLD < score < MODEL_THRESHOLD` or insufficient usable speech (< 0.60s or silent) → `inconclusive`

## Endpoints

- `GET /healthz`: Process liveness probe
- `GET /readyz`: Model initialization readiness probe
- `GET /v1/model`: Non-secret model metadata and preprocessing constraints
- `POST /v1/predict`: Whole-file and windowed segment-level audio authenticity inference
- `POST /v1/predict/chunks`: Multi-chunk sequence analysis for windowed microphone recording

## Local Execution

```bash
cd ml-service
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001
```

## Running Tests

```bash
PYTHONPATH=ml-service ml-service/.venv/bin/pytest ml-service/tests/test_ml_service.py -v
```

