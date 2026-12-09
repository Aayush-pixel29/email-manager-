import React from 'react';
import { AlertTriangle, Archive, Paperclip, Send, Trash2, X } from 'lucide-react';
import type { EmailAttachment, EmailSummary } from '../types/mail';

export type PendingConfirmAction =
  | {
      type: 'send_email';
      messageId?: string;
      to: string;
      subject: string;
      body: string;
      threadId?: string;
      replyToMessageId?: string;
      attachment?: EmailAttachment;
    }
  | {
      type: 'trash_emails';
      messageId?: string;
      emails: EmailSummary[];
    }
  | {
      type: 'archive_email';
      email: EmailSummary;
    };

interface ConfirmActionModalProps {
  action: PendingConfirmAction | null;
  isExecuting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  action,
  isExecuting,
  onConfirm,
  onCancel,
}) => {
  if (!action) return null;

  const totalKb =
    action.type === 'trash_emails'
      ? Math.round(action.emails.reduce((sum, e) => sum + Math.max(1024, e.sizeEstimate), 0) / 1024)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            {action.type === 'send_email' && <Send className="w-5 h-5 text-blue-600 shrink-0" />}
            {action.type === 'trash_emails' && <Trash2 className="w-5 h-5 text-red-600 shrink-0" />}
            {action.type === 'archive_email' && <Archive className="w-5 h-5 text-slate-700 shrink-0" />}
            <h2 className="text-base font-bold text-slate-900 truncate">
              {action.type === 'send_email' && 'Confirm Send Email'}
              {action.type === 'trash_emails' &&
                `Move ${action.emails.length} Email${action.emails.length === 1 ? '' : 's'} to Trash?`}
              {action.type === 'archive_email' && 'Archive Email?'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isExecuting}
            aria-label="Cancel"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          {action.type === 'send_email' && (
            <>
              <p className="text-slate-600">
                This email will be sent directly from your Gmail account. Please verify the recipient and message below.
              </p>
              <div className="rounded-xl bg-[#F6F7F9] p-4 space-y-2.5">
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="font-semibold text-slate-500 w-14 shrink-0">To</span>
                  <span className="text-slate-900 font-medium break-all">{action.to}</span>
                </div>
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="font-semibold text-slate-500 w-14 shrink-0">Subject</span>
                  <span className="text-slate-900 font-medium">{action.subject}</span>
                </div>
                {action.attachment && (
                  <div className="flex items-center gap-2 text-xs pt-1">
                    <span className="font-semibold text-slate-500 w-14 shrink-0">Attach</span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-medium">
                      <Paperclip className="w-3 h-3 shrink-0" />
                      {action.attachment.fileName}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200/80 whitespace-pre-wrap text-slate-800 text-sm leading-relaxed max-h-56 overflow-y-auto">
                  {action.body}
                </div>
              </div>
            </>
          )}

          {action.type === 'trash_emails' && (
            <>
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 text-amber-900 text-xs leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Selected messages will be moved to your Gmail Trash (recover within 30 days in Gmail). Estimated storage freed:{' '}
                  <strong className="font-mono tabular-nums">{totalKb} KB</strong>.
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto rounded-xl border border-slate-200">
                {action.emails.map((email) => (
                  <div key={email.id} className="px-3.5 py-2.5">
                    <p className="text-sm font-medium text-slate-900 truncate">{email.subject}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {email.from} · <span className="font-mono tabular-nums">{Math.max(1, Math.round(email.sizeEstimate / 1024))} KB</span>
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          {action.type === 'archive_email' && (
            <>
              <p className="text-slate-600">
                Remove this email from your Inbox? It will remain searchable under All Mail in Gmail.
              </p>
              <div className="rounded-xl bg-[#F6F7F9] p-3.5">
                <p className="text-sm font-semibold text-slate-900">{action.email.subject}</p>
                <p className="text-xs text-slate-500 mt-1">{action.email.from}</p>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-end gap-3 pb-safe bg-white">
          <button
            type="button"
            onClick={onCancel}
            disabled={isExecuting}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isExecuting}
            className={`min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              action.type === 'trash_emails'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {isExecuting
              ? 'Working…'
              : action.type === 'send_email'
                ? 'Confirm & Send'
                : action.type === 'trash_emails'
                  ? `Move ${action.emails.length} to Trash`
                  : 'Archive Email'}
          </button>
        </div>
      </div>
    </div>
  );
};
