import type {
  EmailAttachment,
  EmailCategory,
  EmailSummary,
  GmailFullMessage,
  GmailMessageItem,
  SenderFilter,
} from '../types/mail';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthExpiredError extends Error {
  constructor(message = 'Your Gmail session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

async function gmailRequest(token: string, endpoint: string, init?: RequestInit): Promise<any> {
  const response = await fetch(`${GMAIL_API_BASE}/${endpoint}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (response.status === 401) {
    throw new GmailAuthExpiredError();
  }
  if (response.status === 403) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gmail permission required (403): ${errText.slice(0, 180)}`);
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gmail API error (${response.status}): ${errText.slice(0, 220)}`);
  }
  if (response.status === 204) return {};
  return response.json();
}

function decodeBase64Url(input: string): string {
  if (!input) return '';
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4;
    const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeUtf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function encodeUtf8ToBase64Url(str: string): string {
  return encodeUtf8ToBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeHeaderSubject(subject: string): string {
  const clean = subject.replace(/[\x00-\x1F\x7F\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${encodeUtf8ToBase64(clean)}?=`;
}

function generateSecureBoundary(body: string): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const candidate = `mailpulse_${hex}`;
    if (!body.includes(candidate)) return candidate;
  }
  return `mailpulse_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBodyFromPayload(payload: any): string {
  if (!payload) return '';
  const collect = (part: any, plainParts: string[], htmlParts: string[]) => {
    if (!part) return;
    if (part.mimeType === 'text/plain' && part.body?.data) {
      plainParts.push(decodeBase64Url(part.body.data));
    } else if (part.mimeType === 'text/html' && part.body?.data) {
      htmlParts.push(decodeBase64Url(part.body.data));
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        collect(child, plainParts, htmlParts);
      }
    }
  };

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  collect(payload, plainParts, htmlParts);

  if (plainParts.length > 0) return plainParts.join('\n').trim().slice(0, 12000);
  if (htmlParts.length > 0) return stripHtmlToPlainText(htmlParts.join('\n')).slice(0, 12000);
  if (payload.body?.data) return stripHtmlToPlainText(decodeBase64Url(payload.body.data)).slice(0, 12000);
  return '';
}

function getHeader(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  const match = headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return match?.value ?? '';
}

export function inferHeuristicCategory(
  from: string,
  subject: string,
  snippet: string,
  labelIds: string[],
  filters: SenderFilter[]
): { category: EmailCategory; matchedFilterLabel?: string } {
  const fromLower = from.toLowerCase();
  const combined = `${from} ${subject} ${snippet}`.toLowerCase();

  for (const f of filters) {
    if (!f.active) continue;
    const val = f.matchValue.toLowerCase().trim();
    if (!val) continue;
    let matched = false;
    if (f.matchType === 'email') {
      matched = fromLower.includes(val);
    } else if (f.matchType === 'domain') {
      const normalizedDomain = val.startsWith('@') ? val : `@${val}`;
      matched = fromLower.includes(normalizedDomain) || fromLower.includes(val);
    } else if (f.matchType === 'keyword') {
      matched = combined.includes(val);
    }
    if (matched) {
      if (f.action === 'priority') return { category: 'priority', matchedFilterLabel: f.label };
      if (f.action === 'cleanup' || f.action === 'mute') {
        return { category: 'cleanup', matchedFilterLabel: f.label };
      }
    }
  }

  if (
    /recruiter|recruiting|interview|hiring|offer letter|talent acquisition|application status|careers|job opportunity/i.test(
      `${subject} ${from}`
    )
  ) {
    return { category: 'recruiter' };
  }

  if (
    labelIds.includes('CATEGORY_PROMOTIONS') ||
    labelIds.includes('CATEGORY_SOCIAL') ||
    /unsubscribe|newsletter|promo|limited time|% off|flash sale|digest/i.test(combined)
  ) {
    return { category: 'cleanup' };
  }

  if (labelIds.includes('IMPORTANT') || /urgent|action required|deadline|invoice|payment due|verify|otp/i.test(subject)) {
    return { category: 'action_required' };
  }

  return { category: 'updates' };
}

function parseGmailSummary(raw: any, filters: SenderFilter[] = []): GmailMessageItem {
  const headers = raw.payload?.headers;
  const from = getHeader(headers, 'From') || 'Unknown sender';
  const to = getHeader(headers, 'To') || '';
  const subject = getHeader(headers, 'Subject') || '(No subject)';
  const date = getHeader(headers, 'Date') || '';
  const labelIds: string[] = Array.isArray(raw.labelIds) ? raw.labelIds : [];
  const snippet = (raw.snippet ?? '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const { category, matchedFilterLabel } = inferHeuristicCategory(from, subject, snippet, labelIds, filters);

  return {
    id: String(raw.id ?? ''),
    threadId: String(raw.threadId ?? ''),
    from: from.slice(0, 180),
    to: to.slice(0, 180),
    subject: subject.slice(0, 200),
    snippet: snippet.slice(0, 260),
    date: date.slice(0, 64),
    sizeEstimate: Number(raw.sizeEstimate ?? 0),
    labelIds,
    isUnread: labelIds.includes('UNREAD'),
    internalDateMs: Number(raw.internalDate ?? Date.now()),
    category,
    matchedFilterLabel,
  };
}

export function toCompactEmailSummary(item: GmailMessageItem, categoryOverride?: EmailCategory): EmailSummary {
  return {
    id: item.id,
    threadId: item.threadId,
    from: item.from.slice(0, 140),
    subject: item.subject.slice(0, 160),
    snippet: item.snippet.slice(0, 180),
    date: item.date.slice(0, 48),
    sizeEstimate: item.sizeEstimate,
    category: categoryOverride ?? item.category,
  };
}

export async function gmailFetchMessages(
  token: string,
  options: { maxResults?: number; query?: string; filters?: SenderFilter[] }
): Promise<GmailMessageItem[]> {
  const maxResults = Math.min(Math.max(options.maxResults ?? 25, 1), 50);
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (options.query && options.query.trim()) {
    params.set('q', options.query.trim());
  }

  const listData = await gmailRequest(token, `messages?${params.toString()}`);
  const refs: Array<{ id: string }> = Array.isArray(listData.messages) ? listData.messages : [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map(async (ref) => {
      try {
        const msg = await gmailRequest(
          token,
          `messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`
        );
        return parseGmailSummary(msg, options.filters ?? []);
      } catch (err) {
        if (err instanceof GmailAuthExpiredError) throw err;
        return null;
      }
    })
  );

  return details.filter((m): m is GmailMessageItem => m !== null);
}

export async function gmailFetchFreshSince(
  token: string,
  sinceIso?: string,
  filters: SenderFilter[] = []
): Promise<{ messages: GmailMessageItem[]; sinceMs: number }> {
  const parsedMs = sinceIso ? Date.parse(sinceIso) : Number.NaN;
  const fallbackMs = Date.now() - 24 * 60 * 60 * 1000;
  const sinceMs = Number.isNaN(parsedMs) ? fallbackMs : parsedMs;
  const afterSec = Math.max(0, Math.floor(sinceMs / 1000) - 30);

  const rawMessages = await gmailFetchMessages(token, {
    maxResults: 30,
    query: `in:inbox after:${afterSec}`,
    filters,
  });

  const messages = rawMessages.filter((m) => m.internalDateMs > sinceMs);
  return { messages, sinceMs };
}

export async function gmailFetchSingleMessage(
  token: string,
  messageId: string,
  filters: SenderFilter[] = []
): Promise<GmailFullMessage> {
  const raw = await gmailRequest(token, `messages/${encodeURIComponent(messageId)}?format=full`);
  const summary = parseGmailSummary(raw, filters);
  const body = extractBodyFromPayload(raw.payload) || summary.snippet;
  const messageIdHeader = getHeader(raw.payload?.headers, 'Message-ID');
  return {
    ...summary,
    body,
    messageIdHeader,
  };
}

function wrapBase64Lines(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += 76) {
    lines.push(clean.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

const ALLOWED_ATTACHMENT_MIMES = new Set(['application/pdf', 'text/plain', 'text/markdown']);

function encodeRawEmail(params: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  attachment?: EmailAttachment;
}): string {
  const cleanTo = params.to.replace(/[\x00-\x1F\x7F\r\n]+/g, ' ').trim();
  const encodedSubject = encodeHeaderSubject(params.subject);
  const headers = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
  ];

  if (params.inReplyTo) {
    const cleanReply = params.inReplyTo.replace(/[\x00-\x1F\x7F\r\n]+/g, '').trim();
    if (/^<[^<>\s@]+@[^<>\s@]+>$/.test(cleanReply)) {
      headers.push(`In-Reply-To: ${cleanReply}`);
      headers.push(`References: ${cleanReply}`);
    }
  }

  const encodedBodyPart = wrapBase64Lines(encodeUtf8ToBase64(params.body));

  if (params.attachment?.base64Data) {
    const boundary = generateSecureBoundary(params.body);
    const safeFileName =
      params.attachment.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'resume.pdf';
    const rawMime = String(params.attachment.mimeType || '').replace(/[\x00-\x1F\x7F\r\n;]+/g, '').trim();
    const mimeType = ALLOWED_ATTACHMENT_MIMES.has(rawMime) ? rawMime : 'application/octet-stream';
    headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

    const mimeBody = [
      ...headers,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      encodedBodyPart,
      '',
      `--${boundary}`,
      `Content-Type: ${mimeType}; name="${safeFileName}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${safeFileName}"`,
      '',
      wrapBase64Lines(params.attachment.base64Data),
      '',
      `--${boundary}--`,
    ].join('\r\n');

    return encodeUtf8ToBase64Url(mimeBody);
  }

  headers.push('Content-Type: text/plain; charset="UTF-8"');
  headers.push('Content-Transfer-Encoding: base64');
  const rawString = [...headers, '', encodedBodyPart].join('\r\n');
  return encodeUtf8ToBase64Url(rawString);
}

export async function gmailSendMessage(
  token: string,
  payload: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
    replyToMessageId?: string;
    attachment?: EmailAttachment;
  }
): Promise<{ sent: boolean; id: string; threadId: string }> {
  let inReplyTo: string | undefined;
  if (payload.replyToMessageId) {
    try {
      const orig = await gmailFetchSingleMessage(token, payload.replyToMessageId);
      inReplyTo = orig.messageIdHeader || undefined;
    } catch {
      // Proceed without In-Reply-To if lookup fails
    }
  }

  const raw = encodeRawEmail({
    to: payload.to,
    subject: payload.subject,
    body: payload.body,
    inReplyTo,
    attachment: payload.attachment,
  });

  const body: Record<string, string> = { raw };
  if (payload.threadId && payload.threadId.trim()) {
    body.threadId = payload.threadId.trim();
  }

  const sent = await gmailRequest(token, 'messages/send', {
    method: 'POST',
    body: JSON.stringify(body),
  });

  return { sent: true, id: String(sent.id ?? ''), threadId: String(sent.threadId ?? '') };
}

export async function gmailTrashMessages(
  token: string,
  emailIds: string[]
): Promise<{ trashedIds: string[]; failedIds: string[] }> {
  const boundedIds = emailIds.slice(0, 50).filter((id) => typeof id === 'string' && id.length > 0);
  const trashedIds: string[] = [];
  const failedIds: string[] = [];

  await Promise.all(
    boundedIds.map(async (id) => {
      try {
        await gmailRequest(token, `messages/${encodeURIComponent(id)}/trash`, { method: 'POST' });
        trashedIds.push(id);
      } catch (err) {
        if (err instanceof GmailAuthExpiredError) throw err;
        failedIds.push(id);
      }
    })
  );

  return { trashedIds, failedIds };
}

export async function gmailModifyMessage(
  token: string,
  payload: { messageId: string; removeLabelIds?: string[]; addLabelIds?: string[] }
): Promise<{ updated: boolean }> {
  await gmailRequest(token, `messages/${encodeURIComponent(payload.messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify({
      removeLabelIds: payload.removeLabelIds ?? [],
      addLabelIds: payload.addLabelIds ?? [],
    }),
  });
  return { updated: true };
}
