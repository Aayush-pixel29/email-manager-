import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ArrowUp,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Paperclip,
  Plus,
  Reply,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AiQuotaSnapshot,
  ChatMessageDoc,
  ContactLead,
  EmailAttachment,
  EmailSummary,
  StoredResume,
  SuggestedFilterPayload,
  SuggestedMemoryPayload,
} from '../types/mail';
import { sanitizeHttpUrl } from '../lib/aiClient';

interface DraftProposalCardProps {
  message: ChatMessageDoc;
  storedResumes: StoredResume[];
  defaultResumeId?: string;
  onReviewSend: (
    msgId: string,
    to: string,
    subject: string,
    body: string,
    threadId: string,
    attachment?: EmailAttachment
  ) => void;
  onDismiss: (msgId: string) => void;
}

const DraftProposalCard: React.FC<DraftProposalCardProps> = ({
  message,
  storedResumes,
  defaultResumeId = '',
  onReviewSend,
  onDismiss,
}) => {
  const [to, setTo] = useState(message.draftTo);
  const [subject, setSubject] = useState(message.draftSubject);
  const [body, setBody] = useState(message.draftBody);
  const [selectedResumeId, setSelectedResumeId] = useState(defaultResumeId);
  const [isDismissing, setIsDismissing] = useState(false);
  const isPending = message.actionStatus === 'pending';

  useEffect(() => {
    setTo(message.draftTo);
    setSubject(message.draftSubject);
    setBody(message.draftBody);
  }, [message.draftTo, message.draftSubject, message.draftBody]);

  useEffect(() => {
    if (defaultResumeId) setSelectedResumeId(defaultResumeId);
  }, [defaultResumeId]);

  const selectedResume = storedResumes.find((r) => r.id === selectedResumeId);

  return (
    <div className="mt-3 rounded-xl bg-[#F6F7F9] border border-slate-200/90 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-900">Draft Ready for Approval</span>
        {message.actionStatus === 'approved' && (
          <span className="text-emerald-700 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Sent via Gmail
          </span>
        )}
        {message.actionStatus === 'dismissed' && (
          <span className="text-slate-500 font-medium">Dismissed</span>
        )}
      </div>

      <div className="space-y-2">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">To</label>
          <input
            type="text"
            value={to}
            disabled={!isPending}
            onChange={(e) => setTo(e.target.value)}
            placeholder="recipient@company.com"
            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Subject</label>
          <input
            type="text"
            value={subject}
            disabled={!isPending}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Message</label>
          <textarea
            rows={5}
            value={body}
            disabled={!isPending}
            onChange={(e) => setBody(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-800 leading-relaxed focus:outline-none focus:border-blue-600 resize-y disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>
        {storedResumes.length > 0 && (
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Attach Named Resume (PDF/TXT)
            </label>
            <select
              value={selectedResumeId}
              disabled={!isPending}
              onChange={(e) => setSelectedResumeId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            >
              <option value="">No attachment</option>
              {storedResumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.fileName} · {Math.max(1, Math.round(r.sizeBytes / 1024))} KB)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {isPending && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isDismissing}
            onClick={() => {
              setIsDismissing(true);
              onDismiss(message.id);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Dismiss
          </button>
          <button
            type="button"
            disabled={!to.trim() || !subject.trim() || !body.trim()}
            onClick={() =>
              onReviewSend(
                message.id,
                to.trim(),
                subject.trim(),
                body.trim(),
                message.draftThreadId,
                selectedResume
                  ? {
                      fileName: selectedResume.fileName,
                      mimeType: selectedResume.mimeType,
                      base64Data: selectedResume.base64Data,
                    }
                  : undefined
              )
            }
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Review & Send
          </button>
        </div>
      )}
    </div>
  );
};

interface CleanupProposalCardProps {
  message: ChatMessageDoc;
  onReviewTrash: (msgId: string, emails: EmailSummary[]) => void;
  onDismiss: (msgId: string) => void;
  onOpenEmail: (emailId: string) => void;
}

const CleanupProposalCard: React.FC<CleanupProposalCardProps> = ({
  message,
  onReviewTrash,
  onDismiss,
  onOpenEmail,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    message.relatedEmails.map((e) => e.id)
  );
  const [isDismissing, setIsDismissing] = useState(false);
  const isPending = message.actionStatus === 'pending';
  const emailIdsKey = message.relatedEmails.map((e) => e.id).join(',');

  useEffect(() => {
    setSelectedIds(emailIdsKey ? emailIdsKey.split(',') : []);
  }, [emailIdsKey]);

  const toggleId = (id: string) => {
    if (!isPending) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedEmails = message.relatedEmails.filter((e) => selectedIds.includes(e.id));
  const selectedKb = Math.round(
    selectedEmails.reduce((sum, e) => sum + Math.max(1024, e.sizeEstimate), 0) / 1024
  );

  return (
    <div className="mt-3 rounded-xl bg-[#F6F7F9] border border-slate-200/90 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-900">
          Storage Cleanup · <span className="font-mono tabular-nums">{selectedKb} KB</span>
        </span>
        {message.actionStatus === 'approved' && (
          <span className="text-emerald-700 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Moved to Trash
          </span>
        )}
        {message.actionStatus === 'dismissed' && (
          <span className="text-slate-500 font-medium">Kept in Inbox</span>
        )}
      </div>

      <div className="divide-y divide-slate-200/70 bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        {message.relatedEmails.map((email) => {
          const checked = selectedIds.includes(email.id);
          return (
            <div key={email.id} className="flex items-center gap-2.5 px-3 py-2.5">
              <button
                type="button"
                disabled={!isPending}
                onClick={() => toggleId(email.id)}
                aria-label={`Select ${email.subject}`}
                className={`min-w-[24px] h-6 rounded-md border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  checked
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-300 text-transparent'
                } disabled:opacity-50`}
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenEmail(email.id)}
                className="flex-1 min-w-0 text-left cursor-pointer group"
              >
                <p className="text-xs font-semibold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                  {email.subject}
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {email.from} ·{' '}
                  <span className="font-mono tabular-nums">
                    {Math.max(1, Math.round(email.sizeEstimate / 1024))} KB
                  </span>
                </p>
              </button>
            </div>
          );
        })}
      </div>

      {isPending && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isDismissing}
            onClick={() => {
              setIsDismissing(true);
              onDismiss(message.id);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Keep All
          </button>
          <button
            type="button"
            disabled={selectedEmails.length === 0}
            onClick={() => onReviewTrash(message.id, selectedEmails)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Trash {selectedEmails.length} Selected
          </button>
        </div>
      )}
    </div>
  );
};

interface ContactLeadsCardProps {
  leads: ContactLead[];
  onDraftEmail: (lead: ContactLead) => void;
}

const ContactLeadsCard: React.FC<ContactLeadsCardProps> = ({ leads, onDraftEmail }) => {
  return (
    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
      <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
        <Briefcase className="w-3.5 h-3.5 text-blue-600" />
        Web-Verified Founders, Engineers & HR ({leads.length})
      </p>
      <div className="space-y-2">
        {leads.map((lead, idx) => (
          <div
            key={lead.id || `${lead.name}-${idx}`}
            className="rounded-xl border border-slate-200/90 bg-[#F6F7F9]/70 p-3 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{lead.name}</p>
                <p className="text-[11px] text-slate-700 truncate mt-0.5">
                  {lead.title || 'Hiring Team'}
                  {lead.company ? <span className="text-slate-500"> · {lead.company}</span> : null}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {sanitizeHttpUrl(lead.websiteUrl) && (
                  <a
                    href={sanitizeHttpUrl(lead.websiteUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-slate-600 hover:text-blue-600 flex items-center gap-0.5"
                  >
                    Site
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {sanitizeHttpUrl(lead.linkedinUrl) && (
                  <a
                    href={sanitizeHttpUrl(lead.linkedinUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-blue-600 hover:underline flex items-center gap-0.5"
                  >
                    LinkedIn
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {lead.fundingInfo && (
              <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5 inline-block">
                {lead.fundingInfo}
              </p>
            )}
            {lead.notes && (
              <p className="text-[11px] text-slate-600 leading-relaxed">{lead.notes}</p>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              {lead.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3 shrink-0" />
                  {lead.location}
                </span>
              )}
              {lead.companyDomain && (
                <span className="flex items-center gap-1">
                  <Building2 className="w-3 h-3 shrink-0" />
                  {lead.companyDomain}
                </span>
              )}
              {lead.email ? (
                <span className="font-mono text-emerald-700 font-medium">
                  {lead.email}{' '}
                  <span className="text-[10px] font-sans text-slate-500">
                    ({lead.emailSource === 'careers' ? 'careers' : 'public'})
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">No public email listed — verify via LinkedIn/site</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onDraftEmail(lead)}
                className="min-h-[34px] px-3 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Draft Cold Email + Attach Resume
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface ChatViewProps {
  messages: ChatMessageDoc[];
  isSending: boolean;
  isDigestRunning: boolean;
  isUploadingResume: boolean;
  memoryCount: number;
  storedResumes: StoredResume[];
  draftResumeIdByMessage: Record<string, string>;
  contactLeadsByMessage: Record<string, ContactLead[]>;
  quota: AiQuotaSnapshot;
  draftInput: string;
  onDraftInputChange: (val: string) => void;
  activeEmailContext: EmailSummary | null;
  onClearEmailContext: () => void;
  pendingSuggestedFilter: SuggestedFilterPayload | null;
  onAcceptSuggestedFilter: (rule: SuggestedFilterPayload) => void;
  onDismissSuggestedFilter: () => void;
  pendingSuggestedMemories: SuggestedMemoryPayload[];
  onAcceptSuggestedMemory: (mem: SuggestedMemoryPayload) => void;
  onDismissSuggestedMemory: (index: number) => void;
  onSendMessage: (text: string) => void;
  onUploadResume: (file: File) => void;
  onDraftContactLead: (lead: ContactLead) => void;
  onCheckFreshMail: () => void;
  onReviewSendDraft: (
    msgId: string,
    to: string,
    subject: string,
    body: string,
    threadId: string,
    attachment?: EmailAttachment
  ) => void;
  onReviewTrashCleanup: (msgId: string, emails: EmailSummary[]) => void;
  onDismissProposal: (msgId: string) => void;
  onOpenEmail: (emailId: string) => void;
  onQuickReplyEmail: (email: EmailSummary) => void;
  lastCheckedLabel: string;
  onClearChat: () => void;
}

function formatMessageTime(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof (ts as any)?.toDate === 'function') {
    return (ts as any)
      .toDate()
      .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return 'Just now';
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  isSending,
  isDigestRunning,
  isUploadingResume,
  memoryCount,
  storedResumes,
  draftResumeIdByMessage,
  contactLeadsByMessage,
  quota,
  draftInput,
  onDraftInputChange,
  activeEmailContext,
  onClearEmailContext,
  pendingSuggestedFilter,
  onAcceptSuggestedFilter,
  onDismissSuggestedFilter,
  pendingSuggestedMemories,
  onAcceptSuggestedMemory,
  onDismissSuggestedMemory,
  onSendMessage,
  onUploadResume,
  onDraftContactLead,
  onCheckFreshMail,
  onReviewSendDraft,
  onReviewTrashCleanup,
  onDismissProposal,
  onOpenEmail,
  onQuickReplyEmail,
  lastCheckedLabel,
  onClearChat,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadResume(file);
    }
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftInput.trim();
    if (!trimmed || isSending) return;
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const trimmed = draftInput.trim();
      if (trimmed && !isSending) {
        onSendMessage(trimmed);
      }
    }
  };

  const starterPrompts = [
    {
      label: 'Fresh mail since last check',
      detail: 'See new emails since you last asked + any delayed unread mail',
      action: () => onCheckFreshMail(),
    },
    {
      label: 'Find Mumbai founders & HR',
      detail: 'AI searches the live web for startups & hiring contacts',
      action: () =>
        onSendMessage(
          'Search the web to find startup founders, CTOs, engineering managers, or HR in Mumbai actively hiring software engineers, with their public contact/careers emails.'
        ),
    },
    {
      label: 'Upload named resume',
      detail: 'Save named PDF resumes to auto-attach with your links',
      action: () => fileInputRef.current?.click(),
    },
    {
      label: 'Clean up storage clutter',
      detail: 'Find promotional & newsletter mail safe to trash',
      action: () =>
        onSendMessage(
          'Scan my recent emails for promotional newsletters or unimportant clutter I can move to Trash to free storage.'
        ),
    },
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F6F7F9]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md"
        onChange={handleFileChange}
        className="hidden"
      />
      {/* Subtle Desktop Chat Sub-bar */}
      <div className="hidden lg:flex items-center justify-between px-6 py-3 bg-white border-b border-slate-200/80 shrink-0">
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="text-sm font-semibold text-slate-900">AI Mail Assistant</span>
          <span aria-hidden="true">·</span>
          <span>Last checked {lastCheckedLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-600">
            AI Quota: {quota.requestsToday}/{quota.dailyRequestLimit} req ({quota.totalTokensToday.toLocaleString()} tok)
          </span>
          {(memoryCount > 0 || storedResumes.length > 0) && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-blue-700 font-medium">
                {storedResumes.length} resume{storedResumes.length === 1 ? '' : 's'} · {memoryCount} memory
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCheckFreshMail}
            disabled={isDigestRunning || isSending}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {isDigestRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Clock className="w-3.5 h-3.5" />
            )}
            Check Fresh Mail
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              Clear Chat
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Message Feed */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
        {messages.length === 0 ? (
          <div className="max-w-xl mx-auto pt-4 sm:pt-10 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Your inbox, handled in chat.
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Ask what fresh emails arrived since your last check, cross-check any email, upload named resumes to attach automatically with your links, or let AI find Mumbai founders & HR — nothing is sent or trashed without your permission.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {starterPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={isSending || isDigestRunning}
                  onClick={item.action}
                  className="text-left p-4 rounded-2xl bg-white border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/30 transition-colors space-y-1 cursor-pointer min-h-[72px] disabled:opacity-50"
                >
                  <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                  <p className="text-xs text-slate-500 leading-snug">{item.detail}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isDigest = msg.role === 'digest';

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-br-md bg-blue-600 text-white px-4 py-3 text-sm leading-relaxed">
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      <p className="text-[11px] text-blue-100/80 text-right mt-1.5 font-mono tabular-nums">
                        {formatMessageTime(msg.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="w-full max-w-[94%] sm:max-w-[86%] rounded-2xl rounded-bl-md bg-white border border-slate-200/90 px-4 py-3.5 text-sm text-slate-800 leading-relaxed">
                    <div className="flex items-center justify-between gap-2 mb-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900">
                        {isDigest ? 'Fresh Mail Check' : 'MailPulse'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                    </div>

                    <div className="chat-prose break-words">
                      <ReactMarkdown
                        disallowedElements={['img']}
                        unwrapDisallowed
                        urlTransform={(url) => (/^https?:\/\//i.test(url) ? url : '')}
                        components={{
                          a: ({ href, children }) =>
                            href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 underline break-all"
                              >
                                {children}
                              </a>
                            ) : (
                              <span>{children}</span>
                            ),
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>

                    {/* Interactive Draft Proposal */}
                    {msg.actionKind === 'send_draft' && (
                      <DraftProposalCard
                        message={msg}
                        storedResumes={storedResumes}
                        defaultResumeId={draftResumeIdByMessage[msg.id] || ''}
                        onReviewSend={onReviewSendDraft}
                        onDismiss={onDismissProposal}
                      />
                    )}

                    {/* Interactive Storage Cleanup Proposal */}
                    {msg.actionKind === 'trash_emails' && msg.relatedEmails.length > 0 && (
                      <CleanupProposalCard
                        message={msg}
                        onReviewTrash={onReviewTrashCleanup}
                        onDismiss={onDismissProposal}
                        onOpenEmail={onOpenEmail}
                      />
                    )}

                    {/* AI Web-Discovered Contact Leads */}
                    {contactLeadsByMessage[msg.id] && contactLeadsByMessage[msg.id].length > 0 && (
                      <ContactLeadsCard
                        leads={contactLeadsByMessage[msg.id]}
                        onDraftEmail={onDraftContactLead}
                      />
                    )}

                    {/* Inline Tappable Email Reference Rows */}
                    {msg.actionKind !== 'trash_emails' && msg.relatedEmails.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-medium text-slate-500">
                          Referenced Emails ({msg.relatedEmails.length})
                        </p>
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-[#F6F7F9]/60 overflow-hidden">
                          {msg.relatedEmails.map((email) => (
                            <div
                              key={email.id}
                              className="flex items-center justify-between gap-2 px-3 py-2.5"
                            >
                              <button
                                type="button"
                                onClick={() => onOpenEmail(email.id)}
                                className="flex-1 min-w-0 text-left cursor-pointer group"
                              >
                                <p className="text-xs font-semibold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                                  {email.subject}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {email.from} · {email.category.replace('_', ' ')}
                                </p>
                              </button>
                              <button
                                type="button"
                                onClick={() => onQuickReplyEmail(email)}
                                aria-label={`Reply to ${email.subject}`}
                                className="min-h-[36px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:text-blue-600 hover:border-blue-300 transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                                Reply
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {pendingSuggestedMemories.map((mem, idx) => (
              <div
                key={`${mem.title}-${idx}`}
                className="rounded-2xl bg-white border border-emerald-200 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-0.5 min-w-0">
                  <p className="font-semibold text-slate-900">
                    Save to AI memory: {mem.title}
                  </p>
                  <p className="text-slate-600 line-clamp-2">{mem.content}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDismissSuggestedMemory(idx)}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => onAcceptSuggestedMemory(mem)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save Memory
                  </button>
                </div>
              </div>
            ))}

            {pendingSuggestedFilter && (
              <div className="rounded-2xl bg-white border border-blue-200 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold text-slate-900">
                    Save filter rule: {pendingSuggestedFilter.label}
                  </p>
                  <p className="text-slate-600">
                    Match {pendingSuggestedFilter.matchType} "{pendingSuggestedFilter.matchValue}" →{' '}
                    <span className="font-medium capitalize">{pendingSuggestedFilter.action}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onDismissSuggestedFilter}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => onAcceptSuggestedFilter(pendingSuggestedFilter)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save Rule
                  </button>
                </div>
              </div>
            )}

            {(isSending || isDigestRunning || isUploadingResume) && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-white border border-slate-200 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>
                    {isUploadingResume
                      ? 'Reading your resume and saving verified facts to memory…'
                      : isDigestRunning
                        ? 'Reading Gmail and preparing your briefing…'
                        : 'Cross-checking Gmail and thinking…'}
                  </span>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Bottom Composer & Quick Action Strip */}
      <div className="shrink-0 bg-white border-t border-slate-200/80 px-3 sm:px-6 pt-2.5 pb-3">
        <div className="max-w-3xl mx-auto space-y-2">
          {/* Quick Command Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              disabled={isDigestRunning || isSending}
              onClick={onCheckFreshMail}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              Fresh Mail
            </button>
            <button
              type="button"
              disabled={isSending || isDigestRunning}
              onClick={() =>
                onSendMessage(
                  'Check unread and delayed important or recruiter emails I missed, cross-checked against Gmail.'
                )
              }
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5 text-blue-600" />
              Missed Mail
            </button>
            <button
              type="button"
              disabled={isSending || isDigestRunning}
              onClick={() =>
                onSendMessage(
                  'Mine my Naukri, Unstop, LinkedIn, Redrob, and recruiter job emails from the last 30 days. Extract every real job opening & hiring company, match each to my best resume, and tell me which ones to apply or reply to first.'
                )
              }
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              Naukri & Job Alerts
            </button>
            <button
              type="button"
              disabled={isSending || isDigestRunning}
              onClick={() =>
                onSendMessage(
                  'Search the web to find startups in Mumbai and India that raised Seed or Series A funding in the last 6 months and are hiring software/AI engineers, including founders, CTOs, or HR and their public/careers emails.'
                )
              }
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Briefcase className="w-3.5 h-3.5 text-emerald-600" />
              Funded Startups (6m)
            </button>
            <button
              type="button"
              disabled={isSending || isDigestRunning}
              onClick={() =>
                onSendMessage(
                  'Search the web to find startup founders, CTOs, engineering managers, or HR in Mumbai hiring software engineers, with their public contact/careers emails.'
                )
              }
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Briefcase className="w-3.5 h-3.5 text-slate-600" />
              Mumbai Founders
            </button>
            <button
              type="button"
              disabled={isUploadingResume}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5 text-slate-600" />
              Upload Resume
            </button>
            <button
              type="button"
              disabled={isSending || isDigestRunning}
              onClick={() =>
                onSendMessage('Find promotional or unimportant emails I can trash to save storage.')
              }
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-600" />
              Clean Storage
            </button>
            <button
              type="button"
              onClick={() => {
                onDraftInputChange(
                  'Write a cold outreach email to a recruiter using my saved resume and template. Recipient: '
                );
                inputRef.current?.focus();
              }}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600" />
              Recruiter Outreach
            </button>
          </div>

          {activeEmailContext && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50 text-xs text-blue-900">
              <span className="truncate">
                Focused email: <strong>{activeEmailContext.subject}</strong> ({activeEmailContext.from})
              </span>
              <button
                type="button"
                onClick={onClearEmailContext}
                aria-label="Clear focused email"
                className="p-1 rounded-md hover:bg-blue-100 text-blue-700 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2">
            <button
              type="button"
              disabled={isUploadingResume}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload resume (PDF, TXT, MD)"
              title="Upload resume (PDF, TXT, MD)"
              className="min-w-[46px] min-h-[46px] rounded-2xl bg-[#F6F7F9] border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300 transition-colors flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
            >
              {isUploadingResume ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
            </button>
            <textarea
              ref={inputRef}
              rows={1}
              value={draftInput}
              onChange={(e) => onDraftInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about any email, upload resume, find founders, or clean inbox…"
              className="flex-1 min-h-[46px] max-h-32 px-4 py-3 rounded-2xl bg-[#F6F7F9] border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 resize-none leading-snug"
            />
            <button
              type="submit"
              disabled={!draftInput.trim() || isSending}
              aria-label="Send message"
              className="min-w-[46px] min-h-[46px] rounded-2xl bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
