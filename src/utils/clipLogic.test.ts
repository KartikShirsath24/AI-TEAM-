import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildFfmpegArgs,
  formatFileSize,
  formatTimecode,
  isValidClipResourceId,
  normalizeAutoClipPlans,
  parseTimecode,
  planEvenClipRanges,
  sanitizeClipFilename,
  validateClipParams,
  wrapHookText,
} from './clipLogic.ts';

describe('clipLogic', () => {
  it('formats and parses timecodes accurately', () => {
    assert.equal(formatTimecode(0), '00:00');
    assert.equal(formatTimecode(65.8), '01:05');
    assert.equal(parseTimecode('01:30'), 90);
    assert.equal(parseTimecode('1:02:03'), 3723);
    assert.equal(parseTimecode('42.5'), 42.5);
  });

  it('validates and clamps clip duration within source bounds', () => {
    const ok = validateClipParams({
      startSeconds: 10,
      durationSeconds: 30,
      sourceDuration: 25,
      hookText: '  Big\nHook  ',
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.durationSeconds, 15);
    assert.equal(ok.hookText, 'Big Hook');

    const bad = validateClipParams({
      startSeconds: 50,
      durationSeconds: 10,
      sourceDuration: 25,
    });
    assert.equal(bad.valid, false);

    const tooLong = validateClipParams({
      startSeconds: 0,
      durationSeconds: 250,
      sourceDuration: 500,
    });
    assert.equal(tooLong.valid, false);
  });

  it('wraps hook text safely into at most 3 lines', () => {
    const wrapped = wrapHookText(
      'Three quick steps to double your engineering rendering workflow today',
      22,
    );
    const lines = wrapped.split('\n');
    assert.ok(lines.length >= 2 && lines.length <= 3);
  });

  it('sanitizes filenames and resource IDs', () => {
    assert.equal(
      sanitizeClipFilename('My Killer Hook!! #1', '9:16'),
      'my-killer-hook-1-9x16.mp4',
    );
    assert.equal(isValidClipResourceId('0123456789abcdef01234567'), true);
    assert.equal(isValidClipResourceId('../etc/passwd'), false);
  });

  it('builds safe FFmpeg argv array using textfile instead of inline text', () => {
    const args = buildFfmpegArgs({
      inputPath: '/tmp/in.mp4',
      outputPath: '/tmp/out.mp4',
      params: {
        startSeconds: 5,
        durationSeconds: 20,
        aspectRatio: '9:16',
        hasAudio: true,
      },
      hookTextFilePath: '/tmp/hook.txt',
      fontPath: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    });
    assert.ok(Array.isArray(args));
    assert.equal(args[args.indexOf('-i') + 1], '/tmp/in.mp4');
    const vf = args[args.indexOf('-vf') + 1];
    assert.ok(vf.includes('crop=1080:1920'));
    assert.ok(vf.includes("textfile='/tmp/hook.txt'"));
    assert.ok(args.includes('-c:a'));
    assert.equal(formatFileSize(1536), '1.5 KB');
  });

  it('plans even non-overlapping clip ranges and normalizes AI clip plans', () => {
    const ranges = planEvenClipRanges(60, 3, 15);
    assert.equal(ranges.length, 3);
    assert.equal(ranges[0].startSeconds, 0);
    assert.equal(ranges[1].startSeconds, 20);
    assert.equal(ranges[2].startSeconds, 40);

    const normalized = normalizeAutoClipPlans(
      [
        {
          title: 'Out of bounds test',
          hookText: 'Watch this',
          startSeconds: 999,
          durationSeconds: 40,
          caption: 'Short clip',
          hashtags: ['#demo'],
          rationale: 'Highlight',
        },
      ],
      20,
      3,
      15,
    );
    assert.equal(normalized[0].startSeconds, 19);
    assert.equal(normalized[0].durationSeconds, 1);
  });
});
