# API Documentation — Voice Authenticity Lab

All backend routes are served by `server.ts` on port `3000` under `/api/*`. Protected routes require a valid `Authorization: Bearer <Firebase_ID_Token>` header and enforce strict per-user (`uid`) ownership.

---

## 1. Public Health & Detector Status Endpoints

### `GET /api/health`
Returns operational readiness of the Express server, FFmpeg decoder, active detector provider, and temporary scratch directory.

- **Authentication**: None
- **Response (`200 OK`)**:
```json
{
  "status": "ok",
  "service": "voice-authenticity-lab-api",
  "provider": "self_hosted",
  "detector_ready": true,
  "ffmpeg_available": true
}
```

### `GET /api/detector/status`
Returns the active detector configuration, model checkpoint identity, decision thresholds, and real-time capability status.

- **Authentication**: None
- **Response (`200 OK`)**:
```json
{
  "ready": true,
  "service_reachable": true,
  "provider": "self_hosted",
  "model_name": "Vansh180/deepfake-audio-wav2vec2",
  "model_version": "e1197e2063de",
  "architecture": "Wav2Vec2ForSequenceClassification (16 kHz Mono)",
  "sample_rate_hz": 16000,
  "window_duration_seconds": 4.0,
  "thresholds": {
    "likely_synthetic_min": 0.6,
    "likely_genuine_max": 0.4
  },
  "streaming_supported": false,
  "live_chunk_Make_supported": true
}
```

---

## 2. Protected Audio Analysis Endpoints

### `POST /api/analyses`
Validates an uploaded or recorded audio file, normalizes it via FFmpeg to 16,000 Hz mono PCM WAV in ephemeral storage, invokes the configured detection provider (`self_hosted` or `resemble`), extracts STFT spectral and acoustic features, unlinks temporary files, and saves the metadata record under the authenticated user's UID.

- **Authentication**: `Authorization: Bearer <token>` (Required)
- **Content-Type**: `multipart/form-data`
- **Form Fields**:
  - `audio` (or `file`): Binary audio file (`WAV`, `MP3`, `FLAC`, `OGG`, `M4A`, `WebM`, `AAC`; max 25 MB, duration 0.5s–300s).
  - `source_type` *(optional)*: `"uploaded_file"` or `"microphone_recording"`.
  - `idempotency_key` *(optional)*: Client-generated key or SHA-256 deduplication key to prevent duplicate jobs.
- **Responses**:
  - `200 OK`: Returns `{ "record": AnalysisRecord, "status": "completed" }`.
  - `400 Bad Request`: Unsupported MIME/extension, empty file, corrupted audio stream, or duration out of range.
  - `401 Unauthorized`: Missing or invalid Bearer token.
  - `502 Bad Gateway`: Upstream inference provider error.
  - `503 Service Unavailable`: Detector provider disabled or missing `RESEMBLE_API_KEY`.
  - `504 Gateway Timeout`: Upstream provider timed out.

### `GET /api/analyses/:id/status`
Polls or retrieves the lifecycle state and completed forensic record for an analysis job owned by the authenticated user.

- **Authentication**: `Authorization: Bearer <token>` (Required; returns `403 Forbidden` if owned by another UID)
- **Response (`200 OK`)**:
```json
{
  "analysis_id": "val-...",
  "status": "completed",
  "provider": "self_hosted",
  "record": { "...": "..." }
}
```

### `GET /api/analyses`
Lists all saved analysis metadata records belonging to the authenticated user, sorted newest first.

- **Authentication**: `Authorization: Bearer <token>` (Required)

### `GET /api/analyses/:id`
Retrieves a single forensic analysis record owned by the authenticated user.

- **Authentication**: `Authorization: Bearer <token>` (Required; enforces `record.user_id === req.user.uid`)

### `GET /api/analyses/:id/export`
Exports a verified forensic report in JSON (`?format=json`) or standalone printable HTML (`?format=html`).

- **Authentication**: `Authorization: Bearer <token>` (Required; enforces `record.user_id === req.user.uid`)

### `POST /api/analyses/:id/explain`
Generates a deterministic forensic acoustic breakdown derived strictly from the record's measured window scores, SNR, clipping, silence ratio, and spectral features.

- **Authentication**: `Authorization: Bearer <token>` (Required; enforces `record.user_id === req.user.uid`)

### `DELETE /api/analyses/:id` & `DELETE /api/analyses`
Deletes a single analysis record or clears all backend records owned by the authenticated user.

---

## 3. Real-Time Live Monitoring Endpoints

### `POST /api/live/sessions`
Initializes a user-scoped windowed live monitoring session (`window_seconds`, default `4.0`).

### `POST /api/live/sessions/:id/chunks`
Submits a sequenced 16 kHz mono WAV audio window (`multipart/form-data` with `audio` and `sequence_index`) to the active inference provider, enforces in-flight backpressure (`maxInFlightChunks = 2`), and returns the chunk score, rolling smoothed score, classification, SNR, and latency.

### `DELETE /api/live/sessions/:id`
Terminates the live monitoring session and optionally saves a consolidated session metadata record to the user's history.

---

## 4. Supervised Model Evaluation Endpoint

### `POST /api/evaluations/run`
Executes real detector inference across a batch of audio files paired with a ground-truth manifest (`samples: [{ sample_id, filename, ground_truth: "synthetic" | "genuine" }]`) and computes empirical Accuracy, Precision, Recall, F1-Score, ROC-AUC, Equal Error Rate (EER), and the Confusion Matrix (`TP`, `FP`, `TN`, `FN`).
