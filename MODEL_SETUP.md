# Model & Detection Provider Setup — Voice Authenticity Lab

Voice Authenticity Lab uses a modular `VoiceDetectorProvider` architecture in `server.ts` that supports two genuine inference modes—**Self-Hosted Local Wav2Vec2** (`DETECTOR_PROVIDER=self_hosted`) and **Resemble AI Detect V2** (`DETECTOR_PROVIDER=resemble`)—without mock fallbacks.

---

## 1. Mode A: Self-Hosted Wav2Vec2 Inference (`DETECTOR_PROVIDER=self_hosted`)

By default, the application runs a local Python FastAPI + PyTorch inference microservice (`ml-service/main.py`) on `http://127.0.0.1:8001`.

### Checkpoint Specification
- **Hugging Face Model ID**: `Vansh180/deepfake-audio-wav2vec2`
- **Pinned Revision**: `e1197e2063de`
- **Architecture**: `Wav2Vec2ForSequenceClassification` (`facebook/wav2vec2-base` backbone fine-tuned on ASVspoof 2021 Physical Access balanced audio)
- **Required Input Signal**: 16,000 Hz mono PCM float32 waveform, normalized via `Wav2Vec2FeatureExtractor`, segmented into 4.0-second windows for multi-window files.

### Starting the Local Inference Service
When running `npm run dev`, `server.ts` automatically spawns and supervises the Python FastAPI service on port `8001` if it is not already listening. You can also start it manually:

```bash
cd ml-service
uvicorn main:app --host 127.0.0.1 --port 8001
```

### Health Check
```bash
curl -s http://127.0.0.1:8001/health
```

---

## 2. Mode B: Resemble AI Detect V2 Cloud Provider (`DETECTOR_PROVIDER=resemble`)

When `DETECTOR_PROVIDER=resemble` is set, the backend routes uploaded files and live audio windows to Resemble AI's official Detect V2 API.

### Configuration Steps
1. Obtain an API token from your Resemble AI account.
2. Add the following server environment variables in AI Studio Secrets (or `.env`):
   ```env
   DETECTOR_PROVIDER=resemble
   RESEMBLE_API_KEY=<your_resemble_api_token>
   RESEMBLE_DETECT_URL=https://app.resemble.ai/api/v2/detect
   ```
3. Restart the server (`npm run dev`).

### Protocol Details
- **Uploaded-File Initiation**: `POST https://app.resemble.ai/api/v2/detect` with header `Authorization: Bearer <RESEMBLE_API_KEY>` and `multipart/form-data` fields `file` and `zero_retention_mode=true`.
- **Asynchronous Polling**: If the initial response status is `pending` or `processing`, `server.ts` polls `GET https://app.resemble.ai/api/v2/detect/{uuid}` every `1500 ms` up to `45000 ms`.
- **Score & Label Mapping**:
  - Parses numeric or string values from `item.metrics.score` and `item.metrics.aggregated_score` in `[0, 1]`.
  - Maps `item.metrics.label`: `"fake"` $\rightarrow$ `likely_synthetic`, `"real"` $\rightarrow$ `likely_genuine`, mid-band (`0.40 < score < 0.60`) or non-speech labels (`"music_only"`, `"unknown"`) $\rightarrow$ `inconclusive`.

---

## 3. Real-Time Live Monitoring vs. Uploaded-File Analysis

- **Uploaded-File Analysis (`/analyze`)**: Decodes the entire file to 16 kHz mono WAV, evaluates all 4.0-second windows, computes full STFT spectral matrices, and persists the complete forensic report.
- **Real-Time Live Monitor (`/live`)**: Captures microphone audio via browser `AudioContext`, encodes sequential 4.0-second 16 kHz mono WAV chunks, and posts each window to `POST /api/live/sessions/:id/chunks`. This works out-of-the-box with `DETECTOR_PROVIDER=self_hosted` and with `DETECTOR_PROVIDER=resemble`.
- **Optional Resemble WebSocket Streaming**: If your Resemble enterprise plan includes `wss://stream.resemble.ai/api/v1/detect/audio`, set `RESEMBLE_STREAMING_ENABLED=true`. All upstream headers remain strictly server-side.
