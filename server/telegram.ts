import crypto from 'crypto';
import { Api, TelegramClient, client as tgClient, sessions } from 'telegram';
import { WorkspaceApiError } from './workspace.ts';

const { StringSession } = sessions;
const { CustomFile } = tgClient.uploads;

export interface TelegramChatSummary {
  id: string;
  title: string;
  username?: string;
  type: 'channel' | 'group' | 'supergroup' | 'saved';
  memberCount?: number;
  canPost?: boolean;
}

export interface TelegramProfile {
  mode: 'user' | 'bot';
  id: string;
  name: string;
  username?: string;
  phone?: string;
  chats: TelegramChatSummary[];
}

export interface TelegramSessionData {
  mode: 'user' | 'bot';
  sessionString?: string;
  botToken?: string;
  userId: string;
  name: string;
  username?: string;
  phone?: string;
  chats: TelegramChatSummary[];
  createdAt: number;
}

export interface TelegramPostSummary {
  id: number;
  chatId: string;
  chatTitle: string;
  chatUsername?: string;
  text: string;
  date: string;
  views?: number;
  forwards?: number;
  repliesCount?: number;
  reactionsCount?: number;
  hasMedia?: boolean;
  mediaType?: string;
  url?: string;
}

interface PendingTelegramLogin {
  client: TelegramClient;
  phoneNumber: string;
  phoneCodeHash: string;
  stage: 'needs_code' | 'needs_password';
  createdAt: number;
}

const pendingTelegramLogins = new Map<string, PendingTelegramLogin>();

function cleanupPendingLogins() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [token, entry] of pendingTelegramLogins.entries()) {
    if (entry.createdAt < cutoff) {
      pendingTelegramLogins.delete(token);
      void entry.client.disconnect().catch(() => {});
      void entry.client.destroy().catch(() => {});
    }
  }
}

function getTelegramApiCredentials(): { apiId: number; apiHash: string } {
  const rawId = (process.env.TELEGRAM_API_ID || '').trim();
  const apiId = Number.parseInt(rawId, 10);
  const apiHash = (process.env.TELEGRAM_API_HASH || '').trim();
  if (!Number.isFinite(apiId) || apiId <= 0 || !apiHash) {
    throw new WorkspaceApiError(
      'Telegram MTProto credentials (TELEGRAM_API_ID and TELEGRAM_API_HASH) are not configured in Settings > Secrets yet. Obtain them from https://my.telegram.org.',
      400
    );
  }
  return { apiId, apiHash };
}

export function isTelegramConfigured(): boolean {
  const rawId = (process.env.TELEGRAM_API_ID || '').trim();
  const apiId = Number.parseInt(rawId, 10);
  const apiHash = (process.env.TELEGRAM_API_HASH || '').trim();
  return Number.isFinite(apiId) && apiId > 0 && Boolean(apiHash);
}

export function isTelegramBotEnvConfigured(): boolean {
  return Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());
}

function getErrorCode(err: unknown): string {
  if (err && typeof err === 'object') {
    const rec = err as { errorMessage?: unknown; message?: unknown };
    if (typeof rec.errorMessage === 'string' && rec.errorMessage) return rec.errorMessage;
    if (typeof rec.message === 'string' && rec.message) return rec.message;
  }
  return String(err || 'Unknown Telegram error');
}

function mapTelegramError(err: unknown): WorkspaceApiError {
  if (err instanceof WorkspaceApiError) return err;
  const msg = getErrorCode(err);
  if (msg.includes('AUTH_KEY_UNREGISTERED') || msg.includes('SESSION_REVOKED') || msg.includes('USER_DEACTIVATED')) {
    return new WorkspaceApiError('Telegram session expired or revoked. Please sign in again.', 401);
  }
  if (msg.includes('PHONE_NUMBER_INVALID')) {
    return new WorkspaceApiError('Invalid phone number. Include country code (e.g. +8801712345678).', 400);
  }
  if (msg.includes('PHONE_CODE_INVALID')) {
    return new WorkspaceApiError('Invalid OTP verification code. Please check Telegram and try again.', 400);
  }
  if (msg.includes('PHONE_CODE_EXPIRED')) {
    return new WorkspaceApiError('Verification code expired. Please request a new code.', 400);
  }
  if (msg.includes('PASSWORD_HASH_INVALID')) {
    return new WorkspaceApiError('Incorrect Telegram 2FA password.', 400);
  }
  if (msg.includes('CHAT_ADMIN_REQUIRED') || msg.includes('CHAT_WRITE_FORBIDDEN')) {
    return new WorkspaceApiError('You do not have permission to post or manage messages in this chat/channel.', 403);
  }
  if (msg.includes('MSG_ID_INVALID') || msg.includes('MESSAGE_ID_INVALID')) {
    return new WorkspaceApiError('Message ID not found, or comments/discussion group are disabled for this post.', 400);
  }
  if (msg.includes('FLOOD_WAIT_')) {
    const secs = msg.match(/FLOOD_WAIT_(\d+)/)?.[1] || 'a few';
    return new WorkspaceApiError(`Telegram rate limit reached. Please wait ${secs} seconds and retry.`, 429);
  }
  return new WorkspaceApiError(msg || 'Telegram request failed.', 500);
}

export function normalizeTelegramTarget(raw: string): { peer: string; messageId?: number } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    throw new WorkspaceApiError('Target channel, group, username, or t.me link is required.', 400);
  }
  if (trimmed.toLowerCase() === 'me' || trimmed.toLowerCase() === 'saved') {
    return { peer: 'me' };
  }

  // Handle https://t.me/c/<internalId>/<msgId>
  const privateChannelMatch = trimmed.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/c\/(\d+)(?:\/(\d+))?/i);
  if (privateChannelMatch) {
    return {
      peer: `-100${privateChannelMatch[1]}`,
      messageId: privateChannelMatch[2] ? Number.parseInt(privateChannelMatch[2], 10) : undefined,
    };
  }

  // Handle https://t.me/<username>/<msgId> or t.me/<username>
  const publicMatch = trimmed.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{3,})(?:\/(\d+))?/i);
  if (publicMatch) {
    return {
      peer: publicMatch[1],
      messageId: publicMatch[2] ? Number.parseInt(publicMatch[2], 10) : undefined,
    };
  }

  if (/^-?\d+$/.test(trimmed)) {
    return { peer: trimmed };
  }

  return { peer: trimmed.replace(/^@/, '') };
}

function buildPostUrl(chat: { id?: string; username?: string }, messageId?: number): string | undefined {
  if (!messageId) return undefined;
  if (chat.username) {
    return `https://t.me/${chat.username}/${messageId}`;
  }
  if (chat.id && chat.id.startsWith('-100')) {
    return `https://t.me/c/${chat.id.slice(4)}/${messageId}`;
  }
  return undefined;
}

async function withUserClient<T>(
  session: TelegramSessionData,
  fn: (client: TelegramClient) => Promise<T>
): Promise<T> {
  if (session.mode !== 'user' || !session.sessionString) {
    throw new WorkspaceApiError('Active Telegram user session is required.', 400);
  }
  const { apiId, apiHash } = getTelegramApiCredentials();
  const client = new TelegramClient(new StringSession(session.sessionString), apiId, apiHash, {
    connectionRetries: 3,
  });
  try {
    client.setLogLevel('error' as never);
  } catch {
    // Ignore log level mismatch
  }
  try {
    await client.connect();
    return await fn(client);
  } catch (err) {
    throw mapTelegramError(err);
  } finally {
    await client.disconnect().catch(() => {});
    await client.destroy().catch(() => {});
  }
}

async function resolvePeerEntity(client: TelegramClient, peer: string): Promise<string | number> {
  if (peer === 'me') return 'me';
  if (/^-?\d+$/.test(peer)) {
    const numId = Number(peer);
    try {
      await client.getInputEntity(numId);
      return numId;
    } catch {
      // Populate dialog entity cache for numeric IDs in a fresh stateless session
      await client.getDialogs({ limit: 80 });
      try {
        await client.getInputEntity(numId);
        return numId;
      } catch {
        return peer;
      }
    }
  }
  return peer;
}

function extractChatMeta(entity: unknown, fallbackPeer: string): { id: string; title: string; username?: string } {
  if (!entity || typeof entity !== 'object') {
    return { id: fallbackPeer, title: fallbackPeer };
  }
  const rec = entity as {
    id?: { toString(): string } | string | number;
    title?: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    broadcast?: boolean;
    megagroup?: boolean;
    className?: string;
  };
  const rawId = rec.id !== undefined ? String(rec.id) : fallbackPeer;
  const isChannelLike = rec.className === 'Channel' || rec.broadcast || rec.megagroup;
  const formattedId =
    isChannelLike && !rawId.startsWith('-100')
      ? `-100${rawId.replace(/^-/, '')}`
      : rec.className === 'Chat' && !rawId.startsWith('-')
      ? `-${rawId}`
      : rawId;
  const fullName = [rec.firstName, rec.lastName].filter(Boolean).join(' ').trim();
  const title = rec.title || fullName || (rec.username ? `@${rec.username}` : fallbackPeer);
  return {
    id: formattedId,
    title,
    username: rec.username || undefined,
  };
}

async function listDialogsInternal(client: TelegramClient): Promise<TelegramChatSummary[]> {
  const dialogs = await client.getDialogs({ limit: 60 });
  const chats: TelegramChatSummary[] = [
    {
      id: 'me',
      title: 'Saved Messages',
      type: 'saved',
      canPost: true,
    },
  ];

  for (const dialog of dialogs) {
    const entity = dialog.entity as
      | {
          className?: string;
          id?: { toString(): string } | number | string;
          title?: string;
          username?: string;
          broadcast?: boolean;
          megagroup?: boolean;
          creator?: boolean;
          adminRights?: unknown;
          defaultBannedRights?: { sendMessages?: boolean };
          participantsCount?: number;
        }
      | undefined;

    if (!entity) continue;
    const isChannel = Boolean(dialog.isChannel || entity.broadcast);
    const isGroup = Boolean(dialog.isGroup || entity.megagroup || entity.className === 'Chat');
    if (!isChannel && !isGroup) continue;

    const meta = extractChatMeta(entity, String(dialog.id || ''));
    const canPost = isChannel
      ? Boolean(entity.creator || entity.adminRights)
      : !entity.defaultBannedRights?.sendMessages || Boolean(entity.creator || entity.adminRights);

    chats.push({
      id: meta.id,
      title: dialog.title || meta.title,
      username: meta.username,
      type: entity.megagroup ? 'supergroup' : isChannel ? 'channel' : 'group',
      memberCount: typeof entity.participantsCount === 'number' ? entity.participantsCount : undefined,
      canPost,
    });
  }

  return chats;
}

export async function startTelegramPhoneLogin(phoneNumber: string): Promise<{
  loginToken: string;
  isCodeViaApp: boolean;
}> {
  cleanupPendingLogins();
  const cleanPhone = (phoneNumber || '').trim();
  if (!cleanPhone || cleanPhone.length < 6) {
    throw new WorkspaceApiError('Please enter a valid Telegram phone number with country code (e.g. +88017...).', 400);
  }

  const { apiId, apiHash } = getTelegramApiCredentials();
  const client = new TelegramClient(new StringSession(''), apiId, apiHash, {
    connectionRetries: 3,
  });
  try {
    client.setLogLevel('error' as never);
  } catch {
    // Ignore
  }

  try {
    await client.connect();
    const { phoneCodeHash, isCodeViaApp } = await client.sendCode({ apiId, apiHash }, cleanPhone);
    const loginToken = crypto.randomBytes(16).toString('hex');
    pendingTelegramLogins.set(loginToken, {
      client,
      phoneNumber: cleanPhone,
      phoneCodeHash,
      stage: 'needs_code',
      createdAt: Date.now(),
    });
    return { loginToken, isCodeViaApp };
  } catch (err) {
    await client.disconnect().catch(() => {});
    await client.destroy().catch(() => {});
    throw mapTelegramError(err);
  }
}

export async function completeTelegramPhoneLogin(params: {
  loginToken: string;
  phoneCode?: string;
  password?: string;
}): Promise<{
  needsPassword?: boolean;
  session?: TelegramSessionData;
  profile?: TelegramProfile;
}> {
  cleanupPendingLogins();
  const entry = pendingTelegramLogins.get(params.loginToken);
  if (!entry) {
    throw new WorkspaceApiError('Login session expired. Please request a new verification code.', 400);
  }

  const { apiId, apiHash } = getTelegramApiCredentials();
  const { client } = entry;

  try {
    if (entry.stage === 'needs_code') {
      const code = (params.phoneCode || '').trim();
      if (!code) {
        throw new WorkspaceApiError('Please enter the OTP verification code sent to Telegram.', 400);
      }

      try {
        await client.invoke(
          new Api.auth.SignIn({
            phoneNumber: entry.phoneNumber,
            phoneCodeHash: entry.phoneCodeHash,
            phoneCode: code,
          })
        );
      } catch (signInErr) {
        const errText = getErrorCode(signInErr);
        if (errText.includes('SESSION_PASSWORD_NEEDED')) {
          entry.stage = 'needs_password';
          if (!(params.password || '').trim()) {
            return { needsPassword: true };
          }
          await client.signInWithPassword(
            { apiId, apiHash },
            {
              password: async () => (params.password || '').trim(),
              onError: (pwErr) => {
                throw pwErr;
              },
            }
          );
        } else {
          throw signInErr;
        }
      }
    } else {
      const pw = (params.password || '').trim();
      if (!pw) {
        return { needsPassword: true };
      }
      await client.signInWithPassword(
        { apiId, apiHash },
        {
          password: async () => pw,
          onError: (pwErr) => {
            throw pwErr;
          },
        }
      );
    }

    const me = (await client.getMe()) as Api.User;
    const chats = await listDialogsInternal(client);
    const rawSavedSession = client.session.save() as unknown;
    const sessionString = typeof rawSavedSession === 'string' ? rawSavedSession : '';
    const fullName = [me.firstName, me.lastName].filter(Boolean).join(' ').trim() || me.username || entry.phoneNumber;

    const session: TelegramSessionData = {
      mode: 'user',
      sessionString,
      userId: String(me.id),
      name: fullName,
      username: me.username || undefined,
      phone: me.phone || entry.phoneNumber,
      chats,
      createdAt: Date.now(),
    };

    const profile: TelegramProfile = {
      mode: 'user',
      id: session.userId,
      name: session.name,
      username: session.username,
      phone: session.phone,
      chats,
    };

    pendingTelegramLogins.delete(params.loginToken);
    await client.disconnect().catch(() => {});
    await client.destroy().catch(() => {});

    return { session, profile };
  } catch (err) {
    const mapped = mapTelegramError(err);
    const rawMsg = getErrorCode(err);
    // Keep session alive for retry when password or code was simply mistyped
    if (
      !rawMsg.includes('PASSWORD_HASH_INVALID') &&
      !rawMsg.includes('PHONE_CODE_INVALID')
    ) {
      pendingTelegramLogins.delete(params.loginToken);
      await client.disconnect().catch(() => {});
      await client.destroy().catch(() => {});
    }
    throw mapped;
  }
}

async function callTelegramBotApi<T>(botToken: string, method: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string; error_code?: number };
  if (!res.ok || !data.ok) {
    const status = data.error_code === 401 ? 401 : data.error_code === 403 ? 403 : 400;
    throw new WorkspaceApiError(data.description || `Telegram Bot API ${method} failed`, status);
  }
  return data.result as T;
}

export async function connectTelegramEnvBot(): Promise<{
  session: TelegramSessionData;
  profile: TelegramProfile;
}> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) {
    throw new WorkspaceApiError('TELEGRAM_BOT_TOKEN is not configured in Settings > Secrets.', 400);
  }

  const me = await callTelegramBotApi<{ id: number; first_name?: string; username?: string }>(botToken, 'getMe');
  const session: TelegramSessionData = {
    mode: 'bot',
    botToken,
    userId: String(me.id),
    name: me.first_name || `@${me.username || 'TelegramBot'}`,
    username: me.username,
    chats: [],
    createdAt: Date.now(),
  };
  const profile: TelegramProfile = {
    mode: 'bot',
    id: session.userId,
    name: session.name,
    username: session.username,
    chats: [],
  };
  return { session, profile };
}

export async function listTelegramChats(session: TelegramSessionData): Promise<TelegramChatSummary[]> {
  if (session.mode === 'bot') {
    return session.chats;
  }
  const chats = await withUserClient(session, async (client) => listDialogsInternal(client));
  session.chats = chats;
  return chats;
}

export async function readTelegramChannelPosts(
  session: TelegramSessionData,
  target: string,
  limit = 10
): Promise<{
  chatId: string;
  chatTitle: string;
  chatUsername?: string;
  posts: TelegramPostSummary[];
}> {
  if (session.mode === 'bot') {
    throw new WorkspaceApiError(
      'Reading posts from any Telegram channel requires signing in with your Telegram phone number (MTProto User mode).',
      400
    );
  }

  const { peer } = normalizeTelegramTarget(target);
  const clampedLimit = Math.min(Math.max(Number(limit) || 10, 1), 25);

  return withUserClient(session, async (client) => {
    const resolved = await resolvePeerEntity(client, peer);
    const entity = await client.getEntity(resolved);
    const meta = extractChatMeta(entity, peer);
    const messages = await client.getMessages(entity, { limit: clampedLimit });

    const posts: TelegramPostSummary[] = [];
    for (const msg of messages) {
      if (!msg || !msg.id) continue;
      let reactionsCount = 0;
      if (msg.reactions?.results) {
        for (const r of msg.reactions.results) {
          reactionsCount += Number(r.count || 0);
        }
      }
      const mediaClass = (msg.media as { className?: string } | undefined)?.className;
      posts.push({
        id: msg.id,
        chatId: meta.id,
        chatTitle: meta.title,
        chatUsername: meta.username,
        text: (msg.message || '').trim() || (mediaClass ? `[Media: ${mediaClass}]` : '[Service/Empty message]'),
        date: msg.date ? new Date(msg.date * 1000).toISOString() : new Date().toISOString(),
        views: typeof msg.views === 'number' ? msg.views : undefined,
        forwards: typeof msg.forwards === 'number' ? msg.forwards : undefined,
        repliesCount: typeof msg.replies?.replies === 'number' ? msg.replies.replies : undefined,
        reactionsCount: reactionsCount || undefined,
        hasMedia: Boolean(msg.media),
        mediaType: mediaClass,
        url: buildPostUrl(meta, msg.id),
      });
    }

    return {
      chatId: meta.id,
      chatTitle: meta.title,
      chatUsername: meta.username,
      posts,
    };
  });
}

export async function publishTelegramPost(
  session: TelegramSessionData,
  params: {
    targetChat: string;
    text: string;
    replyToMessageId?: number;
    disableWebPreview?: boolean;
  }
): Promise<{
  messageId: number;
  chatId: string;
  chatTitle: string;
  url?: string;
}> {
  const cleanText = (params.text || '').trim();
  if (!cleanText) {
    throw new WorkspaceApiError('Post message text is required.', 400);
  }
  const { peer } = normalizeTelegramTarget(params.targetChat);

  if (session.mode === 'bot' && session.botToken) {
    const botChatId = peer.startsWith('-') ? peer : peer.startsWith('@') ? peer : `@${peer}`;
    const sent = await callTelegramBotApi<{ message_id: number; chat: { id: number; title?: string; username?: string } }>(
      session.botToken,
      'sendMessage',
      {
        chat_id: botChatId,
        text: cleanText,
        ...(params.replyToMessageId ? { reply_to_message_id: params.replyToMessageId } : {}),
        ...(params.disableWebPreview ? { disable_web_page_preview: true } : {}),
      }
    );
    const meta = {
      id: String(sent.chat.id),
      title: sent.chat.title || sent.chat.username || botChatId,
      username: sent.chat.username,
    };
    return {
      messageId: sent.message_id,
      chatId: meta.id,
      chatTitle: meta.title,
      url: buildPostUrl(meta, sent.message_id),
    };
  }

  return withUserClient(session, async (client) => {
    const resolved = await resolvePeerEntity(client, peer);
    const entity = await client.getEntity(resolved);
    const meta = extractChatMeta(entity, peer);
    const sent = await client.sendMessage(entity, {
      message: cleanText,
      replyTo: params.replyToMessageId || undefined,
      linkPreview: params.disableWebPreview ? false : true,
    });
    return {
      messageId: sent.id,
      chatId: meta.id,
      chatTitle: meta.title,
      url: buildPostUrl(meta, sent.id),
    };
  });
}

export async function uploadVideoToTelegram(
  session: TelegramSessionData,
  params: {
    targetChat: string;
    videoBuffer: Buffer;
    filename?: string;
    caption?: string;
  }
): Promise<{
  messageId: number;
  chatId: string;
  chatTitle: string;
  url?: string;
}> {
  const { peer } = normalizeTelegramTarget(params.targetChat);
  const safeFilename = (params.filename || 'konekt-video.mp4').replace(/[^\w.-]+/g, '_');
  const cleanCaption = (params.caption || '').trim().slice(0, 1024);

  if (session.mode === 'bot' && session.botToken) {
    const botChatId = peer.startsWith('-') ? peer : peer.startsWith('@') ? peer : `@${peer}`;
    const form = new FormData();
    form.append('chat_id', botChatId);
    if (cleanCaption) form.append('caption', cleanCaption);
    form.append('supports_streaming', 'true');
    const blob = new Blob([new Uint8Array(params.videoBuffer)], { type: 'video/mp4' });
    form.append('video', blob, safeFilename);

    const res = await fetch(`https://api.telegram.org/bot${session.botToken}/sendVideo`, {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as {
      ok: boolean;
      result?: { message_id: number; chat: { id: number; title?: string; username?: string } };
      description?: string;
    };
    if (!res.ok || !data.ok || !data.result) {
      throw new WorkspaceApiError(data.description || 'Telegram Bot sendVideo failed.', 400);
    }
    const meta = {
      id: String(data.result.chat.id),
      title: data.result.chat.title || data.result.chat.username || botChatId,
      username: data.result.chat.username,
    };
    return {
      messageId: data.result.message_id,
      chatId: meta.id,
      chatTitle: meta.title,
      url: buildPostUrl(meta, data.result.message_id),
    };
  }

  return withUserClient(session, async (client) => {
    const resolved = await resolvePeerEntity(client, peer);
    const entity = await client.getEntity(resolved);
    const meta = extractChatMeta(entity, peer);
    const customFile = new CustomFile(safeFilename, params.videoBuffer.length, '', params.videoBuffer);
    const sent = await client.sendFile(entity, {
      file: customFile,
      caption: cleanCaption || undefined,
      supportsStreaming: true,
      forceDocument: false,
      workers: 4,
    });
    return {
      messageId: sent.id,
      chatId: meta.id,
      chatTitle: meta.title,
      url: buildPostUrl(meta, sent.id),
    };
  });
}

export async function reactToTelegramPost(
  session: TelegramSessionData,
  params: {
    target: string;
    messageId?: number;
    emoji?: string;
  }
): Promise<{
  chatTitle: string;
  messageId: number;
  emoji: string;
  url?: string;
}> {
  if (session.mode === 'bot') {
    throw new WorkspaceApiError(
      'Liking/reacting to third-party channel posts requires signing in with your Telegram phone number (MTProto User mode).',
      400
    );
  }

  const parsed = normalizeTelegramTarget(params.target);
  const msgId = Number(params.messageId || parsed.messageId);
  if (!Number.isFinite(msgId) || msgId <= 0) {
    throw new WorkspaceApiError('A valid messageId or t.me post link (e.g. https://t.me/channel/123) is required.', 400);
  }
  const emoticon = (params.emoji || '👍').trim() || '👍';

  return withUserClient(session, async (client) => {
    const resolved = await resolvePeerEntity(client, parsed.peer);
    const entity = await client.getEntity(resolved);
    const inputPeer = await client.getInputEntity(entity);
    const meta = extractChatMeta(entity, parsed.peer);

    await client.invoke(
      new Api.messages.SendReaction({
        peer: inputPeer,
        msgId,
        reaction: [new Api.ReactionEmoji({ emoticon })],
      })
    );

    return {
      chatTitle: meta.title,
      messageId: msgId,
      emoji: emoticon,
      url: buildPostUrl(meta, msgId),
    };
  });
}

export async function commentOnTelegramPost(
  session: TelegramSessionData,
  params: {
    target: string;
    messageId?: number;
    commentText: string;
  }
): Promise<{
  chatTitle: string;
  targetMessageId: number;
  commentMessageId: number;
  url?: string;
}> {
  const cleanComment = (params.commentText || '').trim();
  if (!cleanComment) {
    throw new WorkspaceApiError('Comment text is required.', 400);
  }

  const parsed = normalizeTelegramTarget(params.target);
  const msgId = Number(params.messageId || parsed.messageId);
  if (!Number.isFinite(msgId) || msgId <= 0) {
    throw new WorkspaceApiError('A valid messageId or t.me post link is required to comment.', 400);
  }

  if (session.mode === 'bot') {
    throw new WorkspaceApiError(
      'Commenting on other channels requires signing in with your Telegram phone number (MTProto User mode).',
      400
    );
  }

  return withUserClient(session, async (client) => {
    const resolved = await resolvePeerEntity(client, parsed.peer);
    const entity = await client.getEntity(resolved);
    const meta = extractChatMeta(entity, parsed.peer);

    try {
      // GramJS natively resolves linked broadcast channel discussion threads when commentTo is provided
      const sent = await client.sendMessage(entity, {
        message: cleanComment,
        commentTo: msgId,
      });
      return {
        chatTitle: meta.title,
        targetMessageId: msgId,
        commentMessageId: sent.id,
        url: buildPostUrl(meta, msgId),
      };
    } catch {
      // Fallback for groups / supergroups / direct replies
      const sent = await client.sendMessage(entity, {
        message: cleanComment,
        replyTo: msgId,
      });
      return {
        chatTitle: meta.title,
        targetMessageId: msgId,
        commentMessageId: sent.id,
        url: buildPostUrl(meta, sent.id),
      };
    }
  });
}

export async function forwardTelegramPost(
  session: TelegramSessionData,
  params: {
    fromTarget: string;
    messageId?: number;
    toTarget: string;
  }
): Promise<{
  fromTitle: string;
  toTitle: string;
  sourceMessageId: number;
  forwardedMessageId?: number;
  url?: string;
}> {
  const parsedFrom = normalizeTelegramTarget(params.fromTarget);
  const parsedTo = normalizeTelegramTarget(params.toTarget);
  const msgId = Number(params.messageId || parsedFrom.messageId);
  if (!Number.isFinite(msgId) || msgId <= 0) {
    throw new WorkspaceApiError('A valid messageId or t.me post link is required to forward/share.', 400);
  }

  if (session.mode === 'bot' && session.botToken) {
    const fromChatId = parsedFrom.peer.startsWith('-') ? parsedFrom.peer : `@${parsedFrom.peer}`;
    const toChatId = parsedTo.peer.startsWith('-') ? parsedTo.peer : `@${parsedTo.peer}`;
    const fwd = await callTelegramBotApi<{ message_id: number; chat: { id: number; title?: string; username?: string } }>(
      session.botToken,
      'forwardMessage',
      {
        chat_id: toChatId,
        from_chat_id: fromChatId,
        message_id: msgId,
      }
    );
    const toMeta = {
      id: String(fwd.chat.id),
      title: fwd.chat.title || fwd.chat.username || toChatId,
      username: fwd.chat.username,
    };
    return {
      fromTitle: fromChatId,
      toTitle: toMeta.title,
      sourceMessageId: msgId,
      forwardedMessageId: fwd.message_id,
      url: buildPostUrl(toMeta, fwd.message_id),
    };
  }

  return withUserClient(session, async (client) => {
    const fromResolved = await resolvePeerEntity(client, parsedFrom.peer);
    const toResolved = await resolvePeerEntity(client, parsedTo.peer);
    const fromEntity = await client.getEntity(fromResolved);
    const toEntity = await client.getEntity(toResolved);
    const fromMeta = extractChatMeta(fromEntity, parsedFrom.peer);
    const toMeta = extractChatMeta(toEntity, parsedTo.peer);

    const forwarded = await client.forwardMessages(toEntity, {
      messages: [msgId],
      fromPeer: fromEntity,
    });
    const firstMsg = Array.isArray(forwarded) ? forwarded.find(Boolean) : undefined;
    const fwdId = firstMsg?.id;

    return {
      fromTitle: fromMeta.title,
      toTitle: parsedTo.peer === 'me' ? 'Saved Messages' : toMeta.title,
      sourceMessageId: msgId,
      forwardedMessageId: fwdId,
      url: buildPostUrl(toMeta, fwdId),
    };
  });
}

export async function manageTelegramMessage(
  session: TelegramSessionData,
  params: {
    targetChat: string;
    messageId: number;
    operation: 'pin' | 'unpin' | 'delete' | 'edit';
    newText?: string;
    notify?: boolean;
  }
): Promise<{
  operation: 'pin' | 'unpin' | 'delete' | 'edit';
  chatTitle: string;
  messageId: number;
}> {
  const { peer, messageId: urlMsgId } = normalizeTelegramTarget(params.targetChat);
  const msgId = Number(params.messageId || urlMsgId);
  if (!Number.isFinite(msgId) || msgId <= 0) {
    throw new WorkspaceApiError('A valid messageId is required.', 400);
  }

  if (session.mode === 'bot' && session.botToken) {
    const chatId = peer.startsWith('-') ? peer : `@${peer}`;
    if (params.operation === 'pin') {
      await callTelegramBotApi(session.botToken, 'pinChatMessage', {
        chat_id: chatId,
        message_id: msgId,
        disable_notification: !params.notify,
      });
    } else if (params.operation === 'unpin') {
      await callTelegramBotApi(session.botToken, 'unpinChatMessage', {
        chat_id: chatId,
        message_id: msgId,
      });
    } else if (params.operation === 'delete') {
      await callTelegramBotApi(session.botToken, 'deleteMessage', {
        chat_id: chatId,
        message_id: msgId,
      });
    } else if (params.operation === 'edit') {
      const text = (params.newText || '').trim();
      if (!text) throw new WorkspaceApiError('newText is required for edit.', 400);
      await callTelegramBotApi(session.botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text,
      });
    }
    return { operation: params.operation, chatTitle: chatId, messageId: msgId };
  }

  return withUserClient(session, async (client) => {
    const resolved = await resolvePeerEntity(client, peer);
    const entity = await client.getEntity(resolved);
    const meta = extractChatMeta(entity, peer);

    if (params.operation === 'pin') {
      await client.pinMessage(entity, msgId, { notify: Boolean(params.notify) });
    } else if (params.operation === 'unpin') {
      await client.unpinMessage(entity, msgId);
    } else if (params.operation === 'delete') {
      await client.deleteMessages(entity, [msgId], { revoke: true });
    } else if (params.operation === 'edit') {
      const text = (params.newText || '').trim();
      if (!text) throw new WorkspaceApiError('newText is required to edit a message.', 400);
      await client.editMessage(entity, { message: msgId, text });
    }

    return {
      operation: params.operation,
      chatTitle: meta.title,
      messageId: msgId,
    };
  });
}
