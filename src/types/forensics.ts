export type ClassificationLabel = 'likely_synthetic' | 'likely_genuine' | 'inconclusive';

export type AnalysisStatus = 'processing' | 'completed' | 'failed' | 'inconclusive';

export type DetectorOperationalState =
  | 'unconfigured'
  | 'reachable'
  | 'ready'
  | 'degraded'
  | 'unavailable';

export interface SegmentFinding {
  segment_index: number;
  start_seconds: number;
  end_seconds: number;
  duration_seconds: number;
  score: number;
  genuine_score: number;
  classification: ClassificationLabel;
  rms_energy: number;
}

export interface AcousticFeaturesSummary {
  rms_energy: number;
  peak_amplitude: number;
  zero_crossing_rate: number;
  spectral_centroid_hz: number;
  spectral_rolloff_hz: number;
  silence_ratio: number;
  original_sample_rate_hz: number;
  original_channels: number;
  resampled_rate_hz: number;
  waveform_peaks: number[];
}

export type DetectorProviderId = 'self_hosted' | 'resemble' | 'disabled';

export interface AnalysisRecord {
  analysis_id: string;
  owner_uid?: string;
  request_id: string;
  created_at: string;
  completed_at?: string | null;
  filename: string;
  file_size_bytes: number;
  mime_type: string;
  source: 'upload' | 'live_recording' | 'evaluation';
  provider?: string;
  provider_job_id?: string | null;
  status: AnalysisStatus;
  classification: ClassificationLabel;
  raw_provider_label?: string | null;
  score: number | null;
  raw_score?: number | null;
  genuine_score: number | null;
  consistency_score?: number | null;
  raw_logits: Record<string, number> | null;
  score_semantics: string;
  threshold_synthetic: number;
  threshold_genuine: number;
  model_name: string;
  model_version: string;
  audio_duration_seconds: number;
  sample_rate_hz: number;
  processing_time_ms: number;
  segments: SegmentFinding[];
  acoustic_features: AcousticFeaturesSummary | null;
  warnings: string[];
  error: string | null;
  error_code?: string | null;
  zero_retention_mode?: boolean;
  narrative_explanation?: string | null;
}

export interface DetectorModelStatus {
  configured: boolean;
  service_reachable: boolean;
  ready: boolean;
  detector_state?: DetectorOperationalState;
  detector_url_configured: boolean;
  provider: string;
  streaming_supported?: boolean;
  chunk_analysis_supported?: boolean;
  zero_retention_enabled?: boolean;
  model_name: string;
  model_version: string;
  architecture: string;
  base_model: string;
  source_url: string;
  license: string;
  device: string;
  target_sample_rate_hz: number;
  mono_required: boolean;
  normalization: string;
  window_seconds: number;
  threshold_synthetic: number;
  threshold_genuine: number;
  id2label: Record<string, string>;
  score_semantics: string;
  supported_formats: string[];
  max_file_size_mb: number;
  max_duration_seconds: number;
  gemini_explanation_available: boolean;
  storage_mode: 'session_ephemeral';
  retention_policy: string;
  missing_env_vars: string[];
  configured_env_vars: string[];
  status_message: string;
  error: string | null;
}

export interface ReadinessReport {
  request_id: string;
  timestamp: string;
  application_ready: boolean;
  detector_ready: boolean;
  overall_status: 'ready' | 'degraded' | 'unavailable';
  provider: string;
  streaming_supported?: boolean;
  chunk_analysis_supported?: boolean;
  model_name: string;
  model_version: string;
  device: string;
  cached: boolean;
  cache_ttl_ms: number;
  error: string | null;
}

export interface LiveChunkAnalysisUpdate {
  session_id: string;
  sequence_number: number;
  window_start_ms: number;
  window_end_ms: number;
  duration_ms: number;
  classification: ClassificationLabel;
  score: number | null;
  genuine_score: number | null;
  score_semantics: string;
  model_name: string;
  model_version: string;
  queue_wait_ms: number;
  inference_processing_ms: number;
  total_turnaround_ms: number;
  rms_energy: number;
  warnings: string[];
  analysis_record: AnalysisRecord;
}

export interface LiveSessionState {
  session_id: string;
  owner_uid?: string;
  created_at: string;
  updated_at: string;
  status: 'active' | 'stopped' | 'error';
  input_encoding: 'wav_pcm16';
  sample_rate_hz: number;
  channels: number;
  window_seconds: number;
  max_in_flight_chunks: number;
  in_flight_chunks: number;
  last_sequence_number: number;
  windows_analyzed: number;
  rejected_or_dropped_chunks: number;
  rolling_synthetic_score: number | null;
  rolling_genuine_score: number | null;
  rolling_classification: ClassificationLabel;
  mean_inference_ms: number | null;
  mean_turnaround_ms: number | null;
  updates: LiveChunkAnalysisUpdate[];
}

export interface LiveSessionSummary {
  session_id: string;
  status: 'stopped';
  started_at: string;
  stopped_at: string;
  windows_analyzed: number;
  rejected_or_dropped_chunks: number;
  final_classification: ClassificationLabel;
  final_synthetic_score: number | null;
  final_genuine_score: number | null;
  score_semantics: string;
  mean_inference_ms: number | null;
  mean_turnaround_ms: number | null;
}

export interface EvaluationSampleInput {
  sample_id: string;
  filename: string;
  ground_truth: 'synthetic' | 'genuine';
  speaker_id?: string;
  attack_type?: string;
}

export interface EvaluationSampleResult extends EvaluationSampleInput {
  analysis_id: string;
  predicted_classification: ClassificationLabel;
  synthetic_score: number | null;
  genuine_score: number | null;
  processing_time_ms: number;
  audio_duration_seconds: number;
  correct: boolean;
  warnings: string[];
}

export interface ConfusionMatrix {
  true_positive: number;  // Ground truth synthetic, predicted synthetic
  true_negative: number;  // Ground truth genuine, predicted genuine
  false_positive: number; // Ground truth genuine, predicted synthetic
  false_negative: number; // Ground truth synthetic, predicted genuine
  inconclusive_synthetic: number;
  inconclusive_genuine: number;
}

export interface ClassMetrics {
  precision: number | null;
  recall: number | null;
  f1_score: number | null;
  support: number;
}

export interface EvaluationSummaryReport {
  evaluation_id: string;
  executed_at: string;
  dataset_name: string;
  dataset_origin: string;
  partition_protocol: string;
  model_name: string;
  model_version: string;
  threshold_synthetic: number;
  threshold_genuine: number;
  total_samples: number;
  evaluated_samples: number;
  inconclusive_samples: number;
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1_score: number | null;
  roc_auc: number | null;
  equal_error_rate: number | null;
  confusion_matrix: ConfusionMatrix;
  per_class: {
    synthetic: ClassMetrics;
    genuine: ClassMetrics;
  };
  latency_stats: {
    mean_ms: number;
    min_ms: number;
    max_ms: number;
    p95_ms: number;
  };
  samples: EvaluationSampleResult[];
  limitations: string[];
}
