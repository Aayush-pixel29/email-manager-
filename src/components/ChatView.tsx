import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Mail,
  Plus,
  Reply,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChatMessageDoc,
  EmailSummary,
  SuggestedFilterPayload,
} from '../types/mail';

interface DraftProposalCardProps {
  message: ChatMessageDoc;
  onReviewSend: (msgId: string, to: string, subject: string, body: string, threadId: string) => void;
  onDismiss: (msgId: string) => void;
}

const DraftProposalCard: React.FC<DraftProposalCardProps> = ({
  message,
  onReviewSend,
  onDismiss,
}) => {
  const [to, setTo] = useState(message.draftTo);
  const [subject, setSubject] = useState(message.draftSubject);
  const [body, setBody] = useState(message.draftBody);
  const isPending = message.actionStatus === 'pending';

  useEffect(() => {
    setTo(message.draftTo);
    setSubject(message.draftSubject);
    setBody(message.draftBody);
  }, [message.draftTo, message.draftSubject, message.draftBody]);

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
      </div>

      {isPending && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onDismiss(message.id)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            Dismiss
          </button>
          <button
            type="button"
            disabled={!to.trim() || !subject.trim() || !body.trim()}
            onClick={() => onReviewSend(message.id, to.trim(), subject.trim(), body.trim(), message.draftThreadId)}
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
  const isPending = message.actionStatus === 'pending';

  useEffect(() => {
    setSelectedIds(message.relatedEmails.map((e) => e.id));
  }, [message.relatedEmails]);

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
            onClick={() => onDismiss(message.id)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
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

interface ChatViewProps {
  messages: ChatMessageDoc[];
  isSending: boolean;
  isDigestRunning: boolean;
  draftInput: string;
  onDraftInputChange: (val: string) => void;
  activeEmailContext: EmailSummary | null;
  onClearEmailContext: () => void;
  pendingSuggestedFilter: SuggestedFilterPayload | null;
  onAcceptSuggestedFilter: (rule: SuggestedFilterPayload) => void;
  onDismissSuggestedFilter: () => void;
  onSendMessage: (text: string) => void;
  onRunDigest: () => void;
  onReviewSendDraft: (
    msgId: string,
    to: string,
    subject: string,
    body: string,
    threadId: string
  ) => void;
  onReviewTrashCleanup: (msgId: string, emails: EmailSummary[]) => void;
  onDismissProposal: (msgId: string) => void;
  onOpenEmail: (emailId: string) => void;
  onQuickReplyEmail: (email: EmailSummary) => void;
  digestIntervalHours: number;
  nextDigestLabel: string;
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
  draftInput,
  onDraftInputChange,
  activeEmailContext,
  onClearEmailContext,
  pendingSuggestedFilter,
  onAcceptSuggestedFilter,
  onDismissSuggestedFilter,
  onSendMessage,
  onRunDigest,
  onReviewSendDraft,
  onReviewTrashCleanup,
  onDismissProposal,
  onOpenEmail,
  onQuickReplyEmail,
  digestIntervalHours,
  nextDigestLabel,
  onClearChat,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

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
      label: `Run ${digestIntervalHours}h Digest`,
      detail: 'Summarize urgent mail or send an all-clear status',
      action: () => onRunDigest(),
    },
    {
      label: 'Find important & recruiter mail',
      detail: 'Separate high-priority threads needing replies',
      action: () =>
        onSendMessage(
          'Read my recent inbox, separate important and recruiter emails from low-priority mail, and tell me which ones need a reply.'
        ),
    },
    {
      label: 'Clean up storage clutter',
      detail: 'Find promotional & newsletter mail safe to trash',
      action: () =>
        onSendMessage(
          'Scan my recent emails for promotional newsletters or unimportant clutter I can move to Trash to free storage.'
        ),
    },
    {
      label: 'Draft a recruiter cold email',
      detail: 'Write a personalized outreach email from my templates',
      action: () =>
        onDraftInputChange(
          'Write a cold email to a recruiter at [Company] for a [Role] position using my recruiter template. Their email is '
        ),
    },
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F6F7F9]">
      {/* Subtle Desktop Chat Sub-bar */}
      <div className="hidden lg:flex items-center justify-between px-6 py-3 bg-white border-b border-slate-200/80 shrink-0">
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="text-sm font-semibold text-slate-900">AI Mail Assistant</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">Every {digestIntervalHours}h digest</span>
          <span aria-hidden="true">·</span>
          <span>Next check {nextDigestLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRunDigest}
            disabled={isDigestRunning || isSending}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {isDigestRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Clock className="w-3.5 h-3.5" />
            )}
            Run Digest Now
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
                Ask about any email, run your {digestIntervalHours}-hour briefing, draft replies or recruiter cold emails, or free up Gmail storage—I always ask before sending or trashing anything.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {starterPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="text-left p-4 rounded-2xl bg-white border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/30 transition-colors space-y-1 cursor-pointer min-h-[72px]"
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
                        {isDigest ? `Scheduled ${digestIntervalHours}h Briefing` : 'MailPulse'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                    </div>

                    <div className="chat-prose break-words">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>

                    {/* Interactive Draft Proposal */}
                    {msg.actionKind === 'send_draft' && (
                      <DraftProposalCard
                        message={msg}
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

            {(isSending || isDigestRunning) && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-white border border-slate-200 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>
                    {isDigestRunning
                      ? 'Reading Gmail and preparing your briefing…'
                      : 'Checking Gmail and thinking…'}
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
              onClick={onRunDigest}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              {digestIntervalHours}h Digest
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={() => onSendMessage('What are my most important unread emails right now?')}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5 text-blue-600" />
              Important Mail
            </button>
            <button
              type="button"
              disabled={isSending}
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
                  'Write a cold outreach email to a recruiter using my saved template. Recipient: '
                );
                inputRef.current?.focus();
              }}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600" />
              Recruiter Outreach
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={() => onSendMessage('Check if I got any recruiter or interview emails recently.')}
              className="min-h-[34px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-slate-600" />
              Recruiter Check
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
            <textarea
              ref={inputRef}
              rows={1}
              value={draftInput}
              onChange={(e) => onDraftInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about any email, write a reply, or clean your inbox…"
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
