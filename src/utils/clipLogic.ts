export type ClipAspectRatio = '9:16' | '1:1' | '16:9';

export interface ClipRenderParams {
  startSeconds: number;
  durationSeconds: number;
  aspectRatio: ClipAspectRatio;
  hookText?: string;
  hasAudio: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
}

export interface ClipValidationResult {
  valid: boolean;
  error?: string;
  startSeconds: number;
  durationSeconds: number;
  hookText: string;
}

export const MAX_CLIP_SECONDS = 180;
export const MAX_HOOK_LENGTH = 120;

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimecode(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) return 0;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return 0;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export function sanitizeHookText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_HOOK_LENGTH);
}

export function wrapHookText(text: string, maxCharsPerLine: number): string {
  const clean = sanitizeHookText(text);
  if (!clean) return '';
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3).join('\n');
}

export function sanitizeClipFilename(title: string, aspectRatio: ClipAspectRatio): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const ratioSlug = aspectRatio.replace(':', 'x');
  return `${base || 'shirvex-clip'}-${ratioSlug}.mp4`;
}

export function validateClipParams(
  params: {
    startSeconds: number;
    durationSeconds: number;
    sourceDuration: number;
    hookText?: string;
  },
  maxClipSeconds: number = MAX_CLIP_SECONDS,
): ClipValidationResult {
  const start = Number(params.startSeconds);
  const duration = Number(params.durationSeconds);
  const sourceDuration = Number(params.sourceDuration);
  const hookText = sanitizeHookText(params.hookText);

  if (!Number.isFinite(start) || start < 0) {
    return {
      valid: false,
      error: 'Start time must be 0 or greater.',
      startSeconds: 0,
      durationSeconds: 0,
      hookText,
    };
  }
  if (!Number.isFinite(duration) || duration < 1) {
    return {
      valid: false,
      error: 'Clip duration must be at least 1 second.',
      startSeconds: start,
      durationSeconds: 0,
      hookText,
    };
  }
  if (duration > maxClipSeconds) {
    return {
      valid: false,
      error: `Clip duration cannot exceed ${maxClipSeconds} seconds.`,
      startSeconds: start,
      durationSeconds: maxClipSeconds,
      hookText,
    };
  }
  if (Number.isFinite(sourceDuration) && sourceDuration > 0) {
    if (start >= sourceDuration) {
      return {
        valid: false,
        error: 'Start time must be before the end of the video.',
        startSeconds: 0,
        durationSeconds: Math.min(duration, sourceDuration),
        hookText,
      };
    }
    const clampedDuration = Math.min(duration, Math.max(1, sourceDuration - start));
    return {
      valid: true,
      startSeconds: Number(start.toFixed(2)),
      durationSeconds: Number(clampedDuration.toFixed(2)),
      hookText,
    };
  }

  return {
    valid: true,
    startSeconds: Number(start.toFixed(2)),
    durationSeconds: Number(duration.toFixed(2)),
    hookText,
  };
}

export function buildVideoFilter(params: {
  aspectRatio: ClipAspectRatio;
  hookTextFilePath?: string;
  fontPath?: string;
}): string {
  const filters: string[] = [];

  if (params.aspectRatio === '9:16') {
    filters.push(
      'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
    );
  } else if (params.aspectRatio === '1:1') {
    filters.push(
      'scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,setsar=1',
    );
  } else {
    filters.push('scale=1280:-2,setsar=1');
  }

  if (params.hookTextFilePath && params.fontPath) {
    // Escape only path delimiters for FFmpeg filter option parsing.
    const safeFont = params.fontPath.replace(/\\/g, '/').replace(/:/g, '\\:');
    const safeTextFile = params.hookTextFilePath
      .replace(/\\/g, '/')
      .replace(/:/g, '\\:')
      .replace(/'/g, "\\'");
    const fontSize = params.aspectRatio === '9:16' ? 52 : params.aspectRatio === '1:1' ? 46 : 42;
    const yPos = params.aspectRatio === '9:16' ? 140 : 48;
    filters.push(
      `drawtext=fontfile='${safeFont}':textfile='${safeTextFile}':reload=0:fontcolor=white:fontsize=${fontSize}:line_spacing=10:box=1:boxcolor=black@0.68:boxborderw=22:x=(w-text_w)/2:y=${yPos}`,
    );
  }

  return filters.join(',');
}

export function buildFfmpegArgs(options: {
  inputPath: string;
  outputPath: string;
  params: ClipRenderParams;
  hookTextFilePath?: string;
  fontPath?: string;
}): string[] {
  const { inputPath, outputPath, params, hookTextFilePath, fontPath } = options;
  const vf = buildVideoFilter({
    aspectRatio: params.aspectRatio,
    hookTextFilePath,
    fontPath,
  });

  const args = [
    '-y',
    '-ss',
    String(params.startSeconds),
    '-t',
    String(params.durationSeconds),
    '-i',
    inputPath,
    '-vf',
    vf,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '24',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
  ];

  if (params.hasAudio) {
    args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
  } else {
    args.push('-an');
  }

  args.push(outputPath);
  return args;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isValidClipResourceId(id: string): boolean {
  return /^[a-f0-9]{24}$/.test(id);
}

export interface AutoClipPlanItem {
  title: string;
  hookText: string;
  startSeconds: number;
  durationSeconds: number;
  caption: string;
  hashtags: string[];
  rationale: string;
}

export function planEvenClipRanges(
  sourceDuration: number,
  clipCount: number = 3,
  targetDuration: number = 15,
): Array<{ startSeconds: number; durationSeconds: number }> {
  const safeTotal = Number.isFinite(sourceDuration) && sourceDuration > 0 ? sourceDuration : 15;
  const count = Math.max(1, Math.min(4, Math.floor(clipCount)));
  const maxAllowedPerClip = Math.max(1, Math.min(targetDuration, MAX_CLIP_SECONDS, safeTotal));

  if (safeTotal <= maxAllowedPerClip || count === 1) {
    return [{ startSeconds: 0, durationSeconds: Number(Math.min(maxAllowedPerClip, safeTotal).toFixed(1)) }];
  }

  const slotWidth = safeTotal / count;
  const clipDur = Math.max(1, Math.min(maxAllowedPerClip, slotWidth));
  const ranges: Array<{ startSeconds: number; durationSeconds: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const start = Math.min(Math.max(0, i * slotWidth), Math.max(0, safeTotal - clipDur));
    ranges.push({
      startSeconds: Number(start.toFixed(1)),
      durationSeconds: Number(Math.min(clipDur, safeTotal - start).toFixed(1)),
    });
  }
  return ranges;
}

export function normalizeAutoClipPlans(
  ideas: Array<Partial<AutoClipPlanItem>>,
  sourceDuration: number,
  maxClips: number = 3,
  fallbackDuration: number = 15,
): AutoClipPlanItem[] {
  const safeTotal = Number.isFinite(sourceDuration) && sourceDuration > 1 ? sourceDuration : 15;
  const limit = Math.max(1, Math.min(4, Math.floor(maxClips)));
  return ideas.slice(0, limit).map((idea, idx) => {
    const rawStart = Number(idea.startSeconds);
    const start = Number.isFinite(rawStart)
      ? Math.max(0, Math.min(rawStart, Math.max(0, safeTotal - 1)))
      : 0;
    const rawDur = Number(idea.durationSeconds);
    const desiredDur = Number.isFinite(rawDur) && rawDur >= 1 ? rawDur : fallbackDuration;
    const duration = Math.max(
      1,
      Math.min(desiredDur, MAX_CLIP_SECONDS, Math.max(1, safeTotal - start)),
    );
    return {
      title: String(idea.title || `Clip ${idx + 1}`).trim().slice(0, 72),
      hookText: sanitizeHookText(String(idea.hookText || '')),
      startSeconds: Number(start.toFixed(1)),
      durationSeconds: Number(duration.toFixed(1)),
      caption: String(idea.caption || '').trim().slice(0, 400),
      hashtags: Array.isArray(idea.hashtags) ? idea.hashtags.slice(0, 8).map(String) : [],
      rationale: String(idea.rationale || '').trim().slice(0, 240),
    };
  });
}
