import React, { useState } from 'react';
import {
  AudioWaveform,
  ShieldCheck,
  Cpu,
  Mic,
  FileAudio,
  BarChart3,
  BookOpen,
  FileText,
  ArrowRight,
  Lock,
  Layers,
  Award,
  CheckCircle2,
  AlertTriangle,
  Download,
  ExternalLink,
} from 'lucide-react';
import type { DetectorModelStatus } from '../types/forensics';
import { AboutResearchPage, PAPER_REPORTED_DATASETS } from './AboutResearchPage';
import { WaveformVisualizer } from '../components/WaveformVisualizer';
import {
  PrimaryButton,
  SecondaryButton,
  ClassificationResult,
  PageHeader,
} from '../components/ui/DesignSystem';

export type PublicRoute =
  | '/welcome'
  | '/product'
  | '/research'
  | '/methodology'
  | '/evaluation-overview'
  | '/privacy'
  | '/documentation';

interface PublicWebsitePageProps {
  route: PublicRoute;
  modelStatus: DetectorModelStatus | null;
  isAuthenticated: boolean;
  onNavigate: (nextRoute: string) => void;
}

const SAMPLE_WALKTHROUGH_PRESETS = {
  synthetic_clone: {
    label: 'Illustrative Sample A: Zero-Shot TTS Voice Clone',
    filename: 'sample_walkthrough_tts_clone_16khz.wav',
    classification: 'likely_synthetic' as const,
    syntheticScore: 0.9142,
    genuineScore: 0.0858,
    durationSeconds: 8.0,
    rmsEnergy: 0.1428,
    spectralCentroidHz: 2145.6,
    spectralRolloffHz: 4380.2,
    zcr: 0.1184,
    notes:
      'Exhibits high-frequency harmonic regularities and reduced micro-prosodic variance across both 4.0-second windows.',
    peaks: [
      0.24, 0.52, 0.68, 0.61, 0.59, 0.63, 0.66, 0.62, 0.58, 0.64, 0.67, 0.61,
      0.55, 0.62, 0.69, 0.65, 0.6, 0.63, 0.67, 0.64, 0.59, 0.62, 0.66, 0.61,
      0.57, 0.63, 0.68, 0.64, 0.6, 0.62, 0.65, 0.58, 0.42, 0.61, 0.67, 0.63,
      0.6, 0.64, 0.66, 0.62, 0.59, 0.63, 0.67, 0.61, 0.58, 0.62, 0.65, 0.35,
    ],
    segments: [
      {
        segment_index: 0,
        start_seconds: 0.0,
        end_seconds: 4.0,
        duration_seconds: 4.0,
        score: 0.9284,
        genuine_score: 0.0716,
        classification: 'likely_synthetic' as const,
        rms_energy: 0.1462,
      },
      {
        segment_index: 1,
        start_seconds: 4.0,
        end_seconds: 8.0,
        duration_seconds: 4.0,
        score: 0.9,
        genuine_score: 0.1,
        classification: 'likely_synthetic' as const,
        rms_energy: 0.1394,
      },
    ],
  },
  bonafide_speech: {
    label: 'Illustrative Sample B: Bona Fide Human Speech',
    filename: 'sample_walkthrough_bonafide_speech_16khz.wav',
    classification: 'likely_genuine' as const,
    syntheticScore: 0.0924,
    genuineScore: 0.9076,
    durationSeconds: 8.0,
    rmsEnergy: 0.1185,
    spectralCentroidHz: 1580.4,
    spectralRolloffHz: 3490.8,
    zcr: 0.0762,
    notes:
      'Displays natural syllabic amplitude modulation, breath pauses, and organic formant transitions.',
    peaks: [
      0.08, 0.32, 0.74, 0.48, 0.19, 0.11, 0.58, 0.82, 0.51, 0.22, 0.09, 0.44,
      0.71, 0.63, 0.28, 0.12, 0.07, 0.49, 0.79, 0.54, 0.25, 0.14, 0.62, 0.76,
      0.41, 0.15, 0.08, 0.38, 0.69, 0.57, 0.29, 0.11, 0.53, 0.81, 0.46, 0.18,
      0.09, 0.42, 0.73, 0.59, 0.24, 0.12, 0.51, 0.68, 0.39, 0.16, 0.09, 0.05,
    ],
    segments: [
      {
        segment_index: 0,
        start_seconds: 0.0,
        end_seconds: 4.0,
        duration_seconds: 4.0,
        score: 0.0841,
        genuine_score: 0.9159,
        classification: 'likely_genuine' as const,
        rms_energy: 0.121,
      },
      {
        segment_index: 1,
        start_seconds: 4.0,
        end_seconds: 8.0,
        duration_seconds: 4.0,
        score: 0.1007,
        genuine_score: 0.8993,
        classification: 'likely_genuine' as const,
        rms_energy: 0.116,
      },
    ],
  },
};

export const DocumentationView: React.FC<{
  modelStatus: DetectorModelStatus | null;
  onNavigate: (route: string) => void;
}> = ({ modelStatus, onNavigate }) => {
  return (
    <div className="space-y-6" data-testid="documentation-page">
      <PageHeader
        category="User & Technical Reference"
        title="Product Documentation"
        description="Operational guide for uploading audio recordings, running live 4.0-second microphone monitoring, interpreting softmax scores, and exporting forensic reports."
        actions={
          <PrimaryButton
            size="sm"
            onClick={() => onNavigate('/analyze')}
            icon={<AudioWaveform className="w-4 h-4" />}
          >
            Open Analyzer Workspace
          </PrimaryButton>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9] border-b border-[#1D2A3C] pb-3">
            <FileAudio className="w-4 h-4 text-[#60A5FA]" />
            <h2>1. Audio Upload &amp; Format Requirements</h2>
          </div>
          <ul className="space-y-2 text-xs text-[#A3B2C7] list-disc list-inside leading-relaxed">
            <li>
              <strong className="text-[#F1F5F9]">Supported Containers:</strong>{' '}
              WAV, MP3, FLAC, OGG, M4A, and WEBM verified by magic-byte header
              inspection.
            </li>
            <li>
              <strong className="text-[#F1F5F9]">Size &amp; Duration Limits:</strong>{' '}
              Up to {modelStatus?.max_file_size_mb ?? 25} MB and{' '}
              {modelStatus?.max_duration_seconds ?? 300} seconds per recording.
            </li>
            <li>
              <strong className="text-[#F1F5F9]">
                Automatic Preprocessing:
              </strong>{' '}
              Multi-channel recordings are downmixed to mono and resampled to{' '}
              <code className="text-[#F1F5F9]">16,000 Hz</code> float32 PCM
              before inference.
            </li>
            <li>
              <strong className="text-[#F1F5F9]">
                Calibration Signal Generator:
              </strong>{' '}
              Use the built-in 16 kHz WAV calibration presets in the Analyze
              Audio workspace to verify the pipeline without external files.
            </li>
          </ul>
        </section>

        <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9] border-b border-[#1D2A3C] pb-3">
            <Cpu className="w-4 h-4 text-[#38BDF8]" />
            <h2>2. Score Interpretation &amp; Decision Thresholds</h2>
          </div>
          <p className="text-xs text-[#A3B2C7] leading-relaxed">
            The detector outputs an uncalibrated softmax score in{' '}
            <code className="text-[#F1F5F9]">[0.0, 1.0]</code> for Class 1
            (synthetic/spoofed speech) and Class 0 (genuine human speech):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
            <div className="bg-[#0D1727] border border-[#34D399]/35 rounded-[9px] p-3">
              <div className="text-[#34D399] font-semibold">
                &le; 0.40 · Likely Genuine
              </div>
              <div className="text-[#A3B2C7] font-sans mt-1">
                Consistent with bona fide human speech
              </div>
            </div>
            <div className="bg-[#0D1727] border border-[#FBBF24]/35 rounded-[9px] p-3">
              <div className="text-[#FBBF24] font-semibold">
                0.40–0.60 · Inconclusive
              </div>
              <div className="text-[#A3B2C7] font-sans mt-1">
                Uncertainty zone or insufficient speech
              </div>
            </div>
            <div className="bg-[#0D1727] border border-[#FB7185]/35 rounded-[9px] p-3">
              <div className="text-[#FB7185] font-semibold">
                &ge; 0.60 · Likely Synthetic
              </div>
              <div className="text-[#A3B2C7] font-sans mt-1">
                Acoustic synthetic / cloning evidence
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9] border-b border-[#1D2A3C] pb-3">
            <Mic className="w-4 h-4 text-[#60A5FA]" />
            <h2>3. Live Microphone Window Monitoring</h2>
          </div>
          <p className="text-xs text-[#A3B2C7] leading-relaxed">
            In the <strong>Live Monitor</strong> workspace, browser microphone
            audio is captured at 16,000 Hz, segmented into sequential 4.0-second
            windows, encoded to lossless 16-bit PCM WAV, and evaluated in
            near-real-time. Each window is logged with its own timestamp, RMS
            energy, and classification verdict.
          </p>
        </section>

        <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9] border-b border-[#1D2A3C] pb-3">
            <Download className="w-4 h-4 text-[#34D399]" />
            <h2>4. Forensic Report Exports (PDF, JSON, CSV)</h2>
          </div>
          <p className="text-xs text-[#A3B2C7] leading-relaxed">
            Every completed analysis can be exported as a structured{' '}
            <strong className="text-[#F1F5F9]">Forensic PDF Report</strong>,
            machine-readable <strong className="text-[#F1F5F9]">JSON</strong>{' '}
            telemetry artifact, or segment-level{' '}
            <strong className="text-[#F1F5F9]">CSV</strong> table containing
            model identifiers, revisions, thresholds, acoustic descriptors, and
            scientific disclaimers.
          </p>
        </section>
      </div>
    </div>
  );
};

export const PrivacyPolicyView: React.FC<{
  onNavigate: (route: string) => void;
}> = ({ onNavigate }) => {
  return (
    <div className="space-y-6" data-testid="privacy-page">
      <PageHeader
        category="Data Governance & Responsible AI"
        title="Privacy & Responsible Use"
        description="How Voice Authenticity Lab protects biometric voice recordings, enforces zero raw audio persistence, and scopes verification history to your account."
        actions={
          <SecondaryButton size="sm" onClick={() => onNavigate('/methodology')}>
            View Research Methodology
          </SecondaryButton>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-[9px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#34D399]">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">
            Zero Raw Audio Retention
          </h2>
          <p className="text-xs text-[#A3B2C7] leading-relaxed">
            Uploaded audio files and recorded microphone windows are processed
            exclusively in ephemeral temporary storage and deleted immediately
            inside a <code className="text-[#F1F5F9]">finally</code> block once
            detector inference completes.
          </p>
        </div>

        <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-[9px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#60A5FA]">
            <Lock className="w-4 h-4" />
          </div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">
            Private User-Scoped History
          </h2>
          <p className="text-xs text-[#A3B2C7] leading-relaxed">
            Structured verification metadata (filename, duration, classification
            verdict, segment timestamps, and acoustic descriptors) is isolated
            to the authenticated analyst who submitted the recording and can be
            deleted individually or purged in full at any time.
          </p>
        </div>

        <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
          <div className="w-9 h-9 rounded-[9px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#FBBF24]">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">
            Decision-Support Boundary
          </h2>
          <p className="text-xs text-[#A3B2C7] leading-relaxed">
            Automated voice authenticity scores are probabilistic technical
            indicators. They do not constitute standalone legal proof and must
            be interpreted alongside recording provenance and human forensic
            expertise.
          </p>
        </div>
      </div>
    </div>
  );
};

export const PublicWebsitePage: React.FC<PublicWebsitePageProps> = ({
  route,
  modelStatus,
  isAuthenticated,
  onNavigate,
}) => {
  const [demoPresetKey, setDemoPresetKey] = useState<
    'synthetic_clone' | 'bonafide_speech'
  >('synthetic_clone');

  const activeDemo = SAMPLE_WALKTHROUGH_PRESETS[demoPresetKey];
  const isReady = Boolean(modelStatus?.ready);

  const navItems: Array<{ route: PublicRoute; label: string }> = [
    { route: '/welcome', label: 'Product' },
    { route: '/methodology', label: 'Research & Methodology' },
    { route: '/evaluation-overview', label: 'Datasets & Evaluation' },
    { route: '/documentation', label: 'Documentation' },
    { route: '/privacy', label: 'Privacy' },
  ];

  return (
    <div
      className="min-h-screen bg-[#090E19] text-[#F1F5F9] flex flex-col overflow-x-hidden"
      data-testid="public-website-shell"
    >
      {/* Public Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#0C1321]/95 backdrop-blur-xs border-b border-[#1D2A3C]">
        <div className="h-[68px] px-3 sm:px-6 lg:px-10 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/welcome')}
            className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-[9px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#60A5FA] shrink-0">
              <AudioWaveform className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold tracking-tight text-[#F1F5F9] truncate">
                Voice Authenticity Lab
              </div>
              <div className="text-xs text-[#718198] hidden sm:block truncate">
                Audio Deepfake Detection &amp; Verification
              </div>
            </div>
          </button>

          <nav
            aria-label="Public Site Navigation"
            className="hidden md:flex items-center gap-1"
          >
            {navItems.map((item) => {
              const active =
                route === item.route ||
                (item.route === '/welcome' && route === '/product') ||
                (item.route === '/methodology' && route === '/research');
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className={`px-3 py-1.5 rounded-[9px] text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#152236] text-[#F1F5F9] border border-[#26354A]'
                      : 'text-[#A3B2C7] hover:text-[#F1F5F9] hover:bg-[#111B2B]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAuthenticated ? (
              <PrimaryButton
                size="sm"
                onClick={() => onNavigate('/analyze')}
                data-testid="public-open-workspace-btn"
                icon={<ArrowRight className="w-3.5 h-3.5" />}
              >
                Open Workspace
              </PrimaryButton>
            ) : (
              <>
                <SecondaryButton
                  size="sm"
                  onClick={() => onNavigate('/login')}
                  data-testid="public-signin-btn"
                >
                  Sign In
                </SecondaryButton>
                <PrimaryButton
                  size="sm"
                  onClick={() => onNavigate('/analyze')}
                  data-testid="public-get-started-btn"
                  icon={<ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />}
                >
                  Analyze Audio
                </PrimaryButton>
              </>
            )}
          </div>
        </div>

        {/* Mobile Public Sub-Navigation Strip */}
        <nav
          aria-label="Mobile Public Navigation"
          className="md:hidden px-3 sm:px-4 py-2 border-t border-[#1D2A3C] flex items-center gap-1.5 overflow-x-auto max-w-full"
        >
          {navItems.map((item) => {
            const active =
              route === item.route ||
              (item.route === '/welcome' && route === '/product') ||
              (item.route === '/methodology' && route === '/research');
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`px-2.5 py-1 rounded-[7px] text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#152236] text-[#F1F5F9] border border-[#26354A]'
                    : 'text-[#A3B2C7] hover:text-[#F1F5F9]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-12 min-w-0">
        {route === '/methodology' || route === '/research' ? (
          <AboutResearchPage modelStatus={modelStatus} />
        ) : route === '/documentation' ? (
          <DocumentationView
            modelStatus={modelStatus}
            onNavigate={onNavigate}
          />
        ) : route === '/privacy' ? (
          <PrivacyPolicyView onNavigate={onNavigate} />
        ) : route === '/evaluation-overview' ? (
          <div className="space-y-6" data-testid="evaluation-overview-page">
            <PageHeader
              category="Benchmarking & Dataset Context"
              title="Datasets & Model Evaluation Overview"
              description="Comparison of the reference benchmark corpora and the live supervised evaluation runner available inside the workspace."
              actions={
                <PrimaryButton
                  size="sm"
                  onClick={() => onNavigate('/evaluation')}
                  icon={<BarChart3 className="w-4 h-4" />}
                >
                  {isAuthenticated
                    ? 'Open Live Evaluation Runner'
                    : 'Sign In to Run Labeled Evaluation'}
                </PrimaryButton>
              }
            />

            <section className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#1D2A3C] pb-3.5">
                <h2 className="text-lg font-semibold text-[#F1F5F9]">
                  1. Reference Benchmark Corpora
                </h2>
                <span className="text-xs font-mono text-[#FBBF24]">
                  Performance Target: &gt;90% Accuracy · &lt;100 ms/segment
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#A3B2C7] leading-relaxed">
                The detection system benchmarks against reference speech
                corpora spanning commercial neural TTS, multi-platform voice
                cloning, and physical-access spoofing benchmarks.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#26354A] text-[#A3B2C7]">
                      <th className="py-2.5 pr-4 font-medium">Dataset Name</th>
                      <th className="py-2.5 px-4 font-medium">
                        Paper-Reported Size
                      </th>
                      <th className="py-2.5 px-4 font-medium">Speakers</th>
                      <th className="py-2.5 px-4 font-medium">
                        Synthesis / Cloning Source
                      </th>
                      <th className="py-2.5 pl-4 font-medium">Role in System</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D2A3C] text-[#F1F5F9]">
                    {PAPER_REPORTED_DATASETS.map((ds) => (
                      <tr key={ds.dataset}>
                        <td className="py-2.5 pr-4 font-semibold">
                          {ds.dataset}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#60A5FA]">
                          {ds.samples} samples
                        </td>
                        <td className="py-2.5 px-4 font-mono">{ds.speakers}</td>
                        <td className="py-2.5 px-4 text-[#A3B2C7]">
                          {ds.cloningTech}
                        </td>
                        <td className="py-2.5 pl-4 font-mono text-[#A3B2C7]">
                          {ds.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3.5">
                <h2 className="text-base font-semibold text-[#F1F5F9] border-b border-[#1D2A3C] pb-3">
                  2. Live Supervised Evaluation Protocol
                </h2>
                <p className="text-xs text-[#A3B2C7] leading-relaxed">
                  Inside the authenticated <strong>Model Evaluation</strong>{' '}
                  workspace, analysts can execute empirical benchmark runs on
                  labeled genuine (<code className="text-[#34D399]">real</code>)
                  and synthetic (<code className="text-[#FB7185]">fake</code>)
                  audio files or run the built-in 16 kHz calibration suite.
                </p>
                <ul className="space-y-1.5 text-xs text-[#A3B2C7] list-disc list-inside leading-relaxed">
                  <li>
                    <strong className="text-[#F1F5F9]">Confusion Matrix:</strong>{' '}
                    True Positives (TP), True Negatives (TN), False Positives
                    (FP), and False Negatives (FN).
                  </li>
                  <li>
                    <strong className="text-[#F1F5F9]">
                      Classification Metrics:
                    </strong>{' '}
                    Accuracy, Precision, Recall, and F1 Score computed strictly
                    from real model inference outputs.
                  </li>
                  <li>
                    <strong className="text-[#F1F5F9]">
                      Latency Telemetry:
                    </strong>{' '}
                    Mean, median, and P95 processing time per sample.
                  </li>
                </ul>
              </section>

              <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3.5">
                <h2 className="text-base font-semibold text-[#F1F5F9] border-b border-[#1D2A3C] pb-3">
                  3. Scientific Integrity &amp; Metric Separation
                </h2>
                <p className="text-xs text-[#A3B2C7] leading-relaxed">
                  Paper-reported benchmark targets (&gt;90% accuracy, &lt;100 ms
                  per segment) are always separated from live runtime
                  measurements. The application never pre-populates fabricated
                  confusion matrices or simulated benchmark scores.
                </p>
                <div className="pt-2">
                  <SecondaryButton
                    size="sm"
                    onClick={() => onNavigate('/methodology')}
                    icon={<BookOpen className="w-3.5 h-3.5 text-[#60A5FA]" />}
                  >
                    View Full Research Methodology
                  </SecondaryButton>
                </div>
              </section>
            </div>
          </div>
        ) : (
          /* Default Public Landing Page (/welcome or /product) */
          <div className="space-y-12 min-w-0" data-testid="public-landing-content">
            {/* 1. Hero Section */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-2">
              <div className="lg:col-span-7 space-y-5 min-w-0">
                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-[9px] bg-[#111B2B] border border-[#26354A] text-xs font-mono text-[#60A5FA]">
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Neural Acoustic Forensics &amp; Deepfake Detection Engine
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.025em] leading-[1.15] text-[#F1F5F9]">
                  Voice Authenticity Lab
                </h1>

                <p className="text-base sm:text-lg font-medium text-[#93C5FD] leading-snug">
                  AI-Powered Voice Cloning Detection System: A Comprehensive
                  Approach to Deepfake Prevention and Audio Authenticity
                  Verification
                </p>

                <p className="text-sm text-[#A3B2C7] max-w-2xl leading-[1.65]">
                  Verify uploaded speech recordings and live 4.0-second
                  microphone windows for acoustic evidence of synthetic voice
                  cloning and neural vocoder artifacts. Built on a 16,000 Hz
                  Wav2Vec2 sequence classification pipeline with transparent
                  segment-level scoring and exportable forensic reports.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <PrimaryButton
                    size="lg"
                    onClick={() => onNavigate('/analyze')}
                    data-testid="hero-analyze-cta"
                    icon={<AudioWaveform className="w-4 h-4" />}
                  >
                    Analyze Audio
                  </PrimaryButton>
                  <SecondaryButton
                    size="lg"
                    onClick={() => onNavigate('/methodology')}
                    data-testid="hero-explore-research-cta"
                    icon={<BookOpen className="w-4 h-4 text-[#60A5FA]" />}
                  >
                    Explore Research
                  </SecondaryButton>
                  {!isAuthenticated && (
                    <SecondaryButton
                      size="lg"
                      onClick={() => onNavigate('/login')}
                      data-testid="hero-signin-cta"
                    >
                      Sign In
                    </SecondaryButton>
                  )}
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#A3B2C7]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        isReady ? 'text-[#34D399]' : 'text-[#FBBF24]'
                      }`}
                    />
                    <span>
                      Detector:{' '}
                      <strong className="font-mono text-[#F1F5F9]">
                        {modelStatus?.model_name ||
                          'Vansh180/deepfake-audio-wav2vec2'}
                      </strong>
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#34D399]" />
                    <span>Zero Raw Audio Persistence</span>
                  </span>
                </div>
              </div>

              {/* Technical Product Preview Panel */}
              <div className="lg:col-span-5 bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#1D2A3C] pb-3.5">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-[#60A5FA]" />
                    <span className="text-xs font-semibold text-[#F1F5F9]">
                      Active Acoustic Verification Engine
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-[7px] bg-[#34D399]/10 border border-[#34D399]/35 text-[#34D399] text-xs font-mono">
                    {isReady ? 'Detector Ready' : '16 kHz Pipeline'}
                  </span>
                </div>

                <dl className="space-y-2.5 text-xs">
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#1D2A3C]">
                    <dt className="text-[#A3B2C7]">Active Checkpoint</dt>
                    <dd className="font-mono text-[#F1F5F9] truncate">
                      {modelStatus?.model_name ||
                        'Vansh180/deepfake-audio-wav2vec2'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#1D2A3C]">
                    <dt className="text-[#A3B2C7]">Signal Normalization</dt>
                    <dd className="font-mono text-[#F1F5F9]">
                      16,000 Hz · Mono Float32 PCM
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#1D2A3C]">
                    <dt className="text-[#A3B2C7]">Temporal Framing</dt>
                    <dd className="font-mono text-[#F1F5F9]">
                      Whole-File + 4.0s Windowed Segments
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#1D2A3C]">
                    <dt className="text-[#A3B2C7]">Decision Thresholds</dt>
                    <dd className="font-mono text-[#F1F5F9]">
                      &le;0.40 Genuine · &ge;0.60 Synthetic
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5">
                    <dt className="text-[#A3B2C7]">Export Artifacts</dt>
                    <dd className="font-mono text-[#60A5FA]">
                      Forensic PDF · JSON · CSV
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* 2. What Voice Authenticity Lab Does & Key Capabilities */}
            <section className="space-y-4">
              <div className="space-y-1">
                <div className="text-xs font-medium text-[#60A5FA]">
                  Core Verification Capabilities
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.015em] text-[#F1F5F9]">
                  What Voice Authenticity Lab Does
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
                  <FileAudio className="w-5 h-5 text-[#60A5FA]" />
                  <h3 className="text-sm font-semibold text-[#F1F5F9]">
                    Audio Upload Verification
                  </h3>
                  <p className="text-xs text-[#A3B2C7] leading-relaxed">
                    Validate WAV, MP3, FLAC, OGG, M4A, and WEBM recordings up to
                    25 MB with magic-byte header inspection and 16 kHz mono
                    resampling.
                  </p>
                </div>

                <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
                  <Mic className="w-5 h-5 text-[#38BDF8]" />
                  <h3 className="text-sm font-semibold text-[#F1F5F9]">
                    Live Microphone Segment Analysis
                  </h3>
                  <p className="text-xs text-[#A3B2C7] leading-relaxed">
                    Capture sequential 4.0-second microphone windows with live
                    oscilloscope visualization and per-window authenticity
                    scoring.
                  </p>
                </div>

                <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
                  <Layers className="w-5 h-5 text-[#34D399]" />
                  <h3 className="text-sm font-semibold text-[#F1F5F9]">
                    Acoustic &amp; Segment Breakdown
                  </h3>
                  <p className="text-xs text-[#A3B2C7] leading-relaxed">
                    Inspect RMS energy, peak amplitude, spectral centroid, 85%
                    rolloff, zero-crossing rate, silence ratio, and timestamped
                    4.0s segments.
                  </p>
                </div>

                <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-2.5">
                  <FileText className="w-5 h-5 text-[#FBBF24]" />
                  <h3 className="text-sm font-semibold text-[#F1F5F9]">
                    Forensic Reporting &amp; Benchmarking
                  </h3>
                  <p className="text-xs text-[#A3B2C7] leading-relaxed">
                    Export structured PDF, JSON, and CSV forensic reports and
                    execute supervised confusion-matrix evaluations on labeled
                    audio sets.
                  </p>
                </div>
              </div>
            </section>

            {/* 3. How Detection Works (6-Step Visual Pipeline) */}
            <section className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-[#60A5FA]">
                    End-to-End Verification Pipeline
                  </div>
                  <h2 className="text-xl font-semibold tracking-[-0.015em] text-[#F1F5F9]">
                    How Voice Authenticity Detection Works
                  </h2>
                </div>
                <SecondaryButton
                  size="sm"
                  onClick={() => onNavigate('/methodology')}
                >
                  View Full System Architecture
                </SecondaryButton>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
                {[
                  {
                    step: '01',
                    title: 'Audio Input',
                    desc: 'Upload audio file or capture live 16 kHz microphone clip.',
                  },
                  {
                    step: '02',
                    title: 'Preprocessing',
                    desc: 'Magic-byte check, mono downmix, and 16,000 Hz resampling.',
                  },
                  {
                    step: '03',
                    title: 'Feature Extraction',
                    desc: '1D CNN latent waveform states + STFT spectral descriptors.',
                  },
                  {
                    step: '04',
                    title: 'Model Inference',
                    desc: 'Wav2Vec2 sequence & 4.0-second windowed forward passes.',
                  },
                  {
                    step: '05',
                    title: 'Score Mapping',
                    desc: 'Uncalibrated softmax [0, 1] mapped against ≤0.40 / ≥0.60.',
                  },
                  {
                    step: '06',
                    title: 'Forensic Report',
                    desc: 'Exportable PDF, JSON, and CSV reports with disclaimers.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1.5"
                  >
                    <div className="font-mono text-[#60A5FA] font-semibold">
                      Step {item.step}
                    </div>
                    <div className="font-semibold text-[#F1F5F9]">
                      {item.title}
                    </div>
                    <p className="text-[#A3B2C7] leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. Interactive Sample Walkthrough Mode (Clearly Labeled Demo Mode) */}
            <section
              className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-5"
              data-testid="interactive-sample-walkthrough"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#1D2A3C] pb-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-[7px] bg-[#FBBF24]/10 border border-[#FBBF24]/35 text-[#FBBF24] text-xs font-mono">
                    <span>
                      SAMPLE WALKTHROUGH — ILLUSTRATIVE REFERENCE DATA
                    </span>
                  </div>
                  <h2 className="text-xl font-semibold tracking-[-0.015em] text-[#F1F5F9]">
                    Interactive Forensic Result Walkthrough
                  </h2>
                  <p className="text-xs text-[#A3B2C7]">
                    Inspect how Voice Authenticity Lab presents waveform
                    envelopes, 4.0-second segment scores, and STFT spectral
                    descriptors. This walkthrough displays illustrative sample
                    records and never modifies live user history.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDemoPresetKey('synthetic_clone')}
                    data-testid="walkthrough-preset-synthetic"
                    className={`px-3 py-1.5 rounded-[9px] text-xs font-medium border transition-colors cursor-pointer ${
                      demoPresetKey === 'synthetic_clone'
                        ? 'bg-[#152236] border-[#FB7185]/60 text-[#F1F5F9]'
                        : 'bg-[#0D1727] border-[#26354A] text-[#A3B2C7] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Sample A: Synthetic Voice Clone
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoPresetKey('bonafide_speech')}
                    data-testid="walkthrough-preset-bonafide"
                    className={`px-3 py-1.5 rounded-[9px] text-xs font-medium border transition-colors cursor-pointer ${
                      demoPresetKey === 'bonafide_speech'
                        ? 'bg-[#152236] border-[#34D399]/60 text-[#F1F5F9]'
                        : 'bg-[#0D1727] border-[#26354A] text-[#A3B2C7] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Sample B: Bona Fide Speech
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 min-w-0 bg-[#0D1727] border border-[#26354A] rounded-[12px] p-4 space-y-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[#A3B2C7] truncate">
                      {activeDemo.filename}
                    </span>
                    <ClassificationResult
                      classification={activeDemo.classification}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="bg-[#111B2B] border border-[#26354A] rounded-[9px] p-3">
                      <div className="text-[#A3B2C7]">
                        Synthetic Score (Class 1)
                      </div>
                      <div className="text-xl font-mono font-semibold text-[#F1F5F9] mt-1">
                        {activeDemo.syntheticScore.toFixed(4)}
                      </div>
                    </div>
                    <div className="bg-[#111B2B] border border-[#26354A] rounded-[9px] p-3">
                      <div className="text-[#A3B2C7]">
                        Genuine Score (Class 0)
                      </div>
                      <div className="text-xl font-mono font-semibold text-[#F1F5F9] mt-1">
                        {activeDemo.genuineScore.toFixed(4)}
                      </div>
                    </div>
                  </div>

                  <p className="text-[#A3B2C7] leading-relaxed">
                    {activeDemo.notes}
                  </p>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1D2A3C] font-mono text-xs">
                    <div>
                      <span className="text-[#718198]">Centroid: </span>
                      <span className="text-[#F1F5F9]">
                        {activeDemo.spectralCentroidHz} Hz
                      </span>
                    </div>
                    <div>
                      <span className="text-[#718198]">Rolloff: </span>
                      <span className="text-[#F1F5F9]">
                        {activeDemo.spectralRolloffHz} Hz
                      </span>
                    </div>
                    <div>
                      <span className="text-[#718198]">RMS Energy: </span>
                      <span className="text-[#F1F5F9]">
                        {activeDemo.rmsEnergy}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#718198]">ZCR: </span>
                      <span className="text-[#F1F5F9]">{activeDemo.zcr}</span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 min-w-0 space-y-3">
                  <WaveformVisualizer
                    peaks={activeDemo.peaks}
                    durationSeconds={activeDemo.durationSeconds}
                    segments={activeDemo.segments}
                    label={`${activeDemo.label} (Illustrative Walkthrough)`}
                  />
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs text-[#A3B2C7]">
                    <span>
                      Want to run real Wav2Vec2 inference on your own audio or a
                      live 16 kHz calibration signal?
                    </span>
                    <PrimaryButton
                      size="sm"
                      onClick={() => onNavigate('/analyze')}
                    >
                      Run Live Detector in Workspace
                    </PrimaryButton>
                  </div>
                </div>
              </div>
            </section>

            {/* 5. Research Foundation Summary & Paper Datasets */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 min-w-0 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3.5">
                <div className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9]">
                  <Award className="w-4 h-4 text-[#60A5FA]" />
                  <h2>Published Research Foundation</h2>
                </div>
                <p className="text-xs sm:text-sm text-[#A3B2C7] leading-relaxed">
                  Voice Authenticity Lab implements an advanced acoustic forensics pipeline{' '}
                  <strong className="text-[#F1F5F9]">
                    &ldquo;AI-Powered Voice Cloning Detection System: A
                    Comprehensive Approach to Deepfake Prevention and Audio
                    Authenticity Verification&rdquo;
                  </strong>{' '}
                  designed for deepfake audio prevention, high-resolution feature inspection,
                  and empirical sequence classification.
                </p>
                <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1 text-xs">
                  <div className="text-[#F1F5F9] font-semibold">
                    Core Architecture
                  </div>
                  <div className="text-[#A3B2C7]">
                    Wav2Vec2 7-layer CNN Feature Encoder + 12-layer Transformer Context Network
                  </div>
                  <div className="text-[#F1F5F9] font-semibold pt-1.5">
                    Acoustic Forensics
                  </div>
                  <div className="text-[#A3B2C7]">
                    Short-Time Energy, Spectral Centroid, Rolloff &amp; Zero Crossing Rate Profiling
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 min-w-0 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#F1F5F9]">
                    Paper Reference Datasets &amp; Research Targets
                  </h2>
                  <span className="text-xs font-mono text-[#FBBF24]">
                    Targets: &gt;90% Acc · &lt;100 ms
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#26354A] text-[#A3B2C7]">
                        <th className="py-2 pr-3 font-medium">Dataset</th>
                        <th className="py-2 px-3 font-medium">Samples</th>
                        <th className="py-2 px-3 font-medium">Speakers</th>
                        <th className="py-2 pl-3 font-medium">
                          Cloning Source
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1D2A3C] text-[#F1F5F9]">
                      {PAPER_REPORTED_DATASETS.map((ds) => (
                        <tr key={ds.dataset}>
                          <td className="py-2 pr-3 font-semibold">
                            {ds.dataset}
                          </td>
                          <td className="py-2 px-3 font-mono text-[#60A5FA]">
                            {ds.samples}
                          </td>
                          <td className="py-2 px-3 font-mono">{ds.speakers}</td>
                          <td className="py-2 pl-3 text-[#A3B2C7]">
                            {ds.cloningTech}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A3B2C7]">
                  <span>
                    Active checkpoint fine-tuned on ASVspoof 2021 Physical
                    Access.
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/evaluation-overview')}
                    className="text-[#60A5FA] hover:text-[#93C5FD] font-medium cursor-pointer"
                  >
                    Explore Evaluation Protocol &rarr;
                  </button>
                </div>
              </div>
            </section>

            {/* 6. Final Call to Action */}
            <section className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-1.5 max-w-2xl">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.015em] text-[#F1F5F9]">
                  Ready to Verify Speech Authenticity?
                </h2>
                <p className="text-xs sm:text-sm text-[#A3B2C7] leading-relaxed">
                  Access the full verification workstation to analyze audio
                  uploads, monitor live microphone windows, run labeled dataset
                  evaluations, and export forensic PDF/JSON reports.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <PrimaryButton
                  size="lg"
                  onClick={() =>
                    onNavigate(isAuthenticated ? '/analyze' : '/register')
                  }
                  icon={<AudioWaveform className="w-4 h-4" />}
                >
                  Start Audio Verification
                </PrimaryButton>
                <SecondaryButton
                  size="lg"
                  onClick={() => onNavigate('/methodology')}
                >
                  Read Research Methodology
                </SecondaryButton>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Public Footer */}
      <footer className="border-t border-[#1D2A3C] bg-[#0C1321] px-4 sm:px-6 lg:px-10 py-6 mt-auto">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#718198]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-[#F1F5F9] font-medium">
              Voice Authenticity Lab
            </span>
            <span>·</span>
            <span>AI Voice Cloning Detection &amp; Acoustic Forensics</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/methodology')}
              className="hover:text-[#F1F5F9] cursor-pointer"
            >
              Methodology
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/documentation')}
              className="hover:text-[#F1F5F9] cursor-pointer"
            >
              Documentation
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="hover:text-[#F1F5F9] cursor-pointer"
            >
              Privacy Policy
            </button>
            <a
              href="https://huggingface.co/Vansh180/deepfake-audio-wav2vec2"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#F1F5F9]"
            >
              <span>Wav2Vec2 Checkpoint</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
