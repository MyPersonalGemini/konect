import React, { useEffect, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  Linkedin,
  Loader2,
  Mail,
  Mic,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Video,
  Volume2,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import { MotionComposition } from '../remotion/MotionComposition.tsx';
import {
  VIDEO_DIMENSIONS,
  formatVideoTime,
  getTotalDurationFrames,
  getTotalDurationSec,
  syncScenesToDuration,
  type SceneLayout,
  type VideoAspectRatio,
  type VideoScene,
  type VideoStoryboard,
  type VideoThemePreset,
} from '../lib/videoStoryboard.ts';
import { exportStoryboardToMp4 } from '../lib/videoRenderer.ts';
import { normalizeMimeType } from '../lib/attachments.ts';
import type { Language, SkillDefinition, TelegramProfile } from '../types.ts';

interface VideoStudioProps {
  storyboard: VideoStoryboard;
  onChangeStoryboard: (next: VideoStoryboard) => void;
  language: Language;
  onSharePromptToChat: (prompt: string) => void;
  youtubeConfigured: boolean;
  youtubeConnected: boolean;
  youtubeChannelTitle?: string;
  youtubeSessionId: string | null;
  onConnectYouTube: () => void;
  onYoutubeAuthExpired: () => void;
  facebookConfigured: boolean;
  facebookConnected: boolean;
  facebookPages?: Array<{ id: string; name: string; category?: string }>;
  facebookSessionId: string | null;
  onConnectFacebook: () => void;
  onOpenConnectors?: () => void;
  onFacebookAuthExpired: () => void;
  linkedinConfigured: boolean;
  linkedinConnected: boolean;
  linkedinProfileName?: string;
  linkedinSessionId: string | null;
  onConnectLinkedIn: () => void;
  onLinkedInAuthExpired: () => void;
  telegramConnected: boolean;
  telegramProfile?: TelegramProfile | null;
  telegramSessionId: string | null;
  onTelegramAuthExpired: () => void;
  skills?: SkillDefinition[];
  onSkillSaved?: (skill: SkillDefinition) => void;
}

const MAX_STUDIO_AUDIO_BYTES = 45 * 1024 * 1024; // 45 MB (supports 10+ min voiceovers)
const MAX_AI_INLINE_AUDIO_BYTES = 18 * 1024 * 1024; // 18 MB for Gemini inlineData

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

function readAudioBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read audio file'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

const VOICE_PERSONAS = [
  { id: 'Kore', labelBn: 'Kore (স্বাভাবিক ও স্পষ্ট নারী কণ্ঠ)', labelEn: 'Kore (Clear & Calm)' },
  { id: 'Puck', labelBn: 'Puck (প্রাণবন্ত ও দ্রুত)', labelEn: 'Puck (Upbeat & Energetic)' },
  { id: 'Charon', labelBn: 'Charon (গভীর ও গম্ভীর)', labelEn: 'Charon (Deep & Informative)' },
  { id: 'Fenrir', labelBn: 'Fenrir (উষ্ণ গল্পকার)', labelEn: 'Fenrir (Warm Storyteller)' },
  { id: 'Zephyr', labelBn: 'Zephyr (উজ্জ্বল ও ভারসাম্যপূর্ণ)', labelEn: 'Zephyr (Bright & Balanced)' },
] as const;

const VOICE_STYLE_PRESETS = [
  {
    id: 'natural',
    labelBn: 'স্বাভাবিক ন্যারেটর',
    labelEn: 'Natural Narrator',
    hint: 'Speak clearly and naturally with balanced pacing and warm studio presence.',
  },
  {
    id: 'storyteller',
    labelBn: 'আবেগী গল্পকার',
    labelEn: 'Expressive Storyteller',
    hint: 'Read like an engaging, expressive storyteller with natural dramatic pauses.',
  },
  {
    id: 'news',
    labelBn: 'নিউজ অ্যাঙ্কর',
    labelEn: 'News Anchor',
    hint: 'Speak like a crisp, authoritative broadcast news anchor with steady rhythm.',
  },
  {
    id: 'promo',
    labelBn: 'উৎসাহী প্রোমো',
    labelEn: 'Energetic Promo',
    hint: 'Upbeat, enthusiastic promotional delivery suitable for Reels, Shorts, and ads.',
  },
  {
    id: 'calm',
    labelBn: 'শান্ত ডকুমেন্টারি',
    labelEn: 'Calm Documentary',
    hint: 'Calm, thoughtful documentary narration with gentle emphasis on key phrases.',
  },
] as const;

export const VideoStudio: React.FC<VideoStudioProps> = ({
  storyboard,
  onChangeStoryboard,
  language,
  onSharePromptToChat,
  youtubeConfigured,
  youtubeConnected,
  youtubeChannelTitle,
  youtubeSessionId,
  onConnectYouTube,
  onYoutubeAuthExpired,
  facebookConfigured,
  facebookConnected,
  facebookPages = [],
  facebookSessionId,
  onConnectFacebook,
  onOpenConnectors,
  onFacebookAuthExpired,
  linkedinConfigured,
  linkedinConnected,
  linkedinProfileName,
  linkedinSessionId,
  onConnectLinkedIn,
  onLinkedInAuthExpired,
  telegramConnected,
  telegramProfile,
  telegramSessionId,
  onTelegramAuthExpired,
  skills = [],
  onSkillSaved,
}) => {
  const [prompt, setPrompt] = useState('');
  const [durationPresetSec, setDurationPresetSec] = useState<number | undefined>(undefined);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [refVideoFile, setRefVideoFile] = useState<File | null>(null);
  const [refVideoName, setRefVideoName] = useState('');
  const refVideoInputRef = useRef<HTMLInputElement | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [showTtsPanel, setShowTtsPanel] = useState(true);
  const [ttsScript, setTtsScript] = useState('');
  const [ttsMode, setTtsMode] = useState<'single' | 'dialogue'>('single');
  const [ttsVoice, setTtsVoice] = useState('Kore');
  const [ttsSecondVoice, setTtsSecondVoice] = useState('Puck');
  const [ttsStylePreset, setTtsStylePreset] = useState('natural');
  const [ttsCustomStyle, setTtsCustomStyle] = useState('');
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStage, setExportStage] = useState<'rendering' | 'encoding'>('rendering');
  const [exportError, setExportError] = useState<string | null>(null);
  const [mp4Url, setMp4Url] = useState<string | null>(null);
  const [mp4Blob, setMp4Blob] = useState<Blob | null>(null);

  const [showYtModal, setShowYtModal] = useState(false);
  const [ytTitle, setYtTitle] = useState('');
  const [ytDescription, setYtDescription] = useState('');
  const [ytPrivacy, setYtPrivacy] = useState<'private' | 'unlisted' | 'public'>('private');
  const [ytTagsText, setYtTagsText] = useState('');
  const [isUploadingYt, setIsUploadingYt] = useState(false);
  const [ytStage, setYtStage] = useState<'rendering' | 'encoding' | 'uploading'>('rendering');
  const [ytProgress, setYtProgress] = useState(0);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytResult, setYtResult] = useState<{ videoId: string; url: string; studioUrl: string } | null>(
    null
  );

  const [showFbModal, setShowFbModal] = useState(false);
  const [fbPageId, setFbPageId] = useState('');
  const [fbTitle, setFbTitle] = useState('');
  const [fbDescription, setFbDescription] = useState('');
  const [isUploadingFb, setIsUploadingFb] = useState(false);
  const [fbStage, setFbStage] = useState<'rendering' | 'encoding' | 'uploading'>('rendering');
  const [fbProgress, setFbProgress] = useState(0);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbResult, setFbResult] = useState<{
    videoId: string;
    pageName: string;
    url: string;
  } | null>(null);

  const [showLiModal, setShowLiModal] = useState(false);
  const [liTitle, setLiTitle] = useState('');
  const [liCommentary, setLiCommentary] = useState('');
  const [liVisibility, setLiVisibility] = useState<'PUBLIC' | 'CONNECTIONS'>('PUBLIC');
  const [isUploadingLi, setIsUploadingLi] = useState(false);
  const [liStage, setLiStage] = useState<'rendering' | 'encoding' | 'uploading'>('rendering');
  const [liProgress, setLiProgress] = useState(0);
  const [liError, setLiError] = useState<string | null>(null);
  const [liResult, setLiResult] = useState<{
    videoUrn: string;
    postUrn: string;
    authorName: string;
    url: string;
  } | null>(null);

  const [showTgModal, setShowTgModal] = useState(false);
  const [tgTargetChat, setTgTargetChat] = useState('');
  const [tgCaption, setTgCaption] = useState('');
  const [isUploadingTg, setIsUploadingTg] = useState(false);
  const [tgStage, setTgStage] = useState<'rendering' | 'encoding' | 'uploading'>('rendering');
  const [tgProgress, setTgProgress] = useState(0);
  const [tgError, setTgError] = useState<string | null>(null);
  const [tgResult, setTgResult] = useState<{
    chatTitle: string;
    messageId: number;
    url?: string;
  } | null>(null);

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordDurationRef = useRef<number>(0);
  const cancelRecordRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (mp4Url) URL.revokeObjectURL(mp4Url);
    };
  }, [mp4Url]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const dims = VIDEO_DIMENSIONS[storyboard.aspectRatio];
  const totalFrames = getTotalDurationFrames(storyboard);
  const totalSeconds = getTotalDurationSec(storyboard);
  const isBn = language === 'bn';

  const attachVoiceBlob = async (blob: Blob, name: string, rawMime: string, fallbackSec = 0) => {
    setAudioError(null);
    if (blob.size > MAX_STUDIO_AUDIO_BYTES) {
      setAudioError(
        isBn
          ? 'অডিও ফাইল ৪৫ MB-এর চেয়ে ছোট হতে হবে।'
          : 'Audio file must be under 45 MB.'
      );
      return;
    }

    const mimeType = normalizeMimeType(rawMime, name);
    const objectUrl = URL.createObjectURL(blob);
    const measuredSec = await probeAudioDuration(objectUrl);
    const durationSec = measuredSec > 0 ? Math.round(measuredSec * 10) / 10 : fallbackSec;

    let audioDataBase64: string | undefined;
    if (blob.size <= MAX_AI_INLINE_AUDIO_BYTES) {
      audioDataBase64 = await readAudioBase64(blob).catch(() => undefined);
    }

    const syncedScenes =
      durationSec > 1.5
        ? syncScenesToDuration(storyboard.scenes, durationSec)
        : storyboard.scenes;

    onChangeStoryboard({
      ...storyboard,
      scenes: syncedScenes,
      audioUrl: objectUrl,
      audioName: name,
      audioMimeType: mimeType,
      audioDurationSec: durationSec > 0 ? durationSec : undefined,
      audioDataBase64,
    });
  };

  const handleAudioUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    await attachVoiceBlob(file, file.name, file.type || 'audio/mpeg');
  };

  const startVoiceRecording = async () => {
    setAudioError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setAudioError(
        isBn
          ? 'এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং পাওয়া যাচ্ছে না।'
          : 'Microphone recording is not supported on this device.'
      );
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
      const chosenMime = candidateTypes.find((t) =>
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported(t)
          : false
      );

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recordChunksRef.current = [];
      cancelRecordRef.current = false;
      recordDurationRef.current = 0;
      setRecordSeconds(0);
      setIsRecording(true);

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
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecording(false);

        if (cancelRecordRef.current) {
          recordChunksRef.current = [];
          return;
        }

        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: mime });
        recordChunksRef.current = [];
        if (blob.size < 100) return;

        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        await attachVoiceBlob(
          blob,
          `Voiceover-${formatVideoTime(recordDurationRef.current)}.${ext}`,
          mime,
          Math.max(2, recordDurationRef.current)
        );
      };

      mediaRecorderRef.current = recorder;
      recorder.start(300);
      recordTimerRef.current = window.setInterval(() => {
        recordDurationRef.current += 1;
        setRecordSeconds(recordDurationRef.current);
      }, 1000);
    } catch {
      setAudioError(
        isBn
          ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি।'
          : 'Microphone permission was denied.'
      );
      setIsRecording(false);
    }
  };

  const stopVoiceRecording = (save: boolean) => {
    cancelRecordRef.current = !save;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      setIsRecording(false);
    }
  };

  const removeVoiceTrack = () => {
    onChangeStoryboard({
      ...storyboard,
      audioUrl: undefined,
      audioName: undefined,
      audioMimeType: undefined,
      audioDurationSec: undefined,
      audioDataBase64: undefined,
    });
  };

  const handleSyncToVoice = () => {
    if (!storyboard.audioDurationSec || storyboard.audioDurationSec <= 1) return;
    onChangeStoryboard({
      ...storyboard,
      scenes: syncScenesToDuration(storyboard.scenes, storyboard.audioDurationSec),
    });
  };

  const handleFillScriptFromStoryboard = () => {
    const lines = storyboard.scenes
      .map((s) => {
        const parts = [s.headline, s.subtext, ...(s.bullets || [])]
          .map((t) => (t || '').trim())
          .filter(Boolean);
        return parts.join('. ');
      })
      .filter(Boolean);
    setTtsScript(lines.join('\n\n'));
    setAudioError(null);
  };

  const handleGenerateVoiceover = async () => {
    const clean = ttsScript.trim();
    if (!clean || isGeneratingVoice) {
      setAudioError(
        isBn
          ? 'আগে স্ক্রিপ্ট বক্সে টেক্সট লিখুন বা "স্টোরিবোর্ড থেকে নিন" চাপুন।'
          : 'Please enter a script or click "Fill from Scenes" first.'
      );
      return;
    }

    setAudioError(null);
    setIsGeneratingVoice(true);
    try {
      const preset = VOICE_STYLE_PRESETS.find((p) => p.id === ttsStylePreset);
      const combinedStyle = [preset?.hint, ttsCustomStyle.trim()].filter(Boolean).join(' ');

      const res = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          script: clean,
          title: storyboard.title || 'Script Voiceover',
          mode: ttsMode,
          voiceName: ttsVoice,
          secondVoiceName: ttsMode === 'dialogue' ? ttsSecondVoice : undefined,
          style: combinedStyle || undefined,
        }),
      });

      const rawText = await res.text();
      let data: {
        audio?: {
          title: string;
          mimeType: string;
          durationSec: number;
          audioBase64: string;
          voiceName: string;
        };
        error?: string;
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'Invalid server response'
            : `Voice generation failed with status ${res.status}.`
        );
      }

      if (!res.ok || !data.audio?.audioBase64) {
        throw new Error(data.error || 'Could not generate voiceover audio.');
      }

      const wavBlob = base64ToBlob(data.audio.audioBase64, data.audio.mimeType || 'audio/wav');
      const safeTitle = (data.audio.title || 'voiceover')
        .replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')
        .slice(0, 40);
      await attachVoiceBlob(
        wavBlob,
        `${safeTitle || 'voiceover'}.wav`,
        'audio/wav',
        data.audio.durationSec
      );
    } catch (err) {
      setAudioError(
        err instanceof Error
          ? err.message
          : isBn
          ? 'ভয়েস তৈরি করা যায়নি। আবার চেষ্টা করুন।'
          : 'Failed to generate voiceover audio.'
      );
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasAudio = Boolean(storyboard.audioDataBase64 || storyboard.audioDurationSec);
    const hasRefVideo = Boolean(refVideoFile);
    if ((!prompt.trim() && !hasAudio && !hasRefVideo) || isGenerating) return;

    setIsGenerating(true);
    setGenError(null);
    try {
      let referenceVideoBase64: string | undefined;
      let referenceVideoMimeType: string | undefined;
      let referenceVideoName: string | undefined;
      if (refVideoFile) {
        referenceVideoBase64 = await readAudioBase64(refVideoFile);
        referenceVideoMimeType = refVideoFile.type || 'video/mp4';
        referenceVideoName = refVideoFile.name;
      }

      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          aspectRatio: storyboard.aspectRatio,
          theme: storyboard.theme,
          language,
          targetDurationSec: durationPresetSec,
          audioBase64: storyboard.audioDataBase64,
          audioMimeType: storyboard.audioMimeType,
          audioDurationSec: storyboard.audioDurationSec,
          skillId: storyboard.styleSkillId,
          customStyle: storyboard.customStyle,
          referenceVideoBase64,
          referenceVideoMimeType,
          referenceVideoName,
          saveAsSkill: hasRefVideo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'LLM_NOT_CONFIGURED') {
          throw new Error(
            language === 'bn'
              ? 'AI সার্ভিস এখনো কনফিগার করা হয়নি। সার্ভার এনভায়রনমেন্ট ভ্যারিয়েবলে FREELLMAPI_BASE_URL এবং FREELLMAPI_API_KEY সেট করুন।'
              : 'AI service is not configured yet. Please set FREELLMAPI_BASE_URL and FREELLMAPI_API_KEY in server environment variables.'
          );
        }
        if (res.status === 429 || data.code === 'RATE_LIMITED') {
          throw new Error(
            language === 'bn'
              ? 'FreeLLMAPI রেট লিমিট পূর্ণ হয়েছে (429)। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।'
              : 'FreeLLMAPI rate limit reached (429). Please try again shortly.'
          );
        }
        if (res.status === 503 || data.code === 'SERVICE_UNAVAILABLE') {
          throw new Error(
            language === 'bn'
              ? 'FreeLLMAPI সার্ভিস সাময়িকভাবে অনুপলব্ধ (503)। কিছুক্ষণ পর আবার চেষ্টা করুন।'
              : 'FreeLLMAPI service is temporarily unavailable (503). Please try again shortly.'
          );
        }
        if (res.status === 504 || data.code === 'REQUEST_TIMEOUT') {
          throw new Error(
            language === 'bn'
              ? 'AI অনুরোধটির সময়সীমা শেষ হয়েছে (Timeout)। অনুগ্রহ করে আবার চেষ্টা করুন।'
              : 'The AI request timed out. Please try again.'
          );
        }
        throw new Error(data.error || 'Failed to generate video storyboard');
      }
      if (data.savedSkill && onSkillSaved) {
        onSkillSaved(data.savedSkill);
      }
      if (data.storyboard) {
        const syncedScenes =
          storyboard.audioDurationSec && storyboard.audioDurationSec > 1.5
            ? syncScenesToDuration(data.storyboard.scenes, storyboard.audioDurationSec)
            : data.storyboard.scenes;

        onChangeStoryboard({
          ...data.storyboard,
          scenes: syncedScenes,
          audioUrl: storyboard.audioUrl,
          audioName: storyboard.audioName,
          audioMimeType: storyboard.audioMimeType,
          audioDurationSec: storyboard.audioDurationSec,
          audioDataBase64: storyboard.audioDataBase64,
        });
        if (refVideoFile) {
          setRefVideoFile(null);
          setRefVideoName('');
        }
        if (mp4Url) {
          URL.revokeObjectURL(mp4Url);
          setMp4Url(null);
        }
        setMp4Blob(null);
      }
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportMp4 = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportProgress(2);
    setExportStage('rendering');

    try {
      const blob = await exportStoryboardToMp4(storyboard, (pct, stage) => {
        setExportProgress(pct);
        setExportStage(stage);
      });

      if (mp4Url) URL.revokeObjectURL(mp4Url);
      const nextUrl = URL.createObjectURL(blob);
      setMp4Blob(blob);
      setMp4Url(nextUrl);

      const safeName =
        storyboard.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'konekt-remotion-video';

      const a = document.createElement('a');
      a.href = nextUrl;
      a.download = `${safeName}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'MP4 export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const openYoutubeUploadModal = () => {
    setYtError(null);
    setYtResult(null);
    setYtTitle(storyboard.title.slice(0, 100));
    setYtDescription(
      storyboard.scenes
        .map((s, idx) => `${idx + 1}. ${s.headline}${s.subtext ? ` — ${s.subtext}` : ''}`)
        .join('\n')
    );
    setShowYtModal(true);
  };

  const handleAutoUploadYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingYt || !youtubeConnected || !youtubeSessionId) return;

    setIsUploadingYt(true);
    setYtError(null);
    setYtResult(null);
    setYtProgress(5);
    setYtStage('rendering');

    try {
      let blobToUpload = mp4Blob;
      if (!blobToUpload) {
        blobToUpload = await exportStoryboardToMp4(storyboard, (pct, stage) => {
          setYtStage(stage);
          setYtProgress(Math.round(pct * 0.75));
        });
        if (mp4Url) URL.revokeObjectURL(mp4Url);
        setMp4Blob(blobToUpload);
        setMp4Url(URL.createObjectURL(blobToUpload));
      }

      setYtStage('uploading');
      setYtProgress(82);

      const res = await fetch('/api/workspace/youtube/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'video/mp4',
          'X-Youtube-Session': youtubeSessionId,
          'X-Yt-Title': encodeURIComponent(ytTitle.trim() || storyboard.title),
          'X-Yt-Description': encodeURIComponent(ytDescription),
          'X-Yt-Privacy': ytPrivacy,
          'X-Yt-Tags': encodeURIComponent(ytTagsText),
        },
        body: blobToUpload,
      });

      const data = await res.json();
      if (res.status === 401 || data.youtubeAuthError) {
        onYoutubeAuthExpired();
        throw new Error(
          data.error ||
            (isBn
              ? 'YouTube কানেকশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার YouTube কানেক্ট করুন।'
              : 'YouTube connection expired. Please reconnect YouTube.')
        );
      }
      if (!res.ok) {
        throw new Error(data.error || 'YouTube upload failed');
      }

      setYtProgress(100);
      setYtResult({
        videoId: data.videoId,
        url: data.url,
        studioUrl: data.studioUrl,
      });
    } catch (err) {
      setYtError(err instanceof Error ? err.message : 'Failed to upload video to YouTube');
    } finally {
      setIsUploadingYt(false);
    }
  };

  const openFacebookUploadModal = () => {
    setFbError(null);
    setFbResult(null);
    setFbPageId(facebookPages[0]?.id || '');
    setFbTitle(storyboard.title.slice(0, 120));
    setFbDescription(
      storyboard.scenes
        .map((s, idx) => `${idx + 1}. ${s.headline}${s.subtext ? ` — ${s.subtext}` : ''}`)
        .join('\n')
    );
    setShowFbModal(true);
  };

  const handleAutoUploadFacebook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingFb || !facebookConnected || !facebookSessionId) return;

    setIsUploadingFb(true);
    setFbError(null);
    setFbResult(null);
    setFbProgress(5);
    setFbStage('rendering');

    try {
      let blobToUpload = mp4Blob;
      if (!blobToUpload) {
        blobToUpload = await exportStoryboardToMp4(storyboard, (pct, stage) => {
          setFbStage(stage);
          setFbProgress(Math.round(pct * 0.75));
        });
        if (mp4Url) URL.revokeObjectURL(mp4Url);
        setMp4Blob(blobToUpload);
        setMp4Url(URL.createObjectURL(blobToUpload));
      }

      setFbStage('uploading');
      setFbProgress(82);

      const selectedPageId = fbPageId || facebookPages[0]?.id || '';
      const res = await fetch('/api/workspace/facebook/upload-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'video/mp4',
          'X-Facebook-Session': facebookSessionId,
          'X-Fb-Page-Id': encodeURIComponent(selectedPageId),
          'X-Fb-Title': encodeURIComponent(fbTitle.trim() || storyboard.title),
          'X-Fb-Description': encodeURIComponent(fbDescription),
        },
        body: blobToUpload,
      });

      const data = await res.json();
      if (res.status === 401 || data.facebookAuthError) {
        onFacebookAuthExpired();
        throw new Error(
          data.error ||
            (isBn
              ? 'Facebook কানেকশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Facebook কানেক্ট করুন।'
              : 'Facebook connection expired. Please reconnect Facebook.')
        );
      }
      if (!res.ok) {
        throw new Error(data.error || 'Facebook upload failed');
      }

      setFbProgress(100);
      setFbResult({
        videoId: data.videoId,
        pageName: data.pageName || facebookPages[0]?.name || 'Facebook Page',
        url: data.url,
      });
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Failed to upload video to Facebook');
    } finally {
      setIsUploadingFb(false);
    }
  };

  const openLinkedInUploadModal = () => {
    setLiError(null);
    setLiResult(null);
    setLiTitle(storyboard.title.slice(0, 150));
    setLiCommentary(
      storyboard.scenes
        .map((s, idx) => `${idx + 1}. ${s.headline}${s.subtext ? ` — ${s.subtext}` : ''}`)
        .join('\n')
    );
    setShowLiModal(true);
  };

  const handleAutoUploadLinkedIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingLi || !linkedinConnected || !linkedinSessionId) return;

    setIsUploadingLi(true);
    setLiError(null);
    setLiResult(null);
    setLiProgress(5);
    setLiStage('rendering');

    try {
      let blobToUpload = mp4Blob;
      if (!blobToUpload) {
        blobToUpload = await exportStoryboardToMp4(storyboard, (pct, stage) => {
          setLiStage(stage);
          setLiProgress(Math.round(pct * 0.75));
        });
        if (mp4Url) URL.revokeObjectURL(mp4Url);
        setMp4Blob(blobToUpload);
        setMp4Url(URL.createObjectURL(blobToUpload));
      }

      setLiStage('uploading');
      setLiProgress(82);

      const res = await fetch('/api/workspace/linkedin/upload-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'video/mp4',
          'X-Linkedin-Session': linkedinSessionId,
          'X-Li-Title': encodeURIComponent(liTitle.trim() || storyboard.title),
          'X-Li-Commentary': encodeURIComponent(liCommentary),
          'X-Li-Visibility': liVisibility,
        },
        body: blobToUpload,
      });

      const data = await res.json();
      if (res.status === 401 || data.linkedinAuthError) {
        onLinkedInAuthExpired();
        throw new Error(
          data.error ||
            (isBn
              ? 'LinkedIn কানেকশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার LinkedIn কানেক্ট করুন।'
              : 'LinkedIn connection expired. Please reconnect LinkedIn.')
        );
      }
      if (!res.ok) {
        throw new Error(data.error || 'LinkedIn upload failed');
      }

      setLiProgress(100);
      setLiResult({
        videoUrn: data.videoUrn || '',
        postUrn: data.postUrn || '',
        authorName: data.authorName || linkedinProfileName || 'LinkedIn',
        url: data.url,
      });
    } catch (err) {
      setLiError(err instanceof Error ? err.message : 'Failed to upload video to LinkedIn');
    } finally {
      setIsUploadingLi(false);
    }
  };

  const openTelegramUploadModal = () => {
    setTgError(null);
    setTgResult(null);
    setTgTargetChat(telegramProfile?.chats?.[0]?.id || 'me');
    setTgCaption(
      `${storyboard.title}\n\n${storyboard.scenes
        .map((s, idx) => `${idx + 1}. ${s.headline}`)
        .join('\n')}`.slice(0, 1000)
    );
    setShowTgModal(true);
  };

  const handleAutoUploadTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingTg || !telegramConnected || !telegramSessionId) return;

    setIsUploadingTg(true);
    setTgError(null);
    setTgResult(null);
    setTgProgress(5);
    setTgStage('rendering');

    try {
      let blobToUpload = mp4Blob;
      if (!blobToUpload) {
        blobToUpload = await exportStoryboardToMp4(storyboard, (pct, stage) => {
          setTgStage(stage);
          setTgProgress(Math.round(pct * 0.75));
        });
        if (mp4Url) URL.revokeObjectURL(mp4Url);
        setMp4Blob(blobToUpload);
        setMp4Url(URL.createObjectURL(blobToUpload));
      }

      setTgStage('uploading');
      setTgProgress(82);

      const safeFilename = `${
        storyboard.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'konekt-video'
      }.mp4`;

      const res = await fetch('/api/workspace/telegram/upload-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'video/mp4',
          'X-Telegram-Session': telegramSessionId,
          'X-Tg-Target-Chat': encodeURIComponent(tgTargetChat.trim() || 'me'),
          'X-Tg-Caption': encodeURIComponent(tgCaption),
          'X-Tg-Filename': encodeURIComponent(safeFilename),
        },
        body: blobToUpload,
      });

      const data = await res.json();
      if (res.status === 401 || data.telegramAuthError) {
        onTelegramAuthExpired();
        throw new Error(
          data.error ||
            (isBn
              ? 'Telegram সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Telegram কানেক্ট করুন।'
              : 'Telegram session expired. Please reconnect Telegram.')
        );
      }
      if (!res.ok) {
        throw new Error(data.error || 'Telegram upload failed');
      }

      setTgProgress(100);
      setTgResult({
        chatTitle: data.chatTitle || tgTargetChat || 'Telegram',
        messageId: data.messageId,
        url: data.url,
      });
    } catch (err) {
      setTgError(err instanceof Error ? err.message : 'Failed to upload video to Telegram');
    } finally {
      setIsUploadingTg(false);
    }
  };


  const updateScene = (index: number, patch: Partial<VideoScene>) => {
    const nextScenes = storyboard.scenes.map((s, idx) =>
      idx === index ? { ...s, ...patch } : s
    );
    onChangeStoryboard({ ...storyboard, scenes: nextScenes });
  };

  const addScene = () => {
    const newScene: VideoScene = {
      id: `scene_${Date.now()}`,
      layout: 'feature_cards',
      durationSec: 2.2,
      kicker: `${String(storyboard.scenes.length + 1).padStart(2, '0')}`,
      headline: isBn ? 'নতুন অ্যানিমেশন স্লাইড' : 'New Motion Scene',
      subtext: isBn
        ? 'এখান থেকে স্লাইডের বিবরণ পরিবর্তন করুন'
        : 'Customize this scene text and layout',
      bullets: isBn ? ['প্রথম পয়েন্ট', 'দ্বিতীয় পয়েন্ট'] : ['First key point', 'Second key point'],
    };
    onChangeStoryboard({
      ...storyboard,
      scenes: [...storyboard.scenes, newScene],
    });
  };

  const removeScene = (index: number) => {
    if (storyboard.scenes.length <= 1) return;
    onChangeStoryboard({
      ...storyboard,
      scenes: storyboard.scenes.filter((_, idx) => idx !== index),
    });
  };

  // Precompute cumulative timestamps per scene
  let runningTime = 0;
  const sceneTimestamps = storyboard.scenes.map((scene) => {
    const start = runningTime;
    const dur = Math.max(1.0, Number(scene.durationSec) || 2.2);
    runningTime += dur;
    return { start, end: runningTime };
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isBn ? 'Remotion ভিডিও স্টুডিও' : 'Remotion Video Studio'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {isBn
              ? 'ভয়েস আপলোড বা রেকর্ড করে ৭–৮+ মিনিটের ভয়েস-সিঙ্কড অ্যানিমেশন ভিডিও ও MP4 তৈরি করুন।'
              : 'Upload or record voiceover to generate up to 7–8+ minute voice-synced Remotion videos and export MP4.'}
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {storyboard.scenes.length} {isBn ? 'স্লাইড' : 'scenes'} ·{' '}
          {formatVideoTime(totalSeconds)} · {dims.width}×{dims.height}
        </div>
      </div>

      {/* Voice Sync Track Card */}
      <section className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.ogg,.webm"
          className="hidden"
          onChange={(e) => {
            void handleAudioUpload(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isBn ? 'ভয়েস সিঙ্ক ট্র্যাক (Voiceover Sync)' : 'Voiceover Sync Track'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {storyboard.audioName
                  ? `${storyboard.audioName} · ${formatVideoTime(
                      storyboard.audioDurationSec || totalSeconds
                    )}`
                  : isBn
                  ? 'MP3, M4A, WAV বা লাইভ ভয়েস রেকর্ড যোগ করলে AI ভয়েস শুনে স্লাইড ও সময় মিলিয়ে দিবে।'
                  : 'Upload audio or record voice—AI transcribes and aligns scenes + MP4 to your exact audio length.'}
              </p>
            </div>
          </div>

          {isRecording ? (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-semibold text-red-600 dark:text-red-400 tabular-nums">
                {formatVideoTime(recordSeconds)}
              </span>
              <button
                type="button"
                onClick={() => stopVoiceRecording(false)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => stopVoiceRecording(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Square className="w-3 h-3 fill-current" />
                <Check className="w-3.5 h-3.5" />
                <span>{isBn ? 'ভয়েস সেভ করুন' : 'Use Voice'}</span>
              </button>
            </div>
          ) : (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowTtsPanel((v) => !v)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  showTtsPanel
                    ? 'border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>{isBn ? 'স্ক্রিপ্ট → ভয়েস (AI)' : 'Script to Voice'}</span>
                {showTtsPanel ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isBn ? 'অডিও আপলোড' : 'Upload Audio'}</span>
              </button>

              <button
                type="button"
                onClick={startVoiceRecording}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950 text-xs font-medium text-rose-700 dark:text-rose-300 inline-flex items-center gap-2"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{isBn ? 'ভয়েস রেকর্ড' : 'Record Voice'}</span>
              </button>

              {storyboard.audioUrl && (
                <>
                  <a
                    href={storyboard.audioUrl}
                    download={storyboard.audioName || 'voiceover.wav'}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isBn ? 'অডিও ডাউনলোড' : 'Save WAV'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleSyncToVoice}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isBn ? 'সময় সিঙ্ক' : 'Sync Timing'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={removeVoiceTrack}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600"
                    aria-label="Remove voice"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Script-to-Voice Generator Drawer */}
        {showTtsPanel && (
          <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileAudio className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {isBn
                    ? 'স্ক্রিপ্ট থেকে ভয়েস তৈরি করুন (Text to Voice)'
                    : 'Generate Voice from Script (Text to Voice)'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTtsMode('single')}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                    ttsMode === 'single'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isBn ? 'একক ভয়েস' : 'Single Voice'}
                </button>
                <button
                  type="button"
                  onClick={() => setTtsMode('dialogue')}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                    ttsMode === 'dialogue'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  <span>{isBn ? '২ জন কথোপকথন' : '2-Speaker Dialogue'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleFillScriptFromStoryboard}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                >
                  {isBn ? 'স্লাইড থেকে স্ক্রিপ্ট নিন' : 'Fill from Scenes'}
                </button>
              </div>
            </div>

            <textarea
              rows={3}
              value={ttsScript}
              onChange={(e) => setTtsScript(e.target.value)}
              placeholder={
                ttsMode === 'dialogue'
                  ? isBn
                    ? 'উদাহরণ:\nRafi: হ্যালো! আজ আমরা দেখব কীভাবে সহজে AI ভিডিও তৈরি করা যায়।\nNila: দারুণ! শুধু স্ক্রিপ্ট দিলেই ভয়েস ও স্লাইড একসাথে তৈরি হবে।'
                    : 'Example:\nAlex: Welcome back! Ready to see our new workflow?\nMaya: Absolutely — type any script and generate studio voice instantly.'
                  : isBn
                  ? 'এখানে বাংলা বা ইংরেজিতে আপনার পুরো স্ক্রিপ্ট লিখুন বা পেস্ট করুন...'
                  : 'Write or paste your full voiceover script in Bengali or English...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {ttsMode === 'dialogue'
                    ? isBn
                      ? 'প্রথম বক্তার ভয়েস'
                      : 'Speaker 1 Voice'
                    : isBn
                    ? 'ভয়েস নির্বাচন'
                    : 'Voice Persona'}
                </label>
                <select
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {VOICE_PERSONAS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {isBn ? v.labelBn : v.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              {ttsMode === 'dialogue' && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    {isBn ? 'দ্বিতীয় বক্তার ভয়েস' : 'Speaker 2 Voice'}
                  </label>
                  <select
                    value={ttsSecondVoice}
                    onChange={(e) => setTtsSecondVoice(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {VOICE_PERSONAS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {isBn ? v.labelBn : v.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {isBn ? 'কণ্ঠের ধরন (Tone)' : 'Delivery Style'}
                </label>
                <select
                  value={ttsStylePreset}
                  onChange={(e) => setTtsStylePreset(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {VOICE_STYLE_PRESETS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {isBn ? st.labelBn : st.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {isBn ? 'অতিরিক্ত নির্দেশনা (ঐচ্ছিক)' : 'Custom Tone Hint (Optional)'}
                </label>
                <input
                  type="text"
                  value={ttsCustomStyle}
                  onChange={(e) => setTtsCustomStyle(e.target.value)}
                  placeholder={isBn ? 'যেমন: ধীরে ও মিষ্টি কণ্ঠে বলুন' : 'e.g. Slow & dramatic'}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isBn
                  ? 'ভয়েস তৈরি হলে সাথে সাথে ভিডিও টাইমলাইনে যুক্ত হবে এবং স্লাইডের সময় অটো-সিঙ্ক হবে।'
                  : 'Generated WAV voiceover attaches to the timeline and auto-syncs your video scene pacing.'}
              </p>

              <button
                type="button"
                disabled={isGeneratingVoice || !ttsScript.trim()}
                onClick={handleGenerateVoiceover}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
              >
                {isGeneratingVoice ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{isBn ? 'ভয়েস তৈরি হচ্ছে...' : 'Generating Voice...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isBn ? 'ভয়েস তৈরি করুন' : 'Generate Voiceover'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {storyboard.audioUrl && (
          <audio controls src={storyboard.audioUrl} className="w-full h-10" />
        )}

        {audioError && (
          <p className="text-xs text-red-600 dark:text-red-400">{audioError}</p>
        )}
      </section>

      {/* AI Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              storyboard.audioUrl
                ? isBn
                  ? 'ঐচ্ছিক নির্দেশনা (যেমন: আমার ভয়েসের সাথে মিলিয়ে ২০টি স্লাইড বানাও)...'
                  : 'Optional notes (or leave empty to auto-build scenes directly from your voice)...'
                : isBn
                ? 'ভিডিওর বিষয় লিখুন... যেমন: ডিজিটাল মার্কেটিং নিয়ে ৭-৮ মিনিটের বিস্তারিত প্রেজেন্টেশন ভিডিও'
                : 'Describe your video... e.g. Create a 7-8 minute explainer video on AI business automation'
            }
            className="flex-1 min-h-[44px] px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={
              (!prompt.trim() &&
                !storyboard.audioDataBase64 &&
                !storyboard.audioDurationSec &&
                !refVideoFile) ||
              isGenerating
            }
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {isGenerating
                ? isBn
                  ? 'তৈরি হচ্ছে...'
                  : 'Generating...'
                : storyboard.audioUrl
                ? isBn
                  ? 'ভয়েস অনুযায়ী ভিডিও বানান'
                  : 'Generate Synced Video'
                : isBn
                ? 'AI দিয়ে অ্যানিমেশন বানান'
                : 'Generate Animation'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'কুইক টেমপ্লেট:' : 'Quick Templates:'}
          </span>
          {(isBn
            ? [
                'ডেভেলপার ছাড়াই ১০ মিনিটে ওয়েবসাইট তৈরির ৪ ধাপ এক্সপ্লেইনার (চার্ট, UI ও অ্যানিমেটেড টেক্সট সহ)',
                '২০২৬ AI ব্যবসা গ্রোথ রিপোর্ট: অ্যানিমেটেড বার ও ট্রেন্ড চার্ট প্রেজেন্টেশন',
                'YouTube ও Facebook অটো-পোস্ট ওয়ার্কফ্লো ডায়াগ্রাম ও শেপ অ্যানিমেশন',
              ]
            : [
                '4-step No-Code AI Website Explainer with UI mockups, flow diagram, and growth chart',
                'Monthly SaaS Growth Report with animated Bar Chart, Trend Curve, and Donut KPIs',
                'AI Content Automation Workflow Explainer with kinetic text and connected shapes',
              ]
          ).map((tpl) => (
            <button
              key={tpl}
              type="button"
              onClick={() => setPrompt(tpl)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-[11px] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors text-left"
            >
              {tpl.slice(0, 44)}…
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {/* Aspect Ratio */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              {isBn ? 'সাইজ:' : 'Format:'}
            </span>
            {(
              [
                { id: '16:9', label: '16:9' },
                { id: '9:16', label: '9:16 Reels' },
                { id: '1:1', label: '1:1' },
              ] as const
            ).map((ratio) => (
              <button
                key={ratio.id}
                type="button"
                onClick={() =>
                  onChangeStoryboard({
                    ...storyboard,
                    aspectRatio: ratio.id as VideoAspectRatio,
                  })
                }
                className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  storyboard.aspectRatio === ratio.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {ratio.label}
              </button>
            ))}
          </div>

          {/* Duration Preset */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              {isBn ? 'দৈর্ঘ্য:' : 'Length:'}
            </span>
            {storyboard.audioDurationSec ? (
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {isBn ? 'ভয়েস সিঙ্ক' : 'Voice Lock'} · {formatVideoTime(storyboard.audioDurationSec)}
              </span>
            ) : (
              (
                [
                  { sec: undefined, label: isBn ? 'অটো' : 'Auto' },
                  { sec: 60, label: isBn ? '১ মি.' : '1m' },
                  { sec: 180, label: isBn ? '৩ মি.' : '3m' },
                  { sec: 450, label: isBn ? '৭–৮ মি.' : '7–8m' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDurationPresetSec(preset.sec)}
                  className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    durationPresetSec === preset.sec
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset.label}
                </button>
              ))
            )}
          </div>

          {/* Theme Selector */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              {isBn ? 'থিম:' : 'Theme:'}
            </span>
            {(
              [
                { id: 'emerald_slate', label: isBn ? 'ডার্ক গ্লাস' : 'Dark Glass' },
                { id: 'midnight_cobalt', label: 'Midnight' },
                { id: 'sunset_amber', label: 'Amber' },
                { id: 'crisp_light', label: 'Light' },
              ] as const
            ).map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() =>
                  onChangeStoryboard({
                    ...storyboard,
                    theme: th.id as VideoThemePreset,
                    styleSkillId: undefined,
                    styleSkillName: undefined,
                    customStyle: undefined,
                  })
                }
                className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  !storyboard.styleSkillId && storyboard.theme === th.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {th.label}
              </button>
            ))}
          </div>
        </div>

        {/* Learned Style Skills + Match From Video */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{isBn ? 'শেখানো স্টাইল স্কিল:' : 'Style Skill:'}</span>
            </span>
            <select
              aria-label={isBn ? 'ভিডিও স্টাইল স্কিল' : 'Video Style Skill'}
              value={storyboard.styleSkillId || ''}
              onChange={(e) => {
                const selectedId = e.target.value;
                if (!selectedId) {
                  onChangeStoryboard({
                    ...storyboard,
                    styleSkillId: undefined,
                    styleSkillName: undefined,
                    customStyle: undefined,
                  });
                  return;
                }
                const found = skills.find((sk) => sk.id === selectedId);
                if (found) {
                  onChangeStoryboard({
                    ...storyboard,
                    styleSkillId: found.id,
                    styleSkillName: found.name,
                    customStyle: found.videoStyle,
                    theme: found.videoStyle?.baseTheme || storyboard.theme,
                  });
                }
              }}
              className="min-h-[36px] max-w-[240px] px-3 py-1 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">
                {isBn ? 'ডিফল্ট স্টাইল (থিম অনুযায়ী)' : 'Default Theme Style'}
              </option>
              {skills
                .filter((sk) => sk.enabled && sk.category === 'video_style')
                .map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={refVideoInputRef}
              type="file"
              accept="video/*,.mp4,.mov,.webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 24 * 1024 * 1024) {
                  setGenError(
                    isBn
                      ? 'রেফারেন্স ভিডিও ২৪ MB-এর কম হতে হবে।'
                      : 'Reference video must be under 24 MB.'
                  );
                  return;
                }
                setGenError(null);
                setRefVideoFile(file);
                setRefVideoName(file.name);
              }}
            />
            {refVideoFile ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[36px] rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-300">
                <Video className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[160px]">{refVideoName}</span>
                <button
                  type="button"
                  onClick={() => {
                    setRefVideoFile(null);
                    setRefVideoName('');
                  }}
                  aria-label="Clear reference video"
                  className="p-0.5 rounded hover:bg-blue-100 dark:hover:bg-blue-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => refVideoInputRef.current?.click()}
                className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{isBn ? 'ভিডিও থেকে স্টাইল ম্যাচ' : 'Match Style from Video'}</span>
              </button>
            )}
          </div>
        </div>

        {genError && (
          <p className="text-xs text-red-600 dark:text-red-400 pt-1">{genError}</p>
        )}
      </form>

      {/* Main Workspace Split: Remotion Player + MP4 Export on Left, Scene Editor on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Film className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <input
                  type="text"
                  value={storyboard.title}
                  onChange={(e) =>
                    onChangeStoryboard({ ...storyboard, title: e.target.value })
                  }
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-600 focus:outline-none truncate w-full"
                />
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                Remotion · {formatVideoTime(totalSeconds)}
              </span>
            </div>

            {/* Responsive Remotion Player Frame */}
            <div className="w-full rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center">
              <div
                style={{
                  width: '100%',
                  maxWidth: storyboard.aspectRatio === '9:16' ? '340px' : '100%',
                  aspectRatio: `${dims.width} / ${dims.height}`,
                }}
              >
                <Player
                  component={MotionComposition}
                  inputProps={{ storyboard }}
                  durationInFrames={totalFrames}
                  compositionWidth={dims.width}
                  compositionHeight={dims.height}
                  fps={storyboard.fps}
                  controls
                  loop
                  style={{
                    width: '100%',
                    height: '100%',
                  }}
                />
              </div>
            </div>

            {/* Export & Studio Actions */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleExportMp4}
                disabled={isExporting}
                className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {isExporting
                    ? exportStage === 'rendering'
                      ? `${isBn ? 'ফ্রেম ও অডিও প্রস্তুত হচ্ছে' : 'Preparing frames'} ${exportProgress}%`
                      : `${isBn ? 'MP4 এনকোড হচ্ছে' : 'Encoding MP4'} ${exportProgress}%`
                    : storyboard.audioUrl
                    ? isBn
                      ? 'ভয়েসসহ MP4 ডাউনলোড'
                      : 'Export Voice MP4'
                    : isBn
                    ? 'MP4 ডাউনলোড'
                    : 'Download MP4'}
                </span>
              </button>

              <button
                type="button"
                onClick={openYoutubeUploadModal}
                className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Youtube className="w-4 h-4" />
                <span>{isBn ? 'YouTube-এ অটো আপলোড' : 'Auto Upload to YouTube'}</span>
              </button>

              <button
                type="button"
                onClick={openFacebookUploadModal}
                className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>{isBn ? 'Facebook-এ অটো আপলোড' : 'Auto Upload to Facebook'}</span>
              </button>

              <button
                type="button"
                onClick={openLinkedInUploadModal}
                className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Linkedin className="w-4 h-4" />
                <span>{isBn ? 'LinkedIn-এ অটো আপলোড' : 'Auto Upload to LinkedIn'}</span>
              </button>

              <button
                type="button"
                onClick={openTelegramUploadModal}
                className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{isBn ? 'Telegram-এ অটো আপলোড' : 'Auto Upload to Telegram'}</span>
              </button>

              <a
                href="https://studio.youtube.com"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <span>{isBn ? 'YouTube Studio' : 'YT Studio'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <button
                type="button"
                onClick={() =>
                  onSharePromptToChat(
                    isBn
                      ? `"${storyboard.title}" ভিডিওটির বিষয়বস্তু নিয়ে একটি সুন্দর ইমেইল লিখে দাও যেন আমি এটি ক্লায়েন্টকে পাঠাতে পারি।`
                      : `Write a short email introducing my new animation video "${storyboard.title}" so I can send it via Gmail.`
                  )
                }
                className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Mail className="w-4 h-4" />
                <span>{isBn ? 'AI দিয়ে ইমেইল লিখুন' : 'Draft Promo Email'}</span>
              </button>
            </div>

            {isExporting && (
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-150"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            )}

            {exportError && (
              <p className="text-xs text-red-600 dark:text-red-400">{exportError}</p>
            )}

            {mp4Url && !isExporting && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {isBn ? 'MP4 ভিডিও প্রস্তুত হয়েছে' : 'MP4 Ready'}
                  </span>
                  <a
                    href={mp4Url}
                    download={`${
                      storyboard.title
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '') || 'konekt-motion'
                    }.mp4`}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isBn ? 'আবার সেভ করুন' : 'Save MP4'}</span>
                  </a>
                </div>
                <video
                  src={mp4Url}
                  controls
                  playsInline
                  className="w-full max-h-64 rounded-lg bg-black"
                />
              </div>
            )}
          </div>
        </div>

        {/* Scene Editor Column */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isBn ? 'সিন এডিটর (লাইভ টাইমলাইন)' : 'Scene Editor (Timeline Sync)'}
            </h2>
            <button
              type="button"
              onClick={addScene}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isBn ? 'স্লাইড যোগ' : 'Add Scene'}</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
            {storyboard.scenes.map((scene, idx) => {
              const span = sceneTimestamps[idx];
              return (
                <div
                  key={scene.id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {isBn ? `সিন ${idx + 1}` : `Scene ${idx + 1}`} ·{' '}
                      {formatVideoTime(span.start)}–{formatVideoTime(span.end)}
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        value={scene.layout}
                        onChange={(e) =>
                          updateScene(idx, { layout: e.target.value as SceneLayout })
                        }
                        className="min-h-[34px] px-2 py-1 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <option value="title_hero">Title + Follow Click Card</option>
                        <option value="mystery_grid">Mystery Boxes Grid (?)</option>
                        <option value="audio_pulse">Audio Sonar + Equalizer</option>
                        <option value="free_unlock">Free Unlock + Checkmarks</option>
                        <option value="receipt_ticket">Cost Receipt + Free Stamp</option>
                        <option value="comment_box">Live Typing Comment Box</option>
                        <option value="chat_delivery">Messenger Auto Delivery</option>
                        <option value="outro_heart">Outro Heart &amp; Brand</option>
                        <option value="flow_diagram">Workflow Diagram</option>
                        <option value="chart_bar">Animated Bar Chart</option>
                        <option value="chart_trend">Trend Line &amp; Donut</option>
                        <option value="ui_mockup">Live Browser UI Mockup</option>
                        <option value="feature_cards">Feature Cards</option>
                        <option value="metric_highlight">Metric Highlight</option>
                        <option value="step_timeline">Step Timeline</option>
                        <option value="closing_cta">Closing CTA &amp; Click</option>
                      </select>

                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1.0}
                          max={120}
                          step={0.2}
                          value={scene.durationSec}
                          onChange={(e) =>
                            updateScene(idx, {
                              durationSec: Math.min(
                                120,
                                Math.max(1.0, Number(e.target.value) || 2.2)
                              ),
                            })
                          }
                          className="w-16 min-h-[34px] px-2 py-1 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 tabular-nums"
                        />
                        <span className="text-xs text-slate-500">s</span>
                      </div>

                      {storyboard.scenes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeScene(idx)}
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                          aria-label="Remove scene"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={scene.kicker}
                      onChange={(e) => updateScene(idx, { kicker: e.target.value })}
                      placeholder={isBn ? 'টপ ক্যাপসুল (Kicker)' : 'Top capsule kicker'}
                      className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={scene.badgeText || ''}
                      onChange={(e) => updateScene(idx, { badgeText: e.target.value })}
                      placeholder={isBn ? 'স্ট্যাম্প ব্যাজ (যেমন: ফ্রি ✓)' : 'Stamp badge (e.g. Free ✓)'}
                      className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <input
                    type="text"
                    value={scene.headline}
                    onChange={(e) => updateScene(idx, { headline: e.target.value })}
                    placeholder="Headline"
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm font-semibold rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={scene.highlightWord || ''}
                      onChange={(e) => updateScene(idx, { highlightWord: e.target.value })}
                      placeholder={isBn ? 'হাইলাইট শব্দ (লাল/রঙিন)' : 'Highlight word in headline'}
                      className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={scene.caption || ''}
                      onChange={(e) => updateScene(idx, { caption: e.target.value })}
                      placeholder={isBn ? 'নিচের সাবটাইটেল ক্যাপসুল' : 'Bottom subtitle caption'}
                      className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={scene.subtext}
                    onChange={(e) => updateScene(idx, { subtext: e.target.value })}
                    placeholder="Subtext"
                    className="w-full px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                  />

                  {(scene.layout === 'metric_highlight' ||
                    scene.layout === 'title_hero' ||
                    scene.layout === 'ui_mockup') && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={scene.metricValue || ''}
                        onChange={(e) => updateScene(idx, { metricValue: e.target.value })}
                        placeholder={
                          scene.layout === 'ui_mockup' ? 'konekt.studio/live' : '10:00 / 95%'
                        }
                        className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={scene.metricLabel || ''}
                        onChange={(e) => updateScene(idx, { metricLabel: e.target.value })}
                        placeholder="Label / Unit"
                        className="min-h-[38px] px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {(scene.layout === 'chart_bar' || scene.layout === 'chart_trend') && (
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        {isBn
                          ? 'চার্ট ডেটা (প্রতি লাইনে: লেবেল: মান, যেমন: সপ্তাহ ১: 40)'
                          : 'Chart data (one per line: Label: Value)'}
                      </label>
                      <textarea
                        rows={3}
                        value={(scene.chartData || [])
                          .map((pt) => `${pt.label}: ${pt.value}${pt.unit || ''}`)
                          .join('\n')}
                        onChange={(e) => {
                          const parsed = e.target.value
                            .split('\n')
                            .map((line) => line.trim())
                            .filter(Boolean)
                            .slice(0, 6)
                            .map((line, pIdx) => {
                              const parts = line.split(':');
                              const lbl = (parts[0] || `P${pIdx + 1}`).trim();
                              const valRaw = (parts[1] || '50').trim();
                              const numMatch = valRaw.match(/-?\d+(\.\d+)?/);
                              const num = numMatch ? parseFloat(numMatch[0]) : 50;
                              const unit = valRaw.replace(numMatch ? numMatch[0] : '', '').trim();
                              return {
                                label: lbl,
                                value: Number.isFinite(num) ? num : 50,
                                ...(unit ? { unit } : {}),
                              };
                            });
                          updateScene(idx, { chartData: parsed });
                        }}
                        className="w-full px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      {isBn ? 'বুলেট পয়েন্ট (প্রতি লাইনে একটি)' : 'Bullets (one per line)'}
                    </label>
                    <textarea
                      rows={2}
                      value={(scene.bullets || []).join('\n')}
                      onChange={(e) =>
                        updateScene(idx, {
                          bullets: e.target.value
                            .split('\n')
                            .map((b) => b.trim())
                            .filter(Boolean)
                            .slice(0, 4),
                        })
                      }
                      className="w-full px-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Direct YouTube Auto-Upload Confirmation Modal */}
      {showYtModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Youtube className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {isBn ? 'YouTube-এ অটো ভিডিও আপলোড' : 'Auto Upload to YouTube'}
                  </h2>
                  {youtubeChannelTitle && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 truncate">
                      {youtubeChannelTitle}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isUploadingYt}
                onClick={() => setShowYtModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAutoUploadYouTube} className="p-5 space-y-4 overflow-y-auto">
              {!youtubeConnected && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <span>
                    {youtubeConfigured
                      ? isBn
                        ? 'আপলোড শুরু করতে প্রথমে আপনার YouTube চ্যানেল কানেক্ট করুন।'
                        : 'Connect your YouTube channel first to authorize direct video uploads.'
                      : isBn
                      ? 'YouTube OAuth সেটআপ সম্পূর্ণ নয়। Connectors ট্যাব থেকে YOUTUBE_CLIENT_ID ও SECRET সেট করুন।'
                      : 'YouTube OAuth is not configured yet. Set YOUTUBE_CLIENT_ID & YOUTUBE_CLIENT_SECRET in Settings > Secrets.'}
                  </span>
                  {youtubeConfigured && (
                    <button
                      type="button"
                      onClick={onConnectYouTube}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium shrink-0"
                    >
                      {isBn ? 'YouTube কানেক্ট করুন' : 'Connect YouTube'}
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isBn ? 'ভিডিওর টাইটেল' : 'Video Title'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isBn ? 'প্রাইভেসি' : 'Privacy'}
                  </label>
                  <select
                    value={ytPrivacy}
                    onChange={(e) =>
                      setYtPrivacy(e.target.value as 'private' | 'unlisted' | 'public')
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="private">Private</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="public">Public</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'বিবরণ (Description)' : 'Description'}
                </label>
                <textarea
                  rows={4}
                  value={ytDescription}
                  onChange={(e) => setYtDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'ট্যাগ (কমা দিয়ে আলাদা করুন)' : 'Tags (comma-separated)'}
                </label>
                <input
                  type="text"
                  value={ytTagsText}
                  onChange={(e) => setYtTagsText(e.target.value)}
                  placeholder="konekt, ai, animation"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              {isUploadingYt && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {ytStage === 'uploading'
                        ? isBn
                          ? 'YouTube-এ আপলোড হচ্ছে...'
                          : 'Uploading MP4 to YouTube...'
                        : ytStage === 'encoding'
                        ? isBn
                          ? 'MP4 এনকোড হচ্ছে...'
                          : 'Encoding MP4...'
                        : isBn
                        ? 'ভিডিও ফ্রেম প্রস্তুত হচ্ছে...'
                        : 'Preparing frames...'}
                    </span>
                    <span className="tabular-nums">{ytProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-rose-600 transition-all duration-150"
                      style={{ width: `${ytProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {ytError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {ytError}
                </div>
              )}

              {ytResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2 text-xs">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    {isBn
                      ? 'ভিডিও সফলভাবে YouTube-এ আপলোড হয়েছে!'
                      : 'Video uploaded to YouTube successfully!'}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href={ytResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBn ? 'YouTube-এ দেখুন' : 'Watch on YouTube'}</span>
                    </a>
                    <a
                      href={ytResult.studioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBn ? 'YouTube Studio' : 'Edit in Studio'}</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isUploadingYt}
                  onClick={() => setShowYtModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {isBn ? 'বন্ধ করুন' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={isUploadingYt || !youtubeConnected}
                  className="min-h-[44px] px-5 py-2 text-sm font-medium rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white inline-flex items-center justify-center gap-2"
                >
                  {isUploadingYt && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isUploadingYt
                      ? isBn
                        ? 'আপলোড হচ্ছে...'
                        : 'Uploading...'
                      : isBn
                      ? 'কনফার্ম ও আপলোড করুন'
                      : 'Confirm & Upload'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Facebook Page Auto-Upload Confirmation Modal */}
      {showFbModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {isBn ? 'Facebook পেজে অটো ভিডিও আপলোড' : 'Auto Upload to Facebook Page'}
                  </h2>
                  {facebookPages.length > 0 && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 truncate">
                      {facebookPages.find((p) => p.id === (fbPageId || facebookPages[0].id))?.name ||
                        facebookPages[0].name}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isUploadingFb}
                onClick={() => setShowFbModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAutoUploadFacebook} className="p-5 space-y-4 overflow-y-auto">
              {!facebookConnected && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <span>
                    {facebookConfigured
                      ? isBn
                        ? 'আপলোড শুরু করতে প্রথমে আপনার Facebook পেজ কানেক্ট করুন।'
                        : 'Connect your Facebook Page first to authorize direct video uploads.'
                      : isBn
                      ? 'Facebook কানেক্ট করতে Connectors ট্যাব থেকে Meta OAuth অথবা Page Access Token দিন।'
                      : 'Open Connectors to connect via Meta OAuth or paste a Page Access Token.'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {facebookConfigured && (
                      <button
                        type="button"
                        onClick={onConnectFacebook}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
                      >
                        {isBn ? 'Facebook কানেক্ট' : 'Connect Facebook'}
                      </button>
                    )}
                    {onOpenConnectors && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowFbModal(false);
                          onOpenConnectors();
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-medium"
                      >
                        {isBn ? 'Connectors খুলুন' : 'Open Connectors'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {facebookPages.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isBn ? 'Facebook পেজ নির্বাচন করুন' : 'Facebook Page'}
                  </label>
                  <select
                    value={fbPageId || facebookPages[0].id}
                    onChange={(e) => setFbPageId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {facebookPages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.category ? ` (${p.category})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'ভিডিওর টাইটেল' : 'Video Title'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={fbTitle}
                  onChange={(e) => setFbTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'ক্যাপশন / বিবরণ (Description)' : 'Caption / Description'}
                </label>
                <textarea
                  rows={4}
                  value={fbDescription}
                  onChange={(e) => setFbDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              {isUploadingFb && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {fbStage === 'uploading'
                        ? isBn
                          ? 'Facebook পেজে আপলোড হচ্ছে...'
                          : 'Uploading MP4 to Facebook Page...'
                        : fbStage === 'encoding'
                        ? isBn
                          ? 'MP4 এনকোড হচ্ছে...'
                          : 'Encoding MP4...'
                        : isBn
                        ? 'ভিডিও ফ্রেম প্রস্তুত হচ্ছে...'
                        : 'Preparing frames...'}
                    </span>
                    <span className="tabular-nums">{fbProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-150"
                      style={{ width: `${fbProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {fbError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {fbError}
                </div>
              )}

              {fbResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2 text-xs">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    {isBn
                      ? `ভিডিও সফলভাবে "${fbResult.pageName}" পেজে আপলোড হয়েছে!`
                      : `Video uploaded to "${fbResult.pageName}" successfully!`}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href={fbResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBn ? 'Facebook-এ দেখুন' : 'Watch on Facebook'}</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isUploadingFb}
                  onClick={() => setShowFbModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {isBn ? 'বন্ধ করুন' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={isUploadingFb || !facebookConnected}
                  className="min-h-[44px] px-5 py-2 text-sm font-medium rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white inline-flex items-center justify-center gap-2"
                >
                  {isUploadingFb && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isUploadingFb
                      ? isBn
                        ? 'আপলোড হচ্ছে...'
                        : 'Uploading...'
                      : isBn
                      ? 'কনফার্ম ও আপলোড করুন'
                      : 'Confirm & Upload'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct LinkedIn Auto-Upload Confirmation Modal */}
      {showLiModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Linkedin className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {isBn ? 'LinkedIn-এ অটো ভিডিও আপলোড' : 'Auto Upload to LinkedIn'}
                  </h2>
                  {linkedinProfileName && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 truncate">
                      {linkedinProfileName}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isUploadingLi}
                onClick={() => setShowLiModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAutoUploadLinkedIn} className="p-5 space-y-4 overflow-y-auto">
              {!linkedinConnected && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <span>
                    {linkedinConfigured
                      ? isBn
                        ? 'আপলোড শুরু করতে প্রথমে আপনার LinkedIn অ্যাকাউন্ট কানেক্ট করুন।'
                        : 'Connect your LinkedIn profile first to authorize direct video uploads.'
                      : isBn
                      ? 'LinkedIn কানেক্ট করতে Connectors ট্যাব থেকে LinkedIn OAuth অথবা Access Token দিন।'
                      : 'Open Connectors to connect via LinkedIn OAuth or paste an Access Token.'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {linkedinConfigured && (
                      <button
                        type="button"
                        onClick={onConnectLinkedIn}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-medium"
                      >
                        {isBn ? 'LinkedIn কানেক্ট' : 'Connect LinkedIn'}
                      </button>
                    )}
                    {onOpenConnectors && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowLiModal(false);
                          onOpenConnectors();
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-medium"
                      >
                        {isBn ? 'Connectors খুলুন' : 'Open Connectors'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isBn ? 'ভিডিওর টাইটেল' : 'Video Title'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={liTitle}
                    onChange={(e) => setLiTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isBn ? 'ভিজিবিলিটি' : 'Visibility'}
                  </label>
                  <select
                    value={liVisibility}
                    onChange={(e) =>
                      setLiVisibility(e.target.value as 'PUBLIC' | 'CONNECTIONS')
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="PUBLIC">Public</option>
                    <option value="CONNECTIONS">Connections</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'পোস্টের লেখা / ক্যাপশন (Commentary)' : 'Post Text / Caption'}
                </label>
                <textarea
                  rows={4}
                  value={liCommentary}
                  onChange={(e) => setLiCommentary(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              {isUploadingLi && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {liStage === 'uploading'
                        ? isBn
                          ? 'LinkedIn-এ আপলোড ও প্রসেস হচ্ছে...'
                          : 'Uploading & publishing to LinkedIn...'
                        : liStage === 'encoding'
                        ? isBn
                          ? 'MP4 এনকোড হচ্ছে...'
                          : 'Encoding MP4...'
                        : isBn
                        ? 'ভিডিও ফ্রেম প্রস্তুত হচ্ছে...'
                        : 'Preparing frames...'}
                    </span>
                    <span className="tabular-nums">{liProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-700 transition-all duration-150"
                      style={{ width: `${liProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {liError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {liError}
                </div>
              )}

              {liResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2 text-xs">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    {isBn
                      ? `ভিডিও সফলভাবে LinkedIn-এ (${liResult.authorName}) আপলোড ও প্রকাশিত হয়েছে!`
                      : `Video uploaded and published to LinkedIn (${liResult.authorName}) successfully!`}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href={liResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBn ? 'LinkedIn-এ দেখুন' : 'Watch on LinkedIn'}</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isUploadingLi}
                  onClick={() => setShowLiModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {isBn ? 'বন্ধ করুন' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={isUploadingLi || !linkedinConnected}
                  className="min-h-[44px] px-5 py-2 text-sm font-medium rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white inline-flex items-center justify-center gap-2"
                >
                  {isUploadingLi && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isUploadingLi
                      ? isBn
                        ? 'আপলোড হচ্ছে...'
                        : 'Uploading...'
                      : isBn
                      ? 'কনফার্ম ও আপলোড করুন'
                      : 'Confirm & Upload'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Telegram Auto-Upload Modal */}
      {showTgModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Upload Video to Telegram"
        >
          <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Send className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {isBn ? 'Telegram চ্যানেল/গ্রুপে অটো আপলোড' : 'Auto Upload to Telegram'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isUploadingTg}
                onClick={() => setShowTgModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAutoUploadTelegram} className="p-5 space-y-4 overflow-y-auto">
              {telegramConnected && telegramProfile ? (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-center gap-3 text-xs">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-emerald-800 dark:text-emerald-200 font-medium truncate">
                    {isBn ? 'কানেক্টেড Telegram:' : 'Connected Telegram:'} {telegramProfile.name}
                    {telegramProfile.username ? ` (@${telegramProfile.username})` : ''}
                  </span>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-medium">
                    {isBn
                      ? 'ভিডিও আপলোড করতে প্রথমে Connectors ট্যাব থেকে আপনার Telegram অ্যাকাউন্ট (Phone + OTP) কানেক্ট করুন।'
                      : 'Connect your Telegram account in the Connectors tab first before auto-uploading.'}
                  </p>
                  {onOpenConnectors && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowTgModal(false);
                        onOpenConnectors();
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium"
                    >
                      {isBn ? 'Connectors খুলুন' : 'Open Connectors'}
                    </button>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'টার্গেট চ্যানেল / গ্রুপ' : 'Target Channel / Group'}
                </label>
                {telegramProfile && telegramProfile.chats.length > 0 && (
                  <select
                    value={
                      telegramProfile.chats.some((c) => c.id === tgTargetChat)
                        ? tgTargetChat
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        setTgTargetChat(e.target.value);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 py-2 mb-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {telegramProfile.chats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                        {c.username ? ` (@${c.username})` : ''} · {c.type}
                      </option>
                    ))}
                    <option value="__custom__">
                      {isBn ? 'অন্য চ্যানেল / @username লিখুন' : 'Custom @username / ID'}
                    </option>
                  </select>
                )}
                <input
                  type="text"
                  required
                  value={tgTargetChat}
                  onChange={(e) => setTgTargetChat(e.target.value)}
                  placeholder="@mychannel or me"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isBn ? 'ভিডিও ক্যাপশন (Caption)' : 'Video Caption'}
                </label>
                <textarea
                  rows={4}
                  maxLength={1024}
                  value={tgCaption}
                  onChange={(e) => setTgCaption(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              {isUploadingTg && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {tgStage === 'uploading'
                        ? isBn
                          ? 'Telegram-এ ভিডিও আপলোড হচ্ছে...'
                          : 'Uploading video to Telegram...'
                        : tgStage === 'encoding'
                        ? isBn
                          ? 'MP4 এনকোড হচ্ছে...'
                          : 'Encoding MP4...'
                        : isBn
                        ? 'ভিডিও ফ্রেম প্রস্তুত হচ্ছে...'
                        : 'Preparing frames...'}
                    </span>
                    <span className="tabular-nums">{tgProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 transition-all duration-150"
                      style={{ width: `${tgProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {tgError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {tgError}
                </div>
              )}

              {tgResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2 text-xs">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    {isBn
                      ? `ভিডিও সফলভাবে "${tgResult.chatTitle}"-এ আপলোড হয়েছে!`
                      : `Video uploaded to "${tgResult.chatTitle}" successfully!`}
                  </p>
                  {tgResult.url && (
                    <a
                      href={tgResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBn ? 'Telegram-এ দেখুন' : 'View on Telegram'}</span>
                    </a>
                  )}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isUploadingTg}
                  onClick={() => setShowTgModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {isBn ? 'বন্ধ করুন' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={isUploadingTg || !telegramConnected}
                  className="min-h-[44px] px-5 py-2 text-sm font-medium rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white inline-flex items-center justify-center gap-2"
                >
                  {isUploadingTg && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isUploadingTg
                      ? isBn
                        ? 'আপলোড হচ্ছে...'
                        : 'Uploading...'
                      : isBn
                      ? 'কনফার্ম ও আপলোড করুন'
                      : 'Confirm & Upload'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
