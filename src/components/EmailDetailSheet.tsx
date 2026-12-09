import React from 'react';
import { Archive, Loader2, MessageSquare, Reply, Trash2, X } from 'lucide-react';
import type { EmailSummary, GmailFullMessage } from '../types/mail';

interface EmailDetailSheetProps {
  email: GmailFullMessage | null;
  isLoading: boolean;
  onClose: () => void;
  onAskAi: (email: EmailSummary) => void;
  onDraftReply: (email: EmailSummary) => void;
  onRequestArchive: (email: EmailSummary) => void;
  onRequestTrash: (email: EmailSummary) => void;
}

export const EmailDetailSheet: React.FC<EmailDetailSheetProps> = ({
  email,
  isLoading,
  onClose,
  onAskAi,
  onDraftReply,
  onRequestArchive,
  onRequestTrash,
}) => {
  if (!email && !isLoading) return null;

  const toSummary = (m: GmailFullMessage): EmailSummary => ({
    id: m.id,
    threadId: m.threadId,
    from: m.from,
    subject: m.subject,
    snippet: m.snippet,
    date: m.date,
    sizeEstimate: m.sizeEstimate,
    category: m.category,
  });

  return (
    <div
      className="fixed inset-0 z-40 flex items-end lg:items-stretch lg:justify-end bg-slate-950/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full lg:max-w-xl bg-white rounded-t-3xl lg:rounded-none lg:rounded-l-2xl border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[90vh] lg:max-h-screen h-full">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 lg:hidden" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-500">Email Thread</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close email"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isLoading || !email ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span className="text-sm">Loading full email from Gmail…</span>
            </div>
          ) : (
            <>
              <div className="space-y-2 pb-4 border-b border-slate-100">
                <h2 className="text-lg font-bold text-slate-900 leading-snug">{email.subject}</h2>
                <div className="text-xs text-slate-500 space-y-1">
                  <p className="text-slate-800 font-medium break-words">{email.from}</p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{email.date || 'Recent'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {Math.max(1, Math.round(email.sizeEstimate / 1024))} KB
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{email.category.replace('_', ' ')}</span>
                  </p>
                </div>
              </div>

              <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                {email.body || email.snippet}
              </div>
            </>
          )}
        </div>

        {email && !isLoading && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-white pb-safe flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDraftReply(toSummary(email))}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Reply className="w-4 h-4" />
              Reply via AI
            </button>
            <button
              type="button"
              onClick={() => onAskAi(toSummary(email))}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              Ask AI
            </button>
            <button
              type="button"
              onClick={() => onRequestArchive(toSummary(email))}
              aria-label="Archive email"
              title="Archive email"
              className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Archive className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onRequestTrash(toSummary(email))}
              aria-label="Move to Trash"
              title="Move to Trash"
              className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
