import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  AudioWaveform,
  Sliders,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Mic,
  Square,
} from 'lucide-react';
import type { AnalysisRecord, DetectorModelStatus } from '../types/forensics';
import {
  encodeFloat32ToWavBuffer,
  resampleLinearFloat32,
} from '../lib/forensics';
import {
  validateAudio,
  submitAudio,
  retrieveDetectorStatus,
  normalizeDetectorResult,
} from '../lib/apiClient';
import { WaveformVisualizer } from '../components/WaveformVisualizer';
import { AnalysisResultView } from '../components/AnalysisResultView';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  DetectorStatusIndicator,
  FileUploadZone,
  AudioFileSummary,
  AudioPlayer,
  AnalysisStatusPanel,
  ErrorState,
  type AnalysisPipelineStage,
} from '../components/ui/DesignSystem';

interface AnalyzeAudioPageProps {
  modelStatus: DetectorModelStatus | null;
  focusedRecord: AnalysisRecord | null;
  onAnalysisCompleted: (record: AnalysisRecord) => void;
  onDeleteAnalysis: (analysisId: string) => void;
  onRecordUpdated: (updated: AnalysisRecord) => void;
  onNotify?: (msg: string) => void;
}

function synthesizeCalibrationWavFile(
  preset:
    | 'harmonic_speech_cadence'
    | 'multi_segment_modulated'
    | 'near_silent_gate'
): File {
  const sampleRate = 16000;
  const durationSeconds =
    preset === 'harmonic_speech_cadence'
      ? 3.2
      : preset === 'multi_segment_modulated'
      ? 6.0
      : 1.5;
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const pcm = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    if (preset === 'near_silent_gate') {
      pcm[i] = 0.00002 * Math.sin(2 * Math.PI * 100 * t);
    } else if (preset === 'harmonic_speech_cadence') {
      const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const aspiration = (n - Math.floor(n)) * 2 - 1;
      const syllableEnv = 0.55 + 0.35 * Math.sin(2 * Math.PI * 3.1 * t);
      const voiced = 0.08 * Math.sin(2 * Math.PI * 135 * t);
      pcm[i] = Math.max(
        -0.95,
        Math.min(0.95, syllableEnv * (0.32 * aspiration + voiced))
      );
    } else {
      const env =
        t < 3.0 ? 0.65 : 0.45 + 0.35 * Math.sin(2 * Math.PI * 4.5 * t);
      const f0 = t < 3.0 ? 150 : 210;
      const sig =
        0.4 * Math.sin(2 * Math.PI * f0 * t) +
        0.25 * Math.sin(2 * Math.PI * (f0 * 2) * t) +
        0.15 * Math.sin(2 * Math.PI * 1800 * t);
      pcm[i] = Math.max(-0.95, Math.min(0.95, env * sig));
    }
  }

  const wavBuffer = encodeFloat32ToWavBuffer(pcm, sampleRate);
  const filename =
    preset === 'harmonic_speech_cadence'
      ? 'calibration_harmonic_cadence_16khz.wav'
      : preset === 'multi_segment_modulated'
      ? 'calibration_multi_segment_6s_16khz.wav'
      : 'calibration_silent_gate_16khz.wav';

  return new File([wavBuffer], filename, { type: 'audio/wav' });
}

export const AnalyzeAudioPage: React.FC<AnalyzeAudioPageProps> = ({
  modelStatus,
  focusedRecord,
  onAnalysisCompleted,
  onDeleteAnalysis,
  onRecordUpdated,
  onNotify,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientValidationError, setClientValidationError] = useState<
    string | null
  >(null);
  const [decodedMeta, setDecodedMeta] = useState<{
    durationSeconds: number;
    sampleRate: number;
    channels: number;
    peaks: number[];
  } | null>(null);
  const [audioObjectUrl, setAudioObjectUrl] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  const [pipelineStage, setPipelineStage] =
    useState<AnalysisPipelineStage>('idle');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [resultRecord, setResultRecord] = useState<AnalysisRecord | null>(
    focusedRecord
  );
  const [showCalibration, setShowCalibration] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string>(
    modelStatus?.provider || 'self_hosted'
  );

  // Direct Microphone Clip Recorder state
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [clipSeconds, setClipSeconds] = useState(0);
  const clipStreamRef = useRef<MediaStream | null>(null);
  const clipCtxRef = useRef<AudioContext | null>(null);
  const clipProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const clipChunksRef = useRef<Float32Array[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  useEffect(() => {
    if (focusedRecord) {
      setResultRecord(focusedRecord);
      setPipelineStage(
        focusedRecord.classification === 'inconclusive'
          ? 'inconclusive'
          : 'completed'
      );
    }
  }, [focusedRecord]);

  const stopClipResources = useCallback(() => {
    if (clipProcessorRef.current) {
      clipProcessorRef.current.disconnect();
      clipProcessorRef.current.onaudioprocess = null;
      clipProcessorRef.current = null;
    }
    if (clipCtxRef.current) {
      void clipCtxRef.current.close().catch(() => {});
      clipCtxRef.current = null;
    }
    if (clipStreamRef.current) {
      clipStreamRef.current.getTracks().forEach((t) => t.stop());
      clipStreamRef.current = null;
    }
    setIsRecordingClip(false);
  }, []);

  useEffect(() => {
    return () => {
      stopClipResources();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (audioObjectUrl) {
        URL.revokeObjectURL(audioObjectUrl);
      }
    };
  }, [audioObjectUrl, stopClipResources]);

  const decodeClientPreview = async (file: File) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    try {
      const arrayBuf = await file.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrayBuf);
      const maxDur = modelStatus?.max_duration_seconds ?? 300;
      if (audioBuf.duration > maxDur) {
        setClientValidationError(
          `Audio duration (${audioBuf.duration.toFixed(
            1
          )}s) exceeds the maximum allowed limit of ${maxDur} seconds.`
        );
        setPipelineStage('failed');
        return;
      }

      const channelData = audioBuf.getChannelData(0);
      const numBins = 120;
      const binSize = Math.max(1, Math.floor(channelData.length / numBins));
      const peaks: number[] = [];
      for (let i = 0; i < numBins; i++) {
        const start = i * binSize;
        const end = Math.min(channelData.length, start + binSize);
        let maxAbs = 0;
        for (let j = start; j < end; j++) {
          const v = Math.abs(channelData[j]);
          if (v > maxAbs) maxAbs = v;
        }
        peaks.push(Number(maxAbs.toFixed(4)));
      }

      setDecodedMeta({
        durationSeconds: audioBuf.duration,
        sampleRate: audioBuf.sampleRate,
        channels: audioBuf.numberOfChannels,
        peaks,
      });
    } catch {
      setDecodedMeta(null);
    } finally {
      void ctx.close().catch(() => {});
    }
  };

  const handleSelectFile = async (file: File) => {
    requestSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsAnalyzing(false);
    setPipelineStage('validating_input');
    setClientValidationError(null);
    setServerError(null);
    setResultRecord(null);
    setDecodedMeta(null);
    setCurrentTime(0);

    if (audioObjectUrl) {
      URL.revokeObjectURL(audioObjectUrl);
      setAudioObjectUrl(null);
    }

    const validation = await validateAudio(
      file,
      modelStatus?.max_file_size_mb ?? 25
    );

    setSelectedFile(file);

    if (!validation.valid) {
      setClientValidationError(
        validation.error || 'Unsupported or invalid audio file.'
      );
      setPipelineStage('failed');
      return;
    }

    const objUrl = URL.createObjectURL(file);
    setAudioObjectUrl(objUrl);
    await decodeClientPreview(file);
    setPipelineStage('idle');
  };

  const pollProcessingRecord = useCallback(
    async (
      analysisId: string,
      currentSeq: number,
      signal: AbortSignal
    ): Promise<AnalysisRecord> => {
      try {
        sessionStorage.setItem('val_active_analysis_id', analysisId);
      } catch {
        // Ignore sessionStorage restrictions
      }
      const maxPolls = 18;
      let delayMs = 700;
      for (let attempt = 1; attempt <= maxPolls; attempt++) {
        if (signal.aborted || currentSeq !== requestSeqRef.current) {
          throw new DOMException('Polling aborted', 'AbortError');
        }
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, delayMs);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(new DOMException('Polling aborted', 'AbortError'));
            },
            { once: true }
          );
        });
        const polled = await retrieveDetectorStatus(analysisId, signal);
        if (polled.status !== 'processing') {
          try {
            sessionStorage.removeItem('val_active_analysis_id');
          } catch {
            // Ignore
          }
          return normalizeDetectorResult(polled);
        }
        setPipelineStage('analyzing');
        delayMs = Math.min(2500, Math.round(delayMs * 1.25));
      }
      throw new Error(
        `Detector job ${analysisId} is still processing. Check History or try polling again.`
      );
    },
    []
  );

  // Recover in-flight processing analysis across page refresh or route change
  useEffect(() => {
    let savedId: string | null = null;
    try {
      savedId = sessionStorage.getItem('val_active_analysis_id');
    } catch {
      savedId = null;
    }
    if (!savedId || isAnalyzing || focusedRecord) return;

    const currentSeq = ++requestSeqRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsAnalyzing(true);
    setPipelineStage('waiting_for_detector');

    void retrieveDetectorStatus(savedId, controller.signal)
      .then(async (initial) => {
        if (currentSeq !== requestSeqRef.current) return;
        const finalRec =
          initial.status === 'processing'
            ? await pollProcessingRecord(savedId!, currentSeq, controller.signal)
            : normalizeDetectorResult(initial);
        try {
          sessionStorage.removeItem('val_active_analysis_id');
        } catch {
          // Ignore
        }
        if (finalRec.status === 'failed') {
          setPipelineStage('failed');
          setServerError(finalRec.error || 'Recovered analysis job failed.');
          return;
        }
        setResultRecord(finalRec);
        setPipelineStage(
          finalRec.classification === 'inconclusive'
            ? 'inconclusive'
            : 'completed'
        );
        onAnalysisCompleted(finalRec);
      })
      .catch(() => {
        try {
          sessionStorage.removeItem('val_active_analysis_id');
        } catch {
          // Ignore
        }
        if (currentSeq === requestSeqRef.current) {
          setPipelineStage('idle');
        }
      })
      .finally(() => {
        if (currentSeq === requestSeqRef.current) {
          setIsAnalyzing(false);
        }
      });
  }, [focusedRecord, isAnalyzing, onAnalysisCompleted, pollProcessingRecord]);

  const startDirectClipRecording = async () => {
    setClientValidationError(null);
    setServerError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setClientValidationError(
        'Microphone capture is not supported in this browser environment.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, sampleRate: 16000 },
      });
      clipStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      clipCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      clipProcessorRef.current = processor;
      clipChunksRef.current = [];
      setClipSeconds(0);
      setIsRecordingClip(true);

      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        clipChunksRef.current.push(copy);
        setClipSeconds((prev) => prev + copy.length / ctx.sampleRate);
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch (err) {
      stopClipResources();
      setClientValidationError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : 'Microphone permission was denied.'
      );
    }
  };

  const finishDirectClipRecording = async () => {
    const sampleRate = clipCtxRef.current?.sampleRate || 16000;
    const chunks = clipChunksRef.current;
    stopClipResources();

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLen < sampleRate * 0.5) {
      setClientValidationError(
        'Recorded microphone clip must be at least 0.5 seconds long.'
      );
      return;
    }

    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    const merged16k = sampleRate !== 16000 ? resampleLinearFloat32(merged, sampleRate, 16000) : merged;
    const wavBuf = encodeFloat32ToWavBuffer(merged16k, 16000);
    const clipFile = new File(
      [wavBuf],
      `microphone_clip_${Date.now()}.wav`,
      { type: 'audio/wav' }
    );
    await handleSelectFile(clipFile);
    onNotify?.('Loaded recorded 16 kHz microphone clip');
  };

  const handleReset = () => {
    requestSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    try {
      sessionStorage.removeItem('val_active_analysis_id');
    } catch {
      // Ignore
    }
    stopClipResources();
    if (audioObjectUrl) {
      URL.revokeObjectURL(audioObjectUrl);
    }
    setSelectedFile(null);
    setClientValidationError(null);
    setDecodedMeta(null);
    setAudioObjectUrl(null);
    setCurrentTime(0);
    setIsAnalyzing(false);
    setPipelineStage('idle');
    setServerError(null);
    setResultRecord(null);
  };

  const handleRunAnalysis = async () => {
    if (!selectedFile || isAnalyzing || clientValidationError) return;
    const currentSeq = ++requestSeqRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAnalyzing(true);
    setServerError(null);
    setPipelineStage('uploading');

    const stageTimer1 = setTimeout(() => {
      if (currentSeq === requestSeqRef.current) {
        setPipelineStage('preprocessing');
      }
    }, 180);
    const stageTimer2 = setTimeout(() => {
      if (currentSeq === requestSeqRef.current) {
        setPipelineStage('waiting_for_detector');
      }
    }, 360);
    const stageTimer3 = setTimeout(() => {
      if (currentSeq === requestSeqRef.current) {
        setPipelineStage('analyzing');
      }
    }, 550);

    try {
      const submitted = await submitAudio(selectedFile, {
        source: 'upload',
        provider: selectedProvider,
        signal: controller.signal,
      });
      if (currentSeq !== requestSeqRef.current) return;

      const record =
        submitted.status === 'processing'
          ? await pollProcessingRecord(
              submitted.analysis_id,
              currentSeq,
              controller.signal
            )
          : normalizeDetectorResult(submitted);

      if (currentSeq !== requestSeqRef.current) return;

      if (record.status === 'failed') {
        setPipelineStage('failed');
        setServerError(record.error || 'Analysis failed during detector evaluation.');
        return;
      }

      setResultRecord(record);
      setPipelineStage(
        record.classification === 'inconclusive' ? 'inconclusive' : 'completed'
      );
      onAnalysisCompleted(record);
      onNotify?.(`Completed analysis (${record.analysis_id})`);
    } catch (err) {
      if (currentSeq !== requestSeqRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setPipelineStage('failed');
      setServerError(
        err instanceof Error ? err.message : 'Server analysis request failed.'
      );
    } finally {
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
      clearTimeout(stageTimer3);
      if (currentSeq === requestSeqRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleLoadCalibrationPreset = (
    preset:
      | 'harmonic_speech_cadence'
      | 'multi_segment_modulated'
      | 'near_silent_gate'
  ) => {
    const wavFile = synthesizeCalibrationWavFile(preset);
    void handleSelectFile(wavFile);
  };

  return (
    <div className="space-y-6" data-testid="analyze-audio-page">
      <PageHeader
        category="Primary Verification Workspace"
        title="Analyze Audio"
        description="Upload an audio recording or capture a microphone clip to inspect its decoded 16 kHz waveform and evaluate synthetic voice-cloning evidence."
        actions={
          (selectedFile || resultRecord) && (
            <SecondaryButton
              size="sm"
              onClick={handleReset}
              disabled={isAnalyzing}
              icon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Reset Workspace
            </SecondaryButton>
          )
        }
      />

      {/* Active Provider & Model Readiness Bar */}
      <DetectorStatusIndicator modelStatus={modelStatus} />

      {/* Audio Input & Pre-Submission Inspection Panel (#111B2B, 16px radius) */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-5">
        {!selectedFile ? (
          <div className="space-y-4">
            <FileUploadZone
              onSelectFile={(f) => void handleSelectFile(f)}
              disabled={isAnalyzing || isRecordingClip}
              maxFileSizeMb={modelStatus?.max_file_size_mb ?? 25}
              maxDurationSeconds={modelStatus?.max_duration_seconds ?? 300}
              supportedFormats={modelStatus?.supported_formats}
            />

            {/* Direct Microphone Clip Recording Bar */}
            <div className="bg-[#0D1727] border border-[#26354A] rounded-[12px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#F1F5F9]">
                  Direct Microphone Clip Capture (16,000 Hz Mono WAV)
                </div>
                <p className="text-xs text-[#A3B2C7]">
                  {isRecordingClip
                    ? `Recording clip (${clipSeconds.toFixed(
                        1
                      )}s elapsed)... Click Stop when ready to inspect.`
                    : 'Alternatively, record a short speech sample directly from your microphone for immediate analysis.'}
                </p>
              </div>
              <div className="shrink-0">
                {!isRecordingClip ? (
                  <SecondaryButton
                    size="sm"
                    disabled={isAnalyzing}
                    onClick={() => void startDirectClipRecording()}
                    data-testid="record-mic-clip-btn"
                    icon={<Mic className="w-3.5 h-3.5 text-[#60A5FA]" />}
                  >
                    Record Microphone Clip
                  </SecondaryButton>
                ) : (
                  <SecondaryButton
                    size="sm"
                    tone="danger"
                    onClick={() => void finishDirectClipRecording()}
                    data-testid="stop-mic-clip-btn"
                    icon={<Square className="w-3.5 h-3.5" />}
                  >
                    Stop &amp; Load Clip ({clipSeconds.toFixed(1)}s)
                  </SecondaryButton>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <AudioFileSummary
              file={selectedFile}
              durationSeconds={decodedMeta?.durationSeconds}
              sampleRate={decodedMeta?.sampleRate}
              channels={decodedMeta?.channels}
              onRemove={handleReset}
              disabled={isAnalyzing}
            />

            {audioObjectUrl && !clientValidationError && (
              <AudioPlayer
                audioUrl={audioObjectUrl}
                onTimeUpdate={(t) => setCurrentTime(t)}
              />
            )}

            {decodedMeta && !clientValidationError && (
              <WaveformVisualizer
                peaks={decodedMeta.peaks}
                durationSeconds={decodedMeta.durationSeconds}
                currentTimeSeconds={currentTime}
                label="Client Pre-Submission Waveform Preview"
              />
            )}

            {/* Primary Analyze Action Bar */}
            {!clientValidationError && (
              <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#1D2A3C]">
                <div className="text-xs text-[#A3B2C7] flex flex-wrap items-center gap-2">
                  <span className="text-[#F1F5F9] font-medium">Provider:</span>
                  <select
                    value={selectedProvider}
                    onChange={(e) => setSelectedProvider(e.target.value)}
                    data-testid="select-detector-provider"
                    className="px-2.5 py-1 rounded-[7px] bg-[#0D1727] border border-[#26354A] font-mono text-[#60A5FA] text-xs focus:outline-none focus:border-[#60A5FA] cursor-pointer"
                  >
                    <option value="self_hosted">Self-Hosted Local Model (Wav2Vec2)</option>
                    <option value="resemble">Resemble AI Detect V2 (Cloud API)</option>
                  </select>
                  <span className="hidden sm:inline text-[#3F4F66]">·</span>
                  <span>Pipeline State:</span>
                  <span className="font-mono text-[#60A5FA]">
                    {pipelineStage.replace(/_/g, ' ')}
                  </span>
                </div>
                <PrimaryButton
                  size="lg"
                  onClick={handleRunAnalysis}
                  disabled={isAnalyzing || Boolean(clientValidationError)}
                  loading={isAnalyzing}
                  icon={<AudioWaveform className="w-4 h-4" />}
                  data-testid="run-analysis-button"
                >
                  {isAnalyzing
                    ? 'Running Authenticity Analysis...'
                    : 'Run Authenticity Analysis'}
                </PrimaryButton>
              </div>
            )}
          </div>
        )}

        {/* Validation Error Beside Relevant Input */}
        {clientValidationError && (
          <ErrorState
            title="Validation Error"
            message={clientValidationError}
            testId="client-validation-error"
          />
        )}

        {/* Progressive Disclosure: Acoustic Calibration Signals */}
        <div className="pt-3 border-t border-[#1D2A3C]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowCalibration((prev) => !prev)}
              data-testid="toggle-calibration-options"
              className="inline-flex items-center gap-2 text-xs font-medium text-[#A3B2C7] hover:text-[#F1F5F9] cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Acoustic Calibration &amp; Test Signals</span>
              {showCalibration ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {!selectedFile && !showCalibration && (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() =>
                  handleLoadCalibrationPreset('harmonic_speech_cadence')
                }
                data-testid="quick-calibration-btn"
                className="text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer text-left sm:text-right"
              >
                Load 3.2s Speech-Cadence WAV Sample &rarr;
              </button>
            )}
          </div>

          {showCalibration && (
            <div className="mt-3 p-4 rounded-[12px] bg-[#0D1727] border border-[#26354A] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <p className="text-xs text-[#A3B2C7]">
                Synthesize a real 16 kHz PCM WAV signal in browser memory to
                test the backend decoding and Wav2Vec2 inference pipeline:
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <SecondaryButton
                  size="sm"
                  disabled={isAnalyzing}
                  onClick={() =>
                    handleLoadCalibrationPreset('harmonic_speech_cadence')
                  }
                >
                  Load 3.2s Speech-Cadence WAV
                </SecondaryButton>
                <SecondaryButton
                  size="sm"
                  disabled={isAnalyzing}
                  onClick={() =>
                    handleLoadCalibrationPreset('multi_segment_modulated')
                  }
                >
                  Load 6.0s Multi-Segment WAV
                </SecondaryButton>
                <SecondaryButton
                  size="sm"
                  disabled={isAnalyzing}
                  onClick={() =>
                    handleLoadCalibrationPreset('near_silent_gate')
                  }
                >
                  Load 1.5s Silent Gate WAV
                </SecondaryButton>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Analysis Status Panel */}
      {isAnalyzing && selectedFile && (
        <AnalysisStatusPanel
          filename={selectedFile.name}
          modelName={modelStatus?.model_name}
          stage={pipelineStage}
        />
      )}

      {/* Server Error State with Retry Action */}
      {serverError && (
        <ErrorState
          title="Analysis Request Failed"
          message={serverError}
          onRetry={handleRunAnalysis}
          testId="server-analysis-error"
        />
      )}

      {/* Completed Forensic Analysis Results */}
      {resultRecord && (
        <AnalysisResultView
          record={resultRecord}
          onDelete={(id) => {
            onDeleteAnalysis(id);
            setResultRecord(null);
          }}
          onRecordUpdated={(updated) => {
            setResultRecord(updated);
            onRecordUpdated(updated);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
