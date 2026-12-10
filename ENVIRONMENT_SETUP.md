# Environment Setup Guide — Voice Authenticity Lab

This document lists the environment variables supported by **Voice Authenticity Lab** (`server.ts`, `src/lib/firebase.ts`, and `ml-service/main.py`) and explains how to configure them safely without exposing private credentials to the browser.

---

## 1. Security Rules for Environment Variables

- **Server-Only Secrets**: Variables without the `VITE_` prefix are read exclusively by the Node.js Express backend (`server.ts`) and Python inference microservice (`ml-service/main.py`). They are **never** bundled into client JavaScript.
- **Public Browser Variables**: Only Firebase Web SDK public identifiers may use `VITE_FIREBASE_*` (or are loaded from `firebase-applet-config.json`). Never place `RESEMBLE_API_KEY` or `FIREBASE_PRIVATE_KEY` in a `VITE_` variable.

---

## 2. Server-Side Environment Variables (`.env` / AI Studio Secrets)

| Variable Name | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `3000` | HTTP port for the Express + Vite server (`server.ts`). Must remain `3000` in AI Studio. |
| `NODE_ENV` | No | `development` | Runtime environment (`development`, `production`, or `test`). |
| `DETECTOR_PROVIDER` | No | `self_hosted` | Active detection provider: `self_hosted`, `resemble`, or `disabled`. |
| `ML_SERVICE_URL` | When `self_hosted` | `http://127.0.0.1:8001` | Internal URL of the Python FastAPI + PyTorch Wav2Vec2 inference microservice. |
| `ML_MODEL_ID` | No | `Vansh180/deepfake-audio-wav2vec2` | Hugging Face model identifier loaded by `ml-service/model_loader.py`. |
| `ML_MODEL_REVISION` | No | `e1197e2063de` | Pinned Hugging Face commit revision for reproducible weights. |
| `RESEMBLE_API_KEY` | When `resemble` | *(empty)* | Server-only Bearer token for Resemble AI Detect V2 (`Authorization: Bearer <RESEMBLE_API_KEY>`). |
| `RESEMBLE_DETECT_URL` | No | `https://app.resemble.ai/api/v2/detect` | Official Resemble AI Detect V2 endpoint for file inspection and async job polling. |
| `RESEMBLE_STREAM_URL` | No | `wss://stream.resemble.ai/api/v1/detect/audio` | Resemble AI real-time WebSocket audio detection endpoint. |
| `RESEMBLE_STREAMING_ENABLED` | No | `false` | Set to `true` when your Resemble account has real-time WebSocket streaming enabled. |
| `RESEMBLE_POLL_INTERVAL_MS` | No | `1500` | Polling interval (ms) for `GET https://app.resemble.ai/api/v2/detect/{uuid}`. |
| `RESEMBLE_TIMEOUT_MS` | No | `45000` | Maximum end-to-end wait time (ms) for Resemble Detect V2 completion. |
| `FIREBASE_PROJECT_ID` | When auth enabled | *(empty)* | Firebase project ID used for server-side JWT verification. |
| `FIREBASE_CLIENT_EMAIL` | Optional | *(empty)* | Service account client email for explicit `firebase-admin` credential initialization. |
| `FIREBASE_PRIVATE_KEY` | Optional | *(empty)* | Service account private key (PEM) for explicit `firebase-admin` credential initialization. |
| `SYNTHETIC_THRESHOLD` | No | `0.60` | Synthetic score threshold ($\ge 0.60 \rightarrow$ `likely_synthetic`). |
| `GENUINE_THRESHOLD` | No | `0.40` | Genuine score threshold ($\le 0.40 \rightarrow$ `likely_genuine`; between `0.40` and `0.60` $\rightarrow$ `inconclusive`). |
| `MAX_UPLOAD_MB` | No | `25` | Maximum uploaded audio file size in megabytes. |
| `MAX_AUDIO_DURATION_SECONDS` | No | `300` | Maximum allowed audio duration in seconds (5 minutes). |
| `TEMP_AUDIO_DIR` | No | `/tmp/voice-authenticity-lab` | Ephemeral scratch directory for FFmpeg 16 kHz mono WAV normalization. Automatically unlinked in `finally` blocks. |

---

## 3. Firebase Configuration (`.env` / `firebase-applet-config.json`)

The client Firebase Web SDK (`src/lib/firebase.ts`) reads `VITE_FIREBASE_*` variables from `.env` first, and optionally falls back to a local gitignored `/firebase-applet-config.json` (template provided at `firebase-applet-config.example.json`).

**Never commit `.env` or `firebase-applet-config.json` containing real API keys to Git.** Configure these variables locally in `.env`:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_FIREBASE_FIRESTORE_DATABASE_ID` (`(default)`)
