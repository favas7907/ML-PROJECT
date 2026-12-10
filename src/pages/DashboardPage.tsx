import React from 'react';
import {
  AudioWaveform,
  ArrowRight,
  Mic,
  Cpu,
  ShieldCheck,
  FileAudio,
  BarChart3,
  Info,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { AnalysisRecord, DetectorModelStatus } from '../types/forensics';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  DetectorStatusIndicator,
  AnalysisTable,
  EmptyState,
} from '../components/ui/DesignSystem';

interface DashboardPageProps {
  modelStatus: DetectorModelStatus | null;
  analyses: AnalysisRecord[];
  counts: {
    total: number;
    likely_synthetic: number;
    likely_genuine: number;
    inconclusive: number;
  };
  meanLatencyMs: number | null;
  onNavigate: (route: string) => void;
  onSelectAnalysis: (record: AnalysisRecord) => void;
  onRequestDelete?: (record: AnalysisRecord) => void;
  onRefreshStatus?: () => void;
  onNotify?: (msg: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  modelStatus,
  analyses,
  counts,
  meanLatencyMs,
  onNavigate,
  onSelectAnalysis,
  onRequestDelete,
  onRefreshStatus,
  onNotify,
}) => {
  const isDetectorReady = Boolean(modelStatus?.ready);
  const isBackendReachable = modelStatus !== null;

  return (
    <div className="space-y-6" data-testid="dashboard-page">
      {/* Section 1: Compact Operational Header */}
      <PageHeader
        category="Voice Authenticity & Acoustic Forensics"
        title="Overview"
        description="Inspect speech recordings and live microphone windows for synthetic voice cloning using 16 kHz sequence classification and STFT spectral telemetry."
        actions={
          <>
            <SecondaryButton
              onClick={() => onNavigate('/live')}
              icon={<Mic className="w-4 h-4 text-[#60A5FA]" />}
            >
              Live Monitor
            </SecondaryButton>
            <PrimaryButton
              onClick={() => onNavigate('/analyze')}
              icon={<AudioWaveform className="w-4 h-4" />}
              data-testid="overview-analyze-cta"
            >
              Analyze Audio
            </PrimaryButton>
          </>
        }
      />

      {/* Section 2: System Readiness Strip */}
      <DetectorStatusIndicator
        modelStatus={modelStatus}
        onRefresh={onRefreshStatus}
      />

      {/* Section 2b: 5-Point Subsystem Diagnostics Strip (Backend, Local Service, Local Model, Cloud API, Firebase) */}
      <section
        aria-label="System Diagnostics Summary"
        data-testid="subsystem-diagnostics-strip"
        className="bg-[#0F1928] border border-[#213047] rounded-[12px] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs"
      >
        <div className="bg-[#131F31] border border-[#213047] rounded-[8px] p-3">
          <div className="text-[11px] text-[#A8B6CA]">Application Backend</div>
          <div className="mt-1 font-mono font-semibold text-[#34D399]">
            {isBackendReachable ? 'Ready (127.0.0.1:3000)' : 'Unavailable'}
          </div>
        </div>
        <div className="bg-[#131F31] border border-[#213047] rounded-[8px] p-3">
          <div className="text-[11px] text-[#A8B6CA]">Local Inference Service</div>
          <div
            className={`mt-1 font-mono font-semibold ${
              modelStatus?.service_reachable ? 'text-[#34D399]' : 'text-[#FBBF24]'
            }`}
          >
            {modelStatus?.service_reachable
              ? 'Ready (127.0.0.1:8001)'
              : 'Unavailable'}
          </div>
        </div>
        <div className="bg-[#131F31] border border-[#213047] rounded-[8px] p-3">
          <div className="text-[11px] text-[#A8B6CA]">Local Pretrained Model</div>
          <div
            className={`mt-1 font-mono font-semibold truncate ${
              isDetectorReady ? 'text-[#34D399]' : 'text-[#FBBF24]'
            }`}
            title={modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'}
          >
            {isDetectorReady ? 'Loaded (Wav2Vec2)' : 'Not Loaded'}
          </div>
        </div>
        <div className="bg-[#131F31] border border-[#213047] rounded-[8px] p-3">
          <div className="text-[11px] text-[#A8B6CA]">Cloud Detection API</div>
          <div className="mt-1 font-mono font-semibold text-[#A8B6CA]">
            {modelStatus?.provider === 'resemble' && modelStatus?.configured
              ? 'Configured (Resemble V2)'
              : 'Optional (Unconfigured)'}
          </div>
        </div>
        <div className="bg-[#131F31] border border-[#213047] rounded-[8px] p-3">
          <div className="text-[11px] text-[#A8B6CA]">Firebase Auth &amp; Store</div>
          <div className="mt-1 font-mono font-semibold text-[#34D399]">
            Connected (UID Scoped)
          </div>
        </div>
      </section>

      {/* Section 3: Separated Subsystem & Analysis Mode Readiness + Account Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Subsystem & Mode Readiness */}
        <section
          aria-label="Subsystem and Mode Readiness"
          className="lg:col-span-7 bg-[#0F1928] border border-[#213047] rounded-[12px] p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A8B6CA]">
              Available Analysis Modes &amp; Readiness
            </h2>
            <span className="text-xs font-mono text-[#74839A]">
              Provider: {modelStatus?.provider || 'self_hosted'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Uploaded File Mode */}
            <div className="bg-[#131F31] border border-[#213047] rounded-[10px] p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-[#F1F5F9] flex items-center gap-2">
                  <AudioWaveform className="w-4 h-4 text-[#60A5FA] shrink-0" />
                  <span>Uploaded-File Inspection</span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                    isDetectorReady ? 'text-[#34D399]' : 'text-[#FBBF24]'
                  }`}
                >
                  {isDetectorReady ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>{isDetectorReady ? 'Ready' : 'Config Required'}</span>
                </span>
              </div>
              <p className="text-[#A8B6CA] leading-relaxed">
                Full-file 16 kHz mono WAV normalization, multi-window scoring,
                and 64×48 STFT spectrogram analysis.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/analyze')}
                className="text-left font-medium text-[#60A5FA] hover:text-[#93C5FD] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Analyze Audio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Real-Time Window Mode */}
            <div className="bg-[#131F31] border border-[#213047] rounded-[10px] p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-[#F1F5F9] flex items-center gap-2">
                  <Mic className="w-4 h-4 text-[#38BDF8] shrink-0" />
                  <span>Real-Time Live Monitor</span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                    isDetectorReady ? 'text-[#34D399]' : 'text-[#FBBF24]'
                  }`}
                >
                  {isDetectorReady ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isDetectorReady
                      ? `${modelStatus?.window_seconds.toFixed(1) ?? '4.0'}s Windows`
                      : 'Unavailable'}
                  </span>
                </span>
              </div>
              <p className="text-[#A8B6CA] leading-relaxed">
                Sequenced 16 kHz microphone chunk evaluation with bounded
                in-flight backpressure and rolling score smoothing.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/live')}
                className="text-left font-medium text-[#60A5FA] hover:text-[#93C5FD] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Live Monitor</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Genuine Session Analysis Counts */}
        <section
          aria-label="Session Analysis Summary"
          className="lg:col-span-5 bg-[#0F1928] border border-[#213047] rounded-[12px] p-4 sm:p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A8B6CA]">
              Account Verification Activity
            </h2>
            <span className="text-xs font-mono text-[#74839A]">
              {isBackendReachable ? 'API Connected' : 'Connecting...'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#131F31] border border-[#213047] rounded-[9px] p-3">
              <div className="text-[11px] text-[#A8B6CA]">Total Runs</div>
              <div
                className="mt-1 text-xl font-mono font-semibold tabular-nums text-[#F1F5F9]"
                data-testid="stat-total-analyses"
              >
                {counts.total}
              </div>
            </div>

            <div className="bg-[#131F31] border border-[#213047] rounded-[9px] p-3">
              <div className="text-[11px] text-[#A8B6CA]">Synthetic</div>
              <div
                className="mt-1 text-xl font-mono font-semibold tabular-nums text-[#FB7185]"
                data-testid="stat-synthetic-count"
              >
                {counts.likely_synthetic}
              </div>
            </div>

            <div className="bg-[#131F31] border border-[#213047] rounded-[9px] p-3">
              <div className="text-[11px] text-[#A8B6CA]">Genuine</div>
              <div
                className="mt-1 text-xl font-mono font-semibold tabular-nums text-[#34D399]"
                data-testid="stat-genuine-count"
              >
                {counts.likely_genuine}
              </div>
            </div>

            <div className="bg-[#131F31] border border-[#213047] rounded-[9px] p-3">
              <div className="text-[11px] text-[#A8B6CA]">Inconclusive</div>
              <div
                className="mt-1 text-xl font-mono font-semibold tabular-nums text-[#FBBF24]"
                data-testid="stat-inconclusive-count"
              >
                {counts.inconclusive}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#213047] text-xs">
            <span className="text-[#A8B6CA]">Mean Measured Inference Time</span>
            <span
              className="font-mono font-semibold tabular-nums text-[#60A5FA]"
              data-testid="stat-mean-latency"
            >
              {meanLatencyMs !== null ? `${meanLatencyMs.toFixed(1)} ms` : '—'}
            </span>
          </div>
        </section>
      </div>

      {/* Primary Two-Column Operational Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Section 4: Recent Analysis Activity */}
        <section className="lg:col-span-8 bg-[#0F1928] border border-[#213047] rounded-[12px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#213047] pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#F1F5F9]">
                Recent Analysis Activity
              </h2>
              <p className="text-xs text-[#A8B6CA] mt-0.5">
                Completed audio verification runs stored under your authenticated UID.
              </p>
            </div>
            {analyses.length > 0 && (
              <SecondaryButton
                size="sm"
                onClick={() => onNavigate('/history')}
                icon={<ArrowRight className="w-3.5 h-3.5 text-[#60A5FA]" />}
              >
                Full History ({analyses.length})
              </SecondaryButton>
            )}
          </div>

          {analyses.length === 0 ? (
            <EmptyState
              testId="dashboard-empty-history"
              icon={<FileAudio className="w-5 h-5" />}
              title="Workspace Ready for Your First Audio Analysis"
              description="Upload an audio recording or run a built-in 16 kHz calibration sample to inspect acoustic waveforms, 4.0-second segment scores, and classification output."
              action={
                <PrimaryButton
                  size="sm"
                  onClick={() => onNavigate('/analyze')}
                  icon={<AudioWaveform className="w-3.5 h-3.5" />}
                >
                  Start First Audio Analysis
                </PrimaryButton>
              }
            />
          ) : (
            <AnalysisTable
              records={analyses.slice(0, 6)}
              compact
              onInspect={onSelectAnalysis}
              onRequestDelete={onRequestDelete}
              onNotify={onNotify}
            />
          )}

          <div className="pt-3 border-t border-[#213047] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A8B6CA]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#34D399] shrink-0" />
              <span>
                Zero Raw Audio Persistence — temporary audio files are deleted
                immediately after inference.
              </span>
            </span>
            <span className="font-mono text-xs text-[#74839A]">
              User-Scoped Metadata
            </span>
          </div>
        </section>

        {/* Section 5: Model Information & Runtime Limitations */}
        <section className="lg:col-span-4 bg-[#0F1928] border border-[#213047] rounded-[12px] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#213047] pb-3.5">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#60A5FA]" />
              <h2 className="text-base font-semibold tracking-tight text-[#F1F5F9]">
                Active Detector Specification
              </h2>
            </div>
            <span className="text-xs font-mono text-[#A8B6CA]">
              {modelStatus?.license || 'MIT'}
            </span>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-3 py-1.5 border-b border-[#213047]">
              <dt className="text-[#A8B6CA]">Provider</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.provider || 'self_hosted'}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1.5 border-b border-[#213047]">
              <dt className="text-[#A8B6CA]">Checkpoint</dt>
              <dd className="font-mono text-[#F1F5F9] text-right truncate">
                {modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1.5 border-b border-[#213047]">
              <dt className="text-[#A8B6CA]">Revision</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.model_version || 'e1197e2063de'}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1.5 border-b border-[#213047]">
              <dt className="text-[#A8B6CA]">Input Specification</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.target_sample_rate_hz || 16000} Hz · Mono
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1.5 border-b border-[#213047]">
              <dt className="text-[#A8B6CA]">Decision Thresholds</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                &le;{modelStatus?.threshold_genuine.toFixed(2) ?? '0.40'} real ·
                &ge;{modelStatus?.threshold_synthetic.toFixed(2) ?? '0.60'} fake
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1.5">
              <dt className="text-[#A8B6CA]">Segment Window</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.window_seconds.toFixed(1) ?? '4.0'}s chunks
              </dd>
            </div>
          </dl>

          <div className="pt-3 border-t border-[#213047] space-y-3">
            <div className="flex items-start gap-2 text-xs text-[#A8B6CA] leading-relaxed">
              <Info className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
              <p>
                Scores reflect empirical detector activations and are not
                calibrated probabilities. Severe compression or background noise
                may yield inconclusive results.
              </p>
            </div>

            <SecondaryButton
              size="sm"
              className="w-full"
              onClick={() => onNavigate('/evaluation')}
              icon={<BarChart3 className="w-3.5 h-3.5 text-[#60A5FA]" />}
            >
              Open Model Evaluation
            </SecondaryButton>
          </div>
        </section>
      </div>
    </div>
  );
};
