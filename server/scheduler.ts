import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Content, FunctionDeclaration, GenerateContentResponse, Tool } from '@google/genai';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  type FacebookSessionData,
  type LinkedinSessionData,
  type YoutubeSessionData,
  callMcpTool,
  discoverMcpServer,
  ensureFreshYoutubeAccessToken,
  fetchRemoteVideoBuffer,
  fetchWebsitePreview,
  getFacebookPageDetails,
  getFacebookPagePosts,
  getLinkedInPosts,
  getMyYoutubeChannel,
  getYoutubeVideoInfo,
  manageFacebookPagePost,
  publishFacebookPagePost,
  publishLinkedInPost,
  triggerCustomWebhook,
  updateFacebookPageInfo,
  updateFacebookPagePhoto,
  uploadVideoToFacebookPage,
  uploadVideoToLinkedIn,
  uploadVideoToYouTube,
} from './connectors.ts';
import {
  type TelegramSessionData,
  commentOnTelegramPost,
  forwardTelegramPost,
  listTelegramChats,
  manageTelegramMessage,
  publishTelegramPost,
  reactToTelegramPost,
  readTelegramChannelPosts,
  uploadVideoToTelegram,
} from './telegram.ts';
import {
  WorkspaceApiError,
  createDriveFile,
  fetchDriveFileBuffer,
  listDriveFiles,
  listGmailMessages,
  readDriveFile,
  readGmailMessage,
  sendGmailMessage,
} from './workspace.ts';
import type { VideoAspectRatio, VideoThemePreset } from '../src/lib/videoStoryboard.ts';
import { normalizeGeneratedScenes, renderStoryboardToMp4Buffer } from './motionRender.ts';
import { generateSpeechWav } from './tts.ts';
import {
  formatSkillsForSystemPrompt,
  getSkill,
  incrementSkillUsage,
  listSkills,
  sanitizeVideoStyle,
} from './skills.ts';

export type ScheduleFrequency = 'once' | 'daily' | 'weekly' | 'interval';

export type ScheduleExecutionMode =
  | 'ai_autonomous'
  | 'telegram_post'
  | 'facebook_post'
  | 'linkedin_post'
  | 'gmail_send'
  | 'webhook_trigger';

export interface ScheduleRunLog {
  id: string;
  startedAt: string;
  finishedAt: string;
  status: 'success' | 'error';
  summary: string;
  resultUrl?: string;
  error?: string;
  toolSteps?: Array<{
    tool: string;
    connector: string;
    summary: string;
    status: string;
  }>;
}

export interface ScheduledCustomConnector {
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
}

export interface StoredScheduleJob {
  id: string;
  title: string;
  taskPrompt: string;
  frequency: ScheduleFrequency;
  timeOfDay: string; // "HH:mm"
  runDate?: string; // "YYYY-MM-DD" in user's local timezone
  daysOfWeek?: number[]; // 0-6
  intervalMinutes?: number;
  timezoneOffsetMinutes: number; // -new Date().getTimezoneOffset(), e.g. +360 for Dhaka
  timezoneName: string;
  nextRunAt: string | null;
  status: 'active' | 'paused' | 'completed' | 'running' | 'failed';
  executionMode: ScheduleExecutionMode;
  directPayload?: Record<string, unknown>;
  language: 'bn' | 'en';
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
  credentials: {
    googleAccessToken?: string;
    facebookSessionId?: string;
    linkedinSessionId?: string;
    youtubeSessionId?: string;
    telegramSessionId?: string;
  };
  runCount: number;
  lastRunAt: string | null;
  lastStatus?: 'success' | 'error';
  lastSummary?: string;
  history: ScheduleRunLog[];
  createdAt: string;
  updatedAt: string;
}

export interface SchedulerSessionMaps {
  facebookSessions: Map<string, FacebookSessionData>;
  youtubeSessions: Map<string, YoutubeSessionData>;
  linkedinSessions: Map<string, LinkedinSessionData>;
  telegramSessions: Map<string, TelegramSessionData>;
}

const DATA_DIR = path.resolve(process.cwd(), '.konekt-data');
const SCHEDULES_FILE = path.join(DATA_DIR, 'schedules.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

const jobsMap = new Map<string, StoredScheduleJob>();
const runningJobIds = new Set<string>();
let tickerHandle: ReturnType<typeof setInterval> | null = null;
let initialized = false;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function saveSchedulesToDisk() {
  try {
    ensureDataDir();
    const list = Array.from(jobsMap.values());
    fs.writeFileSync(SCHEDULES_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist schedules:', err);
  }
}

function loadSchedulesFromDisk() {
  try {
    if (!fs.existsSync(SCHEDULES_FILE)) return;
    const raw = fs.readFileSync(SCHEDULES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    let recovered = false;
    for (const item of parsed as StoredScheduleJob[]) {
      if (!item || typeof item.id !== 'string') continue;
      if (item.status === 'running') {
        // Recover interrupted runs after server restart
        item.status = item.nextRunAt ? 'active' : 'failed';
        recovered = true;
      }
      jobsMap.set(item.id, item);
    }
    if (recovered) {
      saveSchedulesToDisk();
    }
  } catch (err) {
    console.error('Failed to load persisted schedules:', err);
  }
}

export function hydratePersistedSessions(maps: SchedulerSessionMaps) {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      facebook?: Array<[string, FacebookSessionData]>;
      youtube?: Array<[string, YoutubeSessionData]>;
      linkedin?: Array<[string, LinkedinSessionData]>;
      telegram?: Array<[string, TelegramSessionData]>;
    };
    if (Array.isArray(parsed.facebook)) {
      for (const [k, v] of parsed.facebook) maps.facebookSessions.set(k, v);
    }
    if (Array.isArray(parsed.youtube)) {
      for (const [k, v] of parsed.youtube) maps.youtubeSessions.set(k, v);
    }
    if (Array.isArray(parsed.linkedin)) {
      for (const [k, v] of parsed.linkedin) maps.linkedinSessions.set(k, v);
    }
    if (Array.isArray(parsed.telegram)) {
      for (const [k, v] of parsed.telegram) maps.telegramSessions.set(k, v);
    }
  } catch (err) {
    console.error('Failed to hydrate persisted sessions:', err);
  }
}

export function savePersistedSessions(maps: SchedulerSessionMaps) {
  try {
    ensureDataDir();
    const payload = {
      facebook: Array.from(maps.facebookSessions.entries()),
      youtube: Array.from(maps.youtubeSessions.entries()),
      linkedin: Array.from(maps.linkedinSessions.entries()),
      telegram: Array.from(maps.telegramSessions.entries()),
    };
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(payload), 'utf8');
  } catch (err) {
    console.error('Failed to persist sessions:', err);
  }
}

function parseTimeOfDay(raw?: string): { hour: number; minute: number } {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return { hour: 23, minute: 0 };
  }
  const hour = Math.min(Math.max(Number.parseInt(match[1], 10), 0), 23);
  const minute = Math.min(Math.max(Number.parseInt(match[2], 10), 0), 59);
  return { hour, minute };
}

export function formatTimeOfDay(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function computeNextRunAt(params: {
  frequency: ScheduleFrequency;
  timeOfDay?: string;
  runDate?: string;
  daysOfWeek?: number[];
  intervalMinutes?: number;
  timezoneOffsetMinutes?: number;
  afterMs?: number;
}): string | null {
  const offsetMin = Number.isFinite(params.timezoneOffsetMinutes)
    ? Number(params.timezoneOffsetMinutes)
    : 0;
  const offsetMs = offsetMin * 60 * 1000;
  const nowMs = params.afterMs ?? Date.now();
  const { hour, minute } = parseTimeOfDay(params.timeOfDay);

  if (params.frequency === 'interval') {
    const mins = Math.max(1, Math.min(Number(params.intervalMinutes || 60), 10080));
    return new Date(nowMs + mins * 60 * 1000).toISOString();
  }

  const shiftedNow = new Date(nowMs + offsetMs);
  const localYear = shiftedNow.getUTCFullYear();
  const localMonth = shiftedNow.getUTCMonth();
  const localDay = shiftedNow.getUTCDate();

  if (params.frequency === 'once') {
    if (params.runDate && /^\d{4}-\d{2}-\d{2}$/.test(params.runDate.trim())) {
      const [y, m, d] = params.runDate.trim().split('-').map((n) => Number.parseInt(n, 10));
      const candidateUtc = Date.UTC(y, m - 1, d, hour, minute, 0, 0) - offsetMs;
      // If user explicitly picked today's date for a time earlier in the day within the last 2 mins, allow immediate run; otherwise if far past, bump by 1 day
      if (candidateUtc >= nowMs - 90 * 1000) {
        return new Date(Math.max(candidateUtc, nowMs)).toISOString();
      }
      return new Date(candidateUtc + 24 * 60 * 60 * 1000).toISOString();
    }

    const todayCandidate = Date.UTC(localYear, localMonth, localDay, hour, minute, 0, 0) - offsetMs;
    if (todayCandidate >= nowMs - 90 * 1000) {
      return new Date(Math.max(todayCandidate, nowMs)).toISOString();
    }
    return new Date(todayCandidate + 24 * 60 * 60 * 1000).toISOString();
  }

  if (params.frequency === 'daily') {
    const todayCandidate = Date.UTC(localYear, localMonth, localDay, hour, minute, 0, 0) - offsetMs;
    if (todayCandidate > nowMs + 5000) {
      return new Date(todayCandidate).toISOString();
    }
    return new Date(todayCandidate + 24 * 60 * 60 * 1000).toISOString();
  }

  // Weekly
  const validDays =
    Array.isArray(params.daysOfWeek) && params.daysOfWeek.length > 0
      ? new Set(params.daysOfWeek.map((d) => ((Number(d) % 7) + 7) % 7))
      : new Set([shiftedNow.getUTCDay()]);

  for (let delta = 0; delta <= 7; delta++) {
    const dayDate = new Date(Date.UTC(localYear, localMonth, localDay + delta, hour, minute, 0, 0));
    if (!validDays.has(dayDate.getUTCDay())) continue;
    const candidateUtc = dayDate.getTime() - offsetMs;
    if (candidateUtc > nowMs + 5000) {
      return new Date(candidateUtc).toISOString();
    }
  }
  return new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
}

export function getLocalDateString(timezoneOffsetMinutes: number, nowMs = Date.now()): string {
  const shifted = new Date(nowMs + timezoneOffsetMinutes * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toPublicScheduleJob(job: StoredScheduleJob) {
  return {
    id: job.id,
    title: job.title,
    taskPrompt: job.taskPrompt,
    frequency: job.frequency,
    timeOfDay: job.timeOfDay,
    runDate: job.runDate,
    daysOfWeek: job.daysOfWeek,
    intervalMinutes: job.intervalMinutes,
    timezoneOffsetMinutes: job.timezoneOffsetMinutes,
    timezoneName: job.timezoneName,
    nextRunAt: job.nextRunAt,
    status: job.status,
    executionMode: job.executionMode,
    directPayload: job.directPayload,
    language: job.language,
    runCount: job.runCount,
    lastRunAt: job.lastRunAt,
    lastStatus: job.lastStatus,
    lastSummary: job.lastSummary,
    history: job.history,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

export function listScheduledJobs() {
  return Array.from(jobsMap.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toPublicScheduleJob);
}

export function getScheduledJob(id: string): StoredScheduleJob | undefined {
  return jobsMap.get(id);
}

export function createScheduledJob(input: {
  title: string;
  taskPrompt: string;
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
  connectors?: StoredScheduleJob['connectors'];
  customConnectors?: ScheduledCustomConnector[];
  credentials?: StoredScheduleJob['credentials'];
}) {
  const nowIso = new Date().toISOString();
  const frequency: ScheduleFrequency =
    input.frequency === 'daily' || input.frequency === 'weekly' || input.frequency === 'interval'
      ? input.frequency
      : 'once';
  const { hour, minute } = parseTimeOfDay(input.timeOfDay || '23:00');
  const timeOfDay = formatTimeOfDay(hour, minute);
  const timezoneOffsetMinutes = Number.isFinite(input.timezoneOffsetMinutes)
    ? Number(input.timezoneOffsetMinutes)
    : 0;
  const timezoneName = (input.timezoneName || 'UTC').trim() || 'UTC';
  const runDate =
    frequency === 'once'
      ? (input.runDate || '').trim() || getLocalDateString(timezoneOffsetMinutes)
      : undefined;

  const nextRunAt = computeNextRunAt({
    frequency,
    timeOfDay,
    runDate,
    daysOfWeek: input.daysOfWeek,
    intervalMinutes: input.intervalMinutes,
    timezoneOffsetMinutes,
  });

  const job: StoredScheduleJob = {
    id: `sched_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    title: (input.title || 'Scheduled Automation').trim().slice(0, 120),
    taskPrompt: (input.taskPrompt || '').trim(),
    frequency,
    timeOfDay,
    runDate,
    daysOfWeek: Array.isArray(input.daysOfWeek) ? input.daysOfWeek : undefined,
    intervalMinutes: input.intervalMinutes ? Number(input.intervalMinutes) : undefined,
    timezoneOffsetMinutes,
    timezoneName,
    nextRunAt,
    status: 'active',
    executionMode: input.executionMode || 'ai_autonomous',
    directPayload: input.directPayload,
    language: input.language === 'en' ? 'en' : 'bn',
    connectors: input.connectors || {
      gmail: true,
      drive: true,
      youtube: true,
      web: true,
      facebook: true,
      linkedin: true,
      telegram: true,
    },
    customConnectors: Array.isArray(input.customConnectors) ? input.customConnectors : [],
    credentials: input.credentials || {},
    runCount: 0,
    lastRunAt: null,
    history: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  jobsMap.set(job.id, job);
  saveSchedulesToDisk();
  return toPublicScheduleJob(job);
}

export function updateScheduledJob(
  id: string,
  patch: Partial<{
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
    status: StoredScheduleJob['status'];
    credentials: StoredScheduleJob['credentials'];
    connectors: StoredScheduleJob['connectors'];
    customConnectors: ScheduledCustomConnector[];
  }>
) {
  const existing = jobsMap.get(id);
  if (!existing) return null;

  const nextFreq = patch.frequency || existing.frequency;
  const { hour, minute } = parseTimeOfDay(patch.timeOfDay || existing.timeOfDay);
  const nextTime = formatTimeOfDay(hour, minute);
  const nextOffset =
    patch.timezoneOffsetMinutes !== undefined
      ? Number(patch.timezoneOffsetMinutes)
      : existing.timezoneOffsetMinutes;
  const nextDate =
    nextFreq === 'once'
      ? patch.runDate ?? existing.runDate ?? getLocalDateString(nextOffset)
      : undefined;

  const updated: StoredScheduleJob = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
    taskPrompt: patch.taskPrompt !== undefined ? patch.taskPrompt.trim() : existing.taskPrompt,
    frequency: nextFreq,
    timeOfDay: nextTime,
    runDate: nextDate,
    daysOfWeek: patch.daysOfWeek !== undefined ? patch.daysOfWeek : existing.daysOfWeek,
    intervalMinutes:
      patch.intervalMinutes !== undefined ? patch.intervalMinutes : existing.intervalMinutes,
    timezoneOffsetMinutes: nextOffset,
    timezoneName: patch.timezoneName ?? existing.timezoneName,
    executionMode: patch.executionMode ?? existing.executionMode,
    directPayload: patch.directPayload ?? existing.directPayload,
    connectors: patch.connectors ?? existing.connectors,
    customConnectors: patch.customConnectors ?? existing.customConnectors,
    credentials: patch.credentials ? { ...existing.credentials, ...patch.credentials } : existing.credentials,
    status: patch.status ?? existing.status,
    updatedAt: new Date().toISOString(),
  };

  if (
    updated.status === 'active' ||
    patch.frequency !== undefined ||
    patch.timeOfDay !== undefined ||
    patch.runDate !== undefined ||
    patch.daysOfWeek !== undefined ||
    patch.intervalMinutes !== undefined
  ) {
    updated.nextRunAt = computeNextRunAt({
      frequency: updated.frequency,
      timeOfDay: updated.timeOfDay,
      runDate: updated.runDate,
      daysOfWeek: updated.daysOfWeek,
      intervalMinutes: updated.intervalMinutes,
      timezoneOffsetMinutes: updated.timezoneOffsetMinutes,
    });
    if (patch.status === undefined && updated.status === 'completed') {
      updated.status = 'active';
    }
  }

  jobsMap.set(id, updated);
  saveSchedulesToDisk();
  return toPublicScheduleJob(updated);
}

export function toggleScheduledJob(id: string) {
  const existing = jobsMap.get(id);
  if (!existing) return null;
  if (existing.status === 'running') {
    return toPublicScheduleJob(existing);
  }
  if (existing.status === 'paused' || existing.status === 'completed' || existing.status === 'failed') {
    existing.status = 'active';
    existing.nextRunAt = computeNextRunAt({
      frequency: existing.frequency,
      timeOfDay: existing.timeOfDay,
      runDate: existing.frequency === 'once' ? existing.runDate : undefined,
      daysOfWeek: existing.daysOfWeek,
      intervalMinutes: existing.intervalMinutes,
      timezoneOffsetMinutes: existing.timezoneOffsetMinutes,
    });
  } else {
    existing.status = 'paused';
  }
  existing.updatedAt = new Date().toISOString();
  saveSchedulesToDisk();
  return toPublicScheduleJob(existing);
}

export function deleteScheduledJob(id: string): boolean {
  const deleted = jobsMap.delete(id);
  if (deleted) saveSchedulesToDisk();
  return deleted;
}

function resolveSession<T>(
  preferredId: string | undefined,
  map: Map<string, T>
): T | null {
  if (preferredId && map.has(preferredId)) {
    return map.get(preferredId) || null;
  }
  const all = Array.from(map.values());
  return all.length > 0 ? all[all.length - 1] : null;
}

function getAutonomousDeclarations(
  job: StoredScheduleJob,
  hasMcp: boolean,
  hasWebhooks: boolean
): FunctionDeclaration[] {
  const decls: FunctionDeclaration[] = [
    {
      name: 'fetch_website_content',
      description: 'Fetch readable text and title from any public https:// or http:// website.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          url: { type: Type.STRING },
        },
        required: ['url'],
      },
    },
    {
      name: 'generate_voiceover',
      description:
        'Generate natural spoken WAV voiceover audio from a text script or 2-speaker dialogue using Gemini 3.8 TTS. Supports Bengali, English, and multilingual scripts. Returns an audioId and durationSec that can be passed directly into remotion_create_video.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          script: {
            type: Type.STRING,
            description: 'Full spoken narration script text (up to 6000 chars).',
          },
          title: { type: Type.STRING, description: 'Short title for the voiceover clip.' },
          voiceName: {
            type: Type.STRING,
            description: 'One of "Kore", "Puck", "Charon", "Fenrir", or "Zephyr". Defaults to "Kore".',
          },
          mode: { type: Type.STRING, description: '"single" (default) or "dialogue".' },
          secondVoiceName: { type: Type.STRING },
          style: { type: Type.STRING, description: 'Optional delivery style direction.' },
        },
        required: ['script', 'title'],
      },
    },
    {
      name: 'remotion_create_video',
      description:
        'Create and render a complete Claude Motion animated MP4 explainer video (kinetic highlighted headlines, animated bar/trend/donut charts, workflow diagrams, UI mockups, stamp badges, bottom captions) synced with generated voiceover audio. Returns a videoId ready for upload to YouTube, Facebook, LinkedIn, or Telegram.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Short video title.' },
          aspectRatio: {
            type: Type.STRING,
            description: 'One of "16:9" (YouTube), "9:16" (Shorts/Reels), or "1:1". Defaults to "16:9".',
          },
          theme: {
            type: Type.STRING,
            description: 'DEFAULT to "emerald_slate" (Dark Glass Emerald-Cyan). Other options: "midnight_cobalt", "sunset_amber", "crisp_light".',
          },
          audioId: {
            type: Type.STRING,
            description: 'Optional audioId returned by generate_voiceover so audio syncs directly into the MP4.',
          },
          skillId: {
            type: Type.STRING,
            description: 'Optional learned video_style Skill ID to apply exact animation style, hero variant, pacing & color palette.',
          },
          targetDurationSec: {
            type: Type.NUMBER,
            description: 'Optional target total duration in seconds (automatically matched to voiceover if audioId is linked).',
          },
          scenes: {
            type: Type.ARRAY,
            description: 'Ordered rapid beat-by-beat animated scenes (10 to 32 scenes, ~1.3s-2.5s per scene synced phrase-by-phrase to what is spoken).',
            items: {
              type: Type.OBJECT,
              properties: {
                layout: {
                  type: Type.STRING,
                  description:
                    'Semantic visual matched to spoken phrase: "title_hero" (browser card + Follow cursor click), "mystery_grid" (glowing ? boxes grid), "audio_pulse" (sonar rings + equalizer), "free_unlock" (open padlock + FREE + check rows), "receipt_ticket" (cost receipt + $0/৳০ + FREE stamp), "comment_box" (live typing comment box), "chat_delivery" (Messenger inbox delivery), "outro_heart" (emerald heart outro), "flow_diagram", "chart_bar", "chart_trend", "ui_mockup", "feature_cards", "metric_highlight", "step_timeline", or "closing_cta".',
                },
                durationSec: { type: Type.NUMBER, description: 'Snappy 1.2 to 2.8 seconds per beat.' },
                kicker: { type: Type.STRING },
                headline: { type: Type.STRING },
                highlightWord: { type: Type.STRING },
                subtext: { type: Type.STRING },
                caption: { type: Type.STRING },
                badgeText: { type: Type.STRING },
                bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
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
              required: ['layout', 'durationSec', 'kicker', 'headline', 'subtext'],
            },
          },
        },
        required: ['title', 'aspectRatio', 'theme', 'scenes'],
      },
    },
    {
      name: 'telegram_list_chats',
      description: 'List the connected user Telegram channels, groups, and Saved Messages ("me").',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'telegram_read_channel_posts',
      description: 'Read recent posts from any Telegram channel, @username, or https://t.me/... link.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          target: { type: Type.STRING },
          limit: { type: Type.NUMBER },
        },
        required: ['target'],
      },
    },
    {
      name: 'telegram_publish_post',
      description: 'Immediately publish a text/link post to a Telegram channel, group, or "me".',
      parameters: {
        type: Type.OBJECT,
        properties: {
          targetChat: { type: Type.STRING },
          text: { type: Type.STRING },
          replyToMessageId: { type: Type.NUMBER },
        },
        required: ['targetChat', 'text'],
      },
    },
    {
      name: 'telegram_upload_video',
      description:
        'Upload a server-rendered MP4 video (source: "rendered_video", renderedVideoId), Google Drive video (drive_video), or remote MP4 URL (remote_url) to a Telegram channel or group.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          targetChat: { type: Type.STRING },
          title: { type: Type.STRING },
          caption: { type: Type.STRING },
          source: { type: Type.STRING, description: 'One of "rendered_video", "drive_video", or "remote_url".' },
          renderedVideoId: { type: Type.STRING },
          driveFileId: { type: Type.STRING },
          remoteVideoUrl: { type: Type.STRING },
        },
        required: ['targetChat', 'caption'],
      },
    },
    {
      name: 'telegram_react_post',
      description: 'Send a Like/emoji reaction (e.g. "👍", "❤️", "🔥") to a Telegram post.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          target: { type: Type.STRING },
          messageId: { type: Type.NUMBER },
          emoji: { type: Type.STRING },
        },
        required: ['target', 'emoji'],
      },
    },
    {
      name: 'telegram_comment_post',
      description: 'Post a comment or reply on a Telegram channel post or group message.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          target: { type: Type.STRING },
          messageId: { type: Type.NUMBER },
          commentText: { type: Type.STRING },
        },
        required: ['target', 'commentText'],
      },
    },
    {
      name: 'telegram_forward_post',
      description: 'Forward/share a Telegram post to another channel, group, or "me".',
      parameters: {
        type: Type.OBJECT,
        properties: {
          fromTarget: { type: Type.STRING },
          messageId: { type: Type.NUMBER },
          toTarget: { type: Type.STRING },
        },
        required: ['fromTarget', 'toTarget'],
      },
    },
    {
      name: 'telegram_manage_message',
      description: 'Pin, unpin, edit, or delete a Telegram message in own channel/group.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          targetChat: { type: Type.STRING },
          messageId: { type: Type.NUMBER },
          operation: { type: Type.STRING },
          newText: { type: Type.STRING },
        },
        required: ['targetChat', 'messageId', 'operation'],
      },
    },
    {
      name: 'facebook_get_profile',
      description: 'Get connected Facebook user profile and managed Pages.',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'facebook_get_posts',
      description: 'Read recent posts from a connected Facebook Page.',
      parameters: {
        type: Type.OBJECT,
        properties: { pageId: { type: Type.STRING } },
      },
    },
    {
      name: 'facebook_publish_post',
      description: 'Publish a text/link post to a connected Facebook Page immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          pageId: { type: Type.STRING },
          message: { type: Type.STRING },
          link: { type: Type.STRING },
        },
        required: ['pageId', 'message'],
      },
    },
    {
      name: 'facebook_upload_video',
      description:
        'Upload a server-rendered MP4 video (source: "rendered_video", renderedVideoId), Google Drive video, or remote MP4 URL to a connected Facebook Page.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          pageId: { type: Type.STRING },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          source: { type: Type.STRING, description: 'One of "rendered_video", "drive_video", or "remote_url".' },
          renderedVideoId: { type: Type.STRING },
          driveFileId: { type: Type.STRING },
          remoteVideoUrl: { type: Type.STRING },
        },
        required: ['title', 'description'],
      },
    },
    {
      name: 'facebook_get_page_details',
      description: 'Read Facebook Page bio (about), description, website, phone, emails, picture, and cover.',
      parameters: {
        type: Type.OBJECT,
        properties: { pageId: { type: Type.STRING } },
      },
    },
    {
      name: 'facebook_update_page_info',
      description: 'Update Facebook Page bio (about), description, website, phone, email, or address immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          pageId: { type: Type.STRING },
          about: { type: Type.STRING },
          description: { type: Type.STRING },
          website: { type: Type.STRING },
          phone: { type: Type.STRING },
          email: { type: Type.STRING },
          singleLineAddress: { type: Type.STRING },
        },
        required: ['pageId'],
      },
    },
    {
      name: 'facebook_update_page_photo',
      description: 'Update Facebook Page profile or cover photo from a Google Drive image file or public imageUrl immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          pageId: { type: Type.STRING },
          photoType: { type: Type.STRING, description: '"profile" or "cover"' },
          driveFileId: { type: Type.STRING },
          remoteImageUrl: { type: Type.STRING },
        },
        required: ['photoType'],
      },
    },
    {
      name: 'facebook_manage_post',
      description: 'Edit, delete, or comment on a Facebook Page post immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          pageId: { type: Type.STRING },
          postId: { type: Type.STRING },
          operation: { type: Type.STRING, description: '"edit", "delete", or "comment"' },
          message: { type: Type.STRING },
        },
        required: ['postId', 'operation'],
      },
    },
    {
      name: 'linkedin_get_profile',
      description: 'Get connected LinkedIn member profile.',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'linkedin_get_posts',
      description: 'Get recent posts published by the connected LinkedIn member.',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'linkedin_publish_post',
      description: 'Publish a text or article post to LinkedIn immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          commentary: { type: Type.STRING },
          link: { type: Type.STRING },
          articleTitle: { type: Type.STRING },
          visibility: { type: Type.STRING },
        },
        required: ['commentary'],
      },
    },
    {
      name: 'linkedin_upload_video',
      description:
        'Upload a server-rendered MP4 video (source: "rendered_video", renderedVideoId), Google Drive video, or remote MP4 URL to LinkedIn.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          commentary: { type: Type.STRING },
          visibility: { type: Type.STRING },
          source: { type: Type.STRING, description: 'One of "rendered_video", "drive_video", or "remote_url".' },
          renderedVideoId: { type: Type.STRING },
          driveFileId: { type: Type.STRING },
          remoteVideoUrl: { type: Type.STRING },
        },
        required: ['title', 'commentary'],
      },
    },
    {
      name: 'youtube_get_video_info',
      description: 'Fetch public YouTube video info by URL or ID.',
      parameters: {
        type: Type.OBJECT,
        properties: { urlOrId: { type: Type.STRING } },
        required: ['urlOrId'],
      },
    },
    {
      name: 'youtube_get_my_channel',
      description: 'Fetch connected YouTube channel details.',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'youtube_upload_video',
      description:
        'Upload a server-rendered MP4 video (source: "rendered_video", renderedVideoId), Google Drive video, or remote MP4 URL to the connected YouTube channel.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          privacyStatus: { type: Type.STRING, description: 'One of "private", "unlisted", or "public".' },
          tags: { type: Type.ARRAY, items: { type: Type.STRING } },
          source: { type: Type.STRING, description: 'One of "rendered_video", "drive_video", or "remote_url".' },
          renderedVideoId: { type: Type.STRING },
          driveFileId: { type: Type.STRING },
          remoteVideoUrl: { type: Type.STRING },
        },
        required: ['title', 'description'],
      },
    },
    {
      name: 'gmail_list_messages',
      description: 'Search/list Gmail messages.',
      parameters: {
        type: Type.OBJECT,
        properties: { query: { type: Type.STRING }, maxResults: { type: Type.NUMBER } },
      },
    },
    {
      name: 'gmail_read_message',
      description: 'Read a Gmail message by ID.',
      parameters: {
        type: Type.OBJECT,
        properties: { messageId: { type: Type.STRING } },
        required: ['messageId'],
      },
    },
    {
      name: 'gmail_send_email',
      description: 'Send an email via Gmail immediately.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          to: { type: Type.STRING },
          subject: { type: Type.STRING },
          body: { type: Type.STRING },
          attachDriveFileId: { type: Type.STRING },
        },
        required: ['to', 'subject', 'body'],
      },
    },
    {
      name: 'drive_list_files',
      description: 'List or search Google Drive files.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING },
          mimePrefix: { type: Type.STRING },
          pageSize: { type: Type.NUMBER },
        },
      },
    },
    {
      name: 'drive_read_file',
      description: 'Read text from a Google Drive file.',
      parameters: {
        type: Type.OBJECT,
        properties: { fileId: { type: Type.STRING } },
        required: ['fileId'],
      },
    },
    {
      name: 'drive_create_file',
      description: 'Create and save a file in Google Drive.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          content: { type: Type.STRING },
          fileType: { type: Type.STRING },
        },
        required: ['name', 'content'],
      },
    },
  ];

  if (hasMcp) {
    decls.push(
      {
        name: 'mcp_list_tools',
        description: 'List tools on a connected Remote MCP Server.',
        parameters: {
          type: Type.OBJECT,
          properties: { connectorId: { type: Type.STRING } },
          required: ['connectorId'],
        },
      },
      {
        name: 'mcp_call_tool',
        description: 'Execute a tool on a connected Remote MCP Server.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            connectorId: { type: Type.STRING },
            toolName: { type: Type.STRING },
            argumentsJson: { type: Type.STRING },
          },
          required: ['connectorId', 'toolName'],
        },
      }
    );
  }

  if (hasWebhooks && job.customConnectors.some((c) => c.enabled && c.kind === 'webhook_action')) {
    decls.push({
      name: 'custom_webhook_send',
      description: 'Send JSON payload to a connected custom webhook endpoint.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          connectorId: { type: Type.STRING },
          payloadJson: { type: Type.STRING },
        },
        required: ['connectorId', 'payloadJson'],
      },
    });
  }

  return decls;
}

export async function executeScheduledJob(
  jobId: string,
  deps: {
    ai: GoogleGenAI;
    aiTts: GoogleGenAI;
    sessions: SchedulerSessionMaps;
  }
) {
  const job = jobsMap.get(jobId);
  if (!job || runningJobIds.has(jobId)) return null;

  runningJobIds.add(jobId);
  const startedAt = new Date().toISOString();
  const prevStatus = job.status;
  job.status = 'running';
  job.updatedAt = startedAt;
  saveSchedulesToDisk();

  const toolSteps: ScheduleRunLog['toolSteps'] = [];
  let summary = '';
  let resultUrl: string | undefined;
  let runError: string | undefined;

  const tgSession = resolveSession(job.credentials.telegramSessionId, deps.sessions.telegramSessions);
  const fbSession = resolveSession(job.credentials.facebookSessionId, deps.sessions.facebookSessions);
  const liSession = resolveSession(job.credentials.linkedinSessionId, deps.sessions.linkedinSessions);
  const ytSession = resolveSession(job.credentials.youtubeSessionId, deps.sessions.youtubeSessions);
  const googleToken = job.credentials.googleAccessToken;

  try {
    if (job.executionMode === 'telegram_post') {
      if (!tgSession) {
        throw new Error('Telegram is not connected. Connect Telegram in Connectors tab.');
      }
      const p = job.directPayload || {};
      const targetChat = String(p.targetChat || tgSession.chats[0]?.id || 'me');
      const text = String(p.text || job.taskPrompt || '').trim();
      const res = await publishTelegramPost(tgSession, { targetChat, text });
      resultUrl = res.url;
      summary = `Posted to Telegram "${res.chatTitle}"${res.url ? ` (${res.url})` : ''}`;
      toolSteps.push({
        tool: 'telegram_publish_post',
        connector: 'telegram',
        summary,
        status: 'completed',
      });
    } else if (job.executionMode === 'facebook_post') {
      if (!fbSession || fbSession.pages.length === 0) {
        throw new Error('Facebook Page is not connected. Connect Facebook in Connectors tab.');
      }
      const p = job.directPayload || {};
      const pageId = String(p.pageId || fbSession.pages[0].id);
      const message = String(p.message || job.taskPrompt || '').trim();
      const link = p.link ? String(p.link) : undefined;
      const res = await publishFacebookPagePost(fbSession, { pageId, message, link });
      resultUrl = res.postId ? `https://www.facebook.com/${res.postId}` : undefined;
      summary = `Published post to Facebook Page "${res.pageName}"`;
      toolSteps.push({
        tool: 'facebook_publish_post',
        connector: 'facebook',
        summary,
        status: 'completed',
      });
    } else if (job.executionMode === 'linkedin_post') {
      if (!liSession) {
        throw new Error('LinkedIn is not connected. Connect LinkedIn in Connectors tab.');
      }
      const p = job.directPayload || {};
      const commentary = String(p.commentary || job.taskPrompt || '').trim();
      const link = p.link ? String(p.link) : undefined;
      const visibility = p.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC';
      const res = await publishLinkedInPost(liSession, { commentary, link, visibility });
      resultUrl = res.url;
      summary = `Published post to LinkedIn${res.url ? ` (${res.url})` : ''}`;
      toolSteps.push({
        tool: 'linkedin_publish_post',
        connector: 'linkedin',
        summary,
        status: 'completed',
      });
    } else if (job.executionMode === 'gmail_send') {
      if (!googleToken) {
        throw new Error('Google Sign-In token unavailable or expired for offline Gmail send.');
      }
      const p = job.directPayload || {};
      const to = String(p.to || '').trim();
      const subject = String(p.subject || job.title || 'Scheduled Email').trim();
      const body = String(p.body || job.taskPrompt || '').trim();
      await sendGmailMessage(googleToken, { to, subject, body });
      summary = `Sent scheduled email to ${to} (${subject})`;
      toolSteps.push({
        tool: 'gmail_send_email',
        connector: 'gmail',
        summary,
        status: 'completed',
      });
    } else if (job.executionMode === 'webhook_trigger') {
      const p = job.directPayload || {};
      const conn = job.customConnectors.find((c) => c.id === String(p.connectorId || ''));
      const url = String(p.url || conn?.url || '').trim();
      const payloadJson = String(p.payloadJson || JSON.stringify({ prompt: job.taskPrompt }));
      if (!url) throw new Error('Webhook URL is missing.');
      await triggerCustomWebhook(url, payloadJson);
      summary = `Triggered webhook "${conn?.name || url}"`;
      toolSteps.push({
        tool: 'custom_webhook_send',
        connector: 'custom',
        summary,
        status: 'completed',
      });
    } else {
      // AI Autonomous Multi-Tool Execution Mode
      const activeCustom = job.customConnectors.filter((c) => c.enabled && c.url);
      const mcpServers = activeCustom.filter((c) => c.kind === 'mcp_server');
      const webhooks = activeCustom.filter((c) => c.kind === 'webhook_action');
      const declarations = getAutonomousDeclarations(job, mcpServers.length > 0, webhooks.length > 0);

      const mcpDesc = mcpServers
        .map(
          (s) =>
            `  * [mcp_server] id="${s.id}" name="${s.name}" url="${s.url}" tools=[${(s.mcpTools || [])
              .map((t) => t.name)
              .join(', ')}]`
        )
        .join('\n');
      const webhookDesc = webhooks
        .map((w) => `  * [webhook_action] id="${w.id}" name="${w.name}" url="${w.url}"`)
        .join('\n');

      const renderedAudios = new Map<
        string,
        { buffer: Buffer; mimeType: string; durationSec: number; title: string }
      >();
      const renderedVideos = new Map<
        string,
        { buffer: Buffer; filename: string; title: string; durationSec: number }
      >();
      let latestAudioId: string | null = null;
      let latestVideoId: string | null = null;

      const systemInstruction = `You are Konekt AI's Autonomous Scheduled Worker executing a pre-authorized user schedule.
IMPORTANT: The user already confirmed and scheduled this task in advance. All creative, media rendering, write, publish, react, comment, forward, email, and upload tools execute IMMEDIATELY when you call them—do NOT ask for confirmation or hesitate to execute!
Current UTC Time: ${new Date().toISOString()}
User Timezone: ${job.timezoneName} (offset ${job.timezoneOffsetMinutes} minutes)
Preferred Language: ${job.language === 'en' ? 'English' : 'Bengali (বাংলা)'}

Connected Credentials & Capabilities Available Right Now:
- Text-to-Voice Studio (generate_voiceover): ENABLED — generates real spoken WAV voiceover audio from any Bengali/English script or 2-speaker dialogue via Gemini 3.8 TTS.
- Claude Motion Video Studio (remotion_create_video): ENABLED — renders real animated MP4 explainer videos (kinetic highlighted headlines, animated bar/trend/donut charts, workflow diagrams, UI mockups, stamp badges, bottom captions) directly on the server and automatically merges the generated voiceover audio!
- Telegram: ${tgSession ? `CONNECTED (${tgSession.mode}) as ${tgSession.name}, chats=${JSON.stringify(tgSession.chats.slice(0, 12).map((c) => ({ id: c.id, title: c.title, username: c.username })))}` : 'NOT CONNECTED'}
- Facebook: ${fbSession ? `CONNECTED as ${fbSession.userName}, pages=${JSON.stringify(fbSession.pages.map((p) => ({ id: p.id, name: p.name })))}` : 'NOT CONNECTED'}
- LinkedIn: ${liSession ? `CONNECTED as ${liSession.name}` : 'NOT CONNECTED'}
- YouTube: ${ytSession ? `CONNECTED (${ytSession.channel?.title || 'Channel'})` : 'NOT CONNECTED (public lookup still works)'}
- Gmail / Google Drive: ${googleToken ? 'TOKEN AVAILABLE' : 'NOT SIGNED IN / TOKEN UNAVAILABLE'}
- Remote MCP Servers:\n${mcpDesc || '  * None'}
- Webhooks:\n${webhookDesc || '  * None'}

AUTONOMOUS END-TO-END VIDEO WORKFLOW (when asked to write a script + generate voice + create video + upload to YouTube/Facebook/LinkedIn/Telegram):
1. Pick an engaging topic (or research via Google Search if needed) and write a clear, natural, punchy spoken narration script (roughly 25-45 seconds of brisk narration).
2. Call generate_voiceover with that script (choose voiceName like "Kore", "Puck", "Charon", "Fenrir", or "Zephyr"). It returns audioId and durationSec.
3. Call remotion_create_video with theme: "emerald_slate" (or pass a learned video_style skillId!) and 12 to 24 rapid beat-by-beat scenes (~1.3s to 2.5s each!) so the animation changes dynamically with EVERY spoken phrase! Map each spoken beat to its matching semantic visual layout:
   - Opening hook -> "title_hero" (browser card + Follow cursor click, or Claude Motion device)
   - Numbered list / tools / secret tips -> "mystery_grid" (staggered "?" glowing boxes)
   - Surprising claim / listening hook -> "audio_pulse" (sonar rings + equalizer)
   - Free / instant unlock / benefits -> "free_unlock" or "feature_cards"
   - Cost / savings / price comparison -> "receipt_ticket" or "metric_highlight"
   - Stats / data / growth -> "chart_bar" or "chart_trend"
   - Step-by-step workflow -> "flow_diagram"
   - Comment CTA -> "comment_box" | Inbox/Delivery -> "chat_delivery" | Ending thank you -> "outro_heart"
   Pass audioId + targetDurationSec matching the voiceover duration. It renders a real MP4 file synced with the voiceover audio and returns videoId.
4. Call youtube_upload_video (or facebook_upload_video / linkedin_upload_video / telegram_upload_video) with source: "rendered_video", renderedVideoId: videoId, catchy title, rich description, tags, and the user's requested privacyStatus ("private", "unlisted", or "public").

TAUGHT USER SKILLS & CUSTOM RULES:
${formatSkillsForSystemPrompt()}

Execute the user's scheduled instruction completely using the appropriate tools and any applicable taught skills, then summarize cleanly what was accomplished (including any published URLs).`;

      const contents: Content[] = [
        {
          role: 'user',
          parts: [
            {
              text: `Scheduled Task Title: ${job.title}\nScheduled Time (${job.timeOfDay} ${job.timezoneName})\nInstruction to execute NOW:\n${job.taskPrompt}`,
            },
          ],
        },
      ];

      const tools: Tool[] = [
        { googleSearch: {} },
        { urlContext: {} },
        { functionDeclarations: declarations },
      ];

      for (let step = 0; step < 12; step++) {
        let resp: GenerateContentResponse;
        try {
          resp = await deps.ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              tools,
              toolConfig: { includeServerSideToolInvocations: true },
            },
          });
        } catch {
          resp = await deps.ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents,
            config: {
              systemInstruction,
              tools: [{ functionDeclarations: declarations }],
            },
          });
        }

        const calls = resp.functionCalls;
        if (!calls || calls.length === 0) {
          summary = (resp.text || '').trim() || 'Completed scheduled AI task.';
          break;
        }

        if (resp.candidates?.[0]?.content) {
          contents.push(resp.candidates[0].content);
        }

        const responseParts: Array<{
          functionResponse: { id?: string; name: string; response: Record<string, unknown> };
        }> = [];

        for (const call of calls) {
          const name = call.name || '';
          const args = (call.args || {}) as Record<string, unknown>;
          const connector = name.startsWith('telegram')
            ? 'telegram'
            : name.startsWith('facebook')
            ? 'facebook'
            : name.startsWith('linkedin')
            ? 'linkedin'
            : name.startsWith('youtube')
            ? 'youtube'
            : name.startsWith('gmail')
            ? 'gmail'
            : name.startsWith('drive')
            ? 'drive'
            : name === 'generate_voiceover'
            ? 'voice'
            : name.startsWith('remotion')
            ? 'remotion'
            : name.startsWith('mcp_') || name.startsWith('custom_webhook')
            ? 'custom'
            : 'web';

          try {
            let result: unknown;
            let stepSummary = name;

            if (name === 'fetch_website_content') {
              const p = await fetchWebsitePreview(String(args.url || ''));
              result = p;
              stepSummary = `Read website "${p.title}"`;
            } else if (name === 'generate_voiceover') {
              const audioRes = await generateSpeechWav(deps.aiTts, {
                script: String(args.script || ''),
                title: args.title ? String(args.title) : job.title,
                mode: args.mode === 'dialogue' ? 'dialogue' : 'single',
                voiceName: args.voiceName ? String(args.voiceName) : undefined,
                secondVoiceName: args.secondVoiceName ? String(args.secondVoiceName) : undefined,
                style: args.style ? String(args.style) : undefined,
              });
              renderedAudios.set(audioRes.id, {
                buffer: audioRes.wavBuffer,
                mimeType: audioRes.mimeType,
                durationSec: audioRes.durationSec,
                title: audioRes.title,
              });
              latestAudioId = audioRes.id;
              result = {
                generated: true,
                audioId: audioRes.id,
                title: audioRes.title,
                voiceName: audioRes.voiceName,
                mode: audioRes.mode,
                durationSec: audioRes.durationSec,
                model: audioRes.model,
              };
              stepSummary = `Generated ${audioRes.durationSec}s voiceover "${audioRes.title}" (${audioRes.voiceName})`;
            } else if (name === 'remotion_create_video') {
              const rawScenes = Array.isArray(args.scenes)
                ? (args.scenes as Array<Record<string, unknown>>)
                : [];
              if (rawScenes.length === 0) {
                throw new Error('remotion_create_video requires a non-empty scenes array.');
              }
              const requestedAudioId = args.audioId ? String(args.audioId) : latestAudioId;
              const matchedAudio = requestedAudioId ? renderedAudios.get(requestedAudioId) : undefined;
              const targetDurationSec =
                matchedAudio?.durationSec ||
                (args.targetDurationSec ? Number(args.targetDurationSec) : undefined);

              const requestedSkillId = args.skillId ? String(args.skillId) : '';
              const matchedSkill =
                (requestedSkillId ? getSkill(requestedSkillId) : undefined) ||
                listSkills().find(
                  (s) => s.enabled && s.triggerMode === 'always' && s.category === 'video_style' && s.videoStyle
                );
              const resolvedCustomStyle = matchedSkill?.videoStyle
                ? matchedSkill.videoStyle
                : args.customStyle && typeof args.customStyle === 'object'
                ? sanitizeVideoStyle(args.customStyle as Record<string, unknown>)
                : undefined;

              const aspectRatio: VideoAspectRatio =
                args.aspectRatio === '9:16' || args.aspectRatio === '1:1' ? args.aspectRatio : '16:9';
              const theme: VideoThemePreset =
                resolvedCustomStyle?.baseTheme ||
                (args.theme === 'crisp_light' ||
                args.theme === 'sunset_amber' ||
                args.theme === 'midnight_cobalt'
                  ? args.theme
                  : 'emerald_slate');
              const title = String(args.title || job.title || 'Konekt Motion Video');
              const normalizedScenes = normalizeGeneratedScenes(rawScenes, targetDurationSec);

              const rendered = await renderStoryboardToMp4Buffer(
                {
                  title,
                  aspectRatio,
                  theme,
                  customStyle: resolvedCustomStyle,
                  scenes: normalizedScenes,
                },
                matchedAudio
                  ? {
                      buffer: matchedAudio.buffer,
                      mimeType: matchedAudio.mimeType,
                      durationSec: matchedAudio.durationSec,
                    }
                  : undefined
              );
              if (matchedSkill) {
                incrementSkillUsage(matchedSkill.id);
              }

              const videoId = `vid_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
              renderedVideos.set(videoId, {
                buffer: rendered.buffer,
                filename: rendered.filename,
                title,
                durationSec: rendered.durationSec,
              });
              latestVideoId = videoId;

              result = {
                rendered: true,
                videoId,
                title,
                filename: rendered.filename,
                sceneCount: normalizedScenes.length,
                durationSec: rendered.durationSec,
                fileSizeBytes: rendered.buffer.length,
                hasVoiceoverAudio: Boolean(matchedAudio),
              };
              stepSummary = `Rendered ${rendered.durationSec}s MP4 "${title}" (${normalizedScenes.length} scenes${matchedAudio ? ' + voiceover' : ''})`;
            } else if (name === 'telegram_list_chats') {
              if (!tgSession) throw new Error('Telegram not connected');
              const chats = await listTelegramChats(tgSession);
              result = { count: chats.length, chats };
              stepSummary = `Listed ${chats.length} Telegram chats`;
            } else if (name === 'telegram_read_channel_posts') {
              if (!tgSession) throw new Error('Telegram not connected');
              const r = await readTelegramChannelPosts(tgSession, String(args.target || ''), Number(args.limit || 10));
              result = r;
              stepSummary = `Read ${r.posts.length} posts from ${r.chatTitle}`;
            } else if (name === 'telegram_publish_post') {
              if (!tgSession) throw new Error('Telegram not connected');
              const r = await publishTelegramPost(tgSession, {
                targetChat: String(args.targetChat || tgSession.chats[0]?.id || 'me'),
                text: String(args.text || ''),
                replyToMessageId: args.replyToMessageId ? Number(args.replyToMessageId) : undefined,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Posted to Telegram "${r.chatTitle}"`;
            } else if (name === 'telegram_upload_video') {
              if (!tgSession) throw new Error('Telegram not connected');
              let videoBuf: Buffer | null = null;
              let filename = 'konekt-video.mp4';
              const renderedTarget =
                (args.renderedVideoId ? renderedVideos.get(String(args.renderedVideoId)) : undefined) ||
                (latestVideoId ? renderedVideos.get(latestVideoId) : undefined);

              if (args.source === 'drive_video' && args.driveFileId) {
                if (!googleToken) throw new Error('Google Drive token unavailable for scheduled video upload.');
                const df = await fetchDriveFileBuffer(googleToken, String(args.driveFileId), 180 * 1024 * 1024);
                videoBuf = df.buffer;
                filename = df.filename || filename;
              } else if (args.remoteVideoUrl) {
                const rf = await fetchRemoteVideoBuffer(String(args.remoteVideoUrl), 180 * 1024 * 1024);
                videoBuf = rf.buffer;
                filename = rf.filename || filename;
              } else if (renderedTarget) {
                videoBuf = renderedTarget.buffer;
                filename = renderedTarget.filename || filename;
              }
              if (!videoBuf) {
                throw new Error(
                  'Scheduled Telegram video upload requires a rendered video (remotion_create_video), driveFileId, or remoteVideoUrl.'
                );
              }
              const r = await uploadVideoToTelegram(tgSession, {
                targetChat: String(args.targetChat || tgSession.chats[0]?.id || 'me'),
                videoBuffer: videoBuf,
                filename,
                caption: String(args.caption || args.title || ''),
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Uploaded video to Telegram "${r.chatTitle}"`;
            } else if (name === 'telegram_react_post') {
              if (!tgSession) throw new Error('Telegram not connected');
              const r = await reactToTelegramPost(tgSession, {
                target: String(args.target || ''),
                messageId: args.messageId ? Number(args.messageId) : undefined,
                emoji: String(args.emoji || '👍'),
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Reacted ${r.emoji} on Telegram "${r.chatTitle}"`;
            } else if (name === 'telegram_comment_post') {
              if (!tgSession) throw new Error('Telegram not connected');
              const r = await commentOnTelegramPost(tgSession, {
                target: String(args.target || ''),
                messageId: args.messageId ? Number(args.messageId) : undefined,
                commentText: String(args.commentText || ''),
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Commented on Telegram "${r.chatTitle}"`;
            } else if (name === 'telegram_forward_post') {
              if (!tgSession) throw new Error('Telegram not connected');
              const r = await forwardTelegramPost(tgSession, {
                fromTarget: String(args.fromTarget || ''),
                messageId: args.messageId ? Number(args.messageId) : undefined,
                toTarget: String(args.toTarget || 'me'),
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Forwarded Telegram post to "${r.toTitle}"`;
            } else if (name === 'telegram_manage_message') {
              if (!tgSession) throw new Error('Telegram not connected');
              const op =
                args.operation === 'unpin' || args.operation === 'delete' || args.operation === 'edit'
                  ? args.operation
                  : 'pin';
              const r = await manageTelegramMessage(tgSession, {
                targetChat: String(args.targetChat || ''),
                messageId: Number(args.messageId || 0),
                operation: op,
                newText: args.newText ? String(args.newText) : undefined,
              });
              result = r;
              stepSummary = `Telegram ${op} message #${r.messageId}`;
            } else if (name === 'facebook_get_profile') {
              if (!fbSession) throw new Error('Facebook not connected');
              result = { id: fbSession.userId, name: fbSession.userName, pages: fbSession.pages.map((p) => ({ id: p.id, name: p.name })) };
              stepSummary = 'Loaded Facebook pages';
            } else if (name === 'facebook_get_posts') {
              if (!fbSession) throw new Error('Facebook not connected');
              result = await getFacebookPagePosts(fbSession, args.pageId ? String(args.pageId) : undefined);
              stepSummary = 'Loaded Facebook Page posts';
            } else if (name === 'facebook_publish_post') {
              if (!fbSession || fbSession.pages.length === 0) throw new Error('Facebook Page not connected');
              const r = await publishFacebookPagePost(fbSession, {
                pageId: String(args.pageId || fbSession.pages[0].id),
                message: String(args.message || ''),
                link: args.link ? String(args.link) : undefined,
              });
              result = r;
              if (r.postId) resultUrl = `https://www.facebook.com/${r.postId}`;
              stepSummary = `Posted to Facebook Page "${r.pageName}"`;
            } else if (name === 'facebook_upload_video') {
              if (!fbSession || fbSession.pages.length === 0) throw new Error('Facebook Page not connected');
              let videoBuf: Buffer | null = null;
              let mimeType = 'video/mp4';
              const renderedTarget =
                (args.renderedVideoId ? renderedVideos.get(String(args.renderedVideoId)) : undefined) ||
                (latestVideoId ? renderedVideos.get(latestVideoId) : undefined);

              if (args.source === 'drive_video' && args.driveFileId) {
                if (!googleToken) throw new Error('Google Drive token unavailable');
                const df = await fetchDriveFileBuffer(googleToken, String(args.driveFileId), 180 * 1024 * 1024);
                videoBuf = df.buffer;
                mimeType = df.mimeType;
              } else if (args.remoteVideoUrl) {
                const rf = await fetchRemoteVideoBuffer(String(args.remoteVideoUrl), 180 * 1024 * 1024);
                videoBuf = rf.buffer;
                mimeType = rf.mimeType;
              } else if (renderedTarget) {
                videoBuf = renderedTarget.buffer;
              }
              if (!videoBuf) {
                throw new Error(
                  'Scheduled Facebook video upload requires a rendered video (remotion_create_video), driveFileId, or remoteVideoUrl.'
                );
              }
              const r = await uploadVideoToFacebookPage(fbSession, {
                pageId: String(args.pageId || fbSession.pages[0].id),
                title: String(args.title || 'Scheduled Video'),
                description: String(args.description || ''),
                videoBuffer: videoBuf,
                mimeType,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Uploaded video to Facebook "${r.pageName}"`;
            } else if (name === 'facebook_get_page_details') {
              if (!fbSession) throw new Error('Facebook not connected');
              const details = await getFacebookPageDetails(
                fbSession,
                args.pageId ? String(args.pageId) : undefined
              );
              result = details;
              stepSummary = `Loaded Facebook Page details for "${details.name}"`;
            } else if (name === 'facebook_update_page_info') {
              if (!fbSession || fbSession.pages.length === 0) {
                throw new Error('Facebook Page not connected');
              }
              const r = await updateFacebookPageInfo(fbSession, {
                pageId: args.pageId ? String(args.pageId) : fbSession.pages[0].id,
                about: args.about !== undefined ? String(args.about) : undefined,
                description: args.description !== undefined ? String(args.description) : undefined,
                website: args.website !== undefined ? String(args.website) : undefined,
                phone: args.phone !== undefined ? String(args.phone) : undefined,
                email: args.email !== undefined ? String(args.email) : undefined,
                singleLineAddress:
                  args.singleLineAddress !== undefined ? String(args.singleLineAddress) : undefined,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Updated Facebook Page "${r.pageName}" info (${r.updatedFields.join(', ')})`;
            } else if (name === 'facebook_update_page_photo') {
              if (!fbSession || fbSession.pages.length === 0) {
                throw new Error('Facebook Page not connected');
              }
              let imgBuf: Buffer | undefined;
              let imgMime: string | undefined;
              let imgName: string | undefined;
              if (args.driveFileId) {
                if (!googleToken) throw new Error('Google Drive token unavailable');
                const df = await fetchDriveFileBuffer(googleToken, String(args.driveFileId), 20 * 1024 * 1024);
                imgBuf = df.buffer;
                imgMime = df.mimeType;
                imgName = df.filename;
              }
              const r = await updateFacebookPagePhoto(fbSession, {
                pageId: args.pageId ? String(args.pageId) : fbSession.pages[0].id,
                photoType: args.photoType === 'cover' ? 'cover' : 'profile',
                imageBuffer: imgBuf,
                mimeType: imgMime,
                filename: imgName,
                imageUrl: args.remoteImageUrl ? String(args.remoteImageUrl) : undefined,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Updated Facebook Page ${r.photoType} photo for "${r.pageName}"`;
            } else if (name === 'facebook_manage_post') {
              if (!fbSession || fbSession.pages.length === 0) {
                throw new Error('Facebook Page not connected');
              }
              const op =
                args.operation === 'delete'
                  ? 'delete'
                  : args.operation === 'comment'
                  ? 'comment'
                  : 'edit';
              const r = await manageFacebookPagePost(fbSession, {
                pageId: args.pageId ? String(args.pageId) : fbSession.pages[0].id,
                postId: String(args.postId || ''),
                operation: op,
                message: args.message !== undefined ? String(args.message) : undefined,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Facebook post ${op} completed on "${r.pageName}"`;
            } else if (name === 'linkedin_get_profile') {
              if (!liSession) throw new Error('LinkedIn not connected');
              result = { id: liSession.userId, name: liSession.name, authorUrn: liSession.authorUrn };
              stepSummary = 'Loaded LinkedIn profile';
            } else if (name === 'linkedin_get_posts') {
              if (!liSession) throw new Error('LinkedIn not connected');
              result = await getLinkedInPosts(liSession);
              stepSummary = 'Loaded LinkedIn posts';
            } else if (name === 'linkedin_publish_post') {
              if (!liSession) throw new Error('LinkedIn not connected');
              const r = await publishLinkedInPost(liSession, {
                commentary: String(args.commentary || ''),
                link: args.link ? String(args.link) : undefined,
                articleTitle: args.articleTitle ? String(args.articleTitle) : undefined,
                visibility: args.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = 'Published LinkedIn post';
            } else if (name === 'linkedin_upload_video') {
              if (!liSession) throw new Error('LinkedIn not connected');
              let videoBuf: Buffer | null = null;
              let mimeType = 'video/mp4';
              const renderedTarget =
                (args.renderedVideoId ? renderedVideos.get(String(args.renderedVideoId)) : undefined) ||
                (latestVideoId ? renderedVideos.get(latestVideoId) : undefined);

              if (args.source === 'drive_video' && args.driveFileId) {
                if (!googleToken) throw new Error('Google Drive token unavailable');
                const df = await fetchDriveFileBuffer(googleToken, String(args.driveFileId), 180 * 1024 * 1024);
                videoBuf = df.buffer;
                mimeType = df.mimeType;
              } else if (args.remoteVideoUrl) {
                const rf = await fetchRemoteVideoBuffer(String(args.remoteVideoUrl), 180 * 1024 * 1024);
                videoBuf = rf.buffer;
                mimeType = rf.mimeType;
              } else if (renderedTarget) {
                videoBuf = renderedTarget.buffer;
              }
              if (!videoBuf) {
                throw new Error(
                  'Scheduled LinkedIn video upload requires a rendered video (remotion_create_video), driveFileId, or remoteVideoUrl.'
                );
              }
              const r = await uploadVideoToLinkedIn(liSession, {
                title: String(args.title || 'Scheduled Video'),
                commentary: String(args.commentary || ''),
                visibility: args.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
                videoBuffer: videoBuf,
                mimeType,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = 'Uploaded video to LinkedIn';
            } else if (name === 'youtube_get_video_info') {
              result = await getYoutubeVideoInfo(String(args.urlOrId || ''));
              stepSummary = 'Fetched YouTube video info';
            } else if (name === 'youtube_get_my_channel') {
              if (!ytSession) throw new Error('YouTube not connected');
              const tok = await ensureFreshYoutubeAccessToken(ytSession);
              result = await getMyYoutubeChannel(tok);
              stepSummary = 'Loaded YouTube channel';
            } else if (name === 'youtube_upload_video') {
              if (!ytSession) throw new Error('YouTube not connected');
              const ytTok = await ensureFreshYoutubeAccessToken(ytSession);
              let videoBuf: Buffer | null = null;
              let mimeType = 'video/mp4';
              const renderedTarget =
                (args.renderedVideoId ? renderedVideos.get(String(args.renderedVideoId)) : undefined) ||
                (latestVideoId ? renderedVideos.get(latestVideoId) : undefined);

              if (args.source === 'drive_video' && args.driveFileId) {
                if (!googleToken) throw new Error('Google Drive token unavailable');
                const df = await fetchDriveFileBuffer(googleToken, String(args.driveFileId), 180 * 1024 * 1024);
                videoBuf = df.buffer;
                mimeType = df.mimeType;
              } else if (args.remoteVideoUrl) {
                const rf = await fetchRemoteVideoBuffer(String(args.remoteVideoUrl), 180 * 1024 * 1024);
                videoBuf = rf.buffer;
                mimeType = rf.mimeType;
              } else if (renderedTarget) {
                videoBuf = renderedTarget.buffer;
              }
              if (!videoBuf) {
                throw new Error(
                  'Scheduled YouTube upload requires a rendered video (remotion_create_video), driveFileId, or remoteVideoUrl.'
                );
              }
              const r = await uploadVideoToYouTube(ytTok, {
                title: String(args.title || 'Scheduled Video'),
                description: String(args.description || ''),
                privacyStatus:
                  args.privacyStatus === 'public' || args.privacyStatus === 'unlisted'
                    ? args.privacyStatus
                    : 'private',
                tags: Array.isArray(args.tags) ? args.tags.map(String) : undefined,
                videoBuffer: videoBuf,
                mimeType,
              });
              result = r;
              if (r.url) resultUrl = r.url;
              stepSummary = `Uploaded YouTube video "${r.title}"`;
            } else if (name === 'gmail_list_messages') {
              if (!googleToken) throw new Error('Google Sign-In required/expired for Gmail');
              result = await listGmailMessages(googleToken, String(args.query || ''), Number(args.maxResults || 8));
              stepSummary = 'Searched Gmail messages';
            } else if (name === 'gmail_read_message') {
              if (!googleToken) throw new Error('Google Sign-In required/expired for Gmail');
              result = await readGmailMessage(googleToken, String(args.messageId || ''));
              stepSummary = 'Read Gmail message';
            } else if (name === 'gmail_send_email') {
              if (!googleToken) throw new Error('Google Sign-In required/expired for Gmail');
              result = await sendGmailMessage(googleToken, {
                to: String(args.to || ''),
                subject: String(args.subject || ''),
                body: String(args.body || ''),
                attachDriveFileId: args.attachDriveFileId ? String(args.attachDriveFileId) : undefined,
              });
              stepSummary = `Sent email to ${String(args.to || '')}`;
            } else if (name === 'drive_list_files') {
              if (!googleToken) throw new Error('Google Sign-In required/expired for Drive');
              result = await listDriveFiles(googleToken, String(args.query || ''), Number(args.pageSize || 10), String(args.mimePrefix || ''));
              stepSummary = 'Listed Drive files';
            } else if (name === 'drive_read_file') {
              if (!googleToken) throw new Error('Google Sign-In required/expired for Drive');
              result = await readDriveFile(googleToken, String(args.fileId || ''));
              stepSummary = 'Read Drive file';
            } else if (name === 'drive_create_file') {
              if (!googleToken) throw new Error('Google Sign-In required/expired for Drive');
              result = await createDriveFile(googleToken, {
                name: String(args.name || 'Scheduled Note'),
                content: String(args.content || ''),
                fileType:
                  args.fileType === 'markdown' || args.fileType === 'text' ? args.fileType : 'google_doc',
              });
              stepSummary = `Created Drive file "${String(args.name || '')}"`;
            } else if (name === 'mcp_list_tools') {
              const srv = mcpServers.find((c) => c.id === String(args.connectorId || '')) || mcpServers[0];
              if (!srv) throw new Error('MCP server not found');
              result = await discoverMcpServer(srv.url, srv.apiKey);
              stepSummary = `Discovered MCP tools (${srv.name})`;
            } else if (name === 'mcp_call_tool') {
              const srv = mcpServers.find((c) => c.id === String(args.connectorId || '')) || mcpServers[0];
              if (!srv) throw new Error('MCP server not found');
              let parsedArgs: Record<string, unknown> = {};
              if (args.argumentsJson) {
                parsedArgs = JSON.parse(String(args.argumentsJson)) as Record<string, unknown>;
              }
              result = await callMcpTool(srv.url, String(args.toolName || ''), parsedArgs, srv.apiKey);
              stepSummary = `${srv.name}: ${String(args.toolName || '')}`;
            } else if (name === 'custom_webhook_send') {
              const wh = webhooks.find((c) => c.id === String(args.connectorId || '')) || webhooks[0];
              if (!wh) throw new Error('Webhook connector not found');
              result = await triggerCustomWebhook(wh.url, String(args.payloadJson || '{}'));
              stepSummary = `Triggered webhook "${wh.name}"`;
            } else {
              result = { error: `Unsupported tool ${name}` };
            }

            toolSteps.push({ tool: name, connector, summary: stepSummary, status: 'completed' });
            responseParts.push({
              functionResponse: { id: call.id, name, response: { result } },
            });
          } catch (toolErr) {
            const msg =
              toolErr instanceof WorkspaceApiError || toolErr instanceof Error
                ? toolErr.message
                : 'Tool failed';
            toolSteps.push({
              tool: name,
              connector,
              summary: `${name}: ${msg}`,
              status: 'error',
            });
            responseParts.push({
              functionResponse: { id: call.id, name, response: { error: msg } },
            });
          }
        }

        if (responseParts.length > 0) {
          contents.push({ role: 'user', parts: responseParts });
        }
      }

      if (!summary) {
        summary = toolSteps.length > 0 ? toolSteps.map((s) => s.summary).join(' · ') : 'Completed scheduled task.';
      }
    }
  } catch (err) {
    runError = err instanceof Error ? err.message : 'Scheduled execution failed';
    summary = runError;
  } finally {
    runningJobIds.delete(jobId);
  }

  const finishedAt = new Date().toISOString();
  const logEntry: ScheduleRunLog = {
    id: `run_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    startedAt,
    finishedAt,
    status: runError ? 'error' : 'success',
    summary,
    resultUrl,
    error: runError,
    toolSteps: toolSteps.length > 0 ? toolSteps : undefined,
  };

  job.runCount += 1;
  job.lastRunAt = finishedAt;
  job.lastStatus = logEntry.status;
  job.lastSummary = summary;
  job.history = [logEntry, ...job.history].slice(0, 15);
  job.updatedAt = finishedAt;

  if (job.frequency === 'once') {
    job.nextRunAt = null;
    job.status = prevStatus === 'paused' ? 'paused' : runError ? 'failed' : 'completed';
  } else if (prevStatus === 'paused') {
    job.status = 'paused';
  } else {
    job.status = 'active';
    job.nextRunAt = computeNextRunAt({
      frequency: job.frequency,
      timeOfDay: job.timeOfDay,
      daysOfWeek: job.daysOfWeek,
      intervalMinutes: job.intervalMinutes,
      timezoneOffsetMinutes: job.timezoneOffsetMinutes,
      afterMs: Date.now(),
    });
  }

  saveSchedulesToDisk();
  return toPublicScheduleJob(job);
}

export function startSchedulerLoop(deps: {
  ai: GoogleGenAI;
  aiTts: GoogleGenAI;
  sessions: SchedulerSessionMaps;
}) {
  if (!initialized) {
    loadSchedulesFromDisk();
    hydratePersistedSessions(deps.sessions);
    initialized = true;
  }

  if (tickerHandle) {
    clearInterval(tickerHandle);
  }

  const tick = () => {
    const nowMs = Date.now();
    for (const job of jobsMap.values()) {
      if (job.status !== 'active' || !job.nextRunAt) continue;
      if (runningJobIds.has(job.id)) continue;
      const dueMs = new Date(job.nextRunAt).getTime();
      if (Number.isFinite(dueMs) && dueMs <= nowMs) {
        void executeScheduledJob(job.id, deps);
      }
    }
  };

  // Run initial check 3s after boot, then every 15s continuously in background
  setTimeout(tick, 3000);
  tickerHandle = setInterval(tick, 15_000);
}
