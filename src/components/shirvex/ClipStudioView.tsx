import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Clapperboard,
  Copy,
  Download,
  FolderOpen,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  Youtube,
} from 'lucide-react';
import {
  downloadDriveFileBlob,
  listDriveVideos,
  uploadBinaryFileToDrive,
  type DriveFileSummary,
} from '../../lib/workspaceApi';
import {
  formatFileSize,
  formatTimecode,
  MAX_CLIP_SECONDS,
  MAX_HOOK_LENGTH,
  type ClipAspectRatio,
} from '../../utils/clipLogic';
import { ConfirmModal } from '../ConfirmModal';
import { GoogleSignInButton } from '../GoogleSignInButton';

interface ClipStudioViewProps {
  workspaceToken: string | null;
  onConnectGoogle: () => Promise<void>;
  onQueueApproval: (draft: {
    title: string;
    description: string;
    aspectRatio: ClipAspectRatio;
    durationSeconds: number;
    caption: string;
  }) => void;
}

interface ClipCapabilities {
  ffmpegAvailable: boolean;
  hookOverlayAvailable: boolean;
  maxUploadMb: number;
  maxClipSeconds: number;
}

interface ClipSourceMeta {
  sourceId: string;
  filename: string;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  sizeBytes: number;
  streamUrl: string;
}

interface RenderedClip {
  clipId: string;
  title: string;
  filename: string;
  aspectRatio: ClipAspectRatio;
  startSeconds: number;
  durationSeconds: number;
  hookText: string;
  sizeBytes: number;
  createdAt: string;
  streamUrl: string;
  downloadUrl: string;
  caption?: string;
  hashtags?: string[];
  driveLink?: string;
  youtubeUrl?: string;
  approvalQueued?: boolean;
}

interface ClipIdea {
  title: string;
  hookText: string;
  startSeconds: number;
  durationSeconds: number;
  caption: string;
  hashtags: string[];
  rationale: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string;
  confirmLabel: string;
  action: () => Promise<void>;
}

const ASPECT_OPTIONS: Array<{
  value: ClipAspectRatio;
  label: string;
  hint: string;
}> = [
  { value: '9:16', label: '9:16 Vertical', hint: '1080x1920 Shorts / Reels / TikTok' },
  { value: '1:1', label: '1:1 Square', hint: '1080x1080 Feed post' },
  { value: '16:9', label: '16:9 Landscape', hint: '1280px wide YouTube' },
];

export function ClipStudioView({
  workspaceToken,
  onConnectGoogle,
  onQueueApproval,
}: ClipStudioViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [capabilities, setCapabilities] = useState<ClipCapabilities | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [source, setSource] = useState<ClipSourceMeta | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  const [driveVideos, setDriveVideos] = useState<DriveFileSummary[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [showDrivePicker, setShowDrivePicker] = useState(false);

  const [clipTitle, setClipTitle] = useState('');
  const [startSeconds, setStartSeconds] = useState('0');
  const [durationSeconds, setDurationSeconds] = useState('15');
  const [aspectRatio, setAspectRatio] = useState<ClipAspectRatio>('9:16');
  const [hookText, setHookText] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [hashtagsDraft, setHashtagsDraft] = useState<string[]>([]);
  const [rendering, setRendering] = useState(false);

  const [brief, setBrief] = useState('');
  const [notes, setNotes] = useState('');
  const [targetPlatform, setTargetPlatform] = useState('YouTube Shorts / Reels / TikTok');
  const [suggesting, setSuggesting] = useState(false);
  const [ideas, setIdeas] = useState<ClipIdea[]>([]);

  const [clips, setClips] = useState<RenderedClip[]>([]);
  const [youtubeConnected, setYoutubeConnected] = useState(false);
  const [autoClipCount, setAutoClipCount] = useState('3');
  const [autoClipSeconds, setAutoClipSeconds] = useState('15');
  const [autoSaveDrive, setAutoSaveDrive] = useState(false);
  const [autoQueueApproval, setAutoQueueApproval] = useState(true);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoStatus, setAutoStatus] = useState<{
    step: number;
    totalSteps: number;
    label: string;
  } | null>(null);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    void fetch('/api/clips/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ClipCapabilities | null) => {
        if (data) setCapabilities(data);
      })
      .catch(() => {
        setCapabilities({
          ffmpegAvailable: false,
          hookOverlayAvailable: false,
          maxUploadMb: 80,
          maxClipSeconds: MAX_CLIP_SECONDS,
        });
      });
    void fetch('/api/social/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { youtube?: { connected?: boolean } } | null) => {
        setYoutubeConnected(Boolean(data?.youtube?.connected));
      })
      .catch(() => undefined);
  }, []);

  const uploadRawVideo = async (blob: Blob, filename: string) => {
    setUploading(true);
    setNotice(null);
    try {
      const maxBytes = (capabilities?.maxUploadMb ?? 80) * 1024 * 1024;
      if (blob.size > maxBytes) {
        throw new Error(`Video exceeds the ${capabilities?.maxUploadMb ?? 80} MB upload limit.`);
      }
      const res = await fetch('/api/clips/upload', {
        method: 'POST',
        headers: {
          'Content-Type': blob.type || 'video/mp4',
          'X-Filename': encodeURIComponent(filename),
        },
        body: blob,
      });
      const data = (await res.json()) as ClipSourceMeta & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Video upload failed.');
      }
      setSource(data);
      setStartSeconds('0');
      const suggestedDur = Math.max(1, Math.min(15, Math.floor(data.durationSeconds || 15)));
      setDurationSeconds(String(suggestedDur));
      setClipTitle(filename.replace(/\.[^.]+$/, '').slice(0, 60));
      setCurrentTime(0);
      setNotice({
        kind: 'ok',
        text: `Loaded "${data.filename}" (${formatTimecode(data.durationSeconds)}, ${data.width}x${data.height}).`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload video.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!rightsConfirmed) {
      setNotice({
        kind: 'error',
        text: 'Confirm that you have permission to clip this video before uploading.',
      });
      return;
    }
    await uploadRawVideo(file, file.name);
  };

  const handleOpenDrivePicker = async () => {
    if (!workspaceToken) return;
    if (!rightsConfirmed) {
      setNotice({
        kind: 'error',
        text: 'Confirm that you have permission to clip this video before importing.',
      });
      return;
    }
    setShowDrivePicker(true);
    setLoadingDrive(true);
    setNotice(null);
    try {
      const files = await listDriveVideos(workspaceToken);
      setDriveVideos(files);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not list videos from Google Drive.',
      });
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleImportDriveVideo = async (file: DriveFileSummary) => {
    if (!workspaceToken) return;
    setShowDrivePicker(false);
    setUploading(true);
    setNotice(null);
    try {
      const blob = await downloadDriveFileBlob(workspaceToken, file.id);
      await uploadRawVideo(blob, file.name);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to download video from Google Drive.',
      });
      setUploading(false);
    }
  };

  const handleRemoveSource = async () => {
    if (!source) return;
    const id = source.sourceId;
    setSource(null);
    setCurrentTime(0);
    await fetch(`/api/clips/sources/${id}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const handleSetStartFromPlayer = () => {
    const t = Math.max(0, Number((videoRef.current?.currentTime ?? 0).toFixed(1)));
    setStartSeconds(String(t));
  };

  const handleSetEndFromPlayer = () => {
    const end = videoRef.current?.currentTime ?? 0;
    const start = Math.max(0, Number(startSeconds) || 0);
    if (end <= start) {
      setNotice({ kind: 'error', text: 'Move the video player past the start time first.' });
      return;
    }
    const dur = Math.min(MAX_CLIP_SECONDS, Number((end - start).toFixed(1)));
    setDurationSeconds(String(dur));
    setNotice(null);
  };

  const handleSuggestIdeas = async (e: FormEvent) => {
    e.preventDefault();
    if (!brief.trim()) return;
    setSuggesting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/clips/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brief: brief.trim(),
          notes: notes.trim(),
          videoDurationSeconds: source?.durationSeconds ?? 60,
          targetPlatform,
        }),
      });
      const data = (await res.json()) as { ideas?: ClipIdea[]; error?: string };
      if (!res.ok || !data.ideas) {
        throw new Error(data.error || 'Could not generate clip ideas.');
      }
      setIdeas(data.ideas);
      setNotice({
        kind: 'ok',
        text: `Generated ${data.ideas.length} clip concept(s). Load any idea into the trimmer below.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to suggest clip ideas.',
      });
    } finally {
      setSuggesting(false);
    }
  };

  const handleApplyIdea = (idea: ClipIdea) => {
    setClipTitle(idea.title);
    setStartSeconds(String(idea.startSeconds));
    setDurationSeconds(String(idea.durationSeconds));
    setHookText(idea.hookText);
    setCaptionDraft(idea.caption);
    setHashtagsDraft(idea.hashtags);
    if (videoRef.current && source) {
      videoRef.current.currentTime = Math.min(idea.startSeconds, source.durationSeconds);
    }
    setNotice({ kind: 'ok', text: `Loaded "${idea.title}" into the trimmer.` });
  };

  const handleRenderClip = async (e: FormEvent) => {
    e.preventDefault();
    if (!source) {
      setNotice({ kind: 'error', text: 'Upload or import a source video first.' });
      return;
    }
    setRendering(true);
    setNotice(null);
    try {
      const res = await fetch('/api/clips/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: source.sourceId,
          startSeconds: Number(startSeconds),
          durationSeconds: Number(durationSeconds),
          aspectRatio,
          hookText,
          title: clipTitle.trim() || 'SHIRVEX Clip',
        }),
      });
      const data = (await res.json()) as Omit<RenderedClip, 'caption' | 'hashtags'> & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Clip rendering failed.');
      }
      const nextClip: RenderedClip = {
        ...data,
        caption: captionDraft.trim() || undefined,
        hashtags: hashtagsDraft.length > 0 ? hashtagsDraft : undefined,
      };
      setClips((prev) => [nextClip, ...prev]);
      setNotice({
        kind: 'ok',
        text: `Rendered "${nextClip.title}" (${nextClip.aspectRatio}, ${formatFileSize(nextClip.sizeBytes)}).`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to render clip.',
      });
    } finally {
      setRendering(false);
    }
  };

  const requestSaveClipToDrive = (clip: RenderedClip) => {
    if (!workspaceToken) return;
    setConfirmState({
      title: 'Save MP4 clip to Google Drive?',
      description: 'Uploads this rendered video clip directly to your Google Drive.',
      details: `File: ${clip.filename}\nFormat: ${clip.aspectRatio} · ${clip.durationSeconds}s\nSize: ${formatFileSize(clip.sizeBytes)}`,
      confirmLabel: 'Upload to Drive',
      action: async () => {
        const res = await fetch(clip.streamUrl);
        if (!res.ok) throw new Error('Rendered clip expired on the server. Render it again.');
        const blob = await res.blob();
        const uploaded = await uploadBinaryFileToDrive(workspaceToken, {
          name: clip.filename,
          mimeType: 'video/mp4',
          blob,
        });
        setClips((prev) =>
          prev.map((c) =>
            c.clipId === clip.clipId ? { ...c, driveLink: uploaded.webViewLink } : c,
          ),
        );
        setNotice({ kind: 'ok', text: `Uploaded "${clip.filename}" to Google Drive.` });
      },
    });
  };

  const requestUploadClipToYouTube = (clip: RenderedClip) => {
    const desc = [clip.caption || '', (clip.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
    setConfirmState({
      title: 'Upload clip to YouTube (Private)?',
      description:
        'Uploads this rendered MP4 directly to your connected YouTube channel as a Private video so you can review it before making it public.',
      details: `Title: ${clip.title}\nFile: ${clip.filename} (${formatFileSize(clip.sizeBytes)})`,
      confirmLabel: 'Upload Private Video',
      action: async () => {
        const res = await fetch('/api/social/youtube/upload', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clipId: clip.clipId,
            title: clip.title,
            description: desc,
            privacyStatus: 'private',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          videoUrl?: string;
          error?: string;
        };
        if (!res.ok || !data.videoUrl) {
          throw new Error(data.error || 'YouTube upload failed.');
        }
        setClips((prev) =>
          prev.map((c) =>
            c.clipId === clip.clipId ? { ...c, youtubeUrl: data.videoUrl } : c,
          ),
        );
        setNotice({
          kind: 'ok',
          text: `Uploaded "${clip.title}" to YouTube (Private): ${data.videoUrl}`,
        });
      },
    });
  };

  const handleCopyCaption = async (clip: RenderedClip) => {
    const parts = [
      clip.caption || clip.title,
      clip.hashtags && clip.hashtags.length > 0 ? clip.hashtags.join(' ') : '',
    ].filter(Boolean);
    await navigator.clipboard.writeText(parts.join('\n\n'));
    setCopiedClipId(clip.clipId);
    window.setTimeout(() => setCopiedClipId(null), 1800);
  };

  const handleQueueApproval = (clip: RenderedClip) => {
    onQueueApproval({
      title: clip.title,
      description: `Rendered ${clip.aspectRatio} MP4 clip (${clip.durationSeconds}s, ${formatFileSize(clip.sizeBytes)})${clip.driveLink ? ' — saved to Google Drive' : ''}. Ready for Founder review before manual publishing.`,
      aspectRatio: clip.aspectRatio,
      durationSeconds: clip.durationSeconds,
      caption: [clip.caption || '', (clip.hashtags || []).join(' ')].filter(Boolean).join('\n'),
    });
    setClips((prev) =>
      prev.map((c) => (c.clipId === clip.clipId ? { ...c, approvalQueued: true } : c)),
    );
    setNotice({
      kind: 'ok',
      text: `Queued "${clip.title}" in Approvals & Rules for publishing sign-off.`,
    });
  };

  const handleDeleteClip = async (clipId: string) => {
    setClips((prev) => prev.filter((c) => c.clipId !== clipId));
    await fetch(`/api/clips/outputs/${clipId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const executeAutoClip = async (uploadToDrive: boolean) => {
    if (!source) {
      setNotice({ kind: 'error', text: 'Upload or import a source video first.' });
      return;
    }
    const desiredCount = Math.max(1, Math.min(4, Number(autoClipCount) || 3));
    const desiredLen = Math.max(
      3,
      Math.min(capabilities?.maxClipSeconds ?? MAX_CLIP_SECONDS, Number(autoClipSeconds) || 15),
    );
    const totalSteps = 1 + desiredCount + (uploadToDrive ? desiredCount : 0);

    setAutoRunning(true);
    setNotice(null);
    setAutoStatus({
      step: 1,
      totalSteps,
      label: 'Detecting scene cuts & planning clip moments...',
    });

    try {
      const planRes = await fetch('/api/clips/auto-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: source.sourceId,
          brief: brief.trim(),
          notes: notes.trim(),
          targetPlatform,
          clipCount: desiredCount,
          targetClipSeconds: desiredLen,
        }),
      });
      const planData = (await planRes.json()) as {
        mode?: 'ai_guided' | 'scene_sliced';
        sceneCuts?: number[];
        plans?: ClipIdea[];
        error?: string;
      };
      if (!planRes.ok || !planData.plans || planData.plans.length === 0) {
        throw new Error(planData.error || 'Could not plan automatic clips.');
      }

      const plans = planData.plans;
      setIdeas(plans);
      const renderedBatch: RenderedClip[] = [];
      let completedSteps = 1;

      for (let i = 0; i < plans.length; i += 1) {
        const plan = plans[i];
        setAutoStatus({
          step: completedSteps + 1,
          totalSteps: 1 + plans.length + (uploadToDrive ? plans.length : 0),
          label: `Rendering clip ${i + 1} of ${plans.length}: ${plan.title}`,
        });

        const renderRes = await fetch('/api/clips/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceId: source.sourceId,
            startSeconds: plan.startSeconds,
            durationSeconds: plan.durationSeconds,
            aspectRatio,
            hookText: plan.hookText,
            title: plan.title,
          }),
        });
        const rendered = (await renderRes.json()) as Omit<RenderedClip, 'caption' | 'hashtags'> & {
          error?: string;
        };
        if (!renderRes.ok) {
          throw new Error(rendered.error || `Failed rendering clip ${i + 1}.`);
        }
        completedSteps += 1;

        let driveLink: string | undefined;
        if (uploadToDrive && workspaceToken) {
          setAutoStatus({
            step: completedSteps + 1,
            totalSteps: 1 + plans.length + plans.length,
            label: `Saving clip ${i + 1} of ${plans.length} to Google Drive...`,
          });
          const blobRes = await fetch(rendered.streamUrl);
          if (blobRes.ok) {
            const blob = await blobRes.blob();
            const uploaded = await uploadBinaryFileToDrive(workspaceToken, {
              name: rendered.filename,
              mimeType: 'video/mp4',
              blob,
            });
            driveLink = uploaded.webViewLink;
          }
          completedSteps += 1;
        }

        const clipRecord: RenderedClip = {
          ...rendered,
          caption: plan.caption || undefined,
          hashtags: plan.hashtags.length > 0 ? plan.hashtags : undefined,
          driveLink,
          approvalQueued: autoQueueApproval,
        };
        renderedBatch.push(clipRecord);

        if (autoQueueApproval) {
          onQueueApproval({
            title: clipRecord.title,
            description: `Auto-clipped ${clipRecord.aspectRatio} MP4 (${clipRecord.durationSeconds}s, ${formatFileSize(clipRecord.sizeBytes)})${driveLink ? ' — saved to Google Drive' : ''}. Ready for Founder review before manual publishing.`,
            aspectRatio: clipRecord.aspectRatio,
            durationSeconds: clipRecord.durationSeconds,
            caption: [clipRecord.caption || '', (clipRecord.hashtags || []).join(' ')]
              .filter(Boolean)
              .join('\n'),
          });
        }
      }

      setClips((prev) => [...renderedBatch.reverse(), ...prev]);
      const modeLabel =
        planData.mode === 'ai_guided'
          ? 'AI-planned'
          : (planData.sceneCuts?.length ?? 0) > 0
            ? 'scene-cut sliced'
            : 'evenly sliced';
      setNotice({
        kind: 'ok',
        text: `Auto-Clip complete: rendered ${renderedBatch.length} MP4 clip(s) (${modeLabel})${uploadToDrive ? ', uploaded to Google Drive' : ''}${autoQueueApproval ? ', and queued in Approvals & Rules' : ''}.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Auto-Clip pipeline failed.',
      });
    } finally {
      setAutoRunning(false);
      setAutoStatus(null);
    }
  };

  const handleStartAutoClip = () => {
    if (!source) {
      setNotice({ kind: 'error', text: 'Upload or import a source video first.' });
      return;
    }
    if (autoSaveDrive && workspaceToken) {
      setConfirmState({
        title: `Auto-clip & upload ${autoClipCount} MP4(s) to Google Drive?`,
        description:
          'SHIRVEX will plan clip moments, render the MP4 clips with FFmpeg, and upload each finished clip directly to your Google Drive.',
        details: `Source: ${source.filename}\nClips: ${autoClipCount} × ~${autoClipSeconds}s (${aspectRatio})\nQueue Approvals: ${autoQueueApproval ? 'Yes' : 'No'}`,
        confirmLabel: 'Run Auto-Clip & Upload',
        action: async () => {
          await executeAutoClip(true);
        },
      });
      return;
    }
    void executeAutoClip(false);
  };

  const runConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Honest Capability Scope */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Clapperboard className="w-4 h-4 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">Video Clip Studio</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600 max-w-2xl">
              Upload a licensed source video (or import from Google Drive), trim and crop to vertical 9:16, square 1:1, or 16:9 with optional burned-in hook text, download the MP4, or save straight to Google Drive.
            </p>
          </div>
          <div className="text-[11px] text-slate-500 sm:text-right shrink-0">
            <div>
              FFmpeg:{' '}
              <span className={capabilities?.ffmpegAvailable ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                {capabilities === null ? 'Checking...' : capabilities.ffmpegAvailable ? 'Ready' : 'Unavailable'}
              </span>
            </div>
            <div>
              Max {capabilities?.maxUploadMb ?? 80} MB · up to {capabilities?.maxClipSeconds ?? MAX_CLIP_SECONDS}s per clip
            </div>
          </div>
        </div>
        <p className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
          Connect YouTube, X, LinkedIn, and Meta inside Integrations to view live analytics and publish updates. Direct MP4 uploads from Clip Studio go to YouTube as Private drafts after your confirmation.
        </p>
      </section>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            notice.kind === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* One-Click Auto-Clip Pipeline */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-slate-800" />
              <h3 className="text-sm font-semibold text-slate-900">
                Auto-Clip Pipeline (One Click)
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Let SHIRVEX detect scene transitions, plan hooks and captions, render all MP4 clips automatically with FFmpeg, and optionally save to Drive and queue for approval.
            </p>
          </div>
          <button
            type="button"
            disabled={autoRunning || rendering || !source || capabilities?.ffmpegAvailable === false}
            onClick={handleStartAutoClip}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            {autoRunning ? 'Running Auto-Clip...' : 'Auto-Clip This Video'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 items-end">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Clips to generate
            </label>
            <select
              value={autoClipCount}
              onChange={(e) => setAutoClipCount(e.target.value)}
              disabled={autoRunning}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="1">1 clip</option>
              <option value="2">2 clips</option>
              <option value="3">3 clips</option>
              <option value="4">4 clips</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Target length each
            </label>
            <select
              value={autoClipSeconds}
              onChange={(e) => setAutoClipSeconds(e.target.value)}
              disabled={autoRunning}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="10">10 seconds</option>
              <option value="15">15 seconds</option>
              <option value="30">30 seconds</option>
              <option value="45">45 seconds</option>
            </select>
          </div>
          <label className="h-9 flex items-center gap-2 text-xs text-slate-700 border border-slate-200 rounded-lg px-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoQueueApproval}
              onChange={(e) => setAutoQueueApproval(e.target.checked)}
              disabled={autoRunning}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
            />
            <span>Auto-queue for approval</span>
          </label>
          <label
            className={`h-9 flex items-center gap-2 text-xs border border-slate-200 rounded-lg px-3 ${
              workspaceToken ? 'text-slate-700 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              checked={Boolean(workspaceToken && autoSaveDrive)}
              disabled={!workspaceToken || autoRunning}
              onChange={(e) => setAutoSaveDrive(e.target.checked)}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
            />
            <span>{workspaceToken ? 'Auto-save to Drive' : 'Connect Drive to auto-save'}</span>
          </label>
        </div>

        {autoStatus && (
          <div className="space-y-1.5 pt-2">
            <div className="flex items-center justify-between text-xs text-slate-700">
              <span>{autoStatus.label}</span>
              <span className="text-slate-500">
                Step {autoStatus.step}/{autoStatus.totalSteps}
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-900 transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((autoStatus.step / autoStatus.totalSteps) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Source Intake + Trimmer */}
        <div className="xl:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">1. Source Video</h3>
              {source && (
                <button
                  type="button"
                  onClick={() => void handleRemoveSource()}
                  className="text-xs text-slate-500 hover:text-red-700 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Replace video
                </button>
              )}
            </div>

            {!source ? (
              <div className="space-y-4">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rightsConfirmed}
                    onChange={(e) => setRightsConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  <span>
                    I own this video or have explicit creator/campaign permission to clip and repost it.
                  </span>
                </label>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/*"
                    onChange={(e) => void handleFileChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      if (!rightsConfirmed) {
                        setNotice({
                          kind: 'error',
                          text: 'Confirm that you have permission to clip this video before uploading.',
                        });
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4" />
                    {uploading ? 'Uploading & inspecting...' : 'Upload Video (MP4 / MOV / WebM)'}
                  </button>

                  {workspaceToken ? (
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => void handleOpenDrivePicker()}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                    >
                      <FolderOpen className="w-4 h-4" />
                      Import from Google Drive
                    </button>
                  ) : (
                    <div className="flex items-center justify-center">
                      <GoogleSignInButton onClick={() => void onConnectGoogle()} label="Connect Drive" />
                    </div>
                  )}
                </div>

                {showDrivePicker && (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50/50">
                    <div className="px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-700">
                      <span>Videos in your Google Drive</span>
                      <button
                        type="button"
                        onClick={() => setShowDrivePicker(false)}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        Close
                      </button>
                    </div>
                    {loadingDrive ? (
                      <div className="px-3.5 py-5 text-xs text-slate-500 text-center">
                        Loading Drive videos...
                      </div>
                    ) : driveVideos.length === 0 ? (
                      <div className="px-3.5 py-5 text-xs text-slate-500 text-center">
                        No video files accessible to SHIRVEX in Drive yet. Upload a local video file or save clips here first.
                      </div>
                    ) : (
                      driveVideos.map((file) => (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => void handleImportDriveVideo(file)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-slate-800 truncate pr-3">{file.name}</span>
                          <span className="text-slate-500 shrink-0">Import</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
                  <video
                    ref={videoRef}
                    src={source.streamUrl}
                    controls
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    className="w-full max-h-[340px] object-contain mx-auto"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div>
                    <span className="font-medium text-slate-900">{source.filename}</span> ·{' '}
                    {formatTimecode(source.durationSeconds)} · {source.width}x{source.height} ·{' '}
                    {source.hasAudio ? 'Audio' : 'No audio'} · {formatFileSize(source.sizeBytes)}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Playhead {formatTimecode(currentTime)}</span>
                    <button
                      type="button"
                      onClick={handleSetStartFromPlayer}
                      className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-medium"
                    >
                      Set Start
                    </button>
                    <button
                      type="button"
                      onClick={handleSetEndFromPlayer}
                      className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-medium"
                    >
                      Set End
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Trimmer & Render Controls */}
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">2. Trim, Crop &amp; Render</h3>
            <form onSubmit={(e) => void handleRenderClip(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Clip title
                  </label>
                  <input
                    type="text"
                    value={clipTitle}
                    onChange={(e) => setClipTitle(e.target.value)}
                    placeholder="e.g., Founder Pricing Breakdown Hook"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Start (seconds)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={startSeconds}
                    onChange={(e) => setStartSeconds(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Duration (seconds)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={capabilities?.maxClipSeconds ?? MAX_CLIP_SECONDS}
                    step="0.5"
                    value={durationSeconds}
                    onChange={(e) => setDurationSeconds(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Range preview
                  </label>
                  <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700">
                    {formatTimecode(Number(startSeconds) || 0)} –{' '}
                    {formatTimecode((Number(startSeconds) || 0) + (Number(durationSeconds) || 0))}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">Output aspect ratio</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {ASPECT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAspectRatio(opt.value)}
                      className={`px-3 py-2 rounded-lg border text-left transition ${
                        aspectRatio === opt.value
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-medium">{opt.label}</div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          aspectRatio === opt.value ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.hint}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Optional top hook banner ({hookText.length}/{MAX_HOOK_LENGTH})
                </label>
                <input
                  type="text"
                  maxLength={MAX_HOOK_LENGTH}
                  value={hookText}
                  onChange={(e) => setHookText(e.target.value)}
                  placeholder="Burned onto the top of the video clip (leave blank for clean crop)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>

              <button
                type="submit"
                disabled={rendering || !source || capabilities?.ffmpegAvailable === false}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                <Scissors className="w-4 h-4" />
                {rendering ? 'Rendering MP4 clip with FFmpeg...' : 'Render MP4 Clip'}
              </button>
            </form>
          </section>
        </div>

        {/* Right: AI Clip Strategist */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">AI Clip Strategist</h3>
            </div>
            <p className="text-xs text-slate-500">
              Give the Marketing Agent your campaign brief or rough transcript notes to draft hooks, suggested timestamps, captions, and hashtags.
            </p>
            <form onSubmit={(e) => void handleSuggestIdeas(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target platform
                </label>
                <select
                  value={targetPlatform}
                  onChange={(e) => setTargetPlatform(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
                >
                  <option>YouTube Shorts / Reels / TikTok</option>
                  <option>YouTube Shorts</option>
                  <option>Instagram Reels</option>
                  <option>TikTok</option>
                  <option>LinkedIn / X Video</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Campaign or video brief
                </label>
                <textarea
                  rows={2}
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  placeholder="e.g., Content reward campaign for a 3D civil engineering demo showcasing time saved on bridge modeling."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Transcript notes or key timestamps (optional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Paste rough timestamps or talking points so suggestions stay tightly grounded."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>
              <button
                type="submit"
                disabled={suggesting || !brief.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-900 text-slate-900 bg-white hover:bg-slate-50 text-xs font-medium disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {suggesting ? 'Drafting clip concepts...' : 'Suggest Clip Ideas'}
              </button>
            </form>

            {ideas.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                {ideas.map((idea, idx) => (
                  <div
                    key={`${idea.title}-${idx}`}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-900">{idea.title}</div>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {formatTimecode(idea.startSeconds)} · {idea.durationSeconds}s
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">Hook: {idea.hookText}</p>
                    <p className="text-[11px] text-slate-500">{idea.rationale}</p>
                    <button
                      type="button"
                      onClick={() => handleApplyIdea(idea)}
                      className="mt-1 text-xs font-medium text-blue-700 hover:text-blue-900"
                    >
                      Load into Trimmer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Rendered Clips Output Queue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">
            3. Rendered Clips ({clips.length})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Temporary files expire from the server after ~45 minutes. Download MP4s or save them to Google Drive to keep permanently.
          </p>
        </div>

        {clips.length === 0 ? (
          <div className="py-10 px-6 text-center">
            <p className="text-xs font-medium text-slate-700">No rendered clips yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a source video above and click Render MP4 Clip to generate your first export.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {clips.map((clip) => (
              <div
                key={clip.clipId}
                className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
              >
                <div className="lg:col-span-4 rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
                  <video
                    src={clip.streamUrl}
                    controls
                    className="w-full max-h-[260px] object-contain mx-auto"
                  />
                </div>
                <div className="lg:col-span-8 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">{clip.title}</h4>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {clip.filename} · {clip.aspectRatio} · {formatTimecode(clip.startSeconds)} for{' '}
                        {clip.durationSeconds}s · {formatFileSize(clip.sizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteClip(clip.clipId)}
                      className="text-xs text-slate-400 hover:text-red-600"
                      aria-label={`Delete ${clip.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {clip.hookText && (
                    <p className="text-xs text-slate-700">
                      <span className="font-medium">Hook overlay:</span> {clip.hookText}
                    </p>
                  )}

                  {clip.caption && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap">
                      {clip.caption}
                      {clip.hashtags && clip.hashtags.length > 0 && (
                        <div className="mt-1.5 text-slate-500">{clip.hashtags.join(' ')}</div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <a
                      href={clip.downloadUrl}
                      download={clip.filename}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download MP4
                    </a>

                    {workspaceToken && (
                      <button
                        type="button"
                        onClick={() => requestSaveClipToDrive(clip)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        {clip.driveLink ? 'Saved to Drive' : 'Save to Google Drive'}
                      </button>
                    )}

                    {youtubeConnected && (
                      clip.youtubeUrl ? (
                        <a
                          href={clip.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-medium hover:bg-emerald-100"
                        >
                          <Youtube className="w-3.5 h-3.5" />
                          Open on YouTube
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => requestUploadClipToYouTube(clip)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50"
                        >
                          <Youtube className="w-3.5 h-3.5" />
                          Upload to YouTube
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyCaption(clip)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50"
                    >
                      {copiedClipId === clip.clipId ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedClipId === clip.clipId ? 'Copied' : 'Copy Caption'}
                    </button>

                    <button
                      type="button"
                      disabled={clip.approvalQueued}
                      onClick={() => handleQueueApproval(clip)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-60"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {clip.approvalQueued ? 'Approval Queued' : 'Queue Publishing Approval'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        busy={confirmBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void runConfirmedAction()}
      />
    </div>
  );
}
