import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  Film,
  FolderKanban,
  Forward,
  Globe,
  Heart,
  Image as ImageIcon,
  Linkedin,
  Loader2,
  Mail,
  MessageSquare,
  Mic,
  Moon,
  Paperclip,
  Pin,
  Play,
  Plus,
  Send,
  Share2,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Video,
  Volume2,
  Webhook,
  X,
  XCircle,
  Youtube,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  clearAccessToken,
  formatGoogleAuthError,
  getAccessToken,
  googleSignIn,
  googleSignInWithRedirect,
  initAuth,
  isEmbeddedIframe,
  logout,
} from './lib/auth.ts';
import { getCopy } from './lib/i18n.ts';
import type {
  ChatAttachment,
  ChatMessage,
  ConnectorState,
  CustomConnector,
  DriveFileItem,
  FacebookProfile,
  GeneratedAudioItem,
  ImportedDriveFile,
  Language,
  LinkedinProfile,
  PendingAction,
  PendingCustomWebhookArgs,
  PendingDriveCreateArgs,
  PendingFacebookManagePostArgs,
  PendingFacebookPostArgs,
  PendingFacebookUpdatePageInfoArgs,
  PendingFacebookUpdatePhotoArgs,
  PendingFacebookUploadArgs,
  PendingGmailSendArgs,
  PendingLinkedinPostArgs,
  PendingLinkedinUploadArgs,
  PendingScheduleCreateArgs,
  PendingScheduleManageArgs,
  PendingTelegramCommentArgs,
  PendingTelegramForwardArgs,
  PendingTelegramManageArgs,
  PendingTelegramPostArgs,
  PendingTelegramReactArgs,
  PendingTelegramUploadArgs,
  PendingYoutubeUploadArgs,
  ScheduledJob,
  SkillDefinition,
  TabView,
  TelegramProfile,
  YoutubeProfile,
} from './types.ts';
import {
  blobToChatAttachment,
  blobToVoiceAttachment,
  fileToChatAttachment,
  formatFileSize,
} from './lib/attachments.ts';
import { GoogleSignInButton } from './components/GoogleSignInButton.tsx';
import { ConnectorsPanel } from './components/ConnectorsPanel.tsx';
import { DriveBrowser, GmailBrowser } from './components/WorkspaceBrowsers.tsx';
import { ConfirmationModal } from './components/ConfirmationModal.tsx';
import { VideoStudio } from './components/VideoStudio.tsx';
import { SchedulesPanel, type ScheduleFormPayload } from './components/SchedulesPanel.tsx';
import { SkillsPanel } from './components/SkillsPanel.tsx';
import { exportStoryboardToMp4 } from './lib/videoRenderer.ts';
import {
  createDefaultStoryboard,
  formatVideoTime,
  getTotalDurationSec,
  syncScenesToDuration,
  type VideoStoryboard,
} from './lib/videoStoryboard.ts';

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'video/mp4' });
}

export default function App() {
  const [language, setLanguage] = useState<Language>('bn');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeTab, setActiveTab] = useState<TabView>('chat');

  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [connectors, setConnectors] = useState<ConnectorState>({
    gmail: true,
    drive: true,
    youtube: true,
    web: true,
    facebook: false,
    linkedin: false,
    telegram: false,
    remotion: true,
  });

  const [storyboard, setStoryboard] = useState<VideoStoryboard>(() =>
    createDefaultStoryboard('bn')
  );

  const [customConnectors, setCustomConnectors] = useState<CustomConnector[]>(() => {
    try {
      const saved = window.localStorage.getItem('konekt_custom_connectors_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as CustomConnector[];
      }
    } catch {
      // Ignore invalid stored connectors
    }
    return [];
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('konekt_custom_connectors_v1', JSON.stringify(customConnectors));
    } catch {
      // Ignore storage quota errors
    }
  }, [customConnectors]);

  // Third-party Facebook OAuth state (in-memory session ID + profile)
  const [facebookConfigured, setFacebookConfigured] = useState(false);
  const [facebookAppId, setFacebookAppId] = useState('');
  const [facebookCallbackUrl, setFacebookCallbackUrl] = useState('');
  const [facebookSessionId, setFacebookSessionId] = useState<string | null>(null);
  const [facebookProfile, setFacebookProfile] = useState<FacebookProfile | null>(null);
  const [facebookError, setFacebookError] = useState<string | null>(null);
  const [isConnectingFacebook, setIsConnectingFacebook] = useState(false);
  const [pendingFacebookAuthUrl, setPendingFacebookAuthUrl] = useState<string | null>(null);

  // Dedicated YouTube Data API v3 OAuth state (in-memory session ID + channel profile)
  const [youtubeConfigured, setYoutubeConfigured] = useState(false);
  const [youtubeClientId, setYoutubeClientId] = useState('');
  const [youtubeCallbackUrl, setYoutubeCallbackUrl] = useState('');
  const [youtubeSessionId, setYoutubeSessionId] = useState<string | null>(null);
  const [youtubeProfile, setYoutubeProfile] = useState<YoutubeProfile | null>(null);
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const [isConnectingYouTube, setIsConnectingYouTube] = useState(false);
  const [pendingYoutubeAuthUrl, setPendingYoutubeAuthUrl] = useState<string | null>(null);

  // Third-party LinkedIn OAuth / Token state (in-memory session ID + member profile)
  const [linkedinConfigured, setLinkedinConfigured] = useState(false);
  const [linkedinClientId, setLinkedinClientId] = useState('');
  const [linkedinCallbackUrl, setLinkedinCallbackUrl] = useState('');
  const [linkedinSessionId, setLinkedinSessionId] = useState<string | null>(null);
  const [linkedinProfile, setLinkedinProfile] = useState<LinkedinProfile | null>(null);
  const [linkedinError, setLinkedinError] = useState<string | null>(null);
  const [isConnectingLinkedIn, setIsConnectingLinkedIn] = useState(false);
  const [pendingLinkedinAuthUrl, setPendingLinkedinAuthUrl] = useState<string | null>(null);

  // Telegram MTProto / Bot state (in-memory session ID + channels/groups profile)
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [telegramBotConfigured, setTelegramBotConfigured] = useState(false);
  const [telegramSessionId, setTelegramSessionId] = useState<string | null>(null);
  const [telegramProfile, setTelegramProfile] = useState<TelegramProfile | null>(null);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [isConnectingTelegram, setIsConnectingTelegram] = useState(false);

  // Background Scheduled Tasks state
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJob[]>([]);
  const [schedulesLoading, setSchedulesLoading] = useState(false);

  // Custom AI Skills state (disk-backed on server)
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const [activeModalAction, setActiveModalAction] = useState<PendingAction | null>(null);
  const [isExecutingAction, setIsExecutingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [showDrivePickerModal, setShowDrivePickerModal] = useState(false);
  const [drivePickerFilter, setDrivePickerFilter] = useState<'all' | 'video'>('video');
  const [drivePickerSearch, setDrivePickerSearch] = useState('');
  const [drivePickerFiles, setDrivePickerFiles] = useState<DriveFileItem[]>([]);
  const [drivePickerLoading, setDrivePickerLoading] = useState(false);
  const [drivePickerError, setDrivePickerError] = useState<string | null>(null);
  const [drivePickerBusyId, setDrivePickerBusyId] = useState<string | null>(null);
  const [driveVideoPreviewUrls, setDriveVideoPreviewUrls] = useState<Record<string, string>>({});
  const [driveBusyFileId, setDriveBusyFileId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordDurationRef = useRef<number>(0);
  const cancelRecordingRef = useRef<boolean>(false);
  const ytPollTimerRef = useRef<number | null>(null);
  const fbPollTimerRef = useRef<number | null>(null);
  const liPollTimerRef = useRef<number | null>(null);

  const t = getCopy(language);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, accessToken) => {
        setUser(authedUser);
        setToken(accessToken);
        setAuthNotice(null);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setToken(null);
      },
      (err) => {
        setAuthNotice(formatGoogleAuthError(err, language));
      }
    );
    return () => unsubscribe();
  }, [language]);

  const getClientTimezoneMeta = useCallback(() => {
    let tzName = 'UTC';
    try {
      tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      tzName = 'UTC';
    }
    return {
      timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
      timezoneName: tzName,
      userLocalDateTime: new Date().toLocaleString('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    };
  }, []);

  const buildScheduleAuthHeaders = useCallback((): Record<string, string> => {
    const currentToken = getAccessToken() || token;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (currentToken) headers.Authorization = `Bearer ${currentToken}`;
    if (facebookSessionId) headers['X-Facebook-Session'] = facebookSessionId;
    if (youtubeSessionId) headers['X-Youtube-Session'] = youtubeSessionId;
    if (linkedinSessionId) headers['X-Linkedin-Session'] = linkedinSessionId;
    if (telegramSessionId) headers['X-Telegram-Session'] = telegramSessionId;
    return headers;
  }, [token, facebookSessionId, youtubeSessionId, linkedinSessionId, telegramSessionId]);

  const fetchSchedules = useCallback(async () => {
    setSchedulesLoading(true);
    try {
      const res = await fetch('/api/schedules');
      if (!res.ok) return;
      const data = (await res.json()) as { jobs?: ScheduledJob[] };
      if (Array.isArray(data.jobs)) {
        setScheduledJobs(data.jobs);
      }
    } catch {
      // Ignore transient polling error
    } finally {
      setSchedulesLoading(false);
    }
  }, []);

  const fetchSkills = useCallback(async () => {
    setSkillsLoading(true);
    try {
      const res = await fetch('/api/skills');
      if (!res.ok) return;
      const data = (await res.json()) as { skills?: SkillDefinition[] };
      if (Array.isArray(data.skills)) {
        setSkills(data.skills);
      }
    } catch {
      // Ignore transient skills fetch error
    } finally {
      setSkillsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSchedules();
    void fetchSkills();
    const timer = window.setInterval(() => {
      void fetchSchedules();
    }, 20000);
    return () => window.clearInterval(timer);
  }, [fetchSchedules, fetchSkills]);

  const handleCreateSchedule = useCallback(
    async (payload: ScheduleFormPayload) => {
      const tz = getClientTimezoneMeta();
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: buildScheduleAuthHeaders(),
        body: JSON.stringify({
          ...payload,
          ...tz,
          language,
          connectors,
          customConnectors,
        }),
      });
      const data = (await res.json()) as { job?: ScheduledJob; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to create schedule');
      await fetchSchedules();
    },
    [buildScheduleAuthHeaders, connectors, customConnectors, fetchSchedules, getClientTimezoneMeta, language]
  );

  const handleUpdateSchedule = useCallback(
    async (id: string, payload: ScheduleFormPayload) => {
      const tz = getClientTimezoneMeta();
      const res = await fetch(`/api/schedules/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: buildScheduleAuthHeaders(),
        body: JSON.stringify({
          ...payload,
          ...tz,
          connectors,
          customConnectors,
        }),
      });
      const data = (await res.json()) as { job?: ScheduledJob; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update schedule');
      await fetchSchedules();
    },
    [buildScheduleAuthHeaders, connectors, customConnectors, fetchSchedules, getClientTimezoneMeta]
  );

  const handleToggleSchedule = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/schedules/${encodeURIComponent(id)}/toggle`, {
        method: 'POST',
      });
      if (res.ok) {
        await fetchSchedules();
      }
    },
    [fetchSchedules]
  );

  const handleRunScheduleNow = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/schedules/${encodeURIComponent(id)}/run-now`, {
        method: 'POST',
        headers: buildScheduleAuthHeaders(),
      });
      if (res.ok) {
        await fetchSchedules();
      }
    },
    [buildScheduleAuthHeaders, fetchSchedules]
  );

  const handleDeleteSchedule = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/schedules/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchSchedules();
      }
    },
    [fetchSchedules]
  );

  const stopYoutubePolling = useCallback(() => {
    if (ytPollTimerRef.current) {
      window.clearInterval(ytPollTimerRef.current);
      ytPollTimerRef.current = null;
    }
  }, []);

  const applyYoutubeSuccess = useCallback(
    (data: {
      sessionId?: string | null;
      profile?: YoutubeProfile | null;
      grantedScopes?: string[];
      hasUploadScope?: boolean;
    }) => {
      const profile = data.profile || null;
      const grantedScopes: string[] = Array.isArray(data.grantedScopes)
        ? data.grantedScopes
        : Array.isArray(profile?.grantedScopes)
        ? profile.grantedScopes
        : [];
      const hasUploadScope =
        Boolean(data.hasUploadScope) ||
        Boolean(profile?.hasUploadScope) ||
        grantedScopes.includes('https://www.googleapis.com/auth/youtube.upload');

      stopYoutubePolling();
      setYoutubeSessionId(data.sessionId || null);
      setYoutubeProfile(profile);
      setYoutubeError(null);
      setIsConnectingYouTube(false);
      setPendingYoutubeAuthUrl(null);

      // Update connectors state once youtube.upload permission has been granted
      if (hasUploadScope) {
        setConnectors((prev) => ({ ...prev, youtube: true }));
      }
    },
    [stopYoutubePolling]
  );

  const stopFacebookPolling = useCallback(() => {
    if (fbPollTimerRef.current) {
      window.clearInterval(fbPollTimerRef.current);
      fbPollTimerRef.current = null;
    }
  }, []);

  const applyFacebookSuccess = useCallback(
    (data: { sessionId?: string | null; profile?: FacebookProfile | null }) => {
      stopFacebookPolling();
      setFacebookSessionId(data.sessionId || null);
      setFacebookProfile(data.profile || null);
      setFacebookError(null);
      setIsConnectingFacebook(false);
      setPendingFacebookAuthUrl(null);
      setConnectors((prev) => ({ ...prev, facebook: true }));
    },
    [stopFacebookPolling]
  );

  const stopLinkedInPolling = useCallback(() => {
    if (liPollTimerRef.current) {
      window.clearInterval(liPollTimerRef.current);
      liPollTimerRef.current = null;
    }
  }, []);

  const applyLinkedInSuccess = useCallback(
    (data: { sessionId?: string | null; profile?: LinkedinProfile | null }) => {
      stopLinkedInPolling();
      setLinkedinSessionId(data.sessionId || null);
      setLinkedinProfile(data.profile || null);
      setLinkedinError(null);
      setIsConnectingLinkedIn(false);
      setPendingLinkedinAuthUrl(null);
      setConnectors((prev) => ({ ...prev, linkedin: true }));
    },
    [stopLinkedInPolling]
  );

  const applyTelegramSuccess = useCallback(
    (data: { sessionId?: string | null; profile?: TelegramProfile | null }) => {
      setTelegramSessionId(data.sessionId || null);
      setTelegramProfile(data.profile || null);
      setTelegramError(null);
      setIsConnectingTelegram(false);
      setConnectors((prev) => ({ ...prev, telegram: true }));
    },
    []
  );

  // Load connector provider config & restore existing YouTube/Facebook/LinkedIn cookie sessions if present
  useEffect(() => {
    fetch(`/api/connectors/providers?origin=${encodeURIComponent(window.location.origin)}`)
      .then((res) => res.json())
      .then((data) => {
        setFacebookConfigured(Boolean(data.facebookConfigured));
        if (data.facebookAppId) {
          setFacebookAppId(data.facebookAppId);
        }
        if (data.facebookCallbackUrl) {
          setFacebookCallbackUrl(data.facebookCallbackUrl);
        }
        setYoutubeConfigured(Boolean(data.youtubeConfigured));
        if (data.youtubeClientId) {
          setYoutubeClientId(data.youtubeClientId);
        }
        if (data.youtubeCallbackUrl) {
          setYoutubeCallbackUrl(data.youtubeCallbackUrl);
        }
        setLinkedinConfigured(Boolean(data.linkedinConfigured));
        if (data.linkedinClientId) {
          setLinkedinClientId(data.linkedinClientId);
        }
        if (data.linkedinCallbackUrl) {
          setLinkedinCallbackUrl(data.linkedinCallbackUrl);
        }
        setTelegramConfigured(Boolean(data.telegramConfigured));
        setTelegramBotConfigured(Boolean(data.telegramBotConfigured));
      })
      .catch(() => {
        // Non-fatal
      });

    fetch('/api/auth/youtube/session')
      .then((res) => res.json())
      .then((data) => {
        if (data.connected && data.sessionId) {
          applyYoutubeSuccess({
            sessionId: data.sessionId,
            profile: data.profile,
            grantedScopes: data.grantedScopes,
            hasUploadScope: data.hasUploadScope,
          });
        }
      })
      .catch(() => {
        // Non-fatal
      });

    fetch('/api/auth/facebook/session')
      .then((res) => res.json())
      .then((data) => {
        if (data.connected && data.sessionId) {
          applyFacebookSuccess({
            sessionId: data.sessionId,
            profile: data.profile,
          });
        }
      })
      .catch(() => {
        // Non-fatal
      });

    fetch('/api/auth/linkedin/session')
      .then((res) => res.json())
      .then((data) => {
        if (data.connected && data.sessionId) {
          applyLinkedInSuccess({
            sessionId: data.sessionId,
            profile: data.profile,
          });
        }
      })
      .catch(() => {
        // Non-fatal
      });

    fetch('/api/auth/telegram/session')
      .then((res) => res.json())
      .then((data) => {
        if (data.connected && data.sessionId) {
          applyTelegramSuccess({
            sessionId: data.sessionId,
            profile: data.profile,
          });
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }, [applyYoutubeSuccess, applyFacebookSuccess, applyLinkedInSuccess, applyTelegramSuccess]);

  // Listen for cross-origin popup postMessage AND same-origin BroadcastChannel from OAuth callbacks
  useEffect(() => {
    const handlePayload = (data: {
      type?: string;
      provider?: string;
      sessionId?: string;
      profile?: unknown;
      grantedScopes?: string[];
      hasUploadScope?: boolean;
      error?: string;
    }) => {
      if (!data) return;
      if (data.type === 'OAUTH_AUTH_SUCCESS' && data.provider === 'facebook') {
        applyFacebookSuccess({
          sessionId: data.sessionId,
          profile: (data.profile as FacebookProfile) || null,
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR' && data.provider === 'facebook') {
        stopFacebookPolling();
        setIsConnectingFacebook(false);
        setPendingFacebookAuthUrl(null);
        setFacebookError(data.error || 'Facebook connection failed.');
      } else if (data.type === 'OAUTH_AUTH_SUCCESS' && data.provider === 'youtube') {
        applyYoutubeSuccess({
          sessionId: data.sessionId,
          profile: (data.profile as YoutubeProfile) || null,
          grantedScopes: data.grantedScopes,
          hasUploadScope: data.hasUploadScope,
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR' && data.provider === 'youtube') {
        stopYoutubePolling();
        setIsConnectingYouTube(false);
        setPendingYoutubeAuthUrl(null);
        setYoutubeError(data.error || 'YouTube connection failed.');
      } else if (data.type === 'OAUTH_AUTH_SUCCESS' && data.provider === 'linkedin') {
        applyLinkedInSuccess({
          sessionId: data.sessionId,
          profile: (data.profile as LinkedinProfile) || null,
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR' && data.provider === 'linkedin') {
        stopLinkedInPolling();
        setIsConnectingLinkedIn(false);
        setPendingLinkedinAuthUrl(null);
        setLinkedinError(data.error || 'LinkedIn connection failed.');
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      handlePayload(event.data);
    };

    window.addEventListener('message', handleMessage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('konekt_oauth_channel');
        channel.onmessage = (e) => handlePayload(e.data);
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      if (channel) {
        channel.close();
      }
    };
  }, [
    applyYoutubeSuccess,
    stopYoutubePolling,
    applyFacebookSuccess,
    stopFacebookPolling,
    applyLinkedInSuccess,
    stopLinkedInPolling,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  // Close + upload menu when tapping outside
  useEffect(() => {
    if (!showAttachMenu) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        attachMenuRef.current &&
        !attachMenuRef.current.contains(event.target as Node)
      ) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [showAttachMenu]);

  // Clean up any active media stream & OAuth polling on unmount
  useEffect(() => {
    return () => {
      stopYoutubePolling();
      stopFacebookPolling();
      stopLinkedInPolling();
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [stopYoutubePolling, stopFacebookPolling, stopLinkedInPolling]);

  const handleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
    } catch (err) {
      setAuthNotice(formatGoogleAuthError(err, language));
    } finally {
      setIsSigningIn(false);
    }
  }, [language]);

  const handleSignInWithRedirect = useCallback(async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await googleSignInWithRedirect();
    } catch (err) {
      setAuthNotice(formatGoogleAuthError(err, language));
      setIsSigningIn(false);
    }
  }, [language]);

  const handleSignOut = useCallback(async () => {
    await logout();
    setUser(null);
    setToken(null);
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setAuthNotice(
      language === 'bn'
        ? 'আপনার Google সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Sign in with Google করুন।'
        : 'Your Google session expired. Please sign in with Google again.'
    );
  }, [language]);

  const handleConnectYouTube = useCallback(async () => {
    setYoutubeError(null);
    setPendingYoutubeAuthUrl(null);
    stopYoutubePolling();
    setIsConnectingYouTube(true);

    // Open blank popup synchronously inside the click handler so mobile Chrome does not block it
    const popup = window.open('about:blank', 'youtube_oauth_popup', 'width=600,height=700');

    try {
      const authParams = new URLSearchParams({
        origin: window.location.origin,
      });
      if (user?.email) {
        authParams.set('loginHint', user.email);
      }
      const res = await fetch(`/api/auth/youtube/url?${authParams.toString()}`);
      const data = await res.json();
      if (data.callbackUrl) {
        setYoutubeCallbackUrl(data.callbackUrl);
      }
      if (data.youtubeClientId) {
        setYoutubeClientId(data.youtubeClientId);
      }
      if (!res.ok) {
        if (popup && !popup.closed) popup.close();
        setIsConnectingYouTube(false);
        setYoutubeError(data.error || 'YouTube OAuth is not configured.');
        return;
      }

      if (popup && !popup.closed) {
        popup.location.replace(data.url);
      } else {
        setPendingYoutubeAuthUrl(data.url);
      }

      if (data.state) {
        let attempts = 0;
        ytPollTimerRef.current = window.setInterval(async () => {
          attempts += 1;
          if (attempts > 150) {
            stopYoutubePolling();
            setIsConnectingYouTube(false);
            return;
          }
          try {
            const statusRes = await fetch(
              `/api/auth/youtube/status?state=${encodeURIComponent(data.state)}`
            );
            const statusData = await statusRes.json();
            if (statusData.status === 'success') {
              applyYoutubeSuccess(statusData);
            } else if (statusData.status === 'error') {
              stopYoutubePolling();
              setIsConnectingYouTube(false);
              setPendingYoutubeAuthUrl(null);
              setYoutubeError(statusData.error || 'YouTube connection failed.');
            } else if (statusData.status === 'expired') {
              stopYoutubePolling();
              setIsConnectingYouTube(false);
            }
          } catch {
            // Keep polling on transient errors
          }
        }, 1200);
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setIsConnectingYouTube(false);
      setYoutubeError(err instanceof Error ? err.message : 'Failed to start YouTube login.');
    }
  }, [applyYoutubeSuccess, stopYoutubePolling, user?.email]);

  const handleDisconnectYouTube = useCallback(async () => {
    try {
      await fetch('/api/auth/youtube/logout', {
        method: 'POST',
        headers: youtubeSessionId ? { 'X-Youtube-Session': youtubeSessionId } : {},
      });
    } catch {
      // ignore
    }
    setYoutubeSessionId(null);
    setYoutubeProfile(null);
    setYoutubeError(null);
  }, [youtubeSessionId]);

  const handleYoutubeAuthExpired = useCallback(() => {
    setYoutubeSessionId(null);
    setYoutubeProfile(null);
    setYoutubeError(
      language === 'bn'
        ? 'YouTube কানেকশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার YouTube কানেক্ট করুন।'
        : 'YouTube connection expired. Please reconnect YouTube.'
    );
  }, [language]);

  const handleConnectFacebook = useCallback(async () => {
    setFacebookError(null);
    setPendingFacebookAuthUrl(null);
    stopFacebookPolling();
    setIsConnectingFacebook(true);

    // Open blank popup synchronously inside the click handler so mobile Chrome does not block it
    const popup = window.open('about:blank', 'facebook_oauth_popup', 'width=600,height=700');

    try {
      const authParams = new URLSearchParams({
        origin: window.location.origin,
      });
      const res = await fetch(`/api/auth/facebook/url?${authParams.toString()}`);
      const data = await res.json();
      if (data.callbackUrl) {
        setFacebookCallbackUrl(data.callbackUrl);
      }
      if (data.facebookAppId) {
        setFacebookAppId(data.facebookAppId);
      }
      if (!res.ok) {
        if (popup && !popup.closed) popup.close();
        setIsConnectingFacebook(false);
        setFacebookError(data.error || 'Facebook OAuth is not configured.');
        return;
      }

      if (popup && !popup.closed) {
        popup.location.replace(data.url);
      } else {
        setPendingFacebookAuthUrl(data.url);
      }

      if (data.state) {
        let attempts = 0;
        fbPollTimerRef.current = window.setInterval(async () => {
          attempts += 1;
          if (attempts > 150) {
            stopFacebookPolling();
            setIsConnectingFacebook(false);
            return;
          }
          try {
            const statusRes = await fetch(
              `/api/auth/facebook/status?state=${encodeURIComponent(data.state)}`
            );
            const statusData = await statusRes.json();
            if (statusData.status === 'success') {
              applyFacebookSuccess(statusData);
            } else if (statusData.status === 'error') {
              stopFacebookPolling();
              setIsConnectingFacebook(false);
              setPendingFacebookAuthUrl(null);
              setFacebookError(statusData.error || 'Facebook connection failed.');
            } else if (statusData.status === 'expired') {
              stopFacebookPolling();
              setIsConnectingFacebook(false);
            }
          } catch {
            // Keep polling on transient errors
          }
        }, 1200);
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setIsConnectingFacebook(false);
      setFacebookError(err instanceof Error ? err.message : 'Failed to start Facebook login.');
    }
  }, [applyFacebookSuccess, stopFacebookPolling]);

  const handleConnectFacebookToken = useCallback(
    async (accessToken: string, pageId?: string) => {
      setFacebookError(null);
      try {
        const res = await fetch('/api/auth/facebook/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken, pageId }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to verify Facebook token.');
        }
        applyFacebookSuccess({
          sessionId: data.sessionId,
          profile: data.profile,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to connect via Page Token.';
        setFacebookError(msg);
        throw err;
      }
    },
    [applyFacebookSuccess]
  );

  const handleDisconnectFacebook = useCallback(async () => {
    stopFacebookPolling();
    try {
      await fetch('/api/auth/facebook/logout', {
        method: 'POST',
        headers: facebookSessionId ? { 'X-Facebook-Session': facebookSessionId } : {},
      });
    } catch {
      // ignore
    }
    setFacebookSessionId(null);
    setFacebookProfile(null);
    setFacebookError(null);
    setPendingFacebookAuthUrl(null);
    setConnectors((prev) => ({ ...prev, facebook: false }));
  }, [facebookSessionId, stopFacebookPolling]);

  const handleFacebookAuthExpired = useCallback(() => {
    setFacebookSessionId(null);
    setFacebookProfile(null);
    setFacebookError(
      language === 'bn'
        ? 'Facebook কানেকশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Facebook কানেক্ট করুন।'
        : 'Facebook connection expired. Please reconnect Facebook.'
    );
  }, [language]);

  const handleConnectLinkedIn = useCallback(async () => {
    setLinkedinError(null);
    setPendingLinkedinAuthUrl(null);
    stopLinkedInPolling();
    setIsConnectingLinkedIn(true);

    // Open blank popup synchronously inside the click handler so mobile Chrome does not block it
    const popup = window.open('about:blank', 'linkedin_oauth_popup', 'width=600,height=700');

    try {
      const authParams = new URLSearchParams({
        origin: window.location.origin,
      });
      const res = await fetch(`/api/auth/linkedin/url?${authParams.toString()}`);
      const data = await res.json();
      if (data.callbackUrl) {
        setLinkedinCallbackUrl(data.callbackUrl);
      }
      if (data.linkedinClientId) {
        setLinkedinClientId(data.linkedinClientId);
      }
      if (!res.ok) {
        if (popup && !popup.closed) popup.close();
        setIsConnectingLinkedIn(false);
        setLinkedinError(data.error || 'LinkedIn OAuth is not configured.');
        return;
      }

      if (popup && !popup.closed) {
        popup.location.replace(data.url);
      } else {
        setPendingLinkedinAuthUrl(data.url);
      }

      if (data.state) {
        let attempts = 0;
        liPollTimerRef.current = window.setInterval(async () => {
          attempts += 1;
          if (attempts > 150) {
            stopLinkedInPolling();
            setIsConnectingLinkedIn(false);
            return;
          }
          try {
            const statusRes = await fetch(
              `/api/auth/linkedin/status?state=${encodeURIComponent(data.state)}`
            );
            const statusData = await statusRes.json();
            if (statusData.status === 'success') {
              applyLinkedInSuccess(statusData);
            } else if (statusData.status === 'error') {
              stopLinkedInPolling();
              setIsConnectingLinkedIn(false);
              setPendingLinkedinAuthUrl(null);
              setLinkedinError(statusData.error || 'LinkedIn connection failed.');
            } else if (statusData.status === 'expired') {
              stopLinkedInPolling();
              setIsConnectingLinkedIn(false);
            }
          } catch {
            // Keep polling on transient errors
          }
        }, 1200);
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setIsConnectingLinkedIn(false);
      setLinkedinError(err instanceof Error ? err.message : 'Failed to start LinkedIn login.');
    }
  }, [applyLinkedInSuccess, stopLinkedInPolling]);

  const handleConnectLinkedInToken = useCallback(
    async (accessToken: string, memberId?: string) => {
      setLinkedinError(null);
      try {
        const res = await fetch('/api/auth/linkedin/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken, memberId }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to verify LinkedIn token.');
        }
        applyLinkedInSuccess({
          sessionId: data.sessionId,
          profile: data.profile,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to connect via LinkedIn Token.';
        setLinkedinError(msg);
        throw err;
      }
    },
    [applyLinkedInSuccess]
  );

  const handleDisconnectLinkedIn = useCallback(async () => {
    stopLinkedInPolling();
    try {
      await fetch('/api/auth/linkedin/logout', {
        method: 'POST',
        headers: linkedinSessionId ? { 'X-Linkedin-Session': linkedinSessionId } : {},
      });
    } catch {
      // ignore
    }
    setLinkedinSessionId(null);
    setLinkedinProfile(null);
    setLinkedinError(null);
    setPendingLinkedinAuthUrl(null);
    setConnectors((prev) => ({ ...prev, linkedin: false }));
  }, [linkedinSessionId, stopLinkedInPolling]);

  const handleLinkedInAuthExpired = useCallback(() => {
    setLinkedinSessionId(null);
    setLinkedinProfile(null);
    setLinkedinError(
      language === 'bn'
        ? 'LinkedIn কানেকশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার LinkedIn কানেক্ট করুন।'
        : 'LinkedIn connection expired. Please reconnect LinkedIn.'
    );
  }, [language]);

  const handleSendTelegramCode = useCallback(async (phoneNumber: string) => {
    setTelegramError(null);
    setIsConnectingTelegram(true);
    try {
      const res = await fetch('/api/auth/telegram/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send Telegram verification code.');
      }
      return {
        loginToken: String(data.loginToken || ''),
        isCodeViaApp: Boolean(data.isCodeViaApp),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to send Telegram verification code.';
      setTelegramError(msg);
      throw new Error(msg);
    } finally {
      setIsConnectingTelegram(false);
    }
  }, []);

  const handleVerifyTelegramCode = useCallback(
    async (params: { loginToken: string; phoneCode?: string; password?: string }) => {
      setTelegramError(null);
      setIsConnectingTelegram(true);
      try {
        const res = await fetch('/api/auth/telegram/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to verify Telegram code.');
        }
        if (data.needsPassword) {
          setIsConnectingTelegram(false);
          return { needsPassword: true };
        }
        applyTelegramSuccess({
          sessionId: data.sessionId,
          profile: data.profile,
        });
        return {};
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to verify Telegram code.';
        setTelegramError(msg);
        setIsConnectingTelegram(false);
        throw new Error(msg);
      }
    },
    [applyTelegramSuccess]
  );

  const handleConnectTelegramBot = useCallback(async () => {
    setTelegramError(null);
    setIsConnectingTelegram(true);
    try {
      const res = await fetch('/api/auth/telegram/bot-connect', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to connect Telegram Bot.');
      }
      applyTelegramSuccess({
        sessionId: data.sessionId,
        profile: data.profile,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect Telegram Bot.';
      setTelegramError(msg);
      setIsConnectingTelegram(false);
      throw new Error(msg);
    }
  }, [applyTelegramSuccess]);

  const handleDisconnectTelegram = useCallback(async () => {
    try {
      await fetch('/api/auth/telegram/logout', {
        method: 'POST',
        headers: telegramSessionId ? { 'X-Telegram-Session': telegramSessionId } : {},
      });
    } catch {
      // Ignore network errors on logout
    }
    setTelegramSessionId(null);
    setTelegramProfile(null);
    setTelegramError(null);
    setIsConnectingTelegram(false);
    setConnectors((prev) => ({ ...prev, telegram: false }));
  }, [telegramSessionId]);

  const handleTelegramAuthExpired = useCallback(() => {
    setTelegramSessionId(null);
    setTelegramProfile(null);
    setTelegramError(
      language === 'bn'
        ? 'Telegram সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Telegram কানেক্ট করুন।'
        : 'Telegram session expired. Please reconnect Telegram.'
    );
  }, [language]);

  const toggleConnector = (key: keyof ConnectorState) => {
    setConnectors((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleAddCustomConnector = (item: Omit<CustomConnector, 'id' | 'enabled'>) => {
    setCustomConnectors((prev) => [
      ...prev,
      {
        ...item,
        id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      },
    ]);
  };

  const handleToggleCustomConnector = (id: string) => {
    setCustomConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const handleUpdateCustomConnector = (id: string, patch: Partial<CustomConnector>) => {
    setCustomConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  };

  const handleRemoveCustomConnector = (id: string) => {
    setCustomConnectors((prev) => prev.filter((c) => c.id !== id));
  };

  const handleFilesSelected = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      setAttachError(null);
      setShowAttachMenu(false);

      const files = Array.from(fileList).slice(0, 5);
      const nextAdded: ChatAttachment[] = [];
      for (const file of files) {
        try {
          const att = await fileToChatAttachment(file);
          nextAdded.push(att);
        } catch (err) {
          setAttachError(err instanceof Error ? err.message : 'Could not attach file.');
        }
      }
      if (nextAdded.length > 0) {
        setPendingAttachments((prev) => [...prev, ...nextAdded].slice(0, 5));
      }
    },
    []
  );

  const removePendingAttachment = useCallback((id: string) => {
    setPendingAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl && target.previewUrl.startsWith('blob:')) {
        // Only revoke if not yet sent into messages
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const loadDrivePickerFiles = useCallback(
    async (filter: 'all' | 'video', searchText = '') => {
      const currentToken = getAccessToken() || token;
      if (!currentToken) {
        setDrivePickerError(
          language === 'bn'
            ? 'Google Drive থেকে ফাইল আনতে প্রথমে উপরে বা Connectors ট্যাব থেকে Sign in with Google করুন।'
            : 'Please Sign in with Google first to browse and import Google Drive files.'
        );
        setDrivePickerFiles([]);
        return;
      }
      setDrivePickerLoading(true);
      setDrivePickerError(null);
      try {
        const params = new URLSearchParams({ q: searchText });
        if (filter === 'video') {
          params.set('mimePrefix', 'video/');
        }
        const res = await fetch(`/api/workspace/drive/files?${params.toString()}`, {
          headers: { Authorization: `Bearer ${currentToken}` },
        });
        const data = await res.json();
        if (res.status === 401 || data.authError) {
          handleAuthExpired();
          setDrivePickerError(data.error || 'Google session expired.');
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to load Drive files');
        setDrivePickerFiles(data.files || []);
      } catch (err) {
        setDrivePickerError(err instanceof Error ? err.message : 'Failed to load Drive files');
      } finally {
        setDrivePickerLoading(false);
      }
    },
    [token, language, handleAuthExpired]
  );

  const openDrivePickerModal = useCallback(() => {
    setShowAttachMenu(false);
    setShowDrivePickerModal(true);
    void loadDrivePickerFiles(drivePickerFilter, drivePickerSearch);
  }, [drivePickerFilter, drivePickerSearch, loadDrivePickerFiles]);

  const handleDownloadDriveFile = useCallback(
    async (file: { id: string; name: string }) => {
      const currentToken = getAccessToken() || token;
      if (!currentToken) {
        handleAuthExpired();
        return;
      }
      setDriveBusyFileId(file.id);
      setAttachError(null);
      try {
        const res = await fetch(
          `/api/workspace/drive/files/${encodeURIComponent(file.id)}/download`,
          { headers: { Authorization: `Bearer ${currentToken}` } }
        );
        if (res.status === 401) {
          handleAuthExpired();
          return;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to download Drive file');
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name || 'drive-file';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (err) {
        setAttachError(err instanceof Error ? err.message : 'Failed to download Drive file');
      } finally {
        setDriveBusyFileId(null);
      }
    },
    [token, handleAuthExpired]
  );

  const handleLoadDrivePreviewInChat = useCallback(
    async (file: { id: string; name: string }) => {
      const currentToken = getAccessToken() || token;
      if (!currentToken) {
        handleAuthExpired();
        return;
      }
      setDriveBusyFileId(file.id);
      setAttachError(null);
      try {
        const res = await fetch(
          `/api/workspace/drive/files/${encodeURIComponent(file.id)}/download?inline=1`,
          { headers: { Authorization: `Bearer ${currentToken}` } }
        );
        if (res.status === 401) {
          handleAuthExpired();
          return;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to load video stream');
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        setDriveVideoPreviewUrls((prev) => ({ ...prev, [file.id]: url }));
      } catch (err) {
        setAttachError(err instanceof Error ? err.message : 'Failed to load video preview');
      } finally {
        setDriveBusyFileId(null);
      }
    },
    [token, handleAuthExpired]
  );

  const handleImportDriveFileToChat = useCallback(
    async (file: {
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      webViewLink?: string;
    }) => {
      const currentToken = getAccessToken() || token;
      if (!currentToken) {
        handleAuthExpired();
        return;
      }

      const declaredSize = Number(file.size || 0);
      const isTooLargeForInlineChat = declaredSize > 24 * 1024 * 1024;
      setDrivePickerBusyId(file.id);
      setDriveBusyFileId(file.id);
      setAttachError(null);
      setDrivePickerError(null);

      try {
        if (!isTooLargeForInlineChat && !file.mimeType.startsWith('application/vnd.google-apps.')) {
          const res = await fetch(
            `/api/workspace/drive/files/${encodeURIComponent(file.id)}/download`,
            { headers: { Authorization: `Bearer ${currentToken}` } }
          );
          if (res.status === 401) {
            handleAuthExpired();
            return;
          }
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || 'Failed to download file from Google Drive');
          }
          const blob = await res.blob();
          if (blob.size <= 24 * 1024 * 1024) {
            const att = await blobToChatAttachment(blob, file.name, file.mimeType);
            setPendingAttachments((prev) => [...prev, att].slice(0, 5));
            setShowDrivePickerModal(false);
            setActiveTab('chat');
            return;
          }
        }

        // Larger than 24 MB (e.g. long Drive videos) or Google Docs: add directly as an interactive Drive media card in Chat!
        const importedCard: ImportedDriveFile = {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          size: file.size,
          webViewLink: file.webViewLink,
        };
        setMessages((prev) => [
          ...prev,
          {
            id: `msg_${Date.now()}_drv`,
            role: 'assistant',
            text:
              language === 'bn'
                ? `Google Drive থেকে "${file.name}" ফাইলটি চ্যাটে আনা হয়েছে। নিচের বাটন থেকে ভিডিওটি প্লে, ডাউনলোড বা সরাসরি YouTube, Facebook কিংবা LinkedIn-এ আপলোড করতে পারবেন।`
                : `Imported "${file.name}" from Google Drive. Use the controls below to preview, download, or upload it directly to YouTube, Facebook, or LinkedIn.`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            importedDriveFiles: [importedCard],
          },
        ]);
        setShowDrivePickerModal(false);
        setActiveTab('chat');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to import file from Google Drive';
        setDrivePickerError(msg);
        setAttachError(msg);
      } finally {
        setDrivePickerBusyId(null);
        setDriveBusyFileId(null);
      }
    },
    [token, language, handleAuthExpired]
  );

  const handleUploadDriveVideoToYouTube = useCallback(
    (file: { id: string; name: string; mimeType: string; size?: string }) => {
      setShowDrivePickerModal(false);
      if (!youtubeSessionId || !youtubeProfile?.hasUploadScope) {
        setActiveTab('connectors');
        setYoutubeError(
          language === 'bn'
            ? 'YouTube-এ ভিডিও আপলোড করতে প্রথমে এখানে YouTube কানেক্ট করুন।'
            : 'Please connect your YouTube channel first before uploading a Drive video.'
        );
        return;
      }

      const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'Google Drive Video';
      const action: PendingAction = {
        id: `act_${Date.now()}_drvyt`,
        type: 'youtube_upload_video',
        args: {
          title: cleanTitle,
          description: '',
          privacyStatus: 'private',
          tags: [],
          source: 'drive_video',
          driveFileId: file.id,
          driveFileName: file.name,
        },
        status: 'pending',
      };
      setActionError(null);
      setActiveModalAction(action);
    },
    [youtubeSessionId, youtubeProfile?.hasUploadScope, language]
  );

  const handleUploadDriveVideoToFacebook = useCallback(
    (file: { id: string; name: string; mimeType: string; size?: string }) => {
      setShowDrivePickerModal(false);
      if (!facebookSessionId || !facebookProfile || facebookProfile.pages.length === 0) {
        setActiveTab('connectors');
        setFacebookError(
          language === 'bn'
            ? 'Facebook পেজে ভিডিও আপলোড করতে প্রথমে এখানে আপনার Facebook পেজ কানেক্ট করুন।'
            : 'Please connect your Facebook Page first before uploading a Drive video.'
        );
        return;
      }

      const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Google Drive Video';
      const defaultPage = facebookProfile.pages[0];
      const action: PendingAction = {
        id: `act_${Date.now()}_drvfb`,
        type: 'facebook_upload_video',
        args: {
          pageId: defaultPage.id,
          pageName: defaultPage.name,
          title: cleanTitle,
          description: '',
          source: 'drive_video',
          driveFileId: file.id,
          driveFileName: file.name,
        },
        status: 'pending',
      };
      setActionError(null);
      setActiveModalAction(action);
    },
    [facebookSessionId, facebookProfile, language]
  );

  const handleUploadDriveVideoToLinkedIn = useCallback(
    (file: { id: string; name: string; mimeType: string; size?: string }) => {
      setShowDrivePickerModal(false);
      if (!linkedinSessionId || !linkedinProfile) {
        setActiveTab('connectors');
        setLinkedinError(
          language === 'bn'
            ? 'LinkedIn-এ ভিডিও আপলোড করতে প্রথমে এখানে আপনার LinkedIn অ্যাকাউন্ট কানেক্ট করুন।'
            : 'Please connect your LinkedIn account first before uploading a Drive video.'
        );
        return;
      }

      const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 140) || 'Google Drive Video';
      const action: PendingAction = {
        id: `act_${Date.now()}_drvli`,
        type: 'linkedin_upload_video',
        args: {
          title: cleanTitle,
          commentary: '',
          visibility: 'PUBLIC',
          source: 'drive_video',
          driveFileId: file.id,
          driveFileName: file.name,
        },
        status: 'pending',
      };
      setActionError(null);
      setActiveModalAction(action);
    },
    [linkedinSessionId, linkedinProfile, language]
  );

  const handleUploadDriveVideoToTelegram = useCallback(
    (file: { id: string; name: string; mimeType: string; size?: string }) => {
      setShowDrivePickerModal(false);
      if (!telegramSessionId || !telegramProfile) {
        setActiveTab('connectors');
        setTelegramError(
          language === 'bn'
            ? 'Telegram-এ ভিডিও আপলোড করতে প্রথমে এখানে আপনার Telegram অ্যাকাউন্ট কানেক্ট করুন।'
            : 'Please connect your Telegram account first before uploading a Drive video.'
        );
        return;
      }

      const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 140) || 'Google Drive Video';
      const defaultChat = telegramProfile.chats[0];
      const action: PendingAction = {
        id: `act_${Date.now()}_drvtg`,
        type: 'telegram_upload_video',
        args: {
          targetChat: defaultChat?.id || 'me',
          targetTitle: defaultChat?.title || 'Saved Messages',
          title: cleanTitle,
          caption: '',
          source: 'drive_video',
          driveFileId: file.id,
          driveFileName: file.name,
        },
        status: 'pending',
      };
      setActionError(null);
      setActiveModalAction(action);
    },
    [telegramSessionId, telegramProfile, language]
  );

  const startVoiceRecording = useCallback(async () => {
    setAttachError(null);
    setShowAttachMenu(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setAttachError(t.chat.micDenied);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const candidateTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const chosenMime = candidateTypes.find((type) =>
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported(type)
          : false
      );

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recordChunksRef.current = [];
      cancelRecordingRef.current = false;
      recordDurationRef.current = 0;
      setRecordingSeconds(0);
      setIsRecordingVoice(true);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecordingVoice(false);

        if (cancelRecordingRef.current) {
          recordChunksRef.current = [];
          return;
        }

        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: mime });
        recordChunksRef.current = [];
        if (blob.size < 100) return;

        try {
          const att = await blobToVoiceAttachment(
            blob,
            mime,
            Math.max(1, recordDurationRef.current)
          );
          setPendingAttachments((prev) => [...prev, att].slice(0, 5));
        } catch (err) {
          setAttachError(err instanceof Error ? err.message : 'Failed to process voice note.');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      recordTimerRef.current = window.setInterval(() => {
        recordDurationRef.current += 1;
        setRecordingSeconds(recordDurationRef.current);
      }, 1000);
    } catch {
      setAttachError(t.chat.micDenied);
      setIsRecordingVoice(false);
    }
  }, [t.chat.micDenied]);

  const stopVoiceRecording = useCallback((save: boolean) => {
    cancelRecordingRef.current = !save;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      setIsRecordingVoice(false);
    }
  }, []);

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const text = (textOverride ?? input).trim();
      const outgoingAttachments = textOverride ? [] : pendingAttachments;
      if ((!text && outgoingAttachments.length === 0) || isSending) return;

      const userMsg: ChatMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        text,
        attachments: outgoingAttachments.length > 0 ? outgoingAttachments : undefined,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      if (!textOverride) {
        setInput('');
        setPendingAttachments([]);
        setAttachError(null);
        setShowAttachMenu(false);
      }
      setIsSending(true);

      try {
        const currentToken = getAccessToken() || token;
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (currentToken) {
          headers.Authorization = `Bearer ${currentToken}`;
        }
        if (facebookSessionId) {
          headers['X-Facebook-Session'] = facebookSessionId;
        }
        if (youtubeSessionId) {
          headers['X-Youtube-Session'] = youtubeSessionId;
        }
        if (linkedinSessionId) {
          headers['X-Linkedin-Session'] = linkedinSessionId;
        }
        if (telegramSessionId) {
          headers['X-Telegram-Session'] = telegramSessionId;
        }

        const recentForApi = nextHistory.slice(-16);
        const tzMeta = getClientTimezoneMeta();
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            messages: recentForApi.map((m, idx) => ({
              role: m.role,
              text: m.text,
              attachments: m.attachments?.map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                size: a.size,
                kind: a.kind,
                dataBase64: idx >= recentForApi.length - 3 ? a.dataBase64 : undefined,
              })),
            })),
            connectors,
            customConnectors,
            language,
            userEmail: user?.email || undefined,
            ...tzMeta,
          }),
        });

        const rawText = await res.text();
        let data: {
          reply?: string;
          toolSteps?: ChatMessage['toolSteps'];
          pendingActions?: PendingAction[];
          sources?: ChatMessage['sources'];
          generatedVideos?: VideoStoryboard[];
          generatedAudios?: GeneratedAudioItem[];
          importedDriveFiles?: ChatMessage['importedDriveFiles'];
          skillsUpdated?: boolean;
          authError?: boolean;
          code?: string;
          error?: string;
        } = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error(
            res.ok
              ? 'Invalid response from server'
              : `Server returned status ${res.status}. Please try again.`
          );
        }

        if (res.status === 401 || data.authError) {
          handleAuthExpired();
          setMessages((prev) => [
            ...prev,
            {
              id: `msg_${Date.now()}_a`,
              role: 'assistant',
              text:
                language === 'bn'
                  ? 'Google অ্যাকাউন্টের অনুমতি পুনরায় যাচাই করা প্রয়োজন। উপরে "Sign in with Google" বাটনে ট্যাপ করে কানেক্ট করুন।'
                  : 'Your Google authorization needs to be refreshed. Please tap "Sign in with Google" to reconnect.',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          return;
        }

        if (res.status === 429 || data.code === 'QUOTA_EXCEEDED') {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg_${Date.now()}_err`,
              role: 'assistant',
              text:
                language === 'bn'
                  ? 'Gemini API-এর ফ্রি কোটা বা রেট লিমিট শেষ হয়ে গেছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন, অথবা Settings > Secrets প্যানেল থেকে বিলিং-চালু API কী সেট করুন।'
                  : 'Gemini API quota or rate limit was reached. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              error: data.error || 'Quota exceeded',
            },
          ]);
          return;
        }

        if (res.status === 503 || data.code === 'MODEL_UNAVAILABLE') {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg_${Date.now()}_err`,
              role: 'assistant',
              text:
                language === 'bn'
                  ? 'AI সার্ভারে এখন অতিরিক্ত চাপ থাকায় সাময়িকভাবে উত্তর দেওয়া যায়নি। কয়েক সেকেন্ড পর আবার মেসেজ পাঠান।'
                  : 'The AI model is experiencing temporary high demand. Please retry in a few seconds.',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              error: data.error || 'Model temporarily unavailable',
            },
          ]);
          return;
        }

        if (!res.ok) {
          throw new Error(data.error || 'Failed to get response');
        }

        const pendingActions: PendingAction[] = Array.isArray(data.pendingActions)
          ? data.pendingActions
          : [];

        const latestAudio =
          outgoingAttachments.find((a) => a.kind === 'audio') ||
          [...nextHistory]
            .reverse()
            .flatMap((m) => m.attachments || [])
            .find((a) => a.kind === 'audio');

        const rawAudios: GeneratedAudioItem[] = Array.isArray(data.generatedAudios)
          ? data.generatedAudios
          : [];

        let ttsFallbackAudio: {
          previewUrl: string;
          name: string;
          mimeType: string;
          durationSec: number;
          dataBase64: string;
        } | null = null;
        if (!latestAudio && rawAudios.length > 0 && rawAudios[0].audioBase64) {
          const aud0 = rawAudios[0];
          const cleanB64 = aud0.audioBase64.replace(/\s+/g, '');
          const bin = atob(cleanB64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const wavBlob = new Blob([bytes], { type: aud0.mimeType || 'audio/wav' });
          const safeTitle = (aud0.title || 'voiceover')
            .replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')
            .slice(0, 40);
          ttsFallbackAudio = {
            previewUrl: URL.createObjectURL(wavBlob),
            name: `${safeTitle || 'voiceover'}.wav`,
            mimeType: aud0.mimeType || 'audio/wav',
            durationSec: aud0.durationSec,
            dataBase64: cleanB64,
          };
        }

        const effectiveAudio = latestAudio?.previewUrl
          ? latestAudio
          : ttsFallbackAudio;

        const rawVideos: VideoStoryboard[] = Array.isArray(data.generatedVideos)
          ? data.generatedVideos
          : [];

        const syncedVideos: VideoStoryboard[] = rawVideos.map((vid) => {
          if (!effectiveAudio || !effectiveAudio.previewUrl) return vid;
          const dur = effectiveAudio.durationSec;
          return {
            ...vid,
            scenes: dur && dur > 1.5 ? syncScenesToDuration(vid.scenes, dur) : vid.scenes,
            audioUrl: effectiveAudio.previewUrl,
            audioName: effectiveAudio.name,
            audioMimeType: effectiveAudio.mimeType,
            audioDurationSec: dur,
            audioDataBase64: effectiveAudio.dataBase64,
          };
        });

        const assistantMsg: ChatMessage = {
          id: `msg_${Date.now()}_a`,
          role: 'assistant',
          text: data.reply || '',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          toolSteps: Array.isArray(data.toolSteps) ? data.toolSteps : undefined,
          pendingActions: pendingActions.length > 0 ? pendingActions : undefined,
          sources: Array.isArray(data.sources) && data.sources.length > 0 ? data.sources : undefined,
          generatedVideos: syncedVideos.length > 0 ? syncedVideos : undefined,
          generatedAudios: rawAudios.length > 0 ? rawAudios : undefined,
          importedDriveFiles:
            Array.isArray(data.importedDriveFiles) && data.importedDriveFiles.length > 0
              ? data.importedDriveFiles
              : undefined,
        };

        if (assistantMsg.generatedVideos && assistantMsg.generatedVideos.length > 0) {
          setStoryboard(assistantMsg.generatedVideos[0]);
        }

        if (data.skillsUpdated) {
          void fetchSkills();
        }

        setMessages((prev) => [...prev, assistantMsg]);

        if (pendingActions.length > 0) {
          setActionError(null);
          setActiveModalAction(pendingActions[0]);
        }
      } catch (err) {
        const errText = err instanceof Error ? err.message : 'Something went wrong';
        setMessages((prev) => [
          ...prev,
          {
            id: `msg_${Date.now()}_err`,
            role: 'assistant',
            text:
              language === 'bn'
                ? `দুঃখিত, একটি সমস্যা হয়েছে: ${errText}`
                : `Sorry, an error occurred: ${errText}`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            error: errText,
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [
      input,
      isSending,
      messages,
      token,
      facebookSessionId,
      youtubeSessionId,
      linkedinSessionId,
      telegramSessionId,
      connectors,
      customConnectors,
      language,
      user,
      handleAuthExpired,
      getClientTimezoneMeta,
      fetchSkills,
    ]
  );

  const handleConfirmPendingAction = async (
    actionId: string,
    editedArgs:
      | PendingGmailSendArgs
      | PendingDriveCreateArgs
      | PendingFacebookPostArgs
      | PendingFacebookUploadArgs
      | PendingFacebookUpdatePageInfoArgs
      | PendingFacebookUpdatePhotoArgs
      | PendingFacebookManagePostArgs
      | PendingLinkedinPostArgs
      | PendingLinkedinUploadArgs
      | PendingTelegramPostArgs
      | PendingTelegramUploadArgs
      | PendingTelegramReactArgs
      | PendingTelegramCommentArgs
      | PendingTelegramForwardArgs
      | PendingTelegramManageArgs
      | PendingCustomWebhookArgs
      | PendingYoutubeUploadArgs
      | PendingScheduleCreateArgs
      | PendingScheduleManageArgs
  ) => {
    if (!activeModalAction) return;
    setIsExecutingAction(true);
    setActionError(null);

    try {
      let resultSummary = '';

      if (activeModalAction.type === 'gmail_send_email') {
        const currentToken = getAccessToken() || token;
        if (!currentToken) {
          setActionError(
            language === 'bn'
              ? 'কনফার্ম করার আগে Google দিয়ে সাইন ইন করুন।'
              : 'Please sign in with Google before confirming.'
          );
          setIsExecutingAction(false);
          return;
        }
        const emailArgs = editedArgs as PendingGmailSendArgs;
        const res = await fetch('/api/workspace/gmail/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${currentToken}`,
          },
          body: JSON.stringify(emailArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.authError) {
          handleAuthExpired();
          setActionError(data.error || 'Authentication expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to send email');

        resultSummary =
          language === 'bn'
            ? `${emailArgs.to} ঠিকানায় ইমেইল সফলভাবে পাঠানো হয়েছে${data.attachedFile ? ` (অ্যাটাচমেন্ট: ${data.attachedFile})` : ''}।`
            : `Email sent successfully to ${emailArgs.to}${data.attachedFile ? ` (Attachment: ${data.attachedFile})` : ''}.`;
      } else if (activeModalAction.type === 'drive_create_file') {
        const currentToken = getAccessToken() || token;
        if (!currentToken) {
          setActionError(
            language === 'bn'
              ? 'কনফার্ম করার আগে Google দিয়ে সাইন ইন করুন।'
              : 'Please sign in with Google before confirming.'
          );
          setIsExecutingAction(false);
          return;
        }
        const driveArgs = editedArgs as PendingDriveCreateArgs;
        const res = await fetch('/api/workspace/drive/files', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${currentToken}`,
          },
          body: JSON.stringify(driveArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.authError) {
          handleAuthExpired();
          setActionError(data.error || 'Authentication expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to create Drive file');

        resultSummary =
          language === 'bn'
            ? `Google Drive-এ "${data.file?.name || driveArgs.name}" ফাইলটি সফলভাবে সেভ হয়েছে।`
            : `Saved "${data.file?.name || driveArgs.name}" to your Google Drive.`;
      } else if (activeModalAction.type === 'facebook_publish_post') {
        const fbArgs = editedArgs as PendingFacebookPostArgs;
        const res = await fetch('/api/workspace/facebook/post', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(facebookSessionId ? { 'X-Facebook-Session': facebookSessionId } : {}),
          },
          body: JSON.stringify(fbArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.facebookAuthError) {
          handleFacebookAuthExpired();
          setActionError(data.error || 'Facebook authorization expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to publish Facebook post');

        resultSummary =
          language === 'bn'
            ? `Facebook পেজ "${data.pageName || fbArgs.pageName}"-এ পোস্ট প্রকাশিত হয়েছে।`
            : `Published post to Facebook Page "${data.pageName || fbArgs.pageName}".`;
      } else if (activeModalAction.type === 'facebook_update_page_info') {
        const fbInfoArgs = editedArgs as PendingFacebookUpdatePageInfoArgs;
        const res = await fetch('/api/workspace/facebook/update-page-info', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(facebookSessionId ? { 'X-Facebook-Session': facebookSessionId } : {}),
          },
          body: JSON.stringify(fbInfoArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.facebookAuthError) {
          handleFacebookAuthExpired();
          setActionError(data.error || 'Facebook authorization expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to update Facebook Page info');

        const updatedFieldsText = Array.isArray(data.updatedFields)
          ? data.updatedFields.join(', ')
          : '';
        resultSummary =
          language === 'bn'
            ? `Facebook পেজ "${data.pageName || fbInfoArgs.pageName}"-এর তথ্য সফলভাবে আপডেট হয়েছে${
                updatedFieldsText ? ` (${updatedFieldsText})` : ''
              }।`
            : `Updated Facebook Page "${data.pageName || fbInfoArgs.pageName}"${
                updatedFieldsText ? ` (${updatedFieldsText})` : ''
              }.`;
      } else if (activeModalAction.type === 'facebook_update_page_photo') {
        if (!facebookSessionId || !facebookProfile || facebookProfile.pages.length === 0) {
          setActionError(
            language === 'bn'
              ? 'Facebook পেজ কানেক্ট করা নেই। Connectors ট্যাব থেকে Facebook কানেক্ট করুন।'
              : 'Facebook Page is not connected. Please connect Facebook from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const fbPhotoArgs = editedArgs as PendingFacebookUpdatePhotoArgs;
        let imageBase64: string | undefined;
        let mimeType: string | undefined;
        let filename: string | undefined;

        if (fbPhotoArgs.source === 'attached_image') {
          const attachedImg = [...messages]
            .reverse()
            .flatMap((m) => m.attachments || [])
            .find((a) => a.kind === 'image' && a.dataBase64);
          if (!attachedImg) {
            throw new Error(
              language === 'bn'
                ? 'চ্যাটে কোনো ছবি সংযুক্ত পাওয়া যায়নি। প্রথমে ছবিটি আপলোড করে আবার চেষ্টা করুন।'
                : 'No attached image found in chat. Please attach a photo first.'
            );
          }
          imageBase64 = attachedImg.dataBase64;
          mimeType = attachedImg.mimeType;
          filename = attachedImg.name;
        }

        const currentToken = getAccessToken() || token;
        if (fbPhotoArgs.source === 'drive_image' && !currentToken) {
          setActionError(
            language === 'bn'
              ? 'Google Drive থেকে ছবি আনতে প্রথমে Sign in with Google করুন।'
              : 'Please Sign in with Google first to use a Drive photo.'
          );
          setIsExecutingAction(false);
          return;
        }

        const res = await fetch('/api/workspace/facebook/update-page-photo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Facebook-Session': facebookSessionId,
            ...(fbPhotoArgs.source === 'drive_image' && currentToken
              ? { Authorization: `Bearer ${currentToken}` }
              : {}),
          },
          body: JSON.stringify({
            pageId: fbPhotoArgs.pageId,
            photoType: fbPhotoArgs.photoType,
            imageBase64,
            mimeType,
            filename,
            driveFileId:
              fbPhotoArgs.source === 'drive_image' ? fbPhotoArgs.driveFileId : undefined,
            remoteImageUrl:
              fbPhotoArgs.source === 'remote_url' ? fbPhotoArgs.remoteImageUrl : undefined,
          }),
        });
        const data = await res.json();
        if (res.status === 401 && data.authError) {
          handleAuthExpired();
          setActionError(data.error || 'Google Drive session expired');
          setIsExecutingAction(false);
          return;
        }
        if (res.status === 401 || data.facebookAuthError) {
          handleFacebookAuthExpired();
          setActionError(data.error || 'Facebook authorization expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to update Facebook Page photo');

        const photoKindLabel =
          fbPhotoArgs.photoType === 'cover'
            ? language === 'bn'
              ? 'কভার ফটো'
              : 'cover photo'
            : language === 'bn'
            ? 'প্রোফাইল ফটো'
            : 'profile photo';
        resultSummary =
          language === 'bn'
            ? `Facebook পেজ "${data.pageName || fbPhotoArgs.pageName}"-এর ${photoKindLabel} সফলভাবে পরিবর্তন হয়েছে।`
            : `Updated ${photoKindLabel} for Facebook Page "${data.pageName || fbPhotoArgs.pageName}".`;
      } else if (activeModalAction.type === 'facebook_manage_post') {
        const fbPostArgs = editedArgs as PendingFacebookManagePostArgs;
        const res = await fetch('/api/workspace/facebook/manage-post', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(facebookSessionId ? { 'X-Facebook-Session': facebookSessionId } : {}),
          },
          body: JSON.stringify(fbPostArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.facebookAuthError) {
          handleFacebookAuthExpired();
          setActionError(data.error || 'Facebook authorization expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to manage Facebook post');

        resultSummary =
          language === 'bn'
            ? `Facebook পেজ "${data.pageName || fbPostArgs.pageName}"-এর পোস্ট (${fbPostArgs.operation}) সফলভাবে সম্পন্ন হয়েছে।`
            : `Completed Facebook post ${fbPostArgs.operation} on "${data.pageName || fbPostArgs.pageName}".`;
      } else if (activeModalAction.type === 'facebook_upload_video') {
        if (!facebookSessionId || !facebookProfile || facebookProfile.pages.length === 0) {
          setActionError(
            language === 'bn'
              ? 'Facebook পেজ কানেক্ট করা নেই। Connectors ট্যাব থেকে Facebook কানেক্ট করুন।'
              : 'Facebook Page is not connected. Please connect Facebook from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }

        const fbVidArgs = editedArgs as PendingFacebookUploadArgs;
        let data: {
          url?: string;
          pageName?: string;
          error?: string;
          authError?: boolean;
          facebookAuthError?: boolean;
        };

        if (fbVidArgs.source === 'drive_video' && fbVidArgs.driveFileId) {
          const currentToken = getAccessToken() || token;
          if (!currentToken) {
            setActionError(
              language === 'bn'
                ? 'Google Drive থেকে ভিডিও আনতে প্রথমে Sign in with Google করুন।'
                : 'Please Sign in with Google first to transfer the Drive video.'
            );
            setIsExecutingAction(false);
            return;
          }
          const res = await fetch('/api/workspace/facebook/upload-from-drive', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${currentToken}`,
              'X-Facebook-Session': facebookSessionId,
            },
            body: JSON.stringify({
              driveFileId: fbVidArgs.driveFileId,
              pageId: fbVidArgs.pageId,
              title: fbVidArgs.title || fbVidArgs.driveFileName || 'Google Drive Video',
              description: fbVidArgs.description || '',
            }),
          });
          data = await res.json();
          if (res.status === 401 && data.authError) {
            handleAuthExpired();
            setActionError(data.error || 'Google Drive session expired');
            setIsExecutingAction(false);
            return;
          }
          if (res.status === 401 || data.facebookAuthError) {
            handleFacebookAuthExpired();
            setActionError(data.error || 'Facebook authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload Drive video to Facebook');
        } else if (fbVidArgs.source === 'remote_url' && fbVidArgs.remoteVideoUrl) {
          const res = await fetch('/api/workspace/facebook/upload-from-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Facebook-Session': facebookSessionId,
            },
            body: JSON.stringify({
              remoteVideoUrl: fbVidArgs.remoteVideoUrl,
              pageId: fbVidArgs.pageId,
              title: fbVidArgs.title || storyboard.title,
              description: fbVidArgs.description || '',
            }),
          });
          data = await res.json();
          if (res.status === 401 || data.facebookAuthError) {
            handleFacebookAuthExpired();
            setActionError(data.error || 'Facebook authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload remote video to Facebook');
        } else {
          let videoBlob: Blob | null = null;
          if (fbVidArgs.source === 'attached_video') {
            const attachedVideo = [...messages]
              .reverse()
              .flatMap((m) => m.attachments || [])
              .find((a) => a.kind === 'video' && a.dataBase64);
            if (attachedVideo) {
              videoBlob = base64ToBlob(attachedVideo.dataBase64, attachedVideo.mimeType);
            }
          }
          if (!videoBlob) {
            videoBlob = await exportStoryboardToMp4(storyboard, () => {});
          }

          const res = await fetch('/api/workspace/facebook/upload-video', {
            method: 'POST',
            headers: {
              'Content-Type': videoBlob.type || 'video/mp4',
              'X-Facebook-Session': facebookSessionId,
              'X-Fb-Page-Id': encodeURIComponent(fbVidArgs.pageId || ''),
              'X-Fb-Title': encodeURIComponent(fbVidArgs.title || storyboard.title),
              'X-Fb-Description': encodeURIComponent(fbVidArgs.description || ''),
            },
            body: videoBlob,
          });
          data = await res.json();
          if (res.status === 401 || data.facebookAuthError) {
            handleFacebookAuthExpired();
            setActionError(data.error || 'Facebook authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload video to Facebook');
        }

        const finalPageName = data.pageName || fbVidArgs.pageName || 'Facebook Page';
        resultSummary =
          language === 'bn'
            ? `Facebook পেজ "${finalPageName}"-এ ভিডিও সফলভাবে আপলোড হয়েছে: ${data.url}`
            : `Uploaded video to Facebook Page "${finalPageName}": ${data.url}`;
      } else if (activeModalAction.type === 'youtube_upload_video') {
        if (!youtubeSessionId || !youtubeProfile?.hasUploadScope) {
          setActionError(
            language === 'bn'
              ? 'YouTube অ্যাকাউন্ট কানেক্ট করা নেই। Connectors ট্যাব থেকে YouTube কানেক্ট করুন।'
              : 'YouTube is not connected with upload permission. Please connect YouTube from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }

        const ytArgs = editedArgs as PendingYoutubeUploadArgs;
        let data: {
          url?: string;
          error?: string;
          authError?: boolean;
          youtubeAuthError?: boolean;
        };

        if (ytArgs.source === 'drive_video' && ytArgs.driveFileId) {
          const currentToken = getAccessToken() || token;
          if (!currentToken) {
            setActionError(
              language === 'bn'
                ? 'Google Drive থেকে ভিডিও আনতে প্রথমে Sign in with Google করুন।'
                : 'Please Sign in with Google first to transfer the Drive video.'
            );
            setIsExecutingAction(false);
            return;
          }
          const res = await fetch('/api/workspace/youtube/upload-from-drive', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${currentToken}`,
              'X-Youtube-Session': youtubeSessionId,
            },
            body: JSON.stringify({
              driveFileId: ytArgs.driveFileId,
              title: ytArgs.title || ytArgs.driveFileName || 'Google Drive Video',
              description: ytArgs.description || '',
              privacyStatus: ytArgs.privacyStatus,
              tags: ytArgs.tags || [],
            }),
          });
          data = await res.json();
          if (res.status === 401 && data.authError) {
            handleAuthExpired();
            setActionError(data.error || 'Google Drive session expired');
            setIsExecutingAction(false);
            return;
          }
          if (res.status === 401 || data.youtubeAuthError) {
            handleYoutubeAuthExpired();
            setActionError(data.error || 'YouTube authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload Drive video to YouTube');
        } else if (ytArgs.source === 'remote_url' && ytArgs.remoteVideoUrl) {
          const res = await fetch('/api/workspace/youtube/upload-from-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Youtube-Session': youtubeSessionId,
            },
            body: JSON.stringify({
              remoteVideoUrl: ytArgs.remoteVideoUrl,
              title: ytArgs.title || storyboard.title,
              description: ytArgs.description || '',
              privacyStatus: ytArgs.privacyStatus,
              tags: ytArgs.tags || [],
            }),
          });
          data = await res.json();
          if (res.status === 401 || data.youtubeAuthError) {
            handleYoutubeAuthExpired();
            setActionError(data.error || 'YouTube authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload remote video to YouTube');
        } else {
          let videoBlob: Blob | null = null;
          if (ytArgs.source === 'attached_video') {
            const attachedVideo = [...messages]
              .reverse()
              .flatMap((m) => m.attachments || [])
              .find((a) => a.kind === 'video' && a.dataBase64);
            if (attachedVideo) {
              videoBlob = base64ToBlob(attachedVideo.dataBase64, attachedVideo.mimeType);
            }
          }
          if (!videoBlob) {
            videoBlob = await exportStoryboardToMp4(storyboard, () => {});
          }

          const res = await fetch('/api/workspace/youtube/upload', {
            method: 'POST',
            headers: {
              'Content-Type': videoBlob.type || 'video/mp4',
              'X-Youtube-Session': youtubeSessionId,
              'X-Yt-Title': encodeURIComponent(ytArgs.title || storyboard.title),
              'X-Yt-Description': encodeURIComponent(ytArgs.description || ''),
              'X-Yt-Privacy': ytArgs.privacyStatus,
              'X-Yt-Tags': encodeURIComponent((ytArgs.tags || []).join(',')),
            },
            body: videoBlob,
          });
          data = await res.json();
          if (res.status === 401 || data.youtubeAuthError) {
            handleYoutubeAuthExpired();
            setActionError(data.error || 'YouTube authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload video to YouTube');
        }

        resultSummary =
          language === 'bn'
            ? `YouTube-এ ভিডিও সফলভাবে আপলোড হয়েছে: ${data.url}`
            : `Uploaded video to YouTube: ${data.url}`;
      } else if (activeModalAction.type === 'linkedin_publish_post') {
        if (!linkedinSessionId || !linkedinProfile) {
          setActionError(
            language === 'bn'
              ? 'LinkedIn অ্যাকাউন্ট কানেক্ট করা নেই। Connectors ট্যাব থেকে LinkedIn কানেক্ট করুন।'
              : 'LinkedIn account is not connected. Please connect LinkedIn from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }

        const liArgs = editedArgs as PendingLinkedinPostArgs;
        const res = await fetch('/api/workspace/linkedin/post', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Linkedin-Session': linkedinSessionId,
          },
          body: JSON.stringify(liArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.linkedinAuthError) {
          handleLinkedInAuthExpired();
          setActionError(data.error || 'LinkedIn authorization expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to publish LinkedIn post');

        resultSummary =
          language === 'bn'
            ? `LinkedIn-এ পোস্ট সফলভাবে প্রকাশিত হয়েছে${data.url ? `: ${data.url}` : '।'}`
            : `Published post to LinkedIn${data.url ? `: ${data.url}` : '.'}`;
      } else if (activeModalAction.type === 'linkedin_upload_video') {
        if (!linkedinSessionId || !linkedinProfile) {
          setActionError(
            language === 'bn'
              ? 'LinkedIn অ্যাকাউন্ট কানেক্ট করা নেই। Connectors ট্যাব থেকে LinkedIn কানেক্ট করুন।'
              : 'LinkedIn account is not connected. Please connect LinkedIn from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }

        const liVidArgs = editedArgs as PendingLinkedinUploadArgs;
        let data: {
          url?: string;
          error?: string;
          authError?: boolean;
          linkedinAuthError?: boolean;
        };

        if (liVidArgs.source === 'drive_video' && liVidArgs.driveFileId) {
          const currentToken = getAccessToken() || token;
          if (!currentToken) {
            setActionError(
              language === 'bn'
                ? 'Google Drive থেকে ভিডিও আনতে প্রথমে Sign in with Google করুন।'
                : 'Please Sign in with Google first to transfer the Drive video.'
            );
            setIsExecutingAction(false);
            return;
          }
          const res = await fetch('/api/workspace/linkedin/upload-from-drive', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${currentToken}`,
              'X-Linkedin-Session': linkedinSessionId,
            },
            body: JSON.stringify({
              driveFileId: liVidArgs.driveFileId,
              title: liVidArgs.title || liVidArgs.driveFileName || 'Google Drive Video',
              commentary: liVidArgs.commentary || '',
              visibility: liVidArgs.visibility || 'PUBLIC',
            }),
          });
          data = await res.json();
          if (res.status === 401 && data.authError) {
            handleAuthExpired();
            setActionError(data.error || 'Google Drive session expired');
            setIsExecutingAction(false);
            return;
          }
          if (res.status === 401 || data.linkedinAuthError) {
            handleLinkedInAuthExpired();
            setActionError(data.error || 'LinkedIn authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload Drive video to LinkedIn');
        } else if (liVidArgs.source === 'remote_url' && liVidArgs.remoteVideoUrl) {
          const res = await fetch('/api/workspace/linkedin/upload-from-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Linkedin-Session': linkedinSessionId,
            },
            body: JSON.stringify({
              remoteVideoUrl: liVidArgs.remoteVideoUrl,
              title: liVidArgs.title || storyboard.title,
              commentary: liVidArgs.commentary || '',
              visibility: liVidArgs.visibility || 'PUBLIC',
            }),
          });
          data = await res.json();
          if (res.status === 401 || data.linkedinAuthError) {
            handleLinkedInAuthExpired();
            setActionError(data.error || 'LinkedIn authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload remote video to LinkedIn');
        } else {
          let videoBlob: Blob | null = null;
          if (liVidArgs.source === 'attached_video') {
            const attachedVideo = [...messages]
              .reverse()
              .flatMap((m) => m.attachments || [])
              .find((a) => a.kind === 'video' && a.dataBase64);
            if (attachedVideo) {
              videoBlob = base64ToBlob(attachedVideo.dataBase64, attachedVideo.mimeType);
            }
          }
          if (!videoBlob) {
            videoBlob = await exportStoryboardToMp4(storyboard, () => {});
          }

          const res = await fetch('/api/workspace/linkedin/upload-video', {
            method: 'POST',
            headers: {
              'Content-Type': videoBlob.type || 'video/mp4',
              'X-Linkedin-Session': linkedinSessionId,
              'X-Li-Title': encodeURIComponent(liVidArgs.title || storyboard.title),
              'X-Li-Commentary': encodeURIComponent(liVidArgs.commentary || ''),
              'X-Li-Visibility': liVidArgs.visibility || 'PUBLIC',
            },
            body: videoBlob,
          });
          data = await res.json();
          if (res.status === 401 || data.linkedinAuthError) {
            handleLinkedInAuthExpired();
            setActionError(data.error || 'LinkedIn authorization expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload video to LinkedIn');
        }

        resultSummary =
          language === 'bn'
            ? `LinkedIn-এ ভিডিও সফলভাবে আপলোড ও পোস্ট হয়েছে: ${data.url}`
            : `Uploaded and posted video to LinkedIn: ${data.url}`;
      } else if (activeModalAction.type === 'telegram_publish_post') {
        if (!telegramSessionId || !telegramProfile) {
          setActionError(
            language === 'bn'
              ? 'Telegram কানেক্ট করা নেই। Connectors ট্যাব থেকে Telegram কানেক্ট করুন।'
              : 'Telegram is not connected. Please connect Telegram from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const tgArgs = editedArgs as PendingTelegramPostArgs;
        const res = await fetch('/api/workspace/telegram/post', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Session': telegramSessionId,
          },
          body: JSON.stringify({
            targetChat: tgArgs.targetChat,
            text: tgArgs.text,
            replyToMessageId: tgArgs.replyToMessageId,
          }),
        });
        const data = await res.json();
        if (res.status === 401 || data.telegramAuthError) {
          handleTelegramAuthExpired();
          setActionError(data.error || 'Telegram session expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to publish Telegram post');

        resultSummary =
          language === 'bn'
            ? `Telegram (${tgArgs.targetTitle || tgArgs.targetChat})-এ পোস্ট পাঠানো হয়েছে${data.url ? `: ${data.url}` : '।'}`
            : `Published post to Telegram (${tgArgs.targetTitle || tgArgs.targetChat})${data.url ? `: ${data.url}` : '.'}`;
      } else if (activeModalAction.type === 'telegram_upload_video') {
        if (!telegramSessionId || !telegramProfile) {
          setActionError(
            language === 'bn'
              ? 'Telegram কানেক্ট করা নেই। Connectors ট্যাব থেকে Telegram কানেক্ট করুন।'
              : 'Telegram is not connected. Please connect Telegram from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const tgVidArgs = editedArgs as PendingTelegramUploadArgs;
        let data: {
          url?: string;
          error?: string;
          authError?: boolean;
          telegramAuthError?: boolean;
        };

        if (tgVidArgs.source === 'drive_video' && tgVidArgs.driveFileId) {
          const currentToken = getAccessToken() || token;
          if (!currentToken) {
            setActionError(
              language === 'bn'
                ? 'Google Drive থেকে ভিডিও আনতে প্রথমে Sign in with Google করুন।'
                : 'Please Sign in with Google first to transfer the Drive video.'
            );
            setIsExecutingAction(false);
            return;
          }
          const res = await fetch('/api/workspace/telegram/upload-from-drive', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${currentToken}`,
              'X-Telegram-Session': telegramSessionId,
            },
            body: JSON.stringify({
              driveFileId: tgVidArgs.driveFileId,
              targetChat: tgVidArgs.targetChat,
              title: tgVidArgs.title || tgVidArgs.driveFileName || 'Google Drive Video',
              caption: tgVidArgs.caption || '',
            }),
          });
          data = await res.json();
          if (res.status === 401 && data.authError) {
            handleAuthExpired();
            setActionError(data.error || 'Google Drive session expired');
            setIsExecutingAction(false);
            return;
          }
          if (res.status === 401 || data.telegramAuthError) {
            handleTelegramAuthExpired();
            setActionError(data.error || 'Telegram session expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload Drive video to Telegram');
        } else if (tgVidArgs.source === 'remote_url' && tgVidArgs.remoteVideoUrl) {
          const res = await fetch('/api/workspace/telegram/upload-from-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Telegram-Session': telegramSessionId,
            },
            body: JSON.stringify({
              remoteVideoUrl: tgVidArgs.remoteVideoUrl,
              targetChat: tgVidArgs.targetChat,
              title: tgVidArgs.title || storyboard.title,
              caption: tgVidArgs.caption || '',
            }),
          });
          data = await res.json();
          if (res.status === 401 || data.telegramAuthError) {
            handleTelegramAuthExpired();
            setActionError(data.error || 'Telegram session expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload remote video to Telegram');
        } else {
          let videoBlob: Blob | null = null;
          let uploadFilename = `${(tgVidArgs.title || storyboard.title || 'video').replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')}.mp4`;
          if (tgVidArgs.source === 'attached_video') {
            const attachedVideo = [...messages]
              .reverse()
              .flatMap((m) => m.attachments || [])
              .find((a) => a.kind === 'video' && a.dataBase64);
            if (attachedVideo) {
              videoBlob = base64ToBlob(attachedVideo.dataBase64, attachedVideo.mimeType);
              if (attachedVideo.name) uploadFilename = attachedVideo.name;
            }
          }
          if (!videoBlob) {
            videoBlob = await exportStoryboardToMp4(storyboard, () => {});
          }

          const res = await fetch('/api/workspace/telegram/upload-video', {
            method: 'POST',
            headers: {
              'Content-Type': videoBlob.type || 'video/mp4',
              'X-Telegram-Session': telegramSessionId,
              'X-Tg-Target-Chat': encodeURIComponent(tgVidArgs.targetChat || ''),
              'X-Tg-Caption': encodeURIComponent(tgVidArgs.caption || tgVidArgs.title || ''),
              'X-Tg-Filename': encodeURIComponent(uploadFilename),
            },
            body: videoBlob,
          });
          data = await res.json();
          if (res.status === 401 || data.telegramAuthError) {
            handleTelegramAuthExpired();
            setActionError(data.error || 'Telegram session expired');
            setIsExecutingAction(false);
            return;
          }
          if (!res.ok) throw new Error(data.error || 'Failed to upload video to Telegram');
        }

        resultSummary =
          language === 'bn'
            ? `Telegram (${tgVidArgs.targetTitle || tgVidArgs.targetChat})-এ ভিডিও সফলভাবে আপলোড হয়েছে${data.url ? `: ${data.url}` : '।'}`
            : `Uploaded video to Telegram (${tgVidArgs.targetTitle || tgVidArgs.targetChat})${data.url ? `: ${data.url}` : '.'}`;
      } else if (activeModalAction.type === 'telegram_react_post') {
        if (!telegramSessionId || !telegramProfile) {
          setActionError(
            language === 'bn'
              ? 'Telegram কানেক্ট করা নেই। Connectors ট্যাব থেকে Telegram কানেক্ট করুন।'
              : 'Telegram is not connected. Please connect Telegram from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const reactArgs = editedArgs as PendingTelegramReactArgs;
        const res = await fetch('/api/workspace/telegram/react', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Session': telegramSessionId,
          },
          body: JSON.stringify(reactArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.telegramAuthError) {
          handleTelegramAuthExpired();
          setActionError(data.error || 'Telegram session expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to react to Telegram post');

        resultSummary =
          language === 'bn'
            ? `Telegram পোস্টে ${reactArgs.emoji} রিয়্যাকশন দেওয়া হয়েছে (${reactArgs.target})।`
            : `Reacted with ${reactArgs.emoji} to Telegram post (${reactArgs.target}).`;
      } else if (activeModalAction.type === 'telegram_comment_post') {
        if (!telegramSessionId || !telegramProfile) {
          setActionError(
            language === 'bn'
              ? 'Telegram কানেক্ট করা নেই। Connectors ট্যাব থেকে Telegram কানেক্ট করুন।'
              : 'Telegram is not connected. Please connect Telegram from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const commentArgs = editedArgs as PendingTelegramCommentArgs;
        const res = await fetch('/api/workspace/telegram/comment', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Session': telegramSessionId,
          },
          body: JSON.stringify(commentArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.telegramAuthError) {
          handleTelegramAuthExpired();
          setActionError(data.error || 'Telegram session expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to comment on Telegram post');

        resultSummary =
          language === 'bn'
            ? `Telegram পোস্টে কমেন্ট পাঠানো হয়েছে${data.url ? `: ${data.url}` : '।'}`
            : `Posted comment on Telegram post${data.url ? `: ${data.url}` : '.'}`;
      } else if (activeModalAction.type === 'telegram_forward_post') {
        if (!telegramSessionId || !telegramProfile) {
          setActionError(
            language === 'bn'
              ? 'Telegram কানেক্ট করা নেই। Connectors ট্যাব থেকে Telegram কানেক্ট করুন।'
              : 'Telegram is not connected. Please connect Telegram from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const fwdArgs = editedArgs as PendingTelegramForwardArgs;
        const res = await fetch('/api/workspace/telegram/forward', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Session': telegramSessionId,
          },
          body: JSON.stringify(fwdArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.telegramAuthError) {
          handleTelegramAuthExpired();
          setActionError(data.error || 'Telegram session expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to forward Telegram post');

        resultSummary =
          language === 'bn'
            ? `Telegram পোস্টটি "${fwdArgs.toTarget}"-এ ফরওয়ার্ড/শেয়ার করা হয়েছে${data.url ? `: ${data.url}` : '।'}`
            : `Forwarded Telegram post to "${fwdArgs.toTarget}"${data.url ? `: ${data.url}` : '.'}`;
      } else if (activeModalAction.type === 'telegram_manage_message') {
        if (!telegramSessionId || !telegramProfile) {
          setActionError(
            language === 'bn'
              ? 'Telegram কানেক্ট করা নেই। Connectors ট্যাব থেকে Telegram কানেক্ট করুন।'
              : 'Telegram is not connected. Please connect Telegram from the Connectors tab.'
          );
          setIsExecutingAction(false);
          return;
        }
        const mgArgs = editedArgs as PendingTelegramManageArgs;
        const res = await fetch('/api/workspace/telegram/manage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Session': telegramSessionId,
          },
          body: JSON.stringify(mgArgs),
        });
        const data = await res.json();
        if (res.status === 401 || data.telegramAuthError) {
          handleTelegramAuthExpired();
          setActionError(data.error || 'Telegram session expired');
          setIsExecutingAction(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to manage Telegram message');

        resultSummary =
          language === 'bn'
            ? `Telegram মেসেজ #${mgArgs.messageId} (${mgArgs.operation}) সম্পন্ন হয়েছে।`
            : `Telegram message #${mgArgs.messageId} (${mgArgs.operation}) completed.`;
      } else if (activeModalAction.type === 'schedule_create_task') {
        const scArgs = editedArgs as PendingScheduleCreateArgs;
        const tz = getClientTimezoneMeta();
        const res = await fetch('/api/schedules', {
          method: 'POST',
          headers: buildScheduleAuthHeaders(),
          body: JSON.stringify({
            title: scArgs.title,
            taskPrompt: scArgs.taskPrompt,
            frequency: scArgs.frequency,
            timeOfDay: scArgs.timeOfDay,
            runDate: scArgs.runDate,
            daysOfWeek: scArgs.daysOfWeek,
            intervalMinutes: scArgs.intervalMinutes,
            executionMode: scArgs.executionMode || 'ai_autonomous',
            directPayload: scArgs.directPayload,
            timezoneOffsetMinutes: scArgs.timezoneOffsetMinutes ?? tz.timezoneOffsetMinutes,
            timezoneName: scArgs.timezoneName || tz.timezoneName,
            language,
            connectors,
            customConnectors,
          }),
        });
        const data = (await res.json()) as { job?: ScheduledJob; error?: string };
        if (!res.ok) throw new Error(data.error || 'Failed to schedule task');
        await fetchSchedules();

        resultSummary =
          language === 'bn'
            ? `সিডিউল সেভ হয়েছে: "${data.job?.title || scArgs.title}" (${scArgs.timeOfDay})। আপনি না থাকলেও সময় হলে সার্ভার নিজেই কাজটি করবে।`
            : `Scheduled "${data.job?.title || scArgs.title}" for ${scArgs.timeOfDay}. The server will run it automatically even when you are offline.`;
      } else if (activeModalAction.type === 'schedule_manage_task') {
        const smArgs = editedArgs as PendingScheduleManageArgs;
        if (smArgs.operation === 'delete') {
          const res = await fetch(`/api/schedules/${encodeURIComponent(smArgs.jobId)}`, {
            method: 'DELETE',
          });
          if (!res.ok) throw new Error('Failed to delete scheduled task');
          resultSummary =
            language === 'bn'
              ? `সিডিউল ডিলিট করা হয়েছে: "${smArgs.jobTitle}"।`
              : `Deleted schedule "${smArgs.jobTitle}".`;
        } else if (smArgs.operation === 'run_now') {
          const res = await fetch(
            `/api/schedules/${encodeURIComponent(smArgs.jobId)}/run-now`,
            {
              method: 'POST',
              headers: buildScheduleAuthHeaders(),
            }
          );
          const data = (await res.json()) as { job?: ScheduledJob; error?: string };
          if (!res.ok) throw new Error(data.error || 'Failed to run scheduled task');
          resultSummary =
            language === 'bn'
              ? `"${smArgs.jobTitle}" সম্পন্ন হয়েছে: ${data.job?.lastSummary || 'OK'}`
              : `Executed "${smArgs.jobTitle}": ${data.job?.lastSummary || 'OK'}`;
        } else {
          const res = await fetch(
            `/api/schedules/${encodeURIComponent(smArgs.jobId)}/toggle`,
            {
              method: 'POST',
            }
          );
          if (!res.ok) throw new Error('Failed to toggle scheduled task');
          resultSummary =
            language === 'bn'
              ? `"${smArgs.jobTitle}" স্ট্যাটাস আপডেট করা হয়েছে।`
              : `Updated schedule "${smArgs.jobTitle}".`;
        }
        await fetchSchedules();
      } else {
        const whArgs = editedArgs as PendingCustomWebhookArgs;
        const res = await fetch('/api/workspace/webhook/trigger', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: whArgs.url,
            payloadJson: whArgs.payloadJson,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Webhook failed');

        resultSummary =
          language === 'bn'
            ? `"${whArgs.connectorName}"-এ ডেটা সফলভাবে পাঠানো হয়েছে।`
            : `Successfully triggered "${whArgs.connectorName}".`;
      }

      const foundInMessages = messages.some((m) =>
        m.pendingActions?.some((act) => act.id === actionId)
      );

      setMessages((prev) => {
        const hasAction = prev.some((m) =>
          m.pendingActions?.some((act) => act.id === actionId)
        );
        if (hasAction) {
          return prev.map((m) => {
            if (!m.pendingActions) return m;
            if (!m.pendingActions.some((act) => act.id === actionId)) return m;
            return {
              ...m,
              pendingActions: m.pendingActions.map((act) =>
                act.id === actionId
                  ? {
                      ...act,
                      args: editedArgs as never,
                      status: 'confirmed',
                      resultMessage: resultSummary,
                    }
                  : act
              ),
            };
          });
        }
        if (!resultSummary) return prev;
        return [
          ...prev,
          {
            id: `msg_${Date.now()}_res`,
            role: 'assistant',
            text: resultSummary,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ];
      });

      if (!foundInMessages && resultSummary) {
        setActiveTab('chat');
      }

      setActiveModalAction(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setIsExecutingAction(false);
    }
  };

  const handleCancelPendingAction = (actionId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (!m.pendingActions) return m;
        return {
          ...m,
          pendingActions: m.pendingActions.map((act) =>
            act.id === actionId ? { ...act, status: 'cancelled' } : act
          ),
        };
      })
    );
    setActiveModalAction(null);
    setActionError(null);
  };

  const handleHandoffPrompt = (prompt: string) => {
    setActiveTab('chat');
    setInput(prompt);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 60);
  };

  const activeConnectorNames = [
    connectors.gmail ? 'Gmail' : null,
    connectors.drive ? 'Drive' : null,
    connectors.youtube ? 'YouTube' : null,
    connectors.web ? 'Web' : null,
    connectors.facebook ? 'Facebook' : null,
    connectors.linkedin ? 'LinkedIn' : null,
    connectors.telegram ? 'Telegram' : null,
    connectors.remotion ? 'Remotion' : null,
    ...customConnectors.filter((c) => c.enabled).map((c) => c.name),
  ].filter(Boolean) as string[];

  const renderConnectorIcon = (
    connector:
      | 'gmail'
      | 'drive'
      | 'youtube'
      | 'web'
      | 'facebook'
      | 'linkedin'
      | 'telegram'
      | 'scheduler'
      | 'skills'
      | 'custom'
      | 'remotion'
      | 'voice'
  ) => {
    if (connector === 'gmail') return <Mail className="w-3.5 h-3.5 text-red-500 shrink-0" />;
    if (connector === 'drive')
      return <FolderKanban className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    if (connector === 'youtube')
      return <Youtube className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
    if (connector === 'facebook')
      return <Share2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
    if (connector === 'linkedin')
      return <Linkedin className="w-3.5 h-3.5 text-sky-600 shrink-0" />;
    if (connector === 'telegram')
      return <Send className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
    if (connector === 'scheduler')
      return <CalendarClock className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
    if (connector === 'skills')
      return <BookOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
    if (connector === 'remotion')
      return <Film className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
    if (connector === 'voice')
      return <Volume2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
    if (connector === 'custom')
      return <Webhook className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    return <Globe className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
  };

  const sidebarConnectors = [
    { key: 'gmail' as const, label: 'Gmail', icon: Mail, color: 'text-red-600 dark:text-red-400' },
    {
      key: 'drive' as const,
      label: 'Google Drive',
      icon: FolderKanban,
      color: 'text-amber-600 dark:text-amber-400',
    },
    {
      key: 'youtube' as const,
      label: 'YouTube',
      icon: Youtube,
      color: 'text-rose-600 dark:text-rose-400',
    },
    {
      key: 'web' as const,
      label: language === 'bn' ? 'ওয়েব ও সাইট' : 'Web & Sites',
      icon: Globe,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      key: 'remotion' as const,
      label: 'Remotion MP4',
      icon: Film,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      key: 'facebook' as const,
      label: 'Facebook',
      icon: Share2,
      color: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      key: 'linkedin' as const,
      label: 'LinkedIn',
      icon: Linkedin,
      color: 'text-sky-700 dark:text-sky-400',
    },
    {
      key: 'telegram' as const,
      label: 'Telegram',
      icon: Send,
      color: 'text-sky-600 dark:text-sky-400',
    },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones (Brand | 4 single-line nav links | 1 primary action) */}
      <header className="sticky top-0 z-30 h-13 lg:h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 lg:gap-8 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 text-left"
        >
          {t.brand}
        </button>

        <nav className="hidden lg:flex items-center gap-5 text-sm font-medium">
          {(
            [
              { id: 'chat', label: t.nav.chat },
              { id: 'skills', label: t.nav.skills },
              { id: 'video', label: t.nav.video },
              { id: 'schedules', label: t.nav.schedules },
              { id: 'connectors', label: t.nav.connectors },
              { id: 'gmail', label: t.nav.gmail },
              { id: 'drive', label: t.nav.drive },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          {token && user ? (
            <button
              type="button"
              onClick={() => setActiveTab('connectors')}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap max-w-[190px]"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center shrink-0">
                  {user.email?.[0]?.toUpperCase() || 'G'}
                </span>
              )}
              <span className="truncate">{user.displayName || user.email}</span>
            </button>
          ) : (
            <GoogleSignInButton
              onClick={handleSignIn}
              disabled={isSigningIn}
              compact
              label={isSigningIn ? t.auth.signingIn : t.auth.signIn}
            />
          )}
        </div>
      </header>

      {/* Global Auth Notice Banner (visible across all tabs on mobile & desktop) */}
      {authNotice && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 sm:px-6 py-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <span className="flex-1 min-w-[200px]">{authNotice}</span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <GoogleSignInButton
              onClick={handleSignIn}
              disabled={isSigningIn}
              compact
              label={isSigningIn ? t.auth.signingIn : t.auth.signIn}
            />
            {isEmbeddedIframe() ? (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'নতুন ট্যাবে খুলুন' : 'Open in New Tab'}</span>
              </a>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleSignInWithRedirect}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-amber-400/60 dark:border-amber-700 bg-white/70 dark:bg-slate-900/70 text-xs font-medium hover:bg-white dark:hover:bg-slate-900 whitespace-nowrap"
              >
                {language === 'bn' ? 'Redirect লগইন' : 'Use Redirect'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              className="p-1.5 rounded-lg hover:bg-amber-200/50 dark:hover:bg-amber-900/50"
              aria-label="Dismiss auth notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 flex flex-col min-h-0 pb-16 lg:pb-0">
        {activeTab === 'chat' && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[276px_1fr] min-h-0">
            {/* Desktop Left Workspace Sidebar */}
            <aside className="hidden lg:flex flex-col justify-between border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 gap-6 overflow-y-auto">
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.chat.newChat}</span>
                </button>

                <div className="space-y-1">
                  <div className="flex items-center justify-between pb-2">
                    <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t.connectors.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('connectors')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      + Add
                    </button>
                  </div>

                  {sidebarConnectors.map((item) => {
                    const Icon = item.icon;
                    const enabled = connectors[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3 py-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${item.color}`} />
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={`Toggle ${item.label}`}
                          onClick={() => toggleConnector(item.key)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                            enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                              enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}

                  {customConnectors.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 py-2 border-t border-slate-100 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Webhook className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {c.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={c.enabled}
                        aria-label={`Toggle ${c.name}`}
                        onClick={() => handleToggleCustomConnector(c.id)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          c.enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                            c.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sidebar Footer Preferences */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLanguage('bn')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      language === 'bn'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      language === 'en'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    EN
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-label="Toggle color theme"
                >
                  {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </button>
              </div>
            </aside>

            {/* Main Chat Stream + Composer */}
            <div className="flex flex-col min-h-0 h-full">
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
                <div className="max-w-3xl mx-auto space-y-5">
                  {messages.length === 0 ? (
                    <div className="py-4 sm:py-10 space-y-6">
                      <div className="space-y-2.5">
                        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                          {activeConnectorNames.length > 0
                            ? `${t.chat.connectorsActive}: ${activeConnectorNames.join(' · ')}`
                            : t.chat.connectorsOff}
                        </p>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                          {t.chat.heroTitle}
                        </h1>
                        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                          {t.chat.heroSubtitle}
                        </p>
                      </div>

                      {!token && (
                        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                            {t.auth.needsAuthBanner}
                          </p>
                          <div className="shrink-0">
                            <GoogleSignInButton
                              onClick={handleSignIn}
                              disabled={isSigningIn}
                              label={isSigningIn ? t.auth.signingIn : t.auth.signIn}
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {t.chat.suggestions.map((item) => (
                          <button
                            key={item.title}
                            type="button"
                            onClick={() => sendMessage(item.prompt)}
                            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 transition-colors space-y-1 min-h-[76px]"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {item.prompt}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {messages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            msg.role === 'user' ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                              msg.role === 'user'
                                ? 'bg-blue-600 text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {msg.toolSteps && msg.toolSteps.length > 0 && (
                              <div className="mb-3 pb-2.5 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
                                {msg.toolSteps.map((step) => (
                                  <div
                                    key={step.id}
                                    className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
                                  >
                                    {renderConnectorIcon(step.connector)}
                                    <span className="truncate">{step.summary}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="mb-2.5 space-y-2">
                                {msg.attachments.map((att) => (
                                  <div key={att.id}>
                                    {att.kind === 'image' && att.previewUrl ? (
                                      <img
                                        src={att.previewUrl}
                                        alt={att.name}
                                        className="max-h-56 w-auto rounded-xl object-cover border border-white/20"
                                      />
                                    ) : att.kind === 'video' && att.previewUrl ? (
                                      <div className="p-2 rounded-xl bg-black/15 space-y-1.5">
                                        <p className="text-[11px] font-medium opacity-90 truncate">
                                          {att.name} · {formatFileSize(att.size)}
                                        </p>
                                        <video
                                          controls
                                          playsInline
                                          src={att.previewUrl}
                                          className="max-h-56 w-full rounded-lg bg-black"
                                        />
                                      </div>
                                    ) : att.kind === 'audio' && att.previewUrl ? (
                                      <div className="p-2 rounded-xl bg-black/15 space-y-1">
                                        <p className="text-[11px] font-medium opacity-90 truncate">
                                          {att.name}
                                        </p>
                                        <audio
                                          controls
                                          src={att.previewUrl}
                                          className="h-8 max-w-full"
                                        />
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/15 text-xs">
                                        <FileText className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate max-w-[200px]">{att.name}</span>
                                        <span className="opacity-75 shrink-0">
                                          {formatFileSize(att.size)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {msg.text && (
                              <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                            )}

                            {msg.importedDriveFiles && msg.importedDriveFiles.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                                {msg.importedDriveFiles.map((df) => {
                                  const isVid =
                                    df.mimeType.startsWith('video/') ||
                                    /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(df.name);
                                  const previewUrl = driveVideoPreviewUrls[df.id];
                                  const sizeMb = df.size
                                    ? `${(Number(df.size) / (1024 * 1024)).toFixed(1)} MB`
                                    : '';
                                  return (
                                    <div
                                      key={df.id}
                                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                            isVid
                                              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                                              : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                                          }`}
                                        >
                                          {isVid ? (
                                            <Film className="w-4 h-4" />
                                          ) : (
                                            <FolderKanban className="w-4 h-4" />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                            {df.name}
                                          </p>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                            Google Drive{sizeMb ? ` · ${sizeMb}` : ''}
                                          </p>
                                        </div>
                                      </div>

                                      {previewUrl && isVid && (
                                        <video
                                          controls
                                          playsInline
                                          src={previewUrl}
                                          className="w-full max-h-60 rounded-lg bg-black border border-slate-200 dark:border-slate-800"
                                        />
                                      )}

                                      <div className="flex flex-wrap items-center gap-2">
                                        {isVid && !previewUrl && (
                                          <button
                                            type="button"
                                            disabled={driveBusyFileId === df.id}
                                            onClick={() => void handleLoadDrivePreviewInChat(df)}
                                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60"
                                          >
                                            {driveBusyFileId === df.id ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <Play className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              {language === 'bn' ? 'প্লে করুন' : 'Play Video'}
                                            </span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          disabled={driveBusyFileId === df.id}
                                          onClick={() => void handleDownloadDriveFile(df)}
                                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          <span>
                                            {language === 'bn' ? 'ডাউনলোড' : 'Download'}
                                          </span>
                                        </button>

                                        {isVid && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => handleUploadDriveVideoToYouTube(df)}
                                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                                            >
                                              <Youtube className="w-3.5 h-3.5" />
                                              <span>
                                                {language === 'bn'
                                                  ? 'YouTube-এ আপলোড'
                                                  : 'Upload to YouTube'}
                                              </span>
                                            </button>
                                              <button
                                                type="button"
                                                onClick={() => handleUploadDriveVideoToFacebook(df)}
                                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                                              >
                                                <Share2 className="w-3.5 h-3.5" />
                                                <span>
                                                  {language === 'bn'
                                                    ? 'Facebook-এ আপলোড'
                                                    : 'Upload to Facebook'}
                                                </span>
                                              </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleUploadDriveVideoToLinkedIn(df)}
                                                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                                                >
                                                  <Linkedin className="w-3.5 h-3.5" />
                                                  <span>
                                                    {language === 'bn'
                                                      ? 'LinkedIn-এ আপলোড'
                                                      : 'Upload to LinkedIn'}
                                                  </span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleUploadDriveVideoToTelegram(df)}
                                                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                                                >
                                                  <Send className="w-3.5 h-3.5" />
                                                  <span>
                                                    {language === 'bn'
                                                      ? 'Telegram-এ আপলোড'
                                                      : 'Upload to Telegram'}
                                                  </span>
                                                </button>
                                              </>
                                          )}

                                        {Number(df.size || 0) <= 24 * 1024 * 1024 && (
                                          <button
                                            type="button"
                                            disabled={driveBusyFileId === df.id}
                                            onClick={() => void handleImportDriveFileToChat(df)}
                                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
                                          >
                                            <Paperclip className="w-3.5 h-3.5" />
                                            <span>
                                              {language === 'bn'
                                                ? 'মেসেজে যুক্ত করুন'
                                                : 'Attach to Message'}
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {msg.sources && msg.sources.length > 0 && (
                              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  {t.chat.sourcesLabel}
                                </p>
                                <div className="flex flex-col gap-1">
                                  {msg.sources.slice(0, 5).map((src) => (
                                    <a
                                      key={src.uri}
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
                                    >
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{src.title}</span>
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.generatedAudios && msg.generatedAudios.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                                {msg.generatedAudios.map((aud, aIdx) => {
                                  const audioDataUrl = `data:${aud.mimeType || 'audio/wav'};base64,${aud.audioBase64}`;
                                  const safeFileName = `${
                                    (aud.title || 'voiceover')
                                      .replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')
                                      .slice(0, 40) || 'voiceover'
                                  }.wav`;
                                  return (
                                    <div
                                      key={`${msg.id}-aud-${aud.id || aIdx}`}
                                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                          <div className="min-w-0">
                                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                              {aud.title}
                                            </p>
                                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                              {aud.mode === 'dialogue' && aud.secondVoiceName
                                                ? `${aud.voiceName} + ${aud.secondVoiceName}`
                                                : aud.voiceName}{' '}
                                              · {formatVideoTime(aud.durationSec)} · WAV
                                            </p>
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                          <a
                                            href={audioDataUrl}
                                            download={safeFileName}
                                            className="min-h-[34px] px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
                                          >
                                            <Download className="w-3.5 h-3.5" />
                                            <span>{language === 'bn' ? 'ডাউনলোড WAV' : 'Download WAV'}</span>
                                          </a>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const cleanB64 = aud.audioBase64.replace(/\s+/g, '');
                                              const bin = atob(cleanB64);
                                              const bytes = new Uint8Array(bin.length);
                                              for (let i = 0; i < bin.length; i++) {
                                                bytes[i] = bin.charCodeAt(i);
                                              }
                                              const blob = new Blob([bytes], {
                                                type: aud.mimeType || 'audio/wav',
                                              });
                                              const objectUrl = URL.createObjectURL(blob);
                                              setStoryboard((prev) => ({
                                                ...prev,
                                                scenes:
                                                  aud.durationSec > 1.5
                                                    ? syncScenesToDuration(prev.scenes, aud.durationSec)
                                                    : prev.scenes,
                                                audioUrl: objectUrl,
                                                audioName: safeFileName,
                                                audioMimeType: aud.mimeType || 'audio/wav',
                                                audioDurationSec: aud.durationSec,
                                                audioDataBase64: cleanB64,
                                              }));
                                              setActiveTab('video');
                                            }}
                                            className="min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                                          >
                                            <Film className="w-3.5 h-3.5" />
                                            <span>
                                              {language === 'bn'
                                                ? 'ভিডিও স্টুডিওতে ব্যবহার করুন'
                                                : 'Use in Video Studio'}
                                            </span>
                                          </button>
                                        </div>
                                      </div>

                                      <audio controls src={audioDataUrl} className="w-full h-10" />
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {msg.generatedVideos && msg.generatedVideos.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                                {msg.generatedVideos.map((vid, vIdx) => (
                                  <div
                                    key={`${msg.id}-vid-${vIdx}`}
                                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <Film className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                          {vid.title}
                                        </p>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                          {vid.scenes.length} {language === 'bn' ? 'স্লাইড' : 'scenes'} ·{' '}
                                          {formatVideoTime(getTotalDurationSec(vid))} · {vid.aspectRatio}
                                          {vid.audioUrl
                                            ? language === 'bn'
                                              ? ' · ভয়েস সিঙ্কড'
                                              : ' · Voice synced'
                                            : ''}
                                        </p>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStoryboard(vid);
                                        setActiveTab('video');
                                      }}
                                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                                    >
                                      {language === 'bn'
                                        ? 'ভিডিও দেখুন ও MP4 ডাউনলোড'
                                        : 'Open Studio & Export MP4'}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            {msg.pendingActions && msg.pendingActions.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                                {msg.pendingActions.map((act) => (
                                  <div
                                    key={act.id}
                                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          {act.type === 'gmail_send_email' ? (
                                            <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                          ) : act.type === 'drive_create_file' ? (
                                            <FolderKanban className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                          ) : act.type === 'facebook_publish_post' ||
                                            act.type === 'facebook_upload_video' ||
                                            act.type === 'facebook_update_page_info' ||
                                            act.type === 'facebook_update_page_photo' ||
                                            act.type === 'facebook_manage_post' ? (
                                            <Share2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                          ) : act.type === 'linkedin_publish_post' ||
                                            act.type === 'linkedin_upload_video' ? (
                                            <Linkedin className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                                          ) : act.type === 'telegram_publish_post' ||
                                            act.type === 'telegram_upload_video' ? (
                                            <Send className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                                          ) : act.type === 'telegram_react_post' ? (
                                            <Heart className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                                          ) : act.type === 'telegram_comment_post' ? (
                                            <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                                          ) : act.type === 'telegram_forward_post' ? (
                                            <Forward className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                                          ) : act.type === 'telegram_manage_message' ? (
                                            <Pin className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                            ) : act.type === 'youtube_upload_video' ? (
                                            <Youtube className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                                          ) : act.type === 'schedule_create_task' ||
                                            act.type === 'schedule_manage_task' ? (
                                            <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                          ) : (
                                            <Webhook className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                          )}
                                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                            {act.type === 'gmail_send_email'
                                              ? `Email to ${act.args.to}`
                                              : act.type === 'drive_create_file'
                                              ? `Drive file: ${act.args.name}`
                                              : act.type === 'facebook_publish_post'
                                              ? `Facebook: ${act.args.pageName}`
                                              : act.type === 'facebook_upload_video'
                                              ? `Facebook Video: ${act.args.title}`
                                              : act.type === 'facebook_update_page_info'
                                              ? `Facebook Page Info: ${act.args.pageName || act.args.pageId}`
                                              : act.type === 'facebook_update_page_photo'
                                              ? `Facebook ${act.args.photoType === 'cover' ? 'Cover' : 'Profile'} Photo: ${act.args.pageName || act.args.pageId}`
                                              : act.type === 'facebook_manage_post'
                                              ? `Facebook Post (${act.args.operation}): ${act.args.postId}`
                                              : act.type === 'linkedin_publish_post'
                                              ? `LinkedIn Post`
                                              : act.type === 'linkedin_upload_video'
                                              ? `LinkedIn Video: ${act.args.title}`
                                              : act.type === 'telegram_publish_post'
                                              ? `Telegram Post: ${act.args.targetTitle || act.args.targetChat}`
                                              : act.type === 'telegram_upload_video'
                                              ? `Telegram Video: ${act.args.title}`
                                              : act.type === 'telegram_react_post'
                                              ? `Telegram React (${act.args.emoji}): ${act.args.target}`
                                              : act.type === 'telegram_comment_post'
                                              ? `Telegram Comment: ${act.args.target}`
                                              : act.type === 'telegram_forward_post'
                                              ? `Telegram Forward → ${act.args.toTarget}`
                                              : act.type === 'telegram_manage_message'
                                              ? `Telegram ${act.args.operation}: #${act.args.messageId}`
                                              : act.type === 'youtube_upload_video'
                                              ? `YouTube: ${act.args.title}`
                                              : act.type === 'schedule_create_task'
                                              ? `Schedule (${act.args.timeOfDay}): ${act.args.title}`
                                              : act.type === 'schedule_manage_task'
                                              ? `Schedule (${act.args.operation}): ${act.args.jobTitle}`
                                              : `Webhook: ${act.args.connectorName}`}
                                          </span>
                                        </div>

                                        {act.status === 'confirmed' && (
                                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>{t.chat.confirmedBadge}</span>
                                          </span>
                                        )}
                                        {act.status === 'cancelled' && (
                                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 shrink-0">
                                            <XCircle className="w-3.5 h-3.5" />
                                            <span>{t.chat.cancelledBadge}</span>
                                          </span>
                                        )}
                                      </div>

                                      {act.type === 'gmail_send_email' && (
                                        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                                          <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                                            {act.args.subject}
                                          </p>
                                          {act.args.attachDriveFileId && (
                                            <p className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                                              <Paperclip className="w-3 h-3" />
                                              <span>
                                                {act.args.attachDriveFileName ||
                                                  act.args.attachDriveFileId}
                                              </span>
                                            </p>
                                          )}
                                        </div>
                                      )}

                                      {act.resultMessage && (() => {
                                        const urlMatch = act.resultMessage.match(/https?:\/\/\S+/);
                                        if (urlMatch) {
                                          const url = urlMatch[0];
                                          const prefix = act.resultMessage.slice(0, urlMatch.index).trim();
                                          return (
                                            <div className="text-xs text-emerald-700 dark:text-emerald-300 space-y-1">
                                              {prefix && <p>{prefix}</p>}
                                              <a
                                                href={url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all"
                                              >
                                                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                                <span>{url}</span>
                                              </a>
                                            </div>
                                          );
                                        }
                                        return (
                                          <p className="text-xs text-emerald-700 dark:text-emerald-300">
                                            {act.resultMessage}
                                          </p>
                                        );
                                      })()}

                                    {act.status === 'pending' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActionError(null);
                                          setActiveModalAction(act);
                                        }}
                                        className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
                                      >
                                        {t.chat.reviewAction}
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 px-1 tabular-nums">
                            {msg.timestamp}
                          </span>
                        </div>
                      ))}

                      {isSending && (
                        <div className="flex items-start">
                          <div className="rounded-2xl px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300 inline-flex items-center gap-2.5">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            <span>{t.chat.thinking}</span>
                          </div>
                        </div>
                      )}

                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Composer */}
              <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-6 py-3 shrink-0">
                {/* Hidden Native File & Mobile Camera Inputs */}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json,.xml,.doc,.docx,application/pdf,text/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.webm,.mp4"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*,.mp4,.mov,.webm"
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage();
                  }}
                  className="max-w-3xl mx-auto space-y-2"
                >
                  <div className="flex lg:hidden items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('connectors')}
                      className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 truncate"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {activeConnectorNames.length > 0
                          ? activeConnectorNames.join(' · ')
                          : t.chat.connectorsOff}
                      </span>
                    </button>
                    {messages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMessages([])}
                        className="font-medium text-blue-600 dark:text-blue-400 shrink-0"
                      >
                        {t.chat.newChat}
                      </button>
                    )}
                  </div>

                  {attachError && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                      <span>{attachError}</span>
                      <button
                        type="button"
                        onClick={() => setAttachError(null)}
                        className="p-1 hover:opacity-75"
                        aria-label="Dismiss error"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Pending Attachments Preview Strip */}
                  {pendingAttachments.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {pendingAttachments.map((att) => (
                        <div
                          key={att.id}
                          className="relative flex items-center gap-2 p-1.5 pr-7 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 max-w-[230px]"
                        >
                          {att.kind === 'image' && att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="w-10 h-10 rounded-lg object-cover shrink-0"
                            />
                          ) : att.kind === 'audio' ? (
                            <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                              <FileAudio className="w-4 h-4" />
                            </div>
                          ) : att.kind === 'video' ? (
                            <div className="w-10 h-10 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                              <Film className="w-4 h-4" />
                            </div>
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {att.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatFileSize(att.size)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removePendingAttachment(att.id)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-800/80 text-white flex items-center justify-center hover:bg-slate-900"
                            aria-label={`Remove ${att.name}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Active Voice Recording Bar OR Standard + Input Row */}
                  {isRecordingVoice ? (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 min-h-[44px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" />
                        <span className="text-sm font-medium text-red-700 dark:text-red-300 truncate">
                          {t.chat.recordingLabel}
                        </span>
                        <span className="text-sm font-semibold text-red-800 dark:text-red-200 tabular-nums">
                          {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
                          {String(recordingSeconds % 60).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => stopVoiceRecording(false)}
                          className="min-h-[38px] px-3 rounded-lg border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t.chat.voiceCancel}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => stopVoiceRecording(true)}
                          className="min-h-[38px] px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.chat.voiceAttachDone}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative flex items-end gap-2" ref={attachMenuRef}>
                      {/* + Upload Menu Popover (Gemini / ChatGPT style) */}
                      {showAttachMenu && (
                        <div
                          role="menu"
                          className="absolute bottom-14 left-0 z-50 w-64 p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg space-y-0.5"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => photoInputRef.current?.click()}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span>{t.chat.attachPhoto}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => cameraInputRef.current?.click()}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{t.chat.attachCamera}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => fileInputRef.current?.click()}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>{t.chat.attachFile}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => audioInputRef.current?.click()}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <FileAudio className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span>{t.chat.attachAudioFile}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => videoInputRef.current?.click()}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <Video className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            <span>{t.chat.attachVideo}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={openDrivePickerModal}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors"
                          >
                            <FolderKanban className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>{t.chat.attachDrive}</span>
                          </button>

                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                          <button
                            type="button"
                            role="menuitem"
                            onClick={startVoiceRecording}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-3 transition-colors"
                          >
                            <Mic className="w-4 h-4 shrink-0" />
                            <span>{t.chat.recordVoice}</span>
                          </button>
                        </div>
                      )}

                      {/* + Icon Button */}
                      <button
                        type="button"
                        onClick={() => setShowAttachMenu((prev) => !prev)}
                        className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                          showAttachMenu
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                        aria-label={t.chat.attachMenuLabel}
                        aria-expanded={showAttachMenu}
                      >
                        <Plus
                          className={`w-5 h-5 transition-transform ${
                            showAttachMenu ? 'rotate-45' : ''
                          }`}
                        />
                      </button>

                      <textarea
                        ref={textareaRef}
                        rows={1}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onPaste={(e) => {
                          const files = e.clipboardData?.files;
                          if (files && files.length > 0) {
                            e.preventDefault();
                            void handleFilesSelected(files);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            sendMessage();
                          }
                        }}
                        placeholder={t.chat.placeholder}
                        className="flex-1 min-h-[44px] max-h-36 resize-none px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />

                      <button
                        type="submit"
                        disabled={
                          (!input.trim() && pendingAttachments.length === 0) || isSending
                        }
                        className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors shrink-0"
                        aria-label={t.chat.send}
                      >
                        <Send className="w-4 h-4" />
                        <span className="hidden sm:inline">{t.chat.send}</span>
                      </button>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'skills' && (
          <div className="flex-1 overflow-y-auto pb-16 lg:pb-0">
            <SkillsPanel
              skills={skills}
              loading={skillsLoading}
              language={language}
              onRefresh={fetchSkills}
              onSkillCreatedOrUpdated={(skill) =>
                setSkills((prev) => {
                  const exists = prev.some((item) => item.id === skill.id);
                  return exists
                    ? prev.map((item) => (item.id === skill.id ? skill : item))
                    : [skill, ...prev];
                })
              }
              onSkillDeleted={(id) =>
                setSkills((prev) => prev.filter((item) => item.id !== id))
              }
              onApplyVideoSkill={(skill) => {
                setStoryboard((prev) => ({
                  ...prev,
                  styleSkillId: skill.id,
                  styleSkillName: skill.name,
                  customStyle: skill.videoStyle,
                  theme: skill.videoStyle?.baseTheme || prev.theme,
                }));
                setActiveTab('video');
              }}
              onTestSkillInChat={(skill) => {
                setActiveTab('chat');
                setInput(
                  language === 'bn'
                    ? `আমার "${skill.name}" স্কিল ব্যবহার করে একটি কাজ করো: `
                    : `Use my "${skill.name}" skill to: `
                );
                setTimeout(() => textareaRef.current?.focus(), 60);
              }}
            />
          </div>
        )}

        {activeTab === 'video' && (
          <div className="flex-1 overflow-y-auto">
            <VideoStudio
              storyboard={storyboard}
              onChangeStoryboard={setStoryboard}
              language={language}
              onSharePromptToChat={handleHandoffPrompt}
              youtubeConfigured={youtubeConfigured}
              youtubeConnected={Boolean(youtubeSessionId && youtubeProfile?.hasUploadScope)}
              youtubeChannelTitle={youtubeProfile?.title}
              youtubeSessionId={youtubeSessionId}
              onConnectYouTube={handleConnectYouTube}
              onYoutubeAuthExpired={handleYoutubeAuthExpired}
              facebookConfigured={facebookConfigured}
              facebookConnected={Boolean(
                facebookSessionId && facebookProfile && facebookProfile.pages.length > 0
              )}
              facebookPages={facebookProfile?.pages}
              facebookSessionId={facebookSessionId}
              onConnectFacebook={handleConnectFacebook}
              onOpenConnectors={() => setActiveTab('connectors')}
              onFacebookAuthExpired={handleFacebookAuthExpired}
              linkedinConfigured={linkedinConfigured}
              linkedinConnected={Boolean(linkedinSessionId && linkedinProfile)}
              linkedinProfileName={linkedinProfile?.name}
              linkedinSessionId={linkedinSessionId}
              onConnectLinkedIn={handleConnectLinkedIn}
              onLinkedInAuthExpired={handleLinkedInAuthExpired}
              telegramConnected={Boolean(telegramSessionId && telegramProfile)}
              telegramProfile={telegramProfile}
              telegramSessionId={telegramSessionId}
              onTelegramAuthExpired={handleTelegramAuthExpired}
              skills={skills}
              onSkillSaved={(skill) =>
                setSkills((prev) => {
                  const exists = prev.some((item) => item.id === skill.id);
                  return exists
                    ? prev.map((item) => (item.id === skill.id ? skill : item))
                    : [skill, ...prev];
                })
              }
            />
          </div>
        )}

        {activeTab === 'schedules' && (
          <div className="flex-1 overflow-y-auto pb-16 lg:pb-0">
            <SchedulesPanel
              jobs={scheduledJobs}
              loading={schedulesLoading}
              language={language}
              telegramProfile={telegramProfile}
              facebookProfile={facebookProfile}
              customConnectors={customConnectors}
              onRefresh={fetchSchedules}
              onCreate={handleCreateSchedule}
              onUpdate={handleUpdateSchedule}
              onToggle={handleToggleSchedule}
              onRunNow={handleRunScheduleNow}
              onDelete={handleDeleteSchedule}
            />
          </div>
        )}

        {activeTab === 'connectors' && (
          <div className="flex-1 overflow-y-auto">
            <ConnectorsPanel
              connectors={connectors}
              onToggleConnector={toggleConnector}
              user={user}
              hasToken={Boolean(token)}
              isSigningIn={isSigningIn}
              authNotice={authNotice}
              isEmbedded={isEmbeddedIframe()}
              onSignIn={handleSignIn}
              onSignInRedirect={handleSignInWithRedirect}
              onSignOut={handleSignOut}
              youtubeConfigured={youtubeConfigured}
              youtubeClientId={youtubeClientId}
              youtubeCallbackUrl={youtubeCallbackUrl}
              youtubeProfile={youtubeProfile}
              youtubeError={youtubeError}
              isConnectingYouTube={isConnectingYouTube}
              pendingYoutubeAuthUrl={pendingYoutubeAuthUrl}
              onConnectYouTube={handleConnectYouTube}
              onDisconnectYouTube={handleDisconnectYouTube}
              facebookConfigured={facebookConfigured}
              facebookAppId={facebookAppId}
              facebookCallbackUrl={facebookCallbackUrl}
              facebookProfile={facebookProfile}
              facebookError={facebookError}
              isConnectingFacebook={isConnectingFacebook}
              pendingFacebookAuthUrl={pendingFacebookAuthUrl}
              onConnectFacebook={handleConnectFacebook}
              onConnectFacebookToken={handleConnectFacebookToken}
              onDisconnectFacebook={handleDisconnectFacebook}
              linkedinConfigured={linkedinConfigured}
              linkedinClientId={linkedinClientId}
              linkedinCallbackUrl={linkedinCallbackUrl}
              linkedinProfile={linkedinProfile}
              linkedinError={linkedinError}
              isConnectingLinkedIn={isConnectingLinkedIn}
              pendingLinkedinAuthUrl={pendingLinkedinAuthUrl}
              onConnectLinkedIn={handleConnectLinkedIn}
              onConnectLinkedInToken={handleConnectLinkedInToken}
              onDisconnectLinkedIn={handleDisconnectLinkedIn}
              telegramConfigured={telegramConfigured}
              telegramBotConfigured={telegramBotConfigured}
              telegramProfile={telegramProfile}
              telegramError={telegramError}
              isConnectingTelegram={isConnectingTelegram}
              onSendTelegramCode={handleSendTelegramCode}
              onVerifyTelegramCode={handleVerifyTelegramCode}
              onConnectTelegramBot={handleConnectTelegramBot}
              onDisconnectTelegram={handleDisconnectTelegram}
              customConnectors={customConnectors}
              onAddCustomConnector={handleAddCustomConnector}
              onToggleCustomConnector={handleToggleCustomConnector}
              onUpdateCustomConnector={handleUpdateCustomConnector}
              onRemoveCustomConnector={handleRemoveCustomConnector}
              language={language}
              onChangeLanguage={setLanguage}
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            />
          </div>
        )}

        {activeTab === 'gmail' && (
          <div className="flex-1 overflow-y-auto">
            <GmailBrowser
              token={token}
              language={language}
              isSigningIn={isSigningIn}
              onSignIn={handleSignIn}
              onAuthExpired={handleAuthExpired}
              onSendPromptToChat={handleHandoffPrompt}
            />
          </div>
        )}

        {activeTab === 'drive' && (
          <div className="flex-1 overflow-y-auto">
            <DriveBrowser
              token={token}
              language={language}
              isSigningIn={isSigningIn}
              onSignIn={handleSignIn}
              onAuthExpired={handleAuthExpired}
              onSendPromptToChat={handleHandoffPrompt}
              onImportDriveFileToChat={handleImportDriveFileToChat}
              onUploadDriveVideoToYouTube={handleUploadDriveVideoToYouTube}
              onUploadDriveVideoToFacebook={handleUploadDriveVideoToFacebook}
              onUploadDriveVideoToLinkedIn={handleUploadDriveVideoToLinkedIn}
              onUploadDriveVideoToTelegram={handleUploadDriveVideoToTelegram}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-7"
      >
        {(
          [
            { id: 'chat', label: t.nav.chat, icon: MessageSquare },
            { id: 'skills', label: t.nav.skills, icon: BookOpen },
            { id: 'video', label: t.nav.video, icon: Film },
            { id: 'schedules', label: t.nav.schedules, icon: CalendarClock },
            { id: 'connectors', label: t.nav.connectors, icon: SlidersHorizontal },
            { id: 'gmail', label: t.nav.gmail, icon: Mail },
            { id: 'drive', label: t.nav.drive, icon: FolderKanban },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="text-[10px] leading-none truncate max-w-full px-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Google Drive Import Picker Modal (Triggered from Chat + Menu) */}
      {showDrivePickerModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Google Drive Picker"
        >
          <div className="w-full sm:max-w-xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[88dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <FolderKanban className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {language === 'bn'
                    ? 'Google Drive থেকে ভিডিও বা ফাইল আনুন'
                    : 'Import Video or File from Google Drive'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDrivePickerModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setDrivePickerFilter('video');
                      void loadDrivePickerFiles('video', drivePickerSearch);
                    }}
                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 ${
                      drivePickerFilter === 'video'
                        ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>{t.driveView.videosFilter}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrivePickerFilter('all');
                      void loadDrivePickerFiles('all', drivePickerSearch);
                    }}
                    className={`px-3 py-1.5 rounded-lg ${
                      drivePickerFilter === 'all'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t.driveView.allFilter}
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadDrivePickerFiles(drivePickerFilter, drivePickerSearch);
                  }}
                  className="flex items-center gap-1.5 flex-1 min-w-[180px]"
                >
                  <input
                    type="text"
                    value={drivePickerSearch}
                    onChange={(e) => setDrivePickerSearch(e.target.value)}
                    placeholder={t.driveView.searchPlaceholder}
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={drivePickerLoading}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shrink-0"
                  >
                    {language === 'bn' ? 'খুঁজুন' : 'Search'}
                  </button>
                </form>
              </div>

              {drivePickerError && (
                <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                  <span>{drivePickerError}</span>
                  {!token && (
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-medium shrink-0"
                    >
                      {t.auth.signIn}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {drivePickerLoading ? (
                <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>{language === 'bn' ? 'Google Drive ফাইল লোড হচ্ছে...' : 'Loading Google Drive files...'}</span>
                </div>
              ) : drivePickerFiles.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t.driveView.empty}
                </div>
              ) : (
                drivePickerFiles.map((df) => {
                  const isVid =
                    df.mimeType.startsWith('video/') ||
                    /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(df.name);
                  const sizeText = df.size
                    ? `${(Number(df.size) / (1024 * 1024)).toFixed(1)} MB`
                    : '';
                  return (
                    <div
                      key={df.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isVid
                              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isVid ? <Film className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {df.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {isVid ? 'Video' : df.mimeType}
                            {sizeText ? ` · ${sizeText}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={drivePickerBusyId === df.id}
                          onClick={() => void handleImportDriveFileToChat(df)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          {drivePickerBusyId === df.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5" />
                          )}
                          <span>{t.driveView.attachToChat}</span>
                        </button>

                        {isVid && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUploadDriveVideoToYouTube(df)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <Youtube className="w-3.5 h-3.5" />
                              <span>YouTube</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUploadDriveVideoToFacebook(df)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>Facebook</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUploadDriveVideoToLinkedIn(df)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <Linkedin className="w-3.5 h-3.5" />
                              <span>LinkedIn</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUploadDriveVideoToTelegram(df)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Telegram</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal for Mutating Operations */}
      <ConfirmationModal
        action={activeModalAction}
        language={language}
        isExecuting={isExecutingAction}
        error={actionError}
        facebookPages={facebookProfile?.pages}
        facebookMissingPermissions={facebookProfile?.missingPermissions}
        telegramChats={telegramProfile?.chats}
        onConfirm={handleConfirmPendingAction}
        onCancel={handleCancelPendingAction}
        onClose={() => {
          if (!isExecutingAction) {
            setActiveModalAction(null);
            setActionError(null);
          }
        }}
      />
    </div>
  );
}
