export class WorkspaceApiError extends Error {
  status: number;
  authError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
    this.authError = status === 401 || status === 403;
  }
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function encodeBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface GmailPart {
  mimeType?: string;
  filename?: string;
  body?: {
    data?: string;
    size?: number;
    attachmentId?: string;
  };
  parts?: GmailPart[];
}

function extractBodyFromPayload(payload?: GmailPart): string {
  if (!payload) return '';

  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  if (payload.parts && payload.parts.length > 0) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractBodyFromPayload(part);
      if (nested) return nested;
    }
  }

  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtml(decodeBase64Url(payload.body.data));
  }

  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  return '';
}

function extractAttachments(payload?: GmailPart): Array<{ filename: string; mimeType: string; size: number }> {
  const results: Array<{ filename: string; mimeType: string; size: number }> = [];
  if (!payload) return results;

  if (payload.filename && payload.filename.length > 0) {
    results.push({
      filename: payload.filename,
      mimeType: payload.mimeType || 'application/octet-stream',
      size: payload.body?.size || 0,
    });
  }

  if (payload.parts) {
    for (const part of payload.parts) {
      results.push(...extractAttachments(part));
    }
  }
  return results;
}

async function googleFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Google API error (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore non-json body
    }
    throw new WorkspaceApiError(message, res.status);
  }

  return res;
}

export async function listGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 12
) {
  const params = new URLSearchParams({
    maxResults: String(Math.min(Math.max(maxResults, 1), 25)),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const listRes = await googleFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );
  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const rawMessages = listData.messages || [];
  if (rawMessages.length === 0) {
    return [];
  }

  const details = await Promise.all(
    rawMessages.map(async (item) => {
      const metaParams = new URLSearchParams({ format: 'metadata' });
      metaParams.append('metadataHeaders', 'Subject');
      metaParams.append('metadataHeaders', 'From');
      metaParams.append('metadataHeaders', 'To');
      metaParams.append('metadataHeaders', 'Date');

      const msgRes = await googleFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?${metaParams.toString()}`,
        accessToken
      );
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: { headers?: Array<{ name: string; value: string }> };
      };

      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeader('Subject') || '(No Subject)',
        from: getHeader('From') || 'Unknown Sender',
        to: getHeader('To'),
        date: getHeader('Date'),
        snippet: msg.snippet || '',
        isUnread: (msg.labelIds || []).includes('UNREAD'),
      };
    })
  );

  return details;
}

export async function readGmailMessage(accessToken: string, messageId: string) {
  const res = await googleFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    accessToken
  );
  const msg = (await res.json()) as {
    id: string;
    threadId: string;
    snippet?: string;
    labelIds?: string[];
    payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
  };

  const headers = msg.payload?.headers || [];
  const getHeader = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

  const bodyText = extractBodyFromPayload(msg.payload);
  const attachments = extractAttachments(msg.payload);

  return {
    id: msg.id,
    threadId: msg.threadId,
    subject: getHeader('Subject') || '(No Subject)',
    from: getHeader('From') || 'Unknown Sender',
    to: getHeader('To'),
    date: getHeader('Date'),
    snippet: msg.snippet || '',
    isUnread: (msg.labelIds || []).includes('UNREAD'),
    body: bodyText.slice(0, 15000) || msg.snippet || '',
    attachments,
  };
}

async function fetchDriveFileBytesForAttachment(accessToken: string, fileId: string) {
  const metaRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,webViewLink`,
    accessToken
  );
  const meta = (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    webViewLink?: string;
  };

  const googleAppMap: Record<string, { exportMime: string; ext: string }> = {
    'application/vnd.google-apps.document': { exportMime: 'application/pdf', ext: '.pdf' },
    'application/vnd.google-apps.spreadsheet': { exportMime: 'application/pdf', ext: '.pdf' },
    'application/vnd.google-apps.presentation': { exportMime: 'application/pdf', ext: '.pdf' },
  };

  const exportRule = googleAppMap[meta.mimeType];
  if (exportRule) {
    const fileRes = await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(exportRule.exportMime)}`,
      accessToken
    );
    const arrBuf = await fileRes.arrayBuffer();
    const filename = meta.name.endsWith(exportRule.ext) ? meta.name : `${meta.name}${exportRule.ext}`;
    return {
      filename,
      mimeType: exportRule.exportMime,
      buffer: Buffer.from(arrBuf),
      webViewLink: meta.webViewLink,
    };
  }

  const sizeNum = Number(meta.size || 0);
  if (sizeNum > 15 * 1024 * 1024) {
    return {
      filename: meta.name,
      mimeType: meta.mimeType,
      buffer: null,
      webViewLink: meta.webViewLink,
    };
  }

  const downloadRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  const arrBuf = await downloadRes.arrayBuffer();
  return {
    filename: meta.name,
    mimeType: meta.mimeType || 'application/octet-stream',
    buffer: Buffer.from(arrBuf),
    webViewLink: meta.webViewLink,
  };
}

export async function sendGmailMessage(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    attachDriveFileId?: string;
  }
) {
  const { to, subject, body, attachDriveFileId } = params;

  let attachment: {
    filename: string;
    mimeType: string;
    buffer: Buffer | null;
    webViewLink?: string;
  } | null = null;

  if (attachDriveFileId && attachDriveFileId.trim()) {
    attachment = await fetchDriveFileBytesForAttachment(accessToken, attachDriveFileId.trim());
  }

  let finalBody = body;
  if (attachment && !attachment.buffer && attachment.webViewLink) {
    finalBody = `${body}\n\nGoogle Drive File (${attachment.filename}): ${attachment.webViewLink}`;
  }

  let rawMime = '';

  if (attachment && attachment.buffer) {
    const boundary = `konekt_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const safeFilename = attachment.filename.replace(/"/g, '');
    const b64Attachment = attachment.buffer.toString('base64').replace(/(.{76})/g, '$1\r\n');
    const b64Body = Buffer.from(finalBody, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');

    rawMime = [
      `To: ${to}`,
      `Subject: ${encodeMimeHeader(subject)}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      b64Body,
      '',
      `--${boundary}`,
      `Content-Type: ${attachment.mimeType}; name="${encodeMimeHeader(safeFilename)}"`,
      `Content-Disposition: attachment; filename="${encodeMimeHeader(safeFilename)}"`,
      'Content-Transfer-Encoding: base64',
      '',
      b64Attachment,
      '',
      `--${boundary}--`,
    ].join('\r\n');
  } else {
    const b64Body = Buffer.from(finalBody, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
    rawMime = [
      `To: ${to}`,
      `Subject: ${encodeMimeHeader(subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      b64Body,
    ].join('\r\n');
  }

  const encodedMessage = encodeBase64Url(rawMime);
  const sendRes = await googleFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', accessToken, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodedMessage }),
  });

  const sent = (await sendRes.json()) as { id: string; threadId: string; labelIds?: string[] };
  return {
    id: sent.id,
    threadId: sent.threadId,
    attachedFile: attachment ? attachment.filename : null,
  };
}

export async function listDriveFiles(
  accessToken: string,
  query = '',
  pageSize = 15,
  mimePrefix = ''
) {
  const qParts = ['trashed = false'];
  if (mimePrefix.trim()) {
    const escapedMime = mimePrefix.trim().replace(/'/g, "\\'");
    qParts.push(`mimeType contains '${escapedMime}'`);
  }
  if (query.trim()) {
    const escaped = query.trim().replace(/'/g, "\\'");
    qParts.push(`(name contains '${escaped}' or fullText contains '${escaped}')`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: String(Math.min(Math.max(pageSize, 1), 30)),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,owners(displayName))',
  });

  const res = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      modifiedTime: string;
      size?: string;
      webViewLink?: string;
      owners?: Array<{ displayName?: string }>;
    }>;
  };

  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    modifiedTime: f.modifiedTime,
    size: f.size,
    webViewLink: f.webViewLink,
    ownerName: f.owners?.[0]?.displayName,
  }));
}

export async function getDriveFileMetadata(accessToken: string, fileId: string) {
  const metaRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    accessToken
  );
  return (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    modifiedTime: string;
    size?: string;
    webViewLink?: string;
  };
}

export async function fetchDriveFileStream(accessToken: string, fileId: string) {
  const meta = await getDriveFileMetadata(accessToken, fileId);

  const exportMap: Record<string, { mime: string; ext: string }> = {
    'application/vnd.google-apps.document': { mime: 'application/pdf', ext: '.pdf' },
    'application/vnd.google-apps.spreadsheet': { mime: 'text/csv', ext: '.csv' },
    'application/vnd.google-apps.presentation': { mime: 'application/pdf', ext: '.pdf' },
  };

  const exp = exportMap[meta.mimeType];
  if (exp) {
    const response = await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(exp.mime)}`,
      accessToken
    );
    const filename = meta.name.endsWith(exp.ext) ? meta.name : `${meta.name}${exp.ext}`;
    return { meta: { ...meta, name: filename, mimeType: exp.mime }, response };
  }

  const response = await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  return { meta, response };
}

export async function fetchDriveFileBuffer(
  accessToken: string,
  fileId: string,
  maxBytes = 200 * 1024 * 1024
) {
  const meta = await getDriveFileMetadata(accessToken, fileId);
  if (meta.mimeType.startsWith('application/vnd.google-apps.')) {
    throw new Error(`"${meta.name}" is a Google Workspace document, not a downloadable binary video/media file.`);
  }
  const declaredSize = Number(meta.size || 0);
  if (declaredSize > maxBytes) {
    throw new Error(
      `Drive file "${meta.name}" (${Math.round(declaredSize / (1024 * 1024))} MB) exceeds the ${Math.round(
        maxBytes / (1024 * 1024)
      )} MB server transfer limit.`
    );
  }

  const downloadRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  const arrBuf = await downloadRes.arrayBuffer();
  const buffer = Buffer.from(arrBuf);
  if (buffer.length > maxBytes) {
    throw new Error(
      `Drive file "${meta.name}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB server transfer limit.`
    );
  }

  return {
    id: meta.id,
    filename: meta.name,
    mimeType: meta.mimeType || 'application/octet-stream',
    size: buffer.length,
    buffer,
    webViewLink: meta.webViewLink,
  };
}

export async function readDriveFile(accessToken: string, fileId: string) {
  const metaRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    accessToken
  );
  const meta = (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    modifiedTime: string;
    size?: string;
    webViewLink?: string;
  };

  const exportMap: Record<string, string> = {
    'application/vnd.google-apps.document': 'text/plain',
    'application/vnd.google-apps.spreadsheet': 'text/csv',
    'application/vnd.google-apps.presentation': 'text/plain',
  };

  const exportMime = exportMap[meta.mimeType];
  if (exportMime) {
    const expRes = await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(exportMime)}`,
      accessToken
    );
    const text = await expRes.text();
    return {
      ...meta,
      content: text.slice(0, 20000),
      isBinary: false,
    };
  }

  const isTextLike =
    meta.mimeType.startsWith('text/') ||
    meta.mimeType === 'application/json' ||
    meta.mimeType === 'application/xml' ||
    meta.mimeType === 'application/javascript';

  if (isTextLike) {
    const contentRes = await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      accessToken
    );
    const text = await contentRes.text();
    return {
      ...meta,
      content: text.slice(0, 20000),
      isBinary: false,
    };
  }

  return {
    ...meta,
    content: null,
    isBinary: true,
  };
}

export async function createDriveFile(
  accessToken: string,
  params: {
    name: string;
    content: string;
    fileType?: 'google_doc' | 'text' | 'markdown';
  }
) {
  const { name, content, fileType = 'google_doc' } = params;
  const targetMime =
    fileType === 'google_doc'
      ? 'application/vnd.google-apps.document'
      : fileType === 'markdown'
      ? 'text/markdown'
      : 'text/plain';

  const finalName =
    fileType === 'markdown' && !name.endsWith('.md')
      ? `${name}.md`
      : fileType === 'text' && !name.endsWith('.txt')
      ? `${name}.txt`
      : name;

  const boundary = `konekt_drive_${Date.now()}`;
  const metadata = JSON.stringify({
    name: finalName,
    mimeType: targetMime,
  });

  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await googleFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  return (await res.json()) as {
    id: string;
    name: string;
    mimeType: string;
    webViewLink?: string;
  };
}
