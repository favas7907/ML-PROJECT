# Detection API & Provider Configuration (`API_CONFIGURATION.md`)

Voice Authenticity Lab supports two genuine detection providers configured via server-side environment variables in `.env` (for local development) or AI Studio Secrets:

1. **`self_hosted` (Default Local Model)**: Runs the local Python FastAPI + PyTorch service (`Vansh180/deepfake-audio-wav2vec2`) on `http://127.0.0.1:8001`.
2. **`resemble` (Optional Cloud Detection API)**: Uses Resemble AI Detect V2 (`https://app.resemble.ai/api/v2/detect`).

---

## 1. Configuring the Local Model (`DETECTOR_PROVIDER="self_hosted"`)

In `.env`:
```env
DETECTOR_PROVIDER="self_hosted"
LOCAL_MODEL_BASE_URL="http://127.0.0.1:8001"
SELF_HOSTED_DETECTOR_URL="http://127.0.0.1:8001"
SELF_HOSTED_MODEL_NAME="Vansh180/deepfake-audio-wav2vec2"
SELF_HOSTED_MODEL_VERSION="e1197e2063de"
LOCAL_MODEL_DEVICE="cpu"
```

- **Internet Requirement**: Once the Hugging Face checkpoint (`Vansh180/deepfake-audio-wav2vec2`) is cached on disk (`~/.cache/huggingface/hub`), local inference runs completely offline on `127.0.0.1:8001`.
- **Real-Time Mode (`/live`)**: Always uses the local inference service by default and never silently routes microphone audio to a paid external cloud API.

---

## 2. Configuring Resemble Detect Cloud API (`DETECTOR_PROVIDER="resemble"`)

To analyze uploaded audio files using Resemble AI's hosted Detect V2 API:

1. Obtain a server API token from your Resemble AI account (`https://app.resemble.ai`).
2. Open `.env` (never commit `.env` to Git) and set:
   ```env
   DETECTOR_PROVIDER="resemble"
   RESEMBLE_API_KEY="your_actual_resemble_api_key_here"
   RESEMBLE_API_BASE_URL="https://app.resemble.ai/api/v2/detect"
   RESEMBLE_ZERO_RETENTION="true"
   ```
3. Restart the application server (`.\scripts\stop-local.ps1` then `.\scripts\start-local.ps1`, or `npm run dev`).

### Security Rules for API Keys
- **Server-Side Only**: `RESEMBLE_API_KEY` is read exclusively by `server.ts` and sent as `Authorization: Bearer <RESEMBLE_API_KEY>` from the Node.js backend.
- **Never Use `VITE_`**: Never prefix private API keys with `VITE_` and never commit `.env` to GitHub (enforced by `.gitignore`).
