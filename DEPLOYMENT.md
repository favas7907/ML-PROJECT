# Deployment Guide — Voice Authenticity Lab

This guide explains how to build, verify, and deploy **Voice Authenticity Lab** in Google AI Studio / Cloud Run or a self-managed container environment.

---

## 1. Runtime Architecture Overview

Voice Authenticity Lab is a full-stack application served from a single Node.js entry point (`server.ts`) on port `3000`:

1. **Frontend**: React 19 + TypeScript + Tailwind CSS v4 compiled via Vite into `/dist`.
2. **Backend API (`server.ts`)**: Express server handling Firebase token verification, FFmpeg 16 kHz mono normalization, acoustic forensics, provider orchestration, and `/api/*` endpoints. In production (`NODE_ENV=production`), `server.ts` serves the compiled static assets from `/dist` and handles SPA route fallbacks.
3. **Inference Engine**:
   - **Self-Hosted Mode (`DETECTOR_PROVIDER=self_hosted`)**: Uses the local Python 3.10+ FastAPI + PyTorch service (`ml-service/main.py`) on `http://127.0.0.1:8001` with FFmpeg installed in the environment.
   - **Cloud Provider Mode (`DETECTOR_PROVIDER=resemble`)**: Uses outbound HTTPS requests from `server.ts` to `https://app.resemble.ai/api/v2/detect` using `RESEMBLE_API_KEY`.

---

## 2. Pre-Deployment Verification Checklist

Run the following commands from the workspace root before deploying:

```bash
# 1. Type-check TypeScript frontend and backend
npm run lint

# 2. Build production frontend bundle into dist/
npm run build

# 3. Run Node.js unit & API integration tests (14 tests)
npm test

# 4. Run Python ML microservice tests (4 tests)
PYTHONPATH=ml-service ml-service/.venv/bin/pytest ml-service/tests/test_ml_service.py -v

# 5. Verify no private secret keys exist in the compiled frontend bundle
! grep -rnE "RESEMBLE_API_KEY|FIREBASE_PRIVATE_KEY|AI_DETECTOR_API_KEY" dist/assets/*.js
```

---

## 3. Firebase Production Configuration

1. **Firebase Project**: Configure `FIREBASE_PROJECT_ID` and `VITE_FIREBASE_*` in your deployment environment secrets (never commit API keys or `firebase-applet-config.json`).
2. **Firestore Database**: `(default)`
3. **Authorized Domains**: Ensure your deployed hostname (e.g., `*.run.app`) is listed under **Firebase Console $\rightarrow$ Authentication $\rightarrow$ Settings $\rightarrow$ Authorized domains**.
4. **Firestore Security Rules**: Stored in `/firestore.rules`. Enforce default-deny, `request.auth.uid == userId`, `email_verified == true`, and `retentionStatus == 'raw_audio_deleted_metadata_only'`.

---

## 4. Starting in Production Mode

```bash
NODE_ENV=production npm start
```

`npm start` executes `node server.ts` (or `tsx server.ts`), binds to `0.0.0.0:3000`, serves `/dist`, and exposes `/api/health` and `/api/detector/status` for container readiness probes.
