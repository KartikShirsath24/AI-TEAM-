import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Express, Request, Response } from 'express';
import { getStoredClipOutput } from './clips.ts';
import {
  STATE_COOKIE_NAME,
  consumeOAuthStateRecord,
  createOAuthState,
  createPkcePair,
  deleteSessionToken,
  getRedirectUri,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from './oauthHelpers.ts';

type SocialProviderId = 'youtube' | 'x' | 'linkedin' | 'meta';

interface ProviderConfig {
  id: SocialProviderId;
  label: string;
  cookieName: string;
  callbackPath: string;
  idEnv: string;
  secretEnv: string;
  authUrl: string;
  tokenUrl: string;
  scope: string;
  usePkce?: boolean;
  extraAuthParams?: Record<string, string>;
}

const PROVIDERS: Record<SocialProviderId, ProviderConfig> = {
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    cookieName: 'shirvex_yt_session',
    callbackPath: '/auth/callback/youtube',
    idEnv: 'YOUTUBE_CLIENT_ID',
    secretEnv: 'YOUTUBE_CLIENT_SECRET',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope:
      'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload',
    extraAuthParams: {
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
    },
  },
  x: {
    id: 'x',
    label: 'X (Twitter)',
    cookieName: 'shirvex_x_session',
    callbackPath: '/auth/callback/x',
    idEnv: 'X_CLIENT_ID',
    secretEnv: 'X_CLIENT_SECRET',
    authUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    scope: 'tweet.read tweet.write users.read offline.access',
    usePkce: true,
  },
  linkedin: {
    id: 'linkedin',
    label: 'LinkedIn',
    cookieName: 'shirvex_li_session',
    callbackPath: '/auth/callback/linkedin',
    idEnv: 'LINKEDIN_CLIENT_ID',
    secretEnv: 'LINKEDIN_CLIENT_SECRET',
    authUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scope: 'openid profile w_member_social',
  },
  meta: {
    id: 'meta',
    label: 'Meta / Instagram',
    cookieName: 'shirvex_meta_session',
    callbackPath: '/auth/callback/meta',
    idEnv: 'META_APP_ID',
    secretEnv: 'META_APP_SECRET',
    authUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scope:
      'public_profile,pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish',
  },
};

const BASE_SESSION_COOKIE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

function isConfigured(cfg: ProviderConfig): boolean {
  return Boolean(process.env[cfg.idEnv] && process.env[cfg.secretEnv]);
}

function getProviderToken(req: Request, cfg: ProviderConfig): string | null {
  const sid = req.cookies?.[cfg.cookieName] as string | undefined;
  return getSessionToken(sid);
}

function requireSameOrigin(req: Request, res: Response): boolean {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return false;
  }
  return true;
}

export function registerSocialRoutes(app: Express): void {
  // Unified status endpoint for all 4 social/analytics platforms
  app.get('/api/social/status', (req, res) => {
    const out: Record<
      SocialProviderId,
      { configured: boolean; connected: boolean; callbackPath: string; label: string }
    > = {
      youtube: {
        configured: isConfigured(PROVIDERS.youtube),
        connected: Boolean(getProviderToken(req, PROVIDERS.youtube)),
        callbackPath: PROVIDERS.youtube.callbackPath,
        label: PROVIDERS.youtube.label,
      },
      x: {
        configured: isConfigured(PROVIDERS.x),
        connected: Boolean(getProviderToken(req, PROVIDERS.x)),
        callbackPath: PROVIDERS.x.callbackPath,
        label: PROVIDERS.x.label,
      },
      linkedin: {
        configured: isConfigured(PROVIDERS.linkedin),
        connected: Boolean(getProviderToken(req, PROVIDERS.linkedin)),
        callbackPath: PROVIDERS.linkedin.callbackPath,
        label: PROVIDERS.linkedin.label,
      },
      meta: {
        configured: isConfigured(PROVIDERS.meta),
        connected: Boolean(getProviderToken(req, PROVIDERS.meta)),
        callbackPath: PROVIDERS.meta.callbackPath,
        label: PROVIDERS.meta.label,
      },
    };
    res.json(out);
  });

  // Register OAuth url, callback (with & without trailing slash), and logout per provider
  for (const cfg of Object.values(PROVIDERS)) {
    const stateCookieOptions = {
      httpOnly: true,
      secure: true,
      sameSite: 'none' as const,
      path: cfg.callbackPath,
    };

    app.get(`/api/social/${cfg.id}/auth/url`, (_req, res) => {
      const clientId = process.env[cfg.idEnv];
      if (!clientId || !process.env[cfg.secretEnv]) {
        res.status(400).json({
          error: `Add ${cfg.idEnv} and ${cfg.secretEnv} in Settings > Secrets to connect ${cfg.label}.`,
        });
        return;
      }

      const pkce = cfg.usePkce ? createPkcePair() : undefined;
      const { state, nonce } = createOAuthState({
        provider: cfg.id,
        codeVerifier: pkce?.codeVerifier,
      });

      res.cookie(STATE_COOKIE_NAME, nonce, {
        ...stateCookieOptions,
        maxAge: 10 * 60 * 1000,
      });

      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: getRedirectUri(cfg.callbackPath),
        response_type: 'code',
        scope: cfg.scope,
        state,
        ...(cfg.extraAuthParams ?? {}),
      });
      if (pkce) {
        params.set('code_challenge', pkce.codeChallenge);
        params.set('code_challenge_method', 'S256');
      }

      res.json({ url: `${cfg.authUrl}?${params.toString()}` });
    });

    app.get([cfg.callbackPath, `${cfg.callbackPath}/`], async (req, res) => {
      const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
      const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
      const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
      const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

      res.clearCookie(STATE_COOKIE_NAME, stateCookieOptions);

      const stateCheck = consumeOAuthStateRecord(state, stateNonce, cfg.id);
      if (error || !code || !stateCheck.ok) {
        res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state', cfg.label, cfg.id));
        return;
      }

      try {
        const clientId = process.env[cfg.idEnv] || '';
        const clientSecret = process.env[cfg.secretEnv] || '';
        const redirectUri = getRedirectUri(cfg.callbackPath);
        const body = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
        });
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        };

        if (cfg.id === 'x') {
          const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
          headers['Authorization'] = `Basic ${basic}`;
          body.set('client_id', clientId);
          if (stateCheck.codeVerifier) body.set('code_verifier', stateCheck.codeVerifier);
        } else {
          body.set('client_id', clientId);
          body.set('client_secret', clientSecret);
        }

        const tokenResp = await fetch(cfg.tokenUrl, { method: 'POST', headers, body });
        const tokenData = (await tokenResp.json().catch(() => ({}))) as {
          access_token?: string;
          expires_in?: number;
          error?: string;
          error_description?: string;
        };

        if (!tokenResp.ok || !tokenData.access_token) {
          throw new Error(
            tokenData.error_description || tokenData.error || 'Token exchange failed',
          );
        }

        const sessionId = crypto.randomBytes(32).toString('hex');
        const ttlMs = tokenData.expires_in
          ? Math.max(60, Number(tokenData.expires_in)) * 1000
          : 7 * 24 * 60 * 60 * 1000;
        saveSessionToken(sessionId, tokenData.access_token, ttlMs);

        res.cookie(cfg.cookieName, sessionId, {
          ...BASE_SESSION_COOKIE,
          maxAge: Math.min(ttlMs, 7 * 24 * 60 * 60 * 1000),
        });
        res.type('html').send(renderOAuthCallbackHtml(true, undefined, cfg.label, cfg.id));
      } catch (err) {
        console.error(`${cfg.label} OAuth callback error:`, err);
        res
          .status(500)
          .type('html')
          .send(
            renderOAuthCallbackHtml(
              false,
              `${cfg.label} token exchange failed`,
              cfg.label,
              cfg.id,
            ),
          );
      }
    });

    app.post(`/api/social/${cfg.id}/logout`, (req, res) => {
      if (!requireSameOrigin(req, res)) return;
      const sid = req.cookies?.[cfg.cookieName] as string | undefined;
      deleteSessionToken(sid);
      res.clearCookie(cfg.cookieName, BASE_SESSION_COOKIE);
      res.json({ ok: true });
    });
  }

  // ── Live Marketing & Social Analytics (real connected accounts only) ──────
  app.get('/api/social/analytics', async (req, res) => {
    const result: {
      youtube?: {
        title: string;
        handle: string;
        subscribers: number;
        views: number;
        videos: number;
        recentVideos: Array<{ id: string; title: string; publishedAt: string; views: number }>;
      };
      x?: {
        username: string;
        name: string;
        followers: number;
        following: number;
        tweets: number;
        recentTweets: Array<{ id: string; text: string; likes: number; impressions: number }>;
      };
      linkedin?: {
        name: string;
        sub: string;
      };
      meta?: {
        pages: Array<{
          id: string;
          name: string;
          instagramUsername?: string;
          instagramFollowers?: number;
          instagramMediaCount?: number;
        }>;
      };
      errors: Record<string, string>;
    } = { errors: {} };

    const ytToken = getProviderToken(req, PROVIDERS.youtube);
    if (ytToken) {
      try {
        const chResp = await fetch(
          'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
          { headers: { Authorization: `Bearer ${ytToken}` } },
        );
        if (!chResp.ok) throw new Error(`YouTube HTTP ${chResp.status}`);
        const chData = (await chResp.json()) as {
          items?: Array<{
            snippet?: { title?: string; customUrl?: string };
            statistics?: {
              subscriberCount?: string;
              viewCount?: string;
              videoCount?: string;
            };
          }>;
        };
        const ch = chData.items?.[0];
        if (ch) {
          const searchResp = await fetch(
            'https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=5',
            { headers: { Authorization: `Bearer ${ytToken}` } },
          );
          let recentVideos: Array<{ id: string; title: string; publishedAt: string; views: number }> = [];
          if (searchResp.ok) {
            const sData = (await searchResp.json()) as {
              items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; publishedAt?: string } }>;
            };
            const ids = (sData.items ?? []).map((i) => i.id?.videoId).filter(Boolean) as string[];
            const statsMap = new Map<string, number>();
            if (ids.length > 0) {
              const vResp = await fetch(
                `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(ids.join(','))}`,
                { headers: { Authorization: `Bearer ${ytToken}` } },
              );
              if (vResp.ok) {
                const vData = (await vResp.json()) as {
                  items?: Array<{ id: string; statistics?: { viewCount?: string } }>;
                };
                for (const item of vData.items ?? []) {
                  statsMap.set(item.id, Number(item.statistics?.viewCount || 0));
                }
              }
            }
            recentVideos = (sData.items ?? [])
              .filter((i) => i.id?.videoId)
              .map((i) => {
                const id = i.id!.videoId!;
                return {
                  id,
                  title: i.snippet?.title || 'Untitled video',
                  publishedAt: i.snippet?.publishedAt || '',
                  views: statsMap.get(id) ?? 0,
                };
              });
          }

          result.youtube = {
            title: ch.snippet?.title || 'YouTube Channel',
            handle: ch.snippet?.customUrl || '',
            subscribers: Number(ch.statistics?.subscriberCount || 0),
            views: Number(ch.statistics?.viewCount || 0),
            videos: Number(ch.statistics?.videoCount || 0),
            recentVideos,
          };
        }
      } catch (err) {
        result.errors['youtube'] =
          err instanceof Error ? err.message : 'Could not fetch YouTube analytics.';
      }
    }

    const xToken = getProviderToken(req, PROVIDERS.x);
    if (xToken) {
      try {
        const meResp = await fetch(
          'https://api.twitter.com/2/users/me?user.fields=public_metrics',
          { headers: { Authorization: `Bearer ${xToken}` } },
        );
        if (!meResp.ok) throw new Error(`X HTTP ${meResp.status}`);
        const meData = (await meResp.json()) as {
          data?: {
            id: string;
            username: string;
            name: string;
            public_metrics?: {
              followers_count?: number;
              following_count?: number;
              tweet_count?: number;
            };
          };
        };
        if (meData.data) {
          let recentTweets: Array<{
            id: string;
            text: string;
            likes: number;
            impressions: number;
          }> = [];
          const tResp = await fetch(
            `https://api.twitter.com/2/users/${encodeURIComponent(meData.data.id)}/tweets?max_results=5&tweet.fields=public_metrics`,
            { headers: { Authorization: `Bearer ${xToken}` } },
          );
          if (tResp.ok) {
            const tData = (await tResp.json()) as {
              data?: Array<{
                id: string;
                text: string;
                public_metrics?: { like_count?: number; impression_count?: number };
              }>;
            };
            recentTweets = (tData.data ?? []).map((t) => ({
              id: t.id,
              text: t.text,
              likes: t.public_metrics?.like_count ?? 0,
              impressions: t.public_metrics?.impression_count ?? 0,
            }));
          }

          result.x = {
            username: meData.data.username,
            name: meData.data.name,
            followers: meData.data.public_metrics?.followers_count ?? 0,
            following: meData.data.public_metrics?.following_count ?? 0,
            tweets: meData.data.public_metrics?.tweet_count ?? 0,
            recentTweets,
          };
        }
      } catch (err) {
        result.errors['x'] = err instanceof Error ? err.message : 'Could not fetch X analytics.';
      }
    }

    const liToken = getProviderToken(req, PROVIDERS.linkedin);
    if (liToken) {
      try {
        const meResp = await fetch('https://api.linkedin.com/v2/userinfo', {
          headers: { Authorization: `Bearer ${liToken}` },
        });
        if (!meResp.ok) throw new Error(`LinkedIn HTTP ${meResp.status}`);
        const liData = (await meResp.json()) as { name?: string; sub?: string };
        result.linkedin = { name: liData.name || 'LinkedIn Member', sub: liData.sub || '' };
      } catch (err) {
        result.errors['linkedin'] =
          err instanceof Error ? err.message : 'Could not fetch LinkedIn profile.';
      }
    }

    const metaToken = getProviderToken(req, PROVIDERS.meta);
    if (metaToken) {
      try {
        const pResp = await fetch(
          `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account{id,username,followers_count,media_count}&access_token=${encodeURIComponent(metaToken)}`,
        );
        if (!pResp.ok) throw new Error(`Meta HTTP ${pResp.status}`);
        const pData = (await pResp.json()) as {
          data?: Array<{
            id: string;
            name: string;
            instagram_business_account?: {
              username?: string;
              followers_count?: number;
              media_count?: number;
            };
          }>;
        };
        result.meta = {
          pages: (pData.data ?? []).map((p) => ({
            id: p.id,
            name: p.name,
            instagramUsername: p.instagram_business_account?.username,
            instagramFollowers: p.instagram_business_account?.followers_count,
            instagramMediaCount: p.instagram_business_account?.media_count,
          })),
        };
      } catch (err) {
        result.errors['meta'] =
          err instanceof Error ? err.message : 'Could not fetch Meta/Instagram insights.';
      }
    }

    res.json(result);
  });

  // ── Direct Publish Actions (Origin-protected, explicit user-confirmed) ────
  app.post('/api/social/youtube/upload', async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const token = getProviderToken(req, PROVIDERS.youtube);
    if (!token) {
      res.status(401).json({ error: 'Connect YouTube in Integrations first.' });
      return;
    }

    const { clipId, title, description, privacyStatus } = (req.body ?? {}) as {
      clipId?: string;
      title?: string;
      description?: string;
      privacyStatus?: 'private' | 'unlisted' | 'public';
    };

    const clip = typeof clipId === 'string' ? getStoredClipOutput(clipId) : null;
    if (!clip) {
      res.status(404).json({ error: 'Rendered clip expired or not found. Render it again first.' });
      return;
    }

    const safePrivacy =
      privacyStatus === 'public' || privacyStatus === 'unlisted' ? privacyStatus : 'private';
    const metadata = {
      snippet: {
        title: (title || clip.title).trim().slice(0, 95),
        description: (description || '').trim().slice(0, 4500),
      },
      status: { privacyStatus: safePrivacy },
    };

    try {
      const videoBuffer = fs.readFileSync(clip.filePath);
      const boundary = `shirvex_yt_${crypto.randomBytes(8).toString('hex')}`;
      const metaPart = Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: video/mp4\r\n\r\n`,
        'utf8',
      );
      const endPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
      const multipartBody = Buffer.concat([metaPart, videoBuffer, endPart]);

      const ytResp = await fetch(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
            'Content-Length': String(multipartBody.length),
          },
          body: multipartBody,
        },
      );
      const ytData = (await ytResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!ytResp.ok || !ytData.id) {
        throw new Error(ytData.error?.message || `YouTube upload failed (HTTP ${ytResp.status})`);
      }

      res.json({
        ok: true,
        videoId: ytData.id,
        videoUrl: `https://www.youtube.com/watch?v=${ytData.id}`,
        privacyStatus: safePrivacy,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'YouTube upload failed.',
      });
    }
  });

  app.post('/api/social/x/post', async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const token = getProviderToken(req, PROVIDERS.x);
    if (!token) {
      res.status(401).json({ error: 'Connect X (Twitter) in Integrations first.' });
      return;
    }
    const { text } = (req.body ?? {}) as { text?: string };
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean || clean.length > 280) {
      res.status(400).json({ error: 'Post text must be between 1 and 280 characters.' });
      return;
    }
    try {
      const resp = await fetch('https://api.twitter.com/2/tweets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: clean }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        data?: { id?: string };
        detail?: string;
        title?: string;
      };
      if (!resp.ok || !data.data?.id) {
        throw new Error(data.detail || data.title || `X post failed (HTTP ${resp.status})`);
      }
      res.json({
        ok: true,
        tweetId: data.data.id,
        url: `https://x.com/i/web/status/${data.data.id}`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'X post failed.' });
    }
  });

  app.post('/api/social/linkedin/post', async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const token = getProviderToken(req, PROVIDERS.linkedin);
    if (!token) {
      res.status(401).json({ error: 'Connect LinkedIn in Integrations first.' });
      return;
    }
    const { text } = (req.body ?? {}) as { text?: string };
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean || clean.length > 2800) {
      res.status(400).json({ error: 'LinkedIn post text must be between 1 and 2800 characters.' });
      return;
    }
    try {
      const meResp = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!meResp.ok) throw new Error('LinkedIn session expired. Please reconnect.');
      const me = (await meResp.json()) as { sub?: string };
      if (!me.sub) throw new Error('Unable to resolve LinkedIn author ID.');

      const postResp = await fetch('https://api.linkedin.com/v2/ugcPosts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0',
        },
        body: JSON.stringify({
          author: `urn:li:person:${me.sub}`,
          lifecycleState: 'PUBLISHED',
          specificContent: {
            'com.linkedin.ugc.ShareContent': {
              shareCommentary: { text: clean },
              shareMediaCategory: 'NONE',
            },
          },
          visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
        }),
      });
      if (!postResp.ok) {
        const errText = await postResp.text();
        throw new Error(`LinkedIn publish failed (HTTP ${postResp.status}): ${errText.slice(0, 140)}`);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'LinkedIn post failed.',
      });
    }
  });
}
