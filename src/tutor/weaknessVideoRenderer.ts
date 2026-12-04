import type { VideoSceneAccent, VideoStoryboardScene } from '@/types/digibot';

export const VIDEO_WIDTH = 960;
export const VIDEO_HEIGHT = 540;

interface AccentPalette {
  primary: string;
  softBg: string;
  border: string;
  label: string;
}

const ACCENT_PALETTES: Record<VideoSceneAccent, AccentPalette> = {
  rose: {
    primary: '#F43F5E',
    softBg: 'rgba(244, 63, 94, 0.14)',
    border: 'rgba(244, 63, 94, 0.45)',
    label: 'SYMPTOM',
  },
  amber: {
    primary: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.45)',
    label: 'MENTAL MODEL',
  },
  sky: {
    primary: '#0EA5E9',
    softBg: 'rgba(14, 165, 233, 0.14)',
    border: 'rgba(14, 165, 233, 0.45)',
    label: 'CONCEPT',
  },
  emerald: {
    primary: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.45)',
    label: 'EXPERIMENT',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function renderVideoSceneFrame(
  ctx: CanvasRenderingContext2D,
  scene: VideoStoryboardScene,
  sceneIndex: number,
  totalScenes: number,
  sceneProgress: number,
  targetWeakness: string
): void {
  const clamped = Math.max(0, Math.min(1, sceneProgress));
  const palette = ACCENT_PALETTES[scene.accent] ?? ACCENT_PALETTES.sky;

  // Deep Slate canvas background
  const bg = ctx.createLinearGradient(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  bg.addColorStop(0, '#0B1120');
  bg.addColorStop(1, '#111827');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // Subtle ambient grid lines
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
  ctx.lineWidth = 1;
  for (let gx = 48; gx < VIDEO_WIDTH; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, VIDEO_HEIGHT);
    ctx.stroke();
  }
  for (let gy = 48; gy < VIDEO_HEIGHT; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(VIDEO_WIDTH, gy);
    ctx.stroke();
  }

  // Top accent bar
  ctx.fillStyle = palette.primary;
  ctx.fillRect(0, 0, VIDEO_WIDTH, 5);

  // Header metadata row
  ctx.font = '600 13px "JetBrains Mono", monospace';
  const badgeText = `SCENE ${sceneIndex + 1}/${totalScenes} • ${palette.label}`;
  const badgeWidth = ctx.measureText(badgeText).width + 24;
  drawRoundedRect(ctx, 44, 28, badgeWidth, 28, 6);
  ctx.fillStyle = palette.softBg;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = palette.primary;
  ctx.fillText(badgeText, 56, 47);

  // Right header brand + weakness pill
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  const rightMeta = `Nikash Tarka • ${targetWeakness.slice(0, 32)}`;
  const rightMetaW = ctx.measureText(rightMeta).width;
  ctx.fillText(rightMeta, VIDEO_WIDTH - 44 - rightMetaW, 47);

  // Slide title & subtitle
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 30px "Inter", system-ui, sans-serif';
  const titleLines = wrapTextLines(ctx, scene.title, VIDEO_WIDTH - 88, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 44, 96 + idx * 36);
  });

  const subtitleY = 96 + titleLines.length * 36 + 4;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 16px "Inter", system-ui, sans-serif';
  ctx.fillText(scene.subtitle.slice(0, 88), 44, subtitleY);

  // Code card container
  const codeBoxY = subtitleY + 22;
  const codeBoxH = 212;
  drawRoundedRect(ctx, 44, codeBoxY, VIDEO_WIDTH - 88, codeBoxH, 12);
  ctx.fillStyle = '#070C17';
  ctx.fill();
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Window dots on code card
  const dotColors = ['#F43F5E', '#F59E0B', '#10B981'];
  dotColors.forEach((color, idx) => {
    ctx.beginPath();
    ctx.arc(64 + idx * 18, codeBoxY + 18, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  });

  ctx.fillStyle = '#64748B';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.fillText('socratic_trace.py • Zero-GPU Canvas Studio', 124, codeBoxY + 22);

  // Progressive typewriter reveal over the first 65% of the scene
  const revealRatio = Math.min(1, clamped / 0.65);
  const rawCode = scene.codeSnippet || '# Trace inputs step-by-step';
  const visibleChars = Math.max(1, Math.floor(rawCode.length * revealRatio));
  const revealedText = rawCode.slice(0, visibleChars);
  const codeLines = revealedText.split('\n').slice(0, 7);

  ctx.font = '400 15px "JetBrains Mono", monospace';
  codeLines.forEach((line, idx) => {
    const y = codeBoxY + 52 + idx * 24;
    // Line number
    ctx.fillStyle = '#475569';
    ctx.fillText(String(idx + 1).padStart(2, ' '), 58, y);

    // Light syntax coloring for comments vs code
    const trimmed = line.trimStart();
    ctx.fillStyle = trimmed.startsWith('#') ? '#94A3B8' : '#E2E8F0';
    ctx.fillText(line.slice(0, 78), 92, y);
  });

  // Narration subtitle box at bottom
  const narY = VIDEO_HEIGHT - 118;
  drawRoundedRect(ctx, 44, narY, VIDEO_WIDTH - 88, 76, 10);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '500 16px "Inter", system-ui, sans-serif';
  const narLines = wrapTextLines(ctx, scene.narration, VIDEO_WIDTH - 124, 2);
  narLines.forEach((line, idx) => {
    ctx.fillText(line, 62, narY + 30 + idx * 24);
  });

  // Overall progress track
  const trackY = VIDEO_HEIGHT - 24;
  const trackW = VIDEO_WIDTH - 88;
  drawRoundedRect(ctx, 44, trackY, trackW, 6, 3);
  ctx.fillStyle = '#1E293B';
  ctx.fill();

  const overallProgress = (sceneIndex + clamped) / Math.max(1, totalScenes);
  drawRoundedRect(ctx, 44, trackY, Math.max(8, trackW * overallProgress), 6, 3);
  ctx.fillStyle = palette.primary;
  ctx.fill();
}

export function pickSupportedWebmMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

export async function exportStoryboardToWebM(
  scenes: VideoStoryboardScene[],
  targetWeakness: string,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  if (scenes.length === 0) {
    throw new Error('No storyboard scenes available to export.');
  }

  const mimeType = pickSupportedWebmMime();
  if (!mimeType) {
    throw new Error('This browser does not support WebM MediaRecorder export.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas context.');
  }

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 1_800_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder encountered an encoding error.'));
    };
  });

  recorder.start(200);

  const totalMs = scenes.reduce((sum, s) => sum + s.durationSec * 1000, 0);
  let elapsedTotalMs = 0;

  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const sceneDurationMs = scene.durationSec * 1000;
    const started = performance.now();

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const localMs = now - started;
        const progress = Math.min(1, localMs / sceneDurationMs);
        renderVideoSceneFrame(ctx, scene, i, scenes.length, progress, targetWeakness);

        if (onProgress) {
          const pct = Math.min(
            99,
            Math.round(((elapsedTotalMs + localMs) / Math.max(1, totalMs)) * 100)
          );
          onProgress(pct);
        }

        if (localMs >= sceneDurationMs) {
          resolve();
        } else {
          window.requestAnimationFrame(tick);
        }
      };
      window.requestAnimationFrame(tick);
    });

    elapsedTotalMs += sceneDurationMs;
  }

  if (onProgress) onProgress(100);
  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  return stopped;
}