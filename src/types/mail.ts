export type FilterMatchType = 'email' | 'domain' | 'keyword';
export type FilterAction = 'priority' | 'cleanup' | 'mute';
export type TemplateCategory = 'recruiter' | 'referral' | 'follow_up' | 'cold_pitch' | 'custom';
export type MessageRole = 'user' | 'assistant' | 'digest';
export type MessageActionKind = 'none' | 'send_draft' | 'trash_emails' | 'email_list';
export type MessageActionStatus = 'none' | 'pending' | 'approved' | 'dismissed';
export type EmailCategory = 'priority' | 'recruiter' | 'action_required' | 'updates' | 'cleanup';

export interface EmailSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  sizeEstimate: number;
  category: EmailCategory;
}

export interface GmailMessageItem extends EmailSummary {
  to: string;
  isUnread: boolean;
  labelIds: string[];
  internalDateMs: number;
  matchedFilterLabel?: string;
}

export interface GmailFullMessage extends GmailMessageItem {
  body: string;
  messageIdHeader: string;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  seededTemplates: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSettings {
  userId: string;
  digestIntervalHours: number;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  sendBriefStatusWhenQuiet: boolean;
  suggestCleanupInDigest: boolean;
  browserNotifications: boolean;
  userBio: string;
  lastDigestAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SenderFilter {
  id: string;
  userId: string;
  label: string;
  matchType: FilterMatchType;
  matchValue: string;
  action: FilterAction;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OutreachTemplate {
  id: string;
  userId: string;
  title: string;
  category: TemplateCategory;
  subject: string;
  body: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessageDoc {
  id: string;
  userId: string;
  role: MessageRole;
  content: string;
  actionKind: MessageActionKind;
  actionStatus: MessageActionStatus;
  draftTo: string;
  draftSubject: string;
  draftBody: string;
  draftThreadId: string;
  relatedEmailIds: string[];
  relatedEmails: EmailSummary[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DigestReportDoc {
  id: string;
  userId: string;
  status: 'important' | 'all_clear';
  summary: string;
  importantCount: number;
  cleanupCount: number;
  estimatedKbSaved: number;
  createdAt?: unknown;
}

export interface SuggestedFilterPayload {
  label: string;
  matchType: FilterMatchType;
  matchValue: string;
  action: FilterAction;
}

export interface AiChatResponse {
  reply: string;
  actionKind: MessageActionKind;
  draft?: {
    to: string;
    subject: string;
    body: string;
    threadId: string;
  };
  cleanupEmailIds?: string[];
  relatedEmails: EmailSummary[];
  suggestedFilter?: SuggestedFilterPayload;
}

export interface AiDigestResponse {
  status: 'important' | 'all_clear';
  headline: string;
  summary: string;
  importantCount: number;
  cleanupCount: number;
  estimatedKbSaved: number;
  importantEmails: EmailSummary[];
  cleanupEmails: EmailSummary[];
  categories: Record<string, EmailCategory>;
}
