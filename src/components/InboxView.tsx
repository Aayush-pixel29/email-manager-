import React, { useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  MessageSquare,
  RefreshCw,
  Reply,
  Search,
  Trash2,
} from 'lucide-react';
import type { EmailCategory, EmailSummary, GmailMessageItem } from '../types/mail';

interface InboxViewProps {
  emails: GmailMessageItem[];
  isLoading: boolean;
  onRefresh: (query?: string) => void;
  onOpenEmail: (emailId: string) => void;
  onAskAiAboutEmail: (email: EmailSummary) => void;
  onReplyInChat: (email: EmailSummary) => void;
  onRequestTrashEmails: (emails: EmailSummary[]) => void;
}

type InboxFilter = 'all' | 'important' | 'recruiter' | 'cleanup';

function formatShortDate(raw: string): string {
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 12);
  const now = new Date();
  if (parsed.toDateString() === now.toDateString()) {
    return parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return parsed.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function cleanSenderName(from: string): string {
  const angleIdx = from.indexOf('<');
  if (angleIdx > 0) {
    return from.slice(0, angleIdx).replace(/"/g, '').trim();
  }
  return from.trim();
}

function categoryLabel(cat: EmailCategory): string {
  switch (cat) {
    case 'priority':
      return 'Priority';
    case 'recruiter':
      return 'Recruiter';
    case 'action_required':
      return 'Action Needed';
    case 'cleanup':
      return 'Cleanup';
    default:
      return 'Update';
  }
}

export const InboxView: React.FC<InboxViewProps> = ({
  emails,
  isLoading,
  onRefresh,
  onOpenEmail,
  onAskAiAboutEmail,
  onReplyInChat,
  onRequestTrashEmails,
}) => {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    return emails.filter((m) => {
      if (filter === 'important' && !['priority', 'action_required', 'recruiter'].includes(m.category)) {
        return false;
      }
      if (filter === 'recruiter' && m.category !== 'recruiter') {
        return false;
      }
      if (filter === 'cleanup' && m.category !== 'cleanup') {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          m.subject.toLowerCase().includes(q) ||
          m.from.toLowerCase().includes(q) ||
          m.snippet.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [emails, filter, searchQuery]);

  const cleanupCandidates = useMemo(
    () => emails.filter((e) => e.category === 'cleanup'),
    [emails]
  );

  const cleanupKb = useMemo(
    () =>
      Math.round(
        cleanupCandidates.reduce((sum, e) => sum + Math.max(1024, e.sizeEstimate), 0) / 1024
      ),
    [cleanupCandidates]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toSummary = (m: GmailMessageItem): EmailSummary => ({
    id: m.id,
    threadId: m.threadId,
    from: m.from,
    subject: m.subject,
    snippet: m.snippet,
    date: m.date,
    sizeEstimate: m.sizeEstimate,
    category: m.category,
  });

  const selectedEmails = emails.filter((m) => selectedIds.includes(m.id)).map(toSummary);

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F6F7F9]">
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-4 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Smart Inbox</h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {emails.length} loaded · {cleanupCandidates.length} cleanup candidates ({cleanupKb} KB)
            </p>
          </div>
          <div className="flex items-center gap-2">
            {selectedEmails.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onRequestTrashEmails(selectedEmails);
                  setSelectedIds([]);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Trash ({selectedEmails.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => onRefresh(searchQuery.trim() ? searchQuery.trim() : 'in:inbox')}
              disabled={isLoading}
              aria-label="Refresh Gmail"
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by sender, subject, or keyword…"
              className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-[#F6F7F9] border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            {(
              [
                ['all', 'All'],
                ['important', 'Important'],
                ['recruiter', 'Recruiters'],
                ['cleanup', 'Cleanup'],
              ] as Array<[InboxFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filter === 'cleanup' && cleanupCandidates.length > 0 && (
          <div className="flex items-center justify-between gap-3 pt-1 text-xs">
            <span className="text-slate-600">
              Free <strong className="font-mono tabular-nums">{cleanupKb} KB</strong> by moving low-priority clutter to Trash.
            </span>
            <button
              type="button"
              onClick={() => onRequestTrashEmails(cleanupCandidates.map(toSummary))}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-50 text-red-700 font-semibold hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Review & Trash All ({cleanupCandidates.length})
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
        {isLoading && emails.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            <span className="text-sm">Syncing your Gmail inbox…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2 max-w-sm mx-auto">
            <p className="text-sm font-semibold text-slate-900">No matching emails</p>
            <p className="text-xs text-slate-500">
              Try switching filters or tapping Sync to pull the latest messages from Gmail.
            </p>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200/90 divide-y divide-slate-100 overflow-hidden">
            {filtered.map((email) => {
              const checked = selectedIds.includes(email.id);
              const sizeKb = Math.max(1, Math.round(email.sizeEstimate / 1024));
              return (
                <div
                  key={email.id}
                  className="flex items-start gap-3 px-4 py-3.5 hover:bg-slate-50/70 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => toggleSelect(email.id)}
                    aria-label={`Select ${email.subject}`}
                    className={`mt-1 min-w-[22px] h-[22px] rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      checked
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenEmail(email.id)}
                    className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-sm truncate ${
                          email.isUnread ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                        }`}
                      >
                        {cleanSenderName(email.from)}
                      </span>
                      <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                        {formatShortDate(email.date)}
                      </span>
                    </div>
                    <p
                      className={`text-sm truncate ${
                        email.isUnread ? 'font-semibold text-slate-900' : 'text-slate-800'
                      }`}
                    >
                      {email.subject}
                    </p>
                    <p className="text-xs text-slate-500 line-clamp-1">{email.snippet}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 pt-0.5">
                      <span
                        className={
                          email.category === 'priority' || email.category === 'recruiter'
                            ? 'font-semibold text-blue-700'
                            : email.category === 'cleanup'
                              ? 'font-medium text-amber-700'
                              : 'text-slate-500'
                        }
                      >
                        {categoryLabel(email.category)}
                      </span>
                      {email.matchedFilterLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Rule: {email.matchedFilterLabel}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{sizeKb} KB</span>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onAskAiAboutEmail(toSummary(email))}
                      aria-label="Ask AI about this email"
                      title="Ask AI"
                      className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:text-blue-600 hover:bg-blue-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onReplyInChat(toSummary(email))}
                      aria-label="Draft reply in chat"
                      title="Draft reply"
                      className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:text-blue-600 hover:bg-blue-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Reply className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
