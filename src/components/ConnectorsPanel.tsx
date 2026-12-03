import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FolderKanban,
  Globe,
  Linkedin,
  Loader2,
  Mail,
  Moon,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Sun,
  Trash2,
  Youtube,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ConnectorState,
  CustomConnector,
  FacebookProfile,
  Language,
  LinkedinProfile,
  TelegramProfile,
  YoutubeProfile,
} from '../types.ts';
import { getCopy } from '../lib/i18n.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface ConnectorsPanelProps {
  connectors: ConnectorState;
  onToggleConnector: (key: keyof ConnectorState) => void;
  user: User | null;
  hasToken: boolean;
  isSigningIn: boolean;
  authNotice?: string | null;
  isEmbedded?: boolean;
  onSignIn: () => void;
  onSignInRedirect?: () => void;
  onSignOut: () => void;
  youtubeConfigured: boolean;
  youtubeClientId: string;
  youtubeCallbackUrl: string;
  youtubeProfile: YoutubeProfile | null;
  youtubeError: string | null;
  isConnectingYouTube: boolean;
  pendingYoutubeAuthUrl: string | null;
  onConnectYouTube: () => void;
  onDisconnectYouTube: () => void;
  facebookConfigured: boolean;
  facebookAppId: string;
  facebookCallbackUrl: string;
  facebookProfile: FacebookProfile | null;
  facebookError: string | null;
  isConnectingFacebook: boolean;
  pendingFacebookAuthUrl: string | null;
  onConnectFacebook: () => void;
  onConnectFacebookToken: (accessToken: string, pageId?: string) => Promise<void>;
  onDisconnectFacebook: () => void;
  linkedinConfigured: boolean;
  linkedinClientId: string;
  linkedinCallbackUrl: string;
  linkedinProfile: LinkedinProfile | null;
  linkedinError: string | null;
  isConnectingLinkedIn: boolean;
  pendingLinkedinAuthUrl: string | null;
  onConnectLinkedIn: () => void;
  onConnectLinkedInToken: (accessToken: string, memberId?: string) => Promise<void>;
  onDisconnectLinkedIn: () => void;
  telegramConfigured: boolean;
  telegramBotConfigured: boolean;
  telegramProfile: TelegramProfile | null;
  telegramError: string | null;
  isConnectingTelegram: boolean;
  onSendTelegramCode: (phoneNumber: string) => Promise<{ loginToken: string; isCodeViaApp: boolean }>;
  onVerifyTelegramCode: (params: {
    loginToken: string;
    phoneCode?: string;
    password?: string;
  }) => Promise<{ needsPassword?: boolean }>;
  onConnectTelegramBot: () => Promise<void>;
  onDisconnectTelegram: () => void;
  customConnectors: CustomConnector[];
  onAddCustomConnector: (item: Omit<CustomConnector, 'id' | 'enabled'>) => void;
  onUpdateCustomConnector: (id: string, patch: Partial<CustomConnector>) => void;
  onToggleCustomConnector: (id: string) => void;
  onRemoveCustomConnector: (id: string) => void;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const ConnectorsPanel: React.FC<ConnectorsPanelProps> = ({
  connectors,
  onToggleConnector,
  user,
  hasToken,
  isSigningIn,
  authNotice,
  isEmbedded = false,
  onSignIn,
  onSignInRedirect,
  onSignOut,
  youtubeConfigured,
  youtubeClientId,
  youtubeCallbackUrl,
  youtubeProfile,
  youtubeError,
  isConnectingYouTube,
  pendingYoutubeAuthUrl,
  onConnectYouTube,
  onDisconnectYouTube,
  facebookConfigured,
  facebookAppId,
  facebookCallbackUrl,
  facebookProfile,
  facebookError,
  isConnectingFacebook,
  pendingFacebookAuthUrl,
  onConnectFacebook,
  onConnectFacebookToken,
  onDisconnectFacebook,
  linkedinConfigured,
  linkedinClientId,
  linkedinCallbackUrl,
  linkedinProfile,
  linkedinError,
  isConnectingLinkedIn,
  pendingLinkedinAuthUrl,
  onConnectLinkedIn,
  onConnectLinkedInToken,
  onDisconnectLinkedIn,
  telegramConfigured,
  telegramBotConfigured,
  telegramProfile,
  telegramError,
  isConnectingTelegram,
  onSendTelegramCode,
  onVerifyTelegramCode,
  onConnectTelegramBot,
  onDisconnectTelegram,
  customConnectors,
  onAddCustomConnector,
  onUpdateCustomConnector,
  onToggleCustomConnector,
  onRemoveCustomConnector,
  language,
  onChangeLanguage,
  theme,
  onToggleTheme,
}) => {
  const t = getCopy(language);

  const [showAddForm, setShowAddForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customKind, setCustomKind] = useState<'mcp_server' | 'website_source' | 'webhook_action'>(
    'mcp_server'
  );
  const [customApiKey, setCustomApiKey] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customFormError, setCustomFormError] = useState<string | null>(null);
  const [isDiscoveringMcp, setIsDiscoveringMcp] = useState(false);
  const [syncingMcpId, setSyncingMcpId] = useState<string | null>(null);
  const [copiedYtUri, setCopiedYtUri] = useState(false);
  const [copiedFbUri, setCopiedFbUri] = useState(false);
  const [showFbTokenForm, setShowFbTokenForm] = useState(false);
  const [fbManualToken, setFbManualToken] = useState('');
  const [fbManualPageId, setFbManualPageId] = useState('');
  const [isVerifyingFbToken, setIsVerifyingFbToken] = useState(false);

  const [copiedLiUri, setCopiedLiUri] = useState(false);
  const [showLiTokenForm, setShowLiTokenForm] = useState(false);
  const [liManualToken, setLiManualToken] = useState('');
  const [liManualMemberId, setLiManualMemberId] = useState('');
  const [isVerifyingLiToken, setIsVerifyingLiToken] = useState(false);

  const [tgPhone, setTgPhone] = useState('');
  const [tgLoginToken, setTgLoginToken] = useState<string | null>(null);
  const [tgCodeViaApp, setTgCodeViaApp] = useState(true);
  const [tgOtpCode, setTgOtpCode] = useState('');
  const [tgNeedsPassword, setTgNeedsPassword] = useState(false);
  const [tgPassword, setTgPassword] = useState('');
  const [tgLocalBusy, setTgLocalBusy] = useState(false);

  const handleTgSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgPhone.trim() || tgLocalBusy) return;
    setTgLocalBusy(true);
    try {
      const res = await onSendTelegramCode(tgPhone.trim());
      setTgLoginToken(res.loginToken);
      setTgCodeViaApp(res.isCodeViaApp);
      setTgNeedsPassword(false);
      setTgOtpCode('');
      setTgPassword('');
    } catch {
      // Error surfaced via telegramError prop
    } finally {
      setTgLocalBusy(false);
    }
  };

  const handleTgVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgLoginToken || tgLocalBusy) return;
    setTgLocalBusy(true);
    try {
      const res = await onVerifyTelegramCode({
        loginToken: tgLoginToken,
        phoneCode: tgNeedsPassword ? undefined : tgOtpCode.trim(),
        password: tgPassword.trim() || undefined,
      });
      if (res.needsPassword) {
        setTgNeedsPassword(true);
      } else {
        setTgLoginToken(null);
        setTgOtpCode('');
        setTgPassword('');
        setTgNeedsPassword(false);
      }
    } catch {
      // Error surfaced via telegramError prop
    } finally {
      setTgLocalBusy(false);
    }
  };

  const handleCopyYtUri = async () => {
    if (!youtubeCallbackUrl) return;
    try {
      await navigator.clipboard.writeText(youtubeCallbackUrl);
      setCopiedYtUri(true);
      setTimeout(() => setCopiedYtUri(false), 2000);
    } catch {
      // Fallback ignored on restricted mobile contexts
    }
  };

  const handleCopyFbUri = async () => {
    if (!facebookCallbackUrl) return;
    try {
      await navigator.clipboard.writeText(facebookCallbackUrl);
      setCopiedFbUri(true);
      setTimeout(() => setCopiedFbUri(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleFbTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbManualToken.trim() || isVerifyingFbToken) return;
    setIsVerifyingFbToken(true);
    try {
      await onConnectFacebookToken(fbManualToken.trim(), fbManualPageId.trim() || undefined);
      setFbManualToken('');
      setFbManualPageId('');
      setShowFbTokenForm(false);
    } catch {
      // Error surfaced via facebookError prop
    } finally {
      setIsVerifyingFbToken(false);
    }
  };

  const handleCopyLiUri = async () => {
    if (!linkedinCallbackUrl) return;
    try {
      await navigator.clipboard.writeText(linkedinCallbackUrl);
      setCopiedLiUri(true);
      setTimeout(() => setCopiedLiUri(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleLiTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liManualToken.trim() || isVerifyingLiToken) return;
    setIsVerifyingLiToken(true);
    try {
      await onConnectLinkedInToken(liManualToken.trim(), liManualMemberId.trim() || undefined);
      setLiManualToken('');
      setLiManualMemberId('');
      setShowLiTokenForm(false);
    } catch {
      // Error surfaced via linkedinError prop
    } finally {
      setIsVerifyingLiToken(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customUrl.trim() || isDiscoveringMcp) return;
    setCustomFormError(null);

    if (customKind === 'mcp_server') {
      setIsDiscoveringMcp(true);
      try {
        const res = await fetch('/api/workspace/mcp/discover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: customUrl.trim(),
            apiKey: customApiKey.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not verify Remote MCP server.');
        }
        onAddCustomConnector({
          name: customName.trim(),
          url: data.resolvedUrl || customUrl.trim(),
          kind: 'mcp_server',
          description: customDesc.trim(),
          apiKey: customApiKey.trim() || undefined,
          serverName: data.serverName,
          mcpTools: Array.isArray(data.tools) ? data.tools : [],
        });
        setCustomName('');
        setCustomUrl('');
        setCustomApiKey('');
        setCustomDesc('');
        setShowAddForm(false);
      } catch (err) {
        setCustomFormError(
          err instanceof Error ? err.message : 'Failed to connect to Remote MCP server.'
        );
      } finally {
        setIsDiscoveringMcp(false);
      }
      return;
    }

    onAddCustomConnector({
      name: customName.trim(),
      url: customUrl.trim(),
      kind: customKind,
      description: customDesc.trim(),
    });
    setCustomName('');
    setCustomUrl('');
    setCustomApiKey('');
    setCustomDesc('');
    setShowAddForm(false);
  };

  const handleSyncMcpConnector = async (item: CustomConnector) => {
    if (syncingMcpId) return;
    setSyncingMcpId(item.id);
    setCustomFormError(null);
    try {
      const res = await fetch('/api/workspace/mcp/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.url,
          apiKey: item.apiKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sync failed.');
      }
      onUpdateCustomConnector(item.id, {
        url: data.resolvedUrl || item.url,
        serverName: data.serverName || item.serverName,
        mcpTools: Array.isArray(data.tools) ? data.tools : [],
      });
    } catch (err) {
      setCustomFormError(err instanceof Error ? err.message : 'Failed to sync MCP tools.');
    } finally {
      setSyncingMcpId(null);
    }
  };

  const renderSwitch = (checked: boolean, label: string, onClick: () => void) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
        checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t.connectors.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
          {t.connectors.subtitle}
        </p>
      </div>

      {/* Google Account Connection Card */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Google Account'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 font-semibold shrink-0">
                {user?.email?.[0]?.toUpperCase() || 'G'}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.auth.connectedAs}
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user?.email || 'Not connected'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {hasToken ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Gmail · Google Drive active
                  </span>
                ) : (
                  <span>{t.auth.needsAuthBanner}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hasToken ? (
              <>
                <GoogleSignInButton
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  label={isSigningIn ? t.auth.signingIn : user ? t.auth.reconnect : t.auth.signIn}
                />
                {!isEmbedded && onSignInRedirect && (
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={onSignInRedirect}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {language === 'bn' ? 'Redirect লগইন' : 'Use Redirect'}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {t.auth.signOut}
              </button>
            )}
          </div>
        </div>

        {(authNotice || (!hasToken && isEmbedded)) && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2.5">
            <span className="flex-1 min-w-[200px] leading-relaxed">
              {authNotice ||
                (language === 'bn'
                  ? 'টিপস: মোবাইল বা প্রিভিউ ফ্রেমে Google লগইন পপ-আপ সাদা পেজে আটকালে অ্যাপটি সরাসরি নতুন ব্রাউজার ট্যাবে খুলে লগইন করুন।'
                  : 'Tip: If Google Sign-In shows a blank page inside the preview frame on mobile, open the app directly in a new browser tab first.')}
            </span>
            {isEmbedded && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'নতুন ট্যাবে খুলুন' : 'Open in New Tab'}</span>
              </a>
            )}
          </div>
        )}
      </section>

      {/* Built-in Connectors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Gmail */}
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.connectors.gmailTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {connectors.gmail ? t.connectors.enabled : t.connectors.disabled}
                    <span aria-hidden="true"> · </span>
                    <span>mail.google.com</span>
                  </p>
                </div>
              </div>
              {renderSwitch(connectors.gmail, t.connectors.gmailTitle, () =>
                onToggleConnector('gmail')
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.connectors.gmailDesc}
            </p>
          </div>

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            {t.connectors.gmailCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Google Drive */}
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <FolderKanban className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.connectors.driveTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {connectors.drive ? t.connectors.enabled : t.connectors.disabled}
                    <span aria-hidden="true"> · </span>
                    <span>drive.google.com</span>
                  </p>
                </div>
              </div>
              {renderSwitch(connectors.drive, t.connectors.driveTitle, () =>
                onToggleConnector('drive')
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.connectors.driveDesc}
            </p>
          </div>

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            {t.connectors.driveCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* YouTube Connector (with Dedicated YouTube Data API OAuth) */}
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Youtube className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.connectors.youtubeTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {connectors.youtube ? t.connectors.enabled : t.connectors.disabled}
                    <span aria-hidden="true"> · </span>
                    <span>
                      {youtubeProfile
                        ? `${t.connectors.youtubeConnectedAs}: ${youtubeProfile.title}`
                        : 'youtube.com'}
                    </span>
                  </p>
                </div>
              </div>
              {renderSwitch(connectors.youtube, t.connectors.youtubeTitle, () =>
                onToggleConnector('youtube')
              )}
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.connectors.youtubeDesc}
            </p>

            {/* YouTube OAuth Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              {youtubeProfile ? (
                <div className="flex items-center gap-2 min-w-0">
                  {youtubeProfile.thumbnailUrl && (
                    <img
                      src={youtubeProfile.thumbnailUrl}
                      alt={youtubeProfile.title}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                      {youtubeProfile.title}
                      {youtubeProfile.hasUploadScope ? ' · Auto-Upload Active' : ''}
                    </p>
                    {youtubeProfile.subscriberCount && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {youtubeProfile.subscriberCount} subscribers
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'অটো আপলোডের জন্য চ্যানেল কানেক্ট করুন'
                    : 'Connect channel to enable auto-upload'}
                </span>
              )}

              {youtubeProfile ? (
                <button
                  type="button"
                  onClick={onDisconnectYouTube}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {t.connectors.youtubeDisconnect}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onConnectYouTube}
                  disabled={!youtubeConfigured || isConnectingYouTube}
                  className="min-h-[38px] px-4 py-1.5 text-xs font-medium rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {isConnectingYouTube && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isConnectingYouTube
                      ? language === 'bn'
                        ? 'অপেক্ষা করুন...'
                        : 'Connecting...'
                      : t.connectors.youtubeConnect}
                  </span>
                </button>
              )}
            </div>

            {pendingYoutubeAuthUrl && !youtubeProfile && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-blue-900 dark:text-blue-200">
                  {language === 'bn'
                    ? 'পপআপ না খুললে নিচের লিংকে ট্যাপ করে Google অনুমোদন সম্পন্ন করুন:'
                    : 'If the popup did not open, tap below to authorize YouTube:'}
                </span>
                <a
                  href={pendingYoutubeAuthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'Google পেজ খুলুন' : 'Open Google Login'}</span>
                </a>
              </div>
            )}

            {!youtubeProfile && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
                {!youtubeConfigured ? (
                  <p>{t.connectors.youtubeNeedsSecret}</p>
                ) : (
                  <p className="font-medium text-slate-700 dark:text-slate-300">
                    {language === 'bn'
                      ? 'Google Cloud-এ নিচের Authorized Redirect URI যোগ থাকতে হবে:'
                      : 'Make sure this Authorized Redirect URI is saved in your Google OAuth Client:'}
                  </p>
                )}

                {youtubeCallbackUrl && (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                      {youtubeCallbackUrl}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyYtUri}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedYtUri ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{language === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{language === 'bn' ? 'কপি' : 'Copy'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {youtubeClientId && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                    Client ID: <span className="font-mono">{youtubeClientId}</span>
                  </p>
                )}

                <div className="flex flex-wrap gap-3 pt-0.5">
                  <a
                    href="https://console.cloud.google.com/apis/library/youtube.googleapis.com?project=gen-lang-client-0046238602"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{language === 'bn' ? '১. YouTube API অন করুন' : '1. Enable YouTube API'}</span>
                  </a>
                  <a
                    href={
                      youtubeClientId
                        ? `https://console.cloud.google.com/apis/credentials/oauthclient/${encodeURIComponent(
                            youtubeClientId
                          )}?project=gen-lang-client-0046238602`
                        : 'https://console.cloud.google.com/apis/credentials?project=gen-lang-client-0046238602'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>
                      {youtubeClientId
                        ? language === 'bn'
                          ? '২. OAuth Client-এ URI বসান'
                          : '2. Edit OAuth Client URIs'
                        : language === 'bn'
                        ? '২. Client ID তৈরি করুন'
                        : '2. Create OAuth Client'}
                    </span>
                  </a>
                </div>
              </div>
            )}

            {youtubeError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-1">
                <p className="font-medium">{youtubeError}</p>
                {youtubeCallbackUrl && (
                  <p className="text-[11px] opacity-90 break-all">
                    Redirect URI: <span className="font-mono">{youtubeCallbackUrl}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            {t.connectors.youtubeCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Web & Sites Connector */}
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.connectors.webTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {connectors.web ? t.connectors.enabled : t.connectors.disabled}
                    <span aria-hidden="true"> · </span>
                    <span>Search · URL Reader</span>
                  </p>
                </div>
              </div>
              {renderSwitch(connectors.web, t.connectors.webTitle, () =>
                onToggleConnector('web')
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.connectors.webDesc}
            </p>
          </div>

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            {t.connectors.webCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Facebook Connector (3P OAuth + Page Video Upload) */}
        <section className="md:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-3">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.connectors.facebookTitle}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {connectors.facebook ? t.connectors.enabled : t.connectors.disabled}
                  <span aria-hidden="true"> · </span>
                  <span>
                    {facebookProfile
                      ? `${t.connectors.facebookConnectedAs}: ${facebookProfile.name} (${facebookProfile.pages.length} Pages)`
                      : 'graph.facebook.com'}
                  </span>
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                  {t.connectors.facebookDesc}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {facebookProfile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowFbTokenForm((prev) => !prev)}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    {language === 'bn' ? 'টোকেন আপডেট করুন' : 'Update Token'}
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnectFacebook}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    {t.connectors.facebookDisconnect}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onConnectFacebook}
                    disabled={!facebookConfigured || isConnectingFacebook}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {isConnectingFacebook && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {isConnectingFacebook
                        ? language === 'bn'
                          ? 'অপেক্ষা করুন...'
                          : 'Connecting...'
                        : t.connectors.facebookConnect}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFbTokenForm((prev) => !prev)}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    {language === 'bn' ? 'Page Token দিয়ে কানেক্ট' : 'Connect via Page Token'}
                  </button>
                </>
              )}
              {renderSwitch(connectors.facebook, t.connectors.facebookTitle, () =>
                onToggleConnector('facebook')
              )}
            </div>
          </div>

          {facebookProfile && facebookProfile.pages.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {language === 'bn'
                  ? 'ভিডিও ও পোস্ট আপলোডের জন্য প্রস্তুত Facebook পেজ:'
                  : 'Connected Facebook Pages ready for video & post publishing:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {facebookProfile.pages.map((p) => (
                  <span
                    key={p.id}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    {p.name}
                    {p.category ? ` · ${p.category}` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {facebookProfile &&
            facebookProfile.missingPermissions &&
            facebookProfile.missingPermissions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-semibold">
                  {language === 'bn'
                    ? `আপনার বর্তমান Facebook টোকেনে প্রয়োজনীয় অনুমতি নেই: ${facebookProfile.missingPermissions.join(', ')}`
                    : `Missing permissions on current Facebook token: ${facebookProfile.missingPermissions.join(', ')}`}
                </p>
                <p className="leading-relaxed">
                  {language === 'bn'
                    ? 'পোস্ট করা, ভিডিও আপলোড, বা পেজের Bio/ছবি পরিবর্তনের জন্য Meta Graph API Explorer থেকে নতুন টোকেন জেনারেট করার সময় নিচের সবগুলো পারমিশন টিক চিহ্ন দিন: pages_manage_posts, pages_read_engagement, pages_manage_metadata এবং pages_show_list। তারপর "টোকেন আপডেট করুন" বাটনে নতুন টোকেন দিন।'
                    : 'To publish posts, upload videos, or update Page bio/photos, generate a new token in Meta Graph API Explorer with pages_manage_posts, pages_read_engagement, pages_manage_metadata, and pages_show_list checked, then paste it via Update Token.'}
                </p>
              </div>
            )}

          {pendingFacebookAuthUrl && !facebookProfile && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-blue-900 dark:text-blue-200">
                {language === 'bn'
                  ? 'পপআপ না খুললে নিচের লিংকে ট্যাপ করে Facebook অনুমোদন সম্পন্ন করুন:'
                  : 'If the popup did not open, tap below to authorize Facebook:'}
              </span>
              <a
                href={pendingFacebookAuthUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'Facebook পেজ খুলুন' : 'Open Facebook Login'}</span>
              </a>
            </div>
          )}

          {showFbTokenForm && (
            <form
              onSubmit={handleFbTokenSubmit}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
            >
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {language === 'bn'
                  ? 'Meta Graph API Explorer থেকে আপনার Access Token (pages_manage_posts, pages_read_engagement, pages_manage_metadata ও pages_show_list সবগুলোতে টিক দিয়ে) কপি করে নিচে দিন:'
                  : 'Paste a Facebook Access Token (with pages_manage_posts, pages_read_engagement, pages_manage_metadata & pages_show_list all checked) from Meta Graph API Explorer:'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <input
                    type="password"
                    required
                    value={fbManualToken}
                    onChange={(e) => setFbManualToken(e.target.value)}
                    placeholder={
                      language === 'bn' ? 'Page Access Token লিখুন...' : 'Paste Facebook Access Token...'
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={fbManualPageId}
                    onChange={(e) => setFbManualPageId(e.target.value)}
                    placeholder={language === 'bn' ? 'Page ID (ঐচ্ছিক)' : 'Page ID (optional)'}
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href="https://developers.facebook.com/tools/explorer/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>
                    {language === 'bn' ? 'Meta Graph Explorer খুলুন' : 'Open Meta Graph Explorer'}
                  </span>
                </a>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFbTokenForm(false)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    {t.connectors.customCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingFbToken}
                    className="min-h-[36px] px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium inline-flex items-center gap-1.5"
                  >
                    {isVerifyingFbToken && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{language === 'bn' ? 'যাচাই ও কানেক্ট' : 'Verify & Connect'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {!facebookProfile && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              {!facebookConfigured ? (
                <p>{t.connectors.facebookNeedsSecret}</p>
              ) : (
                <p className="font-medium text-slate-700 dark:text-slate-300">
                  {language === 'bn'
                    ? 'Meta App Dashboard-এর Facebook Login > Settings-এ নিচের Valid OAuth Redirect URI যোগ থাকতে হবে:'
                    : 'Make sure this Valid OAuth Redirect URI is saved in Meta App Dashboard > Facebook Login > Settings:'}
                </p>
              )}

              {facebookCallbackUrl && (
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                    {facebookCallbackUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyFbUri}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedFbUri ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{language === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'কপি' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {facebookAppId && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  Facebook App ID: <span className="font-mono">{facebookAppId}</span>
                </p>
              )}

              <div className="flex flex-wrap gap-3 pt-0.5">
                <a
                  href="https://developers.facebook.com/apps/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>{language === 'bn' ? 'Meta App Dashboard খুলুন' : 'Open Meta App Dashboard'}</span>
                </a>
              </div>
            </div>
          )}

          {facebookError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-1">
              <p className="font-medium">{facebookError}</p>
            </div>
          )}

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {t.connectors.facebookCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* LinkedIn Connector (3P OAuth + Posts & Native Video Upload) */}
        <section className="md:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Linkedin className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-3">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.connectors.linkedinTitle}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {connectors.linkedin ? t.connectors.enabled : t.connectors.disabled}
                  <span aria-hidden="true"> · </span>
                  <span>
                    {linkedinProfile
                      ? `${t.connectors.linkedinConnectedAs}: ${linkedinProfile.name}`
                      : 'linkedin.com'}
                  </span>
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                  {t.connectors.linkedinDesc}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {linkedinProfile ? (
                <button
                  type="button"
                  onClick={onDisconnectLinkedIn}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {t.connectors.linkedinDisconnect}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onConnectLinkedIn}
                    disabled={!linkedinConfigured || isConnectingLinkedIn}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {isConnectingLinkedIn && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {isConnectingLinkedIn
                        ? language === 'bn'
                          ? 'অপেক্ষা করুন...'
                          : 'Connecting...'
                        : t.connectors.linkedinConnect}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLiTokenForm((prev) => !prev)}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    {language === 'bn' ? 'Access Token দিয়ে কানেক্ট' : 'Connect via Access Token'}
                  </button>
                </>
              )}
              {renderSwitch(connectors.linkedin, t.connectors.linkedinTitle, () =>
                onToggleConnector('linkedin')
              )}
            </div>
          </div>

          {linkedinProfile && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center gap-3">
              {linkedinProfile.pictureUrl && (
                <img
                  src={linkedinProfile.pictureUrl}
                  alt={linkedinProfile.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-emerald-200 dark:border-emerald-800 shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                  {linkedinProfile.name} · Post & Video Upload Ready
                </p>
                <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 truncate">
                  {linkedinProfile.email || linkedinProfile.authorUrn}
                </p>
              </div>
            </div>
          )}

          {pendingLinkedinAuthUrl && !linkedinProfile && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-blue-900 dark:text-blue-200">
                {language === 'bn'
                  ? 'পপআপ না খুললে নিচের লিংকে ট্যাপ করে LinkedIn অনুমোদন সম্পন্ন করুন:'
                  : 'If the popup did not open, tap below to authorize LinkedIn:'}
              </span>
              <a
                href={pendingLinkedinAuthUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'LinkedIn পেজ খুলুন' : 'Open LinkedIn Login'}</span>
              </a>
            </div>
          )}

          {showLiTokenForm && !linkedinProfile && (
            <form
              onSubmit={handleLiTokenSubmit}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
            >
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {language === 'bn'
                  ? 'LinkedIn Developer Portal-এর OAuth Token Generator থেকে openid, profile ও w_member_social স্কোপসহ Access Token কপি করে নিচে দিলে সাথে সাথে পোস্ট ও ভিডিও আপলোড চালু হবে:'
                  : 'Paste a LinkedIn OAuth Access Token (with openid, profile & w_member_social scopes) from LinkedIn Token Generator to connect immediately:'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <input
                    type="password"
                    required
                    value={liManualToken}
                    onChange={(e) => setLiManualToken(e.target.value)}
                    placeholder={
                      language === 'bn'
                        ? 'LinkedIn Access Token লিখুন...'
                        : 'Paste LinkedIn Access Token...'
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={liManualMemberId}
                    onChange={(e) => setLiManualMemberId(e.target.value)}
                    placeholder={
                      language === 'bn' ? 'Member ID (ঐচ্ছিক)' : 'Member ID (optional)'
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href="https://www.linkedin.com/developers/tools/oauth/token-generator"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>
                    {language === 'bn'
                      ? 'LinkedIn Token Generator খুলুন'
                      : 'Open LinkedIn Token Generator'}
                  </span>
                </a>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLiTokenForm(false)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    {t.connectors.customCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingLiToken}
                    className="min-h-[36px] px-4 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-medium inline-flex items-center gap-1.5"
                  >
                    {isVerifyingLiToken && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{language === 'bn' ? 'যাচাই ও কানেক্ট' : 'Verify & Connect'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {!linkedinProfile && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              {!linkedinConfigured ? (
                <p>{t.connectors.linkedinNeedsSecret}</p>
              ) : (
                <p className="font-medium text-slate-700 dark:text-slate-300">
                  {language === 'bn'
                    ? 'LinkedIn Developer Portal > Auth > Authorized redirect URLs-এ নিচের URI যোগ থাকতে হবে:'
                    : 'Make sure this Authorized Redirect URL is saved in LinkedIn Developer Portal > Auth:'}
                </p>
              )}

              {linkedinCallbackUrl && (
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                    {linkedinCallbackUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyLiUri}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedLiUri ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{language === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'কপি' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {linkedinClientId && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  LinkedIn Client ID: <span className="font-mono">{linkedinClientId}</span>
                </p>
              )}

              <div className="flex flex-wrap gap-3 pt-0.5">
                <a
                  href="https://www.linkedin.com/developers/apps"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>
                    {language === 'bn'
                      ? 'LinkedIn Developer Portal খুলুন'
                      : 'Open LinkedIn Developers'}
                  </span>
                </a>
              </div>
            </div>
          )}

          {linkedinError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-1">
              <p className="font-medium">{linkedinError}</p>
            </div>
          )}

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {t.connectors.linkedinCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Telegram Automation Connector (MTProto User Login + Optional Env Bot) */}
        <section className="md:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.connectors.telegramTitle}
                  </h2>
                  {telegramProfile ? (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                      {t.connectors.telegramConnectedAs} ({telegramProfile.mode === 'bot' ? 'Bot' : 'User'})
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300">
                      {language === 'bn' ? 'চ্যানেল ও গ্রুপ অটোমেশন' : 'Channel & Group Automation'}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                  {t.connectors.telegramDesc}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap shrink-0">
              {telegramProfile ? (
                <button
                  type="button"
                  onClick={onDisconnectTelegram}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {t.connectors.telegramDisconnect}
                </button>
              ) : (
                telegramBotConfigured && (
                  <button
                    type="button"
                    disabled={isConnectingTelegram || tgLocalBusy}
                    onClick={() => void onConnectTelegramBot()}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-xl border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {isConnectingTelegram && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{language === 'bn' ? 'Env Bot কানেক্ট করুন' : 'Connect Env Bot'}</span>
                  </button>
                )
              )}
              {renderSwitch(connectors.telegram, t.connectors.telegramTitle, () =>
                onToggleConnector('telegram')
              )}
            </div>
          </div>

          {telegramProfile && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                    {telegramProfile.name}
                    {telegramProfile.username ? ` (@${telegramProfile.username})` : ''}
                    {telegramProfile.phone ? ` · +${telegramProfile.phone.replace(/^\+/, '')}` : ''}
                  </p>
                  <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                    {telegramProfile.mode === 'user'
                      ? language === 'bn'
                        ? `${telegramProfile.chats.length}টি চ্যানেল/গ্রুপ সিঙ্ক হয়েছে · পোস্ট, ভিডিও আপলোড, লাইক, কমেন্ট ও ফরওয়ার্ড প্রস্তুত`
                        : `${telegramProfile.chats.length} channels & groups synced · Posts, Video Upload, Likes, Comments & Forwarding ready`
                      : language === 'bn'
                      ? 'Bot মোড চালু · যেকোনো চ্যানেল/গ্রুপের @username দিলে পোস্ট ও ভিডিও আপলোড করা যাবে'
                      : 'Bot mode active · Provide any channel @username where this bot is admin to post & upload videos'}
                  </p>
                </div>
              </div>
              {telegramProfile.chats.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {telegramProfile.chats.slice(0, 8).map((chat) => (
                    <span
                      key={chat.id}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-slate-700 dark:text-slate-200"
                    >
                      {chat.title}
                      {chat.username ? ` (@${chat.username})` : ''}
                    </span>
                  ))}
                  {telegramProfile.chats.length > 8 && (
                    <span className="text-[11px] px-2 py-1 text-emerald-700 dark:text-emerald-300">
                      +{telegramProfile.chats.length - 8} more
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {!telegramProfile && telegramConfigured && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              {!tgLoginToken ? (
                <form onSubmit={handleTgSendCode} className="space-y-3">
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {language === 'bn'
                      ? 'আপনার Telegram ফোন নম্বর (দেশের কোডসহ, যেমন: +8801712345678) দিন। আপনার Telegram অ্যাপে একটি OTP কোড যাবে:'
                      : 'Enter your Telegram phone number with country code (e.g. +8801712345678) to receive an OTP verification code in Telegram:'}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="tel"
                      required
                      value={tgPhone}
                      onChange={(e) => setTgPhone(e.target.value)}
                      placeholder="+8801712345678"
                      className="flex-1 min-h-[42px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={tgLocalBusy || isConnectingTelegram || !tgPhone.trim()}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {(tgLocalBusy || isConnectingTelegram) && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>{language === 'bn' ? 'OTP কোড পাঠান' : 'Send OTP Code'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleTgVerifySubmit} className="space-y-3">
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {tgNeedsPassword
                      ? language === 'bn'
                        ? 'আপনার Telegram অ্যাকাউন্টে 2FA পাসওয়ার্ড চালু আছে। নিচে 2FA পাসওয়ার্ড দিন:'
                        : 'Your Telegram account has Two-Step Verification (2FA) enabled. Enter your password below:'
                      : tgCodeViaApp
                      ? language === 'bn'
                        ? `${tgPhone} নম্বরের Telegram অ্যাপে যে ৫-সংখ্যার কোড এসেছে তা লিখুন:`
                        : `Enter the verification code sent to your Telegram app for ${tgPhone}:`
                      : language === 'bn'
                      ? `${tgPhone} নম্বরে SMS-এ পাঠানো কোড লিখুন:`
                      : `Enter the SMS verification code sent to ${tgPhone}:`}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {!tgNeedsPassword && (
                      <input
                        type="text"
                        required
                        value={tgOtpCode}
                        onChange={(e) => setTgOtpCode(e.target.value)}
                        placeholder={language === 'bn' ? 'OTP কোড (যেমন: 12345)' : 'OTP Code (e.g. 12345)'}
                        className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    )}
                    <input
                      type="password"
                      required={tgNeedsPassword}
                      value={tgPassword}
                      onChange={(e) => setTgPassword(e.target.value)}
                      placeholder={
                        tgNeedsPassword
                          ? language === 'bn'
                            ? 'Telegram 2FA পাসওয়ার্ড লিখুন'
                            : 'Enter Telegram 2FA Password'
                          : language === 'bn'
                          ? '2FA পাসওয়ার্ড (থাকলে দিন)'
                          : '2FA Password (if enabled)'
                      }
                      className={`w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 ${
                        tgNeedsPassword ? 'sm:col-span-2' : ''
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTgLoginToken(null);
                        setTgNeedsPassword(false);
                        setTgOtpCode('');
                        setTgPassword('');
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    >
                      {t.connectors.customCancel}
                    </button>
                    <button
                      type="submit"
                      disabled={tgLocalBusy || isConnectingTelegram}
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-medium inline-flex items-center gap-1.5"
                    >
                      {(tgLocalBusy || isConnectingTelegram) && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>{language === 'bn' ? 'যাচাই ও কানেক্ট' : 'Verify & Connect'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {!telegramProfile && !telegramConfigured && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              <p>{t.connectors.telegramNeedsSecret}</p>
              <a
                href="https://my.telegram.org"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                <ExternalLink className="w-3 h-3" />
                <span>{language === 'bn' ? 'my.telegram.org খুলুন' : 'Open my.telegram.org'}</span>
              </a>
            </div>
          )}

          {telegramError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              <p className="font-medium">{telegramError}</p>
            </div>
          )}

          <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {t.connectors.telegramCaps.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Custom App / Site Connectors (Claude-style Add Custom Connector) */}
      <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.connectors.customTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {t.connectors.customSubtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.connectors.addCustomBtn}</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddSubmit}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {language === 'bn'
                  ? 'দ্রুত সেটআপ প্রিসেট:'
                  : 'Quick-fill preset:'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCustomKind('mcp_server');
                  setCustomName('Creator AI Studio');
                  setCustomUrl('https://remixcreatoraistudio.ai.studio/mcp');
                  setCustomDesc(
                    'Generate images, speech audio, and MP4 videos via Creator AI Studio MCP tools'
                  );
                  setCustomFormError(null);
                }}
                className="min-h-[34px] px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Creator AI Studio (/mcp)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.connectors.customNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={t.connectors.customNamePlaceholder}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.connectors.customTypeLabel}
                </label>
                <select
                  value={customKind}
                  onChange={(e) =>
                    setCustomKind(
                      e.target.value as 'mcp_server' | 'website_source' | 'webhook_action'
                    )
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="mcp_server">{t.connectors.customTypeMcp}</option>
                  <option value="website_source">{t.connectors.customTypeWebsite}</option>
                  <option value="webhook_action">{t.connectors.customTypeWebhook}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.connectors.customUrlLabel}
              </label>
              <input
                type="url"
                required
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder={t.connectors.customUrlPlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {customKind === 'mcp_server' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.connectors.customApiKeyLabel}
                </label>
                <input
                  type="password"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder={t.connectors.customApiKeyPlaceholder}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.connectors.customDescLabel}
              </label>
              <input
                type="text"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder={t.connectors.customDescPlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {customFormError && (
              <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {customFormError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDiscoveringMcp}
                onClick={() => {
                  setShowAddForm(false);
                  setCustomFormError(null);
                }}
                className="min-h-[40px] px-4 py-2 text-xs font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                {t.connectors.customCancel}
              </button>
              <button
                type="submit"
                disabled={isDiscoveringMcp}
                className="min-h-[40px] px-4 py-2 text-xs font-medium rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white inline-flex items-center gap-1.5"
              >
                {isDiscoveringMcp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isDiscoveringMcp ? t.connectors.customTesting : t.connectors.customSave}</span>
              </button>
            </div>
          </form>
        )}

        {customFormError && !showAddForm && (
          <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {customFormError}
          </div>
        )}

        {customConnectors.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {t.connectors.customEmpty}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {customConnectors.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.name}
                    </p>
                    {item.kind === 'mcp_server' && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {item.mcpTools?.length || 0} MCP Tools
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {item.kind === 'mcp_server'
                      ? 'Remote MCP App'
                      : item.kind === 'webhook_action'
                      ? 'Webhook Action'
                      : 'Website Source'}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono">{item.url}</span>
                  </p>
                  {item.kind === 'mcp_server' && item.mcpTools && item.mcpTools.length > 0 && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 line-clamp-2">
                      {item.mcpTools.map((tool) => tool.name).join(', ')}
                    </p>
                  )}
                  {item.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.kind === 'mcp_server' && (
                    <button
                      type="button"
                      disabled={syncingMcpId === item.id}
                      onClick={() => void handleSyncMcpConnector(item)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingMcpId === item.id ? 'animate-spin' : ''}`}
                      />
                      <span>{t.connectors.customSync}</span>
                    </button>
                  )}
                  {renderSwitch(item.enabled, item.name, () => onToggleCustomConnector(item.id))}
                  <button
                    type="button"
                    onClick={() => onRemoveCustomConnector(item.id)}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                    aria-label={t.connectors.customRemove}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Preferences Bar (Language & Theme) */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {t.preferences.language}
          </span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => onChangeLanguage('bn')}
              className={`min-h-[36px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                language === 'bn'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`min-h-[36px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                language === 'en'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {t.preferences.theme}
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {theme === 'light' ? (
              <>
                <Moon className="w-3.5 h-3.5" />
                <span>{t.preferences.dark}</span>
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5" />
                <span>{t.preferences.light}</span>
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
};
