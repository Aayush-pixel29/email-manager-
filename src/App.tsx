import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Award,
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
  googleSignInRedirect,
  handleFirestoreError,
  initAuth,
  logout,
  OperationType,
} from './lib/firebase';
import {
  addSenderFilter,
  addUserMemory,
  createChatMessage,
  createOutreachTemplate,
  DEFAULT_SETTINGS,
  deleteChatMessages,
  deleteOutreachTemplate,
  deleteSenderFilter,
  deleteUserMemory,
  ensureUserBootstrap,
  listLocalMemories,
  recordLastDigestAt,
  resolveChatProposal,
  saveDigestReport,
  STARTER_TEMPLATES,
  toggleSenderFilter,
  toggleUserMemory,
  updateOutreachTemplate,
  updateUserSettings,
} from './lib/firestoreService';
import {
  AuthExpiredError,
  fetchEmailDetails,
  fetchInbox,
  modifyGmailMessage,
  parseResumeDocument,
  runFreshMailCheck,
  sendAiChat,
  sendGmailMessage,
  trashGmailMessages,
} from './lib/api';
import {
  getAiQuotaSnapshot,
  resetAiQuotaToday,
  subscribeAiQuota,
} from './lib/quotaTracker';
import {
  deleteStoredResume,
  findMatchingResume,
  listStoredResumes,
  saveStoredResume,
} from './lib/resumeStore';
import { inferHeuristicCategory } from './lib/gmailClient';
import { extractGithubUsername, fetchGithubRepos } from './lib/githubClient';
import type {
  AiQuotaSnapshot,
  CandidateContactProfile,
  ChatMessageDoc,
  ContactLead,
  DigestReportDoc,
  EmailCategory,
  EmailSummary,
  FilterAction,
  FilterMatchType,
  GithubRepoItem,
  GmailFullMessage,
  GmailMessageItem,
  MemoryKind,
  OutreachTemplate,
  SenderFilter,
  StoredResume,
  SuggestedFilterPayload,
  SuggestedMemoryPayload,
  TemplateCategory,
  UserMemoryDoc,
  UserSettings,
} from './types/mail';
import { SignInScreen } from './components/SignInScreen';
import { ChatView } from './components/ChatView';
import { InboxView } from './components/InboxView';
import { ResumesView } from './components/ResumesView';
import { TemplatesView } from './components/TemplatesView';
import { RulesSettingsView } from './components/RulesSettingsView';
import { ConfirmActionModal, type PendingConfirmAction } from './components/ConfirmActionModal';
import { EmailDetailSheet } from './components/EmailDetailSheet';

type ActiveTab = 'chat' | 'inbox' | 'resumes' | 'templates' | 'rules';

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

function formatLastChecked(lastDigestAt: string, nowMs: number): string {
  if (!lastDigestAt) return 'Not checked yet';
  const lastMs = Date.parse(lastDigestAt);
  if (Number.isNaN(lastMs)) return 'Not checked yet';
  const diffMin = Math.max(0, Math.floor((nowMs - lastMs) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs < 24) return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
  return new Date(lastMs).toLocaleDateString([], { month: 'short', day: 'numeric' });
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
  const [memories, setMemories] = useState<UserMemoryDoc[]>([]);
  const [memorySyncMode, setMemorySyncMode] = useState<'cloud' | 'local'>('cloud');
  const [storedResumes, setStoredResumes] = useState<StoredResume[]>([]);
  const [githubRepos, setGithubRepos] = useState<GithubRepoItem[]>([]);
  const [isSyncingGithub, setIsSyncingGithub] = useState(false);
  const [contactProfile, setContactProfile] = useState<CandidateContactProfile>({
    fullName: '',
    phone: '',
    email: '',
    portfolioUrl: '',
    githubUrl: '',
    githubUsername: '',
    linkedinUrl: '',
    currentStatus: '',
  });
  const [quota, setQuota] = useState<AiQuotaSnapshot>(() => getAiQuotaSnapshot());
  const [urgentAlert, setUrgentAlert] = useState<{ count: number; topSubject: string } | null>(null);

  const [inboxEmails, setInboxEmails] = useState<GmailMessageItem[]>([]);
  const [isInboxLoading, setIsInboxLoading] = useState(false);

  const [draftInput, setDraftInput] = useState('');
  const [activeEmailContext, setActiveEmailContext] = useState<EmailSummary | null>(null);
  const [pendingSuggestedFilter, setPendingSuggestedFilter] =
    useState<SuggestedFilterPayload | null>(null);
  const [pendingSuggestedMemories, setPendingSuggestedMemories] = useState<
    SuggestedMemoryPayload[]
  >([]);
  const [contactLeadsByMessage, setContactLeadsByMessage] = useState<Record<string, ContactLead[]>>({});
  const [draftReplyIdsByMessage, setDraftReplyIdsByMessage] = useState<Record<string, string>>({});
  const [draftResumeIdByMessage, setDraftResumeIdByMessage] = useState<Record<string, string>>({});
  const [isChatSending, setIsChatSending] = useState(false);
  const [isDigestRunning, setIsDigestRunning] = useState(false);
  const [isUploadingResume, setIsUploadingResume] = useState(false);

  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState(() =>
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any)?.standalone === true)
  );

  const [detailEmail, setDetailEmail] = useState<GmailFullMessage | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [isConfirmExecuting, setIsConfirmExecuting] = useState(false);

  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seenUrgentIdsRef = useRef<Set<string>>(new Set());
  const initialUrgentSeededRef = useRef(false);
  const aiCategoryMapRef = useRef<Record<string, EmailCategory>>({});
  const settingsRef = useRef(settings);
  const filtersRef = useRef(filters);
  settingsRef.current = settings;
  filtersRef.current = filters;

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    setTimeout(
      () => {
        setToast((prev) => (prev?.text === text ? null : prev));
      },
      tone === 'error' ? 8000 : 3600
    );
  }, []);

  // Live AI Quota listener
  useEffect(() => {
    return subscribeAiQuota(setQuota);
  }, []);

  // PWA install prompt listener
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsPwaInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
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

  // Load named resumes, GitHub repos, contact card & persisted chat metadata maps
  useEffect(() => {
    if (!uid) {
      setStoredResumes([]);
      setGithubRepos([]);
      setContactLeadsByMessage({});
      setDraftReplyIdsByMessage({});
      setDraftResumeIdByMessage({});
      return;
    }
    void listStoredResumes(uid).then(setStoredResumes);
    try {
      const savedRepos = window.localStorage.getItem(`mailpulse_github_repos_${uid}`);
      if (savedRepos) setGithubRepos(JSON.parse(savedRepos));
      const savedProfile = window.localStorage.getItem(`mailpulse_contact_profile_${uid}`);
      if (savedProfile) {
        setContactProfile((prev) => ({ ...prev, ...JSON.parse(savedProfile) }));
      } else if (user) {
        setContactProfile((prev) => ({
          ...prev,
          fullName: prev.fullName || user.displayName || '',
          email: prev.email || user.email || '',
        }));
      }
      const savedMeta = window.localStorage.getItem(`mailpulse_chat_meta_${uid}`);
      if (savedMeta) {
        const parsed = JSON.parse(savedMeta);
        if (parsed.leads) setContactLeadsByMessage(parsed.leads);
        if (parsed.replies) setDraftReplyIdsByMessage(parsed.replies);
        if (parsed.resumes) setDraftResumeIdByMessage(parsed.resumes);
      }
    } catch {
      // Ignore corrupt cache
    }
  }, [uid, user]);

  useEffect(() => {
    if (!uid) return;
    const trimRecord = <T,>(rec: Record<string, T>): Record<string, T> => {
      const entries = Object.entries(rec).slice(-25);
      return Object.fromEntries(entries);
    };
    try {
      window.localStorage.setItem(
        `mailpulse_chat_meta_${uid}`,
        JSON.stringify({
          leads: trimRecord(contactLeadsByMessage),
          replies: trimRecord(draftReplyIdsByMessage),
          resumes: trimRecord(draftResumeIdByMessage),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [uid, contactLeadsByMessage, draftReplyIdsByMessage, draftResumeIdByMessage]);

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
      query(collection(db, 'users', uid, 'messages'), where('userId', '==', uid), limit(500)),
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

    const unsubMemories = onSnapshot(
      query(collection(db, 'users', uid, 'memories'), where('userId', '==', uid), limit(60)),
      (snap) => {
        const cloudList = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UserMemoryDoc, 'id'>),
        }));
        const localList = listLocalMemories(uid);
        const merged = [...cloudList, ...localList.filter((l) => !cloudList.some((c) => c.id === l.id))]
          .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
        setMemorySyncMode('cloud');
        setMemories(merged);
      },
      () => {
        setMemorySyncMode('local');
        setMemories(listLocalMemories(uid));
      }
    );

    return () => {
      unsubSettings();
      unsubFilters();
      unsubTemplates();
      unsubMessages();
      unsubDigests();
      unsubMemories();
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
      const rawMsg = err instanceof Error ? err.message : fallback;
      console.error('[MailPulse Error]', err);
      if (/app check/i.test(rawMsg)) {
        showToast(
          'Firebase App Check blocked AI. Register reCAPTCHA v3 in Firebase Console → App Check (and set VITE_RECAPTCHA_SITE_KEY) or check App Check enforcement for Firebase AI Logic.',
          'error'
        );
        return;
      }
      showToast(rawMsg, 'error');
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
        const catMap = aiCategoryMapRef.current;
        const categorized = items.map((item) =>
          catMap[item.id] ? { ...item, category: catMap[item.id] } : item
        );
        setInboxEmails(categorized);
        if (!initialUrgentSeededRef.current) {
          categorized.forEach((m) => seenUrgentIdsRef.current.add(m.id));
          initialUrgentSeededRef.current = true;
        }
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

  // Re-categorize inbox live whenever custom filters load or change
  useEffect(() => {
    if (inboxEmails.length === 0) return;
    setInboxEmails((prev) =>
      prev.map((m) => {
        const { category, matchedFilterLabel } = inferHeuristicCategory(
          m.from,
          m.subject,
          m.snippet,
          m.labelIds,
          filters
        );
        const aiCat = aiCategoryMapRef.current[m.id];
        return {
          ...m,
          category: matchedFilterLabel ? category : aiCat ?? category,
          matchedFilterLabel,
        };
      })
    );
  }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCheckFreshMail = useCallback(async () => {
    if (!token || !uid || isDigestRunning) return;
    setIsDigestRunning(true);
    setActiveTab('chat');
    setUrgentAlert(null);
    try {
      const result = await runFreshMailCheck(token, {
        sinceIso: settings.lastDigestAt || undefined,
        filters,
        suggestCleanup: settings.suggestCleanupInDigest,
        sendBriefStatusWhenQuiet: settings.sendBriefStatusWhenQuiet,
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

      const headerLine = `**${result.headline}**\n\n`;
      const delayedCount = result.delayedUnreadCount ?? 0;
      const statsLine = `\n\n_${result.importantCount} priority · ${delayedCount} delayed unread · ${result.cleanupCount} cleanup candidates (${result.estimatedKbSaved} KB)_`;

      if (result.categories && Object.keys(result.categories).length > 0) {
        aiCategoryMapRef.current = { ...aiCategoryMapRef.current, ...result.categories };
        setInboxEmails((prev) =>
          prev.map((m) =>
            result.categories[m.id] ? { ...m, category: result.categories[m.id] } : m
          )
        );
      }

      if (
        result.status === 'all_clear' &&
        result.cleanupEmails.length === 0 &&
        !settings.sendBriefStatusWhenQuiet
      ) {
        showToast('Inbox all clear — no urgent or fresh priority mail.');
      } else if (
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

      void loadInbox();
    } catch (err) {
      handleApiError(err, 'Could not complete fresh mail check.');
    } finally {
      setIsDigestRunning(false);
    }
  }, [token, uid, isDigestRunning, settings, filters, handleApiError, loadInbox]);

  // Quiet Urgent Mail Watcher (no rigid 3-4h spam: only notifies when urgent/recruiter mail arrives)
  useEffect(() => {
    const checkUrgentSilently = async () => {
      setNowMs(Date.now());
      const curSettings = settingsRef.current;
      const curFilters = filtersRef.current;
      if (!bootstrapped || !token || !uid || isInQuietHours(curSettings)) return;
      try {
        const unread = await fetchInbox(token, {
          maxResults: 15,
          query: 'in:inbox is:unread newer_than:1d',
          filters: curFilters,
        });
        if (!initialUrgentSeededRef.current) {
          unread.forEach((m) => seenUrgentIdsRef.current.add(m.id));
          initialUrgentSeededRef.current = true;
          return;
        }
        const urgent = unread.filter((m) =>
          ['priority', 'recruiter', 'action_required'].includes(m.category)
        );
        const brandNew = urgent.filter((m) => !seenUrgentIdsRef.current.has(m.id));
        if (brandNew.length > 0) {
          brandNew.forEach((m) => seenUrgentIdsRef.current.add(m.id));
          setInboxEmails((prev) => {
            const existingIds = new Set(prev.map((e) => e.id));
            const toPrepend = brandNew.filter((e) => !existingIds.has(e.id));
            return toPrepend.length > 0 ? [...toPrepend, ...prev] : prev;
          });
          setUrgentAlert({ count: brandNew.length, topSubject: brandNew[0].subject });
          if (
            curSettings.browserNotifications &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification(
              `MailPulse Urgent: ${brandNew.length} important email${brandNew.length === 1 ? '' : 's'}`,
              {
                body: `${cleanSenderName(brandNew[0].from)}: ${brandNew[0].subject}`,
              }
            );
          }
        }
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleApiError(err, 'Gmail session expired.');
        }
      }
    };

    const timer = window.setInterval(() => {
      void checkUrgentSilently();
    }, 3 * 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkUrgentSilently();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [bootstrapped, token, uid, handleApiError]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn(user?.email);
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await googleSignInRedirect(user?.email);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google redirect sign-in failed.'
      );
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

  const handleSendMessage = async (text: string, overrideEmailContext?: EmailSummary | null) => {
    if (!token || !uid || isChatSending) return;
    setDraftInput('');
    setIsChatSending(true);
    setPendingSuggestedFilter(null);

    const effectiveContext =
      overrideEmailContext !== undefined ? overrideEmailContext : activeEmailContext;
    const focusedId = effectiveContext?.id || '';
    const focusedPrefix = effectiveContext
      ? `[Re: "${effectiveContext.subject}" from ${effectiveContext.from}]\n${text}`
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
        memories,
        resumes: storedResumes,
        githubRepos,
        contactProfile,
        userBio: settings.userBio,
        lastCheckedAt: settings.lastDigestAt || undefined,
        activeEmailId: focusedId,
        userEmail: user?.email || undefined,
      });

      setActiveEmailContext(null);

      if (aiRes.checkedFreshAtIso) {
        await recordLastDigestAt(uid, aiRes.checkedFreshAtIso);
        setUrgentAlert(null);
      }

      const assistantMsgId = await createChatMessage(uid, {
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

      if (aiRes.contactLeads && aiRes.contactLeads.length > 0) {
        setContactLeadsByMessage((prev) => ({
          ...prev,
          [assistantMsgId]: aiRes.contactLeads!,
        }));
      }

      if (aiRes.draft?.replyToMessageId) {
        const replyId = aiRes.draft.replyToMessageId;
        setDraftReplyIdsByMessage((prev) => ({
          ...prev,
          [assistantMsgId]: replyId,
        }));
      }

      if (aiRes.draft?.attachmentResumeName) {
        const matched = findMatchingResume(storedResumes, aiRes.draft.attachmentResumeName);
        if (matched) {
          setDraftResumeIdByMessage((prev) => ({
            ...prev,
            [assistantMsgId]: matched.id,
          }));
        }
      }

      if (aiRes.savedMemories && aiRes.savedMemories.length > 0) {
        setPendingSuggestedMemories((prev) => [...prev, ...aiRes.savedMemories!].slice(-5));
      }

      if (aiRes.suggestedFilter && aiRes.suggestedFilter.matchValue) {
        setPendingSuggestedFilter(aiRes.suggestedFilter);
      }
    } catch (err) {
      handleApiError(err, 'Failed to get AI response.');
    } finally {
      setIsChatSending(false);
    }
  };

  const handleSaveContactProfile = useCallback(
    (next: CandidateContactProfile) => {
      const normalized: CandidateContactProfile = {
        ...next,
        githubUsername: next.githubUsername.trim() || extractGithubUsername(next.githubUrl),
      };
      setContactProfile(normalized);
      if (uid) {
        try {
          window.localStorage.setItem(
            `mailpulse_contact_profile_${uid}`,
            JSON.stringify(normalized)
          );
        } catch {
          // Ignore storage quota errors
        }
      }
    },
    [uid]
  );

  const handleSyncGithub = useCallback(
    async (usernameOrUrl: string) => {
      if (!uid || isSyncingGithub) return;
      setIsSyncingGithub(true);
      try {
        const repos = await fetchGithubRepos(usernameOrUrl);
        setGithubRepos(repos);
        const uname = extractGithubUsername(usernameOrUrl);
        window.localStorage.setItem(`mailpulse_github_repos_${uid}`, JSON.stringify(repos));
        if (uname) {
          handleSaveContactProfile({
            ...contactProfile,
            githubUsername: uname,
            githubUrl: contactProfile.githubUrl || `https://github.com/${uname}`,
          });
        }
        showToast(`Synced ${repos.length} GitHub repositories for RAG`);
      } catch (err) {
        handleApiError(err, 'Could not fetch GitHub repositories.');
      } finally {
        setIsSyncingGithub(false);
      }
    },
    [uid, isSyncingGithub, contactProfile, handleSaveContactProfile, showToast, handleApiError]
  );

  const handleUploadResume = async (
    file: File,
    customName?: string,
    targetRole?: string,
    postToChat = false
  ) => {
    if (!token || !uid || isUploadingResume) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Resume file must be 4 MB or smaller.', 'error');
      return;
    }

    const ext = file.name.toLowerCase();
    const mimeType =
      file.type === 'application/pdf' || ext.endsWith('.pdf')
        ? 'application/pdf'
        : ext.endsWith('.md')
          ? 'text/markdown'
          : 'text/plain';

    setIsUploadingResume(true);
    try {
      let base64Data = '';
      let textContent = '';

      if (mimeType === 'application/pdf') {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        const chunkSize = 0x2000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        base64Data = btoa(binary);
      } else {
        textContent = await file.text();
        const bytes = new TextEncoder().encode(textContent);
        let binary = '';
        const chunkSize = 0x2000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        base64Data = btoa(binary);
      }

      const parsed = await parseResumeDocument({
        fileName: file.name,
        mimeType,
        base64Data,
        textContent,
        targetRole,
      });

      const chosenName = (customName?.trim() || parsed.autoResumeName || file.name.replace(/\.[^/.]+$/, '')).slice(0, 80);
      const detectedRole = targetRole?.trim() || parsed.primaryRole || parsed.targetRoles[0] || 'Software Engineer';

      const safeMemoryContent =
        parsed.memoryContent.trim() ||
        parsed.summaryBio.trim() ||
        `Uploaded resume "${chosenName}" (${file.name}).`;

      const resumeRecord: StoredResume = {
        id: `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        userId: uid,
        name: chosenName,
        targetRole: detectedRole,
        fileName: file.name,
        mimeType,
        base64Data,
        sizeBytes: file.size,
        extractedSummary: parsed.summaryBio || safeMemoryContent.slice(0, 300),
        extractedText: safeMemoryContent,
        skills: parsed.skills,
        atsReport: parsed.atsReport,
        createdAt: Date.now(),
      };
      await saveStoredResume(resumeRecord);
      setStoredResumes((prev) => [resumeRecord, ...prev]);

      // Auto-populate Candidate Contact Card with extracted links, phone, name
      const nextProfile: CandidateContactProfile = {
        fullName: contactProfile.fullName || parsed.fullName || user?.displayName || '',
        phone: contactProfile.phone || parsed.phone || '',
        email: contactProfile.email || parsed.email || user?.email || '',
        portfolioUrl: contactProfile.portfolioUrl || parsed.portfolioUrl || '',
        githubUrl: contactProfile.githubUrl || parsed.githubUrl || '',
        githubUsername:
          contactProfile.githubUsername || extractGithubUsername(parsed.githubUrl || ''),
        linkedinUrl: contactProfile.linkedinUrl || parsed.linkedinUrl || '',
        currentStatus: contactProfile.currentStatus || parsed.currentStatus || '',
      };
      handleSaveContactProfile(nextProfile);

      // Auto-sync GitHub repos if a GitHub URL was found and none synced yet
      if (nextProfile.githubUsername && githubRepos.length === 0) {
        void handleSyncGithub(nextProfile.githubUsername);
      }

      const saved = await addUserMemory(uid, {
        kind: 'resume',
        title: `Resume: ${chosenName}`,
        content: safeMemoryContent,
        source: 'upload',
      });
      if (saved.storedIn === 'local') {
        setMemorySyncMode('local');
        setMemories((prev) => [saved.item, ...prev]);
      }

      const extractedLinks = [
        parsed.portfolioUrl ? `Portfolio: ${parsed.portfolioUrl}` : '',
        parsed.githubUrl ? `GitHub: ${parsed.githubUrl}` : '',
        parsed.linkedinUrl ? `LinkedIn: ${parsed.linkedinUrl}` : '',
        parsed.phone ? `Mobile: ${parsed.phone}` : '',
      ].filter(Boolean);

      if (extractedLinks.length > 0) {
        const linkSaved = await addUserMemory(uid, {
          kind: 'fact',
          title: `Links from ${chosenName}`,
          content: extractedLinks.join('\n'),
          source: 'upload',
        });
        if (linkSaved.storedIn === 'local') {
          setMemorySyncMode('local');
          setMemories((prev) => [linkSaved.item, ...prev]);
        }
      }

      if (!settings.userBio.trim() && parsed.summaryBio) {
        await updateUserSettings(uid, { userBio: parsed.summaryBio });
      }

      // Only post to Chat when uploaded directly from the Chat tab — keep Resumes tab silent in Chat!
      if (postToChat) {
        await createChatMessage(uid, {
          role: 'assistant',
          content: `Saved **${chosenName}** (\`${file.name}\`) — **Role:** ${detectedRole} · **ATS Score: ${parsed.atsReport.score}/100 (${parsed.atsReport.grade})**.\n\n- **Matched ATS Skills:** ${parsed.atsReport.matchedKeywords.slice(0, 8).join(', ') || parsed.skills.slice(0, 8).join(', ') || 'Indexed'}\n- **Missing Keywords:** ${parsed.atsReport.missingKeywords.slice(0, 6).join(', ') || 'None'}${extractedLinks.length > 0 ? `\n- **Links saved to AI brain:** ${extractedLinks.join(' · ')}` : ''}`,
        });
      }
      showToast(`Indexed "${chosenName}" (${detectedRole} · ATS ${parsed.atsReport.score}/100)`);
    } catch (err) {
      handleApiError(err, 'Failed to parse resume file.');
    } finally {
      setIsUploadingResume(false);
    }
  };

  const handleUploadMultipleResumes = async (
    files: FileList,
    customName?: string,
    targetRole?: string
  ) => {
    const list = Array.from(files);
    for (let i = 0; i < list.length; i++) {
      const label = customName ? (list.length > 1 ? `${customName} (${i + 1})` : customName) : undefined;
      await handleUploadResume(list[i], label, targetRole, false);
    }
  };

  const handleLoadProTemplates = async () => {
    if (!uid) return;
    try {
      const existingTitles = new Set(templates.map((t) => t.title.toLowerCase()));
      let added = 0;
      for (const tpl of STARTER_TEMPLATES) {
        if (!existingTitles.has(tpl.title.toLowerCase())) {
          await createOutreachTemplate(uid, tpl);
          added += 1;
        }
      }
      showToast(
        added > 0
          ? `Added ${added} pro founder & HR outreach template(s)`
          : 'All pro outreach templates are already in your library'
      );
    } catch (err) {
      handleApiError(err, 'Could not load pro templates.');
    }
  };

  const handleDeleteResume = async (id: string) => {
    await deleteStoredResume(id);
    setStoredResumes((prev) => prev.filter((r) => r.id !== id));
    showToast('Removed resume');
  };

  const handleDraftContactLead = (lead: ContactLead) => {
    setActiveTab('chat');
    const recipientInfo = lead.email
      ? `their email is ${lead.email}`
      : `no public email was listed — draft for ${lead.companyDomain || lead.company} and leave To ready to edit`;
    const resumeHint =
      storedResumes.length > 0
        ? ` Attach my best matching saved resume (${storedResumes.map((r) => `"${r.name}"`).join(', ')}) and include my Portfolio, GitHub, and LinkedIn links from memory.`
        : ' Include my Portfolio, GitHub, and LinkedIn links from memory.';
    void handleSendMessage(
      `Draft a crisp, personalized cold outreach email to ${lead.name} (${lead.title} at ${lead.company}, ${lead.location}; ${recipientInfo}) grounded strictly in my saved resume and outreach templates.${resumeHint}`
    );
  };

  const handleInstallPwa = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => null);
    setDeferredInstallPrompt(null);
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
      `Read email ID ${email.id} ("${email.subject}" from ${email.from}) and draft a crisp, helpful reply for my approval.`,
      email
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
          attachment: pendingConfirm.attachment,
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

        if (pendingConfirm.messageId && res.trashedIds.length > 0) {
          await resolveChatProposal(uid, pendingConfirm.messageId, {
            actionStatus: 'approved',
          });
        }

        setInboxEmails((prev) => prev.filter((e) => !res.trashedIds.includes(e.id)));
        if (detailEmail && res.trashedIds.includes(detailEmail.id)) {
          setDetailEmail(null);
        }
        showToast(
          res.failedIds.length > 0
            ? `Moved ${res.trashedIds.length} to Trash (${res.failedIds.length} failed)`
            : `Moved ${res.trashedIds.length} email${res.trashedIds.length === 1 ? '' : 's'} to Gmail Trash`,
          res.trashedIds.length === 0 ? 'error' : 'info'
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
    try {
      await resolveChatProposal(uid, msgId, { actionStatus: 'dismissed' });
      showToast('Proposal dismissed');
    } catch (err) {
      handleApiError(err, 'Could not dismiss proposal.');
    }
  };

  const handleClearChat = async () => {
    if (!uid || messages.length === 0) return;
    try {
      await deleteChatMessages(
        uid,
        messages.map((m) => m.id)
      );
      showToast('Chat history cleared');
    } catch (err) {
      handleApiError(err, 'Could not clear chat history.');
    }
  };

  const priorityRailEmails = useMemo(
    () =>
      inboxEmails
        .filter((e) => ['priority', 'recruiter', 'action_required'].includes(e.category))
        .slice(0, 8),
    [inboxEmails]
  );

  const lastCheckedLabel = useMemo(
    () => formatLastChecked(settings.lastDigestAt, nowMs),
    [settings.lastDigestAt, nowMs]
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
        onSignInRedirect={handleSignInRedirect}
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
    {
      id: 'resumes',
      label: 'Resumes',
      icon: Award,
      count: storedResumes.length > 0 ? storedResumes.length : undefined,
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

          {/* Fresh Mail Check + Live AI Quota */}
          <div className="p-4 rounded-2xl bg-[#F6F7F9] space-y-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-900">Fresh Mail Recall</p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Last check: {lastCheckedLabel}
              </p>
            </div>
            <button
              type="button"
              disabled={isDigestRunning}
              onClick={() => void handleCheckFreshMail()}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isDigestRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              Check Fresh Mail
            </button>
            <div className="pt-2 border-t border-slate-200/70 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 font-medium">AI Quota Today</span>
                <span className="font-mono tabular-nums text-slate-700 font-semibold">
                  {quota.requestsToday}/{quota.dailyRequestLimit}
                </span>
              </div>
              <p className="text-[10px] font-mono tabular-nums text-slate-400">
                {quota.totalTokensToday.toLocaleString()} tokens used
              </p>
            </div>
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
      <header className="lg:hidden h-[52px] shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
            MailPulse
          </span>
          <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 whitespace-nowrap">
            {quota.requestsToday}/{quota.dailyRequestLimit} AI
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isDigestRunning}
            onClick={() => void handleCheckFreshMail()}
            className="min-h-[36px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {isDigestRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Clock className="w-3.5 h-3.5" />
            )}
            Fresh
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
          {urgentAlert && (
            <div className="bg-blue-600 text-white px-4 py-2 text-xs flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCheckFreshMail()}
                className="text-left font-medium truncate cursor-pointer hover:underline"
              >
                Urgent mail arrived ({urgentAlert.count}): {urgentAlert.topSubject} — Tap to review in chat
              </button>
              <button
                type="button"
                onClick={() => setUrgentAlert(null)}
                className="text-blue-100 hover:text-white font-semibold shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'chat' && (
            <ChatView
              messages={messages}
              isSending={isChatSending}
              isDigestRunning={isDigestRunning}
              isUploadingResume={isUploadingResume}
              memoryCount={memories.filter((m) => m.active).length}
              storedResumes={storedResumes}
              draftResumeIdByMessage={draftResumeIdByMessage}
              contactLeadsByMessage={contactLeadsByMessage}
              quota={quota}
              draftInput={draftInput}
              onDraftInputChange={setDraftInput}
              activeEmailContext={activeEmailContext}
              onClearEmailContext={() => setActiveEmailContext(null)}
              pendingSuggestedFilter={pendingSuggestedFilter}
              onAcceptSuggestedFilter={async (rule) => {
                if (!uid) return;
                try {
                  await addSenderFilter(uid, rule);
                  setPendingSuggestedFilter(null);
                  showToast(`Saved rule "${rule.label}"`);
                } catch (err) {
                  handleApiError(err, 'Could not save filter rule.');
                }
              }}
              onDismissSuggestedFilter={() => setPendingSuggestedFilter(null)}
              pendingSuggestedMemories={pendingSuggestedMemories}
              onAcceptSuggestedMemory={async (mem) => {
                if (!uid) return;
                try {
                  const saved = await addUserMemory(uid, {
                    kind: mem.kind,
                    title: mem.title,
                    content: mem.content,
                    source: 'chat',
                  });
                  if (saved.storedIn === 'local') {
                    setMemorySyncMode('local');
                    setMemories((prev) => [saved.item, ...prev]);
                  }
                  setPendingSuggestedMemories((prev) =>
                    prev.filter((m) => !(m.title === mem.title && m.content === mem.content))
                  );
                  showToast(`Saved "${mem.title}" to memory`);
                } catch (err) {
                  handleApiError(err, 'Could not save memory.');
                }
              }}
              onDismissSuggestedMemory={(index) =>
                setPendingSuggestedMemories((prev) => prev.filter((_, i) => i !== index))
              }
              onSendMessage={(text) => void handleSendMessage(text)}
              onUploadResume={(file) => void handleUploadResume(file, undefined, undefined, true)}
              onDraftContactLead={handleDraftContactLead}
              onCheckFreshMail={() => void handleCheckFreshMail()}
              onReviewSendDraft={(msgId, to, subject, body, threadId, attachment) =>
                setPendingConfirm({
                  type: 'send_email',
                  messageId: msgId,
                  to,
                  subject,
                  body,
                  threadId,
                  replyToMessageId: draftReplyIdsByMessage[msgId],
                  attachment,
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
              lastCheckedLabel={lastCheckedLabel}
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

          {activeTab === 'resumes' && (
            <ResumesView
              resumes={storedResumes}
              githubRepos={githubRepos}
              contactProfile={contactProfile}
              isUploadingResume={isUploadingResume}
              isSyncingGithub={isSyncingGithub}
              onUploadResumes={(files, customName, targetRole) =>
                void handleUploadMultipleResumes(files, customName, targetRole)
              }
              onDeleteResume={handleDeleteResume}
              onSaveContactProfile={handleSaveContactProfile}
              onSyncGithub={handleSyncGithub}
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
              onLoadProTemplates={handleLoadProTemplates}
            />
          )}

          {activeTab === 'rules' && (
            <RulesSettingsView
              settings={settings}
              filters={filters}
              digests={digests}
              memories={memories}
              storedResumes={storedResumes}
              quota={quota}
              memorySyncMode={memorySyncMode}
              isUploadingResume={isUploadingResume}
              canInstallPwa={Boolean(deferredInstallPrompt)}
              isPwaInstalled={isPwaInstalled}
              onInstallPwa={() => void handleInstallPwa()}
              onResetQuota={() => setQuota(resetAiQuotaToday())}
              onUploadResume={(file, customName) => void handleUploadResume(file, customName)}
              onDeleteResume={handleDeleteResume}
              onAddMemory={async (input) => {
                if (!uid) return;
                const res = await addUserMemory(uid, { ...input, source: 'manual' });
                if (res.storedIn === 'local') {
                  setMemorySyncMode('local');
                  setMemories((prev) => [res.item, ...prev]);
                }
              }}
              onToggleMemory={async (id, active) => {
                if (!uid) return;
                const mode = await toggleUserMemory(uid, id, active);
                if (mode === 'local') {
                  setMemorySyncMode('local');
                  setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, active } : m)));
                }
              }}
              onDeleteMemory={async (id) => {
                if (!uid) return;
                const mode = await deleteUserMemory(uid, id);
                if (mode === 'local') {
                  setMemorySyncMode('local');
                  setMemories((prev) => prev.filter((m) => m.id !== id));
                }
              }}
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
              onCheckFreshMailNow={() => void handleCheckFreshMail()}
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
        className="lg:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 grid grid-cols-5 h-[60px] pb-safe z-30"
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
