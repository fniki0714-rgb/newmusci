import {useEffect, useRef} from 'react';
import {audioEngine} from '../lib/audioEngine';

interface SpectrumCanvasProps {
  isPlaying: boolean;
  height?: number;
  barCount?: number;
  className?: string;
}

export function SpectrumCanvas({
  isPlaying,
  height = 56,
  barCount = 32,
  className = '',
}: SpectrumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const data = new Uint8Array(64) as Uint8Array<ArrayBuffer>;
    const smoothBars = new Float32Array(barCount);
    let rafId = 0;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(100, Math.floor(rect.width));
      const h = Math.max(24, Math.floor(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const style = getComputedStyle(document.documentElement);
      const accent = style.getPropertyValue('--accent').trim() || '#1db885';
      const border = style.getPropertyValue('--border').trim() || '#252a36';

      const hasData = isPlaying && audioEngine.getFrequencyData(data);
      const t = performance.now() / 1000;
      const gap = 3;
      const barWidth = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let target = 0.06;
        if (hasData) {
          const bin = Math.min(data.length - 1, Math.floor((i / barCount) * 44));
          target = Math.max(0.08, data[bin] / 255);
        } else if (isPlaying) {
          // Gentle ambient wave when native direct background audio mode bypasses Web Audio
          const norm = i / Math.max(1, barCount - 1);
          const envelope = Math.sin(norm * Math.PI);
          const wave =
            0.35 +
            0.28 * Math.sin(t * 3.1 + i * 0.45) +
            0.18 * Math.cos(t * 4.7 - i * 0.72);
          target = Math.max(0.1, Math.min(0.92, wave * (0.35 + envelope * 0.65)));
        }
        smoothBars[i] += (target - smoothBars[i]) * (isPlaying ? 0.24 : 0.14);
        const bh = Math.max(3, smoothBars[i] * (h - 4));
        const x = i * (barWidth + gap);
        const y = (h - bh) / 2;

        ctx.fillStyle = smoothBars[i] > 0.12 ? accent : border;
        ctx.globalAlpha = smoothBars[i] > 0.12 ? Math.min(1, 0.35 + smoothBars[i] * 0.65) : 0.7;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, bh, 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, barCount]);

  return (
    <canvas
      ref={canvasRef}
      style={{height}}
      className={`w-full block ${className}`}
      aria-label="Vizualizuesi i frekuencave audio"
    />
  );
}
