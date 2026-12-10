# Troubleshooting Guide (`TROUBLESHOOTING.md`)

This guide covers common issues when setting up and running **Voice Authenticity Lab** locally on Windows or in a development container.

---

## 1. PowerShell Execution Policy Blocks `.ps1` Scripts

- **Symptom**: `.\scripts\setup-local.ps1 cannot be loaded because running scripts is disabled on this system.`
- **Fix**: Run the following command in your PowerShell window to allow scripts for the current session only:
  ```powershell
  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
  ```

---

## 2. Port `3000` or `8001` Already in Use (`EADDRINUSE`)

- **Symptom**: Startup fails because port `3000` (application server) or port `8001` (Python ML service) is already bound.
- **Fix**:
  1. Run `.\scripts\stop-local.ps1` to stop any previously launched background processes.
  2. To inspect which process holds port `3000` or `8001` in PowerShell:
     ```powershell
     Get-NetTCPConnection -LocalPort 3000,8001 -State Listen
     ```

---

## 3. Local Model Readiness Shows `Detector Unavailable` or `Loading Model`

- **Symptom**: `/api/detector/status` or `.\scripts\check-local.ps1` reports that `http://127.0.0.1:8001/ready` is not ready yet.
- **Causes & Fixes**:
  - **First-Run Checkpoint Download**: On the very first startup, `ml-service` downloads the pretrained `Vansh180/deepfake-audio-wav2vec2` (~378 MB) checkpoint from Hugging Face into your user cache (`~/.cache/huggingface/hub`). Wait 30–60 seconds and re-run `.\scripts\check-local.ps1`.
  - **Missing Python Dependencies**: Run `.\scripts\setup-local.ps1` to ensure `torch`, `transformers`, `fastapi`, `uvicorn`, and `soundfile` are installed inside `ml-service/.venv`.

---

## 4. Uploaded MP3 / M4A / WebM Audio Fails Decoding

- **Symptom**: `WAV` and `FLAC` files analyze cleanly, but `.m4a` or `.webm` files return a validation/decoding error.
- **Cause**: Compressed container formats outside `libsndfile` require `ffmpeg` in the system `PATH`.
- **Fix (Windows)**:
  ```powershell
  winget install Gyan.FFmpeg
  ```
  Then close and reopen your PowerShell terminal so `ffmpeg` is on `PATH`.

---

## 5. Microphone Permission Denied in Live Monitor (`/live`)

- **Symptom**: Clicking **Start Live Monitoring** displays a microphone permission error.
- **Fix**:
  1. Access the application via `http://localhost:3000` (browsers treat `localhost` as a secure context for `navigator.mediaDevices.getUserMedia`).
  2. Click the site-permissions icon in the browser address bar and set **Microphone** to **Allow**.
  3. On Windows, ensure **Settings $\rightarrow$ Privacy & security $\rightarrow$ Microphone $\rightarrow$ Let desktop apps access your microphone** is enabled.

---

## 6. Resemble Cloud API Returns `503` or `502 Unauthorized`

- **Symptom**: When `DETECTOR_PROVIDER="resemble"`, uploading a file returns `RESEMBLE_API_KEY is not configured` (`503`) or `Unauthorized: Invalid Resemble API token` (`502`).
- **Fix**:
  - If you want to use the **local model without any API key**, set `DETECTOR_PROVIDER="self_hosted"` in `.env` and restart the server.
  - If you want to use **Resemble Detect V2**, verify that `RESEMBLE_API_KEY` in `.env` contains a valid active token from `https://app.resemble.ai`.
