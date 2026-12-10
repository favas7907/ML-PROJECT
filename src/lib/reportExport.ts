import { jsPDF } from 'jspdf';
import type { AnalysisRecord, EvaluationSummaryReport } from '../types/forensics';
import {
  buildForensicReportJson,
  buildForensicReportCsv,
  buildHistoryCsv,
  encodeFloat32ToWavBuffer,
  formatClassificationDisplay,
  FORENSIC_DISCLAIMER,
  MODEL_LIMITATIONS_LIST,
} from './forensics';

export function downloadForensicJson(record: AnalysisRecord): void {
  const data = buildForensicReportJson(record);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `forensic-report-${record.analysis_id}.json`);
}

export function downloadForensicCsv(record: AnalysisRecord): void {
  const csv = buildForensicReportCsv(record);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `forensic-report-${record.analysis_id}.csv`);
}

export function downloadAllHistoryCsv(records: AnalysisRecord[]): void {
  const csv = buildHistoryCsv(records);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `voice-authenticity-history-${new Date().toISOString().slice(0, 10)}.csv`);
}

export function downloadEvaluationReportJson(report: EvaluationSummaryReport): void {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `evaluation-report-${report.evaluation_id}.json`);
}

export function downloadEvaluationReportCsv(report: EvaluationSummaryReport): void {
  const headers = [
    'sample_id',
    'filename',
    'ground_truth',
    'predicted_classification',
    'synthetic_score',
    'genuine_score',
    'correct',
    'audio_duration_seconds',
    'processing_time_ms',
  ];
  const rows = report.samples.map((s) =>
    [
      s.sample_id,
      `"${s.filename.replace(/"/g, '""')}"`,
      s.ground_truth,
      s.predicted_classification,
      s.synthetic_score ?? '',
      s.genuine_score ?? '',
      s.correct,
      s.audio_duration_seconds,
      s.processing_time_ms,
    ].join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `evaluation-samples-${report.evaluation_id}.csv`);
}

export function downloadForensicPdf(record: AnalysisRecord): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 42;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  let y = 48;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Voice Authenticity Lab — Forensic Analysis Report', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 100, 120);
  doc.text(
    'AI-Powered Voice Cloning Detection System: Deepfake Prevention & Audio Authenticity Verification',
    margin,
    y
  );
  y += 22;

  doc.setDrawColor(180, 190, 205);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  doc.setTextColor(20, 25, 35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Identification & Classification Summary', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const metaLines = [
    `Analysis Identifier: ${record.analysis_id}`,
    `Request Identifier: ${record.request_id}`,
    `Timestamp (UTC): ${record.created_at}`,
    `Source File: ${record.filename} (${(record.file_size_bytes / 1024).toFixed(1)} KB, ${record.mime_type})`,
    `Audio Duration: ${record.audio_duration_seconds.toFixed(2)} seconds @ ${record.sample_rate_hz} Hz (Mono)`,
    `Processing Latency: ${record.processing_time_ms.toFixed(1)} ms`,
    `Active Detector Model: ${record.model_name} (Revision: ${record.model_version})`,
    `Official Classification: ${formatClassificationDisplay(record.classification)}`,
    `Uncalibrated Synthetic Score (Class 1 = fake): ${record.score !== null ? record.score.toFixed(4) : 'N/A'}`,
    `Uncalibrated Genuine Score (Class 0 = real): ${record.genuine_score !== null ? record.genuine_score.toFixed(4) : 'N/A'}`,
    `Decision Thresholds: Likely Genuine <= ${record.threshold_genuine.toFixed(2)} | Likely Synthetic >= ${record.threshold_synthetic.toFixed(2)}`,
  ];

  for (const line of metaLines) {
    doc.text(line, margin, y);
    y += 14;
  }

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Score Semantics:', margin, y);
  y += 13;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const semWrapped = doc.splitTextToSize(record.score_semantics, contentWidth);
  doc.text(semWrapped, margin, y);
  y += semWrapped.length * 12 + 10;

  if (record.acoustic_features) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('2. Measured Acoustic Signal Descriptors', margin, y);
    y += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const af = record.acoustic_features;
    const afLines = [
      `RMS Energy: ${af.rms_energy.toFixed(5)} | Peak Amplitude: ${af.peak_amplitude.toFixed(4)} | Silence Ratio: ${(af.silence_ratio * 100).toFixed(1)}%`,
      `Spectral Centroid: ${af.spectral_centroid_hz.toFixed(1)} Hz | 85% Spectral Rolloff: ${af.spectral_rolloff_hz.toFixed(1)} Hz | Zero-Crossing Rate: ${af.zero_crossing_rate.toFixed(4)}`,
      `Original Input Format: ${af.original_sample_rate_hz} Hz, ${af.original_channels} channel(s) -> Resampled to ${af.resampled_rate_hz} Hz mono`,
    ];
    for (const l of afLines) {
      doc.text(l, margin, y);
      y += 13;
    }
    y += 8;
  }

  if (record.segments.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`3. Windowed Segment Findings (${record.segments.length} segment(s))`, margin, y);
    y += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (const seg of record.segments.slice(0, 12)) {
      doc.text(
        `Segment #${seg.segment_index + 1} [${seg.start_seconds.toFixed(2)}s - ${seg.end_seconds.toFixed(2)}s]: ${formatClassificationDisplay(seg.classification)} | Synthetic Score: ${seg.score.toFixed(4)} | RMS: ${seg.rms_energy.toFixed(4)}`,
        margin,
        y
      );
      y += 12;
    }
    y += 8;
  }

  if (record.warnings.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('4. Processing Warnings', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (const w of record.warnings) {
      const wrapped = doc.splitTextToSize(`• ${w}`, contentWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 11 + 3;
    }
    y += 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('5. Model Limitations & Scientific Disclaimer', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (const lim of MODEL_LIMITATIONS_LIST) {
    const wrapped = doc.splitTextToSize(`• ${lim}`, contentWidth);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 10 + 3;
  }

  y += 6;
  doc.setTextColor(120, 40, 40);
  const discWrapped = doc.splitTextToSize(FORENSIC_DISCLAIMER, contentWidth);
  doc.text(discWrapped, margin, y);

  doc.save(`forensic-report-${record.analysis_id}.pdf`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Generates a real 16 kHz mono PCM WAV File object in browser memory for testing
 * the full upload -> backend validation -> Wav2Vec2 inference pipeline when a user
 * does not have a local audio file ready.
 */
export function createCalibrationWavFile(
  preset: 'harmonic_speech_cadence' | 'multi_segment_modulated' | 'near_silent_gate'
): File {
  const sr = 16000;
  let duration = 3.2;
  if (preset === 'multi_segment_modulated') duration = 6.0;
  if (preset === 'near_silent_gate') duration = 1.5;

  const totalSamples = Math.floor(sr * duration);
  const samples = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sr;
    if (preset === 'near_silent_gate') {
      samples[i] = 0.00002 * Math.sin(2 * Math.PI * 200 * t);
    } else if (preset === 'harmonic_speech_cadence') {
      // Syllabic amplitude envelope (~3.5 Hz cadence) with formant-like harmonic stack
      const syllableEnv = Math.max(0.08, Math.sin(2 * Math.PI * 3.4 * t) * 0.5 + 0.5);
      const f0 = 135 + 18 * Math.sin(2 * Math.PI * 1.1 * t);
      const signal =
        0.45 * Math.sin(2 * Math.PI * f0 * t) +
        0.25 * Math.sin(2 * Math.PI * (f0 * 2.0) * t + 0.3) +
        0.15 * Math.sin(2 * Math.PI * (f0 * 3.0) * t + 0.7) +
        0.08 * Math.sin(2 * Math.PI * 1150 * t) +
        0.04 * Math.sin(2 * Math.PI * 2450 * t);
      samples[i] = Math.max(-0.95, Math.min(0.95, syllableEnv * signal * 0.55));
    } else {
      // Multi-segment pitch-stepped waveform across 6.0 seconds
      const seg = t < 3.0 ? 1 : 2;
      const f0 = seg === 1 ? 180 : 290;
      const env = 0.4 + 0.3 * Math.cos(2 * Math.PI * 4.5 * t);
      const sig =
        0.5 * Math.sin(2 * Math.PI * f0 * t) +
        0.3 * Math.sin(2 * Math.PI * f0 * 2 * t) +
        0.15 * Math.sin(2 * Math.PI * f0 * 4 * t);
      samples[i] = Math.max(-0.95, Math.min(0.95, env * sig * 0.6));
    }
  }

  const wavBuffer = encodeFloat32ToWavBuffer(samples, sr);
  const filenameMap = {
    harmonic_speech_cadence: 'calibration_harmonic_cadence_16khz.wav',
    multi_segment_modulated: 'calibration_multisegment_6s_16khz.wav',
    near_silent_gate: 'calibration_silent_gate_test.wav',
  };

  return new File([wavBuffer], filenameMap[preset], { type: 'audio/wav' });
}
