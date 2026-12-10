# Privacy and Data Handling — Voice Authenticity Lab

This document describes the exact data-handling, audio-processing, and retention behavior implemented in **Voice Authenticity Lab**.

---

## 1. Zero Raw Audio Persistence Policy

- **Ephemeral Scratch Decoding Only**: When a user uploads an audio file or submits a microphone recording to `POST /api/analyses` or `POST /api/live/sessions/:id/chunks`, `server.ts` writes the incoming buffer to an isolated temporary directory (`/tmp/voice-authenticity-lab`), normalizes it via FFmpeg to 16,000 Hz mono PCM WAV, and **unlinks both the source file and normalized WAV file inside a `finally` block** immediately after inference completes, fails, or is cancelled.
- **No Raw Audio in Firestore or Cloud Storage**: Raw audio blobs, base64 waveforms, and downloadable audio URLs are **never** stored in Firestore. Every persisted record enforces `retention_status: "raw_audio_deleted_metadata_only"`, which is also validated by `/firestore.rules`.

---

## 2. Where Audio Is Processed

Depending on the configured `DETECTOR_PROVIDER`, audio is processed as follows:

1. **Local Self-Hosted Mode (`DETECTOR_PROVIDER=self_hosted`, default)**:
   - Audio is decoded on the application server and passed over loopback (`http://127.0.0.1:8001/infer`) to the local PyTorch Wav2Vec2 inference microservice (`Vansh180/deepfake-audio-wav2vec2`).
   - No audio leaves the application host.
2. **Resemble AI Cloud Mode (`DETECTOR_PROVIDER=resemble`)**:
   - Normalized 16 kHz mono WAV audio is transmitted over HTTPS to `https://app.resemble.ai/api/v2/detect` with `zero_retention_mode=true` in the request payload.
   - While `zero_retention_mode=true` instructs the upstream provider not to retain the submitted file after job completion, upstream processing is subject to Resemble AI's service terms.

---

## 3. Microphone Access & Real-Time Session Controls

- **Explicit User Initiation**: `navigator.mediaDevices.getUserMedia` is invoked **only** when the user explicitly clicks **Record Sample** on `/analyze` or **Start Live Monitoring** on `/live`.
- **Immediate Teardown**: Clicking **Stop**, switching routes (`useEffect` cleanup), or closing the tab immediately stops all `MediaStreamTrack` instances, disconnects `ScriptProcessorNode` / `AudioContext` nodes, and terminates active live session timers.

---

## 4. Stored User Metadata & Deletion Rights

- **Stored Fields**: Authenticated users' history records (`/users/{userId}/analyses/{analysisId}`) contain only derived forensic metadata: filename, MIME type, duration, sample rate, synthetic score, classification verdict, temporal window scores, compact STFT visualization matrix, and acoustic descriptors (SNR, clipping, silence ratio, spectral centroid).
- **Strict User Isolation**: Both `server.ts` (`record.user_id === req.user.uid`) and `/firestore.rules` (`request.auth.uid == userId`) prevent cross-user reading, exporting, or deletion.
- **User-Controlled Purge**: Users can delete any individual analysis record or purge their entire analysis history at any time from `/history` or `/settings`.
