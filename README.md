# Voice Authenticity Lab

**AI-Powered Voice Cloning Detection System: A Comprehensive Approach to Deepfake Prevention and Audio Authenticity Verification**

---

## 1. Product Overview

**Voice Authenticity Lab** is a full-stack web product and scientific acoustic forensics workstation. It enables security researchers, journalists, digital forensics analysts, and audio engineers to evaluate speech recordings and live microphone audio windows for acoustic artifacts produced by neural text-to-speech (TTS) synthesis, zero-shot voice cloning, and neural vocoders.

### Core Capabilities
- **Public Product & Research Website (`/welcome`, `/product`, `/research`, `/methodology`, `/evaluation-overview`, `/documentation`, `/privacy`)**: Accessible without login, featuring a 6-step pipeline overview, an interactive sample walkthrough mode (explicitly labeled as illustrative reference data), reference dataset evaluation tables, a native SVG 6-stage system architecture diagram, and privacy/responsible-use disclosures.
- **Audio File Verification (`/analyze`)**: Multi-format audio upload (`WAV`, `MP3`, `FLAC`, `OGG`, `M4A`, `WEBM`) with magic-byte container validation, 16,000 Hz mono resampling, real `Wav2Vec2ForSequenceClassification` inference (`Vansh180/deepfake-audio-wav2vec2`), 4.0-second windowed segment timeline analysis, interactive waveform scrubbing, and an in-browser 16 kHz PCM WAV Calibration Signal Generator.
- **Near-Real-Time Microphone Window Monitoring (`/live`)**: Browser Web Audio API capture at 16,000 Hz segmented into sequential 4.0-second lossless 16-bit PCM WAV windows with live canvas oscilloscope metering, per-window synthetic probability scoring, and session-level aggregation.
- **User-Scoped Forensic History & Report Exports (`/history`)**: Account-isolated analysis log backed by Cloud Firestore (`/users/{uid}/analyses/{analysisId}`) with search, verdict filtering, inline inspection drawer, single-record deletion, full history purge, and exports in **Forensic PDF Report**, **JSON**, and **CSV** formats.
- **Supervised Dataset Evaluation Runner (`/evaluation`)**: Upload labeled ground-truth `bonafide` (human) and `spoof` (synthetic) audio batches to compute empirical **Accuracy**, **Precision**, **Recall**, **F1-Score**, **False Positive Rate (FPR)**, **False Negative Rate (FNR)**, **Equal Error Rate (EER)**, **ROC-AUC**, and a 2×2 **Confusion Matrix** (`TP`, `FP`, `TN`, `FN`), while keeping paper-reported benchmarks clearly separated from live measured outputs.

---

## 2. System Architecture Summary

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                   React 19 + TypeScript + Tailwind CSS                     │
│  Public Website (/welcome, /methodology, /evaluation-overview, /privacy)   │
│  Auth (/login, /register, /forgot-password) · Protected Workspace          │
└───────────────────┬────────────────────────────────────────┬───────────────┘
                    │ Firebase ID Token (Bearer)             │ Client SDK
                    ▼                                        ▼
┌───────────────────────────────────────────┐  ┌─────────────────────────────┐
│     Node.js + Express API Gateway         │  │ Firebase Auth + Firestore   │
│  • Magic-Byte Audio Validation            │  │ • Email/Password + Google   │
│  • Firebase Token Verification            │  │ • /users/{uid}              │
│  • Rate Limiting & Request Correlation    │  │ • /users/{uid}/analyses/{id}│
│  • Guaranteed Temp File Cleanup (finally) │  │ • Zero-Trust Security Rules │
└───────────────────┬───────────────────────┘  └─────────────────────────────┘
                    │ HTTP Proxy (127.0.0.1:8001)
                    ▼
┌────────────────────────────────────────────────────────────────────────────┐
│            Python FastAPI Acoustic Inference Service (:8001)               │
│  • Decoding & Mono Downmix (soundfile / ffmpeg -> 16,000 Hz float32 PCM)   │
│  • Acoustic Forensics (RMS, Peak, Spectral Centroid, 85% Rolloff, ZCR)     │
│  • Active Checkpoint: Vansh180/deepfake-audio-wav2vec2 (PyTorch CPU/CUDA)  │
│  • Whole-Recording + 4.0s Windowed Segment Scoring                         │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Supported Detection Providers & Active Checkpoint Details

Voice Authenticity Lab implements a provider-independent backend adapter (`voiceDetectorProvider` in `server.ts`) supporting two genuine voice-deepfake detection modes (`DETECTOR_PROVIDER`):

### Option A: Self-Hosted / Local Open-Weight Detector (`DETECTOR_PROVIDER="self_hosted"`, Default)
| Attribute | Specification |
| --- | --- |
| **Provider Identifier** | `self_hosted` (Local or Remote Python FastAPI + PyTorch Microservice) |
| **HuggingFace Checkpoint** | `Vansh180/deepfake-audio-wav2vec2` |
| **Pinned Commit Revision** | `e1197e2063de` (`dc7c15fc2fb63abffcefb8ebc2e3df26db2f2fb3`) |
| **Architecture** | `Wav2Vec2ForSequenceClassification` (7-layer 1D CNN feature encoder + 12-layer Transformer context network, ~94.4M parameters) |
| **Training Corpus** | Fine-tuned on **ASVspoof 2021 Physical Access (PA)** |
| **Canonical Audio Input** | `16,000 Hz` mono `float32` PCM (`Wav2Vec2FeatureExtractor` zero-mean unit-variance normalization) |
| **Output Semantics** | Uncalibrated softmax score in `[0.0, 1.0]` (`Class 0 = human/genuine`, `Class 1 = synthetic/spoof`) |
| **Decision Thresholds** | `<= 0.40` Likely Genuine · `0.40 - 0.60` Inconclusive · `>= 0.60` Likely Synthetic |
| **Real-Time Mode** | Incremental 4.0-second 16 kHz WAV window inference via `/api/live/sessions/:id/chunks` -> `http://127.0.0.1:8001/v1/analyze-chunk` |

### Option B: Resemble Detect Cloud API (`DETECTOR_PROVIDER="resemble"`)
| Attribute | Specification |
| --- | --- |
| **Provider Identifier** | `resemble` (Resemble AI Hosted Audio Deepfake Detector) |
| **Required Server Secret** | `RESEMBLE_API_KEY` (stored strictly in server-side AI Studio Secrets; never exposed to browser) |
| **File Upload Endpoint** | `POST https://app.resemble.ai/api/v2/detect` (`multipart/form-data`, `Authorization: Bearer RESEMBLE_API_KEY`, field `file`, `zero_retention_mode=true`) |
| **Async Job Polling Endpoint** | `GET https://app.resemble.ai/api/v2/detect/{uuid}` with bounded exponential backoff |
| **Streaming Endpoint** | `wss://stream.resemble.ai/api/v1/detect/audio` |

---

## 4. Firebase Authentication & Firestore Setup

### Configured Firebase Resources
- **Configuration**: Loaded from `.env` (`VITE_FIREBASE_*` and `FIREBASE_PROJECT_ID`) or an optional local gitignored `firebase-applet-config.json` (copied from `firebase-applet-config.example.json`), targeting Firestore database `(default)`.
- **Authentication Providers**:
  - Email & Password (`signInWithEmailAndPassword`, `createUserWithEmailAndPassword`, `sendPasswordResetEmail`)
  - Google Sign-In (`signInWithPopup` via `GoogleAuthProvider`)
- **Firestore Collections & Security Rules (`firestore.rules`)**:
  - `/users/{userId}` — Researcher profile document (`uid`, `displayName`, `email`, `photoURL`, `providerIds`, `createdAt`, `updatedAt`).
  - `/users/{userId}/analyses/{analysisId}` — User-scoped forensic analysis metadata (`analysisId`, `ownerUid`, `createdAt`, `completedAt`, `status`, `classification`, `score`, `genuineScore`, `scoreSemantics`, `provider`, `providerJobId`, `rawProviderLabel`, `errorCode`, `modelName`, `modelVersion`, `audioDurationSeconds`, `processingTimeMs`, `originalFileName`, `source`, `warnings`, `retentionStatus`).
  - **Zero-Trust Enforcement**: Default-deny catch-all (`allow read, write: if false`), strict `request.auth.uid == userId` ownership checks, verified email check on writes, strict schema/key allowlists (`hasAll` / `hasOnly`), immutable ownership/creation fields, and explicit `retentionStatus == 'raw_audio_deleted_metadata_only'`.

---

## 5. Environment Variable Reference

Copy `.env.example` to `.env` for custom local or production deployments. Never commit real secret keys to version control.

| Variable | Scope | Default / Format | Purpose |
| --- | --- | --- | --- |
| `PORT` | Node API | `3000` | Port for the Express + Vite/static web server |
| `FIREBASE_PROJECT_ID` | Node API | *(Firebase Project ID)* | Google Cloud / Firebase project ID for JWT token verification |
| `DETECTOR_PROVIDER` | Node API | `self_hosted` | Active provider: `self_hosted`, `resemble`, or `disabled` |
| `SELF_HOSTED_DETECTOR_URL` | Node API | `http://127.0.0.1:8001` | URL of the Python FastAPI Wav2Vec2 inference service |
| `SELF_HOSTED_DETECTOR_API_KEY` | Node API | *(Optional)* | Optional bearer/API key for remote self-hosted inference service |
| **`RESEMBLE_API_KEY`** | When `resemble` | *(Server Secret)* | Server-side API key for Resemble Detect (`DETECTOR_PROVIDER="resemble"`). Configured in `.env` locally (never committed to Git). |
| `RESEMBLE_API_BASE_URL` | Node API | `https://app.resemble.ai/api/v2/detect` | Resemble Detect V2 REST endpoint |
| `RESEMBLE_STREAM_URL` | Node API | `wss://stream.resemble.ai/api/v1/detect/audio` | Resemble Detect streaming WebSocket endpoint |
| `RESEMBLE_ZERO_RETENTION` | Node API | `true` | Sends `zero_retention_mode=true` on Resemble file submissions |
| `GEMINI_API_KEY` | Node API | *(Optional Secret)* | Optional server-side key for narrative report explanations only (never used for audio detection) |
| `MAX_AUDIO_FILE_MB` | Both | `25` | Maximum upload file size in megabytes |
| `MAX_AUDIO_DURATION_SECONDS` | Both | `300` | Maximum audio duration in seconds |
| `MODEL_WINDOW_SECONDS` | Both | `4.0` | Window size for segment-level and live windowed analysis |
| `MODEL_THRESHOLD` | Both | `0.60` | Softmax threshold for `likely_synthetic` |
| `MODEL_GENUINE_THRESHOLD` | Both | `0.40` | Softmax threshold for `likely_genuine` |

---

## 6. Local Development & Execution Setup

### Prerequisites
- **Node.js** `>= 20.x` (20 LTS or 22.x) and `npm`
- **Python** `3.10`, `3.11`, or `3.12` with `pip`
- **System Libraries**: `ffmpeg` (for MP3/M4A/WebM decoding; WAV/FLAC/OGG decode natively via `libsndfile`)

### Quick Start (Windows PowerShell)
See [`README_LOCAL.md`](README_LOCAL.md) for full Windows details:
```powershell
npm run local:setup
npm run local:start
npm run local:check
```

### Manual Setup (Linux / macOS / Windows)
#### Step 1: Configure Environment
```bash
cp .env.example .env
```
The default `DETECTOR_PROVIDER="self_hosted"` runs the local PyTorch `Vansh180/deepfake-audio-wav2vec2` detector with no external API key required (weights download automatically on first run into your Hugging Face cache).

#### Step 2: Install Node.js Dependencies
```bash
npm ci
```

#### Step 3: Install Python ML Dependencies
Create a virtual environment inside `ml-service/.venv` (or `.venv`) and install `ml-service/requirements.txt`:
```bash
python3 -m venv ml-service/.venv
ml-service/.venv/bin/pip install -r ml-service/requirements.txt
# On Windows: ml-service\.venv\Scripts\pip install -r ml-service\requirements.txt
```

#### Step 4: Start the Application
```bash
npm run dev
```
- `server.ts` starts the Express server on `http://localhost:3000` and automatically spawns the Python FastAPI inference microservice (`ml-service/main.py`) on `http://127.0.0.1:8001` if it is not already running.

---

## 7. Production Build & Verification

### Production Build Commands
```bash
# 1. Type-check TypeScript across frontend and backend
npm run lint

# 2. Build optimized frontend assets into dist/
npm run build

# 3. Start production server
NODE_ENV=production npm start
```

---

## 8. Testing & Verification Commands

Run the complete automated verification suite from the project root:

```bash
# 1. Firestore Security Rules Lint
npx eslint firestore.rules

# 2. TypeScript Static Analysis
npm run lint

# 3. Frontend + Backend Unit & Integration Tests (14 tests)
npm test

# 4. Python ML Microservice Unit & Integration Tests (4 tests)
PYTHONPATH=ml-service ml-service/.venv/bin/pytest ml-service/tests/test_ml_service.py -v
# On Windows: ml-service\.venv\Scripts\python.exe -m pytest ml-service\tests\test_ml_service.py -v

# 5. Production Bundle Build
npm run build
```

---

## 9. Operational Observability & Health Verification

### How to Verify the Detector & Backend Health
1. **Node API Gateway Health**:
   ```bash
   curl -s http://localhost:3000/api/health | jq .
   ```
   Returns `status: "ok"`, `ml_service_reachable: true`, `ml_model_ready: true`, `active_model`, `model_version`, `uptime_seconds`, and `request_id`.
2. **Detector Model Readiness & Thresholds**:
   ```bash
   curl -s http://localhost:3000/api/detector/status | jq .
   ```
   Returns `ready: true`, `service_reachable: true`, `model_name: "Vansh180/deepfake-audio-wav2vec2"`, `model_revision`, `device`, `sample_rate: 16000`, `segment_window_seconds: 4`, and threshold boundaries.
3. **Python FastAPI Inference Health**:
   ```bash
   curl -s http://127.0.0.1:8001/health | jq .
   ```

### Request Correlation & Structured Logs
- Every API request receives a unique `X-Request-Id` response header (`req_<timestamp>_<random>`).
- Server logs emit structured `[API] <requestId> <METHOD> <path> -> <status> (<duration>ms)` lines without logging raw audio payloads, Authorization bearer tokens, or user credentials.

---

## 10. Step-by-Step Product Demonstration Guide

### Step 1: Public Product & Research Walkthrough (Unauthenticated)
1. Open `http://localhost:3000/welcome`.
2. Inspect the Hero section, the 6-step verification pipeline, and the research and methodology overview.
3. Scroll to **Interactive Forensic Result Walkthrough** (`SAMPLE WALKTHROUGH — ILLUSTRATIVE REFERENCE DATA`) and toggle between **Sample A: Synthetic Voice Clone** (`0.9142`) and **Sample B: Bona Fide Speech** (`0.0924`).
4. Navigate through **Research & Methodology** (`/methodology`) to view the 6-stage SVG System Architecture Diagram, **Datasets & Evaluation** (`/evaluation-overview`), **Documentation** (`/documentation`), and **Privacy** (`/privacy`).

### Step 2: Account Authentication
1. Click **Analyze Audio** or **Sign In** (`/login`).
2. Authenticate using **Continue with Google** or **Create an account** (`/register`) with Email & Password.
3. Upon authentication, the application restores your intended workspace destination (`/analyze` or `/`).

### Step 3: How to Demonstrate a Real Audio Analysis
1. In the **Analyze Audio** workspace (`/analyze`), either:
   - Upload any `.wav`, `.mp3`, `.flac`, `.ogg`, `.m4a`, or `.webm` speech recording, **or**
   - Click one of the **16 kHz Reference Calibration WAV** generator presets (`3.2s Formant-Modulated Harmonic Pulse`, `4.5s Multi-Segment Carrier Sweep`, or `0.6s Sub-Second Short Clip`).
2. Click **Run Acoustic Verification**.
3. Inspect the real `Wav2Vec2ForSequenceClassification` output:
   - **Classification Verdict** (`Likely Genuine`, `Inconclusive`, or `Likely Synthetic`)
   - **Synthetic Score (Class 1)** and **Genuine Score (Class 0)**
   - **Interactive Waveform & 4.0s Segment Timeline**
   - **STFT Acoustic Feature Telemetry** (RMS Energy, Peak Amplitude, Spectral Centroid, 85% Rolloff, ZCR, Crest Factor, Silence Ratio)
4. Click **Forensic PDF Report**, **Export JSON**, or **Export CSV** to download the verification artifact.

### Step 4: How to Distinguish Demo Mode from Real Inference
- **Public Sample Walkthrough Mode** (on `/welcome`): Always displays the explicit amber badge `SAMPLE WALKTHROUGH — ILLUSTRATIVE REFERENCE DATA`, uses static illustrative presets (`sample_walkthrough_tts_clone_16khz.wav` and `sample_walkthrough_bonafide_speech_16khz.wav`), and **never** writes to user history or claims live model execution.
- **Real Detector Inference** (in `/analyze`, `/live`, and `/evaluation`): Requires an active detector connection (`ready: true`), processes real audio bytes through the 16 kHz Python `Wav2Vec2ForSequenceClassification` service, assigns a unique `anl_<uuid>` identifier and `processing_time_ms` latency measurement, deletes the temporary audio file immediately in a `finally` block, and persists metadata to the authenticated user's private history.

---

## 11. Known Technical & Scientific Limitations

1. **Out-of-Distribution Generalization**: The active checkpoint (`Vansh180/deepfake-audio-wav2vec2`) is fine-tuned on ASVspoof 2021 Physical Access (PA). Unseen commercial zero-shot voice cloning models or heavy telephony codecs (`G.711`, low-bitrate Opus) can shift score distributions.
2. **Uncalibrated Softmax Scores**: Reported scores in `[0.0, 1.0]` are uncalibrated neural network softmax activations, not calibrated posterior probabilities.
3. **Forensic Decision-Support Boundary**: Verification outputs are probabilistic technical indicators and must not be used as standalone legal or courtroom proof without corroborating provenance and human expert review.
