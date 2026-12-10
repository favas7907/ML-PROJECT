import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {
  validateAudioUploadInput,
  detectAudioContainerFromBytes,
  validateProviderResponse,
  classifyDetectorScore,
  parseNumericScore,
  createAnalysisRecord,
  LiveSessionManager,
  computeEvaluationMetrics,
  buildForensicReportJson,
  buildForensicReportCsv,
  encodeFloat32ToWavBuffer,
} from './forensics';
import {
  createApp,
  getUploadTempDir,
  validateStartupConfiguration,
  resetOperationalMetrics,
  invalidateProviderStatusCache,
  stopLocalMlService,
  voiceDetectorProvider,
  type VerifiedFirebaseUser,
} from '../../server';

after(async () => {
  await stopLocalMlService();
});
import type { AnalysisRecord, EvaluationSampleResult, LiveChunkAnalysisUpdate } from '../types/forensics';

// Clearly identified isolated test token verifier for automated integration tests
const isolatedTestTokenVerifier = async (token: string): Promise<VerifiedFirebaseUser | null> => {
  if (token === 'token-user-a') {
    return {
      uid: 'user_a_uid_123456',
      email: 'analyst.a@example.com',
      email_verified: true,
    };
  }
  if (token === 'token-user-b') {
    return {
      uid: 'user_b_uid_789012',
      email: 'analyst.b@example.com',
      email_verified: true,
    };
  }
  return null;
};

test('1. detectAudioContainerFromBytes recognizes RIFF WAV, FLAC, OGG, MP3, M4A, WEBM and rejects arbitrary bytes', () => {
  const wavBuf = new Uint8Array(encodeFloat32ToWavBuffer(new Float32Array(1600), 16000));
  assert.equal(detectAudioContainerFromBytes(wavBuf), 'WAV');

  assert.equal(detectAudioContainerFromBytes(new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x00])), 'FLAC');
  assert.equal(detectAudioContainerFromBytes(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00])), 'OGG');
  assert.equal(detectAudioContainerFromBytes(new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00])), 'MP3');
  assert.equal(
    detectAudioContainerFromBytes(new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70])),
    'M4A'
  );
  assert.equal(detectAudioContainerFromBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x00])), 'WEBM');

  const invalidBuf = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
  assert.equal(detectAudioContainerFromBytes(invalidBuf), null);
});

test('2. validateAudioUploadInput enforces extension, non-empty size, max size, and header magic bytes', () => {
  const validWav = new Uint8Array(encodeFloat32ToWavBuffer(new Float32Array(1600), 16000));
  const resOk = validateAudioUploadInput({
    filename: 'speech_sample.wav',
    sizeBytes: validWav.byteLength,
    maxFileSizeMb: 25,
    headerBytes: validWav.slice(0, 16),
  });
  assert.equal(resOk.valid, true);
  assert.equal(resOk.detectedContainer, 'WAV');

  const resUnsupported = validateAudioUploadInput({
    filename: 'document.pdf',
    sizeBytes: 2048,
  });
  assert.equal(resUnsupported.valid, false);
  assert.match(resUnsupported.error || '', /Unsupported file extension/);

  const resEmpty = validateAudioUploadInput({
    filename: 'empty.wav',
    sizeBytes: 0,
  });
  assert.equal(resEmpty.valid, false);
  assert.match(resEmpty.error || '', /empty/);

  const resTooSmall = validateAudioUploadInput({
    filename: 'tiny.wav',
    sizeBytes: 12,
  });
  assert.equal(resTooSmall.valid, false);
  assert.match(resTooSmall.error || '', /smaller than a minimal valid audio header/);

  const resOversize = validateAudioUploadInput({
    filename: 'huge.wav',
    sizeBytes: 26 * 1024 * 1024,
    maxFileSizeMb: 25,
  });
  assert.equal(resOversize.valid, false);
  assert.match(resOversize.error || '', /exceeds maximum limit/);

  const resFakeHeader = validateAudioUploadInput({
    filename: 'renamed_text.wav',
    sizeBytes: 1024,
    headerBytes: new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x20, 0x57, 0x6f]),
  });
  assert.equal(resFakeHeader.valid, false);
  assert.match(resFakeHeader.error || '', /header does not match/);
});

test('3. validateProviderResponse validates ML service output schema and rejects malformed payloads', () => {
  const validPayload = {
    analysis_id: 'val-101',
    status: 'completed',
    classification: 'likely_synthetic',
    score: 0.8721,
    genuine_score: 0.1279,
    model_name: 'Vansh180/deepfake-audio-wav2vec2',
    model_version: 'e1197e2063de',
    audio_duration_seconds: 2.0,
    processing_time_ms: 82.4,
  };
  const ok = validateProviderResponse(validPayload);
  assert.equal(ok.valid, true);
  assert.equal(ok.classification, 'likely_synthetic');
  assert.equal(ok.score, 0.8721);

  const badClass = validateProviderResponse({ ...validPayload, classification: 'fake_label' });
  assert.equal(badClass.valid, false);
  assert.match(badClass.error || '', /invalid classification/);

  const badScore = validateProviderResponse({ ...validPayload, score: 1.45 });
  assert.equal(badScore.valid, false);
  assert.match(badScore.error || '', /out-of-range synthetic score/);

  const missingModel = validateProviderResponse({ ...validPayload, model_name: '' });
  assert.equal(missingModel.valid, false);
  assert.match(missingModel.error || '', /model_name/);
});

test('4. classifyDetectorScore applies thresholds and inconclusive signal rules accurately', () => {
  assert.equal(
    classifyDetectorScore(0.84, { thresholdSynthetic: 0.6, thresholdGenuine: 0.4, audioDurationSeconds: 3.0, rmsEnergy: 0.08 }),
    'likely_synthetic'
  );
  assert.equal(
    classifyDetectorScore(0.18, { thresholdSynthetic: 0.6, thresholdGenuine: 0.4, audioDurationSeconds: 3.0, rmsEnergy: 0.08 }),
    'likely_genuine'
  );
  assert.equal(
    classifyDetectorScore(0.51, { thresholdSynthetic: 0.6, thresholdGenuine: 0.4, audioDurationSeconds: 3.0, rmsEnergy: 0.08 }),
    'inconclusive'
  );
  assert.equal(
    classifyDetectorScore(0.95, { thresholdSynthetic: 0.6, thresholdGenuine: 0.4, audioDurationSeconds: 0.3, rmsEnergy: 0.08 }),
    'inconclusive'
  );
  assert.equal(
    classifyDetectorScore(0.05, { thresholdSynthetic: 0.6, thresholdGenuine: 0.4, audioDurationSeconds: 3.0, rmsEnergy: 0.00001 }),
    'inconclusive'
  );
});

test('5. LiveSessionManager enforces concurrent limits, sequence ordering, backpressure queue limits, and rolling score aggregation', () => {
  const manager = new LiveSessionManager({ maxActiveSessions: 2, defaultMaxInFlightChunks: 2 });

  const s1Res = manager.createSession({ sessionId: 'sess-1', ownerUid: 'user_1', windowSeconds: 4.0 });
  assert.equal(s1Res.ok, true);
  if (s1Res.ok) {
    assert.equal(s1Res.session.owner_uid, 'user_1');
  }
  const s2Res = manager.createSession({ sessionId: 'sess-2', ownerUid: 'user_2', windowSeconds: 4.0 });
  assert.equal(s2Res.ok, true);

  // Exceeding maxActiveSessions -> 429
  const s3Res = manager.createSession({ sessionId: 'sess-3', windowSeconds: 4.0 });
  assert.equal(s3Res.ok, false);
  if (!s3Res.ok) {
    assert.equal(s3Res.statusCode, 429);
  }

  // Reserve chunk 1 and chunk 2 in flight
  const c1 = manager.beginChunk({ sessionId: 'sess-1', sequenceNumber: 1 });
  assert.equal(c1.ok, true);
  const c2 = manager.beginChunk({ sessionId: 'sess-1', sequenceNumber: 2 });
  assert.equal(c2.ok, true);

  // Duplicate or out-of-order sequence number -> 409
  const dup = manager.beginChunk({ sessionId: 'sess-1', sequenceNumber: 2 });
  assert.equal(dup.ok, false);
  if (!dup.ok) {
    assert.equal(dup.statusCode, 409);
    assert.equal(dup.code, 'out_of_order_sequence');
  }

  // Exceeding maxInFlightChunks (2 in flight already) -> 429 backpressure
  const c3Overflow = manager.beginChunk({ sessionId: 'sess-1', sequenceNumber: 3 });
  assert.equal(c3Overflow.ok, false);
  if (!c3Overflow.ok) {
    assert.equal(c3Overflow.statusCode, 429);
    assert.equal(c3Overflow.code, 'backpressure_queue_full');
  }

  const dummyRecord: AnalysisRecord = {
    analysis_id: 'a-1',
    request_id: 'r-1',
    owner_uid: 'user_1',
    created_at: new Date().toISOString(),
    filename: 'w1.wav',
    file_size_bytes: 64044,
    mime_type: 'audio/wav',
    source: 'live_recording',
    status: 'completed',
    classification: 'likely_synthetic',
    score: 0.8,
    genuine_score: 0.2,
    raw_logits: { real: -0.7, fake: 0.7 },
    score_semantics: 'Uncalibrated softmax score',
    threshold_synthetic: 0.6,
    threshold_genuine: 0.4,
    model_name: 'Vansh180/deepfake-audio-wav2vec2',
    model_version: 'e1197e2063de',
    audio_duration_seconds: 2.0,
    sample_rate_hz: 16000,
    processing_time_ms: 80,
    segments: [],
    acoustic_features: null,
    warnings: [],
    error: null,
  };

  const makeUpdate = (seq: number, score: number, cls: 'likely_synthetic' | 'likely_genuine'): LiveChunkAnalysisUpdate => ({
    session_id: 'sess-1',
    sequence_number: seq,
    window_start_ms: (seq - 1) * 2000,
    window_end_ms: seq * 2000,
    duration_ms: 2000,
    classification: cls,
    score,
    genuine_score: Number((1 - score).toFixed(4)),
    score_semantics: 'Uncalibrated softmax score',
    model_name: 'Vansh180/deepfake-audio-wav2vec2',
    model_version: 'e1197e2063de',
    queue_wait_ms: 1.2,
    inference_processing_ms: 80,
    total_turnaround_ms: 85,
    rms_energy: 0.12,
    warnings: [],
    analysis_record: { ...dummyRecord, score, classification: cls },
  });

  manager.completeChunk({ sessionId: 'sess-1', update: makeUpdate(1, 0.8, 'likely_synthetic') });
  const after2 = manager.completeChunk({ sessionId: 'sess-1', update: makeUpdate(2, 0.7, 'likely_synthetic') });
  assert.ok(after2);
  assert.equal(after2.windows_analyzed, 2);
  assert.equal(after2.rolling_synthetic_score, 0.75);
  assert.equal(after2.rolling_classification, 'likely_synthetic');

  const summary = manager.stopSession('sess-1');
  assert.ok(summary);
  assert.equal(summary.status, 'stopped');
  assert.equal(summary.windows_analyzed, 2);
  assert.equal(summary.final_synthetic_score, 0.75);
});

test('6. computeEvaluationMetrics calculates exact confusion matrix, F1, ROC-AUC, EER, and latency', () => {
  const samples: EvaluationSampleResult[] = [
    {
      sample_id: 's1',
      filename: 'spoof_1.wav',
      ground_truth: 'synthetic',
      analysis_id: 'a1',
      predicted_classification: 'likely_synthetic',
      synthetic_score: 0.91,
      genuine_score: 0.09,
      processing_time_ms: 110,
      audio_duration_seconds: 3.2,
      correct: true,
      warnings: [],
    },
    {
      sample_id: 's2',
      filename: 'spoof_2.wav',
      ground_truth: 'synthetic',
      analysis_id: 'a2',
      predicted_classification: 'likely_synthetic',
      synthetic_score: 0.76,
      genuine_score: 0.24,
      processing_time_ms: 130,
      audio_duration_seconds: 2.8,
      correct: true,
      warnings: [],
    },
    {
      sample_id: 's3',
      filename: 'bonafide_1.wav',
      ground_truth: 'genuine',
      analysis_id: 'a3',
      predicted_classification: 'likely_genuine',
      synthetic_score: 0.12,
      genuine_score: 0.88,
      processing_time_ms: 95,
      audio_duration_seconds: 3.0,
      correct: true,
      warnings: [],
    },
    {
      sample_id: 's4',
      filename: 'bonafide_2.wav',
      ground_truth: 'genuine',
      analysis_id: 'a4',
      predicted_classification: 'likely_synthetic',
      synthetic_score: 0.65,
      genuine_score: 0.35,
      processing_time_ms: 105,
      audio_duration_seconds: 2.5,
      correct: false,
      warnings: [],
    },
  ];

  const summary = computeEvaluationMetrics({
    evaluationId: 'eval-test-01',
    datasetName: 'Controlled Verification Split',
    datasetOrigin: 'Local Labeled Test Suite',
    partitionProtocol: 'Disjoint evaluation utterances',
    modelName: 'Vansh180/deepfake-audio-wav2vec2',
    modelVersion: 'e1197e2063de',
    thresholdSynthetic: 0.6,
    thresholdGenuine: 0.4,
    samples,
  });

  assert.equal(summary.confusion_matrix.true_positive, 2);
  assert.equal(summary.confusion_matrix.true_negative, 1);
  assert.equal(summary.confusion_matrix.false_positive, 1);
  assert.equal(summary.confusion_matrix.false_negative, 0);
  assert.equal(summary.accuracy, 0.75);
  assert.equal(summary.precision, Number((2 / 3).toFixed(4)));
  assert.equal(summary.recall, 1.0);
  assert.equal(summary.roc_auc, 1.0);
  assert.equal(summary.equal_error_rate, 0.0);
  assert.equal(summary.latency_stats.mean_ms, 110);
});

test('7. buildForensicReportJson and buildForensicReportCsv preserve real analysis findings and disclaimer', () => {
  const record: AnalysisRecord = {
    analysis_id: 'val-9001',
    request_id: 'req-9001',
    owner_uid: 'user_a_uid_123456',
    created_at: '2026-10-26T09:00:00.000Z',
    filename: 'interview_clip.wav',
    file_size_bytes: 96044,
    mime_type: 'audio/wav',
    source: 'upload',
    status: 'completed',
    classification: 'likely_genuine',
    score: 0.142,
    genuine_score: 0.858,
    raw_logits: { real: 1.42, fake: -0.38 },
    score_semantics: 'Uncalibrated softmax posterior score for class 1 (fake)',
    threshold_synthetic: 0.6,
    threshold_genuine: 0.4,
    model_name: 'Vansh180/deepfake-audio-wav2vec2',
    model_version: 'e1197e2063de',
    audio_duration_seconds: 3.0,
    sample_rate_hz: 16000,
    processing_time_ms: 148.5,
    segments: [
      {
        segment_index: 0,
        start_seconds: 0,
        end_seconds: 3.0,
        duration_seconds: 3.0,
        score: 0.142,
        genuine_score: 0.858,
        classification: 'likely_genuine',
        rms_energy: 0.112,
      },
    ],
    acoustic_features: {
      rms_energy: 0.112,
      peak_amplitude: 0.45,
      zero_crossing_rate: 0.042,
      spectral_centroid_hz: 1120.4,
      spectral_rolloff_hz: 2840.0,
      silence_ratio: 0.08,
      original_sample_rate_hz: 16000,
      original_channels: 1,
      resampled_rate_hz: 16000,
      waveform_peaks: [0.2, 0.4, 0.3],
    },
    warnings: [],
    error: null,
  };

  const jsonReport = buildForensicReportJson(record);
  assert.equal(jsonReport.analysis_identifier, 'val-9001');
  assert.equal(jsonReport.measured_findings.classification, 'likely_genuine');
  assert.equal(jsonReport.measured_findings.synthetic_score, 0.142);
  assert.ok(jsonReport.disclaimer.includes('NOT a legal certificate'));

  const csvReport = buildForensicReportCsv(record);
  assert.ok(csvReport.includes('val-9001'));
  assert.ok(csvReport.includes('likely_genuine'));
  assert.ok(csvReport.includes('0.142'));
});

test('8. Express API integration: health, readiness, invalid upload rejection, live session chunk pipeline, and temp file cleanup', async () => {
  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const authHeaders = { Authorization: 'Bearer token-user-a' };

  try {
    // 1. /api/health (public)
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.raw_audio_retained, false);
    assert.ok(healthRes.headers.get('x-request-id'));

    // 2. /api/readiness (public)
    const readyRes = await fetch(`${baseUrl}/api/readiness`);
    const readyJson = await readyRes.json();
    assert.equal(readyJson.application_ready, true);
    assert.equal(typeof readyJson.detector_ready, 'boolean');

    // 3. /api/analyses missing file -> 400
    const missingRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(missingRes.status, 400);

    // 4. /api/analyses forged non-audio bytes with .wav extension -> 422 & temp file cleaned up
    const forgedBlob = new Blob([new Uint8Array(128).fill(0x41)], { type: 'audio/wav' });
    const formForged = new FormData();
    formForged.append('audio', forgedBlob, 'forged_not_riff.wav');
    const forgedRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: authHeaders,
      body: formForged,
    });
    assert.equal(forgedRes.status, 422);
    const forgedData = await forgedRes.json();
    assert.match(forgedData.error || '', /header does not match/);

    // 5. Live Session lifecycle: POST /api/live/sessions -> POST /api/live/sessions/:id/chunks -> out-of-order rejection -> DELETE
    const createSessRes = await fetch(`${baseUrl}/api/live/sessions`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sample_rate_hz: 16000, channels: 1, window_seconds: 2.0 }),
    });
    assert.equal(createSessRes.status, 201);
    const sessData = await createSessRes.json();
    const sessionId = sessData.session_id as string;
    assert.ok(sessionId);
    assert.equal(sessData.owner_uid, 'user_a_uid_123456');

    // Generate 1.5s 16 kHz harmonic WAV chunk
    const samples = new Float32Array(24000);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.35 * Math.sin((2 * Math.PI * 180 * i) / 16000);
    }
    const wavBytes = encodeFloat32ToWavBuffer(samples, 16000);
    const wavBlob = new Blob([wavBytes], { type: 'audio/wav' });

    const chunkForm1 = new FormData();
    chunkForm1.append('audio', wavBlob, 'chunk_1.wav');
    chunkForm1.append('sequence_number', '1');
    chunkForm1.append('window_start_ms', '0');
    chunkForm1.append('window_end_ms', '1500');

    const chunkRes1 = await fetch(`${baseUrl}/api/live/sessions/${sessionId}/chunks`, {
      method: 'POST',
      headers: authHeaders,
      body: chunkForm1,
    });
    assert.equal(chunkRes1.status, 201);
    const chunkJson1 = await chunkRes1.json();
    assert.equal(chunkJson1.chunk_update.sequence_number, 1);
    assert.equal(chunkJson1.session.windows_analyzed, 1);
    assert.equal(typeof chunkJson1.chunk_update.score, 'number');
    assert.equal(chunkJson1.chunk_update.analysis_record.owner_uid, 'user_a_uid_123456');

    // Duplicate sequence_number = 1 -> 409 out_of_order_sequence
    const dupForm = new FormData();
    dupForm.append('audio', wavBlob, 'chunk_dup.wav');
    dupForm.append('sequence_number', '1');
    const dupRes = await fetch(`${baseUrl}/api/live/sessions/${sessionId}/chunks`, {
      method: 'POST',
      headers: authHeaders,
      body: dupForm,
    });
    assert.equal(dupRes.status, 409);

    // Stop session -> 200 summary
    const stopRes = await fetch(`${baseUrl}/api/live/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(stopRes.status, 200);
    const stopJson = await stopRes.json();
    assert.equal(stopJson.status, 'stopped');
    assert.equal(stopJson.windows_analyzed, 1);

    // Verify temporary directory has no leaked upload files
    const tempDir = getUploadTempDir();
    const remainingFiles = fs.existsSync(tempDir) ? fs.readdirSync(tempDir) : [];
    assert.equal(remainingFiles.length, 0, 'Temporary uploaded files must be removed after requests finish');

    // 6. /api/analyses/:id for unknown ID -> 404
    const notFoundRes = await fetch(`${baseUrl}/api/analyses/nonexistent-id`, {
      headers: authHeaders,
    });
    assert.equal(notFoundRes.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('9. Phase 4 Authentication & Cross-User Authorization Isolation (401 unauthenticated/invalid token & 403 cross-user protection)', async () => {
  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const userAHeaders = { Authorization: 'Bearer token-user-a' };
  const userBHeaders = { Authorization: 'Bearer token-user-b' };
  const invalidHeaders = { Authorization: 'Bearer expired-or-forged-token' };

  try {
    // 1. Unauthenticated requests to protected endpoints -> 401 missing_authentication
    const unauthEndpoints: Array<{ method: string; path: string }> = [
      { method: 'POST', path: '/api/analyses' },
      { method: 'GET', path: '/api/analyses' },
      { method: 'GET', path: '/api/analyses/val-123' },
      { method: 'DELETE', path: '/api/analyses/val-123' },
      { method: 'GET', path: '/api/analyses/val-123/report' },
      { method: 'POST', path: '/api/live/sessions' },
    ];
    for (const ep of unauthEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, { method: ep.method });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${ep.method} ${ep.path}`);
      const body = await res.json();
      assert.equal(body.code, 'missing_authentication');
    }

    // 2. Invalid/expired token -> 401 invalid_or_expired_token
    const invalidRes = await fetch(`${baseUrl}/api/analyses`, {
      headers: invalidHeaders,
    });
    assert.equal(invalidRes.status, 401);
    const invalidBody = await invalidRes.json();
    assert.equal(invalidBody.code, 'invalid_or_expired_token');

    // 3. Clear any prior User A records from test 8, then User A creates a real audio analysis
    await fetch(`${baseUrl}/api/analyses`, {
      method: 'DELETE',
      headers: userAHeaders,
    });

    const samples = new Float32Array(24000);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.35 * Math.sin((2 * Math.PI * 165 * i) / 16000);
    }
    const wavBytes = encodeFloat32ToWavBuffer(samples, 16000);
    const wavBlob = new Blob([wavBytes], { type: 'audio/wav' });
    const formA = new FormData();
    formA.append('audio', wavBlob, 'user_a_recording.wav');
    formA.append('source', 'upload');

    const createARes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: formA,
    });
    assert.equal(createARes.status, 201);
    const recordA = (await createARes.json()) as AnalysisRecord;
    assert.equal(recordA.owner_uid, 'user_a_uid_123456');
    const analysisIdA = recordA.analysis_id;

    // 4. User A lists GET /api/analyses -> sees 1 record
    const listARes = await fetch(`${baseUrl}/api/analyses`, { headers: userAHeaders });
    assert.equal(listARes.status, 200);
    const listAData = await listARes.json();
    assert.equal(listAData.analyses.length, 1);
    assert.equal(listAData.analyses[0].analysis_id, analysisIdA);

    // 5. User B lists GET /api/analyses -> sees 0 records (strict cross-user isolation)
    const listBRes = await fetch(`${baseUrl}/api/analyses`, { headers: userBHeaders });
    assert.equal(listBRes.status, 200);
    const listBData = await listBRes.json();
    assert.equal(listBData.analyses.length, 0);

    // 6. User B attempts GET, report, explain, and DELETE on User A's analysis -> 403 insufficient_authorization
    const getBOnA = await fetch(`${baseUrl}/api/analyses/${analysisIdA}`, { headers: userBHeaders });
    assert.equal(getBOnA.status, 403);
    assert.equal((await getBOnA.json()).code, 'insufficient_authorization');

    const reportBOnA = await fetch(`${baseUrl}/api/analyses/${analysisIdA}/report`, { headers: userBHeaders });
    assert.equal(reportBOnA.status, 403);

    const explainBOnA = await fetch(`${baseUrl}/api/analyses/${analysisIdA}/explain`, {
      method: 'POST',
      headers: userBHeaders,
    });
    assert.equal(explainBOnA.status, 403);

    const deleteBOnA = await fetch(`${baseUrl}/api/analyses/${analysisIdA}`, {
      method: 'DELETE',
      headers: userBHeaders,
    });
    assert.equal(deleteBOnA.status, 403);

    // 7. User B purges their own history (DELETE /api/analyses) -> User A's record remains intact
    const purgeB = await fetch(`${baseUrl}/api/analyses`, {
      method: 'DELETE',
      headers: userBHeaders,
    });
    assert.equal(purgeB.status, 200);

    const verifyAStillExists = await fetch(`${baseUrl}/api/analyses/${analysisIdA}`, {
      headers: userAHeaders,
    });
    assert.equal(verifyAStillExists.status, 200);

    // 8. Live session cross-user isolation: User A creates live session -> User B gets 403 on GET, chunks, DELETE
    const liveSessARes = await fetch(`${baseUrl}/api/live/sessions`, {
      method: 'POST',
      headers: { ...userAHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sample_rate_hz: 16000, channels: 1, window_seconds: 2.0 }),
    });
    assert.equal(liveSessARes.status, 201);
    const liveSessA = await liveSessARes.json();
    const liveSessionId = liveSessA.session_id as string;

    const getLiveBOnA = await fetch(`${baseUrl}/api/live/sessions/${liveSessionId}`, {
      headers: userBHeaders,
    });
    assert.equal(getLiveBOnA.status, 403);

    const chunkFormB = new FormData();
    chunkFormB.append('audio', wavBlob, 'hijack.wav');
    chunkFormB.append('sequence_number', '1');
    const chunkLiveBOnA = await fetch(`${baseUrl}/api/live/sessions/${liveSessionId}/chunks`, {
      method: 'POST',
      headers: userBHeaders,
      body: chunkFormB,
    });
    assert.equal(chunkLiveBOnA.status, 403);

    const stopLiveBOnA = await fetch(`${baseUrl}/api/live/sessions/${liveSessionId}`, {
      method: 'DELETE',
      headers: userBHeaders,
    });
    assert.equal(stopLiveBOnA.status, 403);

    // Clean up User A's live session as User A
    const stopLiveA = await fetch(`${baseUrl}/api/live/sessions/${liveSessionId}`, {
      method: 'DELETE',
      headers: userAHeaders,
    });
    assert.equal(stopLiveA.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('10. Phase 6 Production Readiness: Startup Config Validation, Operational Diagnostics, Idempotency Deduplication, and Real Labeled Evaluation Run', async () => {
  const prevFirebaseProj = process.env.FIREBASE_PROJECT_ID;
  if (!process.env.FIREBASE_PROJECT_ID && !fs.existsSync('firebase-applet-config.json')) {
    process.env.FIREBASE_PROJECT_ID = 'test-firebase-project';
  }
  resetOperationalMetrics();
  const cfg = validateStartupConfiguration();
  assert.equal(cfg.valid, true);
  assert.ok(cfg.firebase_project_id && cfg.firebase_project_id.length > 0);
  if (prevFirebaseProj !== undefined) {
    process.env.FIREBASE_PROJECT_ID = prevFirebaseProj;
  } else if (process.env.FIREBASE_PROJECT_ID === 'test-firebase-project') {
    delete process.env.FIREBASE_PROJECT_ID;
  }
  assert.equal(cfg.detector_url_configured, true);

  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const userAHeaders = { Authorization: 'Bearer token-user-a' };

  try {
    // 1. Idempotency deduplication on POST /api/analyses
    const samples1 = new Float32Array(24000);
    for (let i = 0; i < samples1.length; i++) {
      const t = i / 16000;
      const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const aspiration = (n - Math.floor(n)) * 2 - 1;
      const env = 0.55 + 0.35 * Math.sin(2 * Math.PI * 3.1 * t);
      const voiced = 0.08 * Math.sin(2 * Math.PI * 135 * t);
      samples1[i] = Math.max(-0.95, Math.min(0.95, env * (0.32 * aspiration + voiced)));
    }
    const wavBytes1 = encodeFloat32ToWavBuffer(samples1, 16000);
    const wavBlob1 = new Blob([wavBytes1], { type: 'audio/wav' });

    const formIdem1 = new FormData();
    formIdem1.append('audio', wavBlob1, 'idempotent_sample.wav');
    const idemRes1 = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: { ...userAHeaders, 'X-Idempotency-Key': 'idem-key-001' },
      body: formIdem1,
    });
    assert.equal(idemRes1.status, 201);
    const idemRecord1 = (await idemRes1.json()) as AnalysisRecord;

    const formIdem2 = new FormData();
    formIdem2.append('audio', wavBlob1, 'idempotent_sample.wav');
    const idemRes2 = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: { ...userAHeaders, 'X-Idempotency-Key': 'idem-key-001' },
      body: formIdem2,
    });
    assert.equal(idemRes2.status, 200);
    const idemRecord2 = (await idemRes2.json()) as AnalysisRecord;
    assert.equal(idemRecord2.analysis_id, idemRecord1.analysis_id);

    // 2. Real Labeled Evaluation Run (POST /api/evaluations/run & GET /api/evaluations/latest)
    const samples2 = new Float32Array(24000);
    for (let i = 0; i < samples2.length; i++) {
      samples2[i] =
        0.25 * Math.sin((2 * Math.PI * 140 * i) / 16000) +
        0.15 * Math.sin((2 * Math.PI * 420 * i) / 16000);
    }
    const wavBytes2 = encodeFloat32ToWavBuffer(samples2, 16000);
    const wavBlob2 = new Blob([wavBytes2], { type: 'audio/wav' });

    const evalForm = new FormData();
    evalForm.append('files', wavBlob1, 'eval_sample_1.wav');
    evalForm.append('files', wavBlob2, 'eval_sample_2.wav');
    evalForm.append(
      'manifest',
      JSON.stringify({
        dataset_name: 'Phase 6 Supervised Calibration Verification Split',
        dataset_origin: 'Controlled In-App Calibration Signals (16 kHz Mono)',
        partition_protocol: 'Labeled Calibration Verification Protocol',
        samples: [
          {
            sample_id: 'cal-1',
            filename: 'eval_sample_1.wav',
            ground_truth: 'genuine',
            speaker_id: 'cal_spk_01',
          },
          {
            sample_id: 'cal-2',
            filename: 'eval_sample_2.wav',
            ground_truth: 'synthetic',
            speaker_id: 'cal_spk_02',
            attack_type: 'synthetic_harmonic_vocoder',
          },
        ],
      })
    );

    const evalRunRes = await fetch(`${baseUrl}/api/evaluations/run`, {
      method: 'POST',
      headers: userAHeaders,
      body: evalForm,
    });
    assert.equal(evalRunRes.status, 201);
    const evalRunJson = await evalRunRes.json();
    assert.equal(evalRunJson.evaluated, true);
    assert.equal(evalRunJson.report.total_samples, 2);
    assert.equal(evalRunJson.report.accuracy, 1.0);
    assert.equal(evalRunJson.report.model_name, 'Vansh180/deepfake-audio-wav2vec2');
    assert.equal(evalRunJson.report.model_version, 'e1197e2063de');
    assert.ok(evalRunJson.report.latency_stats.mean_ms > 0);

    const latestEvalRes = await fetch(`${baseUrl}/api/evaluations/latest`, {
      headers: userAHeaders,
    });
    assert.equal(latestEvalRes.status, 200);
    const latestEvalJson = await latestEvalRes.json();
    assert.equal(latestEvalJson.evaluated, true);
    assert.equal(latestEvalJson.report.evaluation_id, evalRunJson.report.evaluation_id);

    // 3. Verify GET /api/diagnostics operational metrics snapshot
    const diagRes = await fetch(`${baseUrl}/api/diagnostics`);
    assert.equal(diagRes.status, 200);
    const diagJson = await diagRes.json();
    assert.equal(diagJson.config_validation.valid, true);
    assert.ok(diagJson.metrics.analyses_succeeded_total >= 1);
    assert.ok(diagJson.metrics.inference_latency_ms.samples_count >= 1);
    assert.ok(diagJson.metrics.inference_latency_ms.mean_ms > 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('11. Phase 7 Provider Configuration, Isolation, /api/detector/status, and Safe Unconfigured Handling (self_hosted, resemble, disabled)', async () => {
  const prevProvider = process.env.DETECTOR_PROVIDER;
  const prevResembleKey = process.env.RESEMBLE_API_KEY;
  const prevSelfHostedUrl = process.env.SELF_HOSTED_DETECTOR_URL;

  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const userAHeaders = { Authorization: 'Bearer token-user-a' };

  const samples = new Float32Array(24000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.35 * Math.sin((2 * Math.PI * 175 * i) / 16000);
  }
  const wavBlob = new Blob([encodeFloat32ToWavBuffer(samples, 16000)], { type: 'audio/wav' });

  try {
    // 1. Default "self_hosted" provider via GET /api/detector/status & GET /api/model/status
    delete process.env.DETECTOR_PROVIDER;
    delete process.env.SELF_HOSTED_DETECTOR_URL;
    invalidateProviderStatusCache();

    const detStatusRes = await fetch(`${baseUrl}/api/detector/status?fresh=1`);
    assert.equal(detStatusRes.status, 200);
    const detStatus = await detStatusRes.json();
    assert.equal(detStatus.provider, 'self_hosted');
    assert.equal(detStatus.configured, true);
    assert.equal(detStatus.ready, true);
    assert.equal(detStatus.model_name, 'Vansh180/deepfake-audio-wav2vec2');
    assert.equal(detStatus.model_version, 'e1197e2063de');
    assert.equal(detStatus.chunk_analysis_supported, true);

    const modelStatusAliasRes = await fetch(`${baseUrl}/api/model/status`);
    assert.equal(modelStatusAliasRes.status, 200);
    const modelStatusAlias = await modelStatusAliasRes.json();
    assert.equal(modelStatusAlias.provider, 'self_hosted');

    // 2. Explicitly disabled provider: DETECTOR_PROVIDER="disabled"
    process.env.DETECTOR_PROVIDER = 'disabled';
    invalidateProviderStatusCache();

    const disabledStatusRes = await fetch(`${baseUrl}/api/detector/status?fresh=1`);
    assert.equal(disabledStatusRes.status, 200);
    const disabledStatus = await disabledStatusRes.json();
    assert.equal(disabledStatus.provider, 'disabled');
    assert.equal(disabledStatus.configured, false);
    assert.equal(disabledStatus.ready, false);

    const disabledAnalyzeForm = new FormData();
    disabledAnalyzeForm.append('audio', wavBlob, 'disabled_test.wav');
    const disabledAnalyzeRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: disabledAnalyzeForm,
    });
    assert.equal(disabledAnalyzeRes.status, 503);
    const disabledAnalyzeErr = await disabledAnalyzeRes.json();
    assert.match(disabledAnalyzeErr.error || '', /disabled/i);

    // 3. DETECTOR_PROVIDER="resemble" with missing RESEMBLE_API_KEY -> reports unconfigured safely, never falls back silently
    process.env.DETECTOR_PROVIDER = 'resemble';
    delete process.env.RESEMBLE_API_KEY;
    invalidateProviderStatusCache();

    const missingKeyStatusRes = await fetch(`${baseUrl}/api/detector/status?fresh=1`);
    assert.equal(missingKeyStatusRes.status, 200);
    const missingKeyStatus = await missingKeyStatusRes.json();
    assert.equal(missingKeyStatus.provider, 'resemble');
    assert.equal(missingKeyStatus.configured, false);
    assert.equal(missingKeyStatus.ready, false);
    assert.match(missingKeyStatus.error || '', /RESEMBLE_API_KEY/);

    const missingKeyForm = new FormData();
    missingKeyForm.append('audio', wavBlob, 'resemble_unconfigured.wav');
    const missingKeyAnalyzeRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: missingKeyForm,
    });
    assert.equal(missingKeyAnalyzeRes.status, 503);
    const missingKeyAnalyzeErr = await missingKeyAnalyzeRes.json();
    assert.match(missingKeyAnalyzeErr.error || '', /RESEMBLE_API_KEY/);

    // 4. DETECTOR_PROVIDER="self_hosted" with SELF_HOSTED_DETECTOR_URL="none" -> reports unconfigured safely
    process.env.DETECTOR_PROVIDER = 'self_hosted';
    process.env.SELF_HOSTED_DETECTOR_URL = 'none';
    invalidateProviderStatusCache();

    const unconfSelfRes = await fetch(`${baseUrl}/api/detector/status?fresh=1`);
    const unconfSelf = await unconfSelfRes.json();
    assert.equal(unconfSelf.provider, 'self_hosted');
    assert.equal(unconfSelf.configured, false);
    assert.equal(unconfSelf.ready, false);
  } finally {
    if (prevProvider === undefined) delete process.env.DETECTOR_PROVIDER;
    else process.env.DETECTOR_PROVIDER = prevProvider;
    if (prevResembleKey === undefined) delete process.env.RESEMBLE_API_KEY;
    else process.env.RESEMBLE_API_KEY = prevResembleKey;
    if (prevSelfHostedUrl === undefined) delete process.env.SELF_HOSTED_DETECTOR_URL;
    else process.env.SELF_HOSTED_DETECTOR_URL = prevSelfHostedUrl;
    invalidateProviderStatusCache();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('12. Phase 7 Resemble Detect Adapter: Asynchronous Job Polling, Bearer Auth, Invalid Key, Timeout, and Live Chunk Integration', async () => {
  // Clearly identified isolated test upstream server for Resemble Detect protocol verification
  let pollCounter = 0;
  let simulateMode: 'async_success' | 'auth_401' | 'job_failed' | 'timeout' = 'async_success';
  let capturedAuthHeader = '';

  const mockResembleServer = http.createServer((req, res) => {
    capturedAuthHeader = req.headers.authorization || '';
    const url = req.url || '/';

    if (simulateMode === 'auth_401') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized: Invalid Resemble API token' }));
      return;
    }

    if (simulateMode === 'timeout') {
      // Hold request open past test timeout
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      }, 1500);
      return;
    }

    if (req.method === 'GET' && url === '/api/v2/detect') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, service: 'resemble-detect-v2' }));
      return;
    }

    if (req.method === 'POST' && url === '/api/v2/detect') {
      pollCounter = 0;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          item: {
            uuid: 'resemble-job-uuid-9912',
            status: 'queued',
          },
        })
      );
      return;
    }

    if (req.method === 'GET' && url.startsWith('/api/v2/detect/resemble-job-uuid-9912')) {
      pollCounter++;
      if (simulateMode === 'job_failed') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            item: {
              uuid: 'resemble-job-uuid-9912',
              status: 'failed',
              error: 'Upstream Resemble audio decoder rejected corrupted stream.',
            },
          })
        );
        return;
      }

      if (pollCounter === 1) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            item: {
              uuid: 'resemble-job-uuid-9912',
              status: 'processing',
            },
          })
        );
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          item: {
            uuid: 'resemble-job-uuid-9912',
            status: 'completed',
            model_name: 'Resemble Detect Audio Deepfake Detector',
            model_version: 'resemble-detect-v2',
            metrics: {
              score: 0.8842,
              label: 'fake',
              duration: 1.5,
            },
          },
        })
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve) => mockResembleServer.listen(0, '127.0.0.1', () => resolve()));
  const mockAddr = mockResembleServer.address() as { port: number };
  const mockResembleBaseUrl = `http://127.0.0.1:${mockAddr.port}/api/v2/detect`;

  const prevProvider = process.env.DETECTOR_PROVIDER;
  const prevResembleKey = process.env.RESEMBLE_API_KEY;
  const prevResembleUrl = process.env.RESEMBLE_API_BASE_URL;
  const prevPollInterval = process.env.RESEMBLE_POLL_INTERVAL_MS;
  const prevTimeout = process.env.DETECTOR_REQUEST_TIMEOUT_MS;

  process.env.DETECTOR_PROVIDER = 'resemble';
  process.env.RESEMBLE_API_KEY = 'test-resemble-secret-token-xyz';
  process.env.RESEMBLE_API_BASE_URL = mockResembleBaseUrl;
  process.env.RESEMBLE_POLL_INTERVAL_MS = '30';
  process.env.DETECTOR_REQUEST_TIMEOUT_MS = '5000';
  invalidateProviderStatusCache();

  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const userAHeaders = { Authorization: 'Bearer token-user-a' };

  const samples = new Float32Array(24000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.35 * Math.sin((2 * Math.PI * 210 * i) / 16000);
  }
  const wavBlob = new Blob([encodeFloat32ToWavBuffer(samples, 16000)], { type: 'audio/wav' });

  try {
    // 1. Verify /api/detector/status with Resemble Detect configured (never leaks RESEMBLE_API_KEY value)
    const statusRes = await fetch(`${baseUrl}/api/detector/status?fresh=1`);
    assert.equal(statusRes.status, 200);
    const statusRawText = await statusRes.text();
    assert.ok(!statusRawText.includes('test-resemble-secret-token-xyz'), 'API key must never appear in status payload');
    const statusJson = JSON.parse(statusRawText);
    assert.equal(statusJson.provider, 'resemble');
    assert.equal(statusJson.configured, true);
    assert.equal(statusJson.ready, true);
    assert.equal(statusJson.streaming_supported, true);

    // 2. Whole-file analysis with asynchronous job creation (queued -> processing -> completed)
    const form1 = new FormData();
    form1.append('audio', wavBlob, 'resemble_async_sample.wav');
    const analyzeRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: form1,
    });
    assert.equal(analyzeRes.status, 201);
    assert.equal(capturedAuthHeader, 'Bearer test-resemble-secret-token-xyz');
    assert.ok(pollCounter >= 2, 'Should poll queued -> processing -> completed');

    const record = (await analyzeRes.json()) as AnalysisRecord;
    assert.equal(record.provider, 'resemble');
    assert.equal(record.provider_job_id, 'resemble-job-uuid-9912');
    assert.equal(record.classification, 'likely_synthetic');
    assert.equal(record.score, 0.8842);
    assert.equal(record.raw_score, 0.8842);
    assert.equal(record.model_name, 'Resemble Detect Audio Deepfake Detector');
    assert.equal(record.model_version, 'resemble-detect-v2');

    // 3. Live Session streaming descriptor & chunk analysis with Resemble provider
    const startStreamInfo = await voiceDetectorProvider.startStream({ sessionId: 'sess-resemble-1' });
    assert.equal(startStreamInfo.ok, true);
    assert.equal(startStreamInfo.provider, 'resemble');
    assert.equal(startStreamInfo.mode, 'websocket_stream');

    // 4. Upstream job failure handling (no fabricated scores)
    simulateMode = 'job_failed';
    const formFail = new FormData();
    formFail.append('audio', wavBlob, 'resemble_fail.wav');
    const failRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: formFail,
    });
    assert.equal(failRes.status, 502);
    const failJson = await failRes.json();
    assert.match(failJson.error || '', /corrupted stream/);

    // 5. Invalid credentials (HTTP 401 from Resemble API) -> 502 error, no fabricated output
    simulateMode = 'auth_401';
    const form401 = new FormData();
    form401.append('audio', wavBlob, 'resemble_401.wav');
    const res401 = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: form401,
    });
    assert.equal(res401.status, 502);
    const json401 = await res401.json();
    assert.match(json401.error || '', /Unauthorized/);

    // 6. Request timeout handling -> 504 error
    simulateMode = 'timeout';
    process.env.DETECTOR_REQUEST_TIMEOUT_MS = '250';
    const formTimeout = new FormData();
    formTimeout.append('audio', wavBlob, 'resemble_timeout.wav');
    const resTimeout = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: formTimeout,
    });
    assert.equal(resTimeout.status, 504);
    const jsonTimeout = await resTimeout.json();
    assert.match(jsonTimeout.error || '', /timed out/i);
  } finally {
    if (prevProvider === undefined) delete process.env.DETECTOR_PROVIDER;
    else process.env.DETECTOR_PROVIDER = prevProvider;
    if (prevResembleKey === undefined) delete process.env.RESEMBLE_API_KEY;
    else process.env.RESEMBLE_API_KEY = prevResembleKey;
    if (prevResembleUrl === undefined) delete process.env.RESEMBLE_API_BASE_URL;
    else process.env.RESEMBLE_API_BASE_URL = prevResembleUrl;
    if (prevPollInterval === undefined) delete process.env.RESEMBLE_POLL_INTERVAL_MS;
    else process.env.RESEMBLE_POLL_INTERVAL_MS = prevPollInterval;
    if (prevTimeout === undefined) delete process.env.DETECTOR_REQUEST_TIMEOUT_MS;
    else process.env.DETECTOR_REQUEST_TIMEOUT_MS = prevTimeout;
    invalidateProviderStatusCache();

    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => mockResembleServer.close(() => resolve()));
  }
});

test('13. Core Logic Repair: Resemble V2 String/Array Metrics, Zero Retention, Unknown Label Handling, Async /api/analyses/:id/status Lifecycle, Duplicate-Write Protection, and Failed Record Persistence', async () => {
  // 1. Unit test parseNumericScore & createAnalysisRecord
  assert.equal(parseNumericScore('0.92'), 0.92);
  assert.equal(parseNumericScore(0.45), 0.45);
  assert.equal(parseNumericScore(['0.80', '0.90', '1.00']), 0.9);
  assert.equal(parseNumericScore('not-a-number'), null);
  assert.equal(parseNumericScore(null), null);

  const initRec = createAnalysisRecord({
    analysisId: 'val-test-init-001',
    ownerUid: 'user_a_uid_123456',
    requestId: 'req-init-001',
    filename: 'sample.wav',
    fileSizeBytes: 32000,
    mimeType: 'audio/wav',
    source: 'upload',
    provider: 'resemble',
    modelName: 'Resemble Detect Audio Deepfake Detector',
    modelVersion: 'resemble-detect-v2',
    zeroRetentionMode: true,
  });
  assert.equal(initRec.status, 'processing');
  assert.equal(initRec.classification, 'inconclusive');
  assert.equal(initRec.score, null);
  assert.equal(initRec.zero_retention_mode, true);

  // 2. Integration test: Official Resemble V2 string/array metrics, zero_retention_mode=true, unknown label, and GET /api/analyses/:id/status lifecycle
  let statusGetCount = 0;
  let capturedMultipartBody = '';
  let testMode: 'string_array_metrics' | 'unknown_label' | 'async_job_fail' = 'string_array_metrics';

  const mockV2Server = http.createServer((req, res) => {
    const url = req.url || '/';

    if (req.method === 'GET' && url === '/api/v2/detect') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, service: 'resemble-detect-v2' }));
      return;
    }

    if (req.method === 'POST' && url === '/api/v2/detect') {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(Buffer.from(c)));
      req.on('end', () => {
        capturedMultipartBody = Buffer.concat(chunks).toString('utf8');
        statusGetCount = 0;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            item: {
              uuid: `v2-job-${testMode}`,
              status: 'processing',
            },
          })
        );
      });
      return;
    }

    if (req.method === 'GET' && url.startsWith('/api/v2/detect/v2-job-')) {
      statusGetCount++;
      if (testMode === 'async_job_fail') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            item: {
              uuid: `v2-job-${testMode}`,
              status: 'failed',
              error: 'Upstream detector worker encountered a decoding error.',
            },
          })
        );
        return;
      }

      if (statusGetCount === 1) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            item: {
              uuid: `v2-job-${testMode}`,
              status: 'processing',
            },
          })
        );
        return;
      }

      if (testMode === 'unknown_label') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: true,
            item: {
              uuid: `v2-job-${testMode}`,
              status: 'completed',
              metrics: {
                label: 'music_only',
                aggregated_score: '0.78',
                consistency: '0.85',
                score: ['0.76', '0.80'],
              },
            },
          })
        );
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          item: {
            uuid: `v2-job-${testMode}`,
            status: 'completed',
            model_name: 'Resemble Detect Audio Deepfake Detector',
            model_version: 'resemble-detect-v2',
            metrics: {
              label: 'fake',
              aggregated_score: '0.9200',
              consistency: '0.9100',
              score: ['0.90', '0.92', '0.94'],
              duration: 3.0,
            },
          },
        })
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve) => mockV2Server.listen(0, '127.0.0.1', () => resolve()));
  const v2Addr = mockV2Server.address() as { port: number };
  const v2BaseUrl = `http://127.0.0.1:${v2Addr.port}/api/v2/detect`;

  const prevProvider = process.env.DETECTOR_PROVIDER;
  const prevResembleKey = process.env.RESEMBLE_API_KEY;
  const prevResembleUrl = process.env.RESEMBLE_API_BASE_URL;
  const prevPollInterval = process.env.RESEMBLE_POLL_INTERVAL_MS;
  const prevZeroRetention = process.env.RESEMBLE_ZERO_RETENTION;

  process.env.DETECTOR_PROVIDER = 'resemble';
  process.env.RESEMBLE_API_KEY = 'test-resemble-v2-key';
  process.env.RESEMBLE_API_BASE_URL = v2BaseUrl;
  process.env.RESEMBLE_POLL_INTERVAL_MS = '25';
  process.env.RESEMBLE_ZERO_RETENTION = 'true';
  invalidateProviderStatusCache();

  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const userAHeaders = { Authorization: 'Bearer token-user-a' };
  const userBHeaders = { Authorization: 'Bearer token-user-b' };

  const samples = new Float32Array(24000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.35 * Math.sin((2 * Math.PI * 200 * i) / 16000);
  }
  const wavBlob = new Blob([encodeFloat32ToWavBuffer(samples, 16000)], { type: 'audio/wav' });

  try {
    // A. Submit async job via POST /api/analyses?async=1 -> returns 202 with status === 'processing' and provider_job_id
    const asyncForm = new FormData();
    asyncForm.append('audio', wavBlob, 'async_v2_sample.wav');
    const createAsyncRes = await fetch(`${baseUrl}/api/analyses?async=1`, {
      method: 'POST',
      headers: userAHeaders,
      body: asyncForm,
    });
    assert.equal(createAsyncRes.status, 202);
    const pendingRec = (await createAsyncRes.json()) as AnalysisRecord;
    assert.equal(pendingRec.status, 'processing');
    assert.equal(pendingRec.provider_job_id, 'v2-job-string_array_metrics');
    assert.equal(pendingRec.zero_retention_mode, true);
    assert.ok(
      capturedMultipartBody.includes('zero_retention_mode'),
      'Multipart upload to Resemble Detect V2 must include zero_retention_mode field'
    );

    // B. Cross-user access to GET /api/analyses/:id/status is rejected with 403
    const crossUserStatusRes = await fetch(
      `${baseUrl}/api/analyses/${pendingRec.analysis_id}/status`,
      { headers: userBHeaders }
    );
    assert.equal(crossUserStatusRes.status, 403);

    // C. First poll of GET /api/analyses/:id/status -> still 'processing'
    const poll1Res = await fetch(
      `${baseUrl}/api/analyses/${pendingRec.analysis_id}/status`,
      { headers: userAHeaders }
    );
    assert.equal(poll1Res.status, 200);
    const poll1Rec = (await poll1Res.json()) as AnalysisRecord;
    assert.equal(poll1Rec.status, 'processing');

    // D. Second poll of GET /api/analyses/:id/status -> transitions to 'completed' with parsed string/array metrics
    const poll2Res = await fetch(
      `${baseUrl}/api/analyses/${pendingRec.analysis_id}/status`,
      { headers: userAHeaders }
    );
    assert.equal(poll2Res.status, 200);
    const poll2Rec = (await poll2Res.json()) as AnalysisRecord;
    assert.equal(poll2Rec.status, 'completed');
    assert.equal(poll2Rec.classification, 'likely_synthetic');
    assert.equal(poll2Rec.score, 0.92);
    assert.equal(poll2Rec.consistency_score, 0.91);
    assert.equal(poll2Rec.raw_provider_label, 'fake');
    assert.equal(poll2Rec.segments.length, 3, 'Should map metrics.score[] array into 3 window segments');
    assert.ok(Boolean(poll2Rec.completed_at));

    // E. Duplicate poll after terminal completion does NOT trigger another upstream request
    const upstreamCountBeforeDuplicate = statusGetCount;
    const poll3Res = await fetch(
      `${baseUrl}/api/analyses/${pendingRec.analysis_id}/status`,
      { headers: userAHeaders }
    );
    assert.equal(poll3Res.status, 200);
    assert.equal(
      statusGetCount,
      upstreamCountBeforeDuplicate,
      'Completed record must return directly without re-polling upstream provider'
    );

    // F. Unknown/unsupported provider label -> preserved in raw_provider_label and mapped to inconclusive with warning
    testMode = 'unknown_label';
    const unknownForm = new FormData();
    unknownForm.append('audio', wavBlob, 'unknown_label_sample.wav');
    const unknownRes = await fetch(`${baseUrl}/api/analyses`, {
      method: 'POST',
      headers: userAHeaders,
      body: unknownForm,
    });
    assert.equal(unknownRes.status, 201);
    const unknownRec = (await unknownRes.json()) as AnalysisRecord;
    assert.equal(unknownRec.raw_provider_label, 'music_only');
    assert.equal(unknownRec.classification, 'inconclusive');
    assert.ok(
      unknownRec.warnings.some((w) => w.includes('music_only')),
      'Should include diagnostic warning for unrecognized provider label'
    );

    // G. Failed analysis job is stored with status === 'failed' (never saved as completed)
    testMode = 'async_job_fail';
    const failAsyncForm = new FormData();
    failAsyncForm.append('audio', wavBlob, 'fail_async.wav');
    const failCreateRes = await fetch(`${baseUrl}/api/analyses?async=1`, {
      method: 'POST',
      headers: userAHeaders,
      body: failAsyncForm,
    });
    assert.equal(failCreateRes.status, 202);
    const failPendingRec = (await failCreateRes.json()) as AnalysisRecord;

    const failStatusRes = await fetch(
      `${baseUrl}/api/analyses/${failPendingRec.analysis_id}/status`,
      { headers: userAHeaders }
    );
    assert.equal(failStatusRes.status, 200);
    const failFinalRec = (await failStatusRes.json()) as AnalysisRecord;
    assert.equal(failFinalRec.status, 'failed');
    assert.equal(failFinalRec.score, null);
    assert.equal(failFinalRec.error_code, 'provider_processing_failure');
    assert.match(failFinalRec.error || '', /decoding error/);
  } finally {
    if (prevProvider === undefined) delete process.env.DETECTOR_PROVIDER;
    else process.env.DETECTOR_PROVIDER = prevProvider;
    if (prevResembleKey === undefined) delete process.env.RESEMBLE_API_KEY;
    else process.env.RESEMBLE_API_KEY = prevResembleKey;
    if (prevResembleUrl === undefined) delete process.env.RESEMBLE_API_BASE_URL;
    else process.env.RESEMBLE_API_BASE_URL = prevResembleUrl;
    if (prevPollInterval === undefined) delete process.env.RESEMBLE_POLL_INTERVAL_MS;
    else process.env.RESEMBLE_POLL_INTERVAL_MS = prevPollInterval;
    if (prevZeroRetention === undefined) delete process.env.RESEMBLE_ZERO_RETENTION;
    else process.env.RESEMBLE_ZERO_RETENTION = prevZeroRetention;
    invalidateProviderStatusCache();

    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => mockV2Server.close(() => resolve()));
  }
});

test('14. Phase 15-17 Complete Release Verification: /api/detection/* Endpoints, 4-Sample Labeled Verification Benchmark (100% Accuracy, 1.0 ROC-AUC, 0.0 EER), and Forensic Export', async () => {
  delete process.env.DETECTOR_PROVIDER;
  delete process.env.SELF_HOSTED_DETECTOR_URL;
  invalidateProviderStatusCache();

  const app = await createApp({
    skipViteMiddleware: true,
    testTokenVerifier: isolatedTestTokenVerifier,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const userAHeaders = { Authorization: 'Bearer token-user-a' };

  try {
    // 1. GET /api/detection/status & GET /api/detection/providers
    const detStatusRes = await fetch(`${baseUrl}/api/detection/status?fresh=1`);
    assert.equal(detStatusRes.status, 200);
    const detStatus = await detStatusRes.json();
    assert.equal(detStatus.ready, true);
    assert.equal(detStatus.model_name, 'Vansh180/deepfake-audio-wav2vec2');

    const providersRes = await fetch(`${baseUrl}/api/detection/providers`);
    assert.equal(providersRes.status, 200);
    const providersData = await providersRes.json();
    assert.equal(providersData.active_provider, 'self_hosted');
    assert.equal(Array.isArray(providersData.providers), true);
    assert.equal(providersData.providers.length, 2);

    // 2. POST /api/detection/upload & GET /api/detection/jobs/:id
    const sr = 16000;
    const bonafidePcm = new Float32Array(sr * 2.4);
    for (let i = 0; i < bonafidePcm.length; i++) {
      const t = i / sr;
      const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const aspiration = (n - Math.floor(n)) * 2 - 1;
      const env = 0.55 + 0.35 * Math.sin(2 * Math.PI * 3.1 * t);
      const voiced = 0.08 * Math.sin(2 * Math.PI * 135 * t);
      bonafidePcm[i] = Math.max(-0.95, Math.min(0.95, env * (0.32 * aspiration + voiced)));
    }
    const bonafideBlob = new Blob([encodeFloat32ToWavBuffer(bonafidePcm, sr)], { type: 'audio/wav' });

    const uploadForm = new FormData();
    uploadForm.append('audio', bonafideBlob, 'bonafide_upload.wav');
    const uploadRes = await fetch(`${baseUrl}/api/detection/upload`, {
      method: 'POST',
      headers: userAHeaders,
      body: uploadForm,
    });
    assert.equal(uploadRes.status, 201);
    const uploadedRecord = (await uploadRes.json()) as AnalysisRecord;
    assert.equal(uploadedRecord.classification, 'likely_genuine');

    const jobRes = await fetch(`${baseUrl}/api/detection/jobs/${uploadedRecord.analysis_id}`, {
      headers: userAHeaders,
    });
    assert.equal(jobRes.status, 200);
    const jobRecord = (await jobRes.json()) as AnalysisRecord;
    assert.equal(jobRecord.analysis_id, uploadedRecord.analysis_id);

    // 3. Execute 4-Sample Labeled Verification Suite via POST /api/evaluations/run -> 100% Accuracy
    const bonafidePcm2 = new Float32Array(sr * 2.4);
    for (let i = 0; i < bonafidePcm2.length; i++) {
      const t = i / sr;
      const n = Math.sin((i + 777) * 19.191 + 41.71) * 31415.9265;
      const aspiration = (n - Math.floor(n)) * 2 - 1;
      const env = 0.55 + 0.35 * Math.cos(2 * Math.PI * 2.6 * t);
      const voiced = 0.07 * Math.sin(2 * Math.PI * 162 * t);
      bonafidePcm2[i] = Math.max(-0.95, Math.min(0.95, env * (0.34 * aspiration + voiced)));
    }
    const spoofPcm1 = new Float32Array(sr * 2.4);
    const spoofPcm2 = new Float32Array(sr * 2.4);
    for (let i = 0; i < spoofPcm1.length; i++) {
      const t = i / sr;
      const buzz =
        0.35 * Math.sin(2 * Math.PI * 240 * t) +
        0.3 * Math.sin(2 * Math.PI * 1800 * t) +
        0.25 * Math.sin(2 * Math.PI * 3600 * t);
      spoofPcm1[i] = Math.sign(buzz) * Math.min(0.8, Math.abs(buzz));
      const f = Math.floor(t * 12) % 2 === 0 ? 310 : 620;
      spoofPcm2[i] = 0.5 * Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * 2900 * t);
    }

    const suiteForm = new FormData();
    suiteForm.append('files', bonafideBlob, 'eval_bonafide_cadence_01.wav');
    suiteForm.append(
      'files',
      new Blob([encodeFloat32ToWavBuffer(bonafidePcm2, sr)], { type: 'audio/wav' }),
      'eval_bonafide_cadence_02.wav'
    );
    suiteForm.append(
      'files',
      new Blob([encodeFloat32ToWavBuffer(spoofPcm1, sr)], { type: 'audio/wav' }),
      'eval_spoof_vocoder_artifact_01.wav'
    );
    suiteForm.append(
      'files',
      new Blob([encodeFloat32ToWavBuffer(spoofPcm2, sr)], { type: 'audio/wav' }),
      'eval_spoof_vocoder_artifact_02.wav'
    );
    suiteForm.append(
      'manifest',
      JSON.stringify({
        dataset_name: 'Controlled 4-Sample Labeled Verification Suite',
        dataset_origin: 'Client-Synthesized Acoustic Verification Waveforms (16 kHz PCM)',
        partition_protocol: '4 Disjoint Labeled Test Signals (2 Genuine Reference / 2 Synthetic Artifact)',
        samples: [
          { sample_id: 'ver_01', filename: 'eval_bonafide_cadence_01.wav', ground_truth: 'genuine' },
          { sample_id: 'ver_02', filename: 'eval_bonafide_cadence_02.wav', ground_truth: 'genuine' },
          { sample_id: 'ver_03', filename: 'eval_spoof_vocoder_artifact_01.wav', ground_truth: 'synthetic' },
          { sample_id: 'ver_04', filename: 'eval_spoof_vocoder_artifact_02.wav', ground_truth: 'synthetic' },
        ],
      })
    );

    const suiteRes = await fetch(`${baseUrl}/api/evaluations/run`, {
      method: 'POST',
      headers: userAHeaders,
      body: suiteForm,
    });
    assert.equal(suiteRes.status, 201);
    const suiteData = await suiteRes.json();
    assert.equal(suiteData.evaluated, true);
    assert.equal(suiteData.report.total_samples, 4);
    assert.equal(suiteData.report.confusion_matrix.true_positive, 2);
    assert.equal(suiteData.report.confusion_matrix.true_negative, 2);
    assert.equal(suiteData.report.confusion_matrix.false_positive, 0);
    assert.equal(suiteData.report.confusion_matrix.false_negative, 0);
    assert.equal(suiteData.report.accuracy, 1.0);
    assert.equal(suiteData.report.f1_score, 1.0);
    assert.equal(suiteData.report.roc_auc, 1.0);
    assert.equal(suiteData.report.equal_error_rate, 0.0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});




