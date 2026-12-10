import React, { useEffect, useRef } from 'react';
import type { SegmentFinding } from '../types/forensics';

interface WaveformVisualizerProps {
  peaks: number[];
  durationSeconds?: number;
  currentTimeSeconds?: number;
  segments?: SegmentFinding[];
  height?: number;
  label?: string;
}

export const WaveformVisualizer: React.FC<WaveformVisualizerProps> = ({
  peaks,
  durationSeconds = 0,
  currentTimeSeconds = 0,
  segments = [],
  height = 132,
  label = 'Decoded Acoustic Envelope',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = document.documentElement.classList.contains('dark');
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Canvas surface background (#F7F8FA in Light Forensic Studio, #0D1727 in Dark)
    ctx.fillStyle = isDark ? '#0D1727' : '#F7F8FA';
    ctx.fillRect(0, 0, width, height);

    // Subtle horizontal zero-axis & +/-0.5 reference lines
    ctx.strokeStyle = isDark ? '#213047' : '#E1E6EE';
    ctx.lineWidth = 1;
    const midY = height / 2;
    [0.25, 0.5, 0.75].forEach((ratio) => {
      const y = height * ratio;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    });

    // Optional segment overlays
    if (segments.length > 0 && durationSeconds > 0) {
      for (const seg of segments) {
        const xStart = (seg.start_seconds / durationSeconds) * width;
        const xEnd = (seg.end_seconds / durationSeconds) * width;
        if (seg.classification === 'likely_synthetic') {
          ctx.fillStyle = isDark
            ? 'rgba(251, 113, 133, 0.12)'
            : 'rgba(196, 61, 77, 0.08)';
        } else if (seg.classification === 'likely_genuine') {
          ctx.fillStyle = isDark
            ? 'rgba(52, 211, 153, 0.10)'
            : 'rgba(22, 132, 91, 0.08)';
        } else {
          ctx.fillStyle = isDark
            ? 'rgba(251, 191, 36, 0.10)'
            : 'rgba(154, 98, 0, 0.08)';
        }
        ctx.fillRect(xStart, 0, Math.max(1, xEnd - xStart), height);

        // Segment boundary vertical line
        if (seg.start_seconds > 0) {
          ctx.strokeStyle = isDark ? '#35465F' : '#CCD5E2';
          ctx.beginPath();
          ctx.moveTo(xStart, 0);
          ctx.lineTo(xStart, height);
          ctx.stroke();
        }
      }
    }

    if (!peaks || peaks.length === 0) {
      ctx.fillStyle = isDark ? '#74839A' : '#78869A';
      ctx.font = '12px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('No decoded waveform samples loaded', width / 2, midY + 4);
      return;
    }

    const barCount = peaks.length;
    const step = width / barCount;
    const barWidth = Math.max(1.5, step * 0.68);
    const maxPeak = Math.max(0.01, ...peaks);

    for (let i = 0; i < barCount; i++) {
      const norm = Math.min(1, peaks[i] / maxPeak);
      const barHalfHeight = Math.max(1.5, norm * (midY - 10));
      const x = i * step + (step - barWidth) / 2;

      const progressRatio =
        durationSeconds > 0 ? currentTimeSeconds / durationSeconds : 0;
      const barRatio = i / barCount;

      if (durationSeconds > 0 && barRatio <= progressRatio) {
        ctx.fillStyle = isDark ? '#38BDF8' : '#1F43B5';
      } else {
        ctx.fillStyle = isDark ? '#60A5FA' : '#2855D9';
      }

      ctx.fillRect(x, midY - barHalfHeight, barWidth, barHalfHeight * 2);
    }

    // Playhead cursor if playing
    if (durationSeconds > 0 && currentTimeSeconds > 0) {
      const playX = Math.min(
        width,
        (currentTimeSeconds / durationSeconds) * width
      );
      ctx.strokeStyle = isDark ? '#F1F5F9' : '#142033';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, height);
      ctx.stroke();
    }
  }, [peaks, durationSeconds, currentTimeSeconds, segments, height]);

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs text-[#536279] mb-2">
        <span className="font-medium text-[#142033]">{label}</span>
        {durationSeconds > 0 && (
          <span className="font-mono tabular-nums text-[#536279]">
            {currentTimeSeconds.toFixed(2)}s / {durationSeconds.toFixed(2)}s
          </span>
        )}
      </div>
      <div className="border border-[#CCD5E2] rounded-[10px] overflow-hidden bg-[#F7F8FA]">
        <canvas
          ref={canvasRef}
          data-testid="waveform-canvas"
          className="w-full block"
          style={{ height: `${height}px` }}
          aria-label={label}
        />
      </div>
    </div>
  );
};
