# Voice Authenticity Lab — Windows Local Deployment Guide (`README_LOCAL.md`)

This guide explains how to install, configure, start, verify, and stop **Voice Authenticity Lab** on a Windows 10 or Windows 11 workstation using `localhost` (`127.0.0.1`).

---

## 1. Local Architecture Overview

When running locally on your computer:
1. **Frontend & Application Backend (`http://localhost:3000`)**:
   - Single Node.js Express + Vite server (`server.ts`) serving the React 19 UI and protected `/api/*` endpoints on port `3000`.
2. **Local Python ML Inference Service (`http://127.0.0.1:8001`)**:
   - Dedicated FastAPI + PyTorch microservice (`ml-service/main.py`) running pretrained checkpoint `Vansh180/deepfake-audio-wav2vec2` (revision `e1197e2063de`, MIT license).
   - Binds strictly to loopback (`127.0.0.1:8001`) so it is never exposed to other devices on your network.
3. **Detection Modes**:
   - **Self-Hosted Local Model (`DETECTOR_PROVIDER=self_hosted`, default)**: Uploaded audio (`/analyze`) and real-time microphone windows (`/live`) are processed 100% locally by the Python FastAPI service on your machine without sending audio to any external detection provider.
   - **Cloud Detection API (`DETECTOR_PROVIDER=resemble`, optional)**: Uploaded audio can use Resemble AI Detect V2 (`https://app.resemble.ai/api/v2/detect`) when `RESEMBLE_API_KEY` is configured in `.env`.
4. **Firebase Authentication & Firestore**:
   - Uses your configured Firebase project from local `.env` / gitignored `firebase-applet-config.json` for user sign-in and per-user metadata history (requires internet connectivity for Firebase Auth/Firestore, while raw audio is never stored in Firestore).

---

## 2. Prerequisites & Supported Versions

- **Operating System**: Windows 10 or Windows 11 (64-bit)
- **Node.js**: Node.js `20.x LTS` or `22.x` (includes `npm`)
- **Python**: Python `3.10` or `3.11` (64-bit, added to `PATH`)
- **FFmpeg** *(recommended)*: Install via `winget install Gyan.FFmpeg` for MP3/M4A/WebM container decoding (`WAV`, `FLAC`, and `OGG` work natively via `soundfile`).
- **Hardware**: Standard x86_64 CPU (no GPU required; CPU inference takes ~80–320 ms per 4.0s window). Optional CUDA GPU is supported automatically if CUDA PyTorch is installed.

---

## 3. Exact Local Installation & Startup Commands (PowerShell)

Open Windows PowerShell in the project root directory and run:

```powershell
# 1. Allow local scripts for the current PowerShell session
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass

# 2. Check prerequisites, install npm packages, create ml-service/.venv, and initialize .env
.\scripts\setup-local.ps1

# 3. Start the local Python inference service (127.0.0.1:8001) and App server (http://localhost:3000)
.\scripts\start-local.ps1

# 4. Verify health, model readiness, and provider status
.\scripts\check-local.ps1
```

Once started, open **`http://localhost:3000`** in your browser.

To stop the local services cleanly:
```powershell
.\scripts\stop-local.ps1
```

---

## 4. Manual Startup (Alternative Using Two Terminals)

If you prefer running each service in its own terminal window:

**Terminal 1 — Local Python ML Inference Service (`127.0.0.1:8001`)**:
```powershell
cd ml-service
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
```

**Terminal 2 — Node.js Application Server (`http://localhost:3000`)**:
```powershell
npm run dev
```

*(Note: `npm run dev` also automatically supervises and starts the local Python ML service on port `8001` if it is not already running.)*
