import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Content, FunctionDeclaration, GenerateContentResponse, Part, Tool } from '@google/genai';
import {
  WorkspaceApiError,
  createDriveFile,
  fetchDriveFileBuffer,
  fetchDriveFileStream,
  getDriveFileMetadata,
  listDriveFiles,
  listGmailMessages,
  readDriveFile,
  readGmailMessage,
  sendGmailMessage,
} from './server/workspace.ts';
import {
  type FacebookSessionData,
  type LinkedinSessionData,
  YOUTUBE_UPLOAD_SCOPE,
  type YoutubeSessionData,
  buildFacebookAuthUrl,
  buildFacebookSessionFromToken,
  buildLinkedInAuthUrl,
  buildLinkedInSessionFromToken,
  buildYoutubeAuthUrl,
  callMcpTool,
  discoverMcpServer,
  ensureFreshYoutubeAccessToken,
  exchangeFacebookCode,
  exchangeLinkedInCode,
  exchangeYoutubeCode,
  fetchRemoteVideoBuffer,
  fetchWebsitePreview,
  getFacebookPageDetails,
  getFacebookPagePosts,
  getFacebookRedirectUri,
  getLinkedInPosts,
  getLinkedInRedirectUri,
  getMyYoutubeChannel,
  getYoutubeRedirectUri,
  getYoutubeVideoInfo,
  inspectFacebookTokenPermissions,
  isFacebookConfigured,
  isLinkedInConfigured,
  isYoutubeConfigured,
  manageFacebookPagePost,
  publishFacebookPagePost,
  publishLinkedInPost,
  triggerCustomWebhook,
  updateFacebookPageInfo,
  updateFacebookPagePhoto,
  uploadVideoToFacebookPage,
  uploadVideoToLinkedIn,
  uploadVideoToYouTube,
} from './server/connectors.ts';
import {
  type TelegramSessionData,
  commentOnTelegramPost,
  completeTelegramPhoneLogin,
  connectTelegramEnvBot,
  forwardTelegramPost,
  isTelegramBotEnvConfigured,
  isTelegramConfigured,
  listTelegramChats,
  manageTelegramMessage,
  publishTelegramPost,
  reactToTelegramPost,
  readTelegramChannelPosts,
  startTelegramPhoneLogin,
  uploadVideoToTelegram,
} from './server/telegram.ts';
import {
  type VideoFrameInput,
  appendVideoFrames,
  attachJobAudio,
  createVideoRenderJob,
  encodeJobToMp4,
} from './server/video.ts';
import {
  type ScheduleExecutionMode,
  type ScheduleFrequency,
  type ScheduledCustomConnector,
  createScheduledJob,
  deleteScheduledJob,
  executeScheduledJob,
  getLocalDateString,
  getScheduledJob,
  listScheduledJobs,
  savePersistedSessions,
  startSchedulerLoop,
  toggleScheduledJob,
  updateScheduledJob,
} from './server/scheduler.ts';
import { normalizeGeneratedScenes } from './server/motionRender.ts';
import { generateSpeechWav } from './server/tts.ts';
import type { VideoStyleSpec } from './src/lib/videoStoryboard.ts';
import {
  type SkillCategory,
  analyzeReferenceVideoToStyleSpec,
  buildVideoPromptFromStyle,
  createSkill,
  deleteSkill,
  findSkillByQuery,
  formatSkillsForSystemPrompt,
  getSkill,
  incrementSkillUsage,
  listSkills,
  sanitizeVideoStyle,
  updateSkill,
} from './server/skills.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const aiTts = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const oauthPendingStates = new Map<
  string,
  { provider: 'facebook' | 'youtube' | 'linkedin'; createdAt: number; redirectUri?: string }
>();
const oauthCompletedResults = new Map<
  string,
  | {
      status: 'success';
      sessionId: string;
      profile: Record<string, unknown>;
      grantedScopes: string[];
      hasUploadScope: boolean;
      createdAt: number;
    }
  | {
      status: 'error';
      error: string;
      createdAt: number;
    }
>();
const facebookSessions = new Map<string, FacebookSessionData>();
const youtubeSessions = new Map<string, YoutubeSessionData>();
const linkedinSessions = new Map<string, LinkedinSessionData>();
const telegramSessions = new Map<string, TelegramSessionData>();

function persistAllSessions() {
  savePersistedSessions({
    facebookSessions,
    youtubeSessions,
    linkedinSessions,
    telegramSessions,
  });
}

function parseAllowedAppOrigin(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.host.toLowerCase();
    const envAppUrl = (process.env.APP_URL || '').trim();
    if (envAppUrl && envAppUrl !== 'MY_APP_URL') {
      try {
        const envOrigin = new URL(envAppUrl).origin.toLowerCase();
        if (parsed.origin.toLowerCase() === envOrigin) {
          return parsed.origin;
        }
      } catch {
        // Ignore invalid env APP_URL
      }
    }
    if (
      parsed.protocol === 'https:' &&
      (host.endsWith('.run.app') || host.endsWith('.web.app') || host.endsWith('.firebaseapp.com'))
    ) {
      return `${parsed.protocol}//${parsed.host}`;
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host.startsWith('localhost') || host.startsWith('127.0.0.1'))
    ) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    return null;
  }
  return null;
}

function getRequestAppOrigin(req: express.Request): string {
  // 1. Explicit browser-supplied origin (strictly validated against allowed Cloud Run / local hosts)
  const queryOrigin =
    typeof req.query.origin === 'string' ? parseAllowedAppOrigin(req.query.origin) : null;
  if (queryOrigin) {
    return queryOrigin;
  }

  // 2. Forwarded host from Cloud Run / proxy (only accept .run.app here so localhost never shadows APP_URL)
  const fwdHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const fwdProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : '';
  if (fwdHost && fwdHost.toLowerCase().endsWith('.run.app')) {
    return `${fwdProto || 'https'}://${fwdHost}`;
  }

  // 3. Origin / Referer header if it comes from the live Cloud Run app host
  const hdrOrigin =
    typeof req.headers.origin === 'string' ? parseAllowedAppOrigin(req.headers.origin) : null;
  if (hdrOrigin && hdrOrigin.includes('.run.app')) {
    return hdrOrigin;
  }
  const hdrReferer =
    typeof req.headers.referer === 'string' ? parseAllowedAppOrigin(req.headers.referer) : null;
  if (hdrReferer && hdrReferer.includes('.run.app')) {
    return hdrReferer;
  }

  // 4. Direct Host header if .run.app
  const host = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
  if (host && host.toLowerCase().endsWith('.run.app')) {
    return `${fwdProto || 'https'}://${host}`;
  }

  // 5. Runtime APP_URL injected by AI Studio / Cloud Run (must check BEFORE localhost fallback)
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl && envAppUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envAppUrl)) {
    return envAppUrl;
  }

  // 6. Local development fallback
  if (host && (host.startsWith('localhost') || host.startsWith('127.0.0.1'))) {
    return `${fwdProto || 'http'}://${host}`;
  }
  return 'http://localhost:3000';
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  if (record.status === 429 || record.code === 429) return true;
  const msg = String(record.message || '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('quota')
  );
}

function isModelUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  if (record.status === 503 || record.code === 503) return true;
  const msg = String(record.message || '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('overloaded') ||
    msg.toLowerCase().includes('temporarily unavailable')
  );
}

function isTransientOrModelFallbackError(err: unknown): boolean {
  if (isQuotaOrRateLimitError(err) || isModelUnavailableError(err)) return true;
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  if (record.status === 500 || record.status === 502 || record.status === 504 || record.status === 404) {
    return true;
  }
  const msg = String(record.message || '');
  return (
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('INTERNAL') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('timed out') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

function extractReadableGeminiError(err: unknown, fallback = 'Failed to generate AI response'): string {
  const raw = err instanceof Error ? err.message : String(err || fallback);
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
        return parsed.error.message;
      }
      if (typeof parsed.error === 'string' && parsed.error) {
        return parsed.error;
      }
      if (parsed.message) {
        return parsed.message;
      }
    } catch {
      // Fall through to raw string
    }
  }
  return trimmed || fallback;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallback(params: {
  contents: Content[];
  systemInstruction: string;
  functionDeclarations: FunctionDeclaration[];
  useBuiltInSearch: boolean;
  useBuiltInUrlContext: boolean;
}): Promise<GenerateContentResponse> {
  const {
    contents,
    systemInstruction,
    functionDeclarations,
    useBuiltInSearch,
    useBuiltInUrlContext,
  } = params;

  const buildConfig = (
    model: string,
    includeBuiltIns: boolean
  ): {
    systemInstruction: string;
    thinkingConfig?: { thinkingLevel: ThinkingLevel };
    tools?: Tool[];
    toolConfig?: { includeServerSideToolInvocations: boolean };
  } => {
    const tools: Tool[] = [];
    if (includeBuiltIns && useBuiltInSearch) tools.push({ googleSearch: {} });
    if (includeBuiltIns && useBuiltInUrlContext) tools.push({ urlContext: {} });
    if (functionDeclarations.length > 0) {
      tools.push({ functionDeclarations });
    }
    const useHybrid =
      includeBuiltIns &&
      (useBuiltInSearch || useBuiltInUrlContext) &&
      functionDeclarations.length > 0;

    return {
      systemInstruction,
      ...(model === 'gemini-4-hydrogen'
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      ...(tools.length > 0 ? { tools } : {}),
      ...(useHybrid ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
    };
  };

  const hasBuiltIns = useBuiltInSearch || useBuiltInUrlContext;
  const attempts: Array<{ model: string; includeBuiltIns: boolean; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', includeBuiltIns: hasBuiltIns, delayMs: 0 },
    ...(hasBuiltIns && functionDeclarations.length > 0
      ? [{ model: 'gemini-4-hydrogen', includeBuiltIns: false, delayMs: 300 }]
      : []),
    {
      model: 'gemini-3.1-flash-lite',
      includeBuiltIns: hasBuiltIns && functionDeclarations.length === 0,
      delayMs: 300,
    },
    { model: 'gemini-3.1-flash-lite', includeBuiltIns: false, delayMs: 900 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      return await withTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents,
          config: buildConfig(attempt.model, attempt.includeBuiltIns),
        }),
        28000,
        `Gemini (${attempt.model})`
      );
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err || '');
      const isHybridArgIssue =
        attempt.includeBuiltIns &&
        (errMsg.includes('INVALID_ARGUMENT') || errMsg.includes('400'));
      if (!isTransientOrModelFallbackError(err) && !isHybridArgIssue) {
        throw err;
      }
    }
  }

  throw lastError;
}

const GMAIL_TOOLS: FunctionDeclaration[] = [
  {
    name: 'gmail_list_messages',
    description:
      'List or search emails in the user Gmail inbox. Use query syntax like "is:unread", "from:name", or keywords.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional Gmail search query (e.g., "is:unread", "invoice", "from:alex").',
        },
        maxResults: {
          type: Type.NUMBER,
          description: 'Maximum number of messages to return (1-20). Defaults to 8.',
        },
      },
    },
  },
  {
    name: 'gmail_read_message',
    description: 'Read the full body, headers, and attachment list of a specific Gmail message by ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        messageId: {
          type: Type.STRING,
          description: 'The Gmail message ID returned from gmail_list_messages.',
        },
      },
      required: ['messageId'],
    },
  },
  {
    name: 'gmail_send_email',
    description:
      'Propose sending an email via the user Gmail account. Always requires user confirmation before sending. Can optionally attach a file from Google Drive using attachDriveFileId.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: {
          type: Type.STRING,
          description: 'Recipient email address (e.g., "user@example.com").',
        },
        subject: {
          type: Type.STRING,
          description: 'Subject line of the email.',
        },
        body: {
          type: Type.STRING,
          description: 'Plain text body of the email.',
        },
        attachDriveFileId: {
          type: Type.STRING,
          description: 'Optional Google Drive file ID to attach to this email.',
        },
        attachDriveFileName: {
          type: Type.STRING,
          description: 'Optional human-readable filename of the Google Drive file being attached.',
        },
      },
      required: ['to', 'subject', 'body'],
    },
  },
];

const DRIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'drive_list_files',
    description:
      'List or search files and folders in the user Google Drive. Can optionally filter by mimePrefix such as "video/", "audio/", or "image/".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional search keyword matching file name or text content.',
        },
        mimePrefix: {
          type: Type.STRING,
          description: 'Optional MIME type filter prefix, e.g. "video/", "audio/", "image/", or "application/pdf".',
        },
        pageSize: {
          type: Type.NUMBER,
          description: 'Number of files to return (1-25). Defaults to 10.',
        },
      },
    },
  },
  {
    name: 'drive_read_file',
    description:
      'Read the text content of a Google Doc, Google Sheet (CSV), Google Slides, or text file from Google Drive.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        fileId: {
          type: Type.STRING,
          description: 'The Google Drive file ID returned by drive_list_files.',
        },
      },
      required: ['fileId'],
    },
  },
  {
    name: 'drive_attach_to_chat',
    description:
      'Import/bring a video, audio, image, or document file from Google Drive directly into this chat so the user can preview, play, download it, or upload it to YouTube, Facebook, or LinkedIn.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        fileId: {
          type: Type.STRING,
          description: 'The Google Drive file ID returned by drive_list_files.',
        },
      },
      required: ['fileId'],
    },
  },
  {
    name: 'drive_create_file',
    description:
      'Propose creating a new document or text file in the user Google Drive. Always requires user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Title or filename for the new Drive file.',
        },
        content: {
          type: Type.STRING,
          description: 'Text content to write inside the file.',
        },
        fileType: {
          type: Type.STRING,
          description: 'One of "google_doc", "markdown", or "text". Defaults to "google_doc".',
        },
      },
      required: ['name', 'content'],
    },
  },
];

const YOUTUBE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'youtube_get_video_info',
    description:
      'Fetch official YouTube video title, channel name, thumbnail, and description snippet from a YouTube URL or 11-character video ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        urlOrId: {
          type: Type.STRING,
          description: 'Full YouTube URL (youtube.com/watch?v=... or youtu.be/...) or video ID.',
        },
      },
      required: ['urlOrId'],
    },
  },
  {
    name: 'youtube_get_my_channel',
    description:
      'Fetch the authenticated user connected YouTube channel title, subscriber count, and video count.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'youtube_upload_video',
    description:
      'Propose auto-uploading a Remotion Studio animation video, an attached chat video file, or a Google Drive video file directly to the user connected YouTube channel. Always requires explicit user confirmation in a modal before uploading.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'YouTube video title (max 100 characters).',
        },
        description: {
          type: Type.STRING,
          description: 'YouTube video description.',
        },
        privacyStatus: {
          type: Type.STRING,
          description: 'One of "private", "unlisted", or "public". Defaults to "private".',
        },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional list of YouTube keyword tags.',
        },
        source: {
          type: Type.STRING,
          description:
            'One of "current_storyboard" (render & upload current Remotion video), "attached_video" (upload video attached in chat), "drive_video" (download & upload from Google Drive), or "remote_url" (upload directly from a connected MCP/remote MP4 downloadUrl).',
        },
        driveFileId: {
          type: Type.STRING,
          description: 'Required when source is "drive_video": Google Drive file ID of the video.',
        },
        driveFileName: {
          type: Type.STRING,
          description: 'Optional filename of the Google Drive video when source is "drive_video".',
        },
        remoteVideoUrl: {
          type: Type.STRING,
          description: 'Required when source is "remote_url": direct MP4 download URL (for example from Creator AI Studio MCP download_video).',
        },
      },
      required: ['title', 'description'],
    },
  },
];

const WEB_TOOLS: FunctionDeclaration[] = [
  {
    name: 'fetch_website_content',
    description:
      'Fetch and extract readable text content and page title from a public website or custom connected site URL.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'Full https:// or http:// URL of the website to read.',
        },
      },
      required: ['url'],
    },
  },
];

const FACEBOOK_TOOLS: FunctionDeclaration[] = [
  {
    name: 'facebook_get_profile',
    description:
      'Get the connected Facebook user profile name and list of managed Facebook Pages.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'facebook_get_posts',
    description: 'Read recent posts from a connected Facebook Page.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Optional Facebook Page ID from facebook_get_profile. Defaults to first page.',
        },
      },
    },
  },
  {
    name: 'facebook_publish_post',
    description:
      'Propose publishing a text/link post to a connected Facebook Page. Always requires explicit user confirmation before posting.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Facebook Page ID to publish to.',
        },
        pageName: {
          type: Type.STRING,
          description: 'Human-readable Facebook Page name.',
        },
        message: {
          type: Type.STRING,
          description: 'Text content of the Facebook Page post.',
        },
        link: {
          type: Type.STRING,
          description: 'Optional URL to attach to the post.',
        },
      },
      required: ['pageId', 'message'],
    },
  },
  {
    name: 'facebook_upload_video',
    description:
      'Propose auto-uploading a Remotion Studio animation video, an attached chat video file, or a Google Drive video file directly to a connected Facebook Page. Always requires explicit user confirmation in a modal before uploading.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Optional Facebook Page ID from facebook_get_profile. Defaults to the first connected Page.',
        },
        pageName: {
          type: Type.STRING,
          description: 'Optional human-readable Facebook Page name.',
        },
        title: {
          type: Type.STRING,
          description: 'Facebook video title.',
        },
        description: {
          type: Type.STRING,
          description: 'Facebook video description / caption.',
        },
        source: {
          type: Type.STRING,
          description:
            'One of "current_storyboard" (render & upload current Remotion video), "attached_video" (upload video attached in chat), "drive_video" (download & upload from Google Drive), or "remote_url" (upload directly from a connected MCP/remote MP4 downloadUrl).',
        },
        driveFileId: {
          type: Type.STRING,
          description: 'Required when source is "drive_video": Google Drive file ID of the video.',
        },
        driveFileName: {
          type: Type.STRING,
          description: 'Optional filename of the Google Drive video when source is "drive_video".',
        },
        remoteVideoUrl: {
          type: Type.STRING,
          description: 'Required when source is "remote_url": direct MP4 download URL (for example from Creator AI Studio MCP download_video).',
        },
      },
      required: ['title', 'description'],
    },
  },
  {
    name: 'facebook_get_page_details',
    description:
      'Read full profile & metadata of a connected Facebook Page including bio (about), description, website, phone, emails, category, address, profile picture URL, and cover photo URL.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Optional Facebook Page ID from facebook_get_profile. Defaults to first page.',
        },
      },
    },
  },
  {
    name: 'facebook_update_page_info',
    description:
      'Propose updating a connected Facebook Page bio (about), description, website, phone, contact email, or street address. Always requires explicit user confirmation before updating.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Facebook Page ID from facebook_get_profile.',
        },
        pageName: {
          type: Type.STRING,
          description: 'Human-readable Facebook Page name.',
        },
        about: {
          type: Type.STRING,
          description: 'Short Facebook Page bio / intro text (up to 255 characters).',
        },
        description: {
          type: Type.STRING,
          description: 'Detailed About / Description text for the Facebook Page.',
        },
        website: {
          type: Type.STRING,
          description: 'Website URL for the Facebook Page.',
        },
        phone: {
          type: Type.STRING,
          description: 'Contact phone number for the Facebook Page.',
        },
        email: {
          type: Type.STRING,
          description: 'Contact email address for the Facebook Page.',
        },
        singleLineAddress: {
          type: Type.STRING,
          description: 'Single-line physical address for the Facebook Page.',
        },
      },
      required: ['pageId'],
    },
  },
  {
    name: 'facebook_update_page_photo',
    description:
      'Propose changing a connected Facebook Page profile photo ("profile") or cover photo ("cover") using an attached chat image, a Google Drive image file, or a public image URL (including an image URL generated via a connected MCP server). Always requires explicit user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Optional Facebook Page ID. Defaults to first connected Page.',
        },
        pageName: {
          type: Type.STRING,
          description: 'Optional Facebook Page name.',
        },
        photoType: {
          type: Type.STRING,
          description: 'Either "profile" (Page avatar/DP) or "cover" (Page cover banner).',
        },
        source: {
          type: Type.STRING,
          description: 'One of "attached_image", "drive_image", or "remote_url".',
        },
        driveFileId: {
          type: Type.STRING,
          description: 'Required when source is "drive_image".',
        },
        driveFileName: {
          type: Type.STRING,
          description: 'Optional Drive image filename.',
        },
        remoteImageUrl: {
          type: Type.STRING,
          description: 'Required when source is "remote_url": direct public image URL.',
        },
      },
      required: ['photoType', 'source'],
    },
  },
  {
    name: 'facebook_manage_post',
    description:
      'Propose editing, deleting, or commenting on an existing Facebook Page post. Always requires explicit user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pageId: {
          type: Type.STRING,
          description: 'Facebook Page ID.',
        },
        pageName: {
          type: Type.STRING,
          description: 'Optional Facebook Page name.',
        },
        postId: {
          type: Type.STRING,
          description: 'Exact Facebook Post ID from facebook_get_posts.',
        },
        operation: {
          type: Type.STRING,
          description: 'One of "edit", "delete", or "comment".',
        },
        message: {
          type: Type.STRING,
          description: 'Updated post text (for "edit") or comment text (for "comment").',
        },
      },
      required: ['postId', 'operation'],
    },
  },
];

const LINKEDIN_TOOLS: FunctionDeclaration[] = [
  {
    name: 'linkedin_get_profile',
    description:
      'Get the connected LinkedIn user profile name, email, and author URN.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'linkedin_get_posts',
    description: 'Read recent posts published by the connected LinkedIn member.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'linkedin_publish_post',
    description:
      'Propose publishing a text or article/link post to the connected LinkedIn profile. Always requires explicit user confirmation before posting.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        commentary: {
          type: Type.STRING,
          description: 'Text content / caption of the LinkedIn post.',
        },
        link: {
          type: Type.STRING,
          description: 'Optional article or website URL to share.',
        },
        articleTitle: {
          type: Type.STRING,
          description: 'Optional headline/title for the shared link.',
        },
        visibility: {
          type: Type.STRING,
          description: 'One of "PUBLIC" or "CONNECTIONS". Defaults to "PUBLIC".',
        },
      },
      required: ['commentary'],
    },
  },
  {
    name: 'linkedin_upload_video',
    description:
      'Propose auto-uploading a Remotion Studio animation video, an attached chat video file, or a Google Drive video file directly to LinkedIn. Always requires explicit user confirmation in a modal before uploading.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'LinkedIn video title.',
        },
        commentary: {
          type: Type.STRING,
          description: 'LinkedIn post text / caption accompanying the video.',
        },
        visibility: {
          type: Type.STRING,
          description: 'One of "PUBLIC" or "CONNECTIONS". Defaults to "PUBLIC".',
        },
        source: {
          type: Type.STRING,
          description:
            'One of "current_storyboard" (render & upload current Remotion video), "attached_video" (upload video attached in chat), "drive_video" (download & upload from Google Drive), or "remote_url" (upload directly from a connected MCP/remote MP4 downloadUrl).',
        },
        driveFileId: {
          type: Type.STRING,
          description: 'Required when source is "drive_video": Google Drive file ID of the video.',
        },
        driveFileName: {
          type: Type.STRING,
          description: 'Optional filename of the Google Drive video when source is "drive_video".',
        },
        remoteVideoUrl: {
          type: Type.STRING,
          description: 'Required when source is "remote_url": direct MP4 download URL (for example from Creator AI Studio MCP download_video).',
        },
      },
      required: ['title', 'commentary'],
    },
  },
];

const TELEGRAM_TOOLS: FunctionDeclaration[] = [
  {
    name: 'telegram_list_chats',
    description:
      'List the connected user Telegram channels, supergroups, groups, and Saved Messages ("me") with chat IDs and @usernames.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'telegram_read_channel_posts',
    description:
      'Read recent posts/messages from any Telegram channel, group, @username, chatId, or https://t.me/... link (including third-party public channels) to inspect post IDs, text, views, replies, and URLs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description:
            'Channel/group @username, https://t.me/channel link, numeric chat ID, or "me".',
        },
        limit: {
          type: Type.NUMBER,
          description: 'Number of recent posts to fetch (1-25, default 10).',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'telegram_publish_post',
    description:
      'Propose publishing a text/link post or message to a Telegram channel, supergroup, group, or Saved Messages ("me"). Always opens user confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetChat: {
          type: Type.STRING,
          description:
            'Target channel/group chatId, @username, https://t.me/channel, or "me" for Saved Messages.',
        },
        targetTitle: {
          type: Type.STRING,
          description: 'Human-readable channel or group title if known.',
        },
        text: {
          type: Type.STRING,
          description: 'Full Telegram message or post text.',
        },
        replyToMessageId: {
          type: Type.NUMBER,
          description: 'Optional message ID to reply to inside a group/chat.',
        },
      },
      required: ['targetChat', 'text'],
    },
  },
  {
    name: 'telegram_upload_video',
    description:
      'Propose auto-uploading a Remotion Studio MP4 video, an attached chat video, a Google Drive video, or a remote MP4 download URL directly to a Telegram channel, group, or Saved Messages. Always opens confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetChat: {
          type: Type.STRING,
          description: 'Target Telegram channel/group chatId, @username, or "me".',
        },
        targetTitle: {
          type: Type.STRING,
          description: 'Human-readable channel or group title.',
        },
        title: {
          type: Type.STRING,
          description: 'Short filename/title for the video.',
        },
        caption: {
          type: Type.STRING,
          description: 'Caption text accompanying the uploaded Telegram video.',
        },
        source: {
          type: Type.STRING,
          description:
            'One of "current_storyboard", "attached_video", "drive_video", or "remote_url".',
        },
        driveFileId: {
          type: Type.STRING,
          description: 'Required when source is "drive_video": Google Drive file ID.',
        },
        driveFileName: {
          type: Type.STRING,
          description: 'Optional filename of the Google Drive video.',
        },
        remoteVideoUrl: {
          type: Type.STRING,
          description: 'Required when source is "remote_url": direct MP4 download URL.',
        },
      },
      required: ['targetChat', 'title', 'caption'],
    },
  },
  {
    name: 'telegram_react_post',
    description:
      'Propose liking/reacting with an emoji (e.g. "👍", "❤️", "🔥", "🎉", "👏", "🤩") on a post in any Telegram channel or group. Always opens confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description:
            'Channel @username, chatId, or full post URL like https://t.me/channel/123.',
        },
        messageId: {
          type: Type.NUMBER,
          description: 'Optional post/message ID (can be omitted if included in t.me URL).',
        },
        emoji: {
          type: Type.STRING,
          description: 'Reaction emoji such as "👍", "❤️", "🔥", "🎉", "👏", "🤩". Defaults to "👍".',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'telegram_comment_post',
    description:
      'Propose commenting on a post in any Telegram broadcast channel (via its linked discussion group) or replying inside a group. Always opens confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description:
            'Channel @username, chatId, or full post URL like https://t.me/channel/123.',
        },
        messageId: {
          type: Type.NUMBER,
          description: 'Optional post/message ID (can be omitted if included in t.me URL).',
        },
        commentText: {
          type: Type.STRING,
          description: 'Comment text to post.',
        },
      },
      required: ['target', 'commentText'],
    },
  },
  {
    name: 'telegram_forward_post',
    description:
      'Propose sharing/forwarding a post from any Telegram channel or link to your own channel, group, or Saved Messages ("me"). Always opens confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        fromTarget: {
          type: Type.STRING,
          description:
            'Source channel @username, chatId, or post URL like https://t.me/channel/123.',
        },
        messageId: {
          type: Type.NUMBER,
          description: 'Optional source message ID (can be omitted if included in t.me URL).',
        },
        toTarget: {
          type: Type.STRING,
          description: 'Destination channel/group chatId, @username, or "me".',
        },
      },
      required: ['fromTarget', 'toTarget'],
    },
  },
  {
    name: 'telegram_manage_message',
    description:
      'Propose pinning, unpinning, editing, or deleting a message in your Telegram channel or group. Always opens confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetChat: {
          type: Type.STRING,
          description: 'Target channel/group chatId, @username, or t.me link.',
        },
        messageId: {
          type: Type.NUMBER,
          description: 'Numeric ID of the message to manage.',
        },
        operation: {
          type: Type.STRING,
          description: 'One of "pin", "unpin", "delete", or "edit".',
        },
        newText: {
          type: Type.STRING,
          description: 'Required when operation is "edit": updated message text.',
        },
      },
      required: ['targetChat', 'messageId', 'operation'],
    },
  },
];

const CUSTOM_WEBHOOK_TOOL: FunctionDeclaration = {
  name: 'custom_webhook_send',
  description:
    'Propose sending a JSON payload to one of the user active Custom Webhook Connectors (such as Zapier, Make, n8n, Slack, Discord, or custom app endpoint). Always requires user confirmation.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      connectorId: {
        type: Type.STRING,
        description: 'The exact ID of the enabled webhook custom connector.',
      },
      connectorName: {
        type: Type.STRING,
        description: 'Name of the custom connector.',
      },
      payloadSummary: {
        type: Type.STRING,
        description: 'Short plain-language summary of what will be sent.',
      },
      payloadJson: {
        type: Type.STRING,
        description: 'Valid JSON string payload to POST to the webhook URL.',
      },
    },
    required: ['connectorId', 'connectorName', 'payloadSummary', 'payloadJson'],
  },
};

const MCP_TOOLS: FunctionDeclaration[] = [
  {
    name: 'mcp_list_tools',
    description:
      'Discover or refresh the live list of tools and input schemas exposed by a connected Remote MCP Server.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        connectorId: {
          type: Type.STRING,
          description: 'The exact ID of the enabled mcp_server custom connector.',
        },
      },
      required: ['connectorId'],
    },
  },
  {
    name: 'mcp_call_tool',
    description:
      'Execute a tool on an enabled Remote MCP Server connector (such as Creator AI Studio generate_image, generate_speech, create_video, get_video_job_status, list_assets, list_videos, download_video, etc.). Always inspect tool names and parameter schemas first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        connectorId: {
          type: Type.STRING,
          description: 'The exact ID of the enabled mcp_server custom connector.',
        },
        toolName: {
          type: Type.STRING,
          description: 'Exact MCP tool name to invoke.',
        },
        argumentsJson: {
          type: Type.STRING,
          description: 'Valid JSON object string containing the tool arguments (use "{}" if no arguments).',
        },
      },
      required: ['connectorId', 'toolName', 'argumentsJson'],
    },
  },
];

const REMOTION_TOOLS: FunctionDeclaration[] = [
  {
    name: 'remotion_create_video',
    description:
      'Create a Claude Motion style animated Remotion explainer video storyboard (featuring kinetic highlighted text, animated bar/trend/donut charts, geometric workflow shapes/diagrams, browser/phone UI mockups, stamp badges, and bottom caption capsules; exportable as MP4). Supports short reels AND long 7-8+ minute voice-synced videos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short video title.',
        },
        aspectRatio: {
          type: Type.STRING,
          description: 'One of "16:9", "9:16" (vertical Shorts/Reels), or "1:1". Defaults to "16:9".',
        },
        theme: {
          type: Type.STRING,
          description:
            'Visual palette: "emerald_slate" (DEFAULT Dark Glass SaaS Emerald-Cyan), "midnight_cobalt", "sunset_amber", or "crisp_light". Always default to "emerald_slate" unless user requests light mode or a skill overrides it.',
        },
        skillId: {
          type: Type.STRING,
          description:
            'Optional ID (or name) of a learned video_style Skill to apply its exact animation style, color palette, hero variant, and pacing.',
        },
        matchAttachedVideo: {
          type: Type.BOOLEAN,
          description:
            'Set to true when the user attached a reference video in this conversation and asked to create a video in the same animation style.',
        },
        targetDurationSec: {
          type: Type.NUMBER,
          description:
            'Optional desired total video duration in seconds (e.g., matching attached audio length).',
        },
        scenes: {
          type: Type.ARRAY,
          description: 'Ordered rapid beat-by-beat animated scenes (8 to 40 scenes, changing every 1.2 to 2.5 seconds synced to each spoken phrase).',
          items: {
            type: Type.OBJECT,
            properties: {
              layout: {
                type: Type.STRING,
                description:
                  'Semantic visual matching what is spoken: "title_hero" (browser card + Follow button cursor click), "mystery_grid" (staggered ? mystery boxes lighting up), "audio_pulse" (sonar rings + equalizer bars), "free_unlock" (open padlock + FREE + checkmarks), "receipt_ticket" (white cost receipt + $0/৳০ + FREE stamp), "comment_box" (live typing comment box + send), "chat_delivery" (Messenger/inbox auto-delivery card), "outro_heart" (glowing emerald heart badge), "flow_diagram", "chart_bar", "chart_trend", "ui_mockup", "feature_cards", "metric_highlight", "step_timeline", or "closing_cta".',
              },
              durationSec: {
                type: Type.NUMBER,
                description: 'Snappy duration of this scene in seconds (1.0 to 4.0 seconds for fast voice-synced cuts).',
              },
              kicker: {
                type: Type.STRING,
                description: 'Top capsule pill label (2-5 words).',
              },
              headline: {
                type: Type.STRING,
                description: 'Bold kinetic headline (concise, 3-9 words).',
              },
              highlightWord: {
                type: Type.STRING,
                description: 'Exact 1-3 word phrase inside headline to highlight in vivid accent color.',
              },
              subtext: {
                type: Type.STRING,
                description: 'Supporting 1-line description.',
              },
              caption: {
                type: Type.STRING,
                description: 'Crisp spoken narration caption displayed inside the bottom dark capsule pill.',
              },
              badgeText: {
                type: Type.STRING,
                description: 'Optional tilted stamp or status callout badge (e.g. "ফ্রি · ০৳", "+320% Growth", "Connected ✓", "• LIVE").',
              },
              bullets: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Optional 1-4 short bullet items for feature_cards, step_timeline, or ui_mockup.',
              },
              metricValue: {
                type: Type.STRING,
                description: 'Optional KPI/timer/URL value (e.g. "10:00", "94%", "konekt.studio/live").',
              },
              metricLabel: {
                type: Type.STRING,
                description: 'Optional label under metricValue or chart title.',
              },
              chartData: {
                type: Type.ARRAY,
                description: 'Required for chart_bar and chart_trend: 3 to 5 numeric data points.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                  },
                  required: ['label', 'value'],
                },
              },
              steps: {
                type: Type.ARRAY,
                description: 'Required for flow_diagram: 3 to 4 connected workflow step nodes.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    status: { type: Type.STRING, description: '"done", "active", or "next"' },
                  },
                  required: ['title'],
                },
              },
            },
            required: ['layout', 'durationSec', 'kicker', 'headline', 'subtext'],
          },
        },
      },
      required: ['title', 'aspectRatio', 'theme', 'scenes'],
    },
  },
];

const TTS_TOOLS: FunctionDeclaration[] = [
  {
    name: 'generate_voiceover',
    description:
      'Generate natural spoken WAV voiceover audio from a text script or 2-speaker dialogue using Gemini 3.8 TTS. Supports Bengali, English, and multilingual scripts with voice persona and style/tone direction. Always call this when the user asks for text-to-voice, TTS, voice generation, or narration from a script.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        script: {
          type: Type.STRING,
          description:
            'The full spoken script text (up to 6000 characters). For 2-speaker dialogue mode, format lines as "Speaker1: ...\\nSpeaker2: ...".',
        },
        title: {
          type: Type.STRING,
          description: 'Short title for this generated voiceover clip.',
        },
        voiceName: {
          type: Type.STRING,
          description:
            'Primary prebuilt voice persona: "Kore" (clear calm female), "Puck" (upbeat energetic), "Charon" (deep informative), "Fenrir" (warm storyteller), or "Zephyr" (bright balanced). Defaults to "Kore".',
        },
        mode: {
          type: Type.STRING,
          description: '"single" for single-narrator voiceover (default) or "dialogue" for a 2-speaker conversation.',
        },
        secondVoiceName: {
          type: Type.STRING,
          description:
            'Second speaker voice when mode is "dialogue" ("Puck", "Charon", "Fenrir", "Zephyr", or "Kore").',
        },
        style: {
          type: Type.STRING,
          description:
            'Optional voice delivery direction, e.g. "Warm, natural Bengali storyteller tone with clear pacing" or "Energetic promo narrator".',
        },
      },
      required: ['script', 'title'],
    },
  },
];

const SCHEDULE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'schedule_create_task',
    description:
      'Propose creating a persistent background scheduled automation task that will execute automatically at the exact local time on the server even if the user closes the browser or is offline. Always opens the confirmation modal so the user can review the time, date, frequency, and instructions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short clear title for the scheduled task (e.g., "11 AM Telegram AI Post").',
        },
        taskPrompt: {
          type: Type.STRING,
          description:
            'Complete, self-contained instructions for what the AI should execute autonomously when the scheduled time arrives (include exact @channel usernames, page names, recipients, URLs, or actions mentioned by the user).',
        },
        frequency: {
          type: Type.STRING,
          description: 'One of "once", "daily", "weekly", or "interval". Defaults to "once".',
        },
        timeOfDay: {
          type: Type.STRING,
          description:
            '24-hour local time in "HH:mm" format (e.g., "11:00" for 11 AM, "23:00" for 11 PM, "09:30" for 9:30 AM).',
        },
        runDate: {
          type: Type.STRING,
          description:
            'Optional "YYYY-MM-DD" date for "once" schedules in the user local timezone.',
        },
        daysOfWeek: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: 'Optional weekday numbers 0 (Sun) to 6 (Sat) for "weekly" schedules.',
        },
        intervalMinutes: {
          type: Type.NUMBER,
          description: 'Optional interval in minutes when frequency is "interval" (minimum 1).',
        },
        executionMode: {
          type: Type.STRING,
          description:
            'One of "ai_autonomous" (default, runs full AI + enabled connectors), "telegram_post", "facebook_post", "linkedin_post", "gmail_send", or "webhook_trigger".',
        },
      },
      required: ['title', 'taskPrompt', 'frequency', 'timeOfDay'],
    },
  },
  {
    name: 'schedule_list_tasks',
    description:
      'List all scheduled background automation tasks, their next scheduled trigger time, status (active/paused/completed), and recent run summaries.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'schedule_manage_task',
    description:
      'Propose pausing, resuming, running immediately, or deleting an existing scheduled task. Always opens confirmation modal first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        jobId: {
          type: Type.STRING,
          description: 'Exact ID of the scheduled job from schedule_list_tasks.',
        },
        jobTitle: {
          type: Type.STRING,
          description: 'Title of the scheduled job.',
        },
        operation: {
          type: Type.STRING,
          description: 'One of "pause", "resume", "run_now", or "delete".',
        },
      },
      required: ['jobId', 'jobTitle', 'operation'],
    },
  },
];

const SKILL_TOOLS: FunctionDeclaration[] = [
  {
    name: 'skill_save',
    description:
      'Teach and permanently save a new custom Claude-style AI Skill (or update/replace if needed) for workflow rules, writing/automation instructions, OR a reusable animation Video Style Skill (optionally learned directly from an attached reference video!).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Clear 2-6 word name for the skill (e.g. "YouTube Bangla Hook Rules", "Claude Neon Reels Style").',
        },
        category: {
          type: Type.STRING,
          description: 'One of "video_style", "workflow", "writing", "automation", or "custom".',
        },
        description: {
          type: Type.STRING,
          description: 'Short 1-2 sentence summary of what this skill does and when to use it.',
        },
        instructions: {
          type: Type.STRING,
          description: 'Complete detailed rules, steps, formatting, tone, or motion choreography the AI must follow.',
        },
        triggerMode: {
          type: Type.STRING,
          description: '"always" (applied on every relevant turn automatically) or "on_demand" (applied when asked or topic matches).',
        },
        useAttachedVideo: {
          type: Type.BOOLEAN,
          description:
            'Set to true when a reference video is attached in chat and the user asked to learn/save its animation style as a reusable Skill.',
        },
      },
      required: ['name', 'instructions'],
    },
  },
  {
    name: 'skill_list',
    description: 'List all custom & built-in AI Skills learned by the assistant, including their status, category, and IDs.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'skill_toggle',
    description: 'Enable or disable an existing Skill by ID or name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skillQuery: { type: Type.STRING, description: 'Skill ID or name.' },
        enabled: { type: Type.BOOLEAN, description: 'true to enable, false to disable.' },
      },
      required: ['skillQuery', 'enabled'],
    },
  },
  {
    name: 'skill_delete',
    description: 'Delete a saved Skill by ID or name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skillQuery: { type: Type.STRING, description: 'Skill ID or name.' },
      },
      required: ['skillQuery'],
    },
  },
];

function inferRequestedDurationSec(promptText: string, explicitTargetSec?: number): number | undefined {
  if (explicitTargetSec && Number.isFinite(explicitTargetSec) && explicitTargetSec > 2) {
    return Math.min(explicitTargetSec, 900);
  }
  const minuteMatch = promptText.match(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(?:min|minute|minutes|মিনিট)/i);
  if (minuteMatch) {
    const a = parseFloat(minuteMatch[1]);
    const b = minuteMatch[2] ? parseFloat(minuteMatch[2]) : a;
    const mins = (a + b) / 2;
    if (Number.isFinite(mins) && mins > 0) {
      return Math.min(Math.round(mins * 60), 900);
    }
  }
  return undefined;
}

function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function getFacebookSessionFromRequest(req: express.Request): FacebookSessionData | null {
  const headerId = req.headers['x-facebook-session'];
  if (typeof headerId === 'string' && facebookSessions.has(headerId)) {
    return facebookSessions.get(headerId) || null;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)fb_session=([^;]+)/);
  if (match && match[1] && facebookSessions.has(match[1])) {
    return facebookSessions.get(match[1]) || null;
  }
  return null;
}

function getFacebookSessionIdFromRequest(req: express.Request): string | null {
  const headerId = req.headers['x-facebook-session'];
  if (typeof headerId === 'string' && facebookSessions.has(headerId)) {
    return headerId;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)fb_session=([^;]+)/);
  if (match && match[1] && facebookSessions.has(match[1])) {
    return match[1];
  }
  return null;
}

function getYoutubeSessionFromRequest(req: express.Request): YoutubeSessionData | null {
  const headerId = req.headers['x-youtube-session'];
  if (typeof headerId === 'string' && youtubeSessions.has(headerId)) {
    return youtubeSessions.get(headerId) || null;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)yt_session=([^;]+)/);
  if (match && match[1] && youtubeSessions.has(match[1])) {
    return youtubeSessions.get(match[1]) || null;
  }
  return null;
}

function getYoutubeSessionIdFromRequest(req: express.Request): string | null {
  const headerId = req.headers['x-youtube-session'];
  if (typeof headerId === 'string' && youtubeSessions.has(headerId)) {
    return headerId;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)yt_session=([^;]+)/);
  if (match && match[1] && youtubeSessions.has(match[1])) {
    return match[1];
  }
  return null;
}

function getLinkedInSessionFromRequest(req: express.Request): LinkedinSessionData | null {
  const headerId = req.headers['x-linkedin-session'];
  if (typeof headerId === 'string' && linkedinSessions.has(headerId)) {
    return linkedinSessions.get(headerId) || null;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)li_session=([^;]+)/);
  if (match && match[1] && linkedinSessions.has(match[1])) {
    return linkedinSessions.get(match[1]) || null;
  }
  return null;
}

function getLinkedInSessionIdFromRequest(req: express.Request): string | null {
  const headerId = req.headers['x-linkedin-session'];
  if (typeof headerId === 'string' && linkedinSessions.has(headerId)) {
    return headerId;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)li_session=([^;]+)/);
  if (match && match[1] && linkedinSessions.has(match[1])) {
    return match[1];
  }
  return null;
}

function getTelegramSessionFromRequest(req: express.Request): TelegramSessionData | null {
  const headerId = req.headers['x-telegram-session'];
  if (typeof headerId === 'string' && telegramSessions.has(headerId)) {
    return telegramSessions.get(headerId) || null;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)tg_session=([^;]+)/);
  if (match && match[1] && telegramSessions.has(match[1])) {
    return telegramSessions.get(match[1]) || null;
  }
  return null;
}

function getTelegramSessionIdFromRequest(req: express.Request): string | null {
  const headerId = req.headers['x-telegram-session'];
  if (typeof headerId === 'string' && telegramSessions.has(headerId)) {
    return headerId;
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)tg_session=([^;]+)/);
  if (match && match[1] && telegramSessions.has(match[1])) {
    return match[1];
  }
  return null;
}

function decodeHeaderSafe(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const app = express();
app.use(express.json({ limit: '45mb' }));

// Claude-Style Custom Skills & Video Style Learning API
app.get('/api/skills', (_req, res) => {
  try {
    res.json({ skills: listSkills() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load skills' });
  }
});

app.post('/api/skills', (req, res) => {
  try {
    const body = req.body as {
      name?: string;
      slug?: string;
      category?: SkillCategory;
      description?: string;
      instructions?: string;
      enabled?: boolean;
      triggerMode?: 'always' | 'on_demand';
      videoStyle?: Partial<VideoStyleSpec>;
      sourceVideoName?: string;
    };
    if (!body?.name?.trim() || !body?.instructions?.trim()) {
      res.status(400).json({ error: 'Skill name and instructions are required.' });
      return;
    }
    const skill = createSkill({
      name: body.name,
      slug: body.slug,
      category: body.category,
      description: body.description,
      instructions: body.instructions,
      enabled: body.enabled,
      triggerMode: body.triggerMode,
      videoStyle: body.videoStyle,
      sourceVideoName: body.sourceVideoName,
    });
    res.json({ skill });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create skill' });
  }
});

app.patch('/api/skills/:id', (req, res) => {
  try {
    const updated = updateSkill(req.params.id, req.body || {});
    if (!updated) {
      res.status(404).json({ error: 'Skill not found.' });
      return;
    }
    res.json({ skill: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update skill' });
  }
});

app.delete('/api/skills/:id', (req, res) => {
  try {
    const ok = deleteSkill(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Skill not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete skill' });
  }
});

app.post('/api/skills/analyze-video', async (req, res) => {
  try {
    const {
      videoBase64,
      mimeType,
      name,
      userNote,
      sourceVideoName,
      language,
      autoSave,
      triggerMode,
    } = req.body as {
      videoBase64?: string;
      mimeType?: string;
      name?: string;
      userNote?: string;
      sourceVideoName?: string;
      language?: 'bn' | 'en';
      autoSave?: boolean;
      triggerMode?: 'always' | 'on_demand';
    };

    if (!videoBase64 || videoBase64.trim().length < 64) {
      res.status(400).json({ error: 'Valid reference video data is required.' });
      return;
    }

    const analysis = await analyzeReferenceVideoToStyleSpec(ai, {
      videoBase64,
      mimeType: mimeType || 'video/mp4',
      name,
      userNote,
      language,
    });

    if (autoSave === false) {
      res.json({ analysis });
      return;
    }

    const skill = createSkill({
      name: analysis.name,
      category: 'video_style',
      description: analysis.description,
      instructions: analysis.instructions,
      enabled: true,
      triggerMode: triggerMode === 'always' ? 'always' : 'on_demand',
      videoStyle: analysis.videoStyle,
      sourceVideoName: sourceVideoName || name || 'Reference Video',
    });

    res.json({ skill, analysis });
  } catch (error) {
    console.error('Analyze video skill error:', error);
    if (isQuotaOrRateLimitError(error)) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        error: 'Gemini API rate limit reached while analyzing video. Please wait a moment and try again.',
      });
      return;
    }
    res.status(500).json({
      error: extractReadableGeminiError(error, 'Failed to analyze reference video style'),
    });
  }
});

// Connector provider metadata & callback URLs
app.get('/api/connectors/providers', (req, res) => {
  const origin = getRequestAppOrigin(req);
  const youtubeClientId = (process.env.YOUTUBE_CLIENT_ID || '').trim();
  const facebookAppId = (process.env.FACEBOOK_APP_ID || '').trim();
  const linkedinClientId = (process.env.LINKEDIN_CLIENT_ID || '').trim();
  res.json({
    facebookConfigured: isFacebookConfigured(),
    facebookAppId,
    facebookCallbackUrl: getFacebookRedirectUri(origin),
    youtubeConfigured: isYoutubeConfigured(),
    youtubeClientId,
    youtubeCallbackUrl: getYoutubeRedirectUri(origin),
    linkedinConfigured: isLinkedInConfigured(),
    linkedinClientId,
    linkedinCallbackUrl: getLinkedInRedirectUri(origin),
    telegramConfigured: isTelegramConfigured(),
    telegramBotConfigured: isTelegramBotEnvConfigured(),
    appUrl: origin,
  });
});

// Dedicated YouTube Data API v3 OAuth URL constructor
app.get('/api/auth/youtube/url', (req, res) => {
  const origin = getRequestAppOrigin(req);
  const redirectUri = getYoutubeRedirectUri(origin);
  const youtubeClientId = (process.env.YOUTUBE_CLIENT_ID || '').trim();

  if (!isYoutubeConfigured()) {
    res.status(400).json({
      error:
        'YouTube OAuth credentials (YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET) are not configured in Settings > Secrets yet.',
      needsConfig: true,
      callbackUrl: redirectUri,
    });
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  oauthPendingStates.set(state, {
    provider: 'youtube',
    createdAt: Date.now(),
    redirectUri,
  });
  for (const [key, entry] of oauthPendingStates.entries()) {
    if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
      oauthPendingStates.delete(key);
    }
  }
  for (const [key, entry] of oauthCompletedResults.entries()) {
    if (Date.now() - entry.createdAt > 5 * 60 * 1000) {
      oauthCompletedResults.delete(key);
    }
  }

  const loginHint = typeof req.query.loginHint === 'string' ? req.query.loginHint : undefined;
  const url = buildYoutubeAuthUrl(state, redirectUri, loginHint);
  console.log(`[YouTube OAuth] auth URL built origin=${origin} redirectUri=${redirectUri}`);
  res.json({ url, state, callbackUrl: redirectUri, youtubeClientId });
});

// Poll endpoint for environments where window.opener is severed (e.g. Mobile Chrome / COOP / iframe)
app.get('/api/auth/youtube/status', (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (!state) {
    res.status(400).json({ status: 'expired', error: 'Missing state parameter.' });
    return;
  }

  const completed = oauthCompletedResults.get(state);
  if (completed) {
    oauthCompletedResults.delete(state);
    res.json(completed);
    return;
  }

  if (oauthPendingStates.has(state)) {
    res.json({ status: 'pending' });
    return;
  }

  res.json({ status: 'expired' });
});

// Restore YouTube session on page load when cookie is present
app.get('/api/auth/youtube/session', (req, res) => {
  const sessionId = getYoutubeSessionIdFromRequest(req);
  const session = sessionId ? youtubeSessions.get(sessionId) || null : null;
  if (!session || !sessionId) {
    res.json({ connected: false });
    return;
  }
  const hasUploadScope = session.grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE);
  res.json({
    connected: true,
    sessionId,
    grantedScopes: session.grantedScopes,
    hasUploadScope,
    profile: {
      channelId: session.channel?.id || '',
      title: session.channel?.title || 'YouTube Account',
      customUrl: session.channel?.customUrl,
      thumbnailUrl: session.channel?.thumbnailUrl,
      subscriberCount: session.channel?.subscriberCount,
      videoCount: session.channel?.videoCount,
      grantedScopes: session.grantedScopes,
      hasUploadScope,
    },
  });
});

// Dedicated YouTube OAuth Callback (handles both with and without trailing slash)
const youtubeCallbackHandler = async (req: express.Request, res: express.Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const oauthError =
    typeof req.query.error_description === 'string'
      ? req.query.error_description
      : typeof req.query.error === 'string'
      ? req.query.error
      : '';

  if (oauthError || !code) {
    const errMsg =
      oauthError === 'access_denied'
        ? 'YouTube permission was denied or your Google account is not added to Test Users in Google Cloud OAuth Consent Screen.'
        : oauthError || 'Missing authorization code.';
    if (state) {
      oauthPendingStates.delete(state);
      oauthCompletedResults.set(state, {
        status: 'error',
        error: errMsg,
        createdAt: Date.now(),
      });
    }
    res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>YouTube connection failed</h3>
        <p>${errMsg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'youtube', error: ${JSON.stringify(errMsg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
            setTimeout(() => window.close(), 1200);
          }
        </script>
      </body></html>
    `);
    return;
  }

  const pendingState = state ? oauthPendingStates.get(state) : undefined;
  if (!state || !pendingState || pendingState.provider !== 'youtube') {
    const errMsg = 'Invalid or expired YouTube OAuth state parameter. Please return to the app and tap Connect YouTube again.';
    res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>YouTube OAuth Error</h3>
        <p>${errMsg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'youtube', error: ${JSON.stringify(errMsg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
            setTimeout(() => window.close(), 1200);
          }
        </script>
      </body></html>
    `);
    return;
  }
  oauthPendingStates.delete(state);

  try {
    const callbackRedirectUri =
      pendingState.redirectUri || getYoutubeRedirectUri(getRequestAppOrigin(req));
    const session = await exchangeYoutubeCode(code, callbackRedirectUri);
    const sessionId = crypto.randomBytes(24).toString('hex');
    youtubeSessions.set(sessionId, session);
    persistAllSessions();

    const isHttps =
      callbackRedirectUri.startsWith('https://') ||
      (process.env.APP_URL || '').startsWith('https://') ||
      req.secure;
    if (isHttps) {
      res.cookie('yt_session', sessionId, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 24 * 60 * 60 * 1000,
      });
    }

    const hasUploadScope = session.grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE);
    const publicProfile = {
      channelId: session.channel?.id || '',
      title: session.channel?.title || 'YouTube Account',
      customUrl: session.channel?.customUrl,
      thumbnailUrl: session.channel?.thumbnailUrl,
      subscriberCount: session.channel?.subscriberCount,
      videoCount: session.channel?.videoCount,
      grantedScopes: session.grantedScopes,
      hasUploadScope,
    };

    oauthCompletedResults.set(state, {
      status: 'success',
      sessionId,
      profile: publicProfile,
      grantedScopes: session.grantedScopes,
      hasUploadScope,
      createdAt: Date.now(),
    });

    res.send(`
      <html>
        <body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;text-align:center;">
          <h2>YouTube Connected!</h2>
          <p><strong>${publicProfile.title}</strong> সফলভাবে কানেক্ট হয়েছে।</p>
          <p style="color:#475569;font-size:14px;">এই উইন্ডোটি বন্ধ করে Konekt অ্যাপে ফিরে যান।</p>
          <button onclick="window.close()" style="margin-top:12px;padding:10px 20px;border-radius:10px;border:0;background:#e11d48;color:#fff;font-size:14px;cursor:pointer;">Close Tab / উইন্ডো বন্ধ করুন</button>
          <script>
            var payload = {
              type: 'OAUTH_AUTH_SUCCESS',
              provider: 'youtube',
              sessionId: ${JSON.stringify(sessionId)},
              profile: ${JSON.stringify(publicProfile)},
              grantedScopes: ${JSON.stringify(session.grantedScopes)},
              hasUploadScope: ${JSON.stringify(hasUploadScope)}
            };
            try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
            if (window.opener) {
              window.opener.postMessage(payload, '*');
              window.close();
            }
          </script>
        </body>
      </html>
    `);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'YouTube OAuth token exchange failed';
    oauthCompletedResults.set(state, {
      status: 'error',
      error: msg,
      createdAt: Date.now(),
    });
    res.status(500).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>YouTube OAuth Error</h3>
        <p>${msg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'youtube', error: ${JSON.stringify(msg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
          }
        </script>
      </body></html>
    `);
  }
};

app.get(['/auth/youtube/callback', '/auth/youtube/callback/'], youtubeCallbackHandler);

app.post('/api/auth/youtube/logout', (req, res) => {
  const sessionId = getYoutubeSessionIdFromRequest(req);
  if (sessionId) {
    youtubeSessions.delete(sessionId);
    persistAllSessions();
  }
  res.clearCookie('yt_session', { sameSite: 'none', secure: true });
  res.json({ success: true });
});

// Third-Party OAuth: Facebook URL constructor
app.get('/api/auth/facebook/url', (req, res) => {
  const origin = getRequestAppOrigin(req);
  const redirectUri = getFacebookRedirectUri(origin);
  const facebookAppId = (process.env.FACEBOOK_APP_ID || '').trim();

  if (!isFacebookConfigured()) {
    res.status(400).json({
      error:
        'Facebook App credentials (FACEBOOK_APP_ID / FACEBOOK_APP_SECRET) are not configured in Settings > Secrets yet.',
      needsConfig: true,
      callbackUrl: redirectUri,
    });
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  oauthPendingStates.set(state, {
    provider: 'facebook',
    createdAt: Date.now(),
    redirectUri,
  });
  for (const [key, entry] of oauthPendingStates.entries()) {
    if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
      oauthPendingStates.delete(key);
    }
  }
  for (const [key, entry] of oauthCompletedResults.entries()) {
    if (Date.now() - entry.createdAt > 5 * 60 * 1000) {
      oauthCompletedResults.delete(key);
    }
  }

  const url = buildFacebookAuthUrl(state, redirectUri);
  res.json({ url, state, callbackUrl: redirectUri, facebookAppId });
});

app.get('/api/auth/facebook/status', (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (!state) {
    res.status(400).json({ status: 'expired', error: 'Missing state parameter.' });
    return;
  }

  const completed = oauthCompletedResults.get(state);
  if (completed) {
    oauthCompletedResults.delete(state);
    res.json(completed);
    return;
  }

  if (oauthPendingStates.has(state)) {
    res.json({ status: 'pending' });
    return;
  }

  res.json({ status: 'expired' });
});

function serializeFacebookProfile(session: FacebookSessionData) {
  return {
    id: session.userId,
    name: session.userName,
    pages: session.pages.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
    })),
    grantedPermissions: session.grantedPermissions,
    missingPermissions: session.missingPermissions,
  };
}

app.get('/api/auth/facebook/session', async (req, res) => {
  const sessionId = getFacebookSessionIdFromRequest(req);
  const session = sessionId ? facebookSessions.get(sessionId) || null : null;
  if (!session || !sessionId) {
    res.json({ connected: false });
    return;
  }
  if (session.grantedPermissions === undefined) {
    const perms = await inspectFacebookTokenPermissions(session.accessToken);
    if (perms.grantedPermissions) {
      session.grantedPermissions = perms.grantedPermissions;
      session.missingPermissions = perms.missingPermissions;
      persistAllSessions();
    }
  }
  res.json({
    connected: true,
    sessionId,
    profile: serializeFacebookProfile(session),
  });
});

// Direct Facebook Page / User Access Token connection (verifies live against Meta Graph API)
app.post('/api/auth/facebook/token', async (req, res) => {
  const { accessToken, pageId } = req.body as {
    accessToken?: string;
    pageId?: string;
  };
  if (!accessToken || !accessToken.trim()) {
    res.status(400).json({ error: 'Facebook access token is required.' });
    return;
  }

  try {
    const session = await buildFacebookSessionFromToken(accessToken, pageId);
    if (session.pages.length === 0) {
      res.status(400).json({
        error:
          'This token has no managed Facebook Pages. Please supply a Page Access Token or User Token with pages_manage_posts & pages_show_list permissions.',
      });
      return;
    }
    const sessionId = crypto.randomBytes(24).toString('hex');
    facebookSessions.set(sessionId, session);
    persistAllSessions();

    const origin = getRequestAppOrigin(req);
    const isHttps = origin.startsWith('https://') || req.secure;
    if (isHttps) {
      res.cookie('fb_session', sessionId, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 24 * 60 * 60 * 1000,
      });
    }

    res.json({
      connected: true,
      sessionId,
      profile: serializeFacebookProfile(session),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to verify Facebook access token.',
    });
  }
});

// Third-Party OAuth: Facebook Callback (handles both with and without trailing slash)
const facebookCallbackHandler = async (req: express.Request, res: express.Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const errorDesc =
    typeof req.query.error_description === 'string'
      ? req.query.error_description
      : typeof req.query.error === 'string'
      ? req.query.error
      : '';

  if (errorDesc || !code) {
    const errMsg = errorDesc || 'Missing authorization code.';
    if (state) {
      oauthPendingStates.delete(state);
      oauthCompletedResults.set(state, {
        status: 'error',
        error: errMsg,
        createdAt: Date.now(),
      });
    }
    res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>Facebook connection cancelled or failed</h3>
        <p>${errMsg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'facebook', error: ${JSON.stringify(errMsg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
            setTimeout(() => window.close(), 1200);
          }
        </script>
      </body></html>
    `);
    return;
  }

  const pendingState = state ? oauthPendingStates.get(state) : undefined;
  if (!state || !pendingState || pendingState.provider !== 'facebook') {
    const errMsg = 'Invalid or expired Facebook OAuth state parameter. Please return to the app and retry.';
    res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>Facebook OAuth Error</h3>
        <p>${errMsg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'facebook', error: ${JSON.stringify(errMsg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
            setTimeout(() => window.close(), 1200);
          }
        </script>
      </body></html>
    `);
    return;
  }
  oauthPendingStates.delete(state);

  try {
    const callbackRedirectUri =
      pendingState.redirectUri || getFacebookRedirectUri(getRequestAppOrigin(req));
    const session = await exchangeFacebookCode(code, callbackRedirectUri);
    const sessionId = crypto.randomBytes(24).toString('hex');
    facebookSessions.set(sessionId, session);
    persistAllSessions();

    const isHttps =
      callbackRedirectUri.startsWith('https://') ||
      (process.env.APP_URL || '').startsWith('https://') ||
      req.secure;
    if (isHttps) {
      res.cookie('fb_session', sessionId, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 24 * 60 * 60 * 1000,
      });
    }

    const publicProfile = serializeFacebookProfile(session);

    oauthCompletedResults.set(state, {
      status: 'success',
      sessionId,
      profile: publicProfile,
      grantedScopes: ['pages_manage_posts'],
      hasUploadScope: session.pages.length > 0,
      createdAt: Date.now(),
    });

    res.send(`
      <html>
        <body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;text-align:center;">
          <h2>Facebook Connected!</h2>
          <p><strong>${publicProfile.name}</strong> (${publicProfile.pages.length} Pages) সফলভাবে কানেক্ট হয়েছে।</p>
          <p style="color:#475569;font-size:14px;">এই উইন্ডোটি বন্ধ করে Konekt অ্যাপে ফিরে যান।</p>
          <button onclick="window.close()" style="margin-top:12px;padding:10px 20px;border-radius:10px;border:0;background:#2563eb;color:#fff;font-size:14px;cursor:pointer;">Close Tab / উইন্ডো বন্ধ করুন</button>
          <script>
            var payload = {
              type: 'OAUTH_AUTH_SUCCESS',
              provider: 'facebook',
              sessionId: ${JSON.stringify(sessionId)},
              profile: ${JSON.stringify(publicProfile)}
            };
            try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
            if (window.opener) {
              window.opener.postMessage(payload, '*');
              window.close();
            }
          </script>
        </body>
      </html>
    `);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Facebook OAuth failed';
    oauthCompletedResults.set(state, {
      status: 'error',
      error: msg,
      createdAt: Date.now(),
    });
    res.status(500).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>Facebook OAuth Error</h3>
        <p>${msg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'facebook', error: ${JSON.stringify(msg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
          }
        </script>
      </body></html>
    `);
  }
};

app.get(['/auth/facebook/callback', '/auth/facebook/callback/'], facebookCallbackHandler);

app.post('/api/auth/facebook/logout', (req, res) => {
  const sessionId = getFacebookSessionIdFromRequest(req);
  if (sessionId) {
    facebookSessions.delete(sessionId);
    persistAllSessions();
  }
  res.clearCookie('fb_session', { sameSite: 'none', secure: true });
  res.json({ success: true });
});

// Third-Party OAuth: LinkedIn URL constructor
app.get('/api/auth/linkedin/url', (req, res) => {
  const origin = getRequestAppOrigin(req);
  const redirectUri = getLinkedInRedirectUri(origin);
  const linkedinClientId = (process.env.LINKEDIN_CLIENT_ID || '').trim();

  if (!isLinkedInConfigured()) {
    res.status(400).json({
      error:
        'LinkedIn App credentials (LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET) are not configured in Settings > Secrets yet.',
      needsConfig: true,
      callbackUrl: redirectUri,
    });
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  oauthPendingStates.set(state, {
    provider: 'linkedin',
    createdAt: Date.now(),
    redirectUri,
  });
  for (const [key, entry] of oauthPendingStates.entries()) {
    if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
      oauthPendingStates.delete(key);
    }
  }
  for (const [key, entry] of oauthCompletedResults.entries()) {
    if (Date.now() - entry.createdAt > 5 * 60 * 1000) {
      oauthCompletedResults.delete(key);
    }
  }

  const url = buildLinkedInAuthUrl(state, redirectUri);
  res.json({ url, state, callbackUrl: redirectUri, linkedinClientId });
});

app.get('/api/auth/linkedin/status', (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (!state) {
    res.status(400).json({ status: 'expired', error: 'Missing state parameter.' });
    return;
  }

  const completed = oauthCompletedResults.get(state);
  if (completed) {
    oauthCompletedResults.delete(state);
    res.json(completed);
    return;
  }

  if (oauthPendingStates.has(state)) {
    res.json({ status: 'pending' });
    return;
  }

  res.json({ status: 'expired' });
});

app.get('/api/auth/linkedin/session', (req, res) => {
  const sessionId = getLinkedInSessionIdFromRequest(req);
  const session = sessionId ? linkedinSessions.get(sessionId) || null : null;
  if (!session || !sessionId) {
    res.json({ connected: false });
    return;
  }
  res.json({
    connected: true,
    sessionId,
    profile: {
      id: session.userId,
      authorUrn: session.authorUrn,
      name: session.name,
      email: session.email,
      pictureUrl: session.pictureUrl,
      grantedScopes: session.grantedScopes,
      hasSocialScope: true,
    },
  });
});

// Direct LinkedIn Access Token connection
app.post('/api/auth/linkedin/token', async (req, res) => {
  const { accessToken, memberId } = req.body as {
    accessToken?: string;
    memberId?: string;
  };
  if (!accessToken || !accessToken.trim()) {
    res.status(400).json({ error: 'LinkedIn access token is required.' });
    return;
  }

  try {
    const session = await buildLinkedInSessionFromToken(
      accessToken,
      undefined,
      ['openid', 'profile', 'w_member_social'],
      memberId
    );
    const sessionId = crypto.randomBytes(24).toString('hex');
    linkedinSessions.set(sessionId, session);
    persistAllSessions();

    const origin = getRequestAppOrigin(req);
    const isHttps = origin.startsWith('https://') || req.secure;
    if (isHttps) {
      res.cookie('li_session', sessionId, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 24 * 60 * 60 * 1000,
      });
    }

    res.json({
      connected: true,
      sessionId,
      profile: {
        id: session.userId,
        authorUrn: session.authorUrn,
        name: session.name,
        email: session.email,
        pictureUrl: session.pictureUrl,
        grantedScopes: session.grantedScopes,
        hasSocialScope: true,
      },
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to verify LinkedIn access token.',
    });
  }
});

// Third-Party OAuth: LinkedIn Callback (handles both with and without trailing slash)
const linkedinCallbackHandler = async (req: express.Request, res: express.Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const errorDesc =
    typeof req.query.error_description === 'string'
      ? req.query.error_description
      : typeof req.query.error === 'string'
      ? req.query.error
      : '';

  if (errorDesc || !code) {
    const errMsg = errorDesc || 'Missing authorization code.';
    if (state) {
      oauthPendingStates.delete(state);
      oauthCompletedResults.set(state, {
        status: 'error',
        error: errMsg,
        createdAt: Date.now(),
      });
    }
    res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>LinkedIn connection cancelled or failed</h3>
        <p>${errMsg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'linkedin', error: ${JSON.stringify(errMsg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
            setTimeout(() => window.close(), 1200);
          }
        </script>
      </body></html>
    `);
    return;
  }

  const pendingState = state ? oauthPendingStates.get(state) : undefined;
  if (!state || !pendingState || pendingState.provider !== 'linkedin') {
    const errMsg =
      'Invalid or expired LinkedIn OAuth state parameter. Please return to the app and retry.';
    res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>LinkedIn OAuth Error</h3>
        <p>${errMsg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'linkedin', error: ${JSON.stringify(errMsg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
            setTimeout(() => window.close(), 1200);
          }
        </script>
      </body></html>
    `);
    return;
  }
  oauthPendingStates.delete(state);

  try {
    const callbackRedirectUri =
      pendingState.redirectUri || getLinkedInRedirectUri(getRequestAppOrigin(req));
    const session = await exchangeLinkedInCode(code, callbackRedirectUri);
    const sessionId = crypto.randomBytes(24).toString('hex');
    linkedinSessions.set(sessionId, session);
    persistAllSessions();

    const isHttps =
      callbackRedirectUri.startsWith('https://') ||
      (process.env.APP_URL || '').startsWith('https://') ||
      req.secure;
    if (isHttps) {
      res.cookie('li_session', sessionId, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 24 * 60 * 60 * 1000,
      });
    }

    const publicProfile = {
      id: session.userId,
      authorUrn: session.authorUrn,
      name: session.name,
      email: session.email,
      pictureUrl: session.pictureUrl,
      grantedScopes: session.grantedScopes,
      hasSocialScope: true,
    };

    oauthCompletedResults.set(state, {
      status: 'success',
      sessionId,
      profile: publicProfile,
      grantedScopes: session.grantedScopes,
      hasUploadScope: true,
      createdAt: Date.now(),
    });

    res.send(`
      <html>
        <body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;text-align:center;">
          <h2>LinkedIn Connected!</h2>
          <p><strong>${publicProfile.name}</strong> সফলভাবে কানেক্ট হয়েছে।</p>
          <p style="color:#475569;font-size:14px;">এই উইন্ডোটি বন্ধ করে Konekt অ্যাপে ফিরে যান।</p>
          <button onclick="window.close()" style="margin-top:12px;padding:10px 20px;border-radius:10px;border:0;background:#0369a1;color:#fff;font-size:14px;cursor:pointer;">Close Tab / উইন্ডো বন্ধ করুন</button>
          <script>
            var payload = {
              type: 'OAUTH_AUTH_SUCCESS',
              provider: 'linkedin',
              sessionId: ${JSON.stringify(sessionId)},
              profile: ${JSON.stringify(publicProfile)}
            };
            try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
            if (window.opener) {
              window.opener.postMessage(payload, '*');
              window.close();
            }
          </script>
        </body>
      </html>
    `);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LinkedIn OAuth failed';
    oauthCompletedResults.set(state, {
      status: 'error',
      error: msg,
      createdAt: Date.now(),
    });
    res.status(500).send(`
      <html><body style="font-family:sans-serif;padding:24px;max-width:480px;margin:auto;">
        <h3>LinkedIn OAuth Error</h3>
        <p>${msg}</p>
        <script>
          var payload = { type: 'OAUTH_AUTH_ERROR', provider: 'linkedin', error: ${JSON.stringify(msg)} };
          try { if (typeof BroadcastChannel !== 'undefined') { new BroadcastChannel('konekt_oauth_channel').postMessage(payload); } } catch (e) {}
          if (window.opener) {
            window.opener.postMessage(payload, '*');
          }
        </script>
      </body></html>
    `);
  }
};

app.get(['/auth/linkedin/callback', '/auth/linkedin/callback/'], linkedinCallbackHandler);

app.post('/api/auth/linkedin/logout', (req, res) => {
  const sessionId = getLinkedInSessionIdFromRequest(req);
  if (sessionId) {
    linkedinSessions.delete(sessionId);
    persistAllSessions();
  }
  res.clearCookie('li_session', { sameSite: 'none', secure: true });
  res.json({ success: true });
});

// Telegram Authentication & Session Endpoints (MTProto Phone+OTP+2FA + Optional Env Bot)
app.post('/api/auth/telegram/send-code', async (req, res) => {
  try {
    const { phoneNumber } = req.body as { phoneNumber?: string };
    const result = await startTelegramPhoneLogin(phoneNumber || '');
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to send Telegram verification code.',
    });
  }
});

app.post('/api/auth/telegram/verify', async (req, res) => {
  try {
    const { loginToken, phoneCode, password } = req.body as {
      loginToken?: string;
      phoneCode?: string;
      password?: string;
    };
    if (!loginToken) {
      res.status(400).json({ error: 'loginToken is required.' });
      return;
    }

    const result = await completeTelegramPhoneLogin({
      loginToken,
      phoneCode,
      password,
    });

    if (result.needsPassword) {
      res.json({ needsPassword: true });
      return;
    }

    if (!result.session || !result.profile) {
      res.status(500).json({ error: 'Failed to finalize Telegram session.' });
      return;
    }

    const sessionId = crypto.randomBytes(24).toString('hex');
    telegramSessions.set(sessionId, result.session);
    persistAllSessions();

    res.cookie('tg_session', sessionId, {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      sessionId,
      profile: result.profile,
    });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to verify Telegram login.',
    });
  }
});

app.post('/api/auth/telegram/bot-connect', async (_req, res) => {
  try {
    const { session, profile } = await connectTelegramEnvBot();
    const sessionId = crypto.randomBytes(24).toString('hex');
    telegramSessions.set(sessionId, session);
    persistAllSessions();

    res.cookie('tg_session', sessionId, {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      sessionId,
      profile,
    });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to connect Telegram Bot.',
    });
  }
});

app.get('/api/auth/telegram/session', (req, res) => {
  const sessionId = getTelegramSessionIdFromRequest(req);
  if (!sessionId) {
    res.json({ connected: false });
    return;
  }
  const session = telegramSessions.get(sessionId)!;
  res.json({
    connected: true,
    sessionId,
    profile: {
      mode: session.mode,
      id: session.userId,
      name: session.name,
      username: session.username,
      phone: session.phone,
      chats: session.chats,
    },
  });
});

app.post('/api/auth/telegram/logout', (req, res) => {
  const sessionId = getTelegramSessionIdFromRequest(req);
  if (sessionId) {
    telegramSessions.delete(sessionId);
    persistAllSessions();
  }
  res.clearCookie('tg_session', { sameSite: 'none', secure: true });
  res.json({ success: true });
});

// Chat endpoint powered by Gemini 4 Hydrogen with multi-app Connectors
app.post('/api/chat', async (req, res) => {
  try {
    const accessToken = extractBearerToken(req.headers.authorization);
    const fbSession = getFacebookSessionFromRequest(req);
    const ytSession = getYoutubeSessionFromRequest(req);
    const liSession = getLinkedInSessionFromRequest(req);
    const tgSession = getTelegramSessionFromRequest(req);

    interface IncomingAttachment {
      name: string;
      mimeType: string;
      size?: number;
      kind?: string;
      dataBase64?: string;
    }

    const {
      messages,
      connectors,
      customConnectors,
      language,
      userEmail,
      timezoneOffsetMinutes,
      timezoneName,
      userLocalDateTime,
    } = req.body as {
      messages: Array<{
        role: 'user' | 'assistant';
        text: string;
        attachments?: IncomingAttachment[];
      }>;
      connectors?: {
        gmail?: boolean;
        drive?: boolean;
        youtube?: boolean;
        web?: boolean;
        facebook?: boolean;
        linkedin?: boolean;
        telegram?: boolean;
        remotion?: boolean;
      };
      customConnectors?: Array<{
        id: string;
        name: string;
        url: string;
        kind: 'mcp_server' | 'website_source' | 'webhook_action';
        description: string;
        enabled: boolean;
        apiKey?: string;
        mcpTools?: Array<{
          name: string;
          description?: string;
          inputSchema?: Record<string, unknown>;
        }>;
      }>;
      language?: 'bn' | 'en';
      userEmail?: string;
      timezoneOffsetMinutes?: number;
      timezoneName?: string;
      userLocalDateTime?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const gmailEnabled = Boolean(connectors?.gmail);
    const driveEnabled = Boolean(connectors?.drive);
    const youtubeEnabled = Boolean(connectors?.youtube);
    const webEnabled = Boolean(connectors?.web);
    const facebookEnabled = Boolean(connectors?.facebook);
    const linkedinEnabled = Boolean(connectors?.linkedin);
    const telegramEnabled = Boolean(connectors?.telegram);
    const remotionEnabled = connectors?.remotion !== false;

    const activeCustom = Array.isArray(customConnectors)
      ? customConnectors.filter((c) => c.enabled && c.url && c.name)
      : [];
    const activeMcpServers = activeCustom.filter((c) => c.kind === 'mcp_server');
    const activeWebSources = activeCustom.filter((c) => c.kind === 'website_source');
    const activeWebhooks = activeCustom.filter((c) => c.kind === 'webhook_action');

    const hydratedMcpServers = await Promise.all(
      activeMcpServers.map(async (srv) => {
        if (Array.isArray(srv.mcpTools) && srv.mcpTools.length > 0) {
          return srv;
        }
        try {
          const disc = await withTimeout(
            discoverMcpServer(srv.url, srv.apiKey),
            6000,
            `MCP discovery (${srv.name})`
          );
          return {
            ...srv,
            url: disc.resolvedUrl,
            mcpTools: disc.tools,
          };
        } catch {
          return srv;
        }
      })
    );

    const activeDeclarations: FunctionDeclaration[] = [];
    if (gmailEnabled) activeDeclarations.push(...GMAIL_TOOLS);
    if (driveEnabled) activeDeclarations.push(...DRIVE_TOOLS);
    if (youtubeEnabled) activeDeclarations.push(...YOUTUBE_TOOLS);
    if (webEnabled || activeWebSources.length > 0) activeDeclarations.push(...WEB_TOOLS);
    if (facebookEnabled) activeDeclarations.push(...FACEBOOK_TOOLS);
    if (linkedinEnabled) activeDeclarations.push(...LINKEDIN_TOOLS);
    if (telegramEnabled) activeDeclarations.push(...TELEGRAM_TOOLS);
    if (remotionEnabled) activeDeclarations.push(...REMOTION_TOOLS);
    activeDeclarations.push(...TTS_TOOLS);
    activeDeclarations.push(...SCHEDULE_TOOLS);
    activeDeclarations.push(...SKILL_TOOLS);
    if (activeWebhooks.length > 0) activeDeclarations.push(CUSTOM_WEBHOOK_TOOL);
    if (hydratedMcpServers.length > 0) activeDeclarations.push(...MCP_TOOLS);

    const useBuiltInSearch = youtubeEnabled || webEnabled;
    const useBuiltInUrlContext = youtubeEnabled || webEnabled || activeWebSources.length > 0;

    const mcpManifestLines = hydratedMcpServers.map((srv) => {
      const toolsText =
        Array.isArray(srv.mcpTools) && srv.mcpTools.length > 0
          ? srv.mcpTools
              .map((t) => {
                const props =
                  t.inputSchema && typeof t.inputSchema === 'object' && 'properties' in t.inputSchema
                    ? Object.keys((t.inputSchema.properties as Record<string, unknown>) || {})
                    : [];
                const reqFields =
                  t.inputSchema &&
                  typeof t.inputSchema === 'object' &&
                  Array.isArray((t.inputSchema as { required?: unknown[] }).required)
                    ? (t.inputSchema as { required: unknown[] }).required.map(String)
                    : [];
                return `      - ${t.name}(${props.join(', ')})${
                  reqFields.length ? ` [required: ${reqFields.join(', ')}]` : ''
                }: ${t.description || ''}`;
              })
              .join('\n')
          : '      - (Call mcp_list_tools to inspect tools)';
      return `  * [mcp_server] id="${srv.id}" name="${srv.name}" url="${srv.url}"${
        srv.description ? ` — ${srv.description}` : ''
      }\n${toolsText}`;
    });

    const otherCustomLines = activeCustom
      .filter((c) => c.kind !== 'mcp_server')
      .map(
        (c) =>
          `  * [${c.kind}] id="${c.id}" name="${c.name}" url="${c.url}" (${c.description || 'User connected app/site'})`
      );

    const customLines =
      mcpManifestLines.length > 0 || otherCustomLines.length > 0
        ? [...mcpManifestLines, ...otherCustomLines].join('\n')
        : '  * None configured';

    const connectorStatusLines = [
      `- Gmail Connector: ${gmailEnabled ? (accessToken ? 'CONNECTED & ENABLED' : 'ENABLED (Needs Google Sign-In)') : 'DISABLED'}`,
      `- Google Drive Connector: ${driveEnabled ? (accessToken ? 'CONNECTED & ENABLED' : 'ENABLED (Needs Google Sign-In)') : 'DISABLED'}`,
      `- YouTube Connector: ${
        youtubeEnabled
          ? ytSession
            ? `CONNECTED via YouTube Data API OAuth (${ytSession.channel?.title || 'YouTube Channel'}${
                ytSession.grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE)
                  ? ', youtube.upload granted'
                  : ''
              })`
            : 'ENABLED (Public search/summary ready; user needs to click Connect YouTube in Connectors tab for channel info & auto-upload)'
          : 'DISABLED'
      }`,
      `- Web & Sites Connector: ${webEnabled ? 'ENABLED (Live Google Search + URL reader ready)' : 'DISABLED'}`,
      `- Facebook Connector: ${facebookEnabled ? (fbSession ? `CONNECTED as ${fbSession.userName} (${fbSession.pages.length} Pages)` : 'ENABLED (Needs Facebook Sign-In)') : 'DISABLED'}`,
      `- LinkedIn Connector: ${linkedinEnabled ? (liSession ? `CONNECTED as ${liSession.name} (${liSession.authorUrn})` : 'ENABLED (Needs LinkedIn Sign-In)') : 'DISABLED'}`,
      `- Telegram Connector: ${
        telegramEnabled
          ? tgSession
            ? `CONNECTED (${tgSession.mode} mode) as ${tgSession.name}${tgSession.username ? ` (@${tgSession.username})` : ''} — ${tgSession.chats.length} synced chats`
            : 'ENABLED (Needs Telegram Phone + OTP Login or Bot Connect in Connectors tab)'
          : 'DISABLED'
      }`,
      `- Remotion Video Studio: ${remotionEnabled ? 'ENABLED (Can create animated Remotion videos exportable as MP4)' : 'DISABLED'}`,
      `- Text-to-Voice Studio: ENABLED (Can generate natural spoken WAV voiceovers from any Bengali/English script or 2-speaker dialogue via generate_voiceover)`,
      `- Background Automation Scheduler: ENABLED (${listScheduledJobs().filter((j) => j.status === 'active').length} active scheduled jobs; runs autonomously on server even when user is offline)`,
      `- User Local Time Context: ${userLocalDateTime || new Date().toISOString()} (${timezoneName || 'UTC'}, offset ${Number.isFinite(timezoneOffsetMinutes) ? timezoneOffsetMinutes : 0} min)`,
      `- Custom App / Remote MCP / Site Connectors:\n${customLines}`,
      userEmail ? `- Signed-in Google Email: ${userEmail}` : '- Google Account: Not signed in yet.',
    ].join('\n');

    const systemInstruction = `You are Konekt AI, a multi-app personal workspace assistant similar to Claude AI with live Connectors and Remote MCP Servers.
Respond naturally in the same language the user writes in (Bengali/বাংলা if they write Bengali, English if they write English). Default UI language preference: ${language === 'en' ? 'English' : 'Bengali'}.

Current Connector Status:
${connectorStatusLines}

Operational Guidelines:
1. Only invoke tools for connectors that are ENABLED. If the user asks to use a disabled or unconnected service (like Gmail, Drive, YouTube upload, Facebook, LinkedIn, or Telegram before connecting), politely instruct them to enable or connect it in the Connectors tab.
2. For YouTube requests: use googleSearch and youtube_get_video_info to look up public videos and summarize them. When YouTube OAuth is connected, use youtube_get_my_channel to view channel stats, and use youtube_upload_video to propose auto-uploading the created Remotion MP4 video, an attached chat video, a Google Drive video (source: "drive_video"), OR a direct MP4 URL from a connected MCP server (source: "remote_url", remoteVideoUrl).
3. For Google Drive media/videos: when the user asks to bring, download, preview, or import a video/file from Google Drive into this chat, use drive_list_files (with mimePrefix: "video/" when looking for videos) and call drive_attach_to_chat({ fileId }) so the interactive player, download button, and YouTube/Facebook/LinkedIn/Telegram upload buttons appear directly in chat!
4. For Website / Custom Site Connectors: use fetch_website_content or urlContext/googleSearch to read public pages, articles, or connected sites.
5. For Connected Remote MCP Servers (such as Creator AI Studio): use mcp_call_tool({ connectorId, toolName, argumentsJson }) directly using the exact connectorId and tool names listed above. When a video creation MCP tool returns a jobId, check status via get_video_job_status or download_video to retrieve the final downloadUrl, share clickable links with the user, and if the user asks to publish that video to YouTube, Facebook, LinkedIn, or Telegram, pass source: "remote_url" and remoteVideoUrl to the corresponding upload tool!
6. For Custom Webhook Connectors (Zapier, Make, n8n, Slack, Discord, custom endpoints): call custom_webhook_send with the exact connectorId and JSON payload—it will ask for user confirmation first.
7. For Facebook: use facebook_get_profile, facebook_get_page_details (to inspect current bio/about, description, website, phone, emails, profile picture, and cover photo), and facebook_get_posts when connected. Use facebook_update_page_info to propose updating the Page bio (about), description, website, phone, email, or address; facebook_update_page_photo to propose changing the Page profile photo or cover photo from an attached chat image, Google Drive image (drive_list_files with mimePrefix: "image/"), or public image URL; facebook_publish_post to propose a text/link post; facebook_manage_post to edit, delete, or comment on an existing Page post; and facebook_upload_video to propose auto-uploading videos directly to a connected Facebook Page.
8. For LinkedIn: use linkedin_get_profile / linkedin_get_posts when connected, linkedin_publish_post to propose a LinkedIn text or article/link post, and linkedin_upload_video to propose auto-uploading the created Remotion MP4 video, an attached chat video, a Google Drive video, or a remote MP4 URL directly to LinkedIn (always confirmed by user first).
9. For Telegram: when connected, use telegram_list_chats to find the user's own channels, groups, supergroups, or Saved Messages ("me"), and telegram_read_channel_posts to inspect posts from any @channel or https://t.me/... link (and find message IDs). Use telegram_publish_post for text/link posts, telegram_upload_video for auto-uploading Remotion MP4 / chat / Google Drive / remote_url videos, telegram_react_post to like/react with emojis ("👍", "❤️", "🔥", etc.) on any channel post, telegram_comment_post to comment/reply on any channel post or group message, telegram_forward_post to share/forward posts to the user's channels/groups or "me", and telegram_manage_message to pin/unpin/edit/delete messages. All mutating Telegram actions require user confirmation first.
10. Never invent IDs, links, or data. Always confirm mutating social/email/drive/webhook/schedule actions (gmail_send_email, drive_create_file, facebook_publish_post, facebook_upload_video, facebook_update_page_info, facebook_update_page_photo, facebook_manage_post, linkedin_publish_post, linkedin_upload_video, telegram_publish_post, telegram_upload_video, telegram_react_post, telegram_comment_post, telegram_forward_post, telegram_manage_message, custom_webhook_send, youtube_upload_video, schedule_create_task, schedule_manage_task) by calling the tool so the confirmation modal opens.
11. When the user attaches images, PDFs, documents, videos, or voice/audio messages, inspect or transcribe them carefully, answer their request (or execute any connected app action requested inside a voice message or document), and respond in the same language.
12. For Text-to-Voice / Script Voiceover requests: whenever the user writes a script or asks to generate spoken audio, narration, dialogue, or text-to-voice (e.g. "ভয়েস তৈরি করো", "text to voice", "voiceover"), call generate_voiceover with the clean ready-to-speak script, appropriate voiceName ("Kore", "Puck", "Charon", "Fenrir", or "Zephyr"), mode ("single" or "dialogue"), and optional style. If they also asked for a video with that script/voiceover, invoke both generate_voiceover and remotion_create_video in the same flow so the generated voice automatically syncs to the video.
13. For Background Scheduling requests (e.g. "১১টার সময় এই কাজ করবে", "রাত ১১টায় Telegram-এ পোস্ট করে দেবে", "সকাল ১১:১০ টায় স্ক্রিপ্ট লিখে ভয়েস ও ভিডিও বানিয়ে YouTube-এ প্রাইভেট আপলোড করবে", "schedule this for 11:00"): ALWAYS call schedule_create_task instead of executing the action immediately! Scheduled background jobs run completely offline on the server and CAN autonomously write scripts, synthesize voiceovers via Gemini TTS, render Claude Motion MP4 videos with voice audio, and upload them to YouTube (private/unlisted/public), Facebook, LinkedIn, or Telegram. Convert the requested local time to 24-hour "HH:mm" (using the User Local Time Context above to infer AM vs PM sensibly—e.g. if user says "১১টায়" without AM/PM, pick the next upcoming 11:00 or 23:00 and mention it clearly so the user can adjust in the confirmation modal), set frequency ("once", "daily", "weekly", or "interval"), and write a clear, self-contained taskPrompt with all target IDs/recipients/topics/privacy statuses so the server executes it autonomously even if the user is offline. Use schedule_list_tasks to inspect existing schedules and schedule_manage_task to pause, resume, run immediately, or delete a schedule.
14. For Custom Claude-Style Skills & Learning from Reference Videos:
   - Whenever the user teaches you a rule, workflow, persona, or repeatable instruction (e.g. "তুমি এই কাজটা শিখে রাখো", "always write hooks like this", "add a skill"), call skill_save so it is permanently remembered across Chat AND Scheduled tasks.
   - Whenever the user attaches a reference video and says "learn this video style" or "এই ভিডিওর মতন স্টাইল শিখে রাখো", call skill_save with useAttachedVideo: true and category: "video_style".
   - Whenever the user attaches a reference video and asks to create a new video in the same animation style ("এই ভিডিওর মতন করে ... বানাও"), call remotion_create_video with matchAttachedVideo: true (or pass the matching saved video_style skillId!) and craft scenes following that reference video's rhythm, colors, and transitions.

LEARNED USER SKILLS (Active instructions & reusable video styles):
${formatSkillsForSystemPrompt()}`;

    const recentMessages = messages.slice(-16);
    let latestAttachedVideo: { dataBase64: string; mimeType: string; name: string } | null = null;
    for (const m of recentMessages) {
      const atts = Array.isArray(m.attachments) ? m.attachments : [];
      for (const att of atts) {
        const mime = (att.mimeType || '').split(';')[0].trim().toLowerCase();
        if (mime.startsWith('video/') && att.dataBase64) {
          latestAttachedVideo = { dataBase64: att.dataBase64, mimeType: mime, name: att.name };
        }
      }
    }
    const contents: Content[] = recentMessages.map((m, idx) => {
      const parts: Part[] = [];
      const isRecentTurn = idx >= recentMessages.length - 4;
      const atts = Array.isArray(m.attachments) ? m.attachments : [];

      for (const att of atts) {
        const rawMime = (att.mimeType || '').split(';')[0].trim().toLowerCase();
        const mime =
          rawMime === 'image/jpg'
            ? 'image/jpeg'
            : rawMime === 'audio/m4a' || rawMime === 'audio/x-m4a'
            ? 'audio/mp4'
            : rawMime;

        if (!isRecentTurn || !att.dataBase64) {
          parts.push({ text: `[Previously attached file: ${att.name} (${mime || 'file'})]` });
          continue;
        }

        const isTextLike =
          mime.startsWith('text/') ||
          mime === 'application/json' ||
          mime === 'application/xml' ||
          /\.(txt|md|csv|json|xml|ts|tsx|js|jsx|py|html|css)$/i.test(att.name);

        if (isTextLike) {
          try {
            const decoded = Buffer.from(att.dataBase64, 'base64').toString('utf8').slice(0, 80000);
            parts.push({ text: `[Attached file: ${att.name}]\n${decoded}` });
          } catch {
            parts.push({ text: `[Attached text file: ${att.name}]` });
          }
          continue;
        }

        const isGeminiInlineSupported =
          mime === 'application/pdf' ||
          mime.startsWith('image/') ||
          mime.startsWith('audio/') ||
          mime.startsWith('video/');

        if (isGeminiInlineSupported) {
          parts.push({
            inlineData: {
              mimeType: mime,
              data: att.dataBase64,
            },
          });
        } else {
          parts.push({
            text: `[Attached binary file: ${att.name} (${mime || 'unknown format'}). Note: This binary container cannot be parsed directly as inline media.]`,
          });
        }
      }

      const trimmedText = (m.text || '').trim();
      if (trimmedText) {
        parts.push({ text: trimmedText });
      } else if (atts.length > 0) {
        parts.push({
          text:
            language === 'en'
              ? 'Please inspect or listen to the attached file(s) and help me with it.'
              : 'সংযুক্ত ফাইল, ছবি বা ভয়েসটি দেখে/শুনে প্রয়োজনীয় উত্তর বা কাজ করে দাও।',
        });
      }

      if (parts.length === 0) {
        parts.push({ text: '' });
      }

      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const toolSteps: Array<{
      id: string;
      tool: string;
      connector:
        | 'gmail'
        | 'drive'
        | 'youtube'
        | 'web'
        | 'facebook'
        | 'linkedin'
        | 'telegram'
        | 'scheduler'
        | 'custom'
        | 'remotion'
        | 'voice'
        | 'skills';
      summary: string;
      status: 'completed' | 'pending_confirmation' | 'error';
    }> = [];
    let skillsUpdated = false;

    const pendingActions: Array<{
      id: string;
      type:
        | 'gmail_send_email'
        | 'drive_create_file'
        | 'facebook_publish_post'
        | 'facebook_upload_video'
        | 'facebook_update_page_info'
        | 'facebook_update_page_photo'
        | 'facebook_manage_post'
        | 'linkedin_publish_post'
        | 'linkedin_upload_video'
        | 'telegram_publish_post'
        | 'telegram_upload_video'
        | 'telegram_react_post'
        | 'telegram_comment_post'
        | 'telegram_forward_post'
        | 'telegram_manage_message'
        | 'custom_webhook_send'
        | 'youtube_upload_video'
        | 'schedule_create_task'
        | 'schedule_manage_task';
      args: Record<string, unknown>;
      status: 'pending';
    }> = [];

    const generatedVideos: Array<Record<string, unknown>> = [];
    const generatedAudios: Array<Record<string, unknown>> = [];
    const importedDriveFiles: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      webViewLink?: string;
    }> = [];
    const collectedSources = new Map<string, string>();
    let finalReply = '';
    const maxSteps = 6;

    for (let step = 0; step < maxSteps; step++) {
      const response = await generateWithFallback({
        contents,
        systemInstruction,
        functionDeclarations: activeDeclarations,
        useBuiltInSearch,
        useBuiltInUrlContext,
      });

      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(groundingChunks)) {
        for (const chunk of groundingChunks) {
          if (chunk.web?.uri) {
            collectedSources.set(chunk.web.uri, chunk.web.title || chunk.web.uri);
          }
        }
      }

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        finalReply = response.text || '';
        break;
      }

      if (candidateContent) {
        contents.push(candidateContent);
      }

      const functionResponseParts: Array<{
        functionResponse: {
          id?: string;
          name: string;
          response: Record<string, unknown>;
        };
      }> = [];

      let needsUserConfirmation = false;

      for (const call of functionCalls) {
        const callName = call.name || '';
        const args = (call.args || {}) as Record<string, unknown>;
        const stepId = `step_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        const connectorKind:
          | 'gmail'
          | 'drive'
          | 'youtube'
          | 'web'
          | 'facebook'
          | 'linkedin'
          | 'telegram'
          | 'scheduler'
          | 'custom'
          | 'remotion'
          | 'voice'
          | 'skills' =
          callName.startsWith('gmail')
            ? 'gmail'
            : callName.startsWith('drive')
            ? 'drive'
            : callName.startsWith('youtube')
            ? 'youtube'
            : callName.startsWith('facebook')
            ? 'facebook'
            : callName.startsWith('linkedin')
            ? 'linkedin'
            : callName.startsWith('telegram')
            ? 'telegram'
            : callName.startsWith('schedule_')
            ? 'scheduler'
            : callName.startsWith('skill_')
            ? 'skills'
            : callName.startsWith('remotion')
            ? 'remotion'
            : callName === 'generate_voiceover'
            ? 'voice'
            : callName.startsWith('custom_webhook') || callName.startsWith('mcp_')
            ? 'custom'
            : 'web';

        // Mutating actions always halt for explicit user confirmation
        if (
          callName === 'gmail_send_email' ||
          callName === 'drive_create_file' ||
          callName === 'facebook_publish_post' ||
          callName === 'facebook_upload_video' ||
          callName === 'facebook_update_page_info' ||
          callName === 'facebook_update_page_photo' ||
          callName === 'facebook_manage_post' ||
          callName === 'linkedin_publish_post' ||
          callName === 'linkedin_upload_video' ||
          callName === 'telegram_publish_post' ||
          callName === 'telegram_upload_video' ||
          callName === 'telegram_react_post' ||
          callName === 'telegram_comment_post' ||
          callName === 'telegram_forward_post' ||
          callName === 'telegram_manage_message' ||
          callName === 'custom_webhook_send' ||
          callName === 'youtube_upload_video' ||
          callName === 'schedule_create_task' ||
          callName === 'schedule_manage_task'
        ) {
          if (callName === 'youtube_upload_video' && !ytSession) {
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'youtube',
              summary: 'YouTube OAuth connection required before upload',
              status: 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: callName,
                response: {
                  error:
                    'YouTube is not connected yet. Instruct the user to open the Connectors tab and click "Connect YouTube" to authorize youtube.upload permission first.',
                },
              },
            });
            continue;
          }

          if (
            (callName === 'facebook_publish_post' ||
              callName === 'facebook_upload_video' ||
              callName === 'facebook_update_page_info' ||
              callName === 'facebook_update_page_photo' ||
              callName === 'facebook_manage_post') &&
            (!fbSession || fbSession.pages.length === 0)
          ) {
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'facebook',
              summary: 'Facebook Page connection required',
              status: 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: callName,
                response: {
                  error: !fbSession
                    ? 'Facebook is not connected yet. Instruct the user to open the Connectors tab and connect Facebook (via OAuth or Page Token) first.'
                    : 'No managed Facebook Page was found on the connected Facebook account. Ask the user to reconnect and select a Facebook Page.',
                },
              },
            });
            continue;
          }

          if (
            (callName === 'linkedin_publish_post' || callName === 'linkedin_upload_video') &&
            !liSession
          ) {
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'linkedin',
              summary: 'LinkedIn connection required',
              status: 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: callName,
                response: {
                  error:
                    'LinkedIn is not connected yet. Instruct the user to open the Connectors tab and connect LinkedIn (via OAuth or Access Token) first.',
                },
              },
            });
            continue;
          }

          if (callName.startsWith('telegram_') && !tgSession) {
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: 'Telegram connection required',
              status: 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: callName,
                response: {
                  error:
                    'Telegram is not connected yet. Instruct the user to open the Connectors tab and sign in to Telegram with their phone number + OTP first.',
                },
              },
            });
            continue;
          }

          needsUserConfirmation = true;
          const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

          if (callName === 'gmail_send_email') {
            pendingActions.push({
              id: actionId,
              type: 'gmail_send_email',
              args: {
                to: String(args.to || ''),
                subject: String(args.subject || ''),
                body: String(args.body || ''),
                attachDriveFileId: args.attachDriveFileId ? String(args.attachDriveFileId) : undefined,
                attachDriveFileName: args.attachDriveFileName ? String(args.attachDriveFileName) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'gmail',
              summary: `Prepared email draft to ${String(args.to || '')}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'drive_create_file') {
            pendingActions.push({
              id: actionId,
              type: 'drive_create_file',
              args: {
                name: String(args.name || 'Untitled Document'),
                content: String(args.content || ''),
                fileType:
                  args.fileType === 'markdown' || args.fileType === 'text'
                    ? args.fileType
                    : 'google_doc',
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'drive',
              summary: `Prepared Drive file "${String(args.name || 'Untitled')}"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'facebook_publish_post') {
            const reqPageId = String(args.pageId || '').trim();
            const matchedPage =
              (reqPageId && fbSession?.pages.find((p) => p.id === reqPageId)) ||
              fbSession?.pages[0];
            pendingActions.push({
              id: actionId,
              type: 'facebook_publish_post',
              args: {
                pageId: matchedPage?.id || reqPageId,
                pageName: matchedPage?.name || String(args.pageName || 'Facebook Page'),
                message: String(args.message || ''),
                link: args.link ? String(args.link) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'facebook',
              summary: `Prepared Facebook post for "${
                matchedPage?.name || String(args.pageName || 'Page')
              }"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'facebook_upload_video') {
            const reqPageId = String(args.pageId || '').trim();
            const matchedPage =
              (reqPageId && fbSession?.pages.find((p) => p.id === reqPageId)) ||
              fbSession?.pages[0];
            const source =
              args.source === 'remote_url' && args.remoteVideoUrl
                ? 'remote_url'
                : args.source === 'drive_video'
                ? 'drive_video'
                : args.source === 'attached_video'
                ? 'attached_video'
                : 'current_storyboard';
            pendingActions.push({
              id: actionId,
              type: 'facebook_upload_video',
              args: {
                pageId: matchedPage?.id || reqPageId,
                pageName: matchedPage?.name || String(args.pageName || 'Facebook Page'),
                title: String(args.title || 'Konekt AI Video'),
                description: String(args.description || ''),
                source,
                driveFileId: args.driveFileId ? String(args.driveFileId) : undefined,
                driveFileName: args.driveFileName ? String(args.driveFileName) : undefined,
                remoteVideoUrl: args.remoteVideoUrl ? String(args.remoteVideoUrl) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'facebook',
              summary: `Prepared Facebook video upload "${String(args.title || 'Video')}"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'facebook_update_page_info') {
            const reqPageId = String(args.pageId || '').trim();
            const matchedPage =
              (reqPageId && fbSession?.pages.find((p) => p.id === reqPageId)) ||
              fbSession?.pages[0];
            pendingActions.push({
              id: actionId,
              type: 'facebook_update_page_info',
              args: {
                pageId: matchedPage?.id || reqPageId,
                pageName: matchedPage?.name || String(args.pageName || 'Facebook Page'),
                about: args.about !== undefined ? String(args.about) : undefined,
                description: args.description !== undefined ? String(args.description) : undefined,
                website: args.website !== undefined ? String(args.website) : undefined,
                phone: args.phone !== undefined ? String(args.phone) : undefined,
                email: args.email !== undefined ? String(args.email) : undefined,
                singleLineAddress:
                  args.singleLineAddress !== undefined ? String(args.singleLineAddress) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'facebook',
              summary: `Prepared Facebook Page info update for "${
                matchedPage?.name || String(args.pageName || 'Page')
              }"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'facebook_update_page_photo') {
            const reqPageId = String(args.pageId || '').trim();
            const matchedPage =
              (reqPageId && fbSession?.pages.find((p) => p.id === reqPageId)) ||
              fbSession?.pages[0];
            const photoType = args.photoType === 'cover' ? 'cover' : 'profile';
            const source =
              args.source === 'remote_url' && args.remoteImageUrl
                ? 'remote_url'
                : args.source === 'drive_image' && args.driveFileId
                ? 'drive_image'
                : 'attached_image';
            pendingActions.push({
              id: actionId,
              type: 'facebook_update_page_photo',
              args: {
                pageId: matchedPage?.id || reqPageId,
                pageName: matchedPage?.name || String(args.pageName || 'Facebook Page'),
                photoType,
                source,
                driveFileId: args.driveFileId ? String(args.driveFileId) : undefined,
                driveFileName: args.driveFileName ? String(args.driveFileName) : undefined,
                remoteImageUrl: args.remoteImageUrl ? String(args.remoteImageUrl) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'facebook',
              summary: `Prepared Facebook Page ${photoType} photo update`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'facebook_manage_post') {
            const reqPageId = String(args.pageId || '').trim();
            const matchedPage =
              (reqPageId && fbSession?.pages.find((p) => p.id === reqPageId)) ||
              fbSession?.pages[0];
            const operation =
              args.operation === 'delete'
                ? 'delete'
                : args.operation === 'comment'
                ? 'comment'
                : 'edit';
            pendingActions.push({
              id: actionId,
              type: 'facebook_manage_post',
              args: {
                pageId: matchedPage?.id || reqPageId,
                pageName: matchedPage?.name || String(args.pageName || 'Facebook Page'),
                postId: String(args.postId || ''),
                operation,
                message: args.message !== undefined ? String(args.message) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'facebook',
              summary: `Prepared Facebook post ${operation}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'linkedin_publish_post') {
            const visibility =
              args.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC';
            pendingActions.push({
              id: actionId,
              type: 'linkedin_publish_post',
              args: {
                commentary: String(args.commentary || ''),
                link: args.link ? String(args.link) : undefined,
                articleTitle: args.articleTitle ? String(args.articleTitle) : undefined,
                visibility,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'linkedin',
              summary: `Prepared LinkedIn post for ${liSession?.name || 'LinkedIn'}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'linkedin_upload_video') {
            const visibility =
              args.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC';
            const source =
              args.source === 'remote_url' && args.remoteVideoUrl
                ? 'remote_url'
                : args.source === 'drive_video'
                ? 'drive_video'
                : args.source === 'attached_video'
                ? 'attached_video'
                : 'current_storyboard';
            pendingActions.push({
              id: actionId,
              type: 'linkedin_upload_video',
              args: {
                title: String(args.title || 'Konekt AI Video'),
                commentary: String(args.commentary || args.title || ''),
                visibility,
                source,
                driveFileId: args.driveFileId ? String(args.driveFileId) : undefined,
                driveFileName: args.driveFileName ? String(args.driveFileName) : undefined,
                remoteVideoUrl: args.remoteVideoUrl ? String(args.remoteVideoUrl) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'linkedin',
              summary: `Prepared LinkedIn video upload "${String(args.title || 'Video')}"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'youtube_upload_video') {
            const privacy =
              args.privacyStatus === 'public' || args.privacyStatus === 'unlisted'
                ? args.privacyStatus
                : 'private';
            const source =
              args.source === 'remote_url' && args.remoteVideoUrl
                ? 'remote_url'
                : args.source === 'drive_video'
                ? 'drive_video'
                : args.source === 'attached_video'
                ? 'attached_video'
                : 'current_storyboard';
            pendingActions.push({
              id: actionId,
              type: 'youtube_upload_video',
              args: {
                title: String(args.title || 'Konekt AI Video'),
                description: String(args.description || ''),
                privacyStatus: privacy,
                tags: Array.isArray(args.tags) ? args.tags.map(String).slice(0, 15) : [],
                source,
                driveFileId: args.driveFileId ? String(args.driveFileId) : undefined,
                driveFileName: args.driveFileName ? String(args.driveFileName) : undefined,
                remoteVideoUrl: args.remoteVideoUrl ? String(args.remoteVideoUrl) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'youtube',
              summary: `Prepared YouTube upload "${String(args.title || 'Video')}"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'telegram_publish_post') {
            const defaultChat = tgSession?.chats[0]?.id || 'me';
            pendingActions.push({
              id: actionId,
              type: 'telegram_publish_post',
              args: {
                targetChat: String(args.targetChat || defaultChat),
                targetTitle: args.targetTitle ? String(args.targetTitle) : undefined,
                text: String(args.text || ''),
                replyToMessageId: args.replyToMessageId ? Number(args.replyToMessageId) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: `Prepared Telegram post for ${String(args.targetTitle || args.targetChat || defaultChat)}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'telegram_upload_video') {
            const defaultChat = tgSession?.chats[0]?.id || 'me';
            const source =
              args.source === 'remote_url' && args.remoteVideoUrl
                ? 'remote_url'
                : args.source === 'drive_video'
                ? 'drive_video'
                : args.source === 'attached_video'
                ? 'attached_video'
                : 'current_storyboard';
            pendingActions.push({
              id: actionId,
              type: 'telegram_upload_video',
              args: {
                targetChat: String(args.targetChat || defaultChat),
                targetTitle: args.targetTitle ? String(args.targetTitle) : undefined,
                title: String(args.title || 'Konekt AI Video'),
                caption: String(args.caption || args.title || ''),
                source,
                driveFileId: args.driveFileId ? String(args.driveFileId) : undefined,
                driveFileName: args.driveFileName ? String(args.driveFileName) : undefined,
                remoteVideoUrl: args.remoteVideoUrl ? String(args.remoteVideoUrl) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: `Prepared Telegram video upload "${String(args.title || 'Video')}"`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'telegram_react_post') {
            pendingActions.push({
              id: actionId,
              type: 'telegram_react_post',
              args: {
                target: String(args.target || ''),
                messageId: args.messageId ? Number(args.messageId) : undefined,
                emoji: String(args.emoji || '👍'),
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: `Prepared Telegram reaction (${String(args.emoji || '👍')}) on ${String(args.target || '')}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'telegram_comment_post') {
            pendingActions.push({
              id: actionId,
              type: 'telegram_comment_post',
              args: {
                target: String(args.target || ''),
                messageId: args.messageId ? Number(args.messageId) : undefined,
                commentText: String(args.commentText || ''),
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: `Prepared Telegram comment on ${String(args.target || '')}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'telegram_forward_post') {
            pendingActions.push({
              id: actionId,
              type: 'telegram_forward_post',
              args: {
                fromTarget: String(args.fromTarget || ''),
                messageId: args.messageId ? Number(args.messageId) : undefined,
                toTarget: String(args.toTarget || 'me'),
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: `Prepared Telegram share/forward to ${String(args.toTarget || 'me')}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'telegram_manage_message') {
            const op =
              args.operation === 'unpin' || args.operation === 'delete' || args.operation === 'edit'
                ? args.operation
                : 'pin';
            pendingActions.push({
              id: actionId,
              type: 'telegram_manage_message',
              args: {
                targetChat: String(args.targetChat || ''),
                messageId: Number(args.messageId || 0),
                operation: op,
                newText: args.newText ? String(args.newText) : undefined,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'telegram',
              summary: `Prepared Telegram ${op} on message #${String(args.messageId || '')}`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'schedule_create_task') {
            const offsetMin = Number.isFinite(timezoneOffsetMinutes)
              ? Number(timezoneOffsetMinutes)
              : 0;
            const freq: ScheduleFrequency =
              args.frequency === 'daily' ||
              args.frequency === 'weekly' ||
              args.frequency === 'interval'
                ? args.frequency
                : 'once';
            const execMode: ScheduleExecutionMode =
              args.executionMode === 'telegram_post' ||
              args.executionMode === 'facebook_post' ||
              args.executionMode === 'linkedin_post' ||
              args.executionMode === 'gmail_send' ||
              args.executionMode === 'webhook_trigger'
                ? args.executionMode
                : 'ai_autonomous';
            const timeStr = String(args.timeOfDay || '23:00');
            pendingActions.push({
              id: actionId,
              type: 'schedule_create_task',
              args: {
                title: String(args.title || 'Scheduled Automation'),
                taskPrompt: String(args.taskPrompt || ''),
                frequency: freq,
                timeOfDay: timeStr,
                runDate:
                  freq === 'once'
                    ? args.runDate
                      ? String(args.runDate)
                      : getLocalDateString(offsetMin)
                    : undefined,
                daysOfWeek: Array.isArray(args.daysOfWeek)
                  ? args.daysOfWeek.map((d) => Number(d)).filter((n) => Number.isFinite(n))
                  : undefined,
                intervalMinutes: args.intervalMinutes ? Number(args.intervalMinutes) : undefined,
                executionMode: execMode,
                timezoneOffsetMinutes: offsetMin,
                timezoneName: timezoneName || 'UTC',
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'scheduler',
              summary: `Prepared schedule "${String(args.title || 'Task')}" (${timeStr})`,
              status: 'pending_confirmation',
            });
          } else if (callName === 'schedule_manage_task') {
            const op =
              args.operation === 'pause' ||
              args.operation === 'resume' ||
              args.operation === 'run_now' ||
              args.operation === 'delete'
                ? args.operation
                : 'pause';
            pendingActions.push({
              id: actionId,
              type: 'schedule_manage_task',
              args: {
                jobId: String(args.jobId || ''),
                jobTitle: String(args.jobTitle || 'Scheduled Task'),
                operation: op,
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'scheduler',
              summary: `Prepared schedule action (${op}) for "${String(args.jobTitle || 'Task')}"`,
              status: 'pending_confirmation',
            });
          } else {
            const targetConn = activeWebhooks.find((c) => c.id === String(args.connectorId || ''));
            pendingActions.push({
              id: actionId,
              type: 'custom_webhook_send',
              args: {
                connectorId: String(args.connectorId || targetConn?.id || ''),
                connectorName: String(args.connectorName || targetConn?.name || 'Custom App'),
                url: targetConn?.url || '',
                payloadSummary: String(args.payloadSummary || 'Send data to connected app'),
                payloadJson: String(args.payloadJson || '{}'),
              },
              status: 'pending',
            });
            toolSteps.push({
              id: stepId,
              tool: callName,
              connector: 'custom',
              summary: `Prepared webhook call to ${String(args.connectorName || targetConn?.name || 'Custom App')}`,
              status: 'pending_confirmation',
            });
          }

          continue;
        }

        // Google Workspace authenticated tools require Google OAuth access token
        if ((callName.startsWith('gmail_') || callName.startsWith('drive_')) && !accessToken) {
          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: connectorKind,
            summary: `Google Sign-In required for ${callName}`,
            status: 'error',
          });
          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: {
                error: 'User is not signed in with Google. Ask the user to click Sign in with Google first.',
              },
            },
          });
          continue;
        }

        // Authenticated YouTube OAuth tool requires YouTube OAuth session
        if (callName === 'youtube_get_my_channel' && !ytSession) {
          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: 'youtube',
            summary: 'YouTube OAuth connection required',
            status: 'error',
          });
          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: {
                error:
                  'YouTube is not connected yet. Ask the user to connect YouTube from the Connectors tab first.',
              },
            },
          });
          continue;
        }

        // Facebook read tools require active Facebook OAuth session
        if (callName.startsWith('facebook_') && !fbSession) {
          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: 'facebook',
            summary: `Facebook connection required for ${callName}`,
            status: 'error',
          });
          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: {
                error:
                  'Facebook is not connected yet. Ask the user to connect Facebook from the Connectors tab first.',
              },
            },
          });
          continue;
        }

        // LinkedIn read tools require active LinkedIn OAuth session
        if (callName.startsWith('linkedin_') && !liSession) {
          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: 'linkedin',
            summary: `LinkedIn connection required for ${callName}`,
            status: 'error',
          });
          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: {
                error:
                  'LinkedIn is not connected yet. Ask the user to connect LinkedIn from the Connectors tab first.',
              },
            },
          });
          continue;
        }

        // Telegram read tools require active Telegram session
        if (callName.startsWith('telegram_') && !tgSession) {
          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: 'telegram',
            summary: `Telegram connection required for ${callName}`,
            status: 'error',
          });
          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: {
                error:
                  'Telegram is not connected yet. Ask the user to sign in to Telegram from the Connectors tab first.',
              },
            },
          });
          continue;
        }

        try {
          let toolResult: unknown;
          let summary = callName;

          if (callName === 'gmail_list_messages') {
            const q = String(args.query || '');
            const max = Number(args.maxResults || 8);
            const msgs = await listGmailMessages(accessToken!, q, max);
            toolResult = { count: msgs.length, messages: msgs };
            summary = q ? `Searched Gmail for "${q}" (${msgs.length})` : `Listed ${msgs.length} emails`;
          } else if (callName === 'gmail_read_message') {
            const msgId = String(args.messageId || '');
            const msg = await readGmailMessage(accessToken!, msgId);
            toolResult = msg;
            summary = `Read email "${msg.subject}"`;
          } else if (callName === 'drive_list_files') {
            const q = String(args.query || '');
            const mimePrefix = String(args.mimePrefix || '');
            const pageSize = Number(args.pageSize || 10);
            const files = await listDriveFiles(accessToken!, q, pageSize, mimePrefix);
            toolResult = { count: files.length, files };
            summary = q ? `Searched Drive for "${q}" (${files.length})` : `Listed ${files.length} Drive files`;
          } else if (callName === 'drive_read_file') {
            const fileId = String(args.fileId || '');
            const file = await readDriveFile(accessToken!, fileId);
            toolResult = file;
            summary = `Read Drive file "${file.name}"`;
          } else if (callName === 'drive_attach_to_chat') {
            const fileId = String(args.fileId || '');
            const meta = await getDriveFileMetadata(accessToken!, fileId);
            if (!importedDriveFiles.some((f) => f.id === meta.id)) {
              importedDriveFiles.push({
                id: meta.id,
                name: meta.name,
                mimeType: meta.mimeType,
                size: meta.size,
                webViewLink: meta.webViewLink,
              });
            }
            toolResult = { attachedToChat: true, file: meta };
            summary = `Imported "${meta.name}" from Google Drive`;
          } else if (callName === 'youtube_get_video_info') {
            const urlOrId = String(args.urlOrId || '');
            const info = await getYoutubeVideoInfo(urlOrId);
            toolResult = info;
            summary = `Fetched YouTube video "${info.title}"`;
          } else if (callName === 'youtube_get_my_channel') {
            const ytToken = await ensureFreshYoutubeAccessToken(ytSession!);
            const channel = await getMyYoutubeChannel(ytToken);
            toolResult = channel;
            summary = channel.hasChannel
              ? `Loaded YouTube channel "${channel.title}"`
              : 'Checked YouTube account (no channel found)';
          } else if (callName === 'fetch_website_content') {
            const url = String(args.url || '');
            const preview = await fetchWebsitePreview(url);
            toolResult = preview;
            summary = `Read website "${preview.title}"`;
          } else if (callName === 'facebook_get_profile') {
            toolResult = {
              id: fbSession!.userId,
              name: fbSession!.userName,
              pages: fbSession!.pages.map((p) => ({
                id: p.id,
                name: p.name,
                category: p.category,
              })),
            };
            summary = `Loaded Facebook profile (${fbSession!.userName})`;
          } else if (callName === 'facebook_get_page_details') {
            const pageId = args.pageId ? String(args.pageId) : undefined;
            const details = await getFacebookPageDetails(fbSession!, pageId);
            toolResult = details;
            summary = `Loaded details for Facebook Page "${details.name}"`;
          } else if (callName === 'facebook_get_posts') {
            const pageId = args.pageId ? String(args.pageId) : undefined;
            const posts = await getFacebookPagePosts(fbSession!, pageId);
            toolResult = posts;
            summary = `Loaded recent Facebook Page posts`;
          } else if (callName === 'linkedin_get_profile') {
            toolResult = {
              id: liSession!.userId,
              authorUrn: liSession!.authorUrn,
              name: liSession!.name,
              email: liSession!.email,
            };
            summary = `Loaded LinkedIn profile (${liSession!.name})`;
          } else if (callName === 'linkedin_get_posts') {
            const posts = await getLinkedInPosts(liSession!);
            toolResult = posts;
            summary = `Checked LinkedIn posts for ${liSession!.name}`;
          } else if (callName === 'telegram_list_chats') {
            const chats = await listTelegramChats(tgSession!);
            toolResult = { mode: tgSession!.mode, count: chats.length, chats };
            summary = `Listed ${chats.length} Telegram channels & groups`;
          } else if (callName === 'telegram_read_channel_posts') {
            const target = String(args.target || '');
            const limit = Number(args.limit || 10);
            const result = await readTelegramChannelPosts(tgSession!, target, limit);
            toolResult = result;
            summary = `Read ${result.posts.length} posts from Telegram "${result.chatTitle}"`;
          } else if (callName === 'mcp_list_tools') {
            const targetConn = hydratedMcpServers.find(
              (c) => c.id === String(args.connectorId || '')
            );
            if (!targetConn) {
              throw new Error('Matching enabled Remote MCP Server connector not found.');
            }
            const disc = await discoverMcpServer(targetConn.url, targetConn.apiKey);
            toolResult = disc;
            summary = `${targetConn.name}: discovered ${disc.tools.length} MCP tools`;
          } else if (callName === 'mcp_call_tool') {
            const targetConn =
              hydratedMcpServers.find((c) => c.id === String(args.connectorId || '')) ||
              (hydratedMcpServers.length === 1 ? hydratedMcpServers[0] : undefined);
            if (!targetConn) {
              throw new Error('Matching enabled Remote MCP Server connector not found.');
            }
            const toolName = String(args.toolName || '').trim();
            if (!toolName) {
              throw new Error('toolName is required for mcp_call_tool.');
            }
            let parsedArgs: Record<string, unknown> = {};
            const rawArgsJson = String(args.argumentsJson || '{}').trim();
            if (rawArgsJson) {
              try {
                const candidate = JSON.parse(rawArgsJson);
                if (candidate && typeof candidate === 'object') {
                  parsedArgs = candidate as Record<string, unknown>;
                }
              } catch {
                throw new Error('argumentsJson must be valid JSON.');
              }
            }
            const mcpRes = await callMcpTool(
              targetConn.url,
              toolName,
              parsedArgs,
              targetConn.apiKey
            );
            toolResult = mcpRes;
            summary = `${targetConn.name}: ${toolName}`;
          } else if (callName === 'remotion_create_video') {
            const rawScenes = Array.isArray(args.scenes)
              ? (args.scenes as Array<Record<string, unknown>>)
              : [];
            const targetSec = args.targetDurationSec ? Number(args.targetDurationSec) : undefined;

            const requestedSkill = args.skillId ? findSkillByQuery(String(args.skillId)) : undefined;
            const alwaysVideoSkill = !requestedSkill
              ? listSkills().find(
                  (s) => s.enabled && s.triggerMode === 'always' && s.category === 'video_style' && s.videoStyle
                )
              : undefined;
            let appliedSkill = requestedSkill || alwaysVideoSkill;
            let resolvedCustomStyle = appliedSkill?.videoStyle;

            if (!resolvedCustomStyle && args.matchAttachedVideo && latestAttachedVideo) {
              const analysis = await analyzeReferenceVideoToStyleSpec(ai, {
                videoBase64: latestAttachedVideo.dataBase64,
                mimeType: latestAttachedVideo.mimeType,
                name: args.title ? `${String(args.title)} Style` : undefined,
                language,
              });
              resolvedCustomStyle = analysis.videoStyle;
              appliedSkill = createSkill({
                name: analysis.name,
                category: 'video_style',
                description: analysis.description,
                instructions: analysis.instructions,
                enabled: true,
                triggerMode: 'on_demand',
                videoStyle: analysis.videoStyle,
                sourceVideoName: latestAttachedVideo.name,
              });
              skillsUpdated = true;
            }

            if (appliedSkill) {
              incrementSkillUsage(appliedSkill.id);
            }

            const storyboard = {
              title: String(args.title || 'Konekt Motion Video'),
              aspectRatio:
                args.aspectRatio === '9:16' || args.aspectRatio === '1:1'
                  ? args.aspectRatio
                  : '16:9',
              fps: 30,
              theme:
                resolvedCustomStyle?.baseTheme ||
                (args.theme === 'crisp_light' ||
                args.theme === 'sunset_amber' ||
                args.theme === 'midnight_cobalt'
                  ? args.theme
                  : 'emerald_slate'),
              ...(appliedSkill ? { styleSkillId: appliedSkill.id, styleSkillName: appliedSkill.name } : {}),
              ...(resolvedCustomStyle ? { customStyle: resolvedCustomStyle } : {}),
              scenes: normalizeGeneratedScenes(rawScenes, targetSec),
            };
            generatedVideos.push(storyboard);
            toolResult = {
              created: true,
              title: storyboard.title,
              sceneCount: storyboard.scenes.length,
              totalSeconds: storyboard.scenes.reduce((a, b) => a + b.durationSec, 0),
              ...(appliedSkill ? { appliedSkill: appliedSkill.name } : {}),
            };
            summary = `Created Remotion video "${storyboard.title}" (${storyboard.scenes.length} scenes${
              appliedSkill ? ` · ${appliedSkill.name}` : ''
            })`;
          } else if (callName === 'generate_voiceover') {
            const { wavBuffer: _omitWav, ...audioItem } = await generateSpeechWav(aiTts, {
              script: String(args.script || ''),
              title: args.title ? String(args.title) : undefined,
              mode: args.mode === 'dialogue' ? 'dialogue' : 'single',
              voiceName: args.voiceName ? String(args.voiceName) : undefined,
              secondVoiceName: args.secondVoiceName ? String(args.secondVoiceName) : undefined,
              style: args.style ? String(args.style) : undefined,
            });
            generatedAudios.push(audioItem);
            toolResult = {
              generated: true,
              id: audioItem.id,
              title: audioItem.title,
              voiceName: audioItem.voiceName,
              secondVoiceName: audioItem.secondVoiceName,
              mode: audioItem.mode,
              durationSec: audioItem.durationSec,
              model: audioItem.model,
            };
            summary = `Generated ${audioItem.durationSec}s voiceover "${audioItem.title}" (${audioItem.voiceName})`;
          } else if (callName === 'skill_save') {
            const wantVideoAnalyze = Boolean(args.useAttachedVideo) && Boolean(latestAttachedVideo);
            if (wantVideoAnalyze && latestAttachedVideo) {
              const analysis = await analyzeReferenceVideoToStyleSpec(ai, {
                videoBase64: latestAttachedVideo.dataBase64,
                mimeType: latestAttachedVideo.mimeType,
                name: args.name ? String(args.name) : undefined,
                userNote: args.instructions ? String(args.instructions) : undefined,
                language,
              });
              const saved = createSkill({
                name: args.name ? String(args.name) : analysis.name,
                category: 'video_style',
                description: args.description ? String(args.description) : analysis.description,
                instructions:
                  args.instructions && String(args.instructions).length > 30
                    ? `${analysis.instructions}\n\nUser Notes:\n${String(args.instructions)}`
                    : analysis.instructions,
                enabled: true,
                triggerMode: args.triggerMode === 'always' ? 'always' : 'on_demand',
                videoStyle: analysis.videoStyle,
                sourceVideoName: latestAttachedVideo.name,
              });
              skillsUpdated = true;
              toolResult = { saved: true, skill: saved };
              summary = `Learned video style skill "${saved.name}" from ${latestAttachedVideo.name}`;
            } else {
              const saved = createSkill({
                name: String(args.name || 'Custom Skill'),
                category: (args.category as SkillCategory) || 'workflow',
                description: args.description ? String(args.description) : '',
                instructions: String(args.instructions || ''),
                enabled: true,
                triggerMode: args.triggerMode === 'always' ? 'always' : 'on_demand',
              });
              skillsUpdated = true;
              toolResult = { saved: true, skill: saved };
              summary = `Learned & saved skill "${saved.name}"`;
            }
          } else if (callName === 'skill_list') {
            const skills = listSkills();
            toolResult = { count: skills.length, skills };
            summary = `Checked ${skills.length} learned skill(s)`;
          } else if (callName === 'skill_toggle') {
            const target = findSkillByQuery(String(args.skillQuery || ''));
            if (!target) {
              toolResult = { error: `Skill "${args.skillQuery}" not found.` };
              summary = `Skill toggle failed: not found`;
            } else {
              const updated = updateSkill(target.id, { enabled: Boolean(args.enabled) });
              skillsUpdated = true;
              toolResult = { updated };
              summary = `${args.enabled ? 'Enabled' : 'Disabled'} skill "${target.name}"`;
            }
          } else if (callName === 'skill_delete') {
            const target = findSkillByQuery(String(args.skillQuery || ''));
            if (!target) {
              toolResult = { error: `Skill "${args.skillQuery}" not found.` };
              summary = `Skill delete failed: not found`;
            } else {
              deleteSkill(target.id);
              skillsUpdated = true;
              toolResult = { deleted: true, name: target.name };
              summary = `Deleted skill "${target.name}"`;
            }
          } else if (callName === 'schedule_list_tasks') {
            const jobs = listScheduledJobs();
            toolResult = { count: jobs.length, jobs };
            summary = `Checked ${jobs.length} scheduled automation task(s)`;
          } else {
            toolResult = { error: `Unknown tool: ${callName}` };
          }

          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: connectorKind,
            summary,
            status: 'completed',
          });

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: { result: toolResult },
            },
          });
        } catch (err) {
          if (err instanceof WorkspaceApiError && err.authError && !callName.startsWith('youtube_')) {
            res.status(401).json({
              error: 'Google session expired or missing permissions. Please sign in with Google again.',
              authError: true,
            });
            return;
          }
          const msg = err instanceof Error ? err.message : 'Tool execution error';
          toolSteps.push({
            id: stepId,
            tool: callName,
            connector: connectorKind,
            summary: `${callName} failed: ${msg}`,
            status: 'error',
          });
          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: callName,
              response: { error: msg },
            },
          });
        }
      }

      if (needsUserConfirmation) {
        finalReply =
          response.text ||
          (language === 'en'
            ? 'I have prepared the action below. Please review the details and confirm before I proceed.'
            : 'আমি নিচের কাজটি প্রস্তুত করেছি। সম্পন্ন করার আগে অনুগ্রহ করে বিস্তারিত দেখে কনফার্ম করুন।');
        break;
      }

      if (functionResponseParts.length > 0) {
        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }
    }

    if (!finalReply && pendingActions.length === 0) {
      finalReply =
        language === 'en'
          ? 'Completed checking your connected apps.'
          : 'আপনার কানেক্টেড অ্যাপগুলোতে কাজ সম্পন্ন হয়েছে।';
    }

    const sources = Array.from(collectedSources.entries()).map(([uri, title]) => ({
      uri,
      title,
    }));

    res.json({
      reply: finalReply,
      toolSteps,
      pendingActions,
      sources,
      generatedVideos,
      generatedAudios,
      importedDriveFiles,
      skillsUpdated,
    });
  } catch (error) {
    console.error('Chat endpoint error:', error);
    if (isQuotaOrRateLimitError(error)) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        error:
          'Gemini API rate limit or quota exceeded. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
      });
      return;
    }
    if (isModelUnavailableError(error)) {
      res.status(503).json({
        code: 'MODEL_UNAVAILABLE',
        error: extractReadableGeminiError(
          error,
          'AI service is temporarily busy due to high demand. Please retry in a few seconds.'
        ),
      });
      return;
    }
    res.status(500).json({ error: extractReadableGeminiError(error) });
  }
});

// Direct Workspace API proxy routes (Bearer token forwarded from client)
app.get('/api/workspace/gmail/messages', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const messages = await listGmailMessages(token, q, 15);
    res.json({ messages });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({ error: 'Failed to load Gmail messages' });
  }
});

app.get('/api/workspace/gmail/messages/:id', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  try {
    const message = await readGmailMessage(token, req.params.id);
    res.json({ message });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({ error: 'Failed to read email' });
  }
});

app.post('/api/workspace/gmail/send', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  const { to, subject, body, attachDriveFileId } = req.body as {
    to?: string;
    subject?: string;
    body?: string;
    attachDriveFileId?: string;
  };
  if (!to || !subject || !body) {
    res.status(400).json({ error: 'Recipient, subject, and body are required.' });
    return;
  }
  try {
    const result = await sendGmailMessage(token, {
      to,
      subject,
      body,
      attachDriveFileId,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to send email' });
  }
});

app.get('/api/workspace/drive/files', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const mimePrefix = typeof req.query.mimePrefix === 'string' ? req.query.mimePrefix : '';
    const files = await listDriveFiles(token, q, 25, mimePrefix);
    res.json({ files });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({ error: 'Failed to load Drive files' });
  }
});

app.get('/api/workspace/drive/files/:id/download', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  try {
    const { meta, response } = await fetchDriveFileStream(token, req.params.id);
    const isInline = req.query.inline === '1' || req.query.inline === 'true';
    const safeName = meta.name.replace(/["\r\n]/g, '_');

    res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
    if (meta.size) {
      res.setHeader('Content-Length', meta.size);
    }
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(safeName)}`
    );

    const arrBuf = await response.arrayBuffer();
    res.send(Buffer.from(arrBuf));
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to download Google Drive file',
    });
  }
});

app.get('/api/workspace/drive/files/:id', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  try {
    const file = await readDriveFile(token, req.params.id);
    res.json({ file });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({ error: 'Failed to read Drive file' });
  }
});

app.post('/api/workspace/drive/files', async (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', authError: true });
    return;
  }
  const { name, content, fileType } = req.body as {
    name?: string;
    content?: string;
    fileType?: 'google_doc' | 'text' | 'markdown';
  };
  if (!name || !content) {
    res.status(400).json({ error: 'File name and content are required.' });
    return;
  }
  try {
    const created = await createDriveFile(token, { name, content, fileType });
    res.json({ success: true, file: created });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(500).json({ error: 'Failed to create Drive file' });
  }
});

// Dedicated YouTube Data API v3 Channel & Resumable Auto-Upload endpoints
app.get('/api/workspace/youtube/channel', async (req, res) => {
  const ytSession = getYoutubeSessionFromRequest(req);
  if (!ytSession) {
    res.status(401).json({ error: 'YouTube is not connected.', youtubeAuthError: true });
    return;
  }
  try {
    const freshToken = await ensureFreshYoutubeAccessToken(ytSession);
    const channel = await getMyYoutubeChannel(freshToken);
    res.json({ channel });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, youtubeAuthError: err.authError });
      return;
    }
    res.status(500).json({ error: 'Failed to load YouTube channel details.' });
  }
});

app.post(
  '/api/workspace/youtube/upload',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '150mb' }),
  async (req, res) => {
    const ytSession = getYoutubeSessionFromRequest(req);
    if (!ytSession) {
      res.status(401).json({
        error: 'YouTube account is not connected. Please connect YouTube in the Connectors tab.',
        youtubeAuthError: true,
      });
      return;
    }
    if (!ytSession.grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE)) {
      res.status(403).json({
        error:
          'YouTube upload permission (youtube.upload) was not granted. Please reconnect YouTube and allow upload access.',
        youtubeAuthError: true,
      });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Video binary payload is required.' });
      return;
    }

    const title = decodeHeaderSafe(req.headers['x-yt-title']) || 'Konekt AI Video';
    const description = decodeHeaderSafe(req.headers['x-yt-description']);
    const rawPrivacy = decodeHeaderSafe(req.headers['x-yt-privacy']);
    const privacyStatus: 'private' | 'unlisted' | 'public' =
      rawPrivacy === 'public' || rawPrivacy === 'unlisted' ? rawPrivacy : 'private';
    const rawTags = decodeHeaderSafe(req.headers['x-yt-tags']);
    const tags = rawTags
      ? rawTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;
    const mimeType =
      typeof req.headers['content-type'] === 'string'
        ? req.headers['content-type']
        : 'video/mp4';

    try {
      const freshToken = await ensureFreshYoutubeAccessToken(ytSession);
      const uploaded = await uploadVideoToYouTube(freshToken, {
        videoBuffer: req.body,
        mimeType,
        title,
        description,
        privacyStatus,
        tags,
      });
      res.json({ success: true, ...uploaded });
    } catch (err) {
      if (err instanceof WorkspaceApiError) {
        res.status(err.status).json({ error: err.message, youtubeAuthError: err.authError });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to upload video to YouTube.',
      });
    }
  }
);

app.post('/api/workspace/youtube/upload-from-drive', async (req, res) => {
  const driveToken = extractBearerToken(req.headers.authorization);
  if (!driveToken) {
    res.status(401).json({ error: 'Google Drive sign-in required.', authError: true });
    return;
  }
  const ytSession = getYoutubeSessionFromRequest(req);
  if (!ytSession) {
    res.status(401).json({
      error: 'YouTube account is not connected. Please connect YouTube in the Connectors tab.',
      youtubeAuthError: true,
    });
    return;
  }
  if (!ytSession.grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE)) {
    res.status(403).json({
      error:
        'YouTube upload permission (youtube.upload) was not granted. Please reconnect YouTube and allow upload access.',
      youtubeAuthError: true,
    });
    return;
  }

  const { driveFileId, title, description, privacyStatus, tags } = req.body as {
    driveFileId?: string;
    title?: string;
    description?: string;
    privacyStatus?: 'private' | 'unlisted' | 'public';
    tags?: string[];
  };

  if (!driveFileId || !driveFileId.trim()) {
    res.status(400).json({ error: 'Google Drive file ID is required.' });
    return;
  }

  let driveFile: Awaited<ReturnType<typeof fetchDriveFileBuffer>>;
  try {
    driveFile = await fetchDriveFileBuffer(driveToken, driveFileId.trim(), 200 * 1024 * 1024);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to download video from Google Drive.',
    });
    return;
  }

  try {
    const freshToken = await ensureFreshYoutubeAccessToken(ytSession);
    const uploaded = await uploadVideoToYouTube(freshToken, {
      videoBuffer: driveFile.buffer,
      mimeType: driveFile.mimeType.startsWith('video/') ? driveFile.mimeType : 'video/mp4',
      title: (title || driveFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim(),
      description: description || '',
      privacyStatus:
        privacyStatus === 'public' || privacyStatus === 'unlisted' ? privacyStatus : 'private',
      tags: Array.isArray(tags) ? tags.map(String).filter(Boolean) : undefined,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, youtubeAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload Drive video to YouTube.',
    });
  }
});

// Confirmed Facebook Page Post endpoint
app.post('/api/workspace/facebook/post', async (req, res) => {
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({ error: 'Facebook is not connected.', facebookAuthError: true });
    return;
  }
  const { pageId, message, link } = req.body as {
    pageId?: string;
    message?: string;
    link?: string;
  };
  if (!pageId || !message) {
    res.status(400).json({ error: 'Page ID and message are required.' });
    return;
  }
  try {
    const result = await publishFacebookPagePost(fbSession, { pageId, message, link });
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to post to Facebook' });
  }
});

// Direct Facebook Page Video Auto-Upload (MP4 from Remotion Studio or Chat attachment)
app.post(
  '/api/workspace/facebook/upload-video',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '150mb' }),
  async (req, res) => {
    const fbSession = getFacebookSessionFromRequest(req);
    if (!fbSession) {
      res.status(401).json({
        error: 'Facebook is not connected. Please connect Facebook in the Connectors tab.',
        facebookAuthError: true,
      });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Video binary payload is required.' });
      return;
    }

    const pageId = decodeHeaderSafe(req.headers['x-fb-page-id']) || undefined;
    const title = decodeHeaderSafe(req.headers['x-fb-title']) || 'Konekt AI Video';
    const description = decodeHeaderSafe(req.headers['x-fb-description']);
    const mimeType =
      typeof req.headers['content-type'] === 'string'
        ? req.headers['content-type']
        : 'video/mp4';

    try {
      const uploaded = await uploadVideoToFacebookPage(fbSession, {
        pageId,
        videoBuffer: req.body,
        mimeType,
        title,
        description,
        filename: 'konekt-video.mp4',
      });
      res.json({ success: true, ...uploaded });
    } catch (err) {
      if (err instanceof WorkspaceApiError) {
        res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to upload video to Facebook Page.',
      });
    }
  }
);

// Server-to-Server Google Drive Video -> Facebook Page Auto-Upload (up to 200 MB)
app.post('/api/workspace/facebook/upload-from-drive', async (req, res) => {
  const driveToken = extractBearerToken(req.headers.authorization);
  if (!driveToken) {
    res.status(401).json({ error: 'Google Drive sign-in required.', authError: true });
    return;
  }
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({
      error: 'Facebook is not connected. Please connect Facebook in the Connectors tab.',
      facebookAuthError: true,
    });
    return;
  }

  const { driveFileId, pageId, title, description } = req.body as {
    driveFileId?: string;
    pageId?: string;
    title?: string;
    description?: string;
  };

  if (!driveFileId || !driveFileId.trim()) {
    res.status(400).json({ error: 'Google Drive file ID is required.' });
    return;
  }

  let driveFile: Awaited<ReturnType<typeof fetchDriveFileBuffer>>;
  try {
    driveFile = await fetchDriveFileBuffer(driveToken, driveFileId.trim(), 200 * 1024 * 1024);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to download video from Google Drive.',
    });
    return;
  }

  try {
    const uploaded = await uploadVideoToFacebookPage(fbSession, {
      pageId,
      videoBuffer: driveFile.buffer,
      mimeType: driveFile.mimeType.startsWith('video/') ? driveFile.mimeType : 'video/mp4',
      title: (title || driveFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim(),
      description: description || '',
      filename: driveFile.filename,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload Drive video to Facebook Page.',
    });
  }
});

// Read full Facebook Page details (bio, description, website, phone, emails, picture, cover)
app.get('/api/workspace/facebook/page-details', async (req, res) => {
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({ error: 'Facebook is not connected.', facebookAuthError: true });
    return;
  }
  const pageId = typeof req.query.pageId === 'string' ? req.query.pageId : undefined;
  try {
    const details = await getFacebookPageDetails(fbSession, pageId);
    res.json({ success: true, details });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load Facebook Page details.',
    });
  }
});

// Update Facebook Page bio/about, description, website, phone, email, or address
app.post('/api/workspace/facebook/update-page-info', async (req, res) => {
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({ error: 'Facebook is not connected.', facebookAuthError: true });
    return;
  }
  const { pageId, about, bio, description, website, phone, email, emails, singleLineAddress } =
    req.body as {
      pageId?: string;
      about?: string;
      bio?: string;
      description?: string;
      website?: string;
      phone?: string;
      email?: string;
      emails?: string[];
      singleLineAddress?: string;
    };
  try {
    const result = await updateFacebookPageInfo(fbSession, {
      pageId,
      about,
      bio,
      description,
      website,
      phone,
      email,
      emails,
      singleLineAddress,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update Facebook Page info.',
    });
  }
});

// Update Facebook Page profile or cover photo (from base64 upload, Google Drive file, or public URL)
app.post('/api/workspace/facebook/update-page-photo', async (req, res) => {
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({ error: 'Facebook is not connected.', facebookAuthError: true });
    return;
  }
  const {
    pageId,
    photoType,
    imageBase64,
    mimeType,
    filename,
    driveFileId,
    remoteImageUrl,
  } = req.body as {
    pageId?: string;
    photoType?: 'profile' | 'cover';
    imageBase64?: string;
    mimeType?: string;
    filename?: string;
    driveFileId?: string;
    remoteImageUrl?: string;
  };

  const targetPhotoType = photoType === 'cover' ? 'cover' : 'profile';
  let imageBuffer: Buffer | undefined;
  let resolvedMime = mimeType || 'image/jpeg';
  let resolvedName = filename || 'page-photo.jpg';

  if (imageBase64 && imageBase64.trim()) {
    const cleanB64 = imageBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    imageBuffer = Buffer.from(cleanB64, 'base64');
  } else if (driveFileId && driveFileId.trim()) {
    const driveToken = extractBearerToken(req.headers.authorization);
    if (!driveToken) {
      res.status(401).json({ error: 'Google Drive sign-in required.', authError: true });
      return;
    }
    try {
      const df = await fetchDriveFileBuffer(driveToken, driveFileId.trim(), 20 * 1024 * 1024);
      imageBuffer = df.buffer;
      resolvedMime = df.mimeType;
      resolvedName = df.filename;
    } catch (err) {
      if (err instanceof WorkspaceApiError) {
        res.status(err.status).json({ error: err.message, authError: err.authError });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to download image from Google Drive.',
      });
      return;
    }
  }

  try {
    const result = await updateFacebookPagePhoto(fbSession, {
      pageId,
      photoType: targetPhotoType,
      imageBuffer,
      mimeType: resolvedMime,
      filename: resolvedName,
      imageUrl: remoteImageUrl,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update Facebook Page photo.',
    });
  }
});

// Manage existing Facebook Page post (edit, delete, comment)
app.post('/api/workspace/facebook/manage-post', async (req, res) => {
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({ error: 'Facebook is not connected.', facebookAuthError: true });
    return;
  }
  const { pageId, postId, operation, message } = req.body as {
    pageId?: string;
    postId?: string;
    operation?: 'edit' | 'delete' | 'comment';
    message?: string;
  };
  if (!postId || !postId.trim()) {
    res.status(400).json({ error: 'Post ID is required.' });
    return;
  }
  const op = operation === 'delete' ? 'delete' : operation === 'comment' ? 'comment' : 'edit';
  try {
    const result = await manageFacebookPagePost(fbSession, {
      pageId,
      postId,
      operation: op,
      message,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to manage Facebook post.',
    });
  }
});

// Confirmed LinkedIn Post endpoint
app.post('/api/workspace/linkedin/post', async (req, res) => {
  const liSession = getLinkedInSessionFromRequest(req);
  if (!liSession) {
    res.status(401).json({
      error: 'LinkedIn is not connected. Please connect LinkedIn in the Connectors tab.',
      linkedinAuthError: true,
    });
    return;
  }
  const { commentary, link, articleTitle, visibility } = req.body as {
    commentary?: string;
    link?: string;
    articleTitle?: string;
    visibility?: 'PUBLIC' | 'CONNECTIONS';
  };
  if (!commentary || !commentary.trim()) {
    res.status(400).json({ error: 'LinkedIn post text is required.' });
    return;
  }
  try {
    const result = await publishLinkedInPost(liSession, {
      commentary,
      link,
      articleTitle,
      visibility: visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
    });
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, linkedinAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to publish LinkedIn post.',
    });
  }
});

// Direct LinkedIn Video Auto-Upload (MP4 from Remotion Studio or Chat attachment)
app.post(
  '/api/workspace/linkedin/upload-video',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '150mb' }),
  async (req, res) => {
    const liSession = getLinkedInSessionFromRequest(req);
    if (!liSession) {
      res.status(401).json({
        error: 'LinkedIn is not connected. Please connect LinkedIn in the Connectors tab.',
        linkedinAuthError: true,
      });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Video binary payload is required.' });
      return;
    }

    const title = decodeHeaderSafe(req.headers['x-li-title']) || 'Konekt AI Video';
    const commentary = decodeHeaderSafe(req.headers['x-li-commentary']) || title;
    const rawVisibility = decodeHeaderSafe(req.headers['x-li-visibility']);
    const visibility: 'PUBLIC' | 'CONNECTIONS' =
      rawVisibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC';
    const mimeType =
      typeof req.headers['content-type'] === 'string'
        ? req.headers['content-type']
        : 'video/mp4';

    try {
      const uploaded = await uploadVideoToLinkedIn(liSession, {
        videoBuffer: req.body,
        mimeType,
        title,
        commentary,
        visibility,
        filename: 'konekt-video.mp4',
      });
      res.json({ success: true, ...uploaded });
    } catch (err) {
      if (err instanceof WorkspaceApiError) {
        res.status(err.status).json({ error: err.message, linkedinAuthError: err.authError });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to upload video to LinkedIn.',
      });
    }
  }
);

// Server-to-Server Google Drive Video -> LinkedIn Auto-Upload (up to 200 MB)
app.post('/api/workspace/linkedin/upload-from-drive', async (req, res) => {
  const driveToken = extractBearerToken(req.headers.authorization);
  if (!driveToken) {
    res.status(401).json({ error: 'Google Drive sign-in required.', authError: true });
    return;
  }
  const liSession = getLinkedInSessionFromRequest(req);
  if (!liSession) {
    res.status(401).json({
      error: 'LinkedIn is not connected. Please connect LinkedIn in the Connectors tab.',
      linkedinAuthError: true,
    });
    return;
  }

  const { driveFileId, title, commentary, visibility } = req.body as {
    driveFileId?: string;
    title?: string;
    commentary?: string;
    visibility?: 'PUBLIC' | 'CONNECTIONS';
  };

  if (!driveFileId || !driveFileId.trim()) {
    res.status(400).json({ error: 'Google Drive file ID is required.' });
    return;
  }

  let driveFile: Awaited<ReturnType<typeof fetchDriveFileBuffer>>;
  try {
    driveFile = await fetchDriveFileBuffer(driveToken, driveFileId.trim(), 200 * 1024 * 1024);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, authError: err.authError });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to download video from Google Drive.',
    });
    return;
  }

  try {
    const cleanTitle = (title || driveFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim();
    const uploaded = await uploadVideoToLinkedIn(liSession, {
      videoBuffer: driveFile.buffer,
      mimeType: driveFile.mimeType.startsWith('video/') ? driveFile.mimeType : 'video/mp4',
      title: cleanTitle,
      commentary: commentary || cleanTitle,
      visibility: visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
      filename: driveFile.filename,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, linkedinAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload Drive video to LinkedIn.',
    });
  }
});

// Confirmed Custom Webhook Trigger endpoint
app.post('/api/workspace/webhook/trigger', async (req, res) => {
  const { url, payloadJson } = req.body as {
    url?: string;
    payloadJson?: string;
  };
  if (!url) {
    res.status(400).json({ error: 'Webhook URL is required.' });
    return;
  }
  try {
    const result = await triggerCustomWebhook(url, payloadJson || '{}');
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Webhook failed' });
  }
});

// Remote MCP Server Discovery & Tool Sync endpoint
app.post('/api/workspace/mcp/discover', async (req, res) => {
  const { url, apiKey } = req.body as {
    url?: string;
    apiKey?: string;
  };
  if (!url || !url.trim()) {
    res.status(400).json({ error: 'MCP server URL is required.' });
    return;
  }
  try {
    const result = await discoverMcpServer(url, apiKey);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Could not connect to MCP server.',
    });
  }
});

// Remote Video URL -> YouTube Auto-Upload
app.post('/api/workspace/youtube/upload-from-url', async (req, res) => {
  const ytSession = getYoutubeSessionFromRequest(req);
  if (!ytSession) {
    res.status(401).json({
      error: 'YouTube account is not connected. Please connect YouTube in the Connectors tab.',
      youtubeAuthError: true,
    });
    return;
  }
  if (!ytSession.grantedScopes.includes(YOUTUBE_UPLOAD_SCOPE)) {
    res.status(403).json({
      error:
        'YouTube upload permission (youtube.upload) was not granted. Please reconnect YouTube and allow upload access.',
      youtubeAuthError: true,
    });
    return;
  }

  const { remoteVideoUrl, title, description, privacyStatus, tags } = req.body as {
    remoteVideoUrl?: string;
    title?: string;
    description?: string;
    privacyStatus?: 'private' | 'unlisted' | 'public';
    tags?: string[];
  };

  if (!remoteVideoUrl || !remoteVideoUrl.trim()) {
    res.status(400).json({ error: 'Remote video URL is required.' });
    return;
  }

  try {
    const remoteFile = await fetchRemoteVideoBuffer(remoteVideoUrl.trim(), 200 * 1024 * 1024);
    const freshToken = await ensureFreshYoutubeAccessToken(ytSession);
    const uploaded = await uploadVideoToYouTube(freshToken, {
      videoBuffer: remoteFile.buffer,
      mimeType: remoteFile.mimeType,
      title: (title || remoteFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim(),
      description: description || '',
      privacyStatus:
        privacyStatus === 'public' || privacyStatus === 'unlisted' ? privacyStatus : 'private',
      tags: Array.isArray(tags) ? tags.map(String).filter(Boolean) : undefined,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, youtubeAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload remote video to YouTube.',
    });
  }
});

// Remote Video URL -> Facebook Page Auto-Upload
app.post('/api/workspace/facebook/upload-from-url', async (req, res) => {
  const fbSession = getFacebookSessionFromRequest(req);
  if (!fbSession) {
    res.status(401).json({
      error: 'Facebook is not connected. Please connect Facebook in the Connectors tab.',
      facebookAuthError: true,
    });
    return;
  }

  const { remoteVideoUrl, pageId, title, description } = req.body as {
    remoteVideoUrl?: string;
    pageId?: string;
    title?: string;
    description?: string;
  };

  if (!remoteVideoUrl || !remoteVideoUrl.trim()) {
    res.status(400).json({ error: 'Remote video URL is required.' });
    return;
  }

  try {
    const remoteFile = await fetchRemoteVideoBuffer(remoteVideoUrl.trim(), 200 * 1024 * 1024);
    const uploaded = await uploadVideoToFacebookPage(fbSession, {
      pageId,
      videoBuffer: remoteFile.buffer,
      mimeType: remoteFile.mimeType,
      title: (title || remoteFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim(),
      description: description || '',
      filename: remoteFile.filename,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, facebookAuthError: err.status === 401 });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload remote video to Facebook Page.',
    });
  }
});

// Remote Video URL -> LinkedIn Auto-Upload
app.post('/api/workspace/linkedin/upload-from-url', async (req, res) => {
  const liSession = getLinkedInSessionFromRequest(req);
  if (!liSession) {
    res.status(401).json({
      error: 'LinkedIn is not connected. Please connect LinkedIn in the Connectors tab.',
      linkedinAuthError: true,
    });
    return;
  }

  const { remoteVideoUrl, title, commentary, visibility } = req.body as {
    remoteVideoUrl?: string;
    title?: string;
    commentary?: string;
    visibility?: 'PUBLIC' | 'CONNECTIONS';
  };

  if (!remoteVideoUrl || !remoteVideoUrl.trim()) {
    res.status(400).json({ error: 'Remote video URL is required.' });
    return;
  }

  try {
    const remoteFile = await fetchRemoteVideoBuffer(remoteVideoUrl.trim(), 200 * 1024 * 1024);
    const cleanTitle = (
      title ||
      remoteFile.filename.replace(/\.[^.]+$/, '') ||
      'Konekt AI Video'
    ).trim();
    const uploaded = await uploadVideoToLinkedIn(liSession, {
      videoBuffer: remoteFile.buffer,
      mimeType: remoteFile.mimeType,
      title: cleanTitle,
      commentary: commentary || cleanTitle,
      visibility: visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
      filename: remoteFile.filename,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, linkedinAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload remote video to LinkedIn.',
    });
  }
});

// Telegram Workspace Automation Endpoints
app.get('/api/workspace/telegram/chats', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  try {
    const chats = await listTelegramChats(tgSession);
    res.json({ chats });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to list Telegram chats.',
    });
  }
});

app.get('/api/workspace/telegram/posts', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  const target = String(req.query.target || '').trim();
  const limit = Number(req.query.limit || 10);
  if (!target) {
    res.status(400).json({ error: 'Query parameter "target" (@username or link) is required.' });
    return;
  }
  try {
    const data = await readTelegramChannelPosts(tgSession, target, limit);
    res.json(data);
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to read Telegram posts.',
    });
  }
});

app.post('/api/workspace/telegram/post', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  try {
    const { targetChat, text, replyToMessageId } = req.body as {
      targetChat?: string;
      text?: string;
      replyToMessageId?: number;
    };
    const posted = await publishTelegramPost(tgSession, {
      targetChat: targetChat || '',
      text: text || '',
      replyToMessageId,
    });
    res.json({ success: true, ...posted });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to publish Telegram post.',
    });
  }
});

app.post('/api/workspace/telegram/react', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  try {
    const { target, messageId, emoji } = req.body as {
      target?: string;
      messageId?: number;
      emoji?: string;
    };
    const reacted = await reactToTelegramPost(tgSession, {
      target: target || '',
      messageId,
      emoji,
    });
    res.json({ success: true, ...reacted });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to react to Telegram post.',
    });
  }
});

app.post('/api/workspace/telegram/comment', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  try {
    const { target, messageId, commentText } = req.body as {
      target?: string;
      messageId?: number;
      commentText?: string;
    };
    const commented = await commentOnTelegramPost(tgSession, {
      target: target || '',
      messageId,
      commentText: commentText || '',
    });
    res.json({ success: true, ...commented });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to comment on Telegram post.',
    });
  }
});

app.post('/api/workspace/telegram/forward', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  try {
    const { fromTarget, messageId, toTarget } = req.body as {
      fromTarget?: string;
      messageId?: number;
      toTarget?: string;
    };
    const forwarded = await forwardTelegramPost(tgSession, {
      fromTarget: fromTarget || '',
      messageId,
      toTarget: toTarget || 'me',
    });
    res.json({ success: true, ...forwarded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to forward Telegram post.',
    });
  }
});

app.post('/api/workspace/telegram/manage', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }
  try {
    const { targetChat, messageId, operation, newText, notify } = req.body as {
      targetChat?: string;
      messageId?: number;
      operation?: 'pin' | 'unpin' | 'delete' | 'edit';
      newText?: string;
      notify?: boolean;
    };
    const managed = await manageTelegramMessage(tgSession, {
      targetChat: targetChat || '',
      messageId: Number(messageId || 0),
      operation: operation || 'pin',
      newText,
      notify,
    });
    res.json({ success: true, ...managed });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to manage Telegram message.',
    });
  }
});

app.post(
  '/api/workspace/telegram/upload-video',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '150mb' }),
  async (req, res) => {
    const tgSession = getTelegramSessionFromRequest(req);
    if (!tgSession) {
      res.status(401).json({
        error: 'Telegram is not connected yet. Connect Telegram from the Connectors tab first.',
        telegramAuthError: true,
      });
      return;
    }

    const bodyBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (bodyBuffer.length < 1024) {
      res.status(400).json({ error: 'Valid video binary payload is required for Telegram upload.' });
      return;
    }

    try {
      const targetChat = decodeHeaderSafe(req.headers['x-tg-target-chat']).trim() || tgSession.chats[0]?.id || 'me';
      const caption = decodeHeaderSafe(req.headers['x-tg-caption']);
      const filename = decodeHeaderSafe(req.headers['x-tg-filename']) || 'konekt-video.mp4';

      const uploaded = await uploadVideoToTelegram(tgSession, {
        targetChat,
        videoBuffer: bodyBuffer,
        filename,
        caption,
      });
      res.json({ success: true, ...uploaded });
    } catch (err) {
      if (err instanceof WorkspaceApiError) {
        res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to upload video to Telegram.',
      });
    }
  }
);

app.post('/api/workspace/telegram/upload-from-drive', async (req, res) => {
  const driveToken = extractBearerToken(req.headers.authorization);
  if (!driveToken) {
    res.status(401).json({ error: 'Google Sign-In required to access Drive video.', authError: true });
    return;
  }
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }

  const { driveFileId, targetChat, title, caption } = req.body as {
    driveFileId?: string;
    targetChat?: string;
    title?: string;
    caption?: string;
  };
  if (!driveFileId) {
    res.status(400).json({ error: 'driveFileId is required.' });
    return;
  }

  try {
    const driveFile = await fetchDriveFileBuffer(driveToken, driveFileId, 180 * 1024 * 1024);
    const cleanTitle = (title || driveFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim();
    const uploaded = await uploadVideoToTelegram(tgSession, {
      targetChat: (targetChat || '').trim() || tgSession.chats[0]?.id || 'me',
      videoBuffer: driveFile.buffer,
      filename: driveFile.filename || `${cleanTitle}.mp4`,
      caption: caption || cleanTitle,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      const isTgAuth = Boolean(err.authError && err.message.toLowerCase().includes('telegram'));
      res.status(err.status).json({
        error: err.message,
        authError: isTgAuth ? undefined : err.authError,
        telegramAuthError: isTgAuth || undefined,
      });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload Google Drive video to Telegram.',
    });
  }
});

app.post('/api/workspace/telegram/upload-from-url', async (req, res) => {
  const tgSession = getTelegramSessionFromRequest(req);
  if (!tgSession) {
    res.status(401).json({ error: 'Telegram is not connected yet.', telegramAuthError: true });
    return;
  }

  const { remoteVideoUrl, targetChat, title, caption } = req.body as {
    remoteVideoUrl?: string;
    targetChat?: string;
    title?: string;
    caption?: string;
  };
  if (!remoteVideoUrl || !remoteVideoUrl.trim()) {
    res.status(400).json({ error: 'Remote video URL is required.' });
    return;
  }

  try {
    const remoteFile = await fetchRemoteVideoBuffer(remoteVideoUrl.trim(), 180 * 1024 * 1024);
    const cleanTitle = (title || remoteFile.filename.replace(/\.[^.]+$/, '') || 'Konekt AI Video').trim();
    const uploaded = await uploadVideoToTelegram(tgSession, {
      targetChat: (targetChat || '').trim() || tgSession.chats[0]?.id || 'me',
      videoBuffer: remoteFile.buffer,
      filename: remoteFile.filename || `${cleanTitle}.mp4`,
      caption: caption || cleanTitle,
    });
    res.json({ success: true, ...uploaded });
  } catch (err) {
    if (err instanceof WorkspaceApiError) {
      res.status(err.status).json({ error: err.message, telegramAuthError: err.authError });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to upload remote video to Telegram.',
    });
  }
});

// Remotion Video Studio: AI Storyboard Generator (supports voiceover sync, learned Skills & reference video style matching)
app.post('/api/video/generate', async (req, res) => {
  try {
    const {
      prompt,
      aspectRatio,
      theme,
      language,
      targetDurationSec,
      audioBase64,
      audioMimeType,
      audioDurationSec,
      skillId,
      customStyle,
      referenceVideoBase64,
      referenceVideoMimeType,
      referenceVideoName,
      saveAsSkill,
    } = req.body as {
      prompt?: string;
      aspectRatio?: '16:9' | '9:16' | '1:1';
      theme?: 'midnight_cobalt' | 'emerald_slate' | 'sunset_amber' | 'crisp_light';
      language?: 'bn' | 'en';
      targetDurationSec?: number;
      audioBase64?: string;
      audioMimeType?: string;
      audioDurationSec?: number;
      skillId?: string;
      customStyle?: Partial<VideoStyleSpec>;
      referenceVideoBase64?: string;
      referenceVideoMimeType?: string;
      referenceVideoName?: string;
      saveAsSkill?: boolean;
    };

    const hasAudio = Boolean(audioBase64 || (audioDurationSec && audioDurationSec > 1));
    const hasRefVideo = Boolean(referenceVideoBase64 && referenceVideoBase64.length > 64);
    const promptText = (prompt || '').trim();
    if (!promptText && !hasAudio && !hasRefVideo) {
      res.status(400).json({ error: 'Prompt or voice audio is required to generate a video.' });
      return;
    }

    let appliedSkill = skillId ? getSkill(skillId) : undefined;
    let resolvedCustomStyle: VideoStyleSpec | undefined = appliedSkill?.videoStyle
      ? appliedSkill.videoStyle
      : customStyle
      ? sanitizeVideoStyle(customStyle)
      : undefined;
    let newlySavedSkill = undefined;

    if (hasRefVideo && referenceVideoBase64) {
      const analysis = await analyzeReferenceVideoToStyleSpec(ai, {
        videoBase64: referenceVideoBase64,
        mimeType: referenceVideoMimeType || 'video/mp4',
        userNote: promptText || undefined,
        language,
      });
      resolvedCustomStyle = analysis.videoStyle;
      if (saveAsSkill !== false) {
        newlySavedSkill = createSkill({
          name: analysis.name,
          category: 'video_style',
          description: analysis.description,
          instructions: analysis.instructions,
          enabled: true,
          triggerMode: 'on_demand',
          videoStyle: analysis.videoStyle,
          sourceVideoName: referenceVideoName || 'Reference Video',
        });
        appliedSkill = newlySavedSkill;
      }
    }

    if (appliedSkill) {
      incrementSkillUsage(appliedSkill.id);
    }

    const effectiveTargetSec =
      audioDurationSec && audioDurationSec > 1
        ? audioDurationSec
        : inferRequestedDurationSec(promptText, targetDurationSec);

    const avgSec = resolvedCustomStyle?.avgSceneDurationSec || 2.1;
    const desiredSceneCount = effectiveTargetSec
      ? Math.min(36, Math.max(8, Math.round(effectiveTargetSec / avgSec)))
      : 10;

    const timingGuidance = effectiveTargetSec
      ? `Target total video duration is ${Math.round(effectiveTargetSec)} seconds (${(
          effectiveTargetSec / 60
        ).toFixed(1)} minutes). Generate around ${desiredSceneCount} rapid beat-by-beat scenes (~${Math.max(1.1, avgSec - 0.5).toFixed(1)} to ${(avgSec + 0.6).toFixed(1)} seconds each!) whose durationSec values sum to ${Math.round(
          effectiveTargetSec
        )} seconds.`
      : `Generate 8 to 12 crisp, rapid-cut ~${avgSec.toFixed(1)}s scenes (18-28s total) where visuals switch with every spoken phrase.`;

    const audioGuidance = audioBase64
      ? 'An audio voiceover is attached. Listen carefully from 00:00 to the end, break every single spoken sentence/phrase into its own 1.2s-2.5s scene in exact chronological order, and choose the exact semantic visual layout that matches what is being said at that moment!'
      : '';

    const styleDirective = buildVideoPromptFromStyle(
      resolvedCustomStyle,
      appliedSkill?.name,
      appliedSkill?.instructions
    );

    const systemInstruction = `You are an elite Motion Graphics director (Claude Motion & Dark Glass Explainer style).
Create a rapid, voice-synced animated storyboard in the exact language of the user's prompt or voiceover (${
      language === 'en' ? 'English' : 'Bengali/বাংলা if Bengali is used, otherwise English'
    }).
${timingGuidance}
${audioGuidance}
${styleDirective ? `\n${styleDirective}\n` : ''}
CRITICAL PACING & SEMANTIC VISUAL RULES ("কথার সাথে সাথে প্রতি ১-২ সেকেন্ডে সিন পরিবর্তন হবে এবং যে কথা বলবে সেই ধরন এর animation আসবে"):
- NEVER hold one scene for 10+ seconds. Cut cleanly every 1.2 to 2.6 seconds phrase-by-phrase!
- Every scene needs a short top kicker (2-3 words), a bold punchy headline (2-7 words) with a "highlightWord" phrase highlighted in bright accent color, and a crisp bottom narration "caption".
- Match EVERY spoken idea to its exact visual layout:
  • "title_hero" — Opening click/follow/start hook (dark browser card + cursor clicking "+ Follow" OR Claude Motion geometric device card; set metricValue to brand/timer, badgeText to "+ Follow" or "LIVE ✓").
  • "mystery_grid" — When mentioning a list, secret items, or count (e.g. "10 free tools" -> 10 glowing "?" mystery cards lighting up sequentially; set metricValue="10", badgeText="আপনার জন্য").
  • "audio_pulse" — When emphasizing a surprising statement ("হ্যাঁ, ঠিকই শুনেছেন" / "Yes, you heard right" -> pulsing sonar rings + sound equalizer).
  • "free_unlock" — When saying something is free/unlocked ("সবকিছু ফ্রি" -> open padlock + giant "FREE" + checkmark rows; set metricValue="FREE").
  • "receipt_ticket" — When saying zero cost/no money ("এক টাকাও লাগবে না" -> white serrated receipt with "৳০" or "$0" + green "FREE" stamp).
  • "comment_box" — When asking viewers to comment a keyword ("কমেন্টে লিখুন..." -> typing animation inside comment box; set metricValue to the keyword).
  • "chat_delivery" — When saying we'll send/deliver it ("মেসেঞ্জারে/ইনবক্সে পাঠাব" -> Messenger/Inbox card popping attachment + "পাঠানো হয়েছে ✓").
  • "chart_bar" / "chart_trend" — When mentioning stats, growth, comparisons, or percentages (include 3-5 numeric chartData points).
  • "flow_diagram" — When explaining step-by-step workflow or automation (include 3-4 steps).
  • "feature_cards" / "metric_highlight" / "step_timeline" — When listing features, steps, or highlighting a big KPI number.
  • "outro_heart" — Closing thank-you/subscribe wrap-up (glowing emerald heart emblem).`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              layout: { type: Type.STRING },
              durationSec: { type: Type.NUMBER },
              kicker: { type: Type.STRING },
              headline: { type: Type.STRING },
              highlightWord: { type: Type.STRING },
              subtext: { type: Type.STRING },
              caption: { type: Type.STRING },
              badgeText: { type: Type.STRING },
              bullets: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              metricValue: { type: Type.STRING },
              metricLabel: { type: Type.STRING },
              chartData: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                  },
                  required: ['label', 'value'],
                },
              },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    status: { type: Type.STRING },
                  },
                  required: ['title'],
                },
              },
            },
            required: ['layout', 'durationSec', 'kicker', 'headline', 'subtext', 'caption'],
          },
        },
      },
      required: ['title', 'scenes'],
    };

    const userParts: Part[] = [];
    if (audioBase64 && audioBase64.length < 28 * 1024 * 1024) {
      const cleanMime = (audioMimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      const normalizedMime =
        cleanMime === 'audio/m4a' || cleanMime === 'audio/x-m4a' ? 'audio/mp4' : cleanMime;
      userParts.push({
        inlineData: {
          mimeType: normalizedMime,
          data: audioBase64,
        },
      });
    }
    userParts.push({
      text:
        promptText ||
        (language === 'en'
          ? 'Create a complete Claude Motion animated storyboard synced accurately to this voiceover.'
          : 'এই ভয়েস অডিওর প্রতিটি অংশ ও সময়ের সাথে মিলিয়ে একটি সম্পূর্ণ Claude Motion স্টাইল অ্যানিমেটেড ভিডিও স্টোরিবোর্ড তৈরি করো।'),
    });

    const contentsPayload: Content[] = [{ role: 'user', parts: userParts }];

    let response;
    try {
      response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: contentsPayload,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
        28000,
        'Gemini Video (gemini-4-hydrogen)'
      );
    } catch (err) {
      if (!isTransientOrModelFallbackError(err)) throw err;
      await sleep(400);
      response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: contentsPayload,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
        28000,
        'Gemini Video (gemini-3.1-flash-lite)'
      );
    }

    const parsed = JSON.parse((response.text || '{}').trim()) as {
      title?: string;
      scenes?: Array<Record<string, unknown>>;
    };

    const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
    if (rawScenes.length === 0) {
      throw new Error('Could not generate video scenes from prompt.');
    }

    const storyboard = {
      title: parsed.title || 'Konekt Motion Video',
      aspectRatio: aspectRatio === '9:16' || aspectRatio === '1:1' ? aspectRatio : '16:9',
      fps: 30,
      theme:
        resolvedCustomStyle?.baseTheme ||
        (theme === 'crisp_light' || theme === 'sunset_amber' || theme === 'midnight_cobalt'
          ? theme
          : 'emerald_slate'),
      ...(appliedSkill ? { styleSkillId: appliedSkill.id, styleSkillName: appliedSkill.name } : {}),
      ...(resolvedCustomStyle ? { customStyle: resolvedCustomStyle } : {}),
      scenes: normalizeGeneratedScenes(rawScenes, effectiveTargetSec),
    };

    res.json({ storyboard, ...(newlySavedSkill ? { savedSkill: newlySavedSkill } : {}) });
  } catch (error) {
    console.error('Video generate error:', error);
    if (isQuotaOrRateLimitError(error)) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        error:
          'Gemini API rate limit or quota exceeded. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
      });
      return;
    }
    if (isModelUnavailableError(error)) {
      res.status(503).json({
        code: 'MODEL_UNAVAILABLE',
        error: extractReadableGeminiError(
          error,
          'AI video service is temporarily busy due to high demand. Please try again in a few seconds.'
        ),
      });
      return;
    }
    res.status(500).json({
      error: extractReadableGeminiError(error, 'Failed to generate video storyboard'),
    });
  }
});

// Remotion Video Studio: Chunked FFmpeg MP4 Export with Voice Audio Sync
app.post('/api/video/mp4/start', async (req, res) => {
  try {
    const { fps, title } = req.body as { fps?: number; title?: string };
    const jobId = await createVideoRenderJob(fps, title);
    res.json({ jobId });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to initialize MP4 job',
    });
  }
});

app.post(
  '/api/video/mp4/audio',
  express.raw({ type: 'application/octet-stream', limit: '60mb' }),
  async (req, res) => {
    try {
      const jobId = typeof req.headers['x-job-id'] === 'string' ? req.headers['x-job-id'] : '';
      const mimeType =
        typeof req.headers['x-audio-mime'] === 'string'
          ? req.headers['x-audio-mime']
          : 'audio/webm';
      if (!jobId || !Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Valid X-Job-Id header and audio bytes are required.' });
        return;
      }
      await attachJobAudio(jobId, req.body, mimeType);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to attach voice audio',
      });
    }
  }
);

app.post('/api/video/mp4/chunk', async (req, res) => {
  try {
    const { jobId, startIndex, frames } = req.body as {
      jobId?: string;
      startIndex?: number;
      frames?: Array<string | VideoFrameInput>;
    };
    if (!jobId || !Array.isArray(frames)) {
      res.status(400).json({ error: 'jobId and frames array are required.' });
      return;
    }
    await appendVideoFrames(jobId, Number(startIndex || 0), frames);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save video frames',
    });
  }
});

app.post('/api/video/mp4/finish', async (req, res) => {
  try {
    const { jobId } = req.body as { jobId?: string };
    if (!jobId) {
      res.status(400).json({ error: 'jobId is required.' });
      return;
    }
    const { buffer, filename } = await encodeJobToMp4(jobId);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'MP4 encoding failed',
    });
  }
});

app.post('/api/tts/generate', async (req, res) => {
  try {
    const { script, title, mode, voiceName, secondVoiceName, style } = req.body as {
      script?: string;
      title?: string;
      mode?: 'single' | 'dialogue';
      voiceName?: string;
      secondVoiceName?: string;
      style?: string;
    };

    if (!script || typeof script !== 'string' || !script.trim()) {
      res.status(400).json({ error: 'Please enter a script to generate voiceover audio.' });
      return;
    }

    const { wavBuffer: _omitWav, ...audio } = await generateSpeechWav(aiTts, {
      script,
      title,
      mode,
      voiceName,
      secondVoiceName,
      style,
    });

    res.json({ audio });
  } catch (error) {
    console.error('TTS generate error:', error);
    if (isQuotaOrRateLimitError(error)) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        error:
          'Gemini API rate limit or quota exceeded. Please wait a moment and try again.',
      });
      return;
    }
    if (isModelUnavailableError(error)) {
      res.status(503).json({
        code: 'MODEL_UNAVAILABLE',
        error: extractReadableGeminiError(
          error,
          'AI voice service is temporarily busy due to high demand. Please retry in a few seconds.'
        ),
      });
      return;
    }
    res.status(500).json({
      error: extractReadableGeminiError(error, 'Failed to generate voiceover audio'),
    });
  }
});

// Background Automation Scheduler API endpoints
app.get('/api/schedules', (_req, res) => {
  res.json({ jobs: listScheduledJobs() });
});

app.post('/api/schedules', (req, res) => {
  try {
    const accessToken = extractBearerToken(req.headers.authorization);
    const facebookSessionId = getFacebookSessionIdFromRequest(req) || undefined;
    const linkedinSessionId = getLinkedInSessionIdFromRequest(req) || undefined;
    const youtubeSessionId = getYoutubeSessionIdFromRequest(req) || undefined;
    const telegramSessionId = getTelegramSessionIdFromRequest(req) || undefined;

    const body = req.body as {
      title?: string;
      taskPrompt?: string;
      frequency?: ScheduleFrequency;
      timeOfDay?: string;
      runDate?: string;
      daysOfWeek?: number[];
      intervalMinutes?: number;
      timezoneOffsetMinutes?: number;
      timezoneName?: string;
      executionMode?: ScheduleExecutionMode;
      directPayload?: Record<string, unknown>;
      language?: 'bn' | 'en';
      connectors?: {
        gmail?: boolean;
        drive?: boolean;
        youtube?: boolean;
        web?: boolean;
        facebook?: boolean;
        linkedin?: boolean;
        telegram?: boolean;
      };
      customConnectors?: ScheduledCustomConnector[];
    };

    if (!body.title?.trim() && !body.taskPrompt?.trim()) {
      res.status(400).json({ error: 'Schedule title or taskPrompt is required.' });
      return;
    }

    const job = createScheduledJob({
      title: body.title || 'Scheduled Automation',
      taskPrompt: body.taskPrompt || body.title || '',
      frequency: body.frequency,
      timeOfDay: body.timeOfDay,
      runDate: body.runDate,
      daysOfWeek: body.daysOfWeek,
      intervalMinutes: body.intervalMinutes,
      timezoneOffsetMinutes: body.timezoneOffsetMinutes,
      timezoneName: body.timezoneName,
      executionMode: body.executionMode,
      directPayload: body.directPayload,
      language: body.language,
      connectors: body.connectors,
      customConnectors: body.customConnectors,
      credentials: {
        googleAccessToken: accessToken || undefined,
        facebookSessionId,
        linkedinSessionId,
        youtubeSessionId,
        telegramSessionId,
      },
    });

    res.status(201).json({ job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to create schedule.',
    });
  }
});

app.patch('/api/schedules/:id', (req, res) => {
  const id = String(req.params.id || '');
  const existing = getScheduledJob(id);
  if (!existing) {
    res.status(404).json({ error: 'Scheduled task not found.' });
    return;
  }

  const accessToken = extractBearerToken(req.headers.authorization);
  const facebookSessionId = getFacebookSessionIdFromRequest(req) || undefined;
  const linkedinSessionId = getLinkedInSessionIdFromRequest(req) || undefined;
  const youtubeSessionId = getYoutubeSessionIdFromRequest(req) || undefined;
  const telegramSessionId = getTelegramSessionIdFromRequest(req) || undefined;

  const body = req.body as Partial<{
    title: string;
    taskPrompt: string;
    frequency: ScheduleFrequency;
    timeOfDay: string;
    runDate: string;
    daysOfWeek: number[];
    intervalMinutes: number;
    timezoneOffsetMinutes: number;
    timezoneName: string;
    executionMode: ScheduleExecutionMode;
    directPayload: Record<string, unknown>;
    status: 'active' | 'paused';
    connectors: {
      gmail?: boolean;
      drive?: boolean;
      youtube?: boolean;
      web?: boolean;
      facebook?: boolean;
      linkedin?: boolean;
      telegram?: boolean;
    };
    customConnectors: ScheduledCustomConnector[];
  }>;

  const job = updateScheduledJob(id, {
    ...body,
    credentials: {
      ...(accessToken ? { googleAccessToken: accessToken } : {}),
      ...(facebookSessionId ? { facebookSessionId } : {}),
      ...(linkedinSessionId ? { linkedinSessionId } : {}),
      ...(youtubeSessionId ? { youtubeSessionId } : {}),
      ...(telegramSessionId ? { telegramSessionId } : {}),
    },
  });

  res.json({ job });
});

app.post('/api/schedules/:id/toggle', (req, res) => {
  const id = String(req.params.id || '');
  const job = toggleScheduledJob(id);
  if (!job) {
    res.status(404).json({ error: 'Scheduled task not found.' });
    return;
  }
  res.json({ job });
});

app.post('/api/schedules/:id/run-now', async (req, res) => {
  const id = String(req.params.id || '');
  const existing = getScheduledJob(id);
  if (!existing) {
    res.status(404).json({ error: 'Scheduled task not found.' });
    return;
  }

  // Refresh latest tokens/sessions if caller sent fresher headers
  const accessToken = extractBearerToken(req.headers.authorization);
  const facebookSessionId = getFacebookSessionIdFromRequest(req) || undefined;
  const linkedinSessionId = getLinkedInSessionIdFromRequest(req) || undefined;
  const youtubeSessionId = getYoutubeSessionIdFromRequest(req) || undefined;
  const telegramSessionId = getTelegramSessionIdFromRequest(req) || undefined;

  if (accessToken || facebookSessionId || linkedinSessionId || youtubeSessionId || telegramSessionId) {
    updateScheduledJob(id, {
      credentials: {
        ...(accessToken ? { googleAccessToken: accessToken } : {}),
        ...(facebookSessionId ? { facebookSessionId } : {}),
        ...(linkedinSessionId ? { linkedinSessionId } : {}),
        ...(youtubeSessionId ? { youtubeSessionId } : {}),
        ...(telegramSessionId ? { telegramSessionId } : {}),
      },
    });
  }

  const job = await executeScheduledJob(id, {
    ai,
    aiTts,
    sessions: {
      facebookSessions,
      youtubeSessions,
      linkedinSessions,
      telegramSessions,
    },
  });

  res.json({ job });
});

app.delete('/api/schedules/:id', (req, res) => {
  const id = String(req.params.id || '');
  const deleted = deleteScheduledJob(id);
  if (!deleted) {
    res.status(404).json({ error: 'Scheduled task not found.' });
    return;
  }
  res.json({ success: true });
});

async function startServer() {
  startSchedulerLoop({
    ai,
    aiTts,
    sessions: {
      facebookSessions,
      youtubeSessions,
      linkedinSessions,
      telegramSessions,
    },
  });
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Konekt server running on http://0.0.0.0:${port}`);
  });
}

startServer();
