import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Clock,
  FileText,
  Inbox,
  Loader2,
  LogOut,
  MessageSquare,
  RefreshCw,
  Reply,
  SlidersHorizontal,
} from 'lucide-react';
import {
  clearAccessToken,
  db,
  googleSignIn,
  handleFirestoreError,
  initAuth,
  logout,
  OperationType,
} from './lib/firebase';
import {
  addSenderFilter,
  createChatMessage,
  createOutreachTemplate,
  DEFAULT_SETTINGS,
  deleteChatMessages,
  deleteOutreachTemplate,
  deleteSenderFilter,
  ensureUserBootstrap,
  recordLastDigestAt,
  resolveChatProposal,
  saveDigestReport,
  toggleSenderFilter,
  updateOutreachTemplate,
  updateUserSettings,
} from './lib/firestoreService';
import {
  AuthExpiredError,
  fetchEmailDetails,
  fetchInbox,
  modifyGmailMessage,
  runAiDigest,
  sendAiChat,
  sendGmailMessage,
  trashGmailMessages,
} from './lib/api';
import type {
  ChatMessageDoc,
  DigestReportDoc,
  EmailSummary,
  FilterAction,
  FilterMatchType,
  GmailFullMessage,
  GmailMessageItem,
  OutreachTemplate,
  SenderFilter,
  SuggestedFilterPayload,
  TemplateCategory,
  UserSettings,
} from './types/mail';
import { SignInScreen } from './components/SignInScreen';
import { ChatView } from './components/ChatView';
import { InboxView } from './components/InboxView';
import { TemplatesView } from './components/TemplatesView';
import { RulesSettingsView } from './components/RulesSettingsView';
import { ConfirmActionModal, type PendingConfirmAction } from './components/ConfirmActionModal';
import { EmailDetailSheet } from './components/EmailDetailSheet';

type ActiveTab = 'chat' | 'inbox' | 'templates' | 'rules';

function getMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof (ts as any)?.toMillis === 'function') {
    return (ts as any).toMillis();
  }
  return Date.now();
}

function isInQuietHours(settings: UserSettings): boolean {
  if (!settings.quietHoursEnabled) return false;
  const now = new Date();
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = settings.quietStart.split(':').map(Number);
  const [eh, em] = settings.quietEnd.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  return currentMin >= startMin || currentMin < endMin;
}

function formatNextDigest(lastDigestAt: string, intervalHours: number, nowMs: number): string {
  if (!lastDigestAt) return 'Ready now';
  const lastMs = Date.parse(lastDigestAt);
  if (Number.isNaN(lastMs)) return 'Ready now';
  const nextMs = lastMs + intervalHours * 60 * 60 * 1000;
  const diffMs = nextMs - nowMs;
  if (diffMs <= 60_000) return 'Due now';
  const totalMin = Math.ceil(diffMs / 60_000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs > 0) return `in ${hrs}h ${mins}m`;
  return `in ${mins}m`;
}

function cleanSenderName(from: string): string {
  const idx = from.indexOf('<');
  return idx > 0 ? from.slice(0, idx).replace(/"/g, '').trim() : from;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [settings, setSettings] = useState<UserSettings>({
    userId: '',
    ...DEFAULT_SETTINGS,
  });
  const [filters, setFilters] = useState<SenderFilter[]>([]);
  const [templates, setTemplates] = useState<OutreachTemplate[]>([]);
  const [messages, setMessages] = useState<ChatMessageDoc[]>([]);
  const [digests, setDigests] = useState<DigestReportDoc[]>([]);

  const [inboxEmails, setInboxEmails] = useState<GmailMessageItem[]>([]);
  const [isInboxLoading, setIsInboxLoading] = useState(false);

  const [draftInput, setDraftInput] = useState('');
  const [activeEmailContext, setActiveEmailContext] = useState<EmailSummary | null>(null);
  const [pendingSuggestedFilter, setPendingSuggestedFilter] =
    useState<SuggestedFilterPayload | null>(null);
  const [isChatSending, setIsChatSending] = useState(false);
  const [isDigestRunning, setIsDigestRunning] = useState(false);

  const [detailEmail, setDetailEmail] = useState<GmailFullMessage | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [isConfirmExecuting, setIsConfirmExecuting] = useState(false);

  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoDigestLockRef = useRef(false);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, accessToken) => {
        setUser(authedUser);
        setToken(accessToken);
        setAuthReady(true);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setToken(null);
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, []);

  // Bootstrap parent profile & default settings once signed in with verified token
  useEffect(() => {
    if (!user || !token) {
      setBootstrapped(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await ensureUserBootstrap(user);
        if (!cancelled) setBootstrapped(true);
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : 'Failed to initialize account.', 'error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, token, showToast]);

  const uid = user?.uid ?? null;

  // Firestore real-time subscriptions (strictly gated on authReady && bootstrapped && uid)
  useEffect(() => {
    if (!authReady || !bootstrapped || !uid) return;

    const settingsPath = `users/${uid}/settings/preferences`;
    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'settings', 'preferences'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as UserSettings);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, settingsPath)
    );

    const filtersPath = `users/${uid}/filters`;
    const unsubFilters = onSnapshot(
      query(collection(db, 'users', uid, 'filters'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SenderFilter, 'id'>) }))
          .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
        setFilters(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, filtersPath)
    );

    const templatesPath = `users/${uid}/templates`;
    const unsubTemplates = onSnapshot(
      query(collection(db, 'users', uid, 'templates'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OutreachTemplate, 'id'>) }))
          .sort((a, b) => getMillis(a.createdAt) - getMillis(b.createdAt));
        setTemplates(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, templatesPath)
    );

    const messagesPath = `users/${uid}/messages`;
    const unsubMessages = onSnapshot(
      query(collection(db, 'users', uid, 'messages'), where('userId', '==', uid), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessageDoc, 'id'>) }))
          .sort((a, b) => getMillis(a.createdAt) - getMillis(b.createdAt));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, messagesPath)
    );

    const digestsPath = `users/${uid}/digests`;
    const unsubDigests = onSnapshot(
      query(collection(db, 'users', uid, 'digests'), where('userId', '==', uid), limit(20)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DigestReportDoc, 'id'>) }))
          .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
        setDigests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, digestsPath)
    );

    return () => {
      unsubSettings();
      unsubFilters();
      unsubTemplates();
      unsubMessages();
      unsubDigests();
    };
  }, [authReady, bootstrapped, uid]);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof AuthExpiredError) {
        clearAccessToken();
        setToken(null);
        setAuthError(err.message);
        return;
      }
      showToast(err instanceof Error ? err.message : fallback, 'error');
    },
    [showToast]
  );

  const loadInbox = useCallback(
    async (customQuery = 'in:inbox') => {
      if (!token) return;
      setIsInboxLoading(true);
      try {
        const items = await fetchInbox(token, {
          maxResults: 25,
          query: customQuery,
          filters,
        });
        setInboxEmails(items);
      } catch (err) {
        handleApiError(err, 'Could not load Gmail inbox.');
      } finally {
        setIsInboxLoading(false);
      }
    },
    [token, filters, handleApiError]
  );

  // Sync Gmail inbox after initial bootstrap
  useEffect(() => {
    if (bootstrapped && token) {
      void loadInbox();
    }
  }, [bootstrapped, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRunDigest = useCallback(
    async (isAutomatic = false) => {
      if (!token || !uid || isDigestRunning) return;
      setIsDigestRunning(true);
      if (!isAutomatic) {
        setActiveTab('chat');
      }
      try {
        const result = await runAiDigest(token, {
          intervalHours: settings.digestIntervalHours,
          filters,
          suggestCleanup: settings.suggestCleanupInDigest,
          sendBriefStatusWhenQuiet: settings.sendBriefStatusWhenQuiet,
          lastDigestAt: settings.lastDigestAt,
        });

        await saveDigestReport(uid, {
          status: result.status,
          summary: result.summary,
          importantCount: result.importantCount,
          cleanupCount: result.cleanupCount,
          estimatedKbSaved: result.estimatedKbSaved,
        });

        const nowIso = new Date().toISOString();
        await recordLastDigestAt(uid, nowIso);

        // Post digest briefing directly into Chat timeline
        const shouldPostBrief =
          result.status === 'important' || settings.sendBriefStatusWhenQuiet || !isAutomatic;

        if (shouldPostBrief) {
          const headerLine =
            result.status === 'important'
              ? `**${result.headline}**\n\n`
              : `**${result.headline}**\n\n`;

          const statsLine = `\n\n_${result.importantCount} priority · ${result.cleanupCount} cleanup candidates (${result.estimatedKbSaved} KB)_`;

          // If cleanup candidates exist and cleanup suggestions are enabled, attach interactive cleanup proposal
          if (
            result.status === 'all_clear' &&
            result.cleanupEmails.length > 0 &&
            settings.suggestCleanupInDigest
          ) {
            await createChatMessage(uid, {
              role: 'digest',
              content: `${headerLine}${result.summary}${statsLine}`,
              actionKind: 'trash_emails',
              actionStatus: 'pending',
              relatedEmailIds: result.cleanupEmails.map((e) => e.id),
              relatedEmails: result.cleanupEmails,
            });
          } else {
            await createChatMessage(uid, {
              role: 'digest',
              content: `${headerLine}${result.summary}${statsLine}`,
              actionKind: result.importantEmails.length > 0 ? 'email_list' : 'none',
              actionStatus: 'none',
              relatedEmailIds: result.importantEmails.map((e) => e.id),
              relatedEmails: result.importantEmails,
            });

            if (result.cleanupEmails.length > 0 && settings.suggestCleanupInDigest) {
              await createChatMessage(uid, {
                role: 'assistant',
                content: `I also found **${result.cleanupEmails.length} low-priority email(s)** (${result.estimatedKbSaved} KB) you can safely move to Trash to free up storage.`,
                actionKind: 'trash_emails',
                actionStatus: 'pending',
                relatedEmailIds: result.cleanupEmails.map((e) => e.id),
                relatedEmails: result.cleanupEmails,
              });
            }
          }
        }

        // Real Browser Notification when enabled
        if (
          settings.browserNotifications &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          (result.status === 'important' || settings.sendBriefStatusWhenQuiet)
        ) {
          new Notification(`MailPulse: ${result.headline}`, {
            body:
              result.status === 'important'
                ? `${result.importantCount} important email(s) need your attention.`
                : 'All clear — nothing urgent arrived in your inbox.',
          });
        }

        // Refresh inbox categories
        void loadInbox();
      } catch (err) {
        handleApiError(err, 'Could not complete AI inbox digest.');
      } finally {
        setIsDigestRunning(false);
        autoDigestLockRef.current = false;
      }
    },
    [token, uid, isDigestRunning, settings, filters, handleApiError, loadInbox]
  );

  // Minute ticker + automatic scheduled 3-4h digest checker
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      if (!bootstrapped || !token || !uid || isDigestRunning || autoDigestLockRef.current) return;
      if (!settings.lastDigestAt) return;
      if (isInQuietHours(settings)) return;

      const lastMs = Date.parse(settings.lastDigestAt);
      if (Number.isNaN(lastMs)) return;
      const intervalMs = Math.max(1, settings.digestIntervalHours) * 60 * 60 * 1000;
      if (current - lastMs >= intervalMs) {
        autoDigestLockRef.current = true;
        void handleRunDigest(true);
      }
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [bootstrapped, token, uid, isDigestRunning, settings, handleRunDigest]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setBootstrapped(false);
    setInboxEmails([]);
    setMessages([]);
  };

  const handleSendMessage = async (text: string) => {
    if (!token || !uid || isChatSending) return;
    setDraftInput('');
    setIsChatSending(true);
    setPendingSuggestedFilter(null);

    const focusedId = activeEmailContext?.id || '';
    const focusedPrefix = activeEmailContext
      ? `[Re: "${activeEmailContext.subject}" from ${activeEmailContext.from}]\n${text}`
      : text;

    try {
      await createChatMessage(uid, {
        role: 'user',
        content: focusedPrefix,
      });

      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const aiRes = await sendAiChat(token, {
        message: focusedPrefix,
        history: historyPayload,
        filters,
        templates,
        userBio: settings.userBio,
        activeEmailId: focusedId,
      });

      setActiveEmailContext(null);

      await createChatMessage(uid, {
        role: 'assistant',
        content: aiRes.reply,
        actionKind: aiRes.actionKind,
        actionStatus:
          aiRes.actionKind === 'send_draft' || aiRes.actionKind === 'trash_emails'
            ? 'pending'
            : 'none',
        draftTo: aiRes.draft?.to ?? '',
        draftSubject: aiRes.draft?.subject ?? '',
        draftBody: aiRes.draft?.body ?? '',
        draftThreadId: aiRes.draft?.threadId ?? '',
        relatedEmailIds: aiRes.relatedEmails.map((e) => e.id),
        relatedEmails: aiRes.relatedEmails,
      });

      if (aiRes.suggestedFilter && aiRes.suggestedFilter.matchValue) {
        setPendingSuggestedFilter(aiRes.suggestedFilter);
      }
    } catch (err) {
      handleApiError(err, 'Failed to get AI response.');
    } finally {
      setIsChatSending(false);
    }
  };

  const handleOpenEmail = async (emailId: string) => {
    if (!token) return;
    setIsDetailLoading(true);
    setDetailEmail(null);
    try {
      const full = await fetchEmailDetails(token, emailId);
      setDetailEmail(full);
    } catch (err) {
      handleApiError(err, 'Failed to read full email.');
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleAskAiAboutEmail = (email: EmailSummary) => {
    setDetailEmail(null);
    setActiveEmailContext(email);
    setActiveTab('chat');
    setDraftInput('Explain this email and summarize the key points or deadlines.');
  };

  const handleReplyInChat = (email: EmailSummary) => {
    setDetailEmail(null);
    setActiveEmailContext(email);
    setActiveTab('chat');
    void handleSendMessage(
      `Read email ID ${email.id} ("${email.subject}" from ${email.from}) and draft a crisp, helpful reply for my approval.`
    );
  };

  const handleUseTemplateInChat = (template: OutreachTemplate) => {
    setActiveTab('chat');
    setDraftInput(
      `Use my "${template.title}" template to draft a personalized email. Recipient email & context: `
    );
  };

  // Explicit Confirmation Execution (Mandatory per Workspace Skill)
  const handleConfirmExecute = async () => {
    if (!pendingConfirm || !token || !uid) return;
    setIsConfirmExecuting(true);

    try {
      if (pendingConfirm.type === 'send_email') {
        await sendGmailMessage(token, {
          to: pendingConfirm.to,
          subject: pendingConfirm.subject,
          body: pendingConfirm.body,
          threadId: pendingConfirm.threadId,
          replyToMessageId: pendingConfirm.replyToMessageId,
        });

        if (pendingConfirm.messageId) {
          await resolveChatProposal(uid, pendingConfirm.messageId, {
            actionStatus: 'approved',
            draftTo: pendingConfirm.to,
            draftSubject: pendingConfirm.subject,
            draftBody: pendingConfirm.body,
          });
        }
        showToast(`Email sent to ${pendingConfirm.to}`);
      } else if (pendingConfirm.type === 'trash_emails') {
        const ids = pendingConfirm.emails.map((e) => e.id);
        const res = await trashGmailMessages(token, ids);

        if (pendingConfirm.messageId) {
          await resolveChatProposal(uid, pendingConfirm.messageId, {
            actionStatus: 'approved',
          });
        }

        setInboxEmails((prev) => prev.filter((e) => !res.trashedIds.includes(e.id)));
        if (detailEmail && res.trashedIds.includes(detailEmail.id)) {
          setDetailEmail(null);
        }
        showToast(
          `Moved ${res.trashedIds.length} email${res.trashedIds.length === 1 ? '' : 's'} to Gmail Trash`
        );
      } else if (pendingConfirm.type === 'archive_email') {
        await modifyGmailMessage(token, {
          messageId: pendingConfirm.email.id,
          removeLabelIds: ['INBOX'],
        });
        setInboxEmails((prev) => prev.filter((e) => e.id !== pendingConfirm.email.id));
        if (detailEmail?.id === pendingConfirm.email.id) {
          setDetailEmail(null);
        }
        showToast('Email archived');
      }

      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err, 'Could not complete Gmail action.');
    } finally {
      setIsConfirmExecuting(false);
    }
  };

  const handleDismissProposal = async (msgId: string) => {
    if (!uid) return;
    await resolveChatProposal(uid, msgId, { actionStatus: 'dismissed' });
    showToast('Proposal dismissed');
  };

  const handleClearChat = async () => {
    if (!uid || messages.length === 0) return;
    await deleteChatMessages(
      uid,
      messages.map((m) => m.id)
    );
    showToast('Chat history cleared');
  };

  const priorityRailEmails = useMemo(
    () =>
      inboxEmails
        .filter((e) => ['priority', 'recruiter', 'action_required'].includes(e.category))
        .slice(0, 8),
    [inboxEmails]
  );

  const nextDigestLabel = useMemo(
    () => formatNextDigest(settings.lastDigestAt, settings.digestIntervalHours, nowMs),
    [settings.lastDigestAt, settings.digestIntervalHours, nowMs]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!user || !token) {
    return (
      <SignInScreen
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        error={authError}
        reconnectMode={Boolean(user && !token)}
        userEmail={user?.email}
      />
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    {
      id: 'inbox',
      label: 'Inbox',
      icon: Inbox,
      count: priorityRailEmails.length > 0 ? priorityRailEmails.length : undefined,
    },
    { id: 'templates', label: 'Templates', icon: FileText },
    { id: 'rules', label: 'Rules', icon: SlidersHorizontal },
  ];

  return (
    <div className="h-[100dvh] w-full flex flex-col lg:flex-row bg-[#F6F7F9] overflow-hidden">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200/80 justify-between">
        <div className="p-5 space-y-6">
          <div className="px-2">
            <span className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              MailPulse
            </span>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.count !== undefined && (
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Scheduled Digest Summary Box */}
          <div className="p-4 rounded-2xl bg-[#F6F7F9] space-y-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-900">
                Every {settings.digestIntervalHours}h Briefing
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Next check: {nextDigestLabel}
              </p>
            </div>
            <button
              type="button"
              disabled={isDigestRunning}
              onClick={() => void handleRunDigest(false)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isDigestRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              Run Digest Now
            </button>
          </div>
        </div>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {user.displayName || 'Gmail Connected'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
            className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Top App Bar (52px <= 15% cap with bottom nav) */}
      <header className="lg:hidden h-[52px] shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 flex items-center justify-between gap-3 z-30">
        <span className="text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
          MailPulse
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isDigestRunning}
            onClick={() => void handleRunDigest(false)}
            className="min-h-[36px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {isDigestRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Clock className="w-3.5 h-3.5" />
            )}
            Digest
          </button>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="min-w-[40px] min-h-[40px] rounded-lg text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          {activeTab === 'chat' && (
            <ChatView
              messages={messages}
              isSending={isChatSending}
              isDigestRunning={isDigestRunning}
              draftInput={draftInput}
              onDraftInputChange={setDraftInput}
              activeEmailContext={activeEmailContext}
              onClearEmailContext={() => setActiveEmailContext(null)}
              pendingSuggestedFilter={pendingSuggestedFilter}
              onAcceptSuggestedFilter={async (rule) => {
                if (!uid) return;
                await addSenderFilter(uid, rule);
                setPendingSuggestedFilter(null);
                showToast(`Saved rule "${rule.label}"`);
              }}
              onDismissSuggestedFilter={() => setPendingSuggestedFilter(null)}
              onSendMessage={(text) => void handleSendMessage(text)}
              onRunDigest={() => void handleRunDigest(false)}
              onReviewSendDraft={(msgId, to, subject, body, threadId) =>
                setPendingConfirm({
                  type: 'send_email',
                  messageId: msgId,
                  to,
                  subject,
                  body,
                  threadId,
                })
              }
              onReviewTrashCleanup={(msgId, emails) =>
                setPendingConfirm({
                  type: 'trash_emails',
                  messageId: msgId,
                  emails,
                })
              }
              onDismissProposal={(msgId) => void handleDismissProposal(msgId)}
              onOpenEmail={(id) => void handleOpenEmail(id)}
              onQuickReplyEmail={handleReplyInChat}
              digestIntervalHours={settings.digestIntervalHours}
              nextDigestLabel={nextDigestLabel}
              onClearChat={() => void handleClearChat()}
            />
          )}

          {activeTab === 'inbox' && (
            <InboxView
              emails={inboxEmails}
              isLoading={isInboxLoading}
              onRefresh={(q) => void loadInbox(q)}
              onOpenEmail={(id) => void handleOpenEmail(id)}
              onAskAiAboutEmail={handleAskAiAboutEmail}
              onReplyInChat={handleReplyInChat}
              onRequestTrashEmails={(emails) =>
                setPendingConfirm({ type: 'trash_emails', emails })
              }
            />
          )}

          {activeTab === 'templates' && (
            <TemplatesView
              templates={templates}
              onCreateTemplate={async (input: {
                title: string;
                category: TemplateCategory;
                subject: string;
                body: string;
              }) => {
                if (!uid) return;
                await createOutreachTemplate(uid, input);
                showToast('Template saved');
              }}
              onUpdateTemplate={async (id, input) => {
                if (!uid) return;
                await updateOutreachTemplate(uid, id, input);
                showToast('Template updated');
              }}
              onDeleteTemplate={async (id) => {
                if (!uid) return;
                await deleteOutreachTemplate(uid, id);
                showToast('Template removed');
              }}
              onUseInChat={handleUseTemplateInChat}
            />
          )}

          {activeTab === 'rules' && (
            <RulesSettingsView
              settings={settings}
              filters={filters}
              digests={digests}
              onSaveSettings={async (updates) => {
                if (!uid) return;
                await updateUserSettings(uid, updates);
              }}
              onAddFilter={async (input: {
                label: string;
                matchType: FilterMatchType;
                matchValue: string;
                action: FilterAction;
              }) => {
                if (!uid) return;
                await addSenderFilter(uid, input);
                void loadInbox();
              }}
              onToggleFilter={async (id, active) => {
                if (!uid) return;
                await toggleSenderFilter(uid, id, active);
              }}
              onDeleteFilter={async (id) => {
                if (!uid) return;
                await deleteSenderFilter(uid, id);
              }}
              onRunDigestNow={() => void handleRunDigest(false)}
              isDigestRunning={isDigestRunning}
            />
          )}
        </div>

        {/* Desktop Right Context Rail: Priority & Recruiter Live Feed alongside Chat */}
        {activeTab === 'chat' && (
          <aside className="hidden xl:flex xl:flex-col w-84 shrink-0 bg-white border-l border-slate-200/80 min-h-0">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Priority & Recruiters</h3>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {priorityRailEmails.length} flagged in Gmail
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadInbox()}
                disabled={isInboxLoading}
                aria-label="Refresh priority mail"
                className="min-w-[36px] min-h-[36px] rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isInboxLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {isInboxLoading && inboxEmails.length === 0 ? (
                <div className="py-12 flex items-center justify-center text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                </div>
              ) : priorityRailEmails.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 leading-relaxed">
                  No urgent or recruiter threads flagged right now. Add priority senders in Rules or ask MailPulse in chat.
                </div>
              ) : (
                priorityRailEmails.map((email) => (
                  <div key={email.id} className="p-4 hover:bg-slate-50/70 transition-colors space-y-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenEmail(email.id)}
                      className="w-full text-left cursor-pointer group"
                    >
                      <p className="text-xs font-semibold text-blue-700 capitalize">
                        {email.category.replace('_', ' ')}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 line-clamp-1 mt-0.5 group-hover:text-blue-600 transition-colors">
                        {email.subject}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {cleanSenderName(email.from)}
                      </p>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAskAiAboutEmail(email)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#F6F7F9] hover:bg-slate-200/70 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        Explain
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReplyInChat(email)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#F6F7F9] hover:bg-blue-50 text-[11px] font-semibold text-blue-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Reply className="w-3 h-3" />
                        Reply
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (60px thumb zone) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 grid grid-cols-4 h-[60px] pb-safe z-30"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-semibold tracking-tight leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Full Email Reader Bottom Sheet / Drawer */}
      <EmailDetailSheet
        email={detailEmail}
        isLoading={isDetailLoading}
        onClose={() => {
          setDetailEmail(null);
          setIsDetailLoading(false);
        }}
        onAskAi={handleAskAiAboutEmail}
        onDraftReply={handleReplyInChat}
        onRequestArchive={(email) => setPendingConfirm({ type: 'archive_email', email })}
        onRequestTrash={(email) => setPendingConfirm({ type: 'trash_emails', emails: [email] })}
      />

      {/* Mandatory Explicit Confirmation Dialog for Gmail Send / Trash / Archive */}
      <ConfirmActionModal
        action={pendingConfirm}
        isExecuting={isConfirmExecuting}
        onConfirm={() => void handleConfirmExecute()}
        onCancel={() => setPendingConfirm(null)}
      />

      {/* Non-intrusive Toast Banner */}
      {toast && (
        <div className="fixed top-16 lg:top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-md text-xs font-semibold text-white bg-slate-900 max-w-[90vw] truncate">
          <span className={toast.tone === 'error' ? 'text-red-300' : 'text-white'}>
            {toast.text}
          </span>
        </div>
      )}
    </div>
  );
}
