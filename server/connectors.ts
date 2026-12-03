import { WorkspaceApiError } from './workspace.ts';

export const YOUTUBE_UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
export const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export interface YoutubeSessionData {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  grantedScopes: string[];
  channel: {
    id: string;
    title: string;
    customUrl?: string;
    thumbnailUrl?: string;
    subscriberCount?: string;
    videoCount?: string;
  } | null;
  createdAt: number;
}

export const REQUIRED_FACEBOOK_PERMISSIONS = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'pages_manage_metadata',
] as const;

export interface FacebookSessionData {
  accessToken: string;
  userId: string;
  userName: string;
  pages: Array<{
    id: string;
    name: string;
    category?: string;
    accessToken: string;
  }>;
  grantedPermissions?: string[];
  missingPermissions?: string[];
  createdAt: number;
}

export const LINKEDIN_SCOPES = ['openid', 'profile', 'email', 'w_member_social'];

export interface LinkedinSessionData {
  accessToken: string;
  expiresAt: number;
  grantedScopes: string[];
  userId: string;
  authorUrn: string;
  name: string;
  email?: string;
  pictureUrl?: string;
  createdAt: number;
}

export function extractYoutubeVideoId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return id || null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
      if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
    }
  } catch {
    return null;
  }
  return null;
}

export async function getYoutubeVideoInfo(urlOrId: string) {
  const videoId = extractYoutubeVideoId(urlOrId);
  const canonicalUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : urlOrId.trim();

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const oembedRes = await fetch(oembedUrl);

  if (!oembedRes.ok) {
    throw new Error(`Could not fetch YouTube video metadata (${oembedRes.status}).`);
  }

  const meta = (await oembedRes.json()) as {
    title?: string;
    author_name?: string;
    author_url?: string;
    thumbnail_url?: string;
    provider_name?: string;
  };

  let descriptionSnippet = '';
  try {
    const pageRes = await fetch(canonicalUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; KonektBot/1.0; +https://example.com)',
        'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
      },
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const descMatch = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
      if (descMatch && descMatch[1]) {
        descriptionSnippet = JSON.parse(`"${descMatch[1]}"`) as string;
      }
    }
  } catch {
    // Non-fatal: oEmbed metadata is already available
  }

  return {
    videoId,
    url: canonicalUrl,
    title: meta.title || 'YouTube Video',
    channelName: meta.author_name || 'Unknown Channel',
    channelUrl: meta.author_url || '',
    thumbnailUrl: meta.thumbnail_url || '',
    description: descriptionSnippet.slice(0, 3500),
  };
}

export function getYoutubeRedirectUri(appUrl?: string): string {
  const base = (appUrl || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/auth/youtube/callback`;
}

export function isYoutubeConfigured(): boolean {
  return Boolean(
    (process.env.YOUTUBE_CLIENT_ID || '').trim() &&
      (process.env.YOUTUBE_CLIENT_SECRET || '').trim()
  );
}

export function buildYoutubeAuthUrl(
  state: string,
  appUrlOrRedirectUri?: string,
  loginHint?: string
): string {
  const clientId = (process.env.YOUTUBE_CLIENT_ID || '').trim();
  if (!clientId) {
    throw new Error('YOUTUBE_CLIENT_ID is not configured.');
  }

  const redirectUri =
    appUrlOrRedirectUri && appUrlOrRedirectUri.includes('/auth/youtube/callback')
      ? appUrlOrRedirectUri
      : getYoutubeRedirectUri(appUrlOrRedirectUri);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `${YOUTUBE_UPLOAD_SCOPE} ${YOUTUBE_READONLY_SCOPE}`,
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
  });

  if (loginHint && loginHint.trim()) {
    params.set('login_hint', loginHint.trim());
  }

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function getMyYoutubeChannel(accessToken: string) {
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: { default?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        videoCount?: string;
      };
    }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new WorkspaceApiError(
      data.error?.message || `YouTube channel API error (${res.status})`,
      res.status
    );
  }

  const ch = data.items?.[0];
  if (!ch) {
    return {
      hasChannel: false,
      message:
        'No YouTube channel found on this Google account. Create a YouTube channel first at youtube.com.',
    };
  }

  return {
    hasChannel: true,
    id: ch.id,
    title: ch.snippet?.title || 'My YouTube Channel',
    customUrl: ch.snippet?.customUrl || '',
    thumbnailUrl: ch.snippet?.thumbnails?.default?.url || '',
    subscriberCount: ch.statistics?.subscriberCount || '0',
    videoCount: ch.statistics?.videoCount || '0',
  };
}

export async function exchangeYoutubeCode(
  code: string,
  appUrlOrRedirectUri?: string
): Promise<YoutubeSessionData> {
  const clientId = (process.env.YOUTUBE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('YouTube OAuth credentials are not configured on the server.');
  }

  const redirectUri =
    appUrlOrRedirectUri && appUrlOrRedirectUri.includes('/auth/youtube/callback')
      ? appUrlOrRedirectUri
      : getYoutubeRedirectUri(appUrlOrRedirectUri);

  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString(),
  });

  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || tokenJson.error || 'Failed to exchange YouTube authorization code.'
    );
  }

  const grantedScopes = (tokenJson.scope || '').split(/\s+/).filter(Boolean);
  if (!grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE)) {
    throw new Error(
      'YouTube video upload permission (youtube.upload) was not granted. Please check all requested checkboxes and try again.'
    );
  }

  let channel: YoutubeSessionData['channel'] = null;
  try {
    const ch = await getMyYoutubeChannel(tokenJson.access_token);
    if (ch.hasChannel && ch.id) {
      channel = {
        id: ch.id,
        title: ch.title || 'My YouTube Channel',
        customUrl: ch.customUrl,
        thumbnailUrl: ch.thumbnailUrl,
        subscriberCount: ch.subscriberCount,
        videoCount: ch.videoCount,
      };
    }
  } catch {
    // Non-fatal: youtube.upload scope still works even if channel metadata lookup is skipped
  }

  const expiresInSec = Number(tokenJson.expires_in) || 3600;
  return {
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token,
    expiresAt: Date.now() + expiresInSec * 1000,
    grantedScopes,
    channel,
    createdAt: Date.now(),
  };
}

export async function ensureFreshYoutubeAccessToken(session: YoutubeSessionData): Promise<string> {
  if (Date.now() < session.expiresAt - 60_000) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    return session.accessToken;
  }

  const clientId = (process.env.YOUTUBE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return session.accessToken;
  }

  const refreshBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: session.refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: refreshBody.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
  };

  if (res.ok && data.access_token) {
    session.accessToken = data.access_token;
    session.expiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  }

  return session.accessToken;
}

export async function uploadVideoToYouTube(
  accessToken: string,
  params: {
    videoBuffer: Buffer;
    mimeType?: string;
    title: string;
    description: string;
    privacyStatus: 'private' | 'unlisted' | 'public';
    tags?: string[];
  }
) {
  const mimeType = (params.mimeType || 'video/mp4').split(';')[0].trim() || 'video/mp4';
  const cleanTitle = params.title.trim().slice(0, 100) || 'Konekt AI Video';
  const cleanDesc = params.description.trim().slice(0, 5000);
  const privacy =
    params.privacyStatus === 'public' || params.privacyStatus === 'unlisted'
      ? params.privacyStatus
      : 'private';

  const metadataBody = {
    snippet: {
      title: cleanTitle,
      description: cleanDesc,
      tags: Array.isArray(params.tags) ? params.tags.filter(Boolean).slice(0, 20) : undefined,
      categoryId: '22',
    },
    status: {
      privacyStatus: privacy,
      selfDeclaredMadeForKids: false,
    },
  };

  // Step 1: Initiate YouTube Data API v3 resumable upload session
  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(params.videoBuffer.length),
        'X-Upload-Content-Type': mimeType,
      },
      body: JSON.stringify(metadataBody),
    }
  );

  if (!initRes.ok) {
    const errJson = (await initRes.json().catch(() => ({}))) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    const reason = errJson.error?.errors?.[0]?.reason || '';
    const msg =
      reason === 'youtubeSignupRequired'
        ? 'This Google account does not have a YouTube channel yet. Please open youtube.com once and create a channel, then retry.'
        : errJson.error?.message || `Failed to initiate YouTube upload (${initRes.status})`;
    throw new WorkspaceApiError(msg, initRes.status);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube did not return an upload session URL.');
  }

  // Step 2: Upload video bytes directly to the resumable upload URL
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(params.videoBuffer.length),
    },
    body: new Uint8Array(params.videoBuffer),
  });

  const putJson = (await putRes.json().catch(() => ({}))) as {
    id?: string;
    snippet?: { title?: string };
    status?: { privacyStatus?: string };
    error?: { message?: string };
  };

  if (!putRes.ok || !putJson.id) {
    throw new WorkspaceApiError(
      putJson.error?.message || `YouTube video upload failed (${putRes.status})`,
      putRes.status
    );
  }

  return {
    videoId: putJson.id,
    title: putJson.snippet?.title || cleanTitle,
    privacyStatus: putJson.status?.privacyStatus || privacy,
    url: `https://www.youtube.com/watch?v=${putJson.id}`,
    studioUrl: `https://studio.youtube.com/video/${putJson.id}/edit`,
  };
}


export async function fetchWebsitePreview(targetUrl: string) {
  const parsed = new URL(targetUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }

  const res = await fetch(parsed.toString(), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; KonektBot/1.0)',
      Accept: 'text/html,application/json,text/plain;q=0.9',
    },
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`Website returned HTTP ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || '';
  const raw = await res.text();

  if (contentType.includes('application/json') || contentType.includes('text/plain')) {
    return {
      url: parsed.toString(),
      title: parsed.hostname,
      content: raw.slice(0, 12000),
    };
  }

  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : parsed.hostname;

  const text = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    url: parsed.toString(),
    title,
    content: text.slice(0, 12000),
  };
}

export function getFacebookRedirectUri(appUrl?: string): string {
  const base = (appUrl || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/auth/facebook/callback`;
}

export function isFacebookConfigured(): boolean {
  return Boolean(
    (process.env.FACEBOOK_APP_ID || '').trim() &&
      (process.env.FACEBOOK_APP_SECRET || '').trim()
  );
}

export function buildFacebookAuthUrl(state: string, appUrlOrRedirectUri?: string): string {
  const clientId = (process.env.FACEBOOK_APP_ID || '').trim();
  if (!clientId) {
    throw new Error('FACEBOOK_APP_ID is not configured.');
  }

  const redirectUri =
    appUrlOrRedirectUri && appUrlOrRedirectUri.includes('/auth/facebook/callback')
      ? appUrlOrRedirectUri
      : getFacebookRedirectUri(appUrlOrRedirectUri);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
    scope: 'public_profile,pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_metadata',
  });

  return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
}

export async function inspectFacebookTokenPermissions(accessToken: string): Promise<{
  grantedPermissions?: string[];
  missingPermissions?: string[];
}> {
  const clean = (accessToken || '').trim();
  if (!clean) return {};
  try {
    const permRes = await fetch(
      `https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(clean)}`
    );
    if (!permRes.ok) return {};
    const permJson = (await permRes.json().catch(() => ({}))) as {
      data?: Array<{ permission?: string; status?: string }>;
    };
    if (!Array.isArray(permJson.data)) return {};
    const grantedPermissions = permJson.data
      .filter((p) => p.status === 'granted' && typeof p.permission === 'string')
      .map((p) => p.permission!);
    const missingPermissions = REQUIRED_FACEBOOK_PERMISSIONS.filter(
      (reqPerm) => !grantedPermissions.includes(reqPerm)
    );
    return { grantedPermissions, missingPermissions };
  } catch {
    return {};
  }
}

export async function buildFacebookSessionFromToken(
  token: string,
  preferredPageId?: string
): Promise<FacebookSessionData> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('Facebook access token is required.');
  }

  // Query only universal fields (id, name) on /me because User nodes reject Page-only fields like `category`
  let meRes = await fetch(
    `https://graph.facebook.com/v21.0/me?fields=id,name&metadata=1&access_token=${encodeURIComponent(
      cleanToken
    )}`
  );
  let meJson = (await meRes.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    metadata?: { type?: string };
    error?: { message?: string; code?: number };
  };

  if (!meRes.ok || !meJson.id) {
    // Fallback without metadata=1 in case a restricted token rejects metadata
    meRes = await fetch(
      `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${encodeURIComponent(
        cleanToken
      )}`
    );
    meJson = (await meRes.json().catch(() => ({}))) as typeof meJson;
  }

  if (!meRes.ok || !meJson.id) {
    throw new Error(meJson.error?.message || 'Invalid or expired Facebook access token.');
  }

  let pages: FacebookSessionData['pages'] = [];
  let isPageToken = meJson.metadata?.type?.toLowerCase() === 'page';
  let meCategory: string | undefined;

  const fetchMeAsPageInfo = async (): Promise<{
    id?: string;
    name?: string;
    category?: string;
  } | null> => {
    try {
      const probeRes = await fetch(
        `https://graph.facebook.com/v21.0/me?fields=id,name,category&access_token=${encodeURIComponent(
          cleanToken
        )}`
      );
      if (!probeRes.ok) return null;
      const probeJson = (await probeRes.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        category?: string;
      };
      return probeJson.id ? probeJson : null;
    } catch {
      return null;
    }
  };

  if (isPageToken) {
    const pageProbe = await fetchMeAsPageInfo();
    if (pageProbe?.category) {
      meCategory = pageProbe.category;
    }
  }

  // If a specific Page ID was supplied, inspect it directly with graceful field fallbacks
  if (preferredPageId && preferredPageId.trim()) {
    const pageId = preferredPageId.trim();
    const fieldCandidates = ['id,name,category,access_token', 'id,name,access_token', 'id,name'];
    for (const fields of fieldCandidates) {
      const pRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          pageId
        )}?fields=${fields}&access_token=${encodeURIComponent(cleanToken)}`
      );
      const pJson = (await pRes.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        category?: string;
        access_token?: string;
      };
      if (pRes.ok && pJson.id) {
        pages.push({
          id: pJson.id,
          name: pJson.name || meJson.name || 'Facebook Page',
          category: pJson.category || meCategory,
          accessToken: pJson.access_token || cleanToken,
        });
        break;
      }
    }
  }

  if (pages.length === 0 && !isPageToken) {
    let accountsFailedAsPageNode = false;
    const accountsFieldSets = ['id,name,category,access_token', 'id,name,access_token'];

    for (const fields of accountsFieldSets) {
      try {
        const pagesRes = await fetch(
          `https://graph.facebook.com/v21.0/me/accounts?fields=${fields}&limit=100&access_token=${encodeURIComponent(
            cleanToken
          )}`
        );
        const pagesJson = (await pagesRes.json().catch(() => ({}))) as {
          data?: Array<{
            id: string;
            name: string;
            category?: string;
            access_token?: string;
          }>;
          error?: { message?: string; code?: number };
        };

        if (pagesRes.ok) {
          pages = (pagesJson.data || [])
            .filter((p) => p.access_token)
            .map((p) => ({
              id: p.id,
              name: p.name,
              category: p.category,
              accessToken: p.access_token!,
            }));
          break;
        }

        const errMsg = pagesJson.error?.message || '';
        if (errMsg.includes('node type (Page)') || errMsg.includes('nonexisting field (accounts)')) {
          isPageToken = true;
          accountsFailedAsPageNode = true;
          break;
        }
        if (!errMsg.includes('nonexisting field (category)')) {
          accountsFailedAsPageNode = true;
          break;
        }
      } catch {
        accountsFailedAsPageNode = true;
        break;
      }
    }

    // If /me/accounts wasn't usable and metadata wasn't conclusive, probe whether /me is a Page node
    if (pages.length === 0 && !isPageToken && accountsFailedAsPageNode) {
      const pageProbe = await fetchMeAsPageInfo();
      if (pageProbe) {
        isPageToken = true;
        meCategory = pageProbe.category;
      }
    }
  }

  // When a Page Access Token is passed directly to /me, /me returns the Page itself
  if (pages.length === 0 && isPageToken) {
    pages = [
      {
        id: meJson.id,
        name: meJson.name || 'Facebook Page',
        category: meCategory,
        accessToken: cleanToken,
      },
    ];
  }

  // Inspect granted permissions when a User Access Token is provided (Page nodes do not expose /me/permissions)
  const { grantedPermissions, missingPermissions } = isPageToken
    ? { grantedPermissions: undefined, missingPermissions: undefined }
    : await inspectFacebookTokenPermissions(cleanToken);

  return {
    accessToken: cleanToken,
    userId: meJson.id,
    userName: meJson.name || 'Facebook User',
    pages,
    grantedPermissions,
    missingPermissions,
    createdAt: Date.now(),
  };
}

export async function exchangeFacebookCode(
  code: string,
  appUrlOrRedirectUri?: string
): Promise<FacebookSessionData> {
  const clientId = (process.env.FACEBOOK_APP_ID || '').trim();
  const clientSecret = (process.env.FACEBOOK_APP_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Facebook OAuth credentials are not configured on the server.');
  }

  const redirectUri =
    appUrlOrRedirectUri && appUrlOrRedirectUri.includes('/auth/facebook/callback')
      ? appUrlOrRedirectUri
      : getFacebookRedirectUri(appUrlOrRedirectUri);

  const tokenParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    code,
  });

  const tokenRes = await fetch(
    `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`
  );
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    error?: { message?: string };
  };

  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error?.message || 'Failed to exchange Facebook authorization code.');
  }

  return buildFacebookSessionFromToken(tokenJson.access_token);
}

export async function getFacebookPagePosts(session: FacebookSessionData, pageId?: string) {
  const targetPage =
    (pageId ? session.pages.find((p) => p.id === pageId) : session.pages[0]) || null;

  if (!targetPage) {
    return {
      userName: session.userName,
      pages: session.pages.map((p) => ({ id: p.id, name: p.name, category: p.category })),
      posts: [],
      note: 'No managed Facebook Pages found on this account.',
    };
  }

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(targetPage.id)}/posts?fields=id,message,created_time,permalink_url&limit=10&access_token=${encodeURIComponent(targetPage.accessToken)}`
  );
  const data = (await res.json()) as {
    data?: Array<{
      id: string;
      message?: string;
      created_time?: string;
      permalink_url?: string;
    }>;
    error?: { message?: string; code?: number };
  };

  if (!res.ok) {
    throwFormattedFacebookError(
      data.error,
      'Failed to read Facebook Page posts.',
      res.status,
      session
    );
  }

  return {
    pageId: targetPage.id,
    pageName: targetPage.name,
    posts: data.data || [],
  };
}

export async function publishFacebookPagePost(
  session: FacebookSessionData,
  params: { pageId: string; message: string; link?: string }
) {
  const targetPage = resolveFacebookTargetPage(session, params.pageId);

  const body = new URLSearchParams({
    message: params.message,
    access_token: targetPage.accessToken,
  });
  if (params.link && params.link.trim()) {
    const cleanLink = params.link.trim();
    assertSafePublicHttpUrl(cleanLink);
    body.set('link', cleanLink);
  }

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(targetPage.id)}/feed`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string; code?: number };
  };
  if (!res.ok || !data.id) {
    throwFormattedFacebookError(
      data.error,
      'Failed to publish post to Facebook Page.',
      res.status,
      session
    );
  }

  return {
    postId: data.id,
    pageName: targetPage.name,
  };
}

export async function uploadVideoToFacebookPage(
  session: FacebookSessionData,
  params: {
    pageId?: string;
    videoBuffer: Buffer;
    mimeType?: string;
    title?: string;
    description?: string;
    filename?: string;
  }
) {
  const targetPage =
    (params.pageId ? session.pages.find((p) => p.id === params.pageId) : session.pages[0]) ||
    session.pages[0];

  if (!targetPage) {
    throw new Error(
      'No managed Facebook Page found on this Facebook account. Make sure you manage at least one Facebook Page and grant Page posting access.'
    );
  }

  const mimeType = (params.mimeType || 'video/mp4').split(';')[0].trim() || 'video/mp4';
  const cleanTitle = (params.title || 'Konekt AI Video').trim().slice(0, 255);
  const cleanDesc = (params.description || '').trim().slice(0, 5000);
  const filename = (params.filename || 'video.mp4').replace(/["\r\n/\\]/g, '_');
  const fileSize = params.videoBuffer.length;

  const endpoint = `https://graph-video.facebook.com/v21.0/${encodeURIComponent(
    targetPage.id
  )}/videos`;

  let videoId = '';

  if (fileSize <= 50 * 1024 * 1024) {
    // Direct multipart upload for files <= 50 MB
    const form = new FormData();
    form.append('access_token', targetPage.accessToken);
    if (cleanTitle) form.append('title', cleanTitle);
    if (cleanDesc) form.append('description', cleanDesc);
    form.append('published', 'true');
    form.append(
      'source',
      new Blob([new Uint8Array(params.videoBuffer)], { type: mimeType }),
      filename
    );

    const res = await fetch(endpoint, {
      method: 'POST',
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string; code?: number };
    };

    if (!res.ok || !json.id) {
      throwFormattedFacebookError(
        json.error,
        `Failed to upload video to Facebook Page (${res.status})`,
        res.status,
        session
      );
    }
    videoId = json.id;
  } else {
    // Chunked Resumable Upload for larger videos (> 50 MB up to 200 MB)
    const startForm = new FormData();
    startForm.append('access_token', targetPage.accessToken);
    startForm.append('upload_phase', 'start');
    startForm.append('file_size', String(fileSize));

    const startRes = await fetch(endpoint, { method: 'POST', body: startForm });
    const startJson = (await startRes.json().catch(() => ({}))) as {
      upload_session_id?: string;
      video_id?: string;
      start_offset?: string;
      end_offset?: string;
      error?: { message?: string; code?: number };
    };

    if (!startRes.ok || !startJson.upload_session_id) {
      throwFormattedFacebookError(
        startJson.error,
        `Failed to start Facebook video upload (${startRes.status})`,
        startRes.status,
        session
      );
    }

    const sessionId = startJson.upload_session_id;
    let startOffset = Number(startJson.start_offset || 0);
    let endOffset = Number(startJson.end_offset || fileSize);
    videoId = startJson.video_id || '';

    while (startOffset < fileSize && startOffset < endOffset) {
      const chunk = params.videoBuffer.subarray(startOffset, endOffset);
      const transferForm = new FormData();
      transferForm.append('access_token', targetPage.accessToken);
      transferForm.append('upload_phase', 'transfer');
      transferForm.append('upload_session_id', sessionId);
      transferForm.append('start_offset', String(startOffset));
      transferForm.append(
        'video_file_chunk',
        new Blob([new Uint8Array(chunk)], { type: mimeType }),
        filename
      );

      const tRes = await fetch(endpoint, { method: 'POST', body: transferForm });
      const tJson = (await tRes.json().catch(() => ({}))) as {
        start_offset?: string;
        end_offset?: string;
        error?: { message?: string; code?: number };
      };

      if (!tRes.ok) {
        throw new WorkspaceApiError(
          tJson.error?.message || `Facebook video chunk transfer failed (${tRes.status})`,
          tJson.error?.code === 190 ? 401 : tRes.status
        );
      }

      const nextStart = Number(tJson.start_offset ?? endOffset);
      const nextEnd = Number(tJson.end_offset ?? fileSize);
      if (nextStart <= startOffset) break;
      startOffset = nextStart;
      endOffset = nextEnd;
    }

    const finishForm = new FormData();
    finishForm.append('access_token', targetPage.accessToken);
    finishForm.append('upload_phase', 'finish');
    finishForm.append('upload_session_id', sessionId);
    finishForm.append('published', 'true');
    if (cleanTitle) finishForm.append('title', cleanTitle);
    if (cleanDesc) finishForm.append('description', cleanDesc);

    const finishRes = await fetch(endpoint, { method: 'POST', body: finishForm });
    const finishJson = (await finishRes.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string; code?: number };
    };

    if (!finishRes.ok || !finishJson.success) {
      throw new WorkspaceApiError(
        finishJson.error?.message || `Failed to finalize Facebook video upload (${finishRes.status})`,
        finishJson.error?.code === 190 ? 401 : finishRes.status
      );
    }
  }

  let permalinkUrl = `https://www.facebook.com/${encodeURIComponent(
    targetPage.id
  )}/videos/${encodeURIComponent(videoId)}`;

  try {
    const infoRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(
        videoId
      )}?fields=permalink_url&access_token=${encodeURIComponent(targetPage.accessToken)}`
    );
    if (infoRes.ok) {
      const infoJson = (await infoRes.json().catch(() => ({}))) as { permalink_url?: string };
      if (infoJson.permalink_url) {
        permalinkUrl = infoJson.permalink_url.startsWith('http')
          ? infoJson.permalink_url
          : `https://www.facebook.com${infoJson.permalink_url}`;
      }
    }
  } catch {
    // Non-fatal: canonical page video link is already valid
  }

  return {
    videoId,
    pageId: targetPage.id,
    pageName: targetPage.name,
    title: cleanTitle,
    url: permalinkUrl,
  };
}

function resolveFacebookTargetPage(session: FacebookSessionData, pageId?: string) {
  const targetPage =
    (pageId ? session.pages.find((p) => p.id === pageId) : session.pages[0]) || session.pages[0];
  if (!targetPage) {
    throw new Error(
      'No managed Facebook Page found on this account. Please connect Facebook with a Page Admin account or Page Access Token.'
    );
  }
  return targetPage;
}

function throwFormattedFacebookError(
  errorObj: { message?: string; code?: number } | undefined,
  fallbackMessage: string,
  httpStatus = 400,
  session?: FacebookSessionData
): never {
  const rawMsg = errorObj?.message || fallbackMessage;
  const code = errorObj?.code;
  if (httpStatus === 401 || code === 190) {
    throw new WorkspaceApiError(rawMsg, 401);
  }
  if (
    code === 200 ||
    code === 10 ||
    /permission|pages_manage_metadata|pages_manage_posts|pages_read_engagement|not authorized/i.test(
      rawMsg
    )
  ) {
    const missing = session?.missingPermissions?.length
      ? session.missingPermissions
      : ['pages_manage_posts', 'pages_read_engagement', 'pages_manage_metadata'];
    throw new WorkspaceApiError(
      `Missing Facebook permission(s): ${missing.join(', ')}. Open Connectors -> reconnect Facebook or generate a new token in Meta Graph API Explorer with pages_manage_posts, pages_read_engagement, pages_manage_metadata & pages_show_list checked (${rawMsg}).`,
      403
    );
  }
  throw new WorkspaceApiError(rawMsg, httpStatus >= 400 ? httpStatus : 400);
}

export async function getFacebookPageDetails(session: FacebookSessionData, pageId?: string) {
  const targetPage = resolveFacebookTargetPage(session, pageId);
  const fieldSets = [
    'id,name,about,description,website,phone,emails,category,fan_count,followers_count,link,single_line_address,picture.type(large){url},cover{source,id}',
    'id,name,about,description,website,phone,emails,category,link,picture{url},cover{source}',
    'id,name,about,description,website,phone,category,link,picture{url}',
  ];

  let lastErr: { message?: string; code?: number } | undefined;
  let lastStatus = 400;

  for (const fields of fieldSets) {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(
        targetPage.id
      )}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(
        targetPage.accessToken
      )}`
    );
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      about?: string;
      description?: string;
      website?: string;
      phone?: string;
      emails?: string[];
      category?: string;
      fan_count?: number;
      followers_count?: number;
      link?: string;
      single_line_address?: string;
      picture?: { data?: { url?: string } };
      cover?: { source?: string; id?: string };
      error?: { message?: string; code?: number };
    };

    if (res.ok && json.id) {
      return {
        id: json.id,
        name: json.name || targetPage.name,
        about: json.about || '',
        description: json.description || '',
        website: json.website || '',
        phone: json.phone || '',
        emails: Array.isArray(json.emails) ? json.emails : [],
        category: json.category || targetPage.category || '',
        fanCount: json.fan_count,
        followersCount: json.followers_count,
        link: json.link || `https://www.facebook.com/${encodeURIComponent(json.id)}`,
        address: json.single_line_address || '',
        pictureUrl: json.picture?.data?.url || '',
        coverUrl: json.cover?.source || '',
      };
    }

    lastErr = json.error;
    lastStatus = res.status;
    if (lastErr?.code !== 100) {
      break;
    }
  }

  throwFormattedFacebookError(lastErr, 'Failed to read Facebook Page details.', lastStatus, session);
}

export async function updateFacebookPageInfo(
  session: FacebookSessionData,
  params: {
    pageId?: string;
    about?: string;
    bio?: string;
    description?: string;
    website?: string;
    phone?: string;
    email?: string;
    emails?: string[];
    singleLineAddress?: string;
    impressum?: string;
  }
) {
  const targetPage = resolveFacebookTargetPage(session, params.pageId);
  const body = new URLSearchParams({
    access_token: targetPage.accessToken,
  });
  const updatedFields: string[] = [];

  const bioText = params.about !== undefined ? params.about : params.bio;
  if (bioText !== undefined) {
    body.set('about', bioText.trim().slice(0, 255));
    updatedFields.push('about');
  }
  if (params.description !== undefined) {
    body.set('description', params.description.trim().slice(0, 5000));
    updatedFields.push('description');
  }
  if (params.website !== undefined) {
    const rawSite = params.website.trim();
    if (rawSite) {
      const normalized = /^https?:\/\//i.test(rawSite) ? rawSite : `https://${rawSite}`;
      assertSafePublicHttpUrl(normalized);
      body.set('website', normalized);
    } else {
      body.set('website', '');
    }
    updatedFields.push('website');
  }
  if (params.phone !== undefined) {
    body.set('phone', params.phone.trim().slice(0, 60));
    updatedFields.push('phone');
  }
  const emailList = Array.isArray(params.emails)
    ? params.emails.map((e) => e.trim()).filter(Boolean)
    : params.email !== undefined
    ? params.email.trim()
      ? [params.email.trim()]
      : []
    : undefined;
  if (emailList !== undefined) {
    body.set('emails', JSON.stringify(emailList));
    updatedFields.push('emails');
  }
  if (params.singleLineAddress !== undefined) {
    body.set('single_line_address', params.singleLineAddress.trim().slice(0, 300));
    updatedFields.push('single_line_address');
  }
  if (params.impressum !== undefined) {
    body.set('impressum', params.impressum.trim().slice(0, 2000));
    updatedFields.push('impressum');
  }

  if (updatedFields.length === 0) {
    throw new Error(
      'Provide at least one Facebook Page field to update (about/bio, description, website, phone, email, or address).'
    );
  }

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(targetPage.id)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }
  );
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    error?: { message?: string; code?: number };
  };

  if (!res.ok || json.error) {
    throwFormattedFacebookError(
      json.error,
      'Failed to update Facebook Page info.',
      res.status,
      session
    );
  }

  return {
    success: true,
    pageId: targetPage.id,
    pageName: targetPage.name,
    updatedFields,
    url: `https://www.facebook.com/${encodeURIComponent(targetPage.id)}`,
  };
}

export async function updateFacebookPagePhoto(
  session: FacebookSessionData,
  params: {
    pageId?: string;
    photoType: 'profile' | 'cover';
    imageBuffer?: Buffer;
    mimeType?: string;
    filename?: string;
    imageUrl?: string;
  }
) {
  const targetPage = resolveFacebookTargetPage(session, params.pageId);
  let buf = params.imageBuffer;
  let mimeType = (params.mimeType || 'image/jpeg').split(';')[0].trim() || 'image/jpeg';
  let filename = (params.filename || 'page-photo.jpg').replace(/["\r\n/\\]/g, '_');

  if ((!buf || buf.length === 0) && params.imageUrl && params.imageUrl.trim()) {
    const remote = await fetchRemoteImageBuffer(params.imageUrl.trim());
    buf = remote.buffer;
    mimeType = remote.mimeType;
    filename = remote.filename;
  }

  if (!buf || buf.length === 0) {
    throw new Error(
      'An image file (attached in chat or Google Drive) or valid public imageUrl is required.'
    );
  }

  if (params.photoType === 'cover') {
    // Step 1: Upload unpublished photo to Page
    const uploadForm = new FormData();
    uploadForm.append('access_token', targetPage.accessToken);
    uploadForm.append('published', 'false');
    uploadForm.append(
      'source',
      new Blob([new Uint8Array(buf)], { type: mimeType }),
      filename
    );

    const upRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(targetPage.id)}/photos`,
      {
        method: 'POST',
        body: uploadForm,
      }
    );
    const upJson = (await upRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string; code?: number };
    };
    if (!upRes.ok || !upJson.id) {
      throwFormattedFacebookError(
        upJson.error,
        'Failed to upload cover photo to Facebook Page.',
        upRes.status,
        session
      );
    }

    // Step 2: Assign photo ID as Page cover
    const coverBody = new URLSearchParams({
      access_token: targetPage.accessToken,
      cover: upJson.id,
      offset_y: '50',
    });
    const setRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(targetPage.id)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: coverBody.toString(),
      }
    );
    const setJson = (await setRes.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string; code?: number };
    };
    if (!setRes.ok || setJson.error) {
      throwFormattedFacebookError(
        setJson.error,
        'Failed to apply uploaded image as Page cover photo.',
        setRes.status,
        session
      );
    }

    return {
      success: true,
      photoType: 'cover' as const,
      photoId: upJson.id,
      pageId: targetPage.id,
      pageName: targetPage.name,
      url: `https://www.facebook.com/${encodeURIComponent(targetPage.id)}`,
    };
  }

  // Profile photo: POST /{page-id}/picture
  const form = new FormData();
  form.append('access_token', targetPage.accessToken);
  form.append('source', new Blob([new Uint8Array(buf)], { type: mimeType }), filename);

  const picRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(targetPage.id)}/picture`,
    {
      method: 'POST',
      body: form,
    }
  );
  const picJson = (await picRes.json().catch(() => ({}))) as {
    success?: boolean;
    id?: string;
    error?: { message?: string; code?: number };
  };

  if (!picRes.ok || picJson.error) {
    throwFormattedFacebookError(
      picJson.error,
      'Failed to update Facebook Page profile photo.',
      picRes.status,
      session
    );
  }

  return {
    success: true,
    photoType: 'profile' as const,
    pageId: targetPage.id,
    pageName: targetPage.name,
    url: `https://www.facebook.com/${encodeURIComponent(targetPage.id)}`,
  };
}

export async function manageFacebookPagePost(
  session: FacebookSessionData,
  params: {
    pageId?: string;
    postId: string;
    operation: 'edit' | 'delete' | 'comment';
    message?: string;
  }
) {
  const targetPage = resolveFacebookTargetPage(session, params.pageId);
  const cleanPostId = (params.postId || '').trim();
  if (!cleanPostId || !/^[A-Za-z0-9_]+$/.test(cleanPostId)) {
    throw new Error('Valid Facebook Post ID is required.');
  }

  if (params.operation === 'delete') {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(
        cleanPostId
      )}?access_token=${encodeURIComponent(targetPage.accessToken)}`,
      { method: 'DELETE' }
    );
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string; code?: number };
    };
    if (!res.ok || json.error) {
      throwFormattedFacebookError(
        json.error,
        'Failed to delete Facebook post.',
        res.status,
        session
      );
    }
    return {
      success: true,
      operation: 'delete' as const,
      postId: cleanPostId,
      pageName: targetPage.name,
    };
  }

  const message = (params.message || '').trim();
  if (!message) {
    throw new Error(
      params.operation === 'edit'
        ? 'Updated post message text is required.'
        : 'Comment text is required.'
    );
  }

  const endpoint =
    params.operation === 'comment'
      ? `https://graph.facebook.com/v21.0/${encodeURIComponent(cleanPostId)}/comments`
      : `https://graph.facebook.com/v21.0/${encodeURIComponent(cleanPostId)}`;

  const body = new URLSearchParams({
    message,
    access_token: targetPage.accessToken,
  });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    success?: boolean;
    error?: { message?: string; code?: number };
  };
  if (!res.ok || json.error) {
    throwFormattedFacebookError(
      json.error,
      `Failed to ${params.operation} Facebook post.`,
      res.status,
      session
    );
  }

  return {
    success: true,
    operation: params.operation,
    postId: json.id || cleanPostId,
    pageName: targetPage.name,
    url: `https://www.facebook.com/${encodeURIComponent(json.id || cleanPostId)}`,
  };
}

export function getLinkedInRedirectUri(appUrl?: string): string {
  const base = (appUrl || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/auth/linkedin/callback`;
}

export function isLinkedInConfigured(): boolean {
  return Boolean(
    (process.env.LINKEDIN_CLIENT_ID || '').trim() &&
      (process.env.LINKEDIN_CLIENT_SECRET || '').trim()
  );
}

export function buildLinkedInAuthUrl(state: string, appUrlOrRedirectUri?: string): string {
  const clientId = (process.env.LINKEDIN_CLIENT_ID || '').trim();
  if (!clientId) {
    throw new Error('LINKEDIN_CLIENT_ID is not configured.');
  }

  const redirectUri =
    appUrlOrRedirectUri && appUrlOrRedirectUri.includes('/auth/linkedin/callback')
      ? appUrlOrRedirectUri
      : getLinkedInRedirectUri(appUrlOrRedirectUri);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: LINKEDIN_SCOPES.join(' '),
  });

  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

export async function buildLinkedInSessionFromToken(
  token: string,
  expiresInSec?: number,
  grantedScopes?: string[],
  fallbackMemberId?: string
): Promise<LinkedinSessionData> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('LinkedIn access token is required.');
  }

  let userId = '';
  let name = '';
  let email: string | undefined;
  let pictureUrl: string | undefined;

  // 1. Primary OpenID Connect identity endpoint
  try {
    const uiRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${cleanToken}` },
    });
    if (uiRes.ok) {
      const uiJson = (await uiRes.json().catch(() => ({}))) as {
        sub?: string;
        name?: string;
        given_name?: string;
        family_name?: string;
        email?: string;
        picture?: string;
      };
      if (uiJson.sub) {
        userId = uiJson.sub;
        name =
          uiJson.name ||
          [uiJson.given_name, uiJson.family_name].filter(Boolean).join(' ') ||
          'LinkedIn Member';
        email = uiJson.email;
        pictureUrl = uiJson.picture;
      }
    }
  } catch {
    // Fallback to /v2/me below
  }

  // 2. Fallback /v2/me for legacy r_liteprofile tokens
  if (!userId) {
    try {
      const meRes = await fetch('https://api.linkedin.com/v2/me', {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          'X-Restli-Protocol-Version': '2.0.0',
        },
      });
      if (meRes.ok) {
        const meJson = (await meRes.json().catch(() => ({}))) as {
          id?: string;
          localizedFirstName?: string;
          localizedLastName?: string;
        };
        if (meJson.id) {
          userId = meJson.id;
          name =
            [meJson.localizedFirstName, meJson.localizedLastName].filter(Boolean).join(' ') ||
            'LinkedIn Member';
        }
      }
    } catch {
      // Fallback to explicit member ID below if provided
    }
  }

  // 3. Explicit Member ID / Author URN fallback when token only has w_member_social
  if (!userId && fallbackMemberId && fallbackMemberId.trim()) {
    const raw = fallbackMemberId.trim();
    userId = raw.startsWith('urn:li:person:') ? raw.slice('urn:li:person:'.length) : raw;
    name = 'LinkedIn Member';
  }

  if (!userId) {
    throw new Error(
      'Could not verify LinkedIn profile from this token. Enable openid + profile + w_member_social scopes when generating the token, or enter your LinkedIn Member ID.'
    );
  }

  const authorUrn = userId.startsWith('urn:li:') ? userId : `urn:li:person:${userId}`;
  const ttlSec = Number(expiresInSec) || 60 * 24 * 60 * 60;

  return {
    accessToken: cleanToken,
    expiresAt: Date.now() + ttlSec * 1000,
    grantedScopes: grantedScopes && grantedScopes.length > 0 ? grantedScopes : ['w_member_social'],
    userId,
    authorUrn,
    name: name || 'LinkedIn Member',
    email,
    pictureUrl,
    createdAt: Date.now(),
  };
}

export async function exchangeLinkedInCode(
  code: string,
  appUrlOrRedirectUri?: string
): Promise<LinkedinSessionData> {
  const clientId = (process.env.LINKEDIN_CLIENT_ID || '').trim();
  const clientSecret = (process.env.LINKEDIN_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('LinkedIn OAuth credentials are not configured on the server.');
  }

  const redirectUri =
    appUrlOrRedirectUri && appUrlOrRedirectUri.includes('/auth/linkedin/callback')
      ? appUrlOrRedirectUri
      : getLinkedInRedirectUri(appUrlOrRedirectUri);

  const tokenBody = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    client_secret: clientSecret,
  });

  const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString(),
  });

  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description ||
        tokenJson.error ||
        'Failed to exchange LinkedIn authorization code.'
    );
  }

  const grantedScopes = (tokenJson.scope || '').split(/[\s,]+/).filter(Boolean);
  return buildLinkedInSessionFromToken(
    tokenJson.access_token,
    tokenJson.expires_in,
    grantedScopes
  );
}

let cachedLinkedinVersion: string | null = null;

function getLinkedInVersionCandidates(): string[] {
  const candidates: string[] = [];
  if (cachedLinkedinVersion) {
    candidates.push(cachedLinkedinVersion);
  }
  const now = new Date();
  for (const monthsAgo of [1, 2, 3, 6, 9, 0]) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1));
    const ym = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!candidates.includes(ym)) {
      candidates.push(ym);
    }
  }
  for (const fallback of ['202610', '202609', '202606', '202601', '202511']) {
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }
  return candidates;
}

async function linkedinRestFetch(
  session: LinkedinSessionData,
  urlPath: string,
  init: RequestInit = {}
): Promise<Response> {
  const candidates = getLinkedInVersionCandidates();
  let lastRes: Response | null = null;

  for (const version of candidates) {
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${session.accessToken}`);
    headers.set('X-Restli-Protocol-Version', '2.0.0');
    headers.set('Linkedin-Version', version);

    const res = await fetch(`https://api.linkedin.com${urlPath}`, {
      ...init,
      headers,
    });

    if (res.ok) {
      cachedLinkedinVersion = version;
      return res;
    }

    if (res.status === 401) {
      throw new WorkspaceApiError(
        'LinkedIn session expired or unauthorized. Please reconnect LinkedIn.',
        401
      );
    }

    lastRes = res;
    if (res.status === 426) {
      // Version deprecated or unsupported; try next candidate
      continue;
    }

    const cloneText = await res.clone().text().catch(() => '');
    if (
      cloneText.includes('NONEXISTENT_VERSION') ||
      cloneText.includes('sunset') ||
      cloneText.includes('Linkedin-Version')
    ) {
      continue;
    }

    return res;
  }

  return lastRes!;
}

export async function getLinkedInPosts(session: LinkedinSessionData) {
  const res = await linkedinRestFetch(
    session,
    `/rest/posts?q=author&author=${encodeURIComponent(session.authorUrn)}&count=10`
  );

  if (res.status === 403) {
    return {
      userId: session.userId,
      authorUrn: session.authorUrn,
      name: session.name,
      posts: [],
      note: 'Connected to LinkedIn for publishing posts and videos (w_member_social). Reading historical feed posts requires LinkedIn Community Management (r_member_social) app approval.',
    };
  }

  const data = (await res.json().catch(() => ({}))) as {
    elements?: Array<{
      id?: string;
      commentary?: string;
      createdAt?: number;
      visibility?: string;
    }>;
    message?: string;
  };

  if (!res.ok) {
    throw new WorkspaceApiError(
      data.message || `Failed to read LinkedIn posts (${res.status}).`,
      res.status
    );
  }

  return {
    userId: session.userId,
    authorUrn: session.authorUrn,
    name: session.name,
    posts: (data.elements || []).map((p) => ({
      id: p.id || '',
      commentary: p.commentary || '',
      createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : '',
      visibility: p.visibility || 'PUBLIC',
      url: p.id
        ? `https://www.linkedin.com/feed/update/${encodeURIComponent(p.id)}/`
        : 'https://www.linkedin.com/feed/',
    })),
  };
}

export async function publishLinkedInPost(
  session: LinkedinSessionData,
  params: {
    commentary: string;
    link?: string;
    articleTitle?: string;
    visibility?: 'PUBLIC' | 'CONNECTIONS';
  }
) {
  const cleanCommentary = (params.commentary || '').trim().slice(0, 3000);
  if (!cleanCommentary) {
    throw new Error('LinkedIn post text cannot be empty.');
  }

  const cleanLink = params.link?.trim();
  const payload: Record<string, unknown> = {
    author: session.authorUrn,
    commentary: cleanCommentary,
    visibility: params.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (cleanLink) {
    payload.content = {
      article: {
        source: cleanLink,
        title: (params.articleTitle || cleanLink).trim().slice(0, 200),
      },
    };
  }

  const res = await linkedinRestFetch(session, '/rest/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { message?: string };
    throw new WorkspaceApiError(
      errJson.message || `Failed to publish LinkedIn post (${res.status}).`,
      res.status
    );
  }

  const postUrn = res.headers.get('x-restli-id') || '';
  const url = postUrn
    ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}/`
    : 'https://www.linkedin.com/feed/';

  return {
    postUrn,
    authorName: session.name,
    url,
  };
}

export async function uploadVideoToLinkedIn(
  session: LinkedinSessionData,
  params: {
    videoBuffer: Buffer;
    mimeType?: string;
    title?: string;
    commentary?: string;
    visibility?: 'PUBLIC' | 'CONNECTIONS';
    filename?: string;
  }
) {
  const cleanTitle = (params.title || 'Konekt AI Video').trim().slice(0, 200) || 'Konekt AI Video';
  const cleanCommentary = (params.commentary || cleanTitle).trim().slice(0, 3000) || cleanTitle;
  const visibility = params.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC';
  const fileSizeBytes = params.videoBuffer.length;

  // Step 1: Initialize LinkedIn Video Upload
  const initRes = await linkedinRestFetch(session, '/rest/videos?action=initializeUpload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: session.authorUrn,
        fileSizeBytes,
        uploadCaptions: false,
        uploadThumbnail: false,
      },
    }),
  });

  const initJson = (await initRes.json().catch(() => ({}))) as {
    value?: {
      video?: string;
      uploadToken?: string;
      uploadInstructions?: Array<{
        uploadUrl: string;
        firstByte: number;
        lastByte: number;
      }>;
    };
    message?: string;
  };

  if (!initRes.ok || !initJson.value?.video || !initJson.value.uploadInstructions?.length) {
    throw new WorkspaceApiError(
      initJson.message || `Failed to initialize LinkedIn video upload (${initRes.status}).`,
      initRes.status
    );
  }

  const videoUrn = initJson.value.video;
  const uploadToken = initJson.value.uploadToken || '';
  const instructions = initJson.value.uploadInstructions;
  const uploadedPartIds: string[] = [];

  // Step 2: Upload each byte chunk via PUT and capture ETag
  for (const instr of instructions) {
    const start = Math.max(0, Number(instr.firstByte) || 0);
    const endInclusive = Math.min(fileSizeBytes - 1, Number(instr.lastByte));
    const slice = params.videoBuffer.subarray(start, endInclusive + 1);

    const putRes = await fetch(instr.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(slice.length),
      },
      body: new Uint8Array(slice),
    });

    if (!putRes.ok) {
      throw new WorkspaceApiError(
        `LinkedIn video chunk upload failed (${putRes.status}).`,
        putRes.status
      );
    }

    const rawEtag = putRes.headers.get('etag') || putRes.headers.get('ETag') || '';
    const cleanEtag = rawEtag.replace(/^W\//i, '').replace(/^"|"$/g, '').trim();
    if (cleanEtag) {
      uploadedPartIds.push(cleanEtag);
    }
  }

  // Step 3: Finalize Upload
  const finRes = await linkedinRestFetch(session, '/rest/videos?action=finalizeUpload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      finalizeUploadRequest: {
        video: videoUrn,
        uploadToken,
        uploadedPartIds,
      },
    }),
  });

  if (!finRes.ok) {
    const finJson = (await finRes.json().catch(() => ({}))) as { message?: string };
    throw new WorkspaceApiError(
      finJson.message || `Failed to finalize LinkedIn video upload (${finRes.status}).`,
      finRes.status
    );
  }

  // Step 4: Poll video processing status until AVAILABLE (max ~30s)
  for (let attempt = 0; attempt < 15; attempt++) {
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const statusRes = await linkedinRestFetch(
        session,
        `/rest/videos/${encodeURIComponent(videoUrn)}`
      );
      if (statusRes.ok) {
        const statusJson = (await statusRes.json().catch(() => ({}))) as {
          status?: string;
        };
        if (statusJson.status === 'AVAILABLE') {
          break;
        }
        if (statusJson.status === 'PROCESSING_FAILED') {
          throw new Error('LinkedIn reported video processing failed.');
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('PROCESSING_FAILED')) {
        throw err;
      }
      // Continue polling on transient lookup responses
    }
  }

  // Step 5: Publish LinkedIn Post referencing the uploaded video URN
  const postRes = await linkedinRestFetch(session, '/rest/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      author: session.authorUrn,
      commentary: cleanCommentary,
      visibility,
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      content: {
        media: {
          title: cleanTitle,
          id: videoUrn,
        },
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  });

  if (!postRes.ok) {
    const postErr = (await postRes.json().catch(() => ({}))) as { message?: string };
    throw new WorkspaceApiError(
      postErr.message || `Video uploaded, but publishing LinkedIn post failed (${postRes.status}).`,
      postRes.status
    );
  }

  const postUrn = postRes.headers.get('x-restli-id') || '';
  const url = postUrn
    ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}/`
    : 'https://www.linkedin.com/feed/';

  return {
    videoUrn,
    postUrn,
    authorName: session.name,
    title: cleanTitle,
    url,
  };
}

export async function triggerCustomWebhook(url: string, payloadJson: string) {
  const parsed = new URL(url.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook URL must start with http:// or https://');
  }

  let bodyToSend = payloadJson;
  try {
    JSON.parse(payloadJson);
  } catch {
    bodyToSend = JSON.stringify({ message: payloadJson });
  }

  const res = await fetch(parsed.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bodyToSend,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Webhook responded with HTTP ${res.status}: ${text.slice(0, 200)}`);
  }

  return {
    status: res.status,
    responsePreview: text.slice(0, 400),
  };
}

function assertSafePublicHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must start with https:// or http://');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
  ) {
    throw new Error('Local or private network URLs are not allowed.');
  }
  return parsed;
}

function buildMcpAuthHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  const trimmed = (apiKey || '').trim();
  if (trimmed) {
    if (/^bearer\s+/i.test(trimmed)) {
      headers.Authorization = trimmed;
      headers['x-api-key'] = trimmed.replace(/^bearer\s+/i, '').trim();
    } else {
      headers['x-api-key'] = trimmed;
      headers.Authorization = `Bearer ${trimmed}`;
    }
  }
  return headers;
}

function parseMcpRpcPayload(rawText: string, contentType: string | null): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (!trimmed) return {};

  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/event-stream') || /^(event:|data:)/m.test(trimmed)) {
    const lines = trimmed.split(/\r?\n/);
    let lastParsed: Record<string, unknown> | null = null;
    for (const line of lines) {
      if (line.startsWith('data:')) {
        const dataPart = line.slice(5).trim();
        if (!dataPart || dataPart === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataPart) as Record<string, unknown>;
          lastParsed = parsed;
        } catch {
          // Keep scanning SSE lines
        }
      }
    }
    if (lastParsed) return lastParsed;
  }

  return JSON.parse(trimmed) as Record<string, unknown>;
}

function normalizeMcpAssetUrls(text: string, mcpOrigin: string): string {
  // Rewrite ephemeral dev container asset URLs or relative /api/assets links to the connected MCP origin
  return text
    .replace(
      /https:\/\/ais-dev-[a-z0-9-]+\.run\.app(\/api\/(?:assets|videos)\/[^\s"'<>]+)/gi,
      `${mcpOrigin}$1`
    )
    .replace(/(["'])(\/api\/(?:assets|videos)\/[^"']+)\1/gi, `$1${mcpOrigin}$2$1`);
}

async function mcpRpcRequest(
  endpointUrl: string,
  method: string,
  params: Record<string, unknown>,
  id: number | null,
  apiKey?: string,
  sessionId?: string | null
): Promise<{
  payload: Record<string, unknown>;
  sessionId: string | null;
}> {
  const headers = buildMcpAuthHeaders(apiKey);
  if (sessionId) {
    headers['mcp-session-id'] = sessionId;
  }

  const rpcBody =
    id === null
      ? { jsonrpc: '2.0', method, params }
      : { jsonrpc: '2.0', id, method, params };

  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(rpcBody),
    signal: AbortSignal.timeout(25000),
  });

  const nextSessionId = res.headers.get('mcp-session-id') || sessionId || null;
  const text = await res.text();

  if (id === null) {
    return { payload: {}, sessionId: nextSessionId };
  }

  if (!res.ok) {
    let detail = text.slice(0, 260);
    try {
      const errParsed = parseMcpRpcPayload(text, res.headers.get('content-type')) as {
        error?: { message?: string };
        message?: string;
      };
      detail = errParsed.error?.message || errParsed.message || detail;
    } catch {
      // keep raw snippet
    }
    throw new Error(`MCP HTTP ${res.status}: ${detail || res.statusText}`);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = parseMcpRpcPayload(text, res.headers.get('content-type'));
  } catch {
    throw new Error('Endpoint did not return a valid MCP JSON-RPC or SSE response.');
  }

  const rpcError = parsed.error as { message?: string; code?: number } | undefined;
  if (rpcError) {
    throw new Error(rpcError.message || `MCP JSON-RPC error (${rpcError.code || 'unknown'})`);
  }

  return { payload: parsed, sessionId: nextSessionId };
}

export interface DiscoveredMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export async function discoverMcpServer(rawUrl: string, apiKey?: string): Promise<{
  resolvedUrl: string;
  serverName: string;
  serverVersion?: string;
  tools: DiscoveredMcpTool[];
}> {
  const parsed = assertSafePublicHttpUrl(rawUrl);
  const candidates: string[] = [];
  const normalizedInput = parsed.toString().replace(/\/+$/, '');
  candidates.push(normalizedInput);

  if (!/\/(mcp|sse)$/i.test(parsed.pathname)) {
    candidates.push(`${parsed.origin}/mcp`);
    candidates.push(`${parsed.origin}/api/mcp`);
  }

  let lastError = 'Could not connect to MCP endpoint.';

  for (const candidate of candidates) {
    try {
      const init = await mcpRpcRequest(
        candidate,
        'initialize',
        {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'konekt-ai', version: '1.0.0' },
        },
        1,
        apiKey
      );

      const initResult = (init.payload.result || {}) as {
        serverInfo?: { name?: string; version?: string };
      };
      const sessionId = init.sessionId;

      try {
        await mcpRpcRequest(candidate, 'notifications/initialized', {}, null, apiKey, sessionId);
      } catch {
        // Best effort for stateless MCP servers
      }

      const listed = await mcpRpcRequest(candidate, 'tools/list', {}, 2, apiKey, sessionId);
      const listResult = (listed.payload.result || {}) as {
        tools?: Array<{
          name?: string;
          description?: string;
          inputSchema?: Record<string, unknown>;
        }>;
      };

      const tools: DiscoveredMcpTool[] = Array.isArray(listResult.tools)
        ? listResult.tools
            .filter((t) => Boolean(t && t.name))
            .map((t) => ({
              name: String(t.name),
              description: t.description ? String(t.description) : undefined,
              inputSchema:
                t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : undefined,
            }))
        : [];

      return {
        resolvedUrl: candidate,
        serverName: initResult.serverInfo?.name || parsed.hostname,
        serverVersion: initResult.serverInfo?.version,
        tools,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(lastError);
}

export async function callMcpTool(
  rawUrl: string,
  toolName: string,
  args: Record<string, unknown>,
  apiKey?: string
) {
  const parsed = assertSafePublicHttpUrl(rawUrl);
  const endpointUrl =
    !/\/(mcp|sse)$/i.test(parsed.pathname) && (parsed.pathname === '/' || parsed.pathname === '')
      ? `${parsed.origin}/mcp`
      : parsed.toString();

  let sessionId: string | null = null;
  try {
    const init = await mcpRpcRequest(
      endpointUrl,
      'initialize',
      {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'konekt-ai', version: '1.0.0' },
      },
      1,
      apiKey
    );
    sessionId = init.sessionId;
    if (sessionId) {
      await mcpRpcRequest(endpointUrl, 'notifications/initialized', {}, null, apiKey, sessionId).catch(
        () => {}
      );
    }
  } catch {
    // Allow direct tools/call for stateless endpoints if initialize fails
  }

  const callRes = await mcpRpcRequest(
    endpointUrl,
    'tools/call',
    {
      name: toolName,
      arguments: args || {},
    },
    2,
    apiKey,
    sessionId
  );

  const resultObj = (callRes.payload.result || {}) as {
    isError?: boolean;
    content?: Array<{ type?: string; text?: string; [key: string]: unknown }>;
    structuredContent?: unknown;
  };

  const textParts = Array.isArray(resultObj.content)
    ? resultObj.content
        .map((c) => (typeof c.text === 'string' ? normalizeMcpAssetUrls(c.text, parsed.origin) : JSON.stringify(c)))
        .filter(Boolean)
    : [];

  const combinedText = textParts.join('\n').trim();
  let parsedData: unknown = null;
  if (combinedText) {
    try {
      parsedData = JSON.parse(combinedText);
    } catch {
      parsedData = combinedText;
    }
  }

  if (resultObj.isError) {
    throw new Error(combinedText || `MCP tool "${toolName}" returned an error.`);
  }

  return {
    toolName,
    mcpOrigin: parsed.origin,
    data: parsedData ?? resultObj.structuredContent ?? resultObj,
  };
}

export async function fetchRemoteVideoBuffer(
  videoUrl: string,
  maxBytes = 200 * 1024 * 1024
): Promise<{
  buffer: Buffer;
  mimeType: string;
  filename: string;
}> {
  const parsed = assertSafePublicHttpUrl(videoUrl);
  const res = await fetch(parsed.toString(), {
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) {
    throw new Error(`Could not download remote video (HTTP ${res.status}).`);
  }

  const contentLengthHeader = res.headers.get('content-length');
  const declaredSize = contentLengthHeader ? Number(contentLengthHeader) : 0;
  if (declaredSize > maxBytes) {
    throw new Error(
      `Remote video size (${Math.round(declaredSize / (1024 * 1024))} MB) exceeds the ${Math.round(
        maxBytes / (1024 * 1024)
      )} MB upload limit.`
    );
  }

  const rawBuffer = Buffer.from(await res.arrayBuffer());
  if (rawBuffer.length === 0) {
    throw new Error('Downloaded remote video is empty.');
  }
  if (rawBuffer.length > maxBytes) {
    throw new Error(
      `Remote video size exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB upload limit.`
    );
  }

  const contentType = (res.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
  const disposition = res.headers.get('content-disposition') || '';
  const matchName = disposition.match(/filename="?([^"]+)"?/i);
  const pathName = parsed.pathname.split('/').filter(Boolean).pop() || 'remote-video.mp4';
  const filename = (matchName?.[1] || (pathName.includes('.') ? pathName : 'remote-video.mp4')).trim();

  if (contentType.startsWith('text/html')) {
    throw new Error('Remote URL returned an HTML page instead of a video file.');
  }

  return {
    buffer: rawBuffer,
    mimeType: contentType.startsWith('video/') ? contentType : 'video/mp4',
    filename,
  };
}

export async function fetchRemoteImageBuffer(
  imageUrl: string,
  maxBytes = 15 * 1024 * 1024
): Promise<{
  buffer: Buffer;
  mimeType: string;
  filename: string;
}> {
  const parsed = assertSafePublicHttpUrl(imageUrl);
  const res = await fetch(parsed.toString(), {
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    throw new Error(`Could not download image (HTTP ${res.status}).`);
  }

  const contentLengthHeader = res.headers.get('content-length');
  const declaredSize = contentLengthHeader ? Number(contentLengthHeader) : 0;
  if (declaredSize > maxBytes) {
    throw new Error(
      `Remote image size exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`
    );
  }

  const rawBuffer = Buffer.from(await res.arrayBuffer());
  if (rawBuffer.length === 0) {
    throw new Error('Downloaded remote image is empty.');
  }
  if (rawBuffer.length > maxBytes) {
    throw new Error(
      `Remote image size exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`
    );
  }

  const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
  if (contentType.startsWith('text/html') || !contentType.startsWith('image/')) {
    throw new Error('Remote URL did not return a valid image file.');
  }

  const pathName = parsed.pathname.split('/').filter(Boolean).pop() || 'page-photo.jpg';
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
  const filename = pathName.includes('.') ? pathName : `page-photo.${ext}`;

  return {
    buffer: rawBuffer,
    mimeType: contentType,
    filename,
  };
}

