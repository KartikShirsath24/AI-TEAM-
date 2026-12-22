import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Express, Request, Response } from 'express';
import express from 'express';
import type { GoogleGenAI } from '@google/genai';
import {
  buildFfmpegArgs,
  isValidClipResourceId,
  normalizeAutoClipPlans,
  planEvenClipRanges,
  sanitizeClipFilename,
  validateClipParams,
  wrapHookText,
  type ClipAspectRatio,
} from '../src/utils/clipLogic.ts';

const execFileAsync = promisify(execFile);

const TEMP_ROOT = path.join(os.tmpdir(), 'shirvex-clips');
const SOURCE_DIR = path.join(TEMP_ROOT, 'sources');
const OUTPUT_DIR = path.join(TEMP_ROOT, 'outputs');
const TTL_MS = 45 * 60 * 1000;
const MAX_UPLOAD_MB = 80;
const MAX_CLIP_SECONDS = 180;

const FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
];

const ALLOWED_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
const ALLOWED_RATIOS = new Set<ClipAspectRatio>(['9:16', '1:1', '16:9']);

export interface StoredClipSource {
  id: string;
  filename: string;
  filePath: string;
  mimeType: string;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  sizeBytes: number;
  createdAtMs: number;
}

export interface StoredClipOutput {
  id: string;
  sourceId: string;
  title: string;
  filename: string;
  filePath: string;
  aspectRatio: ClipAspectRatio;
  startSeconds: number;
  durationSeconds: number;
  hookText: string;
  sizeBytes: number;
  createdAt: string;
  createdAtMs: number;
}

const g = globalThis as typeof globalThis & {
  __shirvexClipSources?: Map<string, StoredClipSource>;
  __shirvexClipOutputs?: Map<string, StoredClipOutput>;
};

const clipSources = (g.__shirvexClipSources ??= new Map<string, StoredClipSource>());
const clipOutputs = (g.__shirvexClipOutputs ??= new Map<string, StoredClipOutput>());

export function getStoredClipOutput(clipId: string): StoredClipOutput | null {
  if (!isValidClipResourceId(clipId)) return null;
  const output = clipOutputs.get(clipId);
  if (!output || !fs.existsSync(output.filePath)) return null;
  return output;
}

function ensureDirs(): void {
  fs.mkdirSync(SOURCE_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

function findFontPath(): string | undefined {
  return FONT_CANDIDATES.find((candidate) => fs.existsSync(candidate));
}

function sweepExpired(): void {
  const now = Date.now();
  for (const [id, src] of clipSources.entries()) {
    if (now - src.createdAtMs > TTL_MS) {
      fs.rmSync(src.filePath, { force: true });
      clipSources.delete(id);
    }
  }
  for (const [id, out] of clipOutputs.entries()) {
    if (now - out.createdAtMs > TTL_MS) {
      fs.rmSync(out.filePath, { force: true });
      clipOutputs.delete(id);
    }
  }
}

function safeMimeFromExt(ext: string): string {
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mkv') return 'video/x-matroska';
  return 'video/mp4';
}

function sanitizeSourceFilename(raw: string | undefined): { name: string; ext: string } {
  const decoded = (() => {
    if (!raw) return 'source.mp4';
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  })();
  const base = path.basename(decoded).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80);
  const rawExt = path.extname(base).toLowerCase();
  const ext = ALLOWED_EXTS.has(rawExt) ? rawExt : '.mp4';
  const stem = base.replace(/\.[^.]+$/, '') || 'source';
  return { name: `${stem}${ext}`, ext };
}

async function detectFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    await execFileAsync('ffprobe', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function probeVideo(filePath: string): Promise<{
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
}> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeout: 15000, maxBuffer: 2 * 1024 * 1024 },
  );

  const data = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      duration?: string;
    }>;
  };
  const streams = data.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error('The uploaded file does not contain a readable video stream.');
  }
  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  const durationRaw = Number(data.format?.duration ?? videoStream.duration ?? 0);
  const durationSeconds = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 0;

  return {
    durationSeconds: Number(durationSeconds.toFixed(2)),
    width: Number(videoStream.width),
    height: Number(videoStream.height),
    hasAudio,
  };
}

async function detectSceneTimestamps(filePath: string): Promise<number[]> {
  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      [
        '-i',
        filePath,
        '-vf',
        "select='gt(scene,0.28)',showinfo",
        '-vsync',
        'vfr',
        '-f',
        'null',
        '-',
      ],
      { timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
    );
    const matches = stderr.matchAll(/pts_time:(\d+(?:\.\d+)?)/g);
    const times: number[] = [];
    for (const m of matches) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 0.5) {
        if (times.length === 0 || val - times[times.length - 1] >= 2) {
          times.push(Number(val.toFixed(1)));
        }
      }
      if (times.length >= 20) break;
    }
    return times;
  } catch {
    return [];
  }
}

function streamVideoWithRanges(
  req: Request,
  res: Response,
  filePath: string,
  mimeType: string,
  downloadName?: string,
): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Video file not found or expired.' });
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  if (downloadName) {
    const safeName = downloadName.replace(/[^a-zA-Z0-9._-]+/g, '-');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.setHeader('Accept-Ranges', 'bytes');

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    res.setHeader('Content-Type', mimeType);
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(fileSize));
  res.setHeader('Content-Type', mimeType);
  fs.createReadStream(filePath).pipe(res);
}

export function registerClipRoutes(
  app: Express,
  helpers: {
    modelName: string;
    callGeminiWithRetry: (
      fn: (ai: GoogleGenAI) => Promise<{ output_text?: string }>,
      retries?: number,
    ) => Promise<{ output_text?: string }>;
    safeParseJson: <T>(raw: string | undefined, fallback: T) => T;
    extractApiError: (err: unknown) => { status: number; message: string };
  },
): void {
  ensureDirs();

  app.get('/api/clips/capabilities', async (_req, res) => {
    sweepExpired();
    const ffmpegAvailable = await detectFfmpeg();
    res.json({
      ffmpegAvailable,
      hookOverlayAvailable: Boolean(findFontPath()),
      maxUploadMb: MAX_UPLOAD_MB,
      maxClipSeconds: MAX_CLIP_SECONDS,
    });
  });

  app.post(
    '/api/clips/upload',
    express.raw({
      type: ['video/*', 'application/octet-stream'],
      limit: `${MAX_UPLOAD_MB}mb`,
    }),
    async (req, res) => {
      sweepExpired();
      ensureDirs();

      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Upload a non-empty video file.' });
        return;
      }

      const rawNameHeader = req.headers['x-filename'];
      const { name: filename, ext } = sanitizeSourceFilename(
        typeof rawNameHeader === 'string' ? rawNameHeader : undefined,
      );
      const id = crypto.randomBytes(12).toString('hex');
      const filePath = path.join(SOURCE_DIR, `${id}${ext}`);

      try {
        fs.writeFileSync(filePath, body);
        const probe = await probeVideo(filePath);
        const record: StoredClipSource = {
          id,
          filename,
          filePath,
          mimeType: safeMimeFromExt(ext),
          durationSeconds: probe.durationSeconds,
          width: probe.width,
          height: probe.height,
          hasAudio: probe.hasAudio,
          sizeBytes: body.length,
          createdAtMs: Date.now(),
        };
        clipSources.set(id, record);
        res.json({
          sourceId: record.id,
          filename: record.filename,
          durationSeconds: record.durationSeconds,
          width: record.width,
          height: record.height,
          hasAudio: record.hasAudio,
          sizeBytes: record.sizeBytes,
          streamUrl: `/api/clips/sources/${record.id}/stream`,
        });
      } catch (err) {
        fs.rmSync(filePath, { force: true });
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to read video file. Try MP4, MOV, or WebM.',
        });
      }
    },
  );

  app.get('/api/clips/sources/:sourceId/stream', (req, res) => {
    sweepExpired();
    const { sourceId } = req.params;
    if (!isValidClipResourceId(sourceId)) {
      res.status(400).json({ error: 'Invalid source ID.' });
      return;
    }
    const source = clipSources.get(sourceId);
    if (!source) {
      res.status(404).json({ error: 'Source video not found or expired.' });
      return;
    }
    streamVideoWithRanges(req, res, source.filePath, source.mimeType);
  });

  app.delete('/api/clips/sources/:sourceId', (req, res) => {
    const { sourceId } = req.params;
    if (!isValidClipResourceId(sourceId)) {
      res.status(400).json({ error: 'Invalid source ID.' });
      return;
    }
    const source = clipSources.get(sourceId);
    if (source) {
      fs.rmSync(source.filePath, { force: true });
      clipSources.delete(sourceId);
    }
    res.json({ ok: true });
  });

  app.post('/api/clips/render', async (req, res) => {
    sweepExpired();
    ensureDirs();

    const {
      sourceId,
      startSeconds,
      durationSeconds,
      aspectRatio,
      hookText,
      title,
    } = (req.body ?? {}) as {
      sourceId?: string;
      startSeconds?: number;
      durationSeconds?: number;
      aspectRatio?: ClipAspectRatio;
      hookText?: string;
      title?: string;
    };

    if (!sourceId || !isValidClipResourceId(sourceId)) {
      res.status(400).json({ error: 'Upload or select a valid source video first.' });
      return;
    }
    const source = clipSources.get(sourceId);
    if (!source || !fs.existsSync(source.filePath)) {
      res.status(404).json({ error: 'Source video expired. Please re-upload it.' });
      return;
    }

    const ratio: ClipAspectRatio =
      aspectRatio && ALLOWED_RATIOS.has(aspectRatio) ? aspectRatio : '9:16';

    const validated = validateClipParams(
      {
        startSeconds: Number(startSeconds ?? 0),
        durationSeconds: Number(durationSeconds ?? 15),
        sourceDuration: source.durationSeconds,
        hookText: typeof hookText === 'string' ? hookText : '',
      },
      MAX_CLIP_SECONDS,
    );

    if (!validated.valid) {
      res.status(400).json({ error: validated.error || 'Invalid clip range.' });
      return;
    }

    const clipId = crypto.randomBytes(12).toString('hex');
    const safeTitle =
      typeof title === 'string' && title.trim()
        ? title.trim().slice(0, 72)
        : `Clip ${validated.startSeconds}s`;
    const filename = sanitizeClipFilename(safeTitle, ratio);
    const outputPath = path.join(OUTPUT_DIR, `${clipId}.mp4`);

    const fontPath = findFontPath();
    let hookTextFilePath: string | undefined;
    if (validated.hookText && fontPath) {
      const wrapWidth = ratio === '9:16' ? 24 : ratio === '1:1' ? 28 : 38;
      hookTextFilePath = path.join(OUTPUT_DIR, `${clipId}-hook.txt`);
      fs.writeFileSync(hookTextFilePath, wrapHookText(validated.hookText, wrapWidth), 'utf8');
    }

    try {
      const args = buildFfmpegArgs({
        inputPath: source.filePath,
        outputPath,
        params: {
          startSeconds: validated.startSeconds,
          durationSeconds: validated.durationSeconds,
          aspectRatio: ratio,
          hasAudio: source.hasAudio,
          sourceWidth: source.width,
          sourceHeight: source.height,
        },
        hookTextFilePath,
        fontPath,
      });

      await execFileAsync('ffmpeg', args, {
        timeout: 120_000,
        maxBuffer: 4 * 1024 * 1024,
      });

      const stat = fs.statSync(outputPath);
      const output: StoredClipOutput = {
        id: clipId,
        sourceId: source.id,
        title: safeTitle,
        filename,
        filePath: outputPath,
        aspectRatio: ratio,
        startSeconds: validated.startSeconds,
        durationSeconds: validated.durationSeconds,
        hookText: validated.hookText,
        sizeBytes: stat.size,
        createdAt: new Date().toISOString(),
        createdAtMs: Date.now(),
      };
      clipOutputs.set(clipId, output);

      res.json({
        clipId: output.id,
        title: output.title,
        filename: output.filename,
        aspectRatio: output.aspectRatio,
        startSeconds: output.startSeconds,
        durationSeconds: output.durationSeconds,
        hookText: output.hookText,
        sizeBytes: output.sizeBytes,
        createdAt: output.createdAt,
        streamUrl: `/api/clips/outputs/${output.id}`,
        downloadUrl: `/api/clips/outputs/${output.id}?download=1`,
      });
    } catch (err) {
      fs.rmSync(outputPath, { force: true });
      res.status(500).json({
        error:
          err instanceof Error
            ? `Video clipping failed: ${err.message.slice(0, 220)}`
            : 'Video clipping failed.',
      });
    } finally {
      if (hookTextFilePath) {
        fs.rmSync(hookTextFilePath, { force: true });
      }
    }
  });

  app.get('/api/clips/outputs/:clipId', (req, res) => {
    sweepExpired();
    const { clipId } = req.params;
    if (!isValidClipResourceId(clipId)) {
      res.status(400).json({ error: 'Invalid clip ID.' });
      return;
    }
    const output = clipOutputs.get(clipId);
    if (!output) {
      res.status(404).json({ error: 'Rendered clip not found or expired.' });
      return;
    }
    const isDownload = req.query['download'] === '1';
    streamVideoWithRanges(
      req,
      res,
      output.filePath,
      'video/mp4',
      isDownload ? output.filename : undefined,
    );
  });

  app.delete('/api/clips/outputs/:clipId', (req, res) => {
    const { clipId } = req.params;
    if (!isValidClipResourceId(clipId)) {
      res.status(400).json({ error: 'Invalid clip ID.' });
      return;
    }
    const output = clipOutputs.get(clipId);
    if (output) {
      fs.rmSync(output.filePath, { force: true });
      clipOutputs.delete(clipId);
    }
    res.json({ ok: true });
  });

  app.post('/api/clips/suggest', async (req, res) => {
    const { brief, notes, videoDurationSeconds, targetPlatform } = (req.body ?? {}) as {
      brief?: string;
      notes?: string;
      videoDurationSeconds?: number;
      targetPlatform?: string;
    };

    if (typeof brief !== 'string' || !brief.trim()) {
      res.status(400).json({ error: 'Describe the campaign or video topic first.' });
      return;
    }

    const duration = Number(videoDurationSeconds);
    const maxSec = Number.isFinite(duration) && duration > 2 ? Math.floor(duration) : 60;

    try {
      const interaction = await helpers.callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: helpers.modelName,
          system_instruction:
            'You are SHIRVEX AI Marketing Manager & Video Clip Strategist. Suggest 3 realistic short-form clip concepts strictly grounded in the user brief and notes. Never claim views, earnings, or viral guarantees. Keep startSeconds + durationSeconds inside the provided video duration.',
          input: `Platform: ${targetPlatform || 'YouTube Shorts / Reels / TikTok'}\nSource video duration (seconds): ${maxSec}\nCampaign / creator brief: ${brief.trim()}\nOptional notes or transcript excerpts: ${(notes || 'None provided').trim().slice(0, 4000)}`,
          response_format: {
            type: 'object',
            properties: {
              ideas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    hookText: { type: 'string' },
                    startSeconds: { type: 'number' },
                    durationSeconds: { type: 'number' },
                    caption: { type: 'string' },
                    hashtags: { type: 'array', items: { type: 'string' } },
                    rationale: { type: 'string' },
                  },
                  required: [
                    'title',
                    'hookText',
                    'startSeconds',
                    'durationSeconds',
                    'caption',
                    'hashtags',
                    'rationale',
                  ],
                },
              },
            },
            required: ['ideas'],
          },
          store: false,
        }),
      );

      const parsed = helpers.safeParseJson<{
        ideas?: Array<{
          title: string;
          hookText: string;
          startSeconds: number;
          durationSeconds: number;
          caption: string;
          hashtags: string[];
          rationale: string;
        }>;
      }>(interaction.output_text, {});

      if (!parsed.ideas || !Array.isArray(parsed.ideas)) {
        res.status(502).json({ error: 'Unable to parse clip suggestions.' });
        return;
      }

      const clamped = parsed.ideas.slice(0, 4).map((idea) => {
        const start = Math.max(0, Math.min(Math.floor(Number(idea.startSeconds) || 0), Math.max(0, maxSec - 1)));
        const dur = Math.max(3, Math.min(Math.floor(Number(idea.durationSeconds) || 15), Math.max(1, maxSec - start), MAX_CLIP_SECONDS));
        return {
          title: String(idea.title || 'Short Clip').slice(0, 72),
          hookText: String(idea.hookText || '').slice(0, 120),
          startSeconds: start,
          durationSeconds: dur,
          caption: String(idea.caption || '').slice(0, 400),
          hashtags: Array.isArray(idea.hashtags) ? idea.hashtags.slice(0, 8).map(String) : [],
          rationale: String(idea.rationale || '').slice(0, 240),
        };
      });

      res.json({ ideas: clamped });
    } catch (err) {
      const { status, message } = helpers.extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/clips/auto-plan', async (req, res) => {
    sweepExpired();
    const {
      sourceId,
      brief,
      notes,
      targetPlatform,
      clipCount,
      targetClipSeconds,
    } = (req.body ?? {}) as {
      sourceId?: string;
      brief?: string;
      notes?: string;
      targetPlatform?: string;
      clipCount?: number;
      targetClipSeconds?: number;
    };

    if (!sourceId || !isValidClipResourceId(sourceId)) {
      res.status(400).json({ error: 'Upload or select a source video first.' });
      return;
    }
    const source = clipSources.get(sourceId);
    if (!source || !fs.existsSync(source.filePath)) {
      res.status(404).json({ error: 'Source video expired. Please re-upload it.' });
      return;
    }

    const desiredCount = Math.max(1, Math.min(4, Math.floor(Number(clipCount) || 3)));
    const desiredLen = Math.max(
      3,
      Math.min(MAX_CLIP_SECONDS, Math.floor(Number(targetClipSeconds) || 15)),
    );
    const sceneCuts = await detectSceneTimestamps(source.filePath);
    const fallbackRanges = planEvenClipRanges(source.durationSeconds, desiredCount, desiredLen);

    const hasBrief = typeof brief === 'string' && brief.trim().length > 0;
    const promptBrief = hasBrief
      ? brief!.trim()
      : `Create ${desiredCount} clean short-form highlight clips from "${source.filename}".`;

    try {
      const interaction = await helpers.callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: helpers.modelName,
          system_instruction:
            'You are SHIRVEX Auto-Clip Planner. Pick distinct, non-overlapping clip ranges strictly within the video duration. Prefer anchoring startSeconds near real detected scene cuts when provided. Keep hookText punchy (under 65 chars). Never invent fake stats, earnings, or views.',
          input: [
            `Source file: ${source.filename}`,
            `Video duration (seconds): ${source.durationSeconds}`,
            `Requested clip count: ${desiredCount}`,
            `Target clip length (seconds): ${desiredLen}`,
            `Target platform: ${targetPlatform || 'YouTube Shorts / Reels / TikTok'}`,
            `Detected visual scene cuts (seconds): ${sceneCuts.length > 0 ? sceneCuts.join(', ') : 'none detected'}`,
            `Brief: ${promptBrief}`,
            `Notes / transcript excerpts: ${(notes || 'None provided').trim().slice(0, 4000)}`,
          ].join('\n'),
          response_format: {
            type: 'object',
            properties: {
              plans: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    hookText: { type: 'string' },
                    startSeconds: { type: 'number' },
                    durationSeconds: { type: 'number' },
                    caption: { type: 'string' },
                    hashtags: { type: 'array', items: { type: 'string' } },
                    rationale: { type: 'string' },
                  },
                  required: [
                    'title',
                    'hookText',
                    'startSeconds',
                    'durationSeconds',
                    'caption',
                    'hashtags',
                    'rationale',
                  ],
                },
              },
            },
            required: ['plans'],
          },
          store: false,
        }),
      );

      const parsed = helpers.safeParseJson<{
        plans?: Array<Record<string, unknown>>;
      }>(interaction.output_text, {});

      if (!parsed.plans || !Array.isArray(parsed.plans) || parsed.plans.length === 0) {
        throw new Error('AI returned no clip plan.');
      }

      const normalized = normalizeAutoClipPlans(
        parsed.plans,
        source.durationSeconds,
        desiredCount,
        desiredLen,
      );

      res.json({
        mode: 'ai_guided',
        sceneCuts,
        plans: normalized,
      });
    } catch {
      // Fall back cleanly to deterministic scene-cut / evenly spaced slicing so
      // Auto-Clip still finishes real MP4 exports without blocking on transient AI outages.
      const fallbackPlans = normalizeAutoClipPlans(
        fallbackRanges.map((range, idx) => ({
          title: `${source.filename.replace(/\.[^.]+$/, '')} Part ${idx + 1}`,
          hookText: hasBrief ? brief!.trim().slice(0, 60) : '',
          startSeconds:
            sceneCuts[idx] !== undefined && sceneCuts[idx] + range.durationSeconds <= source.durationSeconds
              ? sceneCuts[idx]
              : range.startSeconds,
          durationSeconds: range.durationSeconds,
          caption: hasBrief ? brief!.trim().slice(0, 220) : `Highlight clip ${idx + 1} from ${source.filename}.`,
          hashtags: ['#shorts', '#reels'],
          rationale:
            sceneCuts.length > 0
              ? 'Auto-sliced using detected scene transitions (AI planner temporarily unavailable).'
              : 'Auto-sliced into evenly spaced segments (AI planner temporarily unavailable).',
        })),
        source.durationSeconds,
        desiredCount,
        desiredLen,
      );

      res.json({
        mode: 'scene_sliced',
        sceneCuts,
        plans: fallbackPlans,
      });
    }
  });
}
