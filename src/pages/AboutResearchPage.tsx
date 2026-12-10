import React from 'react';
import {
  BookOpen,
  Layers,
  ShieldAlert,
  ExternalLink,
  GitCompare,
  Database,
  ShieldCheck,
  Award,
  Cpu,
  Activity,
} from 'lucide-react';
import type { DetectorModelStatus } from '../types/forensics';
import { MODEL_LIMITATIONS_LIST } from '../lib/forensics';
import { PageHeader } from '../components/ui/DesignSystem';

interface AboutResearchPageProps {
  modelStatus: DetectorModelStatus | null;
}

export const PAPER_REPORTED_DATASETS = [
  {
    dataset: 'DeepSpeak v1.0',
    samples: '25,000+',
    speakers: '120',
    cloningTech: 'ElevenLabs',
    status: 'Paper Reference Corpus',
  },
  {
    dataset: 'DeepSpeak v2.0',
    samples: '35,000+',
    speakers: '100',
    cloningTech: 'Multiple platforms',
    status: 'Paper Reference Corpus',
  },
  {
    dataset: 'ASVspoof 2021',
    samples: '40,000+',
    speakers: '200+',
    cloningTech: 'Various TTS / VC systems',
    status: 'Fine-Tuning Corpus (PA Subset)',
  },
  {
    dataset: 'Custom Samples',
    samples: '15,000+',
    speakers: '50',
    cloningTech: 'Open-source voice cloning tools',
    status: 'Paper Reference Corpus',
  },
];

export const AboutResearchPage: React.FC<AboutResearchPageProps> = ({
  modelStatus,
}) => {
  const activeModelName =
    modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2';
  const activeModelVersion = modelStatus?.model_version || 'e1197e2063de';

  return (
    <div className="space-y-6" data-testid="about-research-page">
      <PageHeader
        category="Research Methodology & System Architecture"
        title="Research Methodology"
        description="AI-Powered Voice Cloning Detection System: A Comprehensive Approach to Deepfake Prevention and Audio Authenticity Verification."
      />

      {/* Publication Attribution Banner */}
      <section
        className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4"
        data-testid="paper-attribution-banner"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#1D2A3C] pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-[#60A5FA]">
              <Award className="w-4 h-4 shrink-0" />
              <span>
                Neural Acoustic Forensics &amp; Deepfake Detection Specification
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.015em] text-[#F1F5F9]">
              AI-Powered Voice Cloning Detection System: A Comprehensive
              Approach to Deepfake Prevention and Audio Authenticity
              Verification
            </h2>
          </div>
          <span className="px-3 py-1.5 rounded-[9px] bg-[#152236] border border-[#26354A] text-xs font-mono text-[#38BDF8] shrink-0">
            Acoustic Forensics Foundation
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1">
            <div className="text-[#718198] font-medium">Model Architecture</div>
            <div className="text-sm font-semibold text-[#F1F5F9]">
              Wav2Vec 2.0 PA Classifier
            </div>
            <div className="text-[#A3B2C7]">
              7-layer CNN temporal feature encoder + 12-layer Transformer context network (~94.4M parameters)
            </div>
          </div>

          <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1">
            <div className="text-[#718198] font-medium">Acoustic Artifact Analysis</div>
            <div className="text-sm font-semibold text-[#F1F5F9]">
              Multi-Metric Inspection
            </div>
            <div className="text-[#A3B2C7]">
              RMS Energy, Peak Amplitude, Spectral Centroid, 85% Rolloff, and Zero-Crossing Rate (ZCR)
            </div>
          </div>

          <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1">
            <div className="text-[#718198] font-medium">
              Research Targets vs. Active Runtime
            </div>
            <div className="text-sm font-semibold text-[#60A5FA] font-mono">
              Target: &gt;90% Acc · &lt;100 ms/seg
            </div>
            <div className="text-[#A3B2C7]">
              Paper targets are design objectives; live metrics in this app are
              computed strictly from real inference runs.
            </div>
          </div>
        </div>
      </section>

      {/* Section 1 & Section 2: Problem Landscape & Audio Feature Representation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3.5">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <BookOpen className="w-4 h-4 text-[#60A5FA]" />
            <h2>01. Problem &amp; Threat Landscape</h2>
          </div>
          <p className="text-xs sm:text-sm text-[#A3B2C7] leading-[1.6]">
            Modern neural text-to-speech (TTS), zero-shot voice conversion, and
            neural vocoders (such as WaveNet, HiFi-GAN, and diffusion
            synthesizers) can replicate a target speaker&apos;s vocal timbre,
            intonation, and cadence from only a few seconds of reference audio.
          </p>
          <p className="text-xs sm:text-sm text-[#A3B2C7] leading-[1.6]">
            These capabilities introduce severe risks across financial
            authentication, executive impersonation fraud, emergency-scam calls,
            and evidentiary media manipulation. Because human listeners cannot
            reliably perceive micro-second phase discontinuities or vocoder
            sub-band over-smoothing, automated acoustic forensics is required.
          </p>
          <div className="pt-2 border-t border-[#1D2A3C] grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-[#0D1727] border border-[#26354A] rounded-[9px] p-3">
              <div className="font-semibold text-[#F1F5F9]">Threat Vectors</div>
              <div className="text-[#A3B2C7] mt-0.5">
                Zero-shot TTS, real-time VC, replay &amp; spliced speech
              </div>
            </div>
            <div className="bg-[#0D1727] border border-[#26354A] rounded-[9px] p-3">
              <div className="font-semibold text-[#F1F5F9]">Defense Goal</div>
              <div className="text-[#A3B2C7] mt-0.5">
                Sub-segment acoustic verification &amp; audit reporting
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <Layers className="w-4 h-4 text-[#60A5FA]" />
            <h2>02. Audio Processing &amp; Feature Representation</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="bg-[#0D1727] border border-[#34D399]/35 rounded-[10px] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-[#34D399]">
                  Active Runtime Pipeline
                </span>
                <span className="px-2 py-0.5 rounded bg-[#34D399]/10 text-[#34D399] font-mono">
                  Executing Now
                </span>
              </div>
              <ul className="space-y-1.5 text-[#A3B2C7] list-disc list-inside leading-relaxed">
                <li>
                  <strong className="text-[#F1F5F9]">Container Check:</strong>{' '}
                  Magic-byte verification (WAV, MP3, FLAC, OGG, M4A, WEBM).
                </li>
                <li>
                  <strong className="text-[#F1F5F9]">Resampling:</strong>{' '}
                  16,000 Hz mono PCM normalization &amp; 4.0s window framing.
                </li>
                <li>
                  <strong className="text-[#F1F5F9]">
                    Learned Representations:
                  </strong>{' '}
                  7-layer 1D CNN latent waveform features + 12-layer Wav2Vec2
                  contextual transformer states.
                </li>
                <li>
                  <strong className="text-[#F1F5F9]">
                    STFT Spectral Descriptors:
                  </strong>{' '}
                  RMS energy, peak amplitude, spectral centroid, 85% rolloff,
                  zero-crossing rate, and silence ratio.
                </li>
              </ul>
            </div>

            <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[#38BDF8]">
                  Paper Research Features
                </span>
                <span className="px-2 py-0.5 rounded bg-[#152236] text-[#38BDF8] font-mono whitespace-nowrap shrink-0">
                  Research Context
                </span>
              </div>
              <ul className="space-y-1.5 text-[#A3B2C7] list-disc list-inside leading-relaxed">
                <li>
                  <strong className="text-[#F1F5F9]">MFCCs &amp; Gammatone:</strong>{' '}
                  Mel-Frequency Cepstral Coefficients capturing vocal-tract
                  envelope structure.
                </li>
                <li>
                  <strong className="text-[#F1F5F9]">
                    Log-Mel Spectrograms:
                  </strong>{' '}
                  2D time-frequency representations for convolutional spatial
                  filters.
                </li>
                <li>
                  <strong className="text-[#F1F5F9]">
                    Prosodic &amp; Phase Cues:
                  </strong>{' '}
                  Fundamental frequency (F0) contour stability and micro-prosody
                  transitions.
                </li>
                <li>
                  <strong className="text-[#F1F5F9]">
                    Speaker Embeddings:
                  </strong>{' '}
                  x-vector and TitaNet speaker identity representations.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      {/* Section 3: System Architecture Diagram (Responsive Native SVG) & Comparison */}
      <section
        className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-5"
        data-testid="system-architecture-section"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <GitCompare className="w-4 h-4 text-[#38BDF8]" />
            <h2>03. Detection Architecture &amp; Pipeline Topology</h2>
          </div>
          <span className="text-xs font-mono text-[#A3B2C7]">
            End-to-End Verification Flow
          </span>
        </div>

        {/* Responsive SVG System Architecture Diagram */}
        <div
          className="bg-[#0D1727] border border-[#26354A] rounded-[12px] p-4 overflow-x-auto"
          data-testid="system-architecture-diagram"
        >
          <svg
            viewBox="0 0 1080 175"
            className="w-full min-w-[760px] h-auto select-none"
            role="img"
            aria-label="System architecture diagram showing Audio Input, Preprocessing, Feature Extraction, Configured Detection Model, Score Interpretation, and Results and Reporting"
          >
            <defs>
              <marker
                id="arch-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#60A5FA" />
              </marker>
            </defs>

            {[
              {
                x: 12,
                step: '01 · INPUT',
                title: 'Audio Input',
                line1: 'File Upload & Live Mic',
                line2: 'WAV/MP3/FLAC/OGG',
                badge: 'ACTIVE',
                stroke: '#34D399',
              },
              {
                x: 190,
                step: '02 · SIGNAL',
                title: 'Preprocessing',
                line1: '16 kHz Mono Resample',
                line2: 'Zero-Mean Norm & 4s Frame',
                badge: 'ACTIVE',
                stroke: '#34D399',
              },
              {
                x: 368,
                step: '03 · FEATURES',
                title: 'Feature Extraction',
                line1: 'Active: 1D CNN + STFT',
                line2: 'Paper: MFCC / x-vector',
                badge: 'HYBRID',
                stroke: '#38BDF8',
              },
              {
                x: 546,
                step: '04 · INFERENCE',
                title: 'Detection Model',
                line1: 'Active: Wav2Vec2 / API',
                line2: 'Paper: CNN-BiLSTM',
                badge: 'ACTIVE',
                stroke: '#60A5FA',
              },
              {
                x: 724,
                step: '05 · DECISION',
                title: 'Score Interpretation',
                line1: 'Softmax [0, 1] Mapping',
                line2: 'Thresholds ≤0.40 / ≥0.60',
                badge: 'ACTIVE',
                stroke: '#34D399',
              },
              {
                x: 902,
                step: '06 · OUTPUT',
                title: 'Results & Reporting',
                line1: 'Waveform & Segments',
                line2: 'PDF / JSON / CSV Export',
                badge: 'ACTIVE',
                stroke: '#34D399',
              },
            ].map((node, i) => (
              <g key={node.title}>
                <rect
                  x={node.x}
                  y={16}
                  width={162}
                  height={142}
                  rx={10}
                  fill="#111B2B"
                  stroke={node.stroke}
                  strokeWidth="1.5"
                />
                <text
                  x={node.x + 12}
                  y={38}
                  fill="#60A5FA"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  {node.step}
                </text>
                <rect
                  x={node.x + 102}
                  y={25}
                  width={48}
                  height={16}
                  rx={4}
                  fill="#152236"
                  stroke="#26354A"
                />
                <text
                  x={node.x + 126}
                  y={36}
                  textAnchor="middle"
                  fill={node.badge === 'ACTIVE' ? '#34D399' : '#38BDF8'}
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  {node.badge}
                </text>
                <text
                  x={node.x + 12}
                  y={64}
                  fill="#F1F5F9"
                  fontSize="13"
                  fontFamily="Inter, sans-serif"
                  fontWeight="600"
                >
                  {node.title}
                </text>
                <line
                  x1={node.x + 12}
                  y1={76}
                  x2={node.x + 150}
                  y2={76}
                  stroke="#1D2A3C"
                />
                <text
                  x={node.x + 12}
                  y={100}
                  fill="#A3B2C7"
                  fontSize="10.5"
                  fontFamily="Inter, sans-serif"
                >
                  {node.line1}
                </text>
                <text
                  x={node.x + 12}
                  y={120}
                  fill="#A3B2C7"
                  fontSize="10.5"
                  fontFamily="Inter, sans-serif"
                >
                  {node.line2}
                </text>
                <text
                  x={node.x + 12}
                  y={144}
                  fill="#718198"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Stage 0{i + 1} Verified
                </text>
                {i < 5 && (
                  <line
                    x1={node.x + 162}
                    y1={87}
                    x2={node.x + 188}
                    y2={87}
                    stroke="#60A5FA"
                    strokeWidth="1.75"
                    markerEnd="url(#arch-arrow)"
                  />
                )}
              </g>
            ))}
          </svg>
        </div>

        {/* Comparison Table: Active Runtime vs Paper Architecture */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#26354A] text-[#A3B2C7]">
                <th className="py-2.5 pr-4 font-medium">Architectural Layer</th>
                <th className="py-2.5 px-4 font-medium text-[#34D399]">
                  Active Running Implementation (Executing in Product)
                </th>
                <th className="py-2.5 pl-4 font-medium text-[#38BDF8]">
                  Theoretical Architecture Reference
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2A3C] text-[#F1F5F9]">
              <tr>
                <td className="py-3 pr-4 font-medium text-[#A3B2C7]">
                  Model Identifier
                </td>
                <td className="py-3 px-4 font-mono">
                  {activeModelName} (rev {activeModelVersion})
                </td>
                <td className="py-3 pl-4 text-[#A3B2C7]">
                  Multi-branch Hybrid CNN-BiLSTM + Contrastive Network
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#A3B2C7]">
                  Network Topology
                </td>
                <td className="py-3 px-4">
                  <strong>Wav2Vec2ForSequenceClassification</strong>: 7-layer 1D
                  CNN feature encoder + 12-layer Transformer + classification
                  head (or Resemble Detect V2 API when configured)
                </td>
                <td className="py-3 pl-4 text-[#A3B2C7]">
                  Spatial 2D CNN over spectrograms + Bidirectional LSTM/GRU
                  temporal modeling + supervised contrastive embedding loss
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#A3B2C7]">
                  Acoustic Inputs
                </td>
                <td className="py-3 px-4">
                  16,000 Hz mono normalized waveform + STFT spectral centroid,
                  rolloff, ZCR, and RMS energy
                </td>
                <td className="py-3 pl-4 text-[#A3B2C7]">
                  Fused MFCCs, Log-Mel spectrograms, prosodic contours, and
                  x-vector / TitaNet speaker embeddings
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#A3B2C7]">
                  Training &amp; Calibration
                </td>
                <td className="py-3 px-4">
                  Fine-tuned on Balanced ASVspoof 2021 Physical Access (`0:
                  real`, `1: fake`)
                </td>
                <td className="py-3 pl-4 text-[#A3B2C7]">
                  Multi-corpus training across DeepSpeak v1/v2, ASVspoof 2021,
                  and open-source cloning corpora
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Datasets & Evaluation Context (Paper-Reported vs Measured) */}
      <section
        className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4"
        data-testid="paper-datasets-section"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <Database className="w-4 h-4 text-[#60A5FA]" />
            <h2>04. Datasets &amp; Evaluation Context</h2>
          </div>
          <span className="text-xs font-mono text-[#FBBF24]">
            Paper Reference Corpora vs. Live In-App Evaluation
          </span>
        </div>

        <p className="text-xs sm:text-sm text-[#A3B2C7] leading-relaxed">
          The baseline detection benchmark documents four reference
          datasets and defines expected performance targets (
          <strong className="text-[#F1F5F9]">
            &gt;90% detection accuracy
          </strong>{' '}
          and{' '}
          <strong className="text-[#F1F5F9]">
            &lt;100 ms per audio segment
          </strong>
          ). To maintain strict scientific integrity, those reference benchmark
          specifications are presented below as research context and are never
          conflated with live in-app evaluation runs.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#26354A] text-[#A3B2C7]">
                <th className="py-2.5 pr-4 font-medium">Dataset Name</th>
                <th className="py-2.5 px-4 font-medium">Paper-Reported Size</th>
                <th className="py-2.5 px-4 font-medium">Speakers</th>
                <th className="py-2.5 px-4 font-medium">
                  Cloning / Synthesis Technology
                </th>
                <th className="py-2.5 pl-4 font-medium">Role in System</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2A3C] text-[#F1F5F9]">
              {PAPER_REPORTED_DATASETS.map((ds) => (
                <tr key={ds.dataset}>
                  <td className="py-2.5 pr-4 font-semibold">{ds.dataset}</td>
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

      {/* Section 5: Challenges, Limitations & Future Work */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <ShieldAlert className="w-4 h-4 text-[#FBBF24]" />
            <h2>05. Challenges, Limitations &amp; Future Work</h2>
          </div>

          <ul className="space-y-1.5 text-xs text-[#A3B2C7] list-disc list-inside leading-relaxed">
            {MODEL_LIMITATIONS_LIST.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
            <li>
              <strong className="text-[#F1F5F9]">
                Generalization to Unseen Synthesizers:
              </strong>{' '}
              Next-generation diffusion and flow-matching voice models may
              exhibit fewer spectral framing artifacts, motivating continual
              contrastive adaptation.
            </li>
            <li>
              <strong className="text-[#F1F5F9]">
                Channel Compression &amp; Telephony Codecs:
              </strong>{' '}
              Low-bitrate Opus, AMR, or social-platform transcoding can mask
              high-frequency vocoder cues above 4 kHz.
            </li>
          </ul>

          <div className="pt-3 border-t border-[#1D2A3C] flex flex-wrap items-center gap-5 text-xs">
            <a
              href="https://huggingface.co/Vansh180/deepfake-audio-wav2vec2"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[#60A5FA] hover:text-[#93C5FD] font-medium"
            >
              Hugging Face Checkpoint (Vansh180/deepfake-audio-wav2vec2)
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://www.asvspoof.org/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[#60A5FA] hover:text-[#93C5FD] font-medium"
            >
              ASVspoof Challenge Benchmark Portal
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <ShieldCheck className="w-4 h-4 text-[#34D399]" />
            <h2>Privacy &amp; Ethical Verification</h2>
          </div>
          <p className="text-xs sm:text-sm text-[#A3B2C7] leading-[1.6]">
            Voice recordings contain biometric speaker characteristics. Voice
            Authenticity Lab enforces ephemeral audio handling: uploaded files
            and live microphone buffers are decoded in temporary storage and
            unlinked immediately after inference inside a{' '}
            <code className="text-[#F1F5F9]">finally</code> block.
          </p>
          <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-2 text-[#F1F5F9] font-semibold">
              <Cpu className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Decision Support Only</span>
            </div>
            <p className="text-[#A3B2C7] leading-relaxed">
              Probabilistic detector scores provide technical signal evidence
              and must be combined with provenance verification and independent
              forensic review before legal or disciplinary action.
            </p>
          </div>
          <div className="bg-[#0D1727] border border-[#26354A] rounded-[10px] p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-2 text-[#F1F5F9] font-semibold">
              <Activity className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Future Research Roadmap</span>
            </div>
            <p className="text-[#A3B2C7] leading-relaxed">
              Planned extensions include multilingual prosodic calibration,
              self-supervised contrastive pre-training on DeepSpeak v2.0, and
              adversarial robustness against psychoacoustic perturbations.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
