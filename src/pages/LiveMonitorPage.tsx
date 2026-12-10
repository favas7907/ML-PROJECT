import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  Radio,
  ShieldCheck,
  Info,
  Activity,
} from 'lucide-react';
import type {
  AnalysisRecord,
  ClassificationLabel,
  DetectorModelStatus,
  LiveChunkAnalysisUpdate,
  LiveSessionSummary,
} from '../types/forensics';
import { encodeFloat32ToWavBuffer, resampleLinearFloat32 } from '../lib/forensics';
import { authenticatedFetch } from '../lib/apiClient';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  DetectorStatusIndicator,
  ClassificationResult,
  AnalysisTable,
  EmptyState,
  ErrorState,
} from '../components/ui/DesignSystem';

interface LiveMonitorPageProps {
  modelStatus: DetectorModelStatus | null;
  onAnalysisCompleted: (record: AnalysisRecord) => void;
  onSelectAnalysis: (record: AnalysisRecord) => void;
  onNotify?: (msg: string) => void;
}

interface ActiveSessionTelemetry {
  session_id: string;
  status: 'active' | 'stopped' | 'error';
  last_sequence_number: number;
  windows_analyzed: number;
  rejected_or_dropped_chunks: number;
  rolling_synthetic_score: number | null;
  rolling_genuine_score: number | null;
  rolling_classification: ClassificationLabel;
  mean_inference_ms: number | null;
  mean_turnaround_ms: number | null;
}

export const LiveMonitorPage: React.FC<LiveMonitorPageProps> = ({
  modelStatus,
  onAnalysisCompleted,
  onSelectAnalysis,
  onNotify,
}) => {
  const [permissionState, setPermissionState] = useState<
    'prompt' | 'granted' | 'denied' | 'error'
  >('prompt');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const [recordingState, setRecordingState] = useState<
    'idle' | 'recording' | 'paused'
  >('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [windowBufferedSeconds, setWindowBufferedSeconds] = useState<number>(0);
  const [currentRms, setCurrentRms] = useState<number>(0);
  const [isSubmittingChunk, setIsSubmittingChunk] = useState<boolean>(false);
  const [isRunningCalibrationStream, setIsRunningCalibrationStream] =
    useState<boolean>(false);

  const [sessionTelemetry, setSessionTelemetry] =
    useState<ActiveSessionTelemetry | null>(null);
  const [lastSessionSummary, setLastSessionSummary] =
    useState<LiveSessionSummary | null>(null);
  const [chunkResults, setChunkResults] = useState<AnalysisRecord[]>([]);
  const [lastChunkMetrics, setLastChunkMetrics] = useState<{
    sequence_number: number;
    queue_wait_ms: number;
    inference_processing_ms: number;
    total_turnaround_ms: number;
  } | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const sampleCountRef = useRef<number>(0);
  const recordingStateRef = useRef<'idle' | 'recording' | 'paused'>('idle');
  const activeSessionIdRef = useRef<string | null>(null);
  const sequenceCounterRef = useRef<number>(0);

  const windowSeconds = modelStatus?.window_seconds ?? 4.0;
  const targetSampleRate = 16000;

  const cleanupAudioResources = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recordingStateRef.current = 'idle';
    setRecordingState('idle');
    setCurrentRms(0);
    setWindowBufferedSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudioResources();
      if (activeSessionIdRef.current) {
        const sid = activeSessionIdRef.current;
        activeSessionIdRef.current = null;
        void authenticatedFetch(
          `/api/live/sessions/${encodeURIComponent(sid)}`,
          {
            method: 'DELETE',
          }
        ).catch(() => {});
      }
    };
  }, [cleanupAudioResources]);

  const drawIdleCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    const height = 148;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0D1727';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#1D2A3C';
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.fillStyle = '#718198';
    ctx.font = '12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Microphone stream inactive — Start capture or run calibration stream to evaluate 16 kHz windows',
      width / 2,
      height / 2 + 4
    );
  }, []);

  useEffect(() => {
    if (recordingState === 'idle') {
      drawIdleCanvas();
    }
  }, [recordingState, drawIdleCanvas]);

  const createBackendLiveSession = useCallback(async (): Promise<string> => {
    const res = await authenticatedFetch('/api/live/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sample_rate_hz: targetSampleRate,
        channels: 1,
        window_seconds: windowSeconds,
        max_in_flight_chunks: 2,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.session_id) {
      throw new Error(
        data.error || `Failed to initialize live session (HTTP ${res.status})`
      );
    }
    const sid = String(data.session_id);
    activeSessionIdRef.current = sid;
    sequenceCounterRef.current = 0;
    setLastSessionSummary(null);
    setSessionTelemetry({
      session_id: sid,
      status: 'active',
      last_sequence_number: 0,
      windows_analyzed: 0,
      rejected_or_dropped_chunks: 0,
      rolling_synthetic_score: null,
      rolling_genuine_score: null,
      rolling_classification: 'inconclusive',
      mean_inference_ms: null,
      mean_turnaround_ms: null,
    });
    return sid;
  }, [windowSeconds]);

  const stopBackendLiveSession = useCallback(async (sid: string | null) => {
    if (!sid) return;
    try {
      const res = await authenticatedFetch(
        `/api/live/sessions/${encodeURIComponent(sid)}`,
        {
          method: 'DELETE',
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.session_id) {
        setLastSessionSummary(data as LiveSessionSummary);
        setSessionTelemetry((prev) =>
          prev ? { ...prev, status: 'stopped' } : null
        );
      }
    } catch {
      // Ignore cleanup network errors
    } finally {
      if (activeSessionIdRef.current === sid) {
        activeSessionIdRef.current = null;
      }
    }
  }, []);

  const requestMicrophonePermission = async () => {
    setErrorMessage(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPermissionState('error');
      setErrorMessage(
        'Browser MediaDevices API is not available in this environment.'
      );
      return;
    }

    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      tempStream.getTracks().forEach((t) => t.stop());
      setPermissionState('granted');

      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = allDevices.filter((d) => d.kind === 'audioinput');
      setDevices(audioInputs);
      if (audioInputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(audioInputs[0].deviceId);
      }
      onNotify?.('Microphone permission granted');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Microphone access was denied.';
      if (
        msg.toLowerCase().includes('permission') ||
        msg.toLowerCase().includes('denied') ||
        msg.toLowerCase().includes('notallowed')
      ) {
        setPermissionState('denied');
        setErrorMessage(
          'Microphone permission was denied by the user or browser policy.'
        );
      } else {
        setPermissionState('error');
        setErrorMessage(`Could not initialize microphone input: ${msg}`);
      }
    }
  };

  const submitCapturedWindow = useCallback(
    async (
      samples: Float32Array,
      sessionId: string,
      sequenceNumber: number,
      windowStartMs: number,
      windowEndMs: number
    ) => {
      const actualSampleRate = audioCtxRef.current?.sampleRate || targetSampleRate;
      if (samples.length < actualSampleRate * 0.6) return;
      setIsSubmittingChunk(true);
      try {
        const samples16k = resampleLinearFloat32(samples, actualSampleRate, targetSampleRate);
        const wavBuffer = encodeFloat32ToWavBuffer(samples16k, targetSampleRate);
        const filename = `live_window_seq${sequenceNumber}_${Date.now()}.wav`;
        const file = new File([wavBuffer], filename, { type: 'audio/wav' });

        const form = new FormData();
        form.append('audio', file, filename);
        form.append('sequence_number', String(sequenceNumber));
        form.append('window_start_ms', String(Math.round(windowStartMs)));
        form.append('window_end_ms', String(Math.round(windowEndMs)));

        const response = await authenticatedFetch(
          `/api/live/sessions/${encodeURIComponent(sessionId)}/chunks`,
          {
            method: 'POST',
            body: form,
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 429 || response.status === 409) {
            setSessionTelemetry((prev) =>
              prev
                ? {
                    ...prev,
                    rejected_or_dropped_chunks:
                      prev.rejected_or_dropped_chunks + 1,
                  }
                : null
            );
          }
          throw new Error(
            data.error || `Window inference failed (HTTP ${response.status})`
          );
        }

        const chunkUpdate = data.chunk_update as LiveChunkAnalysisUpdate;
        if (chunkUpdate?.analysis_record) {
          setChunkResults((prev) => [chunkUpdate.analysis_record, ...prev]);
          onAnalysisCompleted(chunkUpdate.analysis_record);
          setLastChunkMetrics({
            sequence_number: chunkUpdate.sequence_number,
            queue_wait_ms: chunkUpdate.queue_wait_ms,
            inference_processing_ms: chunkUpdate.inference_processing_ms,
            total_turnaround_ms: chunkUpdate.total_turnaround_ms,
          });
        }
        if (data.session) {
          setSessionTelemetry(data.session as ActiveSessionTelemetry);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Window inference request failed.'
        );
      } finally {
        setIsSubmittingChunk(false);
      }
    },
    [onAnalysisCompleted]
  );

  const startRecording = async () => {
    setErrorMessage(null);
    try {
      const sessionId = await createBackendLiveSession();

      const constraints: MediaStreamConstraints = {
        audio: selectedDeviceId
          ? {
              deviceId: { exact: selectedDeviceId },
              channelCount: 1,
              sampleRate: targetSampleRate,
            }
          : { channelCount: 1, sampleRate: targetSampleRate },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: targetSampleRate });
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyserRef.current = analyser;

      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      pcmChunksRef.current = [];
      sampleCountRef.current = 0;
      setElapsedSeconds(0);
      setWindowBufferedSeconds(0);
      recordingStateRef.current = 'recording';
      setRecordingState('recording');

      const windowTargetSamples = Math.floor(windowSeconds * ctx.sampleRate);

      processor.onaudioprocess = (event) => {
        if (recordingStateRef.current !== 'recording') return;
        const input = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        pcmChunksRef.current.push(copy);
        sampleCountRef.current += copy.length;

        let sumSq = 0;
        for (let i = 0; i < copy.length; i++) {
          sumSq += copy[i] * copy[i];
        }
        const rms = Math.sqrt(sumSq / copy.length);
        setCurrentRms(rms);
        setElapsedSeconds((prev) => prev + copy.length / ctx.sampleRate);
        setWindowBufferedSeconds(sampleCountRef.current / ctx.sampleRate);

        if (sampleCountRef.current >= windowTargetSamples) {
          const merged = new Float32Array(sampleCountRef.current);
          let offset = 0;
          for (const c of pcmChunksRef.current) {
            merged.set(c, offset);
            offset += c.length;
          }
          const durationMs = (merged.length / ctx.sampleRate) * 1000;
          pcmChunksRef.current = [];
          sampleCountRef.current = 0;
          setWindowBufferedSeconds(0);

          const seq = ++sequenceCounterRef.current;
          const winStartMs = (seq - 1) * durationMs;
          const winEndMs = seq * durationMs;
          void submitCapturedWindow(
            merged,
            sessionId,
            seq,
            winStartMs,
            winEndMs
          );
        }
      };

      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(ctx.destination);

      const timeData = new Float32Array(analyser.fftSize);
      const renderWave = () => {
        const canvas = canvasRef.current;
        if (
          canvas &&
          analyserRef.current &&
          recordingStateRef.current !== 'idle'
        ) {
          const c = canvas.getContext('2d');
          if (c) {
            analyserRef.current.getFloatTimeDomainData(timeData);
            const dpr = window.devicePixelRatio || 1;
            const width = canvas.clientWidth || 640;
            const height = 148;
            if (canvas.width !== width * dpr) {
              canvas.width = width * dpr;
              canvas.height = height * dpr;
            }
            c.save();
            c.scale(dpr, dpr);
            c.fillStyle = '#0D1727';
            c.fillRect(0, 0, width, height);

            c.strokeStyle = '#60A5FA';
            c.lineWidth = 1.75;
            c.beginPath();
            const sliceWidth = width / timeData.length;
            let x = 0;
            for (let i = 0; i < timeData.length; i++) {
              const y = (0.5 - timeData[i] * 0.45) * height;
              if (i === 0) c.moveTo(x, y);
              else c.lineTo(x, y);
              x += sliceWidth;
            }
            c.stroke();
            c.restore();
          }
        }
        rafRef.current = requestAnimationFrame(renderWave);
      };
      rafRef.current = requestAnimationFrame(renderWave);
    } catch (err) {
      cleanupAudioResources();
      if (activeSessionIdRef.current) {
        await stopBackendLiveSession(activeSessionIdRef.current);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to start microphone capture.'
      );
    }
  };

  const pauseOrResumeRecording = () => {
    if (recordingState === 'recording') {
      recordingStateRef.current = 'paused';
      setRecordingState('paused');
    } else if (recordingState === 'paused') {
      recordingStateRef.current = 'recording';
      setRecordingState('recording');
    }
  };

  const stopRecording = async () => {
    const sid = activeSessionIdRef.current;
    if (sampleCountRef.current >= targetSampleRate * 0.8 && sid) {
      const merged = new Float32Array(sampleCountRef.current);
      let offset = 0;
      for (const c of pcmChunksRef.current) {
        merged.set(c, offset);
        offset += c.length;
      }
      const durationMs = (merged.length / targetSampleRate) * 1000;
      pcmChunksRef.current = [];
      sampleCountRef.current = 0;
      cleanupAudioResources();

      const seq = ++sequenceCounterRef.current;
      await submitCapturedWindow(
        merged,
        sid,
        seq,
        (seq - 1) * durationMs,
        seq * durationMs
      );
      await stopBackendLiveSession(sid);
    } else {
      pcmChunksRef.current = [];
      sampleCountRef.current = 0;
      cleanupAudioResources();
      await stopBackendLiveSession(sid);
    }
    onNotify?.('Live session finalized and microphone released');
  };

  const runLiveCalibrationStream = async () => {
    if (recordingState !== 'idle' || isRunningCalibrationStream) return;
    setErrorMessage(null);
    setIsRunningCalibrationStream(true);
    try {
      const sid = await createBackendLiveSession();
      const durationSec = 2.0;
      const totalSamples = Math.floor(targetSampleRate * durationSec);

      for (let seq = 1; seq <= 2; seq++) {
        const samples = new Float32Array(totalSamples);
        const f0 = seq === 1 ? 145 : 190;
        for (let i = 0; i < totalSamples; i++) {
          const t = i / targetSampleRate;
          const env =
            0.35 + 0.25 * Math.sin(2 * Math.PI * 3.2 * t + seq * 0.5);
          samples[i] =
            env *
            (0.45 * Math.sin(2 * Math.PI * f0 * t) +
              0.25 * Math.sin(2 * Math.PI * f0 * 2 * t) +
              0.15 * Math.sin(2 * Math.PI * 720 * t));
        }
        setWindowBufferedSeconds(durationSec);
        setElapsedSeconds(seq * durationSec);
        await submitCapturedWindow(
          samples,
          sid,
          seq,
          (seq - 1) * durationSec * 1000,
          seq * durationSec * 1000
        );
      }

      await stopBackendLiveSession(sid);
      setWindowBufferedSeconds(0);
      onNotify?.('Completed 2-window live session calibration stream');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Calibration stream execution failed.'
      );
    } finally {
      setIsRunningCalibrationStream(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="live-monitor-page">
      <PageHeader
        category="Mode 2 — Near-Real-Time Windowed Analysis"
        title="Live Monitor"
        description={`Capture live microphone audio in ${windowSeconds.toFixed(
          1
        )}-second 16 kHz mono windows and evaluate each completed window through the sequenced /api/live/sessions pipeline.`}
        actions={
          <SecondaryButton
            size="md"
            onClick={runLiveCalibrationStream}
            disabled={recordingState !== 'idle' || isRunningCalibrationStream}
            loading={isRunningCalibrationStream}
            data-testid="run-live-calibration-stream-btn"
            icon={<Activity className="w-4 h-4 text-[#38BDF8]" />}
          >
            {isRunningCalibrationStream
              ? 'Streaming Windows...'
              : 'Run 2-Window Calibration Stream'}
          </SecondaryButton>
        }
      />

      {/* Detector Readiness Bar */}
      <DetectorStatusIndicator modelStatus={modelStatus} />

      {/* Studio Transport & Signal Monitor Panel (#111B2B, 16px radius) */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[16px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#1D2A3C] pb-4">
          <div className="flex items-start sm:items-center gap-3">
            <div
              className={`p-2.5 rounded-[9px] border shrink-0 ${
                recordingState === 'recording'
                  ? 'bg-[#34D399]/10 border-[#34D399]/40 text-[#34D399]'
                  : 'bg-[#152236] border-[#26354A] text-[#60A5FA]'
              }`}
            >
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
                  Microphone Capture &amp; Window Transport
                </h2>
                <span className="text-xs font-mono px-2.5 py-0.5 rounded-[9px] bg-[#0D1727] border border-[#26354A] text-[#A3B2C7]">
                  State: {recordingState}
                </span>
                {sessionTelemetry && (
                  <span
                    className="text-xs font-mono px-2.5 py-0.5 rounded-[9px] bg-[#0D1727] border border-[#26354A] text-[#60A5FA]"
                    data-testid="live-session-badge"
                  >
                    Session: {sessionTelemetry.session_id} (
                    {sessionTelemetry.status})
                  </span>
                )}
              </div>
              <p className="text-xs text-[#A3B2C7] mt-0.5">
                {permissionState === 'granted'
                  ? 'Select an audio input device and start capture. Audio tracks and session resources are released immediately when stopped.'
                  : 'Grant microphone permission to initialize 16 kHz mono windowed capture, or run the 2-window calibration stream.'}
              </p>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {permissionState !== 'granted' ? (
              <PrimaryButton
                size="lg"
                onClick={requestMicrophonePermission}
                data-testid="grant-mic-permission-btn"
                icon={<Mic className="w-4 h-4" />}
              >
                Grant Microphone Permission
              </PrimaryButton>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="mic-device-select"
                    className="text-xs text-[#A3B2C7] whitespace-nowrap"
                  >
                    Device:
                  </label>
                  <select
                    id="mic-device-select"
                    value={selectedDeviceId}
                    disabled={recordingState !== 'idle'}
                    onChange={(e) => setSelectedDeviceId(e.target.value)}
                    className="bg-[#0D1727] border border-[#26354A] rounded-[9px] px-3 py-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#60A5FA]"
                  >
                    {devices.length === 0 ? (
                      <option value="">Default Audio Input</option>
                    ) : (
                      devices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Microphone ${i + 1}`}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {recordingState === 'idle' ? (
                  <PrimaryButton
                    size="lg"
                    onClick={startRecording}
                    data-testid="start-recording-btn"
                    icon={<Mic className="w-4 h-4" />}
                  >
                    Start Windowed Capture
                  </PrimaryButton>
                ) : (
                  <>
                    <SecondaryButton
                      size="lg"
                      onClick={pauseOrResumeRecording}
                      icon={
                        recordingState === 'recording' ? (
                          <Pause className="w-4 h-4 text-[#FBBF24]" />
                        ) : (
                          <Play className="w-4 h-4 text-[#34D399]" />
                        )
                      }
                    >
                      {recordingState === 'recording' ? 'Pause' : 'Resume'}
                    </SecondaryButton>
                    <SecondaryButton
                      size="lg"
                      tone="danger"
                      onClick={stopRecording}
                      data-testid="stop-recording-btn"
                      icon={<Square className="w-4 h-4" />}
                    >
                      Stop &amp; Release Mic
                    </SecondaryButton>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Error or Permission Denial Banner */}
        {errorMessage && (
          <ErrorState
            title="Microphone & Session Status"
            message={errorMessage}
            testId="live-monitor-error"
          />
        )}

        {/* Live Session Rolling Aggregate & Backpressure Telemetry Strip */}
        {sessionTelemetry && (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1D2A3C] bg-[#0D1727] border border-[#26354A] rounded-[12px]"
            data-testid="live-session-telemetry"
          >
            <div className="p-3.5">
              <div className="text-xs font-medium text-[#A3B2C7]">
                Rolling Session Classification
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <ClassificationResult
                  classification={sessionTelemetry.rolling_classification}
                  size="sm"
                />
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs font-medium text-[#A3B2C7]">
                Rolling Mean Synthetic Score
              </div>
              <div className="mt-1.5 text-base font-mono font-semibold text-[#F1F5F9] tabular-nums">
                {sessionTelemetry.rolling_synthetic_score !== null
                  ? sessionTelemetry.rolling_synthetic_score.toFixed(4)
                  : 'N/A'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs font-medium text-[#A3B2C7]">
                Window Sequence &amp; Queue
              </div>
              <div className="mt-1.5 text-xs font-mono text-[#F1F5F9] tabular-nums">
                Seq #{sessionTelemetry.last_sequence_number} · Analyzed:{' '}
                {sessionTelemetry.windows_analyzed} · Dropped:{' '}
                {sessionTelemetry.rejected_or_dropped_chunks}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs font-medium text-[#A3B2C7]">
                Measured Window Latency
              </div>
              <div className="mt-1.5 text-xs font-mono text-[#F1F5F9] tabular-nums">
                {lastChunkMetrics
                  ? `Model: ${lastChunkMetrics.inference_processing_ms.toFixed(
                      1
                    )} ms · RTT: ${lastChunkMetrics.total_turnaround_ms.toFixed(
                      1
                    )} ms`
                  : sessionTelemetry.mean_inference_ms !== null
                  ? `Mean: ${sessionTelemetry.mean_inference_ms.toFixed(1)} ms`
                  : 'Awaiting window'}
              </div>
            </div>
          </div>
        )}

        {/* Live Oscilloscope Canvas + Window Progress Strip */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#F1F5F9] font-medium">
              Live Time-Domain Oscilloscope (16,000 Hz Mono)
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-xs">
              <span>
                <span className="text-[#A3B2C7]">Elapsed: </span>
                <span className="text-[#F1F5F9] font-semibold">
                  {elapsedSeconds.toFixed(1)}s
                </span>
              </span>
              <span>
                <span className="text-[#A3B2C7]">Input RMS: </span>
                <span className="text-[#60A5FA] font-semibold">
                  {currentRms.toFixed(5)}
                </span>
              </span>
              <span>
                <span className="text-[#A3B2C7]">Analyzed Windows: </span>
                <span className="text-[#F1F5F9] font-semibold">
                  {chunkResults.length}
                </span>
              </span>
            </div>
          </div>

          <div className="border border-[#26354A] rounded-[12px] overflow-hidden bg-[#0D1727]">
            <canvas
              ref={canvasRef}
              className="w-full block"
              style={{ height: '148px' }}
              aria-label="Live microphone waveform oscilloscope"
            />
          </div>

          {/* Current Window Progress Bar */}
          <div className="flex items-center gap-3 text-xs">
            <span className="text-[#A3B2C7] whitespace-nowrap font-mono">
              Window Buffer ({windowBufferedSeconds.toFixed(1)}s /{' '}
              {windowSeconds.toFixed(1)}s):
            </span>
            <div className="flex-1 h-2 bg-[#0D1727] border border-[#26354A] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#60A5FA] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    (windowBufferedSeconds / windowSeconds) * 100
                  )}%`,
                }}
              />
            </div>
            <span className="text-xs font-mono text-[#A3B2C7] shrink-0">
              {isSubmittingChunk || isRunningCalibrationStream
                ? 'Evaluating window...'
                : recordingState === 'recording'
                ? 'Buffering'
                : lastSessionSummary
                ? 'Session Stopped'
                : 'Idle'}
            </span>
          </div>
        </div>

        {/* Mode Disclosure Footnote */}
        <div className="pt-3 border-t border-[#1D2A3C] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A3B2C7]">
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
            <span>
              {modelStatus?.streaming_supported
                ? 'Resemble WebSocket Streaming / Windowed Mode (wss://stream.resemble.ai/api/v1/detect/audio)'
                : `Windowed Record-Then-Analyze Mode: Whole ${windowSeconds.toFixed(
                    1
                  )}s 16 kHz WAV windows are recorded and evaluated sequentially via HTTP (/api/live/sessions) with backpressure control.`}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#34D399]" />
            <span>Chunks deleted immediately after inference</span>
          </span>
        </div>
      </div>

      {/* Stream of Analyzed Windows */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#1D2A3C] pb-3.5">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
              Analyzed Microphone Windows
            </h2>
            <p className="text-xs text-[#A3B2C7] mt-0.5">
              Inspect any completed window to review its decoded waveform and
              forensic report.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#A3B2C7]">
            {chunkResults.length} window(s)
          </span>
        </div>

        {chunkResults.length === 0 ? (
          <EmptyState
            icon={<Mic className="w-5 h-5" />}
            title="No Live Windows Analyzed Yet"
            description={`Grant microphone access and start capture above, or click "Run 2-Window Calibration Stream" to test the live session pipeline.`}
          />
        ) : (
          <AnalysisTable
            records={chunkResults}
            compact
            onInspect={onSelectAnalysis}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
};
