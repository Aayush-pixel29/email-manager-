export type FilterMatchType = 'email' | 'domain' | 'keyword';
export type FilterAction = 'priority' | 'cleanup' | 'mute';
export type TemplateCategory = 'recruiter' | 'referral' | 'follow_up' | 'cold_pitch' | 'custom';
export type MessageRole = 'user' | 'assistant' | 'digest';
export type MessageActionKind = 'none' | 'send_draft' | 'trash_emails' | 'email_list';
export type MessageActionStatus = 'none' | 'pending' | 'approved' | 'dismissed';
export type EmailCategory = 'priority' | 'recruiter' | 'action_required' | 'updates' | 'cleanup';
export type MemoryKind = 'resume' | 'preference' | 'project' | 'target_role' | 'contact_note' | 'fact';
export type MemorySource = 'upload' | 'chat' | 'manual';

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

export interface UserMemoryDoc {
  id: string;
  userId: string;
  kind: MemoryKind;
  title: string;
  content: string;
  source: MemorySource;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SuggestedMemoryPayload {
  kind: MemoryKind;
  title: string;
  content: string;
}

export interface EmailAttachment {
  fileName: string;
  mimeType: string;
  base64Data: string;
}

export interface AtsReport {
  score: number;
  grade: string;
  matchedKeywords: string[];
  missingKeywords: string[];
  strengths: string[];
  improvements: string[];
  bestFitRoles: string[];
}

export interface StoredResume {
  id: string;
  userId: string;
  name: string;
  targetRole?: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
  extractedSummary: string;
  extractedText?: string;
  skills?: string[];
  atsReport?: AtsReport;
  createdAt: number;
}

export interface GithubRepoItem {
  id: number;
  name: string;
  fullName: string;
  description: string;
  language: string;
  stars: number;
  url: string;
  homepage: string;
  topics: string[];
  updatedAt: string;
}

export interface CandidateContactProfile {
  fullName: string;
  phone: string;
  email: string;
  portfolioUrl: string;
  githubUrl: string;
  githubUsername: string;
  linkedinUrl: string;
  currentStatus: string;
}

export interface AiQuotaSnapshot {
  dateKey: string;
  requestsToday: number;
  promptTokensToday: number;
  outputTokensToday: number;
  totalTokensToday: number;
  dailyRequestLimit: number;
  lastModel: string;
  lastUpdatedAt: number;
}

export interface ContactLead {
  id: string;
  name: string;
  title: string;
  company: string;
  companyDomain: string;
  location: string;
  linkedinUrl: string;
  websiteUrl?: string;
  email: string;
  emailSource: 'public' | 'careers' | 'pattern_hint' | 'unknown';
  fundingInfo?: string;
  notes?: string;
}

export interface ApolloLead {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  title: string;
  company: string;
  companyDomain: string;
  location: string;
  linkedinUrl: string;
  email: string;
  emailStatus: string;
  headline: string;
}

export interface AiChatResponse {
  reply: string;
  actionKind: MessageActionKind;
  draft?: {
    to: string;
    subject: string;
    body: string;
    threadId: string;
    replyToMessageId?: string;
    attachmentResumeName?: string;
  };
  cleanupEmailIds?: string[];
  relatedEmails: EmailSummary[];
  suggestedFilter?: SuggestedFilterPayload;
  contactLeads?: ContactLead[];
  apolloLeads?: ApolloLead[];
  savedMemories?: SuggestedMemoryPayload[];
  checkedFreshAtIso?: string;
}

export interface AiDigestResponse {
  status: 'important' | 'all_clear';
  headline: string;
  summary: string;
  importantCount: number;
  cleanupCount: number;
  estimatedKbSaved: number;
  delayedUnreadCount?: number;
  delayedEmails?: EmailSummary[];
  importantEmails: EmailSummary[];
  cleanupEmails: EmailSummary[];
  categories: Record<string, EmailCategory>;
}
