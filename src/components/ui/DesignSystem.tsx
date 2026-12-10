import React, { useState, useRef, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Upload,
  FileAudio,
  Play,
  Pause,
  Trash2,
  Download,
  ChevronDown,
  RefreshCw,
  Clock,
  Cpu,
} from 'lucide-react';
import type {
  AnalysisRecord,
  ClassificationLabel,
  DetectorModelStatus,
} from '../../types/forensics';
import {
  downloadForensicJson,
  downloadForensicCsv,
  downloadForensicPdf,
} from '../../lib/reportExport';

// ---------------------------------------------------------------------------
// 1. PageHeader — Compact operational workspace header
// ---------------------------------------------------------------------------
interface PageHeaderProps {
  category?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  category,
  title,
  description,
  actions,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1D2A3C]">
    <div className="space-y-1.5 min-w-0">
      {category && (
        <div className="text-xs font-medium text-[#60A5FA]">{category}</div>
      )}
      <h1 className="text-[24px] sm:text-[29px] font-semibold tracking-[-0.02em] leading-[1.2] text-[#F1F5F9]">
        {title}
      </h1>
      {description && (
        <p className="text-sm text-[#A3B2C7] max-w-3xl leading-[1.6]">
          {description}
        </p>
      )}
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {actions}
      </div>
    )}
  </div>
);

// ---------------------------------------------------------------------------
// 2. PrimaryButton & SecondaryButton — 9px radius, accessible touch targets
// ---------------------------------------------------------------------------
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
  tone?: 'default' | 'danger';
}

export const PrimaryButton: React.FC<ButtonProps> = ({
  children,
  size = 'md',
  loading = false,
  icon,
  disabled,
  className = '',
  ...rest
}) => {
  const sizeClasses =
    size === 'sm'
      ? 'px-3.5 py-2 text-xs min-h-[36px]'
      : size === 'lg'
      ? 'px-5 py-2.5 text-sm min-h-[44px]'
      : 'px-4 py-2 text-sm min-h-[40px]';

  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold rounded-[9px] bg-[#60A5FA] text-[#090E19] hover:bg-[#93C5FD] active:bg-[#38BDF8] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${sizeClasses} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
      <span>{children}</span>
    </button>
  );
};

export const SecondaryButton: React.FC<ButtonProps> = ({
  children,
  size = 'md',
  loading = false,
  icon,
  tone = 'default',
  disabled,
  className = '',
  ...rest
}) => {
  const sizeClasses =
    size === 'sm'
      ? 'px-3.5 py-2 text-xs min-h-[36px]'
      : size === 'lg'
      ? 'px-5 py-2.5 text-sm min-h-[44px]'
      : 'px-4 py-2 text-sm min-h-[40px]';

  const toneClasses =
    tone === 'danger'
      ? 'bg-[#152236] border-[#FB7185]/40 text-[#FB7185] hover:bg-[#FB7185]/15 hover:border-[#FB7185]/65'
      : 'bg-[#152236] border-[#26354A] text-[#F1F5F9] hover:bg-[#1B2B42] hover:border-[#60A5FA]/50';

  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-medium rounded-[9px] border transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${sizeClasses} ${toneClasses} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
      <span>{children}</span>
    </button>
  );
};

// ---------------------------------------------------------------------------
// 3. DetectorStatusIndicator — System readiness strip (#111B2B, 12px radius)
// ---------------------------------------------------------------------------
interface DetectorStatusIndicatorProps {
  modelStatus: DetectorModelStatus | null;
  compact?: boolean;
  onRefresh?: () => void;
}

export const DetectorStatusIndicator: React.FC<DetectorStatusIndicatorProps> = ({
  modelStatus,
  compact = false,
  onRefresh,
}) => {
  const isReady = Boolean(modelStatus?.ready);
  const isReachable = Boolean(modelStatus?.service_reachable);

  const stateLabel = isReady
    ? 'Detector Ready'
    : isReachable
    ? 'Loading Model'
    : modelStatus === null
    ? 'Checking Readiness...'
    : 'Detector Unavailable';

  const statusTone = isReady
    ? 'text-[#34D399]'
    : isReachable || modelStatus === null
    ? 'text-[#FBBF24]'
    : 'text-[#FB7185]';

  if (compact) {
    return (
      <div
        className="inline-flex items-center gap-2 text-xs font-medium"
        data-testid="detector-status-compact"
      >
        {isReady ? (
          <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
        ) : isReachable || modelStatus === null ? (
          <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
        ) : (
          <XCircle className="w-4 h-4 text-[#FB7185] shrink-0" />
        )}
        <span className={statusTone}>{stateLabel}</span>
      </div>
    );
  }

  return (
    <div
      className="bg-[#111B2B] border border-[#26354A] rounded-[12px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
      data-testid="detector-status-bar"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
        <div className="inline-flex items-center gap-2 font-semibold">
          {isReady ? (
            <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
          ) : isReachable || modelStatus === null ? (
            <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-[#FB7185] shrink-0" />
          )}
          <span className={statusTone}>{stateLabel}</span>
        </div>

        <span className="text-[#718198] hidden sm:inline">|</span>

        <div className="flex items-center gap-1.5 text-[#A3B2C7] min-w-0">
          <Cpu className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
          <span className="truncate">
            Active Model:{' '}
            <strong className="font-mono text-[#F1F5F9] font-medium">
              {modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'}
            </strong>
          </span>
          <span className="font-mono text-[#718198] hidden md:inline">
            (rev {modelStatus?.model_version || 'e1197e2063de'})
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#A3B2C7]">
        <span>{modelStatus?.target_sample_rate_hz || 16000} Hz Mono</span>
        <span className="text-[#718198]">·</span>
        <span>Window {modelStatus?.window_seconds.toFixed(1) ?? '4.0'}s</span>
        <span className="text-[#718198]">·</span>
        <span className="uppercase">{modelStatus?.device || 'CPU'}</span>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh detector status"
            className="ml-1 p-1.5 rounded-[9px] bg-[#152236] hover:bg-[#1B2B42] border border-[#26354A] text-[#A3B2C7] hover:text-[#F1F5F9] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. ClassificationResult — Accessible icon + label + semantic color
// ---------------------------------------------------------------------------
interface ClassificationResultProps {
  classification: ClassificationLabel;
  size?: 'sm' | 'md' | 'lg';
}

export const ClassificationResult: React.FC<ClassificationResultProps> = ({
  classification,
  size = 'sm',
}) => {
  const isSynthetic = classification === 'likely_synthetic';
  const isGenuine = classification === 'likely_genuine';

  const label = isSynthetic
    ? 'Likely Synthetic'
    : isGenuine
    ? 'Likely Genuine'
    : 'Inconclusive';

  const Icon = isSynthetic
    ? XCircle
    : isGenuine
    ? CheckCircle2
    : AlertTriangle;

  const colorClasses = isSynthetic
    ? 'text-[#FB7185] bg-[#FB7185]/10 border-[#FB7185]/35'
    : isGenuine
    ? 'text-[#34D399] bg-[#34D399]/10 border-[#34D399]/35'
    : 'text-[#FBBF24] bg-[#FBBF24]/10 border-[#FBBF24]/35';

  const sizeClasses =
    size === 'lg'
      ? 'px-3.5 py-1.5 text-base font-semibold gap-2 rounded-[9px]'
      : size === 'md'
      ? 'px-3 py-1 text-xs font-semibold gap-1.5 rounded-[9px]'
      : 'px-2.5 py-1 text-xs font-medium gap-1.5 rounded-[9px]';

  const iconSize = size === 'lg' ? 'w-5 h-5' : 'w-3.5 h-3.5';

  return (
    <span
      className={`inline-flex items-center border whitespace-nowrap ${colorClasses} ${sizeClasses}`}
      data-testid="classification-result"
    >
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

// ---------------------------------------------------------------------------
// 5. MetricDisplay — Clean data cell with tabular-nums
// ---------------------------------------------------------------------------
interface MetricDisplayProps {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: 'default' | 'primary' | 'genuine' | 'synthetic' | 'warning';
  testId?: string;
}

export const MetricDisplay: React.FC<MetricDisplayProps> = ({
  label,
  value,
  sublabel,
  tone = 'default',
  testId,
}) => {
  const valueTone =
    tone === 'primary'
      ? 'text-[#60A5FA]'
      : tone === 'genuine'
      ? 'text-[#34D399]'
      : tone === 'synthetic'
      ? 'text-[#FB7185]'
      : tone === 'warning'
      ? 'text-[#FBBF24]'
      : 'text-[#F1F5F9]';

  return (
    <div className="bg-[#152236] border border-[#26354A] rounded-[12px] p-4 flex flex-col justify-between">
      <div className="text-xs font-medium text-[#A3B2C7]">{label}</div>
      <div
        className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums tracking-tight ${valueTone}`}
        data-testid={testId}
      >
        {value}
      </div>
      {sublabel && (
        <div className="mt-1 text-xs text-[#718198] font-mono truncate">
          {sublabel}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6. FileUploadZone — Drag-and-drop & click-to-browse audio upload
// ---------------------------------------------------------------------------
interface FileUploadZoneProps {
  onSelectFile: (file: File) => void;
  disabled?: boolean;
  maxFileSizeMb?: number;
  maxDurationSeconds?: number;
  supportedFormats?: string[];
}

export const FileUploadZone: React.FC<FileUploadZoneProps> = ({
  onSelectFile,
  disabled = false,
  maxFileSizeMb = 25,
  maxDurationSeconds = 300,
  supportedFormats = ['WAV', 'MP3', 'FLAC', 'OGG', 'M4A', 'WEBM'],
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const f = e.dataTransfer.files?.[0];
    if (f) onSelectFile(f);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`border border-dashed rounded-[12px] p-6 sm:p-8 text-center transition-colors ${
        isDragging
          ? 'border-[#60A5FA] bg-[#152236]'
          : 'border-[#26354A] bg-[#0D1727] hover:border-[#60A5FA]/60'
      } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".wav,.mp3,.flac,.ogg,.m4a,.webm,audio/*"
        disabled={disabled}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelectFile(f);
          e.target.value = '';
        }}
        className="sr-only"
        id="audio-file-upload-input"
        data-testid="audio-file-input"
      />
      <div className="mx-auto w-11 h-11 rounded-[12px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#60A5FA] mb-3.5">
        <Upload className="w-5 h-5" />
      </div>
      <div className="text-base font-semibold text-[#F1F5F9]">
        Drop an audio recording here, or browse from your device
      </div>
      <p className="text-xs text-[#A3B2C7] mt-1.5 max-w-lg mx-auto leading-relaxed">
        Supported formats: {supportedFormats.join(', ')} · Max size:{' '}
        <span className="font-mono text-[#F1F5F9]">{maxFileSizeMb} MB</span> · Max
        duration:{' '}
        <span className="font-mono text-[#F1F5F9]">{maxDurationSeconds}s</span>.
        Audio is resampled to 16,000 Hz mono for Wav2Vec2 inference.
      </p>
      <div className="mt-4">
        <SecondaryButton
          size="md"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          icon={<FileAudio className="w-4 h-4 text-[#60A5FA]" />}
        >
          Select Audio File
        </SecondaryButton>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7. AudioFileSummary — Selected file metadata & clear button
// ---------------------------------------------------------------------------
interface AudioFileSummaryProps {
  file: File;
  durationSeconds?: number;
  sampleRate?: number;
  channels?: number;
  onRemove: () => void;
  disabled?: boolean;
}

export const AudioFileSummary: React.FC<AudioFileSummaryProps> = ({
  file,
  durationSeconds,
  sampleRate,
  channels,
  onRemove,
  disabled = false,
}) => (
  <div
    className="bg-[#0D1727] border border-[#26354A] rounded-[12px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    data-testid="selected-file-summary"
  >
    <div className="flex items-start sm:items-center gap-3 min-w-0">
      <div className="p-2.5 rounded-[9px] bg-[#152236] border border-[#26354A] text-[#60A5FA] shrink-0">
        <FileAudio className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <div
          className="text-sm font-medium text-[#F1F5F9] truncate"
          title={file.name}
        >
          {file.name}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[#A3B2C7] mt-0.5">
          <span>{(file.size / 1024).toFixed(1)} KB</span>
          <span>·</span>
          <span>{file.type || 'audio/wav'}</span>
          {durationSeconds !== undefined && (
            <>
              <span>·</span>
              <span className="text-[#F1F5F9]">
                {durationSeconds.toFixed(2)}s
              </span>
            </>
          )}
          {sampleRate !== undefined && (
            <>
              <span>·</span>
              <span>{sampleRate} Hz</span>
            </>
          )}
          {channels !== undefined && (
            <>
              <span>·</span>
              <span>{channels === 1 ? 'Mono' : `${channels}ch`}</span>
            </>
          )}
        </div>
      </div>
    </div>
    <SecondaryButton
      size="sm"
      tone="danger"
      onClick={onRemove}
      disabled={disabled}
      icon={<Trash2 className="w-3.5 h-3.5" />}
    >
      Remove File
    </SecondaryButton>
  </div>
);

// ---------------------------------------------------------------------------
// 8. AudioPlayer — Custom dark playback bar
// ---------------------------------------------------------------------------
interface AudioPlayerProps {
  audioUrl: string;
  onTimeUpdate?: (currentTime: number) => void;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  audioUrl,
  onTimeUpdate,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [audioUrl]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      void el.play();
    }
  };

  return (
    <div className="bg-[#0D1727] border border-[#26354A] rounded-[12px] px-4 py-3 flex items-center gap-3.5">
      <audio
        ref={audioRef}
        src={audioUrl}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          onTimeUpdate?.(t);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause audio preview' : 'Play audio preview'}
        className="w-9 h-9 rounded-[9px] bg-[#60A5FA] hover:bg-[#93C5FD] text-[#090E19] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
      >
        {playing ? (
          <Pause className="w-4 h-4" />
        ) : (
          <Play className="w-4 h-4 ml-0.5" />
        )}
      </button>

      <input
        type="range"
        min={0}
        max={duration || 1}
        step={0.01}
        value={currentTime}
        aria-label="Seek audio position"
        onChange={(e) => {
          const val = Number(e.target.value);
          if (audioRef.current) {
            audioRef.current.currentTime = val;
          }
          setCurrentTime(val);
          onTimeUpdate?.(val);
        }}
        className="flex-1 accent-[#60A5FA] h-1.5 bg-[#152236] rounded-lg cursor-pointer"
      />

      <div className="text-xs font-mono tabular-nums text-[#A3B2C7] shrink-0">
        {currentTime.toFixed(2)}s / {(duration || 0).toFixed(2)}s
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 9. AnalysisStatusPanel — Explicit 9-stage processing pipeline display
// ---------------------------------------------------------------------------
export type AnalysisPipelineStage =
  | 'idle'
  | 'validating_input'
  | 'uploading'
  | 'preprocessing'
  | 'waiting_for_detector'
  | 'analyzing'
  | 'completed'
  | 'inconclusive'
  | 'failed';

interface AnalysisStatusPanelProps {
  filename: string;
  modelName?: string;
  stage?: AnalysisPipelineStage;
}

const PIPELINE_STEPS: Array<{
  id: AnalysisPipelineStage;
  label: string;
  detail: string;
}> = [
  {
    id: 'validating_input',
    label: 'Validating input',
    detail: 'Magic-byte container & size check',
  },
  {
    id: 'uploading',
    label: 'Uploading',
    detail: 'Streaming multipart payload to /api/analyses',
  },
  {
    id: 'preprocessing',
    label: 'Preprocessing',
    detail: 'Decoding & resampling to 16,000 Hz mono PCM',
  },
  {
    id: 'waiting_for_detector',
    label: 'Waiting for detector',
    detail: 'Acquiring bounded inference slot',
  },
  {
    id: 'analyzing',
    label: 'Analyzing',
    detail: 'Wav2Vec2 sequence & 4.0s segment evaluation',
  },
];

export const AnalysisStatusPanel: React.FC<AnalysisStatusPanelProps> = ({
  filename,
  modelName = 'Vansh180/deepfake-audio-wav2vec2',
  stage = 'analyzing',
}) => {
  const activeIdx = Math.max(
    0,
    PIPELINE_STEPS.findIndex((s) => s.id === stage)
  );

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="analysis-status-panel"
      className="bg-[#111B2B] border border-[#60A5FA]/45 rounded-[12px] p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#60A5FA] animate-spin shrink-0" />
          <div>
            <div className="text-sm font-semibold text-[#F1F5F9]">
              Executing Acoustic Authenticity Pipeline — {filename}
            </div>
            <p className="text-xs text-[#A3B2C7] mt-0.5">
              Active checkpoint:{' '}
              <span className="font-mono text-[#F1F5F9]">{modelName}</span> ·
              Temporary upload is unlinked immediately after inference.
            </p>
          </div>
        </div>
        <span className="text-xs font-mono px-2.5 py-1 rounded-[9px] bg-[#152236] border border-[#26354A] text-[#7DD3FC]">
          Stage {activeIdx + 1} of {PIPELINE_STEPS.length}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2 border-t border-[#1D2A3C]">
        {PIPELINE_STEPS.map((step, idx) => {
          const isDone = idx < activeIdx;
          const isCurrent = idx === activeIdx;
          return (
            <div
              key={step.id}
              className={`rounded-[9px] p-2.5 border text-xs ${
                isCurrent
                  ? 'bg-[#152236] border-[#60A5FA] text-[#F1F5F9]'
                  : isDone
                  ? 'bg-[#0D1727] border-[#34D399]/35 text-[#A3B2C7]'
                  : 'bg-[#0D1727] border-[#1D2A3C] text-[#718198]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-medium">
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                ) : isCurrent ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#60A5FA] animate-spin shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-[#718198] shrink-0" />
                )}
                <span className="truncate">{step.label}</span>
              </div>
              <div className="mt-1 text-xs text-[#718198] leading-snug">
                {step.detail}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 10. ReportDownloadAction — Single clean dropdown for PDF / JSON / CSV
// ---------------------------------------------------------------------------
interface ReportDownloadActionProps {
  record: AnalysisRecord;
  onNotify?: (message: string) => void;
}

export const ReportDownloadAction: React.FC<ReportDownloadActionProps> = ({
  record,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <SecondaryButton
        size="sm"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid={`export-menu-btn-${record.analysis_id}`}
        icon={<Download className="w-3.5 h-3.5 text-[#60A5FA]" />}
      >
        <span>Download Report</span>
        <ChevronDown className="w-3.5 h-3.5 text-[#A3B2C7] ml-0.5" />
      </SecondaryButton>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-48 rounded-[12px] bg-[#152236] border border-[#26354A] shadow-xl py-1.5 z-30 text-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              downloadForensicPdf(record);
              onNotify?.(`Downloaded PDF report (${record.analysis_id})`);
              setOpen(false);
            }}
            className="w-full px-3.5 py-2 text-left text-[#F1F5F9] hover:bg-[#1B2B42] flex items-center justify-between cursor-pointer"
          >
            <span>Forensic Report (PDF)</span>
            <span className="font-mono text-[#60A5FA]">.pdf</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              downloadForensicJson(record);
              onNotify?.(`Downloaded JSON report (${record.analysis_id})`);
              setOpen(false);
            }}
            className="w-full px-3.5 py-2 text-left text-[#F1F5F9] hover:bg-[#1B2B42] flex items-center justify-between cursor-pointer"
          >
            <span>Structured Telemetry (JSON)</span>
            <span className="font-mono text-[#38BDF8]">.json</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              downloadForensicCsv(record);
              onNotify?.(`Downloaded CSV report (${record.analysis_id})`);
              setOpen(false);
            }}
            className="w-full px-3.5 py-2 text-left text-[#F1F5F9] hover:bg-[#1B2B42] flex items-center justify-between cursor-pointer"
          >
            <span>Segment Metrics (CSV)</span>
            <span className="font-mono text-[#34D399]">.csv</span>
          </button>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 11. AnalysisTable — Desktop table + responsive mobile cards
// ---------------------------------------------------------------------------
interface AnalysisTableProps {
  records: AnalysisRecord[];
  selectedId?: string | null;
  compact?: boolean;
  onInspect: (record: AnalysisRecord) => void;
  onRequestDelete?: (record: AnalysisRecord) => void;
  onNotify?: (message: string) => void;
}

export const AnalysisTable: React.FC<AnalysisTableProps> = ({
  records,
  selectedId,
  compact = false,
  onInspect,
  onRequestDelete,
  onNotify,
}) => {
  return (
    <div className="w-full" data-testid="analysis-table">
      {/* Desktop Table View */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#26354A] text-[#A3B2C7]">
              <th className="py-3 pr-3 font-medium">Audio Recording</th>
              <th className="py-3 px-3 font-medium">Source</th>
              <th className="py-3 px-3 font-medium">Classification</th>
              <th className="py-3 px-3 font-medium text-right">
                Synthetic Score
              </th>
              <th className="py-3 px-3 font-medium text-right">Duration</th>
              {!compact && (
                <th className="py-3 px-3 font-medium text-right">Latency</th>
              )}
              <th className="py-3 px-3 font-medium">Timestamp</th>
              <th className="py-3 pl-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D2A3C]">
            {records.map((rec) => {
              const isSelected = selectedId === rec.analysis_id;
              return (
                <tr
                  key={rec.analysis_id}
                  className={`transition-colors ${
                    isSelected ? 'bg-[#152236]' : 'hover:bg-[#152236]/60'
                  }`}
                >
                  <td className="py-3 pr-3 max-w-[220px]">
                    <div
                      className="font-medium text-[#F1F5F9] truncate"
                      title={rec.filename}
                    >
                      {rec.filename}
                    </div>
                    <div className="font-mono text-xs text-[#718198] truncate">
                      {rec.analysis_id}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-[#A3B2C7] whitespace-nowrap">
                    {rec.source === 'live_recording'
                      ? 'Live Monitor'
                      : 'File Upload'}
                  </td>
                  <td className="py-3 px-3">
                    <ClassificationResult classification={rec.classification} />
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F1F5F9] whitespace-nowrap">
                    {rec.score !== null ? rec.score.toFixed(4) : 'N/A'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A3B2C7] whitespace-nowrap">
                    {rec.audio_duration_seconds.toFixed(2)}s
                  </td>
                  {!compact && (
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#60A5FA] whitespace-nowrap">
                      {rec.processing_time_ms.toFixed(1)} ms
                    </td>
                  )}
                  <td className="py-3 px-3 font-mono tabular-nums text-[#A3B2C7] whitespace-nowrap">
                    {new Date(rec.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2">
                      <SecondaryButton
                        size="sm"
                        onClick={() => onInspect(rec)}
                      >
                        {isSelected ? 'Hide' : 'Inspect'}
                      </SecondaryButton>
                      {!compact && (
                        <ReportDownloadAction
                          record={rec}
                          onNotify={onNotify}
                        />
                      )}
                      {onRequestDelete && (
                        <button
                          type="button"
                          onClick={() => onRequestDelete(rec)}
                          aria-label={`Delete analysis ${rec.filename}`}
                          className="p-2 rounded-[9px] text-[#A3B2C7] hover:text-[#FB7185] hover:bg-[#FB7185]/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked List View */}
      <div className="md:hidden divide-y divide-[#1D2A3C]">
        {records.map((rec) => {
          const isSelected = selectedId === rec.analysis_id;
          return (
            <div key={rec.analysis_id} className="py-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F1F5F9] truncate">
                    {rec.filename}
                  </div>
                  <div className="text-xs font-mono text-[#718198]">
                    {rec.analysis_id} ·{' '}
                    {rec.source === 'live_recording' ? 'Live' : 'Upload'}
                  </div>
                </div>
                <ClassificationResult classification={rec.classification} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#A3B2C7]">
                <span>
                  Score:{' '}
                  <strong className="text-[#F1F5F9]">
                    {rec.score !== null ? rec.score.toFixed(4) : 'N/A'}
                  </strong>
                </span>
                <span>Duration: {rec.audio_duration_seconds.toFixed(2)}s</span>
                <span>{rec.processing_time_ms.toFixed(1)} ms</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <SecondaryButton size="sm" onClick={() => onInspect(rec)}>
                  {isSelected ? 'Hide Details' : 'Inspect Result'}
                </SecondaryButton>
                <ReportDownloadAction record={rec} onNotify={onNotify} />
                {onRequestDelete && (
                  <SecondaryButton
                    size="sm"
                    tone="danger"
                    onClick={() => onRequestDelete(rec)}
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                  >
                    Delete
                  </SecondaryButton>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 12. EmptyState & ErrorState — Honest state feedback
// ---------------------------------------------------------------------------
interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  testId?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  testId,
}) => (
  <div
    data-testid={testId}
    className="bg-[#0D1727] border border-[#26354A] rounded-[12px] p-8 text-center space-y-3"
  >
    {icon && (
      <div className="mx-auto w-11 h-11 rounded-[12px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#60A5FA]">
        {icon}
      </div>
    )}
    <h3 className="text-base font-semibold text-[#F1F5F9]">{title}</h3>
    <p className="text-xs sm:text-sm text-[#A3B2C7] max-w-md mx-auto leading-relaxed">
      {description}
    </p>
    {action && <div className="pt-2">{action}</div>}
  </div>
);

interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?: () => void;
  testId?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  onRetry,
  testId,
}) => (
  <div
    role="alert"
    data-testid={testId}
    className="bg-[#111B2B] border border-[#FB7185]/45 rounded-[12px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
  >
    <div className="flex items-start gap-3">
      <XCircle className="w-5 h-5 text-[#FB7185] shrink-0 mt-0.5" />
      <div className="space-y-1">
        <div className="text-sm font-semibold text-[#F1F5F9]">{title}</div>
        <p className="text-xs text-[#A3B2C7] leading-relaxed">{message}</p>
      </div>
    </div>
    {onRetry && (
      <SecondaryButton size="sm" onClick={onRetry} className="shrink-0">
        Retry Request
      </SecondaryButton>
    )}
  </div>
);

// ---------------------------------------------------------------------------
// 13. ConfirmDialog — Accessible modal for destructive actions
// ---------------------------------------------------------------------------
interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[16px] max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-[9px] bg-[#FB7185]/15 border border-[#FB7185]/40 text-[#FB7185] shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h3
              id="confirm-dialog-title"
              className="text-base font-semibold text-[#F1F5F9]"
            >
              {title}
            </h3>
            <p className="text-xs sm:text-sm text-[#A3B2C7] leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#1D2A3C]">
          <SecondaryButton size="sm" onClick={onCancel}>
            Cancel
          </SecondaryButton>
          <SecondaryButton
            size="sm"
            tone="danger"
            onClick={onConfirm}
            data-testid="confirm-dialog-confirm-btn"
          >
            {confirmLabel}
          </SecondaryButton>
        </div>
      </div>
    </div>
  );
};
