import type { AiQuotaSnapshot } from '../types/mail';

const STORAGE_KEY = 'mailpulse_ai_quota_v1';
const QUOTA_EVENT = 'mailpulse:quota-updated';
const DEFAULT_DAILY_REQUEST_LIMIT = 250;

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptySnapshot(model = 'gemini-2.5-flash'): AiQuotaSnapshot {
  return {
    dateKey: todayKey(),
    requestsToday: 0,
    promptTokensToday: 0,
    outputTokensToday: 0,
    totalTokensToday: 0,
    dailyRequestLimit: DEFAULT_DAILY_REQUEST_LIMIT,
    lastModel: model,
    lastUpdatedAt: Date.now(),
  };
}

export function getAiQuotaSnapshot(): AiQuotaSnapshot {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptySnapshot();
    const parsed = JSON.parse(raw) as Partial<AiQuotaSnapshot>;
    if (parsed.dateKey !== todayKey()) {
      return emptySnapshot(parsed.lastModel || 'gemini-2.5-flash');
    }
    return {
      dateKey: todayKey(),
      requestsToday: Number(parsed.requestsToday) || 0,
      promptTokensToday: Number(parsed.promptTokensToday) || 0,
      outputTokensToday: Number(parsed.outputTokensToday) || 0,
      totalTokensToday: Number(parsed.totalTokensToday) || 0,
      dailyRequestLimit: Number(parsed.dailyRequestLimit) || DEFAULT_DAILY_REQUEST_LIMIT,
      lastModel: String(parsed.lastModel || 'gemini-2.5-flash'),
      lastUpdatedAt: Number(parsed.lastUpdatedAt) || Date.now(),
    };
  } catch {
    return emptySnapshot();
  }
}

export function recordAiUsage(
  model: string,
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  } | null
): AiQuotaSnapshot {
  const current = getAiQuotaSnapshot();
  const promptTokens = Number(usageMetadata?.promptTokenCount) || 0;
  const outputTokens = Number(usageMetadata?.candidatesTokenCount) || 0;
  const totalTokens =
    Number(usageMetadata?.totalTokenCount) || promptTokens + outputTokens;

  const updated: AiQuotaSnapshot = {
    ...current,
    dateKey: todayKey(),
    requestsToday: current.requestsToday + 1,
    promptTokensToday: current.promptTokensToday + promptTokens,
    outputTokensToday: current.outputTokensToday + outputTokens,
    totalTokensToday: current.totalTokensToday + totalTokens,
    lastModel: model || current.lastModel,
    lastUpdatedAt: Date.now(),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(QUOTA_EVENT, { detail: updated }));
  } catch {
    // Ignore storage quota errors
  }

  return updated;
}

export function resetAiQuotaToday(): AiQuotaSnapshot {
  const reset = emptySnapshot(getAiQuotaSnapshot().lastModel);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reset));
    window.dispatchEvent(new CustomEvent(QUOTA_EVENT, { detail: reset }));
  } catch {
    // Ignore storage errors
  }
  return reset;
}

export function subscribeAiQuota(callback: (snapshot: AiQuotaSnapshot) => void): () => void {
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<AiQuotaSnapshot>).detail;
    callback(detail ?? getAiQuotaSnapshot());
  };
  window.addEventListener(QUOTA_EVENT, handler);
  return () => window.removeEventListener(QUOTA_EVENT, handler);
}
