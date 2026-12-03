import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Linkedin,
  Loader2,
  Mail,
  MessageSquare,
  Paperclip,
  Play,
  RefreshCw,
  Search,
  Send,
  Share2,
  Youtube,
} from 'lucide-react';
import type {
  DriveFileItem,
  DriveFilePreview,
  GmailMessageDetail,
  GmailMessageSummary,
  Language,
} from '../types.ts';
import { getCopy } from '../lib/i18n.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

function formatBytes(bytesStr?: string): string {
  if (!bytesStr) return '';
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 16);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isDriveVideo(mimeType: string, name: string): boolean {
  if ((mimeType || '').startsWith('video/')) return true;
  return /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(name || '');
}

function friendlyMimeLabel(mime: string, name = ''): string {
  if (mime === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mime === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mime === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mime === 'application/vnd.google-apps.folder') return 'Folder';
  if (mime === 'application/pdf') return 'PDF';
  if (isDriveVideo(mime, name)) return 'Video';
  if (mime.startsWith('audio/')) return 'Audio';
  if (mime.startsWith('image/')) return 'Image';
  if (mime.startsWith('text/')) return 'Text';
  return 'File';
}

interface GmailBrowserProps {
  token: string | null;
  language: Language;
  isSigningIn: boolean;
  onSignIn: () => void;
  onAuthExpired: () => void;
  onSendPromptToChat: (prompt: string) => void;
}

export const GmailBrowser: React.FC<GmailBrowserProps> = ({
  token,
  language,
  isSigningIn,
  onSignIn,
  onAuthExpired,
  onSendPromptToChat,
}) => {
  const t = getCopy(language);
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadMessages = useCallback(
    async (searchQuery: string) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/workspace/gmail/messages?q=${encodeURIComponent(searchQuery)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const data = await res.json();
        if (res.status === 401 || data.authError) {
          onAuthExpired();
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to load messages');
        setMessages(data.messages || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load Gmail');
      } finally {
        setLoading(false);
      }
    },
    [token, onAuthExpired]
  );

  useEffect(() => {
    if (token) {
      loadMessages('');
    }
  }, [token, loadMessages]);

  const openMessage = async (id: string) => {
    if (!token) return;
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/workspace/gmail/messages/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status === 401 || data.authError) {
        onAuthExpired();
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Failed to open message');
      setSelected(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open email');
    } finally {
      setLoadingDetail(false);
    }
  };

  if (!token) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
          <Mail className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {t.gmailView.title}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.auth.needsAuthBanner}</p>
        <div className="pt-2 flex justify-center">
          <GoogleSignInButton
            onClick={onSignIn}
            disabled={isSigningIn}
            label={isSigningIn ? t.auth.signingIn : t.auth.signIn}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 h-full flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.gmailView.title}
        </h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadMessages(query);
          }}
          className="flex items-center gap-2 w-full sm:w-auto"
        >
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.gmailView.searchPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={() => loadMessages(query)}
            disabled={loading}
            className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 text-sm font-medium transition-colors"
            aria-label={t.gmailView.refresh}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t.gmailView.refresh}</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* Message List */}
        <div
          className={`lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col ${
            selected ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {loading ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="p-4 space-y-2 animate-pulse">
                  <div className="h-3.5 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.gmailView.empty}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
              {messages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openMessage(m.id)}
                  className={`w-full text-left p-4 min-h-[64px] hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                    selected?.id === m.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                      {m.from.replace(/<.*?>/, '').trim()}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatDateShort(m.date)}</span>
                  </div>
                  <p
                    className={`text-sm mt-1 truncate ${
                      m.isUnread
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'font-medium text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {m.subject}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                    {m.snippet}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Message Reader */}
        <div
          className={`lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col ${
            selected ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {loadingDetail ? (
            <div className="p-6 space-y-4 animate-pulse">
              <div className="h-5 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-3.5 w-1/3 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-32 w-full bg-slate-100 dark:bg-slate-800/60 rounded" />
            </div>
          ) : selected ? (
            <div className="flex flex-col h-full">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="lg:hidden inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-blue-600 dark:text-blue-400"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.gmailView.back}</span>
                </button>

                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {selected.subject}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                  <p className="truncate">
                    <span className="font-medium text-slate-700 dark:text-slate-300">From:</span>{' '}
                    {selected.from}
                  </p>
                  <p className="tabular-nums">{selected.date}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSendPromptToChat(
                        language === 'bn'
                          ? `"${selected.subject}" (প্রেরক: ${selected.from}) ইমেইলটির একটি সুন্দর উত্তর (Reply) ড্রাফট তৈরি করে দাও।`
                          : `Draft a reply to the email "${selected.subject}" from ${selected.from}.`
                      )
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t.gmailView.askAi}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendPromptToChat(
                        language === 'bn'
                          ? `Gmail মেসেজ ID "${selected.id}" পড়ে এর মূল কথাগুলো বাংলায় সংক্ষেপে বুঝিয়ে দাও।`
                          : `Read Gmail message ID "${selected.id}" and summarize the key points.`
                      )
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    {t.gmailView.summarizeAi}
                  </button>
                </div>
              </div>

              {selected.attachments.length > 0 && (
                <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-3">
                  <span className="font-medium">{t.gmailView.attachments}:</span>
                  {selected.attachments.map((att, idx) => (
                    <span key={`${att.filename}-${idx}`} className="inline-flex items-center gap-1">
                      <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                      <span>{att.filename}</span>
                    </span>
                  ))}
                </div>
              )}

              <div className="p-4 sm:p-5 overflow-y-auto text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {selected.body}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
              {t.gmailView.selectHint}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface DriveBrowserProps {
  token: string | null;
  language: Language;
  isSigningIn: boolean;
  onSignIn: () => void;
  onAuthExpired: () => void;
  onSendPromptToChat: (prompt: string) => void;
  onImportDriveFileToChat?: (file: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    webViewLink?: string;
  }) => void | Promise<void>;
  onUploadDriveVideoToYouTube?: (file: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
  }) => void;
  onUploadDriveVideoToFacebook?: (file: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
  }) => void;
  onUploadDriveVideoToLinkedIn?: (file: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
  }) => void;
  onUploadDriveVideoToTelegram?: (file: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
  }) => void;
}

export const DriveBrowser: React.FC<DriveBrowserProps> = ({
  token,
  language,
  isSigningIn,
  onSignIn,
  onAuthExpired,
  onSendPromptToChat,
  onImportDriveFileToChat,
  onUploadDriveVideoToYouTube,
  onUploadDriveVideoToFacebook,
  onUploadDriveVideoToLinkedIn,
  onUploadDriveVideoToTelegram,
}) => {
  const t = getCopy(language);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'video'>('all');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DriveFilePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [loadingVideoPreview, setLoadingVideoPreview] = useState(false);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
      }
    };
  }, [videoPreviewUrl]);

  const loadFiles = useCallback(
    async (searchQuery: string, mode: 'all' | 'video' = filterMode) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ q: searchQuery });
        if (mode === 'video') {
          params.set('mimePrefix', 'video/');
        }
        const res = await fetch(`/api/workspace/drive/files?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.status === 401 || data.authError) {
          onAuthExpired();
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Failed to load Drive files');
        setFiles(data.files || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load Drive');
      } finally {
        setLoading(false);
      }
    },
    [token, filterMode, onAuthExpired]
  );

  useEffect(() => {
    if (token) {
      loadFiles('', filterMode);
    }
  }, [token, filterMode, loadFiles]);

  const openFile = async (id: string) => {
    if (!token) return;
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
    }
    setLoadingPreview(true);
    setError(null);
    try {
      const res = await fetch(`/api/workspace/drive/files/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.status === 401 || data.authError) {
        onAuthExpired();
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Failed to read file');
      setSelected(data.file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open file');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDownloadFile = async (file: DriveFilePreview) => {
    if (!token) return;
    setDownloadingId(file.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/workspace/drive/files/${encodeURIComponent(file.id)}/download`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to download file from Google Drive');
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
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePlayVideoPreview = async (file: DriveFilePreview) => {
    if (!token) return;
    setLoadingVideoPreview(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/workspace/drive/files/${encodeURIComponent(file.id)}/download?inline=1`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load video stream');
      }
      const blob = await res.blob();
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load video preview');
    } finally {
      setLoadingVideoPreview(false);
    }
  };

  if (!token) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
          <FolderOpen className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {t.driveView.title}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.auth.needsAuthBanner}</p>
        <div className="pt-2 flex justify-center">
          <GoogleSignInButton
            onClick={onSignIn}
            disabled={isSigningIn}
            label={isSigningIn ? t.auth.signingIn : t.auth.signIn}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 h-full flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {t.driveView.title}
          </h1>
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.driveView.allFilter}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('video')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                filterMode === 'video'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>{t.driveView.videosFilter}</span>
            </button>
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadFiles(query, filterMode);
          }}
          className="flex items-center gap-2 w-full sm:w-auto"
        >
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.driveView.searchPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={() => loadFiles(query, filterMode)}
            disabled={loading}
            className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 text-sm font-medium transition-colors"
            aria-label={t.driveView.refresh}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t.driveView.refresh}</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* File List */}
        <div
          className={`lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col ${
            selected ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {loading ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="p-4 space-y-2 animate-pulse">
                  <div className="h-4 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-1/3 bg-slate-100 dark:bg-slate-800/70 rounded" />
                </div>
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.driveView.empty}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
              {files.map((f) => {
                const isVid = isDriveVideo(f.mimeType, f.name);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => openFile(f.id)}
                    className={`w-full text-left p-4 min-h-[60px] flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                      selected?.id === f.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isVid
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isVid ? <Film className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {f.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {friendlyMimeLabel(f.mimeType, f.name)}
                        {f.size ? ` · ${formatBytes(f.size)}` : ''}
                        {f.modifiedTime ? ` · ${formatDateShort(f.modifiedTime)}` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* File Preview */}
        <div
          className={`lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col ${
            selected ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {loadingPreview ? (
            <div className="p-6 space-y-4 animate-pulse">
              <div className="h-5 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-32 w-full bg-slate-100 dark:bg-slate-800/60 rounded" />
            </div>
          ) : selected ? (
            <div className="flex flex-col h-full">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="lg:hidden inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-blue-600 dark:text-blue-400"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.driveView.back}</span>
                </button>

                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {selected.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {friendlyMimeLabel(selected.mimeType, selected.name)}
                  {selected.size ? ` · ${formatBytes(selected.size)}` : ''}
                  {selected.modifiedTime ? ` · ${formatDateShort(selected.modifiedTime)}` : ''}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selected.mimeType !== 'application/vnd.google-apps.folder' && (
                    <button
                      type="button"
                      disabled={downloadingId === selected.id}
                      onClick={() => handleDownloadFile(selected)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {downloadingId === selected.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{t.driveView.downloadFile}</span>
                    </button>
                  )}

                  {onImportDriveFileToChat &&
                    selected.mimeType !== 'application/vnd.google-apps.folder' && (
                      <button
                        type="button"
                        disabled={importingId === selected.id}
                        onClick={async () => {
                          setImportingId(selected.id);
                          try {
                            await onImportDriveFileToChat(selected);
                          } finally {
                            setImportingId(null);
                          }
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-60 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        {importingId === selected.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageSquare className="w-3.5 h-3.5" />
                        )}
                        <span>{t.driveView.attachToChat}</span>
                      </button>
                    )}

                  {onUploadDriveVideoToYouTube &&
                    isDriveVideo(selected.mimeType, selected.name) && (
                      <button
                        type="button"
                        onClick={() => onUploadDriveVideoToYouTube(selected)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Youtube className="w-3.5 h-3.5" />
                        <span>{t.driveView.uploadYoutube}</span>
                      </button>
                    )}

                  {onUploadDriveVideoToFacebook &&
                    isDriveVideo(selected.mimeType, selected.name) && (
                      <button
                        type="button"
                        onClick={() => onUploadDriveVideoToFacebook(selected)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{t.driveView.uploadFacebook}</span>
                      </button>
                    )}

                  {onUploadDriveVideoToLinkedIn &&
                    isDriveVideo(selected.mimeType, selected.name) && (
                      <button
                        type="button"
                        onClick={() => onUploadDriveVideoToLinkedIn(selected)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Linkedin className="w-3.5 h-3.5" />
                        <span>{t.driveView.uploadLinkedin}</span>
                      </button>
                    )}

                  {onUploadDriveVideoToTelegram &&
                    isDriveVideo(selected.mimeType, selected.name) && (
                      <button
                        type="button"
                        onClick={() => onUploadDriveVideoToTelegram(selected)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{t.driveView.uploadTelegram}</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() =>
                      onSendPromptToChat(
                        language === 'bn'
                          ? `আমার Google Drive-এর "${selected.name}" (File ID: ${selected.id}) ফাইলটি ইমেইলে অ্যাটাচ করে পাঠানোর জন্য প্রস্তুত করো। কাকে পাঠাতে হবে আমাকে জিজ্ঞাসা করো।`
                          : `Prepare to send my Google Drive file "${selected.name}" (File ID: ${selected.id}) as an email attachment. Ask me for the recipient email address.`
                      )
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t.driveView.emailFile}</span>
                  </button>

                  {!selected.isBinary && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendPromptToChat(
                          language === 'bn'
                            ? `Google Drive ফাইল "${selected.name}" (ID: ${selected.id}) পড়ে এর মূল বিষয়বস্তু বাংলায় সংক্ষেপে বলো।`
                            : `Read Google Drive file "${selected.name}" (ID: ${selected.id}) and summarize it.`
                        )
                      }
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      {t.driveView.summarizeFile}
                    </button>
                  )}

                  {selected.webViewLink && (
                    <a
                      href={selected.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>{t.driveView.openExternal}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto text-sm text-slate-700 dark:text-slate-300 leading-relaxed space-y-4">
                {isDriveVideo(selected.mimeType, selected.name) ? (
                  <div className="space-y-3">
                    {videoPreviewUrl ? (
                      <video
                        controls
                        playsInline
                        src={videoPreviewUrl}
                        className="w-full max-h-[360px] rounded-xl bg-black border border-slate-200 dark:border-slate-800"
                      />
                    ) : (
                      <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-3">
                        <Film className="w-8 h-8 text-rose-500 mx-auto" />
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {t.driveView.binaryHint}
                        </p>
                        <button
                          type="button"
                          disabled={loadingVideoPreview}
                          onClick={() => handlePlayVideoPreview(selected)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-60"
                        >
                          {loadingVideoPreview ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                          <span>
                            {loadingVideoPreview
                              ? language === 'bn'
                                ? 'ভিডিও লোড হচ্ছে...'
                                : 'Loading video...'
                              : language === 'bn'
                              ? 'ভিডিও প্রিভিউ চালান'
                              : 'Play Video Preview'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : selected.isBinary || selected.content === null ? (
                  <p className="text-slate-500 dark:text-slate-400">{t.driveView.binaryHint}</p>
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                    {selected.content}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
              {t.driveView.selectHint}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
