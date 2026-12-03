import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Film,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  Language,
  SkillCategory,
  SkillDefinition,
  SkillTriggerMode,
} from '../types.ts';
import type { VideoHeroVariant, VideoStyleSpec, VideoThemePreset } from '../lib/videoStoryboard.ts';

interface SkillsPanelProps {
  skills: SkillDefinition[];
  loading: boolean;
  language: Language;
  onRefresh: () => Promise<void> | void;
  onSkillCreatedOrUpdated: (skill: SkillDefinition) => void;
  onSkillDeleted: (id: string) => void;
  onApplyVideoSkill: (skill: SkillDefinition) => void;
  onTestSkillInChat: (skill: SkillDefinition) => void;
}

const MAX_REF_VIDEO_BYTES = 24 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = typeof reader.result === 'string' ? reader.result : '';
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error('Failed to read video file'));
    reader.readAsDataURL(file);
  });
}

function categoryLabel(cat: SkillCategory, isBn: boolean): string {
  switch (cat) {
    case 'video_style':
      return isBn ? 'ভিডিও অ্যানিমেশন স্টাইল' : 'Video Style';
    case 'workflow':
      return isBn ? 'কাজের নিয়ম (Workflow)' : 'Workflow';
    case 'writing':
      return isBn ? 'স্ক্রিপ্ট ও লেখা' : 'Writing';
    case 'automation':
      return isBn ? 'অটোমেশন' : 'Automation';
    default:
      return isBn ? 'কাস্টম স্কিল' : 'Custom';
  }
}

export const SkillsPanel: React.FC<SkillsPanelProps> = ({
  skills,
  loading,
  language,
  onRefresh,
  onSkillCreatedOrUpdated,
  onSkillDeleted,
  onApplyVideoSkill,
  onTestSkillInChat,
}) => {
  const isBn = language === 'bn';
  const [filterCat, setFilterCat] = useState<'all' | 'video_style' | 'rules'>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Teach / Edit Skill Modal State
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<SkillCategory>('workflow');
  const [formTriggerMode, setFormTriggerMode] = useState<SkillTriggerMode>('always');
  const [formDescription, setFormDescription] = useState('');
  const [formInstructions, setFormInstructions] = useState('');
  const [formBaseTheme, setFormBaseTheme] = useState<VideoThemePreset>('emerald_slate');
  const [formHeroVariant, setFormHeroVariant] = useState<VideoHeroVariant>('claude_device');
  const [formAvgSec, setFormAvgSec] = useState<number>(1.8);
  const [formAccentColor, setFormAccentColor] = useState<string>('#38BDF8');
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Learn Style from Video Modal State
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoNameInput, setVideoNameInput] = useState('');
  const [videoNoteInput, setVideoNoteInput] = useState('');
  const [videoTriggerMode, setVideoTriggerMode] = useState<SkillTriggerMode>('on_demand');
  const [isAnalyzingVideo, setIsAnalyzingVideo] = useState(false);
  const [videoAnalyzeError, setVideoAnalyzeError] = useState<string | null>(null);
  const [justLearnedSkill, setJustLearnedSkill] = useState<SkillDefinition | null>(null);
  const refVideoInputRef = useRef<HTMLInputElement | null>(null);

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skills.filter((s) => {
      if (filterCat === 'video_style' && s.category !== 'video_style') return false;
      if (filterCat === 'rules' && s.category === 'video_style') return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.instructions.toLowerCase().includes(q)
      );
    });
  }, [skills, filterCat, search]);

  const activeCount = useMemo(() => skills.filter((s) => s.enabled).length, [skills]);
  const videoStyleCount = useMemo(
    () => skills.filter((s) => s.category === 'video_style').length,
    [skills]
  );
  const totalUses = useMemo(
    () => skills.reduce((sum, s) => sum + (s.usageCount || 0), 0),
    [skills]
  );

  const openCreateModal = (presetCategory: SkillCategory = 'workflow') => {
    setEditingId(null);
    setFormName('');
    setFormCategory(presetCategory);
    setFormTriggerMode(presetCategory === 'video_style' ? 'on_demand' : 'always');
    setFormDescription('');
    setFormInstructions('');
    setFormBaseTheme('crisp_light');
    setFormHeroVariant('claude_device');
    setFormAvgSec(1.8);
    setFormAccentColor('#2563EB');
    setErrorMsg(null);
    setShowEditorModal(true);
  };

  const openEditModal = (sk: SkillDefinition) => {
    setEditingId(sk.id);
    setFormName(sk.name);
    setFormCategory(sk.category);
    setFormTriggerMode(sk.triggerMode);
    setFormDescription(sk.description);
    setFormInstructions(sk.instructions);
    setFormBaseTheme(sk.videoStyle?.baseTheme || 'emerald_slate');
    setFormHeroVariant(sk.videoStyle?.heroVariant || 'follow_card');
    setFormAvgSec(sk.videoStyle?.avgSceneDurationSec || 1.8);
    setFormAccentColor(sk.videoStyle?.palette?.accent || '#38BDF8');
    setErrorMsg(null);
    setShowEditorModal(true);
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formInstructions.trim() || isSavingForm) return;
    setIsSavingForm(true);
    setErrorMsg(null);

    try {
      const existing = editingId ? skills.find((s) => s.id === editingId) : undefined;
      const videoStyle: VideoStyleSpec | undefined =
        formCategory === 'video_style'
          ? {
              ...(existing?.videoStyle || {}),
              baseTheme: formBaseTheme,
              heroVariant: formHeroVariant,
              avgSceneDurationSec: Number(formAvgSec) || 1.8,
              palette: {
                ...(existing?.videoStyle?.palette || {}),
                isLight: formBaseTheme === 'crisp_light',
                accent: formAccentColor || undefined,
                highlightAccent: formAccentColor || undefined,
              },
            }
          : undefined;

      const res = await fetch(editingId ? `/api/skills/${editingId}` : '/api/skills', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formName.trim(),
          category: formCategory,
          triggerMode: formTriggerMode,
          description: formDescription.trim(),
          instructions: formInstructions.trim(),
          ...(videoStyle ? { videoStyle } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save skill');
      if (data.skill) onSkillCreatedOrUpdated(data.skill);
      setShowEditorModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save skill');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleToggleEnabled = async (sk: SkillDefinition) => {
    setBusyId(sk.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/skills/${sk.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !sk.enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to toggle skill');
      if (data.skill) onSkillCreatedOrUpdated(data.skill);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update skill');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (sk: SkillDefinition) => {
    setBusyId(sk.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/skills/${sk.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete skill');
      onSkillDeleted(sk.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete skill');
    } finally {
      setBusyId(null);
    }
  };

  const openVideoLearnModal = () => {
    setVideoFile(null);
    setVideoNameInput('');
    setVideoNoteInput('');
    setVideoTriggerMode('on_demand');
    setVideoAnalyzeError(null);
    setJustLearnedSkill(null);
    setShowVideoModal(true);
  };

  const handleAnalyzeReferenceVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile || isAnalyzingVideo) return;
    if (videoFile.size > MAX_REF_VIDEO_BYTES) {
      setVideoAnalyzeError(
        isBn
          ? 'ভিডিও ফাইল ২৪ MB-এর চেয়ে ছোট হতে হবে।'
          : 'Reference video file must be under 24 MB.'
      );
      return;
    }

    setIsAnalyzingVideo(true);
    setVideoAnalyzeError(null);
    setJustLearnedSkill(null);
    try {
      const videoBase64 = await readFileAsBase64(videoFile);
      const mimeType = (videoFile.type || 'video/mp4').split(';')[0].trim() || 'video/mp4';

      const res = await fetch('/api/skills/analyze-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoBase64,
          mimeType,
          name: videoNameInput.trim() || undefined,
          userNote: videoNoteInput.trim() || undefined,
          sourceVideoName: videoFile.name,
          language,
          autoSave: true,
          triggerMode: videoTriggerMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to analyze reference video');
      if (data.skill) {
        onSkillCreatedOrUpdated(data.skill);
        setJustLearnedSkill(data.skill);
      }
    } catch (err) {
      setVideoAnalyzeError(
        err instanceof Error
          ? err.message
          : isBn
          ? 'ভিডিও বিশ্লেষণ করা যায়নি। আবার চেষ্টা করুন।'
          : 'Failed to analyze video style.'
      );
    } finally {
      setIsAnalyzingVideo(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isBn ? 'AI স্কিলস ও ভিডিও স্টাইল লার্নিং' : 'AI Skills & Video Style Memory'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {isBn
              ? 'Claude AI-এর মতোই আপনার পছন্দের কাজের নিয়ম, স্ক্রিপ্ট স্টাইল কিংবা যেকোনো রেফারেন্স ভিডিও আপলোড করে অ্যানিমেশন স্টাইল শেখান—চ্যাট ও সিডিউল অটোমেশনে সবসময় মনে রাখবে।'
              : 'Teach custom workflow rules, writing guidelines, or upload any reference video so the AI replicates its exact Claude Motion animation style across Chat and Schedules.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openVideoLearnModal}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Video className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isBn ? 'ভিডিও থেকে স্টাইল শেখান' : 'Learn from Video'}</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal('workflow')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? 'নতুন স্কিল শেখান' : 'Teach Skill'}</span>
          </button>
        </div>
      </div>

      {/* Summary Bar + Filter Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
          <span>
            <strong className="font-semibold text-slate-900 dark:text-slate-100">{activeCount}</strong>{' '}
            {isBn ? 'সক্রিয় স্কিল' : 'active'}
          </span>
          <span>·</span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-slate-100">{videoStyleCount}</strong>{' '}
            {isBn ? 'ভিডিও স্টাইল' : 'video styles'}
          </span>
          <span>·</span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-slate-100">{totalUses}</strong>{' '}
            {isBn ? 'বার ব্যবহৃত' : 'total uses'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-medium">
            {(
              [
                { id: 'all', label: isBn ? 'সব' : 'All' },
                { id: 'video_style', label: isBn ? 'ভিডিও স্টাইল' : 'Video Styles' },
                { id: 'rules', label: isBn ? 'নিয়ম ও ওয়ার্কফ্লো' : 'Workflows' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterCat(tab.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg transition-colors whitespace-nowrap ${
                  filterCat === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isBn ? 'স্কিল খুঁজুন...' : 'Search skills...'}
              className="w-full min-h-[40px] pl-8 pr-3 py-1.5 text-xs sm:text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Skills Grid */}
      {loading ? (
        <div className="py-14 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>{isBn ? 'স্কিলগুলো লোড হচ্ছে...' : 'Loading skills...'}</span>
        </div>
      ) : filteredSkills.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isBn ? 'কোনো স্কিল পাওয়া যায়নি' : 'No skills found'}
            </p>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isBn
                ? 'উপরে "ভিডিও থেকে স্টাইল শেখান" বা "নতুন স্কিল শেখান" বাটনে ক্লিক করে আপনার AI-কে নতুন দক্ষতা শেখান।'
                : 'Click "Learn from Video" or "Teach Skill" above to teach your assistant reusable workflows or animation styles.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSkills.map((sk) => {
            const isVideoStyle = sk.category === 'video_style' && sk.videoStyle;
            const pal = sk.videoStyle?.palette;
            const swatches = isVideoStyle
              ? [
                  pal?.bgStart || (sk.videoStyle?.baseTheme === 'crisp_light' ? '#F6F8FC' : '#060B14'),
                  pal?.accent || '#38BDF8',
                  pal?.accentSecondary || '#10B981',
                  pal?.highlightAccent || '#0284C7',
                ]
              : [];

            return (
              <article
                key={sk.id}
                className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border transition-colors flex flex-col justify-between gap-4 ${
                  sk.enabled
                    ? 'border-slate-200 dark:border-slate-800'
                    : 'border-slate-200/70 dark:border-slate-800/60 opacity-75'
                }`}
              >
                <div className="space-y-3">
                  {/* Title & Toggle Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        {sk.category === 'video_style' ? (
                          <Film className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        ) : (
                          <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {sk.name}
                        </h2>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {categoryLabel(sk.category, isBn)} ·{' '}
                        {sk.triggerMode === 'always'
                          ? isBn
                            ? 'সর্বদা সক্রিয়'
                            : 'Always active'
                          : isBn
                          ? 'প্রয়োজন অনুযায়ী'
                          : 'On demand'}
                        {sk.usageCount > 0
                          ? ` · ${sk.usageCount} ${isBn ? 'বার ব্যবহৃত' : 'uses'}`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={sk.enabled}
                      disabled={busyId === sk.id}
                      onClick={() => void handleToggleEnabled(sk)}
                      aria-label={`Toggle ${sk.name}`}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        sk.enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                          sk.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {sk.description && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {sk.description}
                    </p>
                  )}

                  {/* Compact Style DNA Bar for Video Style Skills */}
                  {isVideoStyle && sk.videoStyle && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <div className="flex items-center gap-1.5">
                        {swatches.map((hex, i) => (
                          <span
                            key={`${sk.id}-sw-${i}`}
                            title={hex}
                            className="w-4 h-4 rounded-md border border-slate-300/70 dark:border-slate-700 shrink-0"
                            style={{ background: hex }}
                          />
                        ))}
                        <span className="ml-1 text-slate-700 dark:text-slate-300 font-medium">
                          {sk.videoStyle.heroVariant === 'claude_device'
                            ? 'Claude Motion'
                            : 'Dark Glass'}
                        </span>
                      </div>
                      <span>
                        ~{sk.videoStyle.avgSceneDurationSec || 1.8}s/scene
                        {sk.sourceVideoName ? ` · ${sk.sourceVideoName.slice(0, 18)}` : ''}
                      </span>
                    </div>
                  )}

                  {/* Instruction Preview */}
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 whitespace-pre-line leading-relaxed pt-1">
                    {sk.instructions}
                  </p>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {sk.category === 'video_style' && (
                      <button
                        type="button"
                        onClick={() => onApplyVideoSkill(sk)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>{isBn ? 'ভিডিও স্টুডিওতে চালান' : 'Use in Video Studio'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onTestSkillInChat(sk)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{isBn ? 'চ্যাটে চালান' : 'Run in Chat'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(sk)}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      aria-label={isBn ? 'এডিট' : 'Edit'}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === sk.id}
                      onClick={() => void handleDelete(sk)}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors disabled:opacity-50"
                      aria-label={isBn ? 'ডিলিট' : 'Delete'}
                    >
                      {busyId === sk.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Refresh link */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
        >
          {isBn ? 'তালিকা রিফ্রেশ করুন' : 'Refresh skills'}
        </button>
      </div>

      {/* Modal 1: Teach / Edit Skill */}
      {showEditorModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveSkill}
            className="w-full sm:max-w-xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingId
                  ? isBn
                    ? 'স্কিল এডিট করুন'
                    : 'Edit Skill'
                  : isBn
                  ? 'নতুন Claude-স্টাইল স্কিল শেখান'
                  : 'Teach New Skill'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEditorModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isBn ? 'স্কিলের নাম' : 'Skill Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder={isBn ? 'যেমন: বাংলা হুক স্ক্রিপ্ট স্টাইল' : 'e.g. Viral Bangla Hooks'}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isBn ? 'ক্যাটাগরি' : 'Category'}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as SkillCategory)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="workflow">{isBn ? 'কাজের নিয়ম (Workflow)' : 'Workflow'}</option>
                    <option value="video_style">
                      {isBn ? 'ভিডিও অ্যানিমেশন স্টাইল' : 'Video Style'}
                    </option>
                    <option value="writing">{isBn ? 'স্ক্রিপ্ট ও লেখা' : 'Writing Style'}</option>
                    <option value="automation">{isBn ? 'অটোমেশন SOP' : 'Automation SOP'}</option>
                    <option value="custom">{isBn ? 'কাস্টম' : 'Custom'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isBn ? 'কখন ব্যবহার হবে' : 'Trigger Behavior'}
                  </label>
                  <select
                    value={formTriggerMode}
                    onChange={(e) => setFormTriggerMode(e.target.value as SkillTriggerMode)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="always">
                      {isBn ? 'সর্বদা সক্রিয় (প্রতিটি কাজে মানবে)' : 'Always Active'}
                    </option>
                    <option value="on_demand">
                      {isBn ? 'প্রয়োজন অনুযায়ী (নাম বললে বা মিললে)' : 'On Demand (When matched)'}
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isBn ? 'সংক্ষিপ্ত বিবরণ' : 'Short Description'}
                  </label>
                  <input
                    type="text"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder={
                      isBn ? 'এই স্কিলটি কী কাজে লাগবে...' : 'When AI should apply this skill...'
                    }
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {formCategory === 'video_style' && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {isBn ? 'বেস থিম' : 'Canvas'}
                    </label>
                    <select
                      value={formBaseTheme}
                      onChange={(e) => setFormBaseTheme(e.target.value as VideoThemePreset)}
                      className="w-full min-h-[38px] px-2 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    >
                      <option value="crisp_light">Claude Light</option>
                      <option value="emerald_slate">Dark Glass</option>
                      <option value="midnight_cobalt">Midnight</option>
                      <option value="sunset_amber">Sunset Amber</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {isBn ? 'হিরো অ্যানিমেশন' : 'Hero Style'}
                    </label>
                    <select
                      value={formHeroVariant}
                      onChange={(e) => setFormHeroVariant(e.target.value as VideoHeroVariant)}
                      className="w-full min-h-[38px] px-2 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    >
                      <option value="claude_device">Claude Motion</option>
                      <option value="follow_card">Follow Browser</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {isBn ? 'সিন সময় (সে.)' : 'Cut Speed (s)'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      max="4"
                      value={formAvgSec}
                      onChange={(e) => setFormAvgSec(Number(e.target.value) || 1.8)}
                      className="w-full min-h-[38px] px-2.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {isBn ? 'অ্যাক্সেন্ট রঙ' : 'Accent'}
                    </label>
                    <input
                      type="color"
                      value={formAccentColor}
                      onChange={(e) => setFormAccentColor(e.target.value)}
                      className="w-full h-[38px] p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isBn
                    ? 'AI-কে শেখানো বিস্তারিত নির্দেশনা (SKILL Instructions)'
                    : 'Detailed Skill Instructions (What AI must do)'}
                </label>
                <textarea
                  required
                  rows={6}
                  value={formInstructions}
                  onChange={(e) => setFormInstructions(e.target.value)}
                  placeholder={
                    isBn
                      ? 'যেমন: যখনই আমি YouTube ভিডিও বানাতে বলব, প্রথম ৩ সেকেন্ডে একটি প্রশ্ন দিয়ে হুক তৈরি করবে, বাংলা সহজ ভাষায় লিখবে, প্রতি ১.৫ সেকেন্ডে সিন বদলাবে এবং শেষে সাবস্ক্রাইব বলতে ভুলবে না...'
                      : 'Write exact rules, steps, formatting preferences, or visual animation instructions...'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowEditorModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isSavingForm || !formName.trim() || !formInstructions.trim()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                {isSavingForm && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {editingId
                    ? isBn
                      ? 'আপডেট করুন'
                      : 'Save Changes'
                    : isBn
                    ? 'স্কিল সেভ করুন'
                    : 'Save Skill'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Learn Style from Reference Video */}
      {showVideoModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAnalyzeReferenceVideo}
            className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Video className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isBn
                    ? 'রেফারেন্স ভিডিও থেকে অ্যানিমেশন স্টাইল শেখান'
                    : 'Learn Animation Style from Video'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowVideoModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <input
                ref={refVideoInputRef}
                type="file"
                accept="video/*,.mp4,.mov,.webm"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setVideoFile(f);
                  setVideoAnalyzeError(null);
                  setJustLearnedSkill(null);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => refVideoInputRef.current?.click()}
                className="w-full p-5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50 dark:bg-slate-950 text-center space-y-1.5 transition-colors"
              >
                <Upload className="w-6 h-6 text-blue-600 dark:text-blue-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {videoFile
                    ? videoFile.name
                    : isBn
                    ? 'যেকোনো রেফারেন্স ভিডিও আপলোড করুন (MP4 / MOV / WebM)'
                    : 'Upload Reference Video (MP4 / MOV / WebM)'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {videoFile
                    ? `${(videoFile.size / (1024 * 1024)).toFixed(1)} MB`
                    : isBn
                    ? 'সর্বোচ্চ ২৪ MB — AI ভিডিওটি দেখে রঙ, গতি ও সিন স্টাইল শিখে নিবে'
                    : 'Up to 24 MB — AI extracts exact colors, cuts, layouts & motion rules'}
                </p>
              </button>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isBn ? 'স্টাইলের নাম (ঐচ্ছিক)' : 'Style Name (Optional)'}
                </label>
                <input
                  type="text"
                  value={videoNameInput}
                  onChange={(e) => setVideoNameInput(e.target.value)}
                  placeholder={
                    isBn
                      ? 'যেমন: আমার পছন্দের Claude Motion স্টাইল'
                      : 'e.g. Clean Explainer Style'
                  }
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isBn ? 'বিশেষ নির্দেশনা (ঐচ্ছিক)' : 'Extra Notes for AI (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={videoNoteInput}
                  onChange={(e) => setVideoNoteInput(e.target.value)}
                  placeholder={
                    isBn
                      ? 'যেমন: এই ভিডিওর মতোই প্রতি ১.৫ সেকেন্ডে সিন ও চার্ট যেন বদলায়'
                      : 'e.g. Match the rapid beat changes and light background cards'
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isBn ? 'কখন ব্যবহার হবে' : 'Activation Mode'}
                </label>
                <select
                  value={videoTriggerMode}
                  onChange={(e) => setVideoTriggerMode(e.target.value as SkillTriggerMode)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="on_demand">
                    {isBn ? 'স্টুডিও/চ্যাটে বেছে নিলে ব্যবহার হবে' : 'On Demand (Select in Studio or Chat)'}
                  </option>
                  <option value="always">
                    {isBn ? 'সব ভিডিওতে স্বয়ংক্রিয়ভাবে ব্যবহার হবে' : 'Always Apply to New Videos'}
                  </option>
                </select>
              </div>

              {videoAnalyzeError && (
                <p className="text-xs text-red-600 dark:text-red-400">{videoAnalyzeError}</p>
              )}

              {justLearnedSkill && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                    <Check className="w-4 h-4" />
                    <span>
                      {isBn
                        ? `স্টাইল সফলভাবে শেখা ও সেভ হয়েছে: ${justLearnedSkill.name}`
                        : `Style learned & saved: ${justLearnedSkill.name}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {justLearnedSkill.description}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowVideoModal(false);
                      onApplyVideoSkill(justLearnedSkill);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>{isBn ? 'এই স্টাইলে এখনই ভিডিও বানান' : 'Create Video with This Style'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowVideoModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {justLearnedSkill ? (isBn ? 'বন্ধ করুন' : 'Done') : isBn ? 'বাতিল' : 'Cancel'}
              </button>
              {!justLearnedSkill && (
                <button
                  type="submit"
                  disabled={!videoFile || isAnalyzingVideo}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  {isAnalyzingVideo ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isBn ? 'ভিডিও বিশ্লেষণ চলছে...' : 'Analyzing Style...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{isBn ? 'স্টাইল শিখুন ও সেভ করুন' : 'Learn & Save Style'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
