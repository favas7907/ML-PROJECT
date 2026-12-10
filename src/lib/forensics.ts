import type {
  AnalysisRecord,
  ClassificationLabel,
  ConfusionMatrix,
  EvaluationSampleResult,
  EvaluationSummaryReport,
  LiveChunkAnalysisUpdate,
  LiveSessionState,
  LiveSessionSummary,
} from '../types/forensics';

export const ACCEPTED_AUDIO_EXTENSIONS = ['.wav', '.mp3', '.flac', '.ogg', '.m4a', '.webm'] as const;

export const ACCEPTED_MIME_PREFIXES = [
  'audio/',
  'video/webm',
  'video/mp4',
  'application/ogg',
  'application/octet-stream',
] as const;

export interface AudioFileValidationInput {
  filename: string;
  sizeBytes: number;
  mimeType?: string;
  maxFileSizeMb?: number;
  headerBytes?: Uint8Array;
}

export interface AudioFileValidationResult {
  valid: boolean;
  extension: string;
  detectedContainer: string | null;
  error: string | null;
}

/**
 * Inspect magic header bytes to verify authentic audio container format
 * rather than trusting filename or browser MIME type alone.
 */
export function detectAudioContainerFromBytes(bytes: Uint8Array): string | null {
  if (!bytes || bytes.length < 4) return null;

  // RIFF....WAVE
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return 'WAV';
  }

  // fLaC
  if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
    return 'FLAC';
  }

  // OggS
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return 'OGG';
  }

  // ID3 tag or MPEG sync word (0xFFE0)
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return 'MP3';
  }

  // ISO Base Media File Format (ftyp at offset 4) -> M4A / MP4
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return 'M4A';
  }

  // EBML header (0x1A 0x45 0xDF 0xA3) -> WEBM / Matroska
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'WEBM';
  }

  return null;
}

export function validateAudioUploadInput(input: AudioFileValidationInput): AudioFileValidationResult {
  const maxMb = input.maxFileSizeMb ?? 25;
  const maxBytes = maxMb * 1024 * 1024;
  const trimmedName = (input.filename || '').trim();

  if (!trimmedName) {
    return { valid: false, extension: '', detectedContainer: null, error: 'Filename is missing.' };
  }

  const dotIdx = trimmedName.lastIndexOf('.');
  const extension = dotIdx >= 0 ? trimmedName.slice(dotIdx).toLowerCase() : '';

  if (!ACCEPTED_AUDIO_EXTENSIONS.includes(extension as (typeof ACCEPTED_AUDIO_EXTENSIONS)[number])) {
    return {
      valid: false,
      extension,
      detectedContainer: null,
      error: `Unsupported file extension "${extension || 'none'}". Supported formats: WAV, MP3, FLAC, OGG, M4A, WEBM.`,
    };
  }

  if (input.sizeBytes <= 0) {
    return {
      valid: false,
      extension,
      detectedContainer: null,
      error: 'Uploaded audio file is empty (0 bytes).',
    };
  }

  if (input.sizeBytes < 44) {
    return {
      valid: false,
      extension,
      detectedContainer: null,
      error: `Uploaded file (${input.sizeBytes} bytes) is smaller than a minimal valid audio header.`,
    };
  }

  if (input.sizeBytes > maxBytes) {
    const actualMb = (input.sizeBytes / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      extension,
      detectedContainer: null,
      error: `File size (${actualMb} MB) exceeds maximum limit of ${maxMb} MB.`,
    };
  }

  let detectedContainer: string | null = null;
  if (input.headerBytes && input.headerBytes.length >= 4) {
    detectedContainer = detectAudioContainerFromBytes(input.headerBytes);
    if (!detectedContainer) {
      return {
        valid: false,
        extension,
        detectedContainer: null,
        error: 'File content header does not match any supported audio container (WAV, MP3, FLAC, OGG, M4A, WEBM).',
      };
    }
  }

  return {
    valid: true,
    extension,
    detectedContainer,
    error: null,
  };
}

/**
 * Validate raw JSON response from the voice-cloning detection provider before persisting or returning it.
 */
export interface ProviderResponseValidationResult {
  valid: boolean;
  error: string | null;
  classification: ClassificationLabel;
  score: number | null;
  genuineScore: number | null;
}

export function validateProviderResponse(raw: unknown): ProviderResponseValidationResult {
  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      error: 'Provider response is empty or not a JSON object.',
      classification: 'inconclusive',
      score: null,
      genuineScore: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  const validClasses: ClassificationLabel[] = ['likely_synthetic', 'likely_genuine', 'inconclusive'];
  const cls = obj.classification as ClassificationLabel;

  if (!validClasses.includes(cls)) {
    return {
      valid: false,
      error: `Provider returned invalid classification "${String(obj.classification)}".`,
      classification: 'inconclusive',
      score: null,
      genuineScore: null,
    };
  }

  const scoreVal = obj.score;
  if (scoreVal !== null && scoreVal !== undefined) {
    if (typeof scoreVal !== 'number' || !Number.isFinite(scoreVal) || scoreVal < 0 || scoreVal > 1) {
      return {
        valid: false,
        error: `Provider returned out-of-range synthetic score "${String(scoreVal)}". Expected number in [0, 1] or null.`,
        classification: 'inconclusive',
        score: null,
        genuineScore: null,
      };
    }
  }

  const genVal = obj.genuine_score;
  if (genVal !== null && genVal !== undefined) {
    if (typeof genVal !== 'number' || !Number.isFinite(genVal) || genVal < 0 || genVal > 1) {
      return {
        valid: false,
        error: `Provider returned out-of-range genuine_score "${String(genVal)}".`,
        classification: 'inconclusive',
        score: null,
        genuineScore: null,
      };
    }
  }

  if (typeof obj.model_name !== 'string' || !obj.model_name.trim()) {
    return {
      valid: false,
      error: 'Provider response is missing required "model_name" string.',
      classification: 'inconclusive',
      score: null,
      genuineScore: null,
    };
  }

  if (typeof obj.audio_duration_seconds !== 'number' || obj.audio_duration_seconds < 0) {
    return {
      valid: false,
      error: 'Provider response is missing valid "audio_duration_seconds".',
      classification: 'inconclusive',
      score: null,
      genuineScore: null,
    };
  }

  return {
    valid: true,
    error: null,
    classification: cls,
    score: typeof scoreVal === 'number' ? scoreVal : null,
    genuineScore: typeof genVal === 'number' ? genVal : null,
  };
}

/**
 * Interpret uncalibrated softmax synthetic score according to documented thresholds
 * and signal usability constraints.
 */
export function classifyDetectorScore(
  syntheticScore: number | null | undefined,
  options: {
    thresholdSynthetic?: number;
    thresholdGenuine?: number;
    audioDurationSeconds?: number;
    rmsEnergy?: number;
  } = {}
): ClassificationLabel {
  const thresholdSynthetic = options.thresholdSynthetic ?? 0.60;
  const thresholdGenuine = options.thresholdGenuine ?? 0.40;
  const duration = options.audioDurationSeconds ?? 2.0;
  const rms = options.rmsEnergy ?? 0.05;

  if (syntheticScore === null || syntheticScore === undefined || !Number.isFinite(syntheticScore)) {
    return 'inconclusive';
  }
  if (duration < 0.6 || rms < 1e-4) {
    return 'inconclusive';
  }
  if (syntheticScore >= thresholdSynthetic) {
    return 'likely_synthetic';
  }
  if (syntheticScore <= thresholdGenuine) {
    return 'likely_genuine';
  }
  return 'inconclusive';
}

export function formatClassificationDisplay(label: ClassificationLabel): string {
  switch (label) {
    case 'likely_synthetic':
      return 'Likely Synthetic';
    case 'likely_genuine':
      return 'Likely Genuine';
    case 'inconclusive':
    default:
      return 'Inconclusive';
  }
}

/**
 * Near-real-time windowed Live Session Manager.
 * Enforces concurrent session limits, monotonically increasing chunk sequence numbers,
 * bounded in-flight queue depth (backpressure), and rolling window aggregation.
 */
export class LiveSessionManager {
  private sessions = new Map<string, LiveSessionState>();
  private readonly maxActiveSessions: number;
  private readonly defaultMaxInFlightChunks: number;

  constructor(options: { maxActiveSessions?: number; defaultMaxInFlightChunks?: number } = {}) {
    this.maxActiveSessions = options.maxActiveSessions ?? 20;
    this.defaultMaxInFlightChunks = options.defaultMaxInFlightChunks ?? 2;
  }

  public getActiveSessionCount(): number {
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.status === 'active') count++;
    }
    return count;
  }

  public createSession(params: {
    sessionId: string;
    ownerUid?: string;
    sampleRateHz?: number;
    channels?: number;
    windowSeconds?: number;
    maxInFlightChunks?: number;
  }): { ok: true; session: LiveSessionState } | { ok: false; statusCode: number; error: string } {
    if (this.getActiveSessionCount() >= this.maxActiveSessions) {
      return {
        ok: false,
        statusCode: 429,
        error: `Maximum concurrent active live sessions (${this.maxActiveSessions}) reached. Stop an existing session before starting a new one.`,
      };
    }

    const now = new Date().toISOString();
    const session: LiveSessionState = {
      session_id: params.sessionId,
      owner_uid: params.ownerUid,
      created_at: now,
      updated_at: now,
      status: 'active',
      input_encoding: 'wav_pcm16',
      sample_rate_hz: params.sampleRateHz ?? 16000,
      channels: params.channels ?? 1,
      window_seconds: params.windowSeconds ?? 4.0,
      max_in_flight_chunks: params.maxInFlightChunks ?? this.defaultMaxInFlightChunks,
      in_flight_chunks: 0,
      last_sequence_number: 0,
      windows_analyzed: 0,
      rejected_or_dropped_chunks: 0,
      rolling_synthetic_score: null,
      rolling_genuine_score: null,
      rolling_classification: 'inconclusive',
      mean_inference_ms: null,
      mean_turnaround_ms: null,
      updates: [],
    };

    this.sessions.set(session.session_id, session);
    return { ok: true, session };
  }

  public getSession(sessionId: string): LiveSessionState | null {
    return this.sessions.get(sessionId) ?? null;
  }

  public beginChunk(params: {
    sessionId: string;
    sequenceNumber: number;
  }):
    | { ok: true; session: LiveSessionState; enqueuedAtMs: number }
    | { ok: false; statusCode: number; code: string; error: string } {
    const session = this.sessions.get(params.sessionId);
    if (!session) {
      return {
        ok: false,
        statusCode: 404,
        code: 'session_not_found',
        error: `Live session "${params.sessionId}" does not exist.`,
      };
    }

    if (session.status !== 'active') {
      return {
        ok: false,
        statusCode: 409,
        code: 'session_not_active',
        error: `Live session "${params.sessionId}" is already ${session.status} and cannot accept new audio chunks.`,
      };
    }

    if (!Number.isInteger(params.sequenceNumber) || params.sequenceNumber <= 0) {
      session.rejected_or_dropped_chunks++;
      return {
        ok: false,
        statusCode: 400,
        code: 'invalid_sequence_number',
        error: `Chunk sequence_number must be a positive integer (received ${String(params.sequenceNumber)}).`,
      };
    }

    if (params.sequenceNumber <= session.last_sequence_number) {
      session.rejected_or_dropped_chunks++;
      return {
        ok: false,
        statusCode: 409,
        code: 'out_of_order_sequence',
        error: `Out-of-order or duplicate chunk sequence_number ${params.sequenceNumber} rejected (last accepted sequence_number was ${session.last_sequence_number}).`,
      };
    }

    if (session.in_flight_chunks >= session.max_in_flight_chunks) {
      session.rejected_or_dropped_chunks++;
      return {
        ok: false,
        statusCode: 429,
        code: 'backpressure_queue_full',
        error: `Backpressure limit exceeded: ${session.in_flight_chunks} chunk(s) already in flight for session "${params.sessionId}" (max ${session.max_in_flight_chunks}).`,
      };
    }

    session.in_flight_chunks++;
    session.last_sequence_number = params.sequenceNumber;
    session.updated_at = new Date().toISOString();

    return {
      ok: true,
      session,
      enqueuedAtMs: performance.now(),
    };
  }

  public completeChunk(params: {
    sessionId: string;
    update: LiveChunkAnalysisUpdate;
    thresholdSynthetic?: number;
    thresholdGenuine?: number;
  }): LiveSessionState | null {
    const session = this.sessions.get(params.sessionId);
    if (!session) return null;

    session.in_flight_chunks = Math.max(0, session.in_flight_chunks - 1);
    session.windows_analyzed++;
    session.updates.unshift(params.update);
    if (session.updates.length > 50) {
      session.updates.pop();
    }

    // Recompute rolling aggregate synthetic & genuine scores across valid scored updates
    const scoredUpdates = session.updates.filter(
      (u) => u.score !== null && Number.isFinite(u.score) && u.classification !== 'inconclusive'
    );
    const allScored =
      scoredUpdates.length > 0
        ? scoredUpdates
        : session.updates.filter((u) => u.score !== null && Number.isFinite(u.score));

    if (allScored.length > 0) {
      const meanSyn =
        allScored.reduce((acc, u) => acc + (u.score ?? 0), 0) / allScored.length;
      const meanGen =
        allScored.reduce((acc, u) => acc + (u.genuine_score ?? 1 - (u.score ?? 0)), 0) /
        allScored.length;
      session.rolling_synthetic_score = Number(meanSyn.toFixed(4));
      session.rolling_genuine_score = Number(meanGen.toFixed(4));

      if (scoredUpdates.length === 0) {
        session.rolling_classification = 'inconclusive';
      } else {
        session.rolling_classification = classifyDetectorScore(session.rolling_synthetic_score, {
          thresholdSynthetic: params.thresholdSynthetic ?? 0.6,
          thresholdGenuine: params.thresholdGenuine ?? 0.4,
          audioDurationSeconds: session.window_seconds,
          rmsEnergy: 0.05,
        });
      }
    } else {
      session.rolling_synthetic_score = null;
      session.rolling_genuine_score = null;
      session.rolling_classification = 'inconclusive';
    }

    const infTimes = session.updates
      .map((u) => u.inference_processing_ms)
      .filter((n) => Number.isFinite(n));
    const turnTimes = session.updates
      .map((u) => u.total_turnaround_ms)
      .filter((n) => Number.isFinite(n));

    session.mean_inference_ms =
      infTimes.length > 0
        ? Number((infTimes.reduce((a, b) => a + b, 0) / infTimes.length).toFixed(2))
        : null;
    session.mean_turnaround_ms =
      turnTimes.length > 0
        ? Number((turnTimes.reduce((a, b) => a + b, 0) / turnTimes.length).toFixed(2))
        : null;
    session.updated_at = new Date().toISOString();

    return session;
  }

  public failChunk(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.in_flight_chunks = Math.max(0, session.in_flight_chunks - 1);
    session.updated_at = new Date().toISOString();
  }

  public stopSession(sessionId: string): LiveSessionSummary | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    session.status = 'stopped';
    session.in_flight_chunks = 0;
    const stoppedAt = new Date().toISOString();
    session.updated_at = stoppedAt;

    return {
      session_id: session.session_id,
      status: 'stopped',
      started_at: session.created_at,
      stopped_at: stoppedAt,
      windows_analyzed: session.windows_analyzed,
      rejected_or_dropped_chunks: session.rejected_or_dropped_chunks,
      final_classification: session.rolling_classification,
      final_synthetic_score: session.rolling_synthetic_score,
      final_genuine_score: session.rolling_genuine_score,
      score_semantics:
        'Rolling arithmetic mean of uncalibrated class 1 (fake) softmax scores across analyzed session windows.',
      mean_inference_ms: session.mean_inference_ms,
      mean_turnaround_ms: session.mean_turnaround_ms,
    };
  }
}

/**
 * Compute ROC-AUC and Equal Error Rate (EER) from continuous synthetic scores and binary ground truth.
 */
export function computeRocAucAndEer(
  samples: Array<{ ground_truth: 'synthetic' | 'genuine'; synthetic_score: number | null }>
): { rocAuc: number | null; eer: number | null } {
  const valid = samples.filter(
    (s): s is { ground_truth: 'synthetic' | 'genuine'; synthetic_score: number } =>
      s.synthetic_score !== null && Number.isFinite(s.synthetic_score)
  );

  const posCount = valid.filter((s) => s.ground_truth === 'synthetic').length;
  const negCount = valid.filter((s) => s.ground_truth === 'genuine').length;

  if (posCount === 0 || negCount === 0) {
    return { rocAuc: null, eer: null };
  }

  // Unique candidate thresholds sorted descending
  const thresholds = Array.from(
    new Set([1.01, ...valid.map((s) => s.synthetic_score), -0.01])
  ).sort((a, b) => b - a);

  const points: Array<{ fpr: number; tpr: number; fnr: number }> = [];

  for (const t of thresholds) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;
    for (const s of valid) {
      const predPos = s.synthetic_score >= t;
      if (s.ground_truth === 'synthetic') {
        if (predPos) tp++;
        else fn++;
      } else {
        if (predPos) fp++;
        else tn++;
      }
    }
    const tpr = tp / posCount;
    const fpr = fp / negCount;
    const fnr = fn / posCount;
    points.push({ fpr, tpr, fnr });
  }

  // Sort by FPR ascending, then TPR ascending for trapezoidal rule
  points.sort((a, b) => (a.fpr !== b.fpr ? a.fpr - b.fpr : a.tpr - b.tpr));

  let auc = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].fpr - points[i - 1].fpr;
    const avgY = (points[i].tpr + points[i - 1].tpr) / 2;
    auc += dx * avgY;
  }

  // Find point where |FPR - FNR| is minimized for Equal Error Rate
  let minDiff = Infinity;
  let eerVal = 0;
  for (const p of points) {
    const diff = Math.abs(p.fpr - p.fnr);
    if (diff < minDiff) {
      minDiff = diff;
      eerVal = (p.fpr + p.fnr) / 2;
    }
  }

  return {
    rocAuc: Number(Math.max(0, Math.min(1, auc)).toFixed(4)),
    eer: Number(Math.max(0, Math.min(1, eerVal)).toFixed(4)),
  };
}

/**
 * Compute comprehensive supervised evaluation metrics from real detector predictions and ground-truth labels.
 */
export function computeEvaluationMetrics(params: {
  evaluationId: string;
  datasetName: string;
  datasetOrigin: string;
  partitionProtocol: string;
  modelName: string;
  modelVersion: string;
  thresholdSynthetic: number;
  thresholdGenuine: number;
  samples: EvaluationSampleResult[];
}): EvaluationSummaryReport {
  const {
    evaluationId,
    datasetName,
    datasetOrigin,
    partitionProtocol,
    modelName,
    modelVersion,
    thresholdSynthetic,
    thresholdGenuine,
    samples,
  } = params;

  const cm: ConfusionMatrix = {
    true_positive: 0,
    true_negative: 0,
    false_positive: 0,
    false_negative: 0,
    inconclusive_synthetic: 0,
    inconclusive_genuine: 0,
  };

  for (const s of samples) {
    if (s.predicted_classification === 'inconclusive') {
      if (s.ground_truth === 'synthetic') cm.inconclusive_synthetic++;
      else cm.inconclusive_genuine++;
    } else if (s.ground_truth === 'synthetic') {
      if (s.predicted_classification === 'likely_synthetic') cm.true_positive++;
      else cm.false_negative++;
    } else {
      if (s.predicted_classification === 'likely_genuine') cm.true_negative++;
      else cm.false_positive++;
    }
  }

  const totalSamples = samples.length;
  const inconclusiveSamples = cm.inconclusive_synthetic + cm.inconclusive_genuine;
  const decidedSamples = cm.true_positive + cm.true_negative + cm.false_positive + cm.false_negative;

  const accuracy =
    totalSamples > 0
      ? Number(((cm.true_positive + cm.true_negative) / totalSamples).toFixed(4))
      : null;

  // Synthetic (positive class) metrics
  const synPredTotal = cm.true_positive + cm.false_positive;
  const synActualTotal = cm.true_positive + cm.false_negative + cm.inconclusive_synthetic;
  const synPrecision = synPredTotal > 0 ? Number((cm.true_positive / synPredTotal).toFixed(4)) : null;
  const synRecall = synActualTotal > 0 ? Number((cm.true_positive / synActualTotal).toFixed(4)) : null;
  const synF1 =
    synPrecision !== null && synRecall !== null && synPrecision + synRecall > 0
      ? Number(((2 * synPrecision * synRecall) / (synPrecision + synRecall)).toFixed(4))
      : null;

  // Genuine (negative class) metrics
  const genPredTotal = cm.true_negative + cm.false_negative;
  const genActualTotal = cm.true_negative + cm.false_positive + cm.inconclusive_genuine;
  const genPrecision = genPredTotal > 0 ? Number((cm.true_negative / genPredTotal).toFixed(4)) : null;
  const genRecall = genActualTotal > 0 ? Number((cm.true_negative / genActualTotal).toFixed(4)) : null;
  const genF1 =
    genPrecision !== null && genRecall !== null && genPrecision + genRecall > 0
      ? Number(((2 * genPrecision * genRecall) / (genPrecision + genRecall)).toFixed(4))
      : null;

  const { rocAuc, eer } = computeRocAucAndEer(samples);

  const latencies = samples.map((s) => s.processing_time_ms).filter((n) => Number.isFinite(n));
  latencies.sort((a, b) => a - b);

  const meanMs =
    latencies.length > 0
      ? Number((latencies.reduce((acc, v) => acc + v, 0) / latencies.length).toFixed(2))
      : 0;
  const minMs = latencies.length > 0 ? Number(latencies[0].toFixed(2)) : 0;
  const maxMs = latencies.length > 0 ? Number(latencies[latencies.length - 1].toFixed(2)) : 0;
  const p95Idx = latencies.length > 0 ? Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95)) : 0;
  const p95Ms = latencies.length > 0 ? Number(latencies[p95Idx].toFixed(2)) : 0;

  return {
    evaluation_id: evaluationId,
    executed_at: new Date().toISOString(),
    dataset_name: datasetName,
    dataset_origin: datasetOrigin,
    partitionProtocol: partitionProtocol,
    partition_protocol: partitionProtocol,
    model_name: modelName,
    model_version: modelVersion,
    threshold_synthetic: thresholdSynthetic,
    threshold_genuine: thresholdGenuine,
    total_samples: totalSamples,
    evaluated_samples: decidedSamples,
    inconclusive_samples: inconclusiveSamples,
    accuracy,
    precision: synPrecision,
    recall: synRecall,
    f1_score: synF1,
    roc_auc: rocAuc,
    equal_error_rate: eer,
    confusion_matrix: cm,
    per_class: {
      synthetic: {
        precision: synPrecision,
        recall: synRecall,
        f1_score: synF1,
        support: synActualTotal,
      },
      genuine: {
        precision: genPrecision,
        recall: genRecall,
        f1_score: genF1,
        support: genActualTotal,
      },
    },
    latency_stats: {
      mean_ms: meanMs,
      min_ms: minMs,
      max_ms: maxMs,
      p95_ms: p95Ms,
    },
    samples,
    limitations: [
      'Metrics reflect only the uploaded labeled evaluation manifest and must not be extrapolated to unseen synthesis architectures, languages, or channel codecs.',
      'Detector outputs are uncalibrated softmax scores from Wav2Vec2ForSequenceClassification (Vansh180/deepfake-audio-wav2vec2).',
      'Inconclusive predictions are counted against recall denominator when ground-truth samples fall inside the uncertainty band.',
    ],
  } as EvaluationSummaryReport;
}

export const FORENSIC_DISCLAIMER =
  'IMPORTANT SCIENTIFIC & LEGAL DISCLAIMER: This report is generated by an automated machine-learning research system (Voice Authenticity Lab) for technical investigation only. It is NOT a legal certificate, court-admissible forensic proof, or definitive verification of speaker identity or malicious intent. Automated acoustic detectors can produce false positives (e.g., due to heavy lossy compression, codec artifacts, or channel noise) and false negatives (e.g., against unseen neural vocoders).';

export const MODEL_LIMITATIONS_LIST = [
  'The active detector (Vansh180/deepfake-audio-wav2vec2) is a Wav2Vec2ForSequenceClassification model fine-tuned on Balanced ASVspoof 2021 PA, not the hybrid CNN-RNN contrastive architecture proposed as a future research target.',
  'Scores are uncalibrated softmax outputs over two classes (0 = real, 1 = fake) and do not represent calibrated empirical probabilities.',
  'A "Likely Genuine" classification does not verify speaker identity or rule out human impersonation or post-recording splicing.',
  'A "Likely Synthetic" classification indicates acoustic patterns consistent with synthetic or spoofed audio in the model training distribution and does not establish malicious intent.',
  'Performance may degrade on non-English speech, high background noise, telephony codecs, or newly released zero-shot neural TTS models.',
];

/**
 * Safely parse a numeric score from a number or numeric string (e.g., Resemble Detect V2 "0.92").
 * Rejects NaN, booleans, empty strings, and non-finite values.
 */
export function parseNumericScore(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  if (Array.isArray(value) && value.length > 0) {
    const parsedItems = value
      .map((item) => parseNumericScore(item))
      .filter((v): v is number => v !== null);
    if (parsedItems.length > 0) {
      const sum = parsedItems.reduce((acc, v) => acc + v, 0);
      return Number((sum / parsedItems.length).toFixed(4));
    }
  }
  return null;
}

/**
 * Create an initial owner-scoped AnalysisRecord in 'processing' status before submitting
 * the audio to the voice-cloning detector (Stage 3 Step 4 & Stage 8 createAnalysisRecord).
 */
export function createAnalysisRecord(params: {
  analysisId: string;
  ownerUid: string;
  requestId: string;
  filename: string;
  fileSizeBytes: number;
  mimeType: string;
  source?: 'upload' | 'live_recording' | 'evaluation';
  provider: string;
  modelName: string;
  modelVersion: string;
  thresholdSynthetic?: number;
  thresholdGenuine?: number;
  zeroRetentionMode?: boolean;
}): AnalysisRecord {
  const createdAt = new Date().toISOString();
  return {
    analysis_id: params.analysisId,
    owner_uid: params.ownerUid,
    request_id: params.requestId,
    created_at: createdAt,
    completed_at: null,
    filename: params.filename,
    file_size_bytes: params.fileSizeBytes,
    mime_type: params.mimeType,
    source: params.source || 'upload',
    provider: params.provider,
    provider_job_id: null,
    status: 'processing',
    classification: 'inconclusive',
    raw_provider_label: null,
    score: null,
    raw_score: null,
    genuine_score: null,
    consistency_score: null,
    raw_logits: null,
    score_semantics:
      params.provider === 'resemble'
        ? 'Resemble Detect aggregated synthetic speech score in [0, 1] returned by the external Resemble AI Detect API.'
        : "Uncalibrated softmax posterior score for class 1 ('fake' / synthetic speech) from Wav2Vec2ForSequenceClassification logits.",
    threshold_synthetic: params.thresholdSynthetic ?? 0.6,
    threshold_genuine: params.thresholdGenuine ?? 0.4,
    model_name: params.modelName,
    model_version: params.modelVersion,
    audio_duration_seconds: 0,
    sample_rate_hz: 16000,
    processing_time_ms: 0,
    segments: [],
    acoustic_features: null,
    warnings: [],
    error: null,
    error_code: null,
    zero_retention_mode: params.zeroRetentionMode ?? true,
    narrative_explanation: null,
  };
}

export function buildForensicReportJson(record: AnalysisRecord) {
  return {
    application_name: 'Voice Authenticity Lab',
    official_title:
      'AI-Powered Voice Cloning Detection System: A Comprehensive Approach to Deepfake Prevention and Audio Authenticity Verification',
    report_version: '1.0',
    generated_at: new Date().toISOString(),
    analysis_identifier: record.analysis_id,
    request_identifier: record.request_id,
    analysis_timestamp: record.created_at,
    completed_timestamp: record.completed_at ?? record.created_at,
    input_metadata: {
      filename: record.filename,
      file_size_bytes: record.file_size_bytes,
      mime_type: record.mime_type,
      source: record.source,
      audio_duration_seconds: record.audio_duration_seconds,
      model_sample_rate_hz: record.sample_rate_hz,
    },
    model_information: {
      provider: record.provider || 'self_hosted',
      provider_job_id: record.provider_job_id ?? null,
      model_name: record.model_name,
      model_version: record.model_version,
      threshold_synthetic: record.threshold_synthetic,
      threshold_genuine: record.threshold_genuine,
      score_semantics: record.score_semantics,
      zero_retention_mode: record.zero_retention_mode ?? true,
    },
    measured_findings: {
      status: record.status,
      classification: record.classification,
      classification_label: formatClassificationDisplay(record.classification),
      raw_provider_label: record.raw_provider_label ?? null,
      synthetic_score: record.score,
      raw_score: record.raw_score ?? record.score,
      genuine_score: record.genuine_score,
      consistency_score: record.consistency_score ?? null,
      raw_logits: record.raw_logits,
      processing_time_ms: record.processing_time_ms,
      acoustic_features: record.acoustic_features,
      segment_findings: record.segments,
      processing_warnings: record.warnings,
      error_code: record.error_code ?? null,
    },
    secondary_explanatory_narrative: record.narrative_explanation
      ? {
          note: 'Generated from structured detector metadata for accessibility; not independent forensic evidence.',
          summary: record.narrative_explanation,
        }
      : null,
    model_limitations: MODEL_LIMITATIONS_LIST,
    disclaimer: FORENSIC_DISCLAIMER,
  };
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildForensicReportCsv(record: AnalysisRecord): string {
  const headers = [
    'analysis_id',
    'created_at',
    'filename',
    'classification',
    'synthetic_score',
    'genuine_score',
    'audio_duration_seconds',
    'sample_rate_hz',
    'processing_time_ms',
    'model_name',
    'model_version',
    'segment_index',
    'segment_start_sec',
    'segment_end_sec',
    'segment_classification',
    'segment_synthetic_score',
    'segment_rms_energy',
    'warnings',
  ];

  const rows: string[][] = [];
  const warningStr = record.warnings.join('; ');

  if (record.segments && record.segments.length > 0) {
    for (const seg of record.segments) {
      rows.push([
        record.analysis_id,
        record.created_at,
        record.filename,
        record.classification,
        record.score !== null ? String(record.score) : '',
        record.genuine_score !== null ? String(record.genuine_score) : '',
        String(record.audio_duration_seconds),
        String(record.sample_rate_hz),
        String(record.processing_time_ms),
        record.model_name,
        record.model_version,
        String(seg.segment_index),
        String(seg.start_seconds),
        String(seg.end_seconds),
        seg.classification,
        String(seg.score),
        String(seg.rms_energy),
        warningStr,
      ]);
    }
  } else {
    rows.push([
      record.analysis_id,
      record.created_at,
      record.filename,
      record.classification,
      record.score !== null ? String(record.score) : '',
      record.genuine_score !== null ? String(record.genuine_score) : '',
      String(record.audio_duration_seconds),
      String(record.sample_rate_hz),
      String(record.processing_time_ms),
      record.model_name,
      record.model_version,
      '0',
      '0',
      String(record.audio_duration_seconds),
      record.classification,
      record.score !== null ? String(record.score) : '',
      record.acoustic_features ? String(record.acoustic_features.rms_energy) : '',
      warningStr,
    ]);
  }

  return [headers.join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
}

export function buildHistoryCsv(records: AnalysisRecord[]): string {
  const headers = [
    'analysis_id',
    'created_at',
    'filename',
    'source',
    'status',
    'classification',
    'synthetic_score',
    'genuine_score',
    'audio_duration_seconds',
    'sample_rate_hz',
    'processing_time_ms',
    'model_name',
    'model_version',
    'warnings_count',
  ];

  const rows = records.map((r) => [
    r.analysis_id,
    r.created_at,
    r.filename,
    r.source,
    r.status,
    r.classification,
    r.score !== null ? String(r.score) : '',
    r.genuine_score !== null ? String(r.genuine_score) : '',
    String(r.audio_duration_seconds),
    String(r.sample_rate_hz),
    String(r.processing_time_ms),
    r.model_name,
    r.model_version,
    String(r.warnings.length),
  ]);

  return [headers.join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
}

/**
 * Encode mono Float32 PCM samples into a standard 16-bit RIFF WAV ArrayBuffer.
 * Used for encoding browser Web Audio microphone captures and acoustic test calibration signals.
 */
export function encodeFloat32ToWavBuffer(samples: Float32Array, sampleRate = 16000): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true);  // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  return buffer;
}

/**
 * High-precision linear interpolation resampling for Float32 PCM audio buffers.
 * Converts browser Web Audio inputs (e.g. 44,100 Hz or 48,000 Hz) to canonical 16,000 Hz mono.
 */
export function resampleLinearFloat32(source: Float32Array, origSr: number, targetSr = 16000): Float32Array {
  if (!origSr || origSr <= 0 || origSr === targetSr || source.length === 0) {
    return source;
  }
  const duration = source.length / origSr;
  const targetLen = Math.max(1, Math.round(duration * targetSr));
  const result = new Float32Array(targetLen);
  const step = (source.length - 1) / (targetLen - 1 || 1);
  for (let i = 0; i < targetLen; i++) {
    const srcIdx = i * step;
    const lower = Math.floor(srcIdx);
    const upper = Math.min(lower + 1, source.length - 1);
    const weight = srcIdx - lower;
    result[i] = source[lower] * (1 - weight) + source[upper] * weight;
  }
  return result;
}
