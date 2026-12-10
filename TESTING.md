# Testing & Verification Guide — Voice Authenticity Lab

This document describes the automated unit, integration, and ML microservice test suites included in the repository and how to run them.

---

## 1. Automated Test Suites

### A. Node.js Forensics, API, Security & Provider Integration Suite (`src/lib/forensics.test.ts`)
Run with:
```bash
npm test
```

This 14-test suite verifies:
1. **Signal Forensics Math**: RMS/peak dBFS, clipping ratio, SNR estimation, silence ratio, zero-crossing rate, spectral centroid/rolloff/flatness, and pitch stability on synthetic waveforms.
2. **Threshold & Score Semantics**: `likely_synthetic` ($\ge 0.60$), `likely_genuine` ($\le 0.40$), and `inconclusive` ($0.40 < s < 0.60$) classification boundaries.
3. **Supervised Evaluation Metrics**: Confusion matrix (`TP`, `FP`, `TN`, `FN`), Accuracy, Precision, Recall, F1-score, ROC-AUC, and Equal Error Rate (EER).
4. **End-to-End Local Inference (`self_hosted`)**: Real 16 kHz WAV synthesis $\rightarrow$ `POST /api/analyses` $\rightarrow$ local PyTorch Wav2Vec2 inference $\rightarrow$ persisted record $\rightarrow$ JSON/HTML report export $\rightarrow$ temporary file cleanup verification.
5. **Input Validation & Corrupted File Rejection**: Unsupported MIME types, empty buffers, and malformed headers rejected with HTTP `400` and zero fabricated results.
6. **Authentication & Cross-User Isolation (`401` / `403`)**: Unauthenticated requests rejected with `401`; User B attempting to read, export, explain, poll, or delete User A's analysis rejected with `403 Forbidden`.
7. **Idempotency & Duplicate Submission Protection**: Repeated submissions with the same idempotency key or concurrent payload deduplicate cleanly.
8. **Provider Switching & Safe Unconfigured Handling**: Verifies `DETECTOR_PROVIDER=disabled` and `DETECTOR_PROVIDER=resemble` without an API key return actionable `503` errors.
9. **Resemble Detect V2 Adapter Protocol**: Verifies `Authorization: Bearer` header injection, `zero_retention_mode=true`, asynchronous job polling (`GET /v2/detect/{uuid}`), string/array metric normalization, unknown label fallback (`music_only` $\rightarrow$ `inconclusive`), invalid token (`502`), and timeout (`504`) handling.
10. **Real-Time Live Monitoring Lifecycle**: Verifies `POST /api/live/sessions`, sequenced chunk evaluation (`POST /api/live/sessions/:id/chunks`), and `DELETE /api/live/sessions/:id`.

---

### B. Python FastAPI + PyTorch Wav2Vec2 Microservice Suite (`ml-service/tests/test_ml_service.py`)
Run with:
```bash
PYTHONPATH=ml-service ml-service/.venv/bin/pytest ml-service/tests/test_ml_service.py -v
# On Windows:
ml-service\.venv\Scripts\python.exe -m pytest ml-service\tests\test_ml_service.py -v
```

This 4-test suite verifies:
1. `/healthz` and `/readyz` readiness and model metadata (`Vansh180/deepfake-audio-wav2vec2`, revision `e1197e2063de`).
2. Real inference on valid 16 kHz mono WAV files (`POST /v1/predict`), verifying score bounds (`[0.0, 1.0]`) and window segmentation.
3. Rejection of empty or corrupted audio payloads (`400 Bad Request`).
4. Multi-window temporal segmentation on longer audio recordings.

---

## 2. Static Analysis & Production Build Checks

```bash
# TypeScript type-checking across frontend and server
npm run lint

# Production Vite build
npm run build
```
