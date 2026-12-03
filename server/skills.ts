import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Content, Part } from '@google/genai';
import type {
  SceneLayout,
  VideoHeroVariant,
  VideoMotionPreset,
  VideoStyleSpec,
  VideoThemePreset,
} from '../src/lib/videoStoryboard.ts';

export type SkillCategory = 'video_style' | 'workflow' | 'writing' | 'automation' | 'custom';
export type SkillTriggerMode = 'always' | 'on_demand';

export interface SkillDefinition {
  id: string;
  name: string;
  slug?: string;
  category: SkillCategory;
  description: string;
  instructions: string;
  enabled: boolean;
  triggerMode: SkillTriggerMode;
  videoStyle?: VideoStyleSpec;
  sourceVideoName?: string;
  isBuiltIn?: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.konekt-data');
const SKILLS_FILE = path.join(DATA_DIR, 'skills.json');

const VALID_LAYOUTS = new Set<SceneLayout>([
  'title_hero',
  'mystery_grid',
  'audio_pulse',
  'free_unlock',
  'receipt_ticket',
  'comment_box',
  'chat_delivery',
  'outro_heart',
  'chart_bar',
  'chart_trend',
  'flow_diagram',
  'ui_mockup',
  'feature_cards',
  'metric_highlight',
  'step_timeline',
  'closing_cta',
]);

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getDefaultStarterSkills(): SkillDefinition[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'skill_claude_motion_classic',
      name: 'Claude Motion — Clean Explainer',
      slug: 'claude-motion',
      category: 'video_style',
      description:
        'Clean light pastel Claude Motion style with kinetic typography, animated charts, geometric device/timer mockups, workflow shapes, and crisp explainer pacing.',
      instructions: `Use crisp, airy light-slate pastel canvases (#F6F8FC to #EEF2F9) with deep navy typography (#0F172A), vivid sky-blue (#2563EB) highlight words, and emerald green (#10B981) accents.
Cut scenes dynamically every 1.4–2.2 seconds synced to each spoken phrase.
Sequence visuals naturally:
1. Opening hook with "title_hero" (device mockup + spinning ring + status pill)
2. Problem/concept breakdown with "flow_diagram" or "step_timeline"
3. Data/impact proof using "chart_bar", "chart_trend", or "metric_highlight"
4. Key benefits with "feature_cards"
5. Clean thank-you outro with "outro_heart" or "closing_cta".
Keep headlines short (3–6 words) with a punchy highlightWord and clear bottom subtitle capsule.`,
      enabled: true,
      triggerMode: 'on_demand',
      isBuiltIn: true,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
      videoStyle: {
        baseTheme: 'crisp_light',
        heroVariant: 'claude_device',
        avgSceneDurationSec: 1.8,
        motionPreset: 'kinetic',
        brandSubtitle: 'Claude Motion Style',
        layoutSequence: [
          'title_hero',
          'flow_diagram',
          'chart_bar',
          'chart_trend',
          'feature_cards',
          'metric_highlight',
          'outro_heart',
        ],
        palette: {
          isLight: true,
          bgStart: '#F6F8FC',
          bgEnd: '#EAF0FA',
          orbA: 'rgba(59, 130, 246, 0.24)',
          orbB: 'rgba(16, 185, 129, 0.22)',
          surfaceSolid: '#FFFFFF',
          border: 'rgba(15, 23, 42, 0.10)',
          accent: '#2563EB',
          accentSecondary: '#10B981',
          highlightAccent: '#0284C7',
          capsuleBg: '#0F172A',
          capsuleText: '#F8FAFC',
          textPrimary: '#0F172A',
          textMuted: '#475569',
          success: '#16A34A',
        },
        visualNotes:
          'Claude AI animated explainer look: airy off-white pastel canvas, geometric device frame & spinning stopwatch ring, crisp animated bar/trend charts, connected workflow diagrams, bold highlight words, dark bottom caption pill.',
      },
    },
    {
      id: 'skill_dark_glass_reels',
      name: 'Dark Glass SaaS — Rapid Reels',
      slug: 'dark-glass-reels',
      category: 'video_style',
      description:
        'High-retention Dark Glass Emerald-Cyan short-form explainer style with browser Follow hook, glowing ? mystery cards, sonar audio pulse, FREE unlock, $0 receipt, Messenger delivery & emerald heart outro.',
      instructions: `Use deep midnight navy slate (#060B14 to #0C1A2D) with glowing emerald (#10B981) and bright cyan (#38BDF8) accents.
Cut fast every 1.2–2.4 seconds synced word-for-word to narration:
- Hook -> "title_hero" (browser card + Follow cursor click)
- Numbered list / tools -> "mystery_grid" (glowing ? tiles)
- Emphasis / surprise -> "audio_pulse" (sonar waves)
- Free offer -> "free_unlock" (open padlock + checkmarks)
- Zero cost -> "receipt_ticket" (white receipt + ৳0/$0 + FREE stamp)
- CTA -> "comment_box" + "chat_delivery" -> "outro_heart".`,
      enabled: true,
      triggerMode: 'on_demand',
      isBuiltIn: true,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
      videoStyle: {
        baseTheme: 'emerald_slate',
        heroVariant: 'follow_card',
        avgSceneDurationSec: 1.7,
        motionPreset: 'snappy',
        brandSubtitle: 'Dark Glass Motion',
        layoutSequence: [
          'title_hero',
          'mystery_grid',
          'audio_pulse',
          'free_unlock',
          'receipt_ticket',
          'comment_box',
          'chat_delivery',
          'outro_heart',
        ],
        palette: {
          isLight: false,
          bgStart: '#060B14',
          bgEnd: '#0C1A2D',
          orbA: 'rgba(14, 165, 233, 0.25)',
          orbB: 'rgba(16, 185, 129, 0.26)',
          surfaceSolid: '#0F1C30',
          border: 'rgba(255, 255, 255, 0.14)',
          accent: '#38BDF8',
          accentSecondary: '#10B981',
          highlightAccent: '#38BDF8',
          capsuleBg: 'rgba(6, 11, 20, 0.88)',
          capsuleText: '#F8FAFC',
          textPrimary: '#F8FAFC',
          textMuted: '#94A3B8',
          success: '#22C55E',
        },
        visualNotes:
          '2-Minutes-Data Dark Glass aesthetic: obsidian gradient, glowing cyan/emerald orbs, interactive Follow browser card, mystery grid, receipt ticket, Messenger delivery, and emerald heart outro.',
      },
    },
  ];
}

function loadSkillsFromDisk(): SkillDefinition[] {
  ensureDataDir();
  if (!fs.existsSync(SKILLS_FILE)) {
    const defaults = getDefaultStarterSkills();
    try {
      fs.writeFileSync(SKILLS_FILE, JSON.stringify(defaults, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to write initial skills file:', err);
    }
    return defaults;
  }
  try {
    const raw = fs.readFileSync(SKILLS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SkillDefinition[]) : [];
  } catch (err) {
    console.error('Failed to read skills file:', err);
    return [];
  }
}

function saveSkillsToDisk(skills: SkillDefinition[]): void {
  ensureDataDir();
  fs.writeFileSync(SKILLS_FILE, JSON.stringify(skills, null, 2), 'utf8');
}

function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s.slice(0, 48) || `skill-${Date.now()}`;
}

export function sanitizeVideoStyle(raw?: Partial<VideoStyleSpec> | null): VideoStyleSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const baseTheme: VideoThemePreset =
    raw.baseTheme === 'crisp_light' ||
    raw.baseTheme === 'sunset_amber' ||
    raw.baseTheme === 'midnight_cobalt' ||
    raw.baseTheme === 'emerald_slate'
      ? raw.baseTheme
      : 'emerald_slate';

  const heroVariant: VideoHeroVariant =
    raw.heroVariant === 'claude_device' ? 'claude_device' : 'follow_card';

  const motionPreset: VideoMotionPreset =
    raw.motionPreset === 'smooth' || raw.motionPreset === 'kinetic'
      ? raw.motionPreset
      : 'snappy';

  const avgSceneDurationSec =
    typeof raw.avgSceneDurationSec === 'number' && Number.isFinite(raw.avgSceneDurationSec)
      ? Math.min(4.5, Math.max(1.0, Math.round(raw.avgSceneDurationSec * 10) / 10))
      : 1.8;

  const layoutSequence = Array.isArray(raw.layoutSequence)
    ? raw.layoutSequence
        .map((l) => String(l) as SceneLayout)
        .filter((l) => VALID_LAYOUTS.has(l))
        .slice(0, 12)
    : undefined;

  const pal = raw.palette && typeof raw.palette === 'object' ? raw.palette : undefined;
  const cleanStr = (v: unknown) =>
    typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 64 ? v.trim() : undefined;

  const palette = pal
    ? {
        ...(typeof pal.isLight === 'boolean' ? { isLight: pal.isLight } : {}),
        ...(cleanStr(pal.bgStart) ? { bgStart: cleanStr(pal.bgStart) } : {}),
        ...(cleanStr(pal.bgEnd) ? { bgEnd: cleanStr(pal.bgEnd) } : {}),
        ...(cleanStr(pal.orbA) ? { orbA: cleanStr(pal.orbA) } : {}),
        ...(cleanStr(pal.orbB) ? { orbB: cleanStr(pal.orbB) } : {}),
        ...(cleanStr(pal.surface) ? { surface: cleanStr(pal.surface) } : {}),
        ...(cleanStr(pal.surfaceSolid) ? { surfaceSolid: cleanStr(pal.surfaceSolid) } : {}),
        ...(cleanStr(pal.border) ? { border: cleanStr(pal.border) } : {}),
        ...(cleanStr(pal.accent) ? { accent: cleanStr(pal.accent) } : {}),
        ...(cleanStr(pal.accentSecondary)
          ? { accentSecondary: cleanStr(pal.accentSecondary) }
          : {}),
        ...(cleanStr(pal.highlightAccent)
          ? { highlightAccent: cleanStr(pal.highlightAccent) }
          : {}),
        ...(cleanStr(pal.capsuleBg) ? { capsuleBg: cleanStr(pal.capsuleBg) } : {}),
        ...(cleanStr(pal.capsuleText) ? { capsuleText: cleanStr(pal.capsuleText) } : {}),
        ...(cleanStr(pal.textPrimary) ? { textPrimary: cleanStr(pal.textPrimary) } : {}),
        ...(cleanStr(pal.textMuted) ? { textMuted: cleanStr(pal.textMuted) } : {}),
        ...(cleanStr(pal.success) ? { success: cleanStr(pal.success) } : {}),
      }
    : undefined;

  return {
    baseTheme,
    heroVariant,
    avgSceneDurationSec,
    motionPreset,
    ...(raw.brandSubtitle ? { brandSubtitle: String(raw.brandSubtitle).slice(0, 36) } : {}),
    ...(layoutSequence && layoutSequence.length > 0 ? { layoutSequence } : {}),
    ...(palette && Object.keys(palette).length > 0 ? { palette } : {}),
    ...(raw.visualNotes ? { visualNotes: String(raw.visualNotes).slice(0, 600) } : {}),
  };
}

export function listSkills(): SkillDefinition[] {
  return loadSkillsFromDisk();
}

export function getSkill(id: string): SkillDefinition | undefined {
  if (!id) return undefined;
  return loadSkillsFromDisk().find((s) => s.id === id);
}

export function findSkillByQuery(query: string): SkillDefinition | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const all = loadSkillsFromDisk();
  return (
    all.find((s) => s.id === q) ||
    all.find((s) => s.slug?.toLowerCase() === q) ||
    all.find((s) => s.name.toLowerCase() === q) ||
    all.find((s) => s.name.toLowerCase().includes(q) || s.slug?.toLowerCase().includes(q))
  );
}

export function createSkill(input: {
  name: string;
  slug?: string;
  category?: SkillCategory;
  description?: string;
  instructions: string;
  enabled?: boolean;
  triggerMode?: SkillTriggerMode;
  videoStyle?: Partial<VideoStyleSpec>;
  sourceVideoName?: string;
}): SkillDefinition {
  const skills = loadSkillsFromDisk();
  const now = new Date().toISOString();
  const name = (input.name || 'Custom Skill').trim().slice(0, 80);
  const category: SkillCategory =
    input.category === 'video_style' ||
    input.category === 'workflow' ||
    input.category === 'writing' ||
    input.category === 'automation' ||
    input.category === 'custom'
      ? input.category
      : input.videoStyle
      ? 'video_style'
      : 'workflow';

  const skill: SkillDefinition = {
    id: `skill_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name,
    slug: (input.slug ? slugify(input.slug) : slugify(name)) || undefined,
    category,
    description: (input.description || '').trim().slice(0, 320),
    instructions: (input.instructions || '').trim().slice(0, 8000),
    enabled: input.enabled !== false,
    triggerMode: input.triggerMode === 'always' ? 'always' : 'on_demand',
    ...(input.videoStyle ? { videoStyle: sanitizeVideoStyle(input.videoStyle) } : {}),
    ...(input.sourceVideoName ? { sourceVideoName: String(input.sourceVideoName).slice(0, 120) } : {}),
    isBuiltIn: false,
    usageCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  skills.unshift(skill);
  saveSkillsToDisk(skills);
  return skill;
}

export function updateSkill(
  id: string,
  patch: Partial<{
    name: string;
    slug: string;
    category: SkillCategory;
    description: string;
    instructions: string;
    enabled: boolean;
    triggerMode: SkillTriggerMode;
    videoStyle: Partial<VideoStyleSpec> | null;
    sourceVideoName: string;
  }>
): SkillDefinition | null {
  const skills = loadSkillsFromDisk();
  const idx = skills.findIndex((s) => s.id === id);
  if (idx < 0) return null;

  const existing = skills[idx];
  const updated: SkillDefinition = {
    ...existing,
    ...(typeof patch.name === 'string' && patch.name.trim()
      ? { name: patch.name.trim().slice(0, 80) }
      : {}),
    ...(typeof patch.slug === 'string' ? { slug: slugify(patch.slug) } : {}),
    ...(patch.category ? { category: patch.category } : {}),
    ...(typeof patch.description === 'string'
      ? { description: patch.description.trim().slice(0, 320) }
      : {}),
    ...(typeof patch.instructions === 'string'
      ? { instructions: patch.instructions.trim().slice(0, 8000) }
      : {}),
    ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
    ...(patch.triggerMode === 'always' || patch.triggerMode === 'on_demand'
      ? { triggerMode: patch.triggerMode }
      : {}),
    ...(patch.videoStyle === null
      ? { videoStyle: undefined }
      : patch.videoStyle
      ? { videoStyle: sanitizeVideoStyle({ ...existing.videoStyle, ...patch.videoStyle }) }
      : {}),
    ...(typeof patch.sourceVideoName === 'string'
      ? { sourceVideoName: patch.sourceVideoName.slice(0, 120) }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  skills[idx] = updated;
  saveSkillsToDisk(skills);
  return updated;
}

export function deleteSkill(id: string): boolean {
  const skills = loadSkillsFromDisk();
  const next = skills.filter((s) => s.id !== id);
  if (next.length === skills.length) return false;
  saveSkillsToDisk(next);
  return true;
}

export function incrementSkillUsage(id: string): void {
  if (!id) return;
  const skills = loadSkillsFromDisk();
  const idx = skills.findIndex((s) => s.id === id);
  if (idx < 0) return;
  skills[idx] = {
    ...skills[idx],
    usageCount: (skills[idx].usageCount || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  saveSkillsToDisk(skills);
}

/**
 * Formats taught skills for injection into Chat & Autonomous Scheduler systemInstruction.
 * - Always-active skills get their full instructions injected immediately.
 * - On-demand enabled skills are summarized with their id, category, trigger, and summary so AI applies or triggers them when relevant.
 */
export function formatSkillsForSystemPrompt(): string {
  const enabled = loadSkillsFromDisk().filter((s) => s.enabled);
  if (enabled.length === 0) {
    return 'No custom user skills enabled yet. Use skill_save if the user teaches a new rule, workflow, or video style.';
  }

  const alwaysSkills = enabled.filter((s) => s.triggerMode === 'always');
  const onDemandSkills = enabled.filter((s) => s.triggerMode !== 'always');

  const parts: string[] = [];

  if (alwaysSkills.length > 0) {
    parts.push('ALWAYS-ACTIVE TAUGHT SKILLS (Follow strictly in every relevant task):');
    for (const sk of alwaysSkills) {
      const styleTag = sk.videoStyle
        ? ` [VideoStyle: theme=${sk.videoStyle.baseTheme}, hero=${sk.videoStyle.heroVariant}, cut=${sk.videoStyle.avgSceneDurationSec}s, accent=${sk.videoStyle.palette?.accent || 'default'}]`
        : '';
      parts.push(
        `### SKILL "${sk.name}" (id="${sk.id}", category=${sk.category})${styleTag}\nSummary: ${sk.description}\nInstructions:\n${sk.instructions}`
      );
    }
  }

  if (onDemandSkills.length > 0) {
    parts.push(
      'LEARNED ON-DEMAND SKILLS (Apply automatically when the user mentions the skill name/style or topic; for video_style skills pass skillId to remotion_create_video):'
    );
    for (const sk of onDemandSkills) {
      const styleNote = sk.videoStyle
        ? ` | baseTheme=${sk.videoStyle.baseTheme}, heroVariant=${sk.videoStyle.heroVariant}, avgScene=${sk.videoStyle.avgSceneDurationSec}s, layouts=${(
            sk.videoStyle.layoutSequence || []
          ).join('->')}`
        : '';
      parts.push(
        `- id="${sk.id}" | name="${sk.name}" | category=${sk.category} | ${sk.description}${styleNote}\n  Rule preview: ${sk.instructions.replace(/\s+/g, ' ').slice(0, 320)}`
      );
    }
  }

  return parts.join('\n\n');
}

export function buildVideoPromptFromStyle(
  style?: VideoStyleSpec,
  skillName?: string,
  instructions?: string
): string {
  if (!style && !instructions) return '';
  const lines: string[] = [];
  if (skillName) {
    lines.push(`APPLIED VIDEO STYLE SKILL: "${skillName}"`);
  }
  if (style) {
    if (style.avgSceneDurationSec) {
      lines.push(
        `- Target scene pacing: average ~${style.avgSceneDurationSec}s per scene (fast rhythmic visual switches synced to speech).`
      );
    }
    if (style.heroVariant === 'claude_device') {
      lines.push(
        '- Hero / UI style: Claude Motion crisp geometric device & orbital stopwatch/badge cards ("claude_device" heroVariant).'
      );
    } else if (style.heroVariant === 'follow_card') {
      lines.push(
        '- Hero / UI style: Sleek browser / Follow cursor-click glass card ("follow_card" heroVariant).'
      );
    }
    if (style.layoutSequence && style.layoutSequence.length > 0) {
      lines.push(
        `- Preferred visual layout progression: ${style.layoutSequence.join(' -> ')} (adapt smoothly to the script beats).`
      );
    }
    if (style.palette) {
      lines.push(
        `- Color DNA: ${style.palette.isLight ? 'Light clean canvas' : 'Dark atmospheric canvas'}, bg=${style.palette.bgStart || ''}->${style.palette.bgEnd || ''}, accent=${style.palette.accent || ''}, secondary=${style.palette.accentSecondary || ''}, highlight=${style.palette.highlightAccent || ''}.`
      );
    }
    if (style.visualNotes) {
      lines.push(`- Visual craft notes: ${style.visualNotes}`);
    }
  }
  if (instructions) {
    lines.push(`- Skill choreography instructions:\n${instructions}`);
  }
  return lines.join('\n');
}

export interface VideoAnalysisResult {
  name: string;
  description: string;
  instructions: string;
  videoStyle: VideoStyleSpec;
}

export async function analyzeReferenceVideoToStyleSpec(
  ai: GoogleGenAI,
  params: {
    videoBase64: string;
    mimeType: string;
    name?: string;
    userNote?: string;
    language?: 'bn' | 'en';
  }
): Promise<VideoAnalysisResult> {
  const cleanMime = (params.mimeType || 'video/mp4').split(';')[0].trim().toLowerCase() || 'video/mp4';

  const systemInstruction = `You are a world-class Motion Design Director reverse-engineering a reference video into a reusable "Claude Motion Skill" template.
Watch EVERY visual frame, color gradient, typography choice, layout structure, transition speed, and storytelling rhythm in the attached video carefully.

Extract a precise structured replication blueprint:
1. "name": Catchy 2-5 word skill name (e.g. "${params.name || '2-Minute Dark Glass Explainer'}" or in ${
    params.language === 'en' ? 'English' : 'Bengali/English'
  }).
2. "description": 1-2 sentences describing what makes this animation style distinctive.
3. "instructions": Actionable, step-by-step choreography guide explaining hook timing, scene-change cadence, headline formatting, highlight accent words, visual diagrams/charts/mockups, caption style, and CTA outro so the AI can replicate this EXACT feel on ANY new topic.
4. "baseTheme": Closest foundation preset ("emerald_slate", "midnight_cobalt", "sunset_amber", or "crisp_light").
5. "heroVariant": Pick "claude_device" if the video features clean geometric mockups, floating phone/card frames, charts, orbital rings, or Claude Motion explainer aesthetics; pick "follow_card" if it features social Follow browser cards, hooks, or dark glass creator overlays.
6. "avgSceneDurationSec": Observed average duration per visual beat (e.g. 1.5, 1.8, 2.2, 2.8).
7. "motionPreset": "snappy" (fast cuts & spring pops), "kinetic" (Claude Motion energetic text + shapes), or "smooth" (calm editorial).
8. "layoutSequence": Choose 5 to 8 ordered layouts from ONLY these exact keys that best mirror the video's visual beats:
   "title_hero", "mystery_grid", "audio_pulse", "free_unlock", "receipt_ticket", "comment_box", "chat_delivery", "outro_heart", "chart_bar", "chart_trend", "flow_diagram", "ui_mockup", "feature_cards", "metric_highlight", "step_timeline", "closing_cta".
9. "palette": Extract exact hex colors from the reference video:
   - isLight: true for bright/white/pastel backgrounds, false for dark backgrounds.
   - bgStart, bgEnd: background gradient hex colors (e.g. "#060B14", "#0C1A2D" or "#F7F8FC", "#EAEFF8").
   - surfaceSolid: main card fill hex (e.g. "#FFFFFF" or "#0F1C30").
   - accent: main accent hex (icons, borders, bars).
   - accentSecondary: secondary accent hex.
   - highlightAccent: exact color used for highlighted keywords inside headlines.
   - textPrimary, textMuted: headline and subtext colors.
   - capsuleBg, capsuleText: bottom subtitle pill background & text colors.
   - success: checkmark/badge green or positive hex.
10. "visualNotes": Concise breakdown of motion curves, card framing, lighting, and subtitle placement.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      description: { type: Type.STRING },
      instructions: { type: Type.STRING },
      baseTheme: { type: Type.STRING },
      heroVariant: { type: Type.STRING },
      avgSceneDurationSec: { type: Type.NUMBER },
      motionPreset: { type: Type.STRING },
      brandSubtitle: { type: Type.STRING },
      layoutSequence: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      palette: {
        type: Type.OBJECT,
        properties: {
          isLight: { type: Type.BOOLEAN },
          bgStart: { type: Type.STRING },
          bgEnd: { type: Type.STRING },
          surfaceSolid: { type: Type.STRING },
          accent: { type: Type.STRING },
          accentSecondary: { type: Type.STRING },
          highlightAccent: { type: Type.STRING },
          capsuleBg: { type: Type.STRING },
          capsuleText: { type: Type.STRING },
          textPrimary: { type: Type.STRING },
          textMuted: { type: Type.STRING },
          success: { type: Type.STRING },
        },
      },
      visualNotes: { type: Type.STRING },
    },
    required: [
      'name',
      'description',
      'instructions',
      'baseTheme',
      'heroVariant',
      'avgSceneDurationSec',
      'layoutSequence',
      'palette',
      'visualNotes',
    ],
  };

  const parts: Part[] = [
    {
      inlineData: {
        mimeType: cleanMime,
        data: params.videoBase64,
      },
    },
    {
      text: [
        params.name ? `Preferred Skill Name: ${params.name}` : '',
        params.userNote ? `User Notes: ${params.userNote}` : '',
        params.language === 'en'
          ? 'Analyze this reference video and extract a complete reusable motion design Skill specification.'
          : 'এই রেফারেন্স ভিডিওটির রঙ, অ্যানিমেশন ধরন, সিন পরিবর্তনের গতি, টেক্সট ও শেপ স্টাইল বিশ্লেষণ করে একটি পূর্ণাঙ্গ reusable Skill তৈরি করো।',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  const contents: Content[] = [{ role: 'user', parts }];

  let resp;
  try {
    resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema,
      },
    });
  } catch {
    resp = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema,
      },
    });
  }

  const parsed = JSON.parse((resp.text || '{}').trim()) as {
    name?: string;
    description?: string;
    instructions?: string;
    baseTheme?: string;
    heroVariant?: string;
    avgSceneDurationSec?: number;
    motionPreset?: string;
    brandSubtitle?: string;
    layoutSequence?: string[];
    palette?: Record<string, unknown>;
    visualNotes?: string;
  };

  const videoStyle = sanitizeVideoStyle({
    baseTheme: parsed.baseTheme as VideoThemePreset,
    heroVariant: parsed.heroVariant as VideoHeroVariant,
    avgSceneDurationSec: parsed.avgSceneDurationSec,
    motionPreset: parsed.motionPreset as VideoMotionPreset,
    brandSubtitle: parsed.brandSubtitle,
    layoutSequence: parsed.layoutSequence as SceneLayout[],
    palette: parsed.palette,
    visualNotes: parsed.visualNotes,
  }) || {
    baseTheme: 'emerald_slate',
    heroVariant: 'follow_card',
    avgSceneDurationSec: 1.8,
    motionPreset: 'snappy',
  };

  return {
    name: (params.name || parsed.name || 'Learned Video Style').trim().slice(0, 80),
    description: (parsed.description || 'Animation style learned from uploaded reference video.').trim(),
    instructions: (parsed.instructions || 'Replicate the exact pacing, visual cadence, and color highlights of the reference video.').trim(),
    videoStyle,
  };
}
