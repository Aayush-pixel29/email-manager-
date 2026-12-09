import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { FunctionDeclaration, Content } from '@google/genai';
import type {
  EmailCategory,
  EmailSummary,
  GmailFullMessage,
  GmailMessageItem,
  OutreachTemplate,
  SenderFilter,
  SuggestedFilterPayload,
} from './src/types/mail.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GEMINI_MODEL = 'gemini-4-hydrogen';

function createAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 10 ? token : null;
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

  if (response.status === 401 || response.status === 403) {
    const errText = await response.text().catch(() => '');
    const err = new Error(
      response.status === 401
        ? 'GMAIL_AUTH_EXPIRED'
        : `GMAIL_PERMISSION_ERROR: ${errText.slice(0, 200)}`
    );
    (err as any).statusCode = response.status;
    throw err;
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`Gmail API error (${response.status}): ${errText.slice(0, 240)}`);
    (err as any).statusCode = response.status;
    throw err;
  }

  if (response.status === 204) return {};
  return response.json();
}

function decodeBase64Url(input: string): string {
  if (!input) return '';
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64').toString('utf8');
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

  if (plainParts.length > 0) {
    return plainParts.join('\n').trim().slice(0, 12000);
  }
  if (htmlParts.length > 0) {
    return stripHtmlToPlainText(htmlParts.join('\n')).slice(0, 12000);
  }
  if (payload.body?.data) {
    return stripHtmlToPlainText(decodeBase64Url(payload.body.data)).slice(0, 12000);
  }
  return '';
}

function getHeader(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  const match = headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return match?.value ?? '';
}

function inferHeuristicCategory(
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
      if (f.action === 'priority') {
        return { category: 'priority', matchedFilterLabel: f.label };
      }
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

  if (labelIds.includes('IMPORTANT') || /urgent|action required|deadline|invoice|payment due|verify/i.test(subject)) {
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

function toCompactSummary(item: GmailMessageItem, categoryOverride?: EmailCategory): EmailSummary {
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

async function fetchGmailMessages(
  token: string,
  options: { maxResults?: number; query?: string; filters?: SenderFilter[] }
): Promise<GmailMessageItem[]> {
  const maxResults = Math.min(Math.max(options.maxResults ?? 20, 1), 35);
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
      } catch {
        return null;
      }
    })
  );

  return details.filter((m): m is GmailMessageItem => m !== null);
}

async function fetchSingleGmailMessage(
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

function encodeRawEmail(params: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
}): string {
  const cleanTo = params.to.replace(/[\r\n]+/g, ' ').trim();
  const cleanSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const lines = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
  ];
  if (params.inReplyTo) {
    const cleanReply = params.inReplyTo.replace(/[\r\n]+/g, '').trim();
    lines.push(`In-Reply-To: ${cleanReply}`);
    lines.push(`References: ${cleanReply}`);
  }
  lines.push('', params.body);
  const rawString = lines.join('\r\n');
  return Buffer.from(rawString, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function handleRouteError(res: Response, error: unknown, fallbackMsg: string) {
  const status = (error as any)?.statusCode;
  const message = error instanceof Error ? error.message : fallbackMsg;
  if (status === 401 || message === 'GMAIL_AUTH_EXPIRED') {
    return res.status(401).json({ error: 'Gmail session expired. Please reconnect your Google account.', code: 'GMAIL_AUTH_EXPIRED' });
  }
  if (status === 403) {
    return res.status(403).json({ error: 'Gmail permission required. Please sign in again and allow Gmail access.', code: 'GMAIL_FORBIDDEN' });
  }
  console.error('[MailPulse API Error]', message);
  return res.status(status && status >= 400 && status < 600 ? status : 500).json({ error: message });
}

const CHAT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'list_recent_emails',
    description:
      'List or search the user Gmail inbox. Use Gmail search queries like "is:unread", "from:recruiter", "category:promotions", "newer_than:1d", or leave query empty for recent inbox emails.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional Gmail search query string (e.g., "is:unread", "from:stripe", "interview", "category:promotions").',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Number of emails to fetch (between 5 and 25). Defaults to 15.',
        },
      },
    },
  },
  {
    name: 'read_email_body',
    description:
      'Read the complete full text body and headers of a specific Gmail message by its messageId. Always call this before explaining an email in detail or answering specific questions about its content.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        messageId: {
          type: Type.STRING,
          description: 'The exact Gmail message ID returned from list_recent_emails.',
        },
      },
      required: ['messageId'],
    },
  },
  {
    name: 'propose_email_draft',
    description:
      'Prepare a complete email or reply draft for the user to review and approve before sending. NEVER pretend an email has already been sent—always call this tool so the user gets an interactive Send/Cancel confirmation card.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: {
          type: Type.STRING,
          description: 'Recipient email address.',
        },
        subject: {
          type: Type.STRING,
          description: 'Clear, compelling email subject line.',
        },
        body: {
          type: Type.STRING,
          description: 'Complete plain-text email body ready to send.',
        },
        threadId: {
          type: Type.STRING,
          description: 'Optional Gmail threadId if replying to an existing thread; empty string for a new email.',
        },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'propose_trash_cleanup',
    description:
      'Propose moving specific low-priority, promotional, or unwanted emails to Gmail Trash to save storage. NEVER claim emails are already deleted—always call this tool so the user can review and confirm deletion.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        emailIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of exact Gmail message IDs recommended for moving to Trash.',
        },
        reason: {
          type: Type.STRING,
          description: 'Short explanation of why these emails are safe cleanup candidates.',
        },
      },
      required: ['emailIds', 'reason'],
    },
  },
  {
    name: 'suggest_filter_rule',
    description:
      'Suggest creating a persistent Priority Sender, Cleanup, or Mute rule when the user asks to prioritize, block, or auto-flag a sender, domain, or keyword.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: {
          type: Type.STRING,
          description: 'Short friendly label for the rule, e.g., "Stripe Recruiter" or "Promo Newsletters".',
        },
        matchType: {
          type: Type.STRING,
          description: 'One of: email, domain, keyword.',
        },
        matchValue: {
          type: Type.STRING,
          description: 'Email address, domain (e.g., stripe.com), or keyword to match.',
        },
        action: {
          type: Type.STRING,
          description: 'One of: priority, cleanup, mute.',
        },
      },
      required: ['label', 'matchType', 'matchValue', 'action'],
    },
  },
];

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // --- Health check ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // --- Gmail Inbox List ---
  app.post('/api/gmail/inbox', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }
    try {
      const { maxResults = 24, query = 'in:inbox', filters = [] } = req.body ?? {};
      const messages = await fetchGmailMessages(token, {
        maxResults: Number(maxResults),
        query: typeof query === 'string' ? query : 'in:inbox',
        filters: Array.isArray(filters) ? filters : [],
      });
      return res.json({ messages });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to load Gmail inbox.');
    }
  });

  // --- Single Gmail Message Full Read ---
  app.get('/api/gmail/message/:id', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }
    try {
      const message = await fetchSingleGmailMessage(token, String(req.params.id));
      return res.json({ message });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to read email content.');
    }
  });

  // --- Send Email / Reply (Invoked ONLY after explicit UI Confirmation) ---
  app.post('/api/gmail/send', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }
    try {
      const { to, subject, body, threadId, replyToMessageId } = req.body ?? {};
      if (!to || typeof to !== 'string' || !subject || typeof subject !== 'string' || !body || typeof body !== 'string') {
        return res.status(400).json({ error: 'Recipient (to), subject, and body are required.' });
      }

      let inReplyTo: string | undefined;
      if (replyToMessageId && typeof replyToMessageId === 'string') {
        try {
          const orig = await fetchSingleGmailMessage(token, replyToMessageId);
          inReplyTo = orig.messageIdHeader || undefined;
        } catch {
          // Proceed without In-Reply-To if original lookup fails
        }
      }

      const raw = encodeRawEmail({ to, subject, body, inReplyTo });
      const payload: Record<string, string> = { raw };
      if (threadId && typeof threadId === 'string' && threadId.trim().length > 0) {
        payload.threadId = threadId.trim();
      }

      const sent = await gmailRequest(token, 'messages/send', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      return res.json({ sent: true, id: sent.id, threadId: sent.threadId });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to send email via Gmail.');
    }
  });

  // --- Move Emails to Trash to Manage Storage (Invoked ONLY after explicit UI Confirmation) ---
  app.post('/api/gmail/trash', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }
    try {
      const { emailIds } = req.body ?? {};
      if (!Array.isArray(emailIds) || emailIds.length === 0) {
        return res.status(400).json({ error: 'At least one email ID is required.' });
      }
      const boundedIds = emailIds.slice(0, 25).filter((id): id is string => typeof id === 'string' && id.length > 0);
      const trashedIds: string[] = [];
      const failedIds: string[] = [];

      await Promise.all(
        boundedIds.map(async (id) => {
          try {
            await gmailRequest(token, `messages/${encodeURIComponent(id)}/trash`, {
              method: 'POST',
            });
            trashedIds.push(id);
          } catch {
            failedIds.push(id);
          }
        })
      );

      return res.json({ trashedIds, failedIds });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to move emails to Trash.');
    }
  });

  // --- Modify Labels (Archive / Mark Read) ---
  app.post('/api/gmail/modify', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }
    try {
      const { messageId, removeLabelIds = [], addLabelIds = [] } = req.body ?? {};
      if (!messageId || typeof messageId !== 'string') {
        return res.status(400).json({ error: 'messageId is required.' });
      }
      await gmailRequest(token, `messages/${encodeURIComponent(messageId)}/modify`, {
        method: 'POST',
        body: JSON.stringify({ removeLabelIds, addLabelIds }),
      });
      return res.json({ updated: true, messageId });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to update email labels.');
    }
  });

  // --- Scheduled / On-Demand AI Digest (Every 3-4 Hours) ---
  app.post('/api/ai/digest', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }

    try {
      const {
        intervalHours = 3,
        filters = [],
        suggestCleanup = true,
        sendBriefStatusWhenQuiet = true,
      } = req.body ?? {};

      const activeFilters: SenderFilter[] = Array.isArray(filters) ? filters.filter((f) => f?.active) : [];
      const recentMessages = await fetchGmailMessages(token, {
        maxResults: 25,
        query: 'in:inbox',
        filters: activeFilters,
      });

      const windowMs = Math.max(1, Number(intervalHours) || 3) * 60 * 60 * 1000;
      const cutoffMs = Date.now() - windowMs;
      const inWindow = recentMessages.filter((m) => m.internalDateMs >= cutoffMs);
      const targetMessages = inWindow.length > 0 ? inWindow : recentMessages.slice(0, 12);

      if (targetMessages.length === 0) {
        return res.json({
          status: 'all_clear',
          headline: 'Inbox is completely clear',
          summary: `Nothing new arrived in your inbox over the last ${intervalHours} hours. Your storage looks clean.`,
          importantCount: 0,
          cleanupCount: 0,
          estimatedKbSaved: 0,
          importantEmails: [],
          cleanupEmails: [],
          categories: {},
        });
      }

      const ai = createAiClient();
      const emailPayload = targetMessages.map((m) => ({
        id: m.id,
        from: m.from,
        subject: m.subject,
        snippet: m.snippet,
        date: m.date,
        isUnread: m.isUnread,
        sizeKb: Math.max(1, Math.round(m.sizeEstimate / 1024)),
        labels: m.labelIds,
        matchedRule: m.matchedFilterLabel ?? null,
        heuristicCategory: m.category,
      }));

      const filterText =
        activeFilters.length > 0
          ? activeFilters.map((f) => `- [${f.action.toUpperCase()}] ${f.label}: ${f.matchType} matches "${f.matchValue}"`).join('\n')
          : 'No custom filters configured yet.';

      const prompt = `You are MailPulse, a crisp personal AI email manager delivering a scheduled ${intervalHours}-hour inbox check-in (like a clean mobile messaging briefing).

User Custom Filters:
${filterText}

Settings:
- Prefer brief all-clear update when nothing urgent happened: ${sendBriefStatusWhenQuiet}
- Suggest moving unimportant promos/newsletters to Trash to manage storage: ${suggestCleanup}
- Emails received strictly within last ${intervalHours}h: ${inWindow.length} (showing ${targetMessages.length} latest inbox emails below).

Emails:
${JSON.stringify(emailPayload, null, 2)}

Instructions:
1. Respect the user's custom filters strictly (priority rules MUST be marked important; cleanup/mute rules should go to cleanupEmailIds if suggestCleanup is true).
2. Identify genuinely important emails (recruiters, interviews, personal messages, urgent deadlines, bills, security alerts, priority senders).
3. If NO important emails need attention, set status="all_clear" and write a brief, reassuring 2–3 sentence status update (mentioning if there are low-priority emails that can be moved to Trash to save space).
4. If important emails exist, set status="important" and write a crisp, scannable Markdown summary with short bullet points (sender + what matters + suggested next action). Keep it tight for mobile reading.
5. Only include email IDs that actually exist in the list above.`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              status: { type: Type.STRING, description: 'Either "important" or "all_clear".' },
              headline: { type: Type.STRING, description: 'Short 4-8 word digest title.' },
              summary: { type: Type.STRING, description: 'Concise mobile-friendly markdown summary or brief status update.' },
              importantEmailIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              cleanupEmailIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              classifications: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    emailId: { type: Type.STRING },
                    category: { type: Type.STRING },
                  },
                  required: ['emailId', 'category'],
                },
              },
            },
            required: ['status', 'headline', 'summary', 'importantEmailIds', 'cleanupEmailIds', 'classifications'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const byId = new Map(targetMessages.map((m) => [m.id, m]));
      const validCategories = new Set<EmailCategory>(['priority', 'recruiter', 'action_required', 'updates', 'cleanup']);
      const categories: Record<string, EmailCategory> = {};

      if (Array.isArray(parsed.classifications)) {
        for (const item of parsed.classifications) {
          if (item?.emailId && validCategories.has(item.category)) {
            categories[item.emailId] = item.category;
          }
        }
      }

      const importantIds: string[] = Array.isArray(parsed.importantEmailIds)
        ? parsed.importantEmailIds.filter((id: string) => byId.has(id)).slice(0, 12)
        : [];
      const cleanupIds: string[] = suggestCleanup && Array.isArray(parsed.cleanupEmailIds)
        ? parsed.cleanupEmailIds.filter((id: string) => byId.has(id) && !importantIds.includes(id)).slice(0, 15)
        : [];

      const importantEmails = importantIds.map((id) => toCompactSummary(byId.get(id)!, categories[id] ?? 'priority'));
      const cleanupEmails = cleanupIds.map((id) => toCompactSummary(byId.get(id)!, 'cleanup'));
      const estimatedKbSaved = Math.round(
        cleanupEmails.reduce((sum, item) => sum + Math.max(1024, item.sizeEstimate), 0) / 1024
      );

      return res.json({
        status: parsed.status === 'important' && importantEmails.length > 0 ? 'important' : 'all_clear',
        headline: String(parsed.headline || 'Inbox Digest'),
        summary: String(parsed.summary || 'Your inbox has been reviewed.'),
        importantCount: importantEmails.length,
        cleanupCount: cleanupEmails.length,
        estimatedKbSaved,
        importantEmails,
        cleanupEmails,
        categories,
      });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to generate AI inbox digest.');
    }
  });

  // --- Conversational AI Email Assistant (Tool Calling over Real Gmail) ---
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Missing Gmail access token.', code: 'GMAIL_AUTH_EXPIRED' });
    }

    try {
      const {
        message,
        history = [],
        filters = [],
        templates = [],
        userBio = '',
        activeEmailId = '',
      } = req.body ?? {};

      if (!message || typeof message !== 'string') {
        return res.status(400).json({ error: 'Chat message is required.' });
      }

      const activeFilters: SenderFilter[] = Array.isArray(filters) ? filters : [];
      const userTemplates: OutreachTemplate[] = Array.isArray(templates) ? templates : [];
      const ai = createAiClient();

      const filterContext =
        activeFilters.length > 0
          ? activeFilters
              .filter((f) => f.active)
              .map((f) => `- ${f.label} (${f.matchType}: "${f.matchValue}" -> ${f.action})`)
              .join('\n')
          : 'None yet.';

      const templateContext =
        userTemplates.length > 0
          ? userTemplates
              .slice(0, 8)
              .map((t) => `### ${t.title} [${t.category}]\nSubject: ${t.subject}\n${t.body}`)
              .join('\n\n')
          : 'No saved templates yet.';

      const systemInstruction = `You are MailPulse, a fast, mobile-first AI email manager operating directly over the user's real Gmail account.
You replace boring dashboards and external bots: everything (reading, separating, explaining, answering questions about specific emails, writing replies, writing cold emails to recruiters, cleaning up storage, and configuring filters) happens smoothly in this chat.

Rules:
1. ALWAYS use your Gmail tools (\`list_recent_emails\`, \`read_email_body\`) when the user asks about their inbox, asks a question about a specific email/sender/topic, or wants a reply/cleanup. Never guess or fabricate email contents.
2. When answering a question about a specific email, call \`read_email_body\` first to verify exact details (dates, amounts, links, requirements, recruiter names), and reference the exact sender and subject clearly.
3. When the user wants to write a reply, compose a custom email, or write a cold email to a recruiter, ALWAYS call \`propose_email_draft\` with the full ready-to-send email, then ask the user in a short sentence whether they'd like to send it or adjust anything. Never claim an email has already been sent.
4. When the user wants to delete/clean up unimportant emails to manage storage, first inspect emails with \`list_recent_emails\`, then call \`propose_trash_cleanup\` with exact message IDs and ask the user to confirm moving them to Trash. Never claim emails are already deleted.
5. Keep replies concise, direct, well-structured, and effortless to scan on a phone screen. No robotic filler.

User Profile / Bio (for recruiter & cold outreach personalization):
${userBio ? userBio : 'Not provided yet — keep cold outreach crisp, polite, and customizable.'}

User Priority & Cleanup Filters:
${filterContext}

User Saved Cold Outreach & Recruiter Templates:
${templateContext}
${activeEmailId ? `\nCurrently Focused Email ID: ${activeEmailId} (call read_email_body with this ID if the user refers to "this email").` : ''}`;

      const contents: Content[] = [];
      if (Array.isArray(history)) {
        for (const turn of history.slice(-10)) {
          if (turn?.role === 'user' || turn?.role === 'assistant' || turn?.role === 'digest') {
            contents.push({
              role: turn.role === 'user' ? 'user' : 'model',
              parts: [{ text: String(turn.content ?? '').slice(0, 2500) }],
            });
          }
        }
      }
      contents.push({ role: 'user', parts: [{ text: message.slice(0, 4000) }] });

      const emailCache = new Map<string, GmailMessageItem>();
      const referencedIds = new Set<string>();
      let draftProposal: { to: string; subject: string; body: string; threadId: string } | undefined;
      let cleanupProposalIds: string[] | undefined;
      let suggestedFilter: SuggestedFilterPayload | undefined;

      let finalText = '';

      for (let step = 0; step < 4; step++) {
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ functionDeclarations: CHAT_TOOLS }],
          },
        });

        const modelContent = response.candidates?.[0]?.content;
        const calls = response.functionCalls;

        if (!calls || calls.length === 0) {
          finalText = response.text ?? '';
          break;
        }

        if (modelContent) {
          contents.push(modelContent);
        }

        const functionResponseParts: Array<{ functionResponse: { id?: string; name: string; response: Record<string, unknown> } }> = [];

        for (const call of calls) {
          const args = (call.args ?? {}) as Record<string, any>;
          let toolResult: Record<string, unknown> = {};

          if (call.name === 'list_recent_emails') {
            const list = await fetchGmailMessages(token, {
              maxResults: Math.min(Math.max(Number(args.maxResults) || 15, 1), 25),
              query: typeof args.query === 'string' ? args.query : 'in:inbox',
              filters: activeFilters,
            });
            for (const item of list) {
              emailCache.set(item.id, item);
            }
            // Surface top 6 emails if user asked to browse/list
            list.slice(0, 6).forEach((item) => referencedIds.add(item.id));
            toolResult = {
              count: list.length,
              emails: list.map((m) => ({
                id: m.id,
                threadId: m.threadId,
                from: m.from,
                subject: m.subject,
                snippet: m.snippet,
                date: m.date,
                isUnread: m.isUnread,
                sizeKb: Math.max(1, Math.round(m.sizeEstimate / 1024)),
                category: m.category,
                matchedFilterLabel: m.matchedFilterLabel ?? null,
              })),
            };
          } else if (call.name === 'read_email_body') {
            const msgId = String(args.messageId ?? '').trim();
            if (!msgId) {
              toolResult = { error: 'messageId is required.' };
            } else {
              const full = await fetchSingleGmailMessage(token, msgId, activeFilters);
              emailCache.set(full.id, full);
              referencedIds.add(full.id);
              toolResult = {
                id: full.id,
                threadId: full.threadId,
                from: full.from,
                to: full.to,
                subject: full.subject,
                date: full.date,
                sizeKb: Math.max(1, Math.round(full.sizeEstimate / 1024)),
                body: full.body.slice(0, 7000),
              };
            }
          } else if (call.name === 'propose_email_draft') {
            draftProposal = {
              to: String(args.to ?? '').slice(0, 250),
              subject: String(args.subject ?? '').slice(0, 250),
              body: String(args.body ?? '').slice(0, 8000),
              threadId: String(args.threadId ?? '').slice(0, 128),
            };
            toolResult = {
              status: 'draft_prepared_for_user_approval',
              to: draftProposal.to,
              subject: draftProposal.subject,
            };
          } else if (call.name === 'propose_trash_cleanup') {
            const ids = Array.isArray(args.emailIds)
              ? args.emailIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0).slice(0, 20)
              : [];
            cleanupProposalIds = ids;
            for (const id of ids) {
              referencedIds.add(id);
              if (!emailCache.has(id)) {
                try {
                  const full = await fetchSingleGmailMessage(token, id, activeFilters);
                  emailCache.set(full.id, full);
                } catch {
                  // Ignore missing message ID
                }
              }
            }
            const totalKb = Math.round(
              ids.reduce((acc, id) => acc + Math.max(1024, emailCache.get(id)?.sizeEstimate ?? 1024), 0) / 1024
            );
            toolResult = {
              status: 'cleanup_prepared_for_user_confirmation',
              emailCount: ids.length,
              estimatedKbSaved: totalKb,
            };
          } else if (call.name === 'suggest_filter_rule') {
            const matchType = ['email', 'domain', 'keyword'].includes(args.matchType) ? args.matchType : 'keyword';
            const action = ['priority', 'cleanup', 'mute'].includes(args.action) ? args.action : 'priority';
            suggestedFilter = {
              label: String(args.label ?? args.matchValue ?? 'Custom Rule').slice(0, 100),
              matchType,
              matchValue: String(args.matchValue ?? '').slice(0, 200),
              action,
            };
            toolResult = { status: 'filter_rule_suggested', rule: suggestedFilter };
          } else {
            toolResult = { error: `Unknown tool: ${call.name}` };
          }

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name ?? 'tool',
              response: toolResult,
            },
          });
        }

        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }

      if (!finalText) {
        if (draftProposal) {
          finalText = `I drafted an email to **${draftProposal.to}** with subject **"${draftProposal.subject}"**. Review or tweak it below, then confirm when you're ready to send.`;
        } else if (cleanupProposalIds && cleanupProposalIds.length > 0) {
          finalText = `I found **${cleanupProposalIds.length} low-priority email(s)** you can move to Trash to free up storage. Review the list below and confirm to clean them up.`;
        } else {
          finalText = 'Done! Let me know if you want me to read a specific email, write a reply, or clean up your inbox.';
        }
      }

      let actionKind: 'none' | 'send_draft' | 'trash_emails' | 'email_list' = 'none';
      let relatedEmails: EmailSummary[] = [];

      if (draftProposal) {
        actionKind = 'send_draft';
        relatedEmails = Array.from(referencedIds)
          .map((id) => emailCache.get(id))
          .filter((m): m is GmailMessageItem => Boolean(m))
          .slice(0, 4)
          .map((m) => toCompactSummary(m));
      } else if (cleanupProposalIds && cleanupProposalIds.length > 0) {
        actionKind = 'trash_emails';
        relatedEmails = cleanupProposalIds
          .map((id) => emailCache.get(id))
          .filter((m): m is GmailMessageItem => Boolean(m))
          .slice(0, 15)
          .map((m) => toCompactSummary(m, 'cleanup'));
      } else if (referencedIds.size > 0) {
        actionKind = 'email_list';
        relatedEmails = Array.from(referencedIds)
          .map((id) => emailCache.get(id))
          .filter((m): m is GmailMessageItem => Boolean(m))
          .slice(0, 6)
          .map((m) => toCompactSummary(m));
      }

      return res.json({
        reply: finalText.slice(0, 11500),
        actionKind,
        draft: draftProposal,
        cleanupEmailIds: cleanupProposalIds,
        relatedEmails,
        suggestedFilter,
      });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to process AI chat request.');
    }
  });

  // --- Vite Dev Middleware / Production Static Hosting ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MailPulse server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start MailPulse server:', err);
  process.exit(1);
});
