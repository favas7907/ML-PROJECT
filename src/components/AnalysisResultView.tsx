import React, { useState } from 'react';
import {
  Trash2,
  AlertTriangle,
  Sparkles,
  Info,
  Clock,
  Cpu,
  FileAudio,
} from 'lucide-react';
import type { AnalysisRecord } from '../types/forensics';
import {
  MODEL_LIMITATIONS_LIST,
  FORENSIC_DISCLAIMER,
} from '../lib/forensics';
import { authenticatedFetch } from '../lib/apiClient';
import { WaveformVisualizer } from './WaveformVisualizer';
import {
  ClassificationResult,
  ReportDownloadAction,
  SecondaryButton,
} from './ui/DesignSystem';

interface AnalysisResultViewProps {
  record: AnalysisRecord;
  onDelete?: (analysisId: string) => void;
  onRecordUpdated?: (updated: AnalysisRecord) => void;
  onNotify?: (message: string) => void;
}

export const AnalysisResultView: React.FC<AnalysisResultViewProps> = ({
  record,
  onDelete,
  onRecordUpdated,
  onNotify,
}) => {
  const [explaining, setExplaining] = useState(false);
  const [explanationText, setExplanationText] = useState<string | null>(
    record.narrative_explanation || null
  );
  const [explanationSource, setExplanationSource] = useState<string | null>(
    null
  );
  const [explainError, setExplainError] = useState<string | null>(null);

  const handleGenerateExplanation = async () => {
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await authenticatedFetch(
        `/api/analyses/${encodeURIComponent(record.analysis_id)}/explain`,
        {
          method: 'POST',
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || `Failed to generate summary (HTTP ${res.status})`
        );
      }
      setExplanationText(data.explanation);
      setExplanationSource(data.source);
      onRecordUpdated?.({
        ...record,
        narrative_explanation: data.explanation,
      });
      onNotify?.('Generated structured report narrative');
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : 'Unable to generate explanation.'
      );
    } finally {
      setExplaining(false);
    }
  };

  const detectorLabel = record.model_name || 'configured detector';
  const classificationSummary =
    record.classification === 'likely_synthetic'
      ? `Acoustic features align with synthetic, spoofed, or voice-cloned speech patterns in the ${detectorLabel} distribution.`
      : record.classification === 'likely_genuine'
      ? `Acoustic features align with bona fide human speech in the ${detectorLabel} distribution.`
      : 'Model score lies within the decision uncertainty interval (0.40–0.60) or the recording lacks sufficient non-silent speech.';

  return (
    <section className="space-y-5" data-testid="analysis-result-view">
      {/* Primary Verdict & Score Semantics Surface (#111B2B, 16px radius) */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#1D2A3C] pb-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A3B2C7]">
              <span className="font-semibold text-[#F1F5F9]">
                Analysis Result
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {record.analysis_id}
              </span>
              {record.provider && (
                <>
                  <span>·</span>
                  <span className="font-mono text-[#60A5FA]">
                    Provider: {record.provider}
                  </span>
                </>
              )}
              {record.provider_job_id && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums text-[#A3B2C7]">
                    Job: {record.provider_job_id}
                  </span>
                </>
              )}
              {record.raw_provider_label && (
                <>
                  <span>·</span>
                  <span className="font-mono text-[#A3B2C7]">
                    Label: {record.raw_provider_label}
                  </span>
                </>
              )}
              <span>·</span>
              <span className="font-mono tabular-nums">
                {new Date(record.created_at).toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <ClassificationResult
                classification={record.classification}
                size="lg"
              />
              <span className="text-xs font-mono text-[#A3B2C7] truncate max-w-xs">
                {record.filename}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-[#A3B2C7] max-w-2xl leading-relaxed">
              {classificationSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ReportDownloadAction record={record} onNotify={onNotify} />
            {onDelete && (
              <SecondaryButton
                size="sm"
                tone="danger"
                onClick={() => onDelete(record.analysis_id)}
                icon={<Trash2 className="w-3.5 h-3.5" />}
                aria-label={`Delete analysis ${record.analysis_id}`}
              >
                Delete
              </SecondaryButton>
            )}
          </div>
        </div>

        {/* 4-Column Score & Metadata Strip (Clean internal dividers, raw softmax scores only) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1D2A3C] bg-[#0D1727] border border-[#26354A] rounded-[12px]">
          <div className="p-4">
            <div className="text-xs text-[#A3B2C7]">
              Synthetic Softmax Score (Class 1: fake)
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#F1F5F9]">
                {record.score !== null ? record.score.toFixed(4) : 'N/A'}
              </span>
              <span className="text-xs font-mono text-[#718198]">
                range [0, 1]
              </span>
            </div>
            <div className="text-xs font-mono text-[#718198] mt-1">
              Synthetic threshold &ge; {record.threshold_synthetic.toFixed(2)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[#A3B2C7]">
              Genuine Softmax Score (Class 0: real)
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#F1F5F9]">
                {record.genuine_score !== null
                  ? record.genuine_score.toFixed(4)
                  : 'N/A'}
              </span>
              <span className="text-xs font-mono text-[#718198]">
                range [0, 1]
              </span>
            </div>
            <div className="text-xs font-mono text-[#718198] mt-1">
              Genuine upper bound &le; {record.threshold_genuine.toFixed(2)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[#A3B2C7] flex items-center gap-1.5">
              <FileAudio className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Decoded Audio Metadata</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#F1F5F9]">
                {record.audio_duration_seconds.toFixed(2)}s
              </span>
              <span className="text-xs font-mono text-[#A3B2C7]">
                · {(record.file_size_bytes / 1024).toFixed(1)} KB
              </span>
            </div>
            <div className="text-xs font-mono text-[#718198] mt-1">
              {record.sample_rate_hz} Hz · Mono PCM
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[#A3B2C7] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Measured Inference Time</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-semibold tabular-nums text-[#60A5FA]">
                {record.processing_time_ms.toFixed(1)}
              </span>
              <span className="text-xs font-mono text-[#A3B2C7]">ms</span>
            </div>
            <div
              className="text-xs font-mono text-[#718198] mt-1 truncate"
              title={`${record.model_name} (${record.model_version})`}
            >
              {record.model_name} ({record.model_version})
            </div>
          </div>
        </div>

        {/* Score Semantics Footnote */}
        <div className="pt-3 border-t border-[#1D2A3C] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#A3B2C7]">
          <div>
            <strong className="text-[#F1F5F9] font-medium">
              Score Semantics:{' '}
            </strong>
            {record.score_semantics}
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 font-mono text-xs text-[#F1F5F9]">
            {typeof record.consistency_score === 'number' && (
              <span>
                Consistency: {record.consistency_score.toFixed(4)}
              </span>
            )}
            {record.raw_logits && (
              <span>
                Logits: real={record.raw_logits.real?.toFixed(3) ?? 'N/A'}, fake=
                {record.raw_logits.fake?.toFixed(3) ?? 'N/A'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Signal & Preprocessing Warnings */}
      {record.warnings.length > 0 && (
        <div
          className="bg-[#111B2B] border border-[#FBBF24]/45 rounded-[12px] p-4"
          role="region"
          aria-label="Signal Warnings"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FBBF24] mb-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Signal &amp; Preprocessing Warnings ({record.warnings.length})
            </span>
          </div>
          <ul className="space-y-1 text-xs text-[#F1F5F9] list-disc list-inside">
            {record.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Waveform, Acoustic Descriptors & Timestamped Segment View */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
              Decoded Waveform &amp; Windowed Segment Analysis
            </h4>
            <p className="text-xs text-[#A3B2C7] mt-0.5">
              16 kHz mono amplitude envelope and timestamped 4.0-second segment
              classifications.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#A3B2C7]">
            {record.segments.length} segment(s) evaluated
          </span>
        </div>

        {record.acoustic_features && (
          <WaveformVisualizer
            peaks={record.acoustic_features.waveform_peaks}
            durationSeconds={record.audio_duration_seconds}
            segments={record.segments}
            label={`Decoded 16 kHz Mono Waveform (${record.filename})`}
          />
        )}

        {record.acoustic_features && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#1D2A3C] bg-[#0D1727] border border-[#26354A] rounded-[12px] text-xs">
            <div className="p-3.5">
              <div className="text-xs text-[#A3B2C7]">RMS Energy</div>
              <div className="font-mono tabular-nums text-[#F1F5F9] font-semibold mt-1">
                {record.acoustic_features.rms_energy.toFixed(5)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs text-[#A3B2C7]">Peak Amplitude</div>
              <div className="font-mono tabular-nums text-[#F1F5F9] font-semibold mt-1">
                {record.acoustic_features.peak_amplitude.toFixed(4)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs text-[#A3B2C7]">Spectral Centroid</div>
              <div className="font-mono tabular-nums text-[#F1F5F9] font-semibold mt-1">
                {record.acoustic_features.spectral_centroid_hz.toFixed(1)} Hz
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs text-[#A3B2C7]">Spectral Rolloff</div>
              <div className="font-mono tabular-nums text-[#F1F5F9] font-semibold mt-1">
                {record.acoustic_features.spectral_rolloff_hz.toFixed(1)} Hz
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs text-[#A3B2C7]">Zero-Crossing Rate</div>
              <div className="font-mono tabular-nums text-[#F1F5F9] font-semibold mt-1">
                {record.acoustic_features.zero_crossing_rate.toFixed(4)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs text-[#A3B2C7]">Silence Ratio</div>
              <div className="font-mono tabular-nums text-[#F1F5F9] font-semibold mt-1">
                {(record.acoustic_features.silence_ratio * 100).toFixed(1)}%
              </div>
            </div>
          </div>
        )}

        {/* Segment-Level Timestamp Table */}
        {record.segments.length > 0 && (
          <div className="overflow-x-auto border-t border-[#1D2A3C] pt-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#26354A] text-[#A3B2C7]">
                  <th className="py-2.5 pr-3 font-medium">Segment</th>
                  <th className="py-2.5 px-3 font-medium">Timestamp Window</th>
                  <th className="py-2.5 px-3 font-medium">Classification</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Synthetic Score
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    Genuine Score
                  </th>
                  <th className="py-2.5 pl-3 font-medium text-right">
                    RMS Energy
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D2A3C] font-mono tabular-nums">
                {record.segments.map((seg) => (
                  <tr
                    key={seg.segment_index}
                    className="hover:bg-[#152236]/60 transition-colors"
                  >
                    <td className="py-2.5 pr-3 text-[#F1F5F9]">
                      #{seg.segment_index + 1}
                    </td>
                    <td className="py-2.5 px-3 text-[#A3B2C7]">
                      {seg.start_seconds.toFixed(2)}s –{' '}
                      {seg.end_seconds.toFixed(2)}s
                    </td>
                    <td className="py-2.5 px-3 font-sans">
                      <ClassificationResult
                        classification={seg.classification}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#F1F5F9]">
                      {seg.score.toFixed(4)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#A3B2C7]">
                      {seg.genuine_score.toFixed(4)}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-[#A3B2C7]">
                      {seg.rms_energy.toFixed(5)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Two-Column Bottom Row: Narrative Interpretation + Limitations & Forensic Notice */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-semibold text-[#F1F5F9]">
                Report Narrative Summary
              </h4>
              <SecondaryButton
                size="sm"
                onClick={handleGenerateExplanation}
                loading={explaining}
                icon={<Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />}
              >
                {explanationText ? 'Refresh Summary' : 'Generate Summary'}
              </SecondaryButton>
            </div>
            <p className="text-xs text-[#A3B2C7] leading-relaxed">
              Generates a readable summary strictly from the structured detector
              output above without altering scores or classifications.
            </p>

            {explainError && (
              <p className="text-xs text-[#FB7185] pt-1">{explainError}</p>
            )}

            {explanationText && (
              <div className="mt-3 pt-3 border-t border-[#1D2A3C] text-xs text-[#F1F5F9] leading-relaxed whitespace-pre-line">
                {explanationText}
                {explanationSource && (
                  <div className="text-xs text-[#718198] pt-1.5 font-mono">
                    Source: {explanationSource}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#1D2A3C] text-xs text-[#A3B2C7] flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
            <span>
              Model: {record.model_name} (rev {record.model_version})
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 space-y-3">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9]">
            <Info className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <h4>Known Limitations &amp; Interpretation Notice</h4>
          </div>
          <ul className="space-y-1.5 text-xs text-[#A3B2C7] list-disc list-inside leading-relaxed">
            {MODEL_LIMITATIONS_LIST.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
            <li>
              A detection score is not automatically a calibrated probability,
              does not prove malicious intent, and does not verify speaker
              identity without a dedicated speaker-verification system.
            </li>
          </ul>
          <p className="text-xs text-[#F1F5F9] bg-[#0D1727] border border-[#26354A] rounded-[9px] p-3 leading-relaxed">
            <strong className="text-[#FBBF24]">Important Notice: </strong>
            {FORENSIC_DISCLAIMER}
          </p>
        </div>
      </div>
    </section>
  );
};
