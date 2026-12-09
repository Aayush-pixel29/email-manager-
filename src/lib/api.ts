import type {
  AiChatResponse,
  AiDigestResponse,
  ChatMessageDoc,
  GmailFullMessage,
  GmailMessageItem,
  OutreachTemplate,
  SenderFilter,
} from '../types/mail';

export class AuthExpiredError extends Error {
  constructor(message = 'Your Gmail session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

async function apiFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || data?.code === 'GMAIL_AUTH_EXPIRED') {
    throw new AuthExpiredError(data?.error);
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchInbox(
  token: string,
  options: { maxResults?: number; query?: string; filters?: SenderFilter[] }
): Promise<GmailMessageItem[]> {
  const data = await apiFetch<{ messages: GmailMessageItem[] }>('/api/gmail/inbox', token, {
    method: 'POST',
    body: JSON.stringify(options),
  });
  return data.messages ?? [];
}

export async function fetchEmailDetails(token: string, id: string): Promise<GmailFullMessage> {
  const data = await apiFetch<{ message: GmailFullMessage }>(
    `/api/gmail/message/${encodeURIComponent(id)}`,
    token,
    { method: 'GET' }
  );
  return data.message;
}

export async function sendGmailMessage(
  token: string,
  payload: { to: string; subject: string; body: string; threadId?: string; replyToMessageId?: string }
): Promise<{ sent: boolean; id: string; threadId: string }> {
  return apiFetch('/api/gmail/send', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function trashGmailMessages(
  token: string,
  emailIds: string[]
): Promise<{ trashedIds: string[]; failedIds: string[] }> {
  return apiFetch('/api/gmail/trash', token, {
    method: 'POST',
    body: JSON.stringify({ emailIds }),
  });
}

export async function modifyGmailMessage(
  token: string,
  payload: { messageId: string; removeLabelIds?: string[]; addLabelIds?: string[] }
): Promise<{ updated: boolean }> {
  return apiFetch('/api/gmail/modify', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runAiDigest(
  token: string,
  payload: {
    intervalHours: number;
    filters: SenderFilter[];
    suggestCleanup: boolean;
    sendBriefStatusWhenQuiet: boolean;
    lastDigestAt?: string;
  }
): Promise<AiDigestResponse> {
  return apiFetch('/api/ai/digest', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendAiChat(
  token: string,
  payload: {
    message: string;
    history: Array<Pick<ChatMessageDoc, 'role' | 'content'>>;
    filters: SenderFilter[];
    templates: OutreachTemplate[];
    userBio: string;
    activeEmailId?: string;
  }
): Promise<AiChatResponse> {
  return apiFetch('/api/ai/chat', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
