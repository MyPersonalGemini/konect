export type VideoAspectRatio = '16:9' | '9:16' | '1:1';

export type VideoThemePreset = 'midnight_cobalt' | 'emerald_slate' | 'sunset_amber' | 'crisp_light';

export type SceneLayout =
  | 'title_hero'
  | 'mystery_grid'
  | 'audio_pulse'
  | 'free_unlock'
  | 'receipt_ticket'
  | 'comment_box'
  | 'chat_delivery'
  | 'outro_heart'
  | 'chart_bar'
  | 'chart_trend'
  | 'flow_diagram'
  | 'ui_mockup'
  | 'feature_cards'
  | 'metric_highlight'
  | 'step_timeline'
  | 'closing_cta';

export interface ChartDataPoint {
  label: string;
  value: number;
  unit?: string;
  color?: string;
}

export interface FlowStepNode {
  title: string;
  subtitle?: string;
  status?: 'done' | 'active' | 'next';
}

export interface VideoScene {
  id: string;
  layout: SceneLayout;
  durationSec: number;
  kicker: string;
  headline: string;
  highlightWord?: string;
  subtext: string;
  caption?: string;
  badgeText?: string;
  bullets: string[];
  metricValue?: string;
  metricLabel?: string;
  chartData?: ChartDataPoint[];
  steps?: FlowStepNode[];
}

export type VideoHeroVariant = 'follow_card' | 'claude_device';

export type VideoMotionPreset = 'snappy' | 'smooth' | 'kinetic';

export interface VideoStylePaletteOverride {
  isLight?: boolean;
  bgStart?: string;
  bgEnd?: string;
  orbA?: string;
  orbB?: string;
  surface?: string;
  surfaceSolid?: string;
  border?: string;
  accent?: string;
  accentSecondary?: string;
  highlightAccent?: string;
  accentSoft?: string;
  capsuleBg?: string;
  capsuleText?: string;
  textPrimary?: string;
  textMuted?: string;
  success?: string;
  successSoft?: string;
}

export interface VideoStyleSpec {
  baseTheme?: VideoThemePreset;
  heroVariant?: VideoHeroVariant;
  avgSceneDurationSec?: number;
  motionPreset?: VideoMotionPreset;
  brandSubtitle?: string;
  layoutSequence?: SceneLayout[];
  palette?: VideoStylePaletteOverride;
  visualNotes?: string;
}

export interface VideoStoryboard {
  title: string;
  aspectRatio: VideoAspectRatio;
  fps: number;
  theme: VideoThemePreset;
  scenes: VideoScene[];
  /** Optional learned Skill ID & custom animation style specification */
  styleSkillId?: string;
  styleSkillName?: string;
  customStyle?: VideoStyleSpec;
  /** Browser object/data URL for live Remotion Player audio playback */
  audioUrl?: string;
  audioName?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
  /** Raw base64 audio kept for AI voice-to-scene analysis */
  audioDataBase64?: string;
}

export const VIDEO_DIMENSIONS: Record<VideoAspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 960, height: 960 },
};

export interface ThemePalette {
  isLight: boolean;
  bgStart: string;
  bgEnd: string;
  orbA: string;
  orbB: string;
  surface: string;
  surfaceSolid: string;
  border: string;
  accent: string;
  accentSecondary: string;
  highlightAccent: string;
  accentSoft: string;
  capsuleBg: string;
  capsuleText: string;
  textPrimary: string;
  textMuted: string;
  success: string;
  successSoft: string;
}

export const THEME_PALETTES: Record<VideoThemePreset, ThemePalette> = {
  emerald_slate: {
    isLight: false,
    bgStart: '#060B14',
    bgEnd: '#0C1A2D',
    orbA: 'rgba(14, 165, 233, 0.25)',
    orbB: 'rgba(16, 185, 129, 0.26)',
    surface: 'rgba(16, 28, 46, 0.78)',
    surfaceSolid: '#0F1C30',
    border: 'rgba(255, 255, 255, 0.14)',
    accent: '#38BDF8',
    accentSecondary: '#10B981',
    highlightAccent: '#38BDF8',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    capsuleBg: 'rgba(6, 11, 20, 0.88)',
    capsuleText: '#F8FAFC',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    success: '#22C55E',
    successSoft: 'rgba(34, 197, 94, 0.16)',
  },
  midnight_cobalt: {
    isLight: false,
    bgStart: '#070B18',
    bgEnd: '#101B36',
    orbA: 'rgba(59, 130, 246, 0.28)',
    orbB: 'rgba(139, 92, 246, 0.24)',
    surface: 'rgba(17, 25, 48, 0.80)',
    surfaceSolid: '#121C36',
    border: 'rgba(148, 163, 184, 0.20)',
    accent: '#60A5FA',
    accentSecondary: '#A78BFA',
    highlightAccent: '#38BDF8',
    accentSoft: 'rgba(96, 165, 250, 0.18)',
    capsuleBg: 'rgba(9, 14, 28, 0.90)',
    capsuleText: '#F8FAFC',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    success: '#34D399',
    successSoft: 'rgba(52, 211, 153, 0.16)',
  },
  sunset_amber: {
    isLight: false,
    bgStart: '#140C0B',
    bgEnd: '#261410',
    orbA: 'rgba(245, 158, 11, 0.26)',
    orbB: 'rgba(244, 63, 94, 0.20)',
    surface: 'rgba(38, 22, 18, 0.80)',
    surfaceSolid: '#241410',
    border: 'rgba(253, 186, 116, 0.22)',
    accent: '#FBBF24',
    accentSecondary: '#FB7185',
    highlightAccent: '#F59E0B',
    accentSoft: 'rgba(245, 158, 11, 0.18)',
    capsuleBg: 'rgba(24, 12, 8, 0.90)',
    capsuleText: '#FEF3C7',
    textPrimary: '#FFFBEB',
    textMuted: '#FDE68A',
    success: '#4ADE80',
    successSoft: 'rgba(74, 222, 128, 0.16)',
  },
  crisp_light: {
    isLight: true,
    bgStart: '#F6F8FC',
    bgEnd: '#EEF2F9',
    orbA: 'rgba(147, 197, 253, 0.34)',
    orbB: 'rgba(253, 186, 116, 0.28)',
    surface: 'rgba(255, 255, 255, 0.94)',
    surfaceSolid: '#FFFFFF',
    border: 'rgba(15, 23, 42, 0.10)',
    accent: '#2563EB',
    accentSecondary: '#10B981',
    highlightAccent: '#0284C7',
    accentSoft: 'rgba(37, 99, 235, 0.12)',
    capsuleBg: '#0F172A',
    capsuleText: '#F8FAFC',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    success: '#16A34A',
    successSoft: 'rgba(22, 163, 74, 0.14)',
  },
};

function hexToRgba(hex: string, alpha: number): string | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return null;
}

export function resolveStoryboardPalette(storyboard: {
  theme?: VideoThemePreset;
  customStyle?: VideoStyleSpec;
}): ThemePalette {
  const effectiveTheme =
    storyboard.customStyle?.baseTheme || storyboard.theme || 'emerald_slate';
  const base = THEME_PALETTES[effectiveTheme] || THEME_PALETTES.emerald_slate;
  const ov = storyboard.customStyle?.palette;
  if (!ov) return base;

  const isLight = typeof ov.isLight === 'boolean' ? ov.isLight : base.isLight;
  const accent = ov.accent || base.accent;
  const success = ov.success || base.success;
  const accentSoft =
    ov.accentSoft || hexToRgba(accent, isLight ? 0.12 : 0.18) || base.accentSoft;
  const successSoft =
    ov.successSoft || hexToRgba(success, 0.16) || base.successSoft;
  const orbA =
    ov.orbA || hexToRgba(accent, isLight ? 0.24 : 0.25) || base.orbA;
  const orbB =
    ov.orbB ||
    hexToRgba(ov.accentSecondary || base.accentSecondary, isLight ? 0.22 : 0.24) ||
    base.orbB;
  const surfaceSolid = ov.surfaceSolid || (isLight ? '#FFFFFF' : base.surfaceSolid);
  const surface =
    ov.surface ||
    hexToRgba(surfaceSolid, isLight ? 0.94 : 0.84) ||
    base.surface;

  return {
    isLight,
    bgStart: ov.bgStart || base.bgStart,
    bgEnd: ov.bgEnd || base.bgEnd,
    orbA,
    orbB,
    surface,
    surfaceSolid,
    border: ov.border || (isLight ? 'rgba(15, 23, 42, 0.11)' : base.border),
    accent,
    accentSecondary: ov.accentSecondary || base.accentSecondary,
    highlightAccent: ov.highlightAccent || accent || base.highlightAccent,
    accentSoft,
    capsuleBg: ov.capsuleBg || base.capsuleBg,
    capsuleText: ov.capsuleText || base.capsuleText,
    textPrimary: ov.textPrimary || (isLight ? '#0F172A' : '#F8FAFC'),
    textMuted: ov.textMuted || (isLight ? '#475569' : '#94A3B8'),
    success,
    successSoft,
  };
}

export function getTotalDurationSec(storyboard: VideoStoryboard): number {
  const sceneSum = storyboard.scenes.reduce(
    (sum, s) => sum + Math.max(1.0, Number(s.durationSec) || 2.5),
    0
  );
  if (storyboard.audioDurationSec && storyboard.audioDurationSec > 1) {
    return Math.max(sceneSum, storyboard.audioDurationSec);
  }
  return Math.max(1.5, sceneSum);
}

export function getTotalDurationFrames(storyboard: VideoStoryboard): number {
  const fps = storyboard.fps || 30;
  return Math.max(30, Math.round(getTotalDurationSec(storyboard) * fps));
}

export function syncScenesToDuration(
  scenes: VideoScene[],
  targetTotalSec: number
): VideoScene[] {
  if (scenes.length === 0 || !Number.isFinite(targetTotalSec) || targetTotalSec <= 1) {
    return scenes;
  }

  const currentTotal = scenes.reduce(
    (acc, s) => acc + Math.max(1.0, Number(s.durationSec) || 2.5),
    0
  );
  if (currentTotal <= 0) return scenes;

  const scale = targetTotalSec / currentTotal;
  const scaled = scenes.map((s) => ({
    ...s,
    durationSec: Math.max(1.0, Math.round((Number(s.durationSec) || 2.5) * scale * 10) / 10),
  }));

  const newSum = scaled.reduce((acc, s) => acc + s.durationSec, 0);
  const diff = Math.round((targetTotalSec - newSum) * 10) / 10;
  if (Math.abs(diff) > 0 && scaled.length > 0) {
    const lastIdx = scaled.length - 1;
    scaled[lastIdx] = {
      ...scaled[lastIdx],
      durationSec: Math.max(1.0, Math.round((scaled[lastIdx].durationSec + diff) * 10) / 10),
    };
  }

  return scaled;
}

export function formatVideoTime(totalSec: number): string {
  const clamped = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createDefaultStoryboard(lang: 'bn' | 'en'): VideoStoryboard {
  if (lang === 'bn') {
    return {
      title: 'Konekt Studio',
      aspectRatio: '16:9',
      fps: 30,
      theme: 'emerald_slate',
      scenes: [
        {
          id: 'scene_1',
          layout: 'title_hero',
          durationSec: 2.2,
          kicker: 'দ্রুত শুরু',
          headline: 'শুধুমাত্র একটি ক্লিক',
          highlightWord: 'একটি ক্লিক',
          subtext: 'কোডিং ছাড়াই অটোমেটেড ভিডিও',
          caption: 'আপনি দিবেন শুধুমাত্র একটি কমান্ড',
          badgeText: '+ Follow',
          metricValue: 'Konekt Studio',
          metricLabel: 'AI Video Engine',
          bullets: [],
        },
        {
          id: 'scene_2',
          layout: 'mystery_grid',
          durationSec: 2.8,
          kicker: 'আমাদের টিম',
          headline: '১০টি স্মার্ট এআই টুলস',
          highlightWord: '১০টি স্মার্ট',
          subtext: '১০টি সিক্রেট বক্স',
          caption: 'আর আমাদের সিস্টেম তৈরি করবে প্রো অ্যানিমেশন',
          badgeText: 'আপনার জন্য',
          metricValue: '10',
          bullets: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'],
        },
        {
          id: 'scene_3',
          layout: 'audio_pulse',
          durationSec: 2.0,
          kicker: 'ভয়েস সিঙ্ক',
          headline: 'হ্যাঁ, ঠিকই শুনেছেন',
          highlightWord: 'ঠিকই শুনেছেন',
          subtext: 'কথার সাথে সাথে অ্যানিমেশন',
          caption: 'হ্যাঁ, আপনি ঠিকই শুনেছেন',
          bullets: [],
        },
        {
          id: 'scene_4',
          layout: 'free_unlock',
          durationSec: 2.4,
          kicker: 'সম্পূর্ণ আনলক',
          headline: 'সবকিছু একদম ফ্রি',
          highlightWord: 'একদম ফ্রি',
          subtext: 'সব টুল ব্যবহার করুন একদম ফ্রিতে',
          caption: 'এখানে সবকিছুই ব্যবহার করতে পারবেন সহজে',
          metricValue: 'FREE',
          bullets: ['ফ্রি এআই টুলস', 'স্বয়ংক্রিয় ভয়েস ও ভিডিও'],
        },
        {
          id: 'scene_5',
          layout: 'receipt_ticket',
          durationSec: 2.2,
          kicker: 'খরচের হিসাব',
          headline: 'এক টাকাও খরচ হবে না',
          highlightWord: 'খরচ হবে না',
          subtext: 'মোট খরচ',
          caption: 'এক টাকাও বাড়তি খরচ করতে হবে না',
          metricValue: '৳০',
          metricLabel: 'মোট খরচ',
          badgeText: 'FREE',
          bullets: ['সম্পূর্ণ ফ্রি'],
        },
        {
          id: 'scene_6',
          layout: 'comment_box',
          durationSec: 2.2,
          kicker: 'কমেন্ট অ্যাকশন',
          headline: 'কমেন্টে লিখুন টুলস',
          highlightWord: 'টুলস',
          subtext: 'আপনার মতামত জানান',
          caption: 'এখনই কমেন্টে লিখে দিন আপনার বিষয়',
          metricValue: 'টুলস',
          metricLabel: 'কমেন্ট',
          bullets: [],
        },
        {
          id: 'scene_7',
          layout: 'chat_delivery',
          durationSec: 2.4,
          kicker: 'অটো ডেলিভারি',
          headline: 'আপনার মেসেঞ্জারে পৌঁছে যাবে',
          highlightWord: 'মেসেঞ্জারে পৌঁছে যাবে',
          subtext: 'নতুন মেসেজ',
          caption: 'আমাদের সিস্টেম সরাসরি পৌঁছে দেবে',
          metricValue: 'Messenger',
          metricLabel: 'আমাদের টিম',
          badgeText: 'পাঠানো হয়েছে ✓',
          bullets: ['১০টি ফ্রি এআই টুলস'],
        },
        {
          id: 'scene_8',
          layout: 'outro_heart',
          durationSec: 2.2,
          kicker: 'Konekt Studio',
          headline: 'ধন্যবাদ',
          highlightWord: 'ধন্যবাদ',
          subtext: 'স্মার্ট অটোমেশন সবসময়',
          caption: 'ধন্যবাদ সাথে থাকার জন্য',
          bullets: [],
        },
      ],
    };
  }

  return {
    title: 'Konekt Studio',
    aspectRatio: '16:9',
    fps: 30,
    theme: 'emerald_slate',
    scenes: [
      {
        id: 'scene_1',
        layout: 'title_hero',
        durationSec: 2.2,
        kicker: 'Quick Start',
        headline: 'Just One Follow Away',
        highlightWord: 'One Follow',
        subtext: 'Automated AI motion videos in seconds',
        caption: 'All it takes is a single click',
        badgeText: '+ Follow',
        metricValue: 'Konekt Studio',
        metricLabel: 'AI Motion Engine',
        bullets: [],
      },
      {
        id: 'scene_2',
        layout: 'mystery_grid',
        durationSec: 2.8,
        kicker: 'Our Team',
        headline: '10 Free AI Tools',
        highlightWord: '10 Free',
        subtext: '10 secret tools',
        caption: 'Unlock 10 curated tools automatically',
        badgeText: 'For You',
        metricValue: '10',
        bullets: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'],
      },
      {
        id: 'scene_3',
        layout: 'audio_pulse',
        durationSec: 2.0,
        kicker: 'Voice Sync',
        headline: 'Yes, You Heard Right',
        highlightWord: 'Heard Right',
        subtext: 'Animations timed to every word',
        caption: 'Yes, you heard that right',
        bullets: [],
      },
      {
        id: 'scene_4',
        layout: 'free_unlock',
        durationSec: 2.4,
        kicker: 'Instant Access',
        headline: 'Everything Completely Free',
        highlightWord: 'Completely Free',
        subtext: 'Zero setup required',
        caption: 'Use every tool freely without limits',
        metricValue: 'FREE',
        bullets: ['Free AI Tools', 'Auto Voice & Video Sync'],
      },
      {
        id: 'scene_5',
        layout: 'receipt_ticket',
        durationSec: 2.2,
        kicker: 'Cost Breakdown',
        headline: 'Zero Cost To Start',
        highlightWord: 'Zero Cost',
        subtext: 'Total Cost',
        caption: 'You will not spend a single penny',
        metricValue: '$0',
        metricLabel: 'Total Cost',
        badgeText: 'FREE',
        bullets: ['100% Free Access'],
      },
      {
        id: 'scene_6',
        layout: 'comment_box',
        durationSec: 2.2,
        kicker: 'Comment Action',
        headline: 'Comment Tools Below',
        highlightWord: 'Tools',
        subtext: 'Leave a quick reply',
        caption: 'Type Tools in the comments right now',
        metricValue: 'Tools',
        metricLabel: 'Comment',
        bullets: [],
      },
      {
        id: 'scene_7',
        layout: 'chat_delivery',
        durationSec: 2.4,
        kicker: 'Auto Delivery',
        headline: 'Sent Right To Your Inbox',
        highlightWord: 'Your Inbox',
        subtext: 'New Message',
        caption: 'Delivered automatically straight to your inbox',
        metricValue: 'Messenger',
        metricLabel: 'Our Team',
        badgeText: 'Sent ✓',
        bullets: ['10 Free AI Tools Guide'],
      },
      {
        id: 'scene_8',
        layout: 'outro_heart',
        durationSec: 2.2,
        kicker: 'Konekt Studio',
        headline: 'Thank You',
        highlightWord: 'Thank You',
        subtext: 'Smart motion every time',
        caption: 'Thank you for watching',
        bullets: [],
      },
    ],
  };
}

