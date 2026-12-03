import type { ChatAttachment } from '../types.ts';

const MAX_ATTACHMENT_BYTES = 24 * 1024 * 1024; // 24 MB per file (supports 8-10 min voice)

const EXT_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

export function normalizeMimeType(rawMime: string, filename: string): string {
  const baseMime = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (baseMime) {
    if (baseMime === 'audio/m4a' || baseMime === 'audio/x-m4a') return 'audio/mp4';
    return baseMime;
  }
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return EXT_MIME_MAP[ext] || 'application/octet-stream';
}

export function detectAttachmentKind(mimeType: string): ChatAttachment['kind'] {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file data.'));
    reader.readAsDataURL(blob);
  });
}

function measureAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined') {
      resolve(0);
      return;
    }
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      resolve(Math.round(d * 10) / 10);
    };
    audio.onerror = () => resolve(0);
    audio.src = url;
  });
}

export async function fileToChatAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the 24 MB upload limit (${formatFileSize(file.size)}).`
    );
  }

  const mimeType = normalizeMimeType(file.type, file.name);
  const kind = detectAttachmentKind(mimeType);
  const dataBase64 = await readBlobAsBase64(file);
  const previewUrl =
    kind === 'image' || kind === 'audio' || kind === 'video'
      ? URL.createObjectURL(file)
      : undefined;

  let durationSec: number | undefined;
  if (kind === 'audio' && previewUrl) {
    const measured = await measureAudioDuration(previewUrl);
    if (measured > 0) durationSec = measured;
  }

  return {
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    mimeType,
    size: file.size,
    kind,
    dataBase64,
    previewUrl,
    durationSec,
  };
}

export async function blobToChatAttachment(
  blob: Blob,
  filename: string,
  rawMimeType?: string
): Promise<ChatAttachment> {
  if (blob.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `"${filename}" (${formatFileSize(blob.size)}) exceeds the 24 MB inline chat attachment limit. Use "Upload to YouTube" or "Download" directly instead.`
    );
  }
  const mimeType = normalizeMimeType(rawMimeType || blob.type, filename);
  const kind = detectAttachmentKind(mimeType);
  const dataBase64 = await readBlobAsBase64(blob);
  const previewUrl =
    kind === 'image' || kind === 'audio' || kind === 'video'
      ? URL.createObjectURL(blob)
      : undefined;

  let durationSec: number | undefined;
  if (kind === 'audio' && previewUrl) {
    const measured = await measureAudioDuration(previewUrl);
    if (measured > 0) durationSec = measured;
  }

  return {
    id: `drive_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: filename,
    mimeType,
    size: blob.size,
    kind,
    dataBase64,
    previewUrl,
    durationSec,
  };
}

export async function blobToVoiceAttachment(
  blob: Blob,
  rawMimeType: string,
  durationSec: number
): Promise<ChatAttachment> {
  if (blob.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('Voice recording exceeds 24 MB limit.');
  }
  const cleanMime = normalizeMimeType(rawMimeType || 'audio/webm', 'voice.webm');
  const ext = cleanMime.includes('mp4') ? 'm4a' : cleanMime.includes('ogg') ? 'ogg' : 'webm';
  const mins = Math.floor(durationSec / 60);
  const secs = String(durationSec % 60).padStart(2, '0');
  const name = `Voice (${mins}:${secs}).${ext}`;
  const dataBase64 = await readBlobAsBase64(blob);
  const previewUrl = URL.createObjectURL(blob);
  const measured = await measureAudioDuration(previewUrl);

  return {
    id: `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    mimeType: cleanMime,
    size: blob.size,
    kind: 'audio',
    dataBase64,
    previewUrl,
    durationSec: measured > 0 ? measured : durationSec,
  };
}
