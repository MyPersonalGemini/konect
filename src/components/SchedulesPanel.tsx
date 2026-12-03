import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  CustomConnector,
  FacebookProfile,
  Language,
  ScheduleExecutionMode,
  ScheduleFrequency,
  ScheduledJob,
  TelegramProfile,
} from '../types.ts';
import { getCopy } from '../lib/i18n.ts';

export interface ScheduleFormPayload {
  title: string;
  taskPrompt: string;
  frequency: ScheduleFrequency;
  timeOfDay: string;
  runDate?: string;
  daysOfWeek?: number[];
  intervalMinutes?: number;
  executionMode: ScheduleExecutionMode;
  directPayload?: Record<string, unknown>;
}

interface SchedulesPanelProps {
  jobs: ScheduledJob[];
  loading: boolean;
  language: Language;
  telegramProfile: TelegramProfile | null;
  facebookProfile: FacebookProfile | null;
  customConnectors: CustomConnector[];
  onRefresh: () => void;
  onCreate: (payload: ScheduleFormPayload) => Promise<void>;
  onUpdate: (id: string, payload: ScheduleFormPayload) => Promise<void>;
  onToggle: (id: string) => Promise<void>;
  onRunNow: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const WEEKDAYS_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function format12HourTime(hhmm: string, lang: Language): string {
  const parts = (hhmm || '23:00').split(':');
  const h = Number.parseInt(parts[0] || '0', 10);
  const m = Number.parseInt(parts[1] || '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period =
    lang === 'bn'
      ? h >= 18
        ? 'রাত'
        : h >= 15
        ? 'বিকেল'
        : h >= 12
        ? 'দুপুর'
        : h >= 5
        ? 'সকাল'
        : 'রাত'
      : h >= 12
      ? 'PM'
      : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = String(m).padStart(2, '0');
  return lang === 'bn' ? `${period} ${h12}:${mm}` : `${h12}:${mm} ${period}`;
}

function formatDateTime(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatCountdown(iso: string | null | undefined, nowMs: number, lang: Language): string {
  if (!iso) return '';
  const target = new Date(iso).getTime();
  if (!Number.isFinite(target)) return '';
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec < 60) {
    return lang === 'bn' ? `${diffSec} সেকেন্ড পর` : `in ${diffSec}s`;
  }
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return lang === 'bn' ? `${mins} মিনিট পর` : `in ${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) {
    return lang === 'bn'
      ? `${hrs} ঘণ্টা ${remMins} মিনিট পর`
      : `in ${hrs}h ${remMins}m`;
  }
  const days = Math.floor(hrs / 24);
  return lang === 'bn' ? `${days} দিন পর` : `in ${days}d`;
}

export const SchedulesPanel: React.FC<SchedulesPanelProps> = ({
  jobs,
  loading,
  language,
  telegramProfile,
  facebookProfile,
  customConnectors,
  onRefresh,
  onCreate,
  onUpdate,
  onToggle,
  onRunNow,
  onDelete,
}) => {
  const t = getCopy(language).schedules;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filter, setFilter] = useState<'all' | 'active' | 'paused' | 'completed'>('all');
  const [search, setSearch] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [executionMode, setExecutionMode] = useState<ScheduleExecutionMode>('ai_autonomous');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('once');
  const [timeOfDay, setTimeOfDay] = useState('23:00');
  const [runDate, setRunDate] = useState(() => getTodayLocalDate());
  const [intervalMinutes, setIntervalMinutes] = useState('60');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);

  // Direct payload fields for deterministic modes
  const [tgTargetChat, setTgTargetChat] = useState('');
  const [fbPageId, setFbPageId] = useState('');
  const [fbLink, setFbLink] = useState('');
  const [liLink, setLiLink] = useState('');
  const [liVisibility, setLiVisibility] = useState<'PUBLIC' | 'CONNECTIONS'>('PUBLIC');
  const [gmailTo, setGmailTo] = useState('');
  const [gmailSubject, setGmailSubject] = useState('');
  const [whConnectorId, setWhConnectorId] = useState('');
  const [whPayloadJson, setWhPayloadJson] = useState('{\n  "event": "scheduled_trigger"\n}');

  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const webhookConnectors = useMemo(
    () => customConnectors.filter((c) => c.enabled && c.kind === 'webhook_action'),
    [customConnectors]
  );

  const timezoneName = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    } catch {
      return 'Local';
    }
  }, []);

  const liveClockStr = useMemo(
    () =>
      new Date(nowMs).toLocaleTimeString(language === 'bn' ? 'bn-BD' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    [nowMs, language]
  );

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setExecutionMode('ai_autonomous');
    setTaskPrompt('');
    setFrequency('once');
    setTimeOfDay('23:00');
    setRunDate(getTodayLocalDate());
    setIntervalMinutes('60');
    setDaysOfWeek([1, 3, 5]);
    setTgTargetChat(telegramProfile?.chats[0]?.id || 'me');
    setFbPageId(facebookProfile?.pages[0]?.id || '');
    setFbLink('');
    setLiLink('');
    setLiVisibility('PUBLIC');
    setGmailTo('');
    setGmailSubject('');
    setWhConnectorId(webhookConnectors[0]?.id || '');
    setWhPayloadJson('{\n  "event": "scheduled_trigger"\n}');
    setFormError(null);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (job: ScheduledJob) => {
    setEditingId(job.id);
    setTitle(job.title);
    setExecutionMode(job.executionMode);
    setTaskPrompt(job.taskPrompt);
    setFrequency(job.frequency);
    setTimeOfDay(job.timeOfDay || '23:00');
    setRunDate(job.runDate || getTodayLocalDate());
    setIntervalMinutes(String(job.intervalMinutes || 60));
    setDaysOfWeek(Array.isArray(job.daysOfWeek) && job.daysOfWeek.length > 0 ? job.daysOfWeek : [1]);
    const dp = job.directPayload || {};
    setTgTargetChat(String(dp.targetChat || telegramProfile?.chats[0]?.id || 'me'));
    setFbPageId(String(dp.pageId || facebookProfile?.pages[0]?.id || ''));
    setFbLink(String(dp.link || ''));
    setLiLink(String(dp.link || ''));
    setLiVisibility(dp.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC');
    setGmailTo(String(dp.to || ''));
    setGmailSubject(String(dp.subject || ''));
    setWhConnectorId(String(dp.connectorId || webhookConnectors[0]?.id || ''));
    setWhPayloadJson(
      typeof dp.payloadJson === 'string'
        ? dp.payloadJson
        : '{\n  "event": "scheduled_trigger"\n}'
    );
    setFormError(null);
    setShowForm(true);
  };

  const handleToggleDay = (dayIndex: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(dayIndex)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayIndex) : prev;
      }
      return [...prev, dayIndex].sort((a, b) => a - b);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError(
        language === 'bn' ? 'কাজের শিরোনাম লিখুন।' : 'Please provide a schedule title.'
      );
      return;
    }

    if (executionMode === 'gmail_send' && !gmailTo.trim()) {
      setFormError(
        language === 'bn' ? 'প্রাপকের ইমেইল ঠিকানা লিখুন।' : 'Please enter recipient email.'
      );
      return;
    }

    if (!taskPrompt.trim() && executionMode !== 'webhook_trigger') {
      setFormError(
        language === 'bn'
          ? 'সময় হলে কী কাজ বা পোস্ট করবে তা লিখুন।'
          : 'Please enter the task instruction or message.'
      );
      return;
    }

    let directPayload: Record<string, unknown> | undefined;
    if (executionMode === 'telegram_post') {
      directPayload = {
        targetChat: tgTargetChat.trim() || 'me',
        text: taskPrompt.trim(),
      };
    } else if (executionMode === 'facebook_post') {
      directPayload = {
        pageId: fbPageId || facebookProfile?.pages[0]?.id || '',
        message: taskPrompt.trim(),
        link: fbLink.trim() || undefined,
      };
    } else if (executionMode === 'linkedin_post') {
      directPayload = {
        commentary: taskPrompt.trim(),
        link: liLink.trim() || undefined,
        visibility: liVisibility,
      };
    } else if (executionMode === 'gmail_send') {
      directPayload = {
        to: gmailTo.trim(),
        subject: gmailSubject.trim() || title.trim(),
        body: taskPrompt.trim(),
      };
    } else if (executionMode === 'webhook_trigger') {
      const selectedWh = webhookConnectors.find((c) => c.id === whConnectorId);
      directPayload = {
        connectorId: whConnectorId,
        url: selectedWh?.url || '',
        payloadJson: whPayloadJson,
      };
    }

    const payload: ScheduleFormPayload = {
      title: title.trim(),
      taskPrompt: taskPrompt.trim() || title.trim(),
      frequency,
      timeOfDay,
      runDate: frequency === 'once' ? runDate : undefined,
      daysOfWeek: frequency === 'weekly' ? daysOfWeek : undefined,
      intervalMinutes:
        frequency === 'interval' ? Math.max(1, Number.parseInt(intervalMinutes || '60', 10)) : undefined,
      executionMode,
      directPayload,
    };

    setSaving(true);
    try {
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      setShowForm(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save schedule.');
    } finally {
      setSaving(false);
    }
  };

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === 'active' || j.status === 'running'),
    [jobs]
  );

  const nextUpcomingJob = useMemo(() => {
    return activeJobs
      .filter((j) => j.nextRunAt)
      .sort(
        (a, b) =>
          new Date(a.nextRunAt || 0).getTime() - new Date(b.nextRunAt || 0).getTime()
      )[0];
  }, [activeJobs]);

  const totalCompletedRuns = useMemo(
    () => jobs.reduce((sum, j) => sum + (j.runCount || 0), 0),
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (filter === 'active' && job.status !== 'active' && job.status !== 'running') {
        return false;
      }
      if (filter === 'paused' && job.status !== 'paused') {
        return false;
      }
      if (
        filter === 'completed' &&
        job.status !== 'completed' &&
        job.status !== 'failed'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.taskPrompt.toLowerCase().includes(q)
      );
    });
  }, [jobs, filter, search]);

  const statusText = (job: ScheduledJob) => {
    if (job.status === 'running' || runningJobId === job.id) {
      return language === 'bn' ? 'চলছে...' : 'Running';
    }
    if (job.status === 'active') return language === 'bn' ? 'সক্রিয়' : 'Active';
    if (job.status === 'paused') return language === 'bn' ? 'বিরতিতে' : 'Paused';
    if (job.status === 'completed') return language === 'bn' ? 'সম্পন্ন' : 'Completed';
    return language === 'bn' ? 'ব্যর্থ' : 'Failed';
  };

  const statusTone = (job: ScheduledJob) => {
    if (job.status === 'running' || runningJobId === job.id) {
      return 'text-blue-600 dark:text-blue-400';
    }
    if (job.status === 'active') return 'text-emerald-600 dark:text-emerald-400';
    if (job.status === 'paused') return 'text-amber-600 dark:text-amber-400';
    if (job.status === 'failed') return 'text-rose-600 dark:text-rose-400';
    return 'text-slate-600 dark:text-slate-400';
  };

  const cadenceSummary = (job: ScheduledJob) => {
    if (job.frequency === 'interval') {
      const mins = job.intervalMinutes || 60;
      return language === 'bn' ? `প্রতি ${mins} মিনিটে` : `Every ${mins} min`;
    }
    const timeLabel = format12HourTime(job.timeOfDay, language);
    if (job.frequency === 'daily') {
      return language === 'bn' ? `প্রতিদিন · ${timeLabel}` : `Daily · ${timeLabel}`;
    }
    if (job.frequency === 'weekly') {
      const names = language === 'bn' ? WEEKDAYS_BN : WEEKDAYS_EN;
      const days = (job.daysOfWeek || []).map((d) => names[d] || '').filter(Boolean).join(', ');
      return language === 'bn'
        ? `সাপ্তাহিক (${days}) · ${timeLabel}`
        : `Weekly (${days}) · ${timeLabel}`;
    }
    return language === 'bn'
      ? `একবার (${job.runDate || ''}) · ${timeLabel}`
      : `Once (${job.runDate || ''}) · ${timeLabel}`;
  };

  const modeLabel = (mode: ScheduleExecutionMode) => {
    if (mode === 'ai_autonomous') return language === 'bn' ? 'AI স্বয়ংক্রিয়' : 'AI Autonomous';
    if (mode === 'telegram_post') return 'Telegram';
    if (mode === 'facebook_post') return 'Facebook';
    if (mode === 'linkedin_post') return 'LinkedIn';
    if (mode === 'gmail_send') return 'Gmail';
    return 'Webhook';
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {t.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold">{liveClockStr}</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
              {timezoneName}
            </span>
          </div>

          <button
            type="button"
            onClick={openCreateForm}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.newSchedule}</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.activeCount}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {activeJobs.length}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.nextRun}
          </div>
          <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate tabular-nums">
            {nextUpcomingJob
              ? `${formatDateTime(nextUpcomingJob.nextRunAt, language)} (${formatCountdown(
                  nextUpcomingJob.nextRunAt,
                  nowMs,
                  language
                )})`
              : t.noUpcoming}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.totalRuns}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalCompletedRuns}
          </div>
        </div>
      </div>

      {/* Create / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? t.editFormTitle : t.formTitle}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {t.cancel}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.titleField}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.titlePlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.modeField}
              </label>
              <select
                value={executionMode}
                onChange={(e) => setExecutionMode(e.target.value as ScheduleExecutionMode)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="ai_autonomous">{t.modeAi}</option>
                <option value="telegram_post">{t.modeTelegram}</option>
                <option value="facebook_post">{t.modeFacebook}</option>
                <option value="linkedin_post">{t.modeLinkedin}</option>
                <option value="gmail_send">{t.modeGmail}</option>
                <option value="webhook_trigger">{t.modeWebhook}</option>
              </select>
            </div>
          </div>

          {/* Timing Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.freqField}
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="once">{t.freqOnce}</option>
                <option value="daily">{t.freqDaily}</option>
                <option value="weekly">{t.freqWeekly}</option>
                <option value="interval">{t.freqInterval}</option>
              </select>
            </div>

            {frequency === 'once' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.dateField}
                </label>
                <input
                  type="date"
                  value={runDate}
                  onChange={(e) => setRunDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                />
              </div>
            )}

            {frequency !== 'interval' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.timeField}
                </label>
                <input
                  type="time"
                  required
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.intervalField}
                </label>
                <input
                  type="number"
                  min={1}
                  max={10080}
                  required
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                />
              </div>
            )}
          </div>

          {frequency === 'weekly' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.daysField}
              </label>
              <div className="flex flex-wrap gap-2">
                {(language === 'bn' ? WEEKDAYS_BN : WEEKDAYS_EN).map((dayLabel, idx) => {
                  const selected = daysOfWeek.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleToggleDay(idx)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        selected
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {dayLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mode-Specific Direct Fields */}
          {executionMode === 'telegram_post' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {language === 'bn'
                  ? 'Telegram চ্যানেল / গ্রুপ (@username বা ID)'
                  : 'Telegram Channel / Group (@username or ID)'}
              </label>
              {telegramProfile && telegramProfile.chats.length > 0 && (
                <select
                  value={
                    telegramProfile.chats.some((c) => c.id === tgTargetChat)
                      ? tgTargetChat
                      : '__custom__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') setTgTargetChat(e.target.value);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 mb-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {telegramProfile.chats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                      {c.username ? ` (@${c.username})` : ''} · {c.type}
                    </option>
                  ))}
                  <option value="__custom__">
                    {language === 'bn' ? 'অন্য চ্যানেল / @username' : 'Custom @username / ID'}
                  </option>
                </select>
              )}
              <input
                type="text"
                value={tgTargetChat}
                onChange={(e) => setTgTargetChat(e.target.value)}
                placeholder="@mychannel or me"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {executionMode === 'facebook_post' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Facebook Page
                </label>
                {facebookProfile && facebookProfile.pages.length > 0 ? (
                  <select
                    value={fbPageId}
                    onChange={(e) => setFbPageId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {facebookProfile.pages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={fbPageId}
                    onChange={(e) => setFbPageId(e.target.value)}
                    placeholder="Page ID"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'অপশনাল লিংক' : 'Optional Link'}
                </label>
                <input
                  type="url"
                  value={fbLink}
                  onChange={(e) => setFbLink(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {executionMode === 'linkedin_post' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Visibility
                </label>
                <select
                  value={liVisibility}
                  onChange={(e) =>
                    setLiVisibility(e.target.value as 'PUBLIC' | 'CONNECTIONS')
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="PUBLIC">PUBLIC</option>
                  <option value="CONNECTIONS">CONNECTIONS</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'অপশনাল লিংক' : 'Optional Link'}
                </label>
                <input
                  type="url"
                  value={liLink}
                  onChange={(e) => setLiLink(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {executionMode === 'gmail_send' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'প্রাপকের ইমেইল (To)' : 'Recipient Email'}
                </label>
                <input
                  type="email"
                  required
                  value={gmailTo}
                  onChange={(e) => setGmailTo(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'বিষয় (Subject)' : 'Subject'}
                </label>
                <input
                  type="text"
                  value={gmailSubject}
                  onChange={(e) => setGmailSubject(e.target.value)}
                  placeholder="Daily Report"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {executionMode === 'webhook_trigger' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'Webhook কানেক্টর' : 'Webhook Connector'}
                </label>
                <select
                  value={whConnectorId}
                  onChange={(e) => setWhConnectorId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {webhookConnectors.length === 0 && (
                    <option value="">
                      {language === 'bn'
                        ? 'Connectors ট্যাব থেকে Webhook যোগ করুন'
                        : 'Add a webhook in Connectors tab'}
                    </option>
                  )}
                  {webhookConnectors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.url})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  JSON Payload
                </label>
                <textarea
                  rows={4}
                  value={whPayloadJson}
                  onChange={(e) => setWhPayloadJson(e.target.value)}
                  className="w-full px-3.5 py-2.5 font-mono text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {executionMode !== 'webhook_trigger' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {executionMode === 'ai_autonomous'
                  ? t.promptField
                  : language === 'bn'
                  ? 'পোস্ট / মেসেজ টেক্সট'
                  : 'Post / Message Text'}
              </label>
              <textarea
                rows={4}
                required
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                placeholder={t.promptPlaceholder}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
              />
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingId ? t.updateSchedule : t.saveSchedule}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 self-start">
          {(
            [
              { id: 'all', label: t.filterAll },
              { id: 'active', label: t.filterActive },
              { id: 'paused', label: t.filterPaused },
              { id: 'completed', label: t.filterCompleted },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                filter === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {loading ? '...' : language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Jobs List */}
      {filteredJobs.length === 0 ? (
        <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <CalendarClock className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.emptyTitle}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {t.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredJobs.map((job) => {
            const isBusy = busyJobId === job.id || runningJobId === job.id || job.status === 'running';
            const logsOpen = Boolean(expandedLogs[job.id]);
            const latestLog = job.history?.[0];

            return (
              <div
                key={job.id}
                className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {job.title}
                      </h3>
                    </div>

                    {/* Single clean metadata line */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className={`font-semibold ${statusTone(job)}`}>
                        {statusText(job)}
                      </span>
                      <span>·</span>
                      <span>{modeLabel(job.executionMode)}</span>
                      <span>·</span>
                      <span>{cadenceSummary(job)}</span>
                      {job.nextRunAt && job.status === 'active' && (
                        <>
                          <span>·</span>
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {t.nextRunLabel}: {formatDateTime(job.nextRunAt, language)} (
                            {formatCountdown(job.nextRunAt, nowMs, language)})
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        {job.runCount} {t.runsLabel}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap line-clamp-2 pt-0.5">
                      {job.taskPrompt}
                    </p>

                    {latestLog && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                        {latestLog.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {t.lastRunLabel}: {latestLog.summary}
                        </span>
                        {latestLog.resultUrl && (
                          <a
                            href={latestLog.resultUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setRunningJobId(job.id);
                        try {
                          await onRunNow(job.id);
                        } finally {
                          setRunningJobId(null);
                        }
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {runningJobId === job.id || job.status === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>{t.runNow}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyJobId(job.id);
                        try {
                          await onToggle(job.id);
                        } finally {
                          setBusyJobId(null);
                        }
                      }}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {job.status === 'active' ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>{t.pause}</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>{t.resume}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(job)}
                      aria-label={t.edit}
                      className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLogs((prev) => ({ ...prev, [job.id]: !prev[job.id] }))
                      }
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{logsOpen ? t.hideLogs : t.logs}</span>
                      {logsOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyJobId(job.id);
                        try {
                          await onDelete(job.id);
                        } finally {
                          setBusyJobId(null);
                        }
                      }}
                      aria-label={t.delete}
                      className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Expandable Run History */}
                {logsOpen && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    {(!job.history || job.history.length === 0) ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t.noLogs}</p>
                    ) : (
                      <div className="space-y-2">
                        {job.history.map((log) => (
                          <div
                            key={log.id}
                            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`font-semibold ${
                                  log.status === 'success'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {log.status === 'success'
                                  ? language === 'bn'
                                    ? 'সফল'
                                    : 'Success'
                                  : language === 'bn'
                                  ? 'ত্রুটি'
                                  : 'Error'}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatDateTime(log.finishedAt, language)}
                              </span>
                            </div>

                            <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                              {log.summary}
                            </p>

                            {log.error && (
                              <p className="text-rose-600 dark:text-rose-400">{log.error}</p>
                            )}

                            {log.toolSteps && log.toolSteps.length > 0 && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {log.toolSteps.map((s) => s.summary).join(' · ')}
                              </div>
                            )}

                            {log.resultUrl && (
                              <a
                                href={log.resultUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                              >
                                <span>{log.resultUrl}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
