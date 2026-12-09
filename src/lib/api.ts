import {
  gmailFetchMessages,
  gmailFetchSingleMessage,
  gmailModifyMessage,
  gmailSendMessage,
  gmailTrashMessages,
  GmailAuthExpiredError,
} from './gmailClient';
import { aiChat, aiParseResume, aiRunFreshCheck } from './aiClient';
import type {
  AiChatResponse,
  AiDigestResponse,
  ChatMessageDoc,
  EmailAttachment,
  GmailFullMessage,
  GmailMessageItem,
  OutreachTemplate,
  SenderFilter,
  StoredResume,
  UserMemoryDoc,
} from '../types/mail';

export const AuthExpiredError = GmailAuthExpiredError;

export async function fetchInbox(
  token: string,
  options: { maxResults?: number; query?: string; filters?: SenderFilter[] }
): Promise<GmailMessageItem[]> {
  return gmailFetchMessages(token, options);
}

export async function fetchEmailDetails(token: string, id: string): Promise<GmailFullMessage> {
  return gmailFetchSingleMessage(token, id);
}

export async function sendGmailMessage(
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
  return gmailSendMessage(token, payload);
}

export async function trashGmailMessages(
  token: string,
  emailIds: string[]
): Promise<{ trashedIds: string[]; failedIds: string[] }> {
  return gmailTrashMessages(token, emailIds);
}

export async function modifyGmailMessage(
  token: string,
  payload: { messageId: string; removeLabelIds?: string[]; addLabelIds?: string[] }
): Promise<{ updated: boolean }> {
  return gmailModifyMessage(token, payload);
}

export async function runFreshMailCheck(
  token: string,
  payload: {
    sinceIso?: string;
    filters: SenderFilter[];
    suggestCleanup: boolean;
    sendBriefStatusWhenQuiet: boolean;
  }
): Promise<AiDigestResponse> {
  return aiRunFreshCheck(token, payload);
}

export async function sendAiChat(
  token: string,
  payload: {
    message: string;
    history: Array<Pick<ChatMessageDoc, 'role' | 'content'>>;
    filters: SenderFilter[];
    templates: OutreachTemplate[];
    memories: UserMemoryDoc[];
    resumes: StoredResume[];
    userBio: string;
    lastCheckedAt?: string;
    activeEmailId?: string;
    userEmail?: string;
  }
): Promise<AiChatResponse> {
  return aiChat(token, payload);
}

export async function parseResumeDocument(payload: {
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}): Promise<{
  title: string;
  summaryBio: string;
  memoryContent: string;
  skills: string[];
  targetRoles: string[];
  portfolioUrl: string;
  githubUrl: string;
  linkedinUrl: string;
}> {
  return aiParseResume(payload);
}
