import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  ChatMessageDoc,
  DigestReportDoc,
  EmailSummary,
  FilterAction,
  FilterMatchType,
  MemoryKind,
  MemorySource,
  MessageActionKind,
  MessageActionStatus,
  MessageRole,
  OutreachTemplate,
  SenderFilter,
  TemplateCategory,
  UserMemoryDoc,
  UserSettings,
} from '../types/mail';

export const DEFAULT_SETTINGS: Omit<UserSettings, 'userId' | 'createdAt' | 'updatedAt'> = {
  digestIntervalHours: 3,
  quietHoursEnabled: true,
  quietStart: '22:30',
  quietEnd: '07:30',
  sendBriefStatusWhenQuiet: true,
  suggestCleanupInDigest: true,
  browserNotifications: false,
  userBio: '',
  lastDigestAt: '',
};

export const STARTER_TEMPLATES: Array<{
  title: string;
  category: TemplateCategory;
  subject: string;
  body: string;
}> = [
  {
    title: 'Cold Email to Technical Recruiter',
    category: 'recruiter',
    subject: '{{role}} opportunity at {{company}} — {{my_name}}',
    body: `Hi {{recruiter_name}},

I noticed your team at {{company}} is hiring for the {{role}} role and wanted to reach out directly.

I recently built {{highlight}} and have strong experience in {{skills}}. I'd love to contribute to {{company}}'s upcoming roadmap.

Would you be open to a quick 10-minute chat this week, or pointing me to the right hiring manager? Happy to share my resume right away.

Best regards,
{{my_name}}`,
  },
  {
    title: 'Warm Referral & Hiring Manager Note',
    category: 'referral',
    subject: 'Quick question about {{team_name}} at {{company}}',
    body: `Hi {{recipient_name}},

I've been following {{company}}'s recent work on {{project_or_product}} and really admire the engineering craft behind it.

I'm currently exploring {{role}} roles and bring hands-on experience with {{highlight}}. If you have 5 minutes this week, I'd appreciate hearing what your team prioritizes when hiring for this role.

Thanks for your time,
{{my_name}}`,
  },
  {
    title: 'Post-Interview Thank You & Follow-Up',
    category: 'follow_up',
    subject: 'Thank you — {{role}} conversation at {{company}}',
    body: `Hi {{interviewer_name}},

Thank you for taking the time to speak with me today about the {{role}} position at {{company}}. I especially enjoyed discussing {{discussion_topic}}.

Our conversation made me even more excited about the impact I could have on the team. Please let me know if there is any additional context or work samples I can share as you move through next steps.

Warm regards,
{{my_name}}`,
  },
  {
    title: 'Application Status Check-In',
    category: 'follow_up',
    subject: 'Following up on {{role}} application — {{my_name}}',
    body: `Hi {{recruiter_name}},

Hope your week is going well! I wanted to politely follow up on my application for the {{role}} role at {{company}} that I submitted on {{date}}.

I remain very interested in the team and would love to know if there are any updates on the interview timeline.

Best,
{{my_name}}`,
  },
  {
    title: 'Cold Collaboration / Freelance Pitch',
    category: 'cold_pitch',
    subject: 'Idea to help {{company}} with {{goal}}',
    body: `Hi {{recipient_name}},

I checked out {{company}} recently and spotted a quick opportunity around {{pain_point}}.

Over the past year, I've helped teams ship {{highlight}}, cutting turnaround time significantly. I put together two quick ideas tailored for {{company}}—mind if I send them over?

Best,
{{my_name}}`,
  },
];

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function sanitizeEmailSummaries(items: EmailSummary[] | undefined): EmailSummary[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 15).map((item) => ({
    id: clampStr(item.id, 128),
    threadId: clampStr(item.threadId, 128),
    from: clampStr(item.from, 140),
    subject: clampStr(item.subject, 160),
    snippet: clampStr(item.snippet, 180),
    date: clampStr(item.date, 48),
    sizeEstimate: Math.max(0, Math.round(Number(item.sizeEstimate) || 0)),
    category: (['priority', 'recruiter', 'action_required', 'updates', 'cleanup'].includes(item.category)
      ? item.category
      : 'updates') as EmailSummary['category'],
  }));
}

export async function ensureUserBootstrap(user: User): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let seededTemplates = false;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        userId: uid,
        displayName: clampStr(user.displayName || 'MailPulse User', 120),
        email: clampStr(user.email || 'user@gmail.com', 254),
        seededTemplates: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      seededTemplates = Boolean(snap.data()?.seededTemplates);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Ensure default settings document exists
  const settingsPath = `users/${uid}/settings/preferences`;
  const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
  try {
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        userId: uid,
        ...DEFAULT_SETTINGS,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }

  // Seed starter recruiter & cold-outreach templates exactly once
  if (!seededTemplates) {
    try {
      const batch = writeBatch(db);
      for (let i = 0; i < STARTER_TEMPLATES.length; i++) {
        const tpl = STARTER_TEMPLATES[i];
        const tplRef = doc(db, 'users', uid, 'templates', `starter_${i + 1}`);
        batch.set(tplRef, {
          userId: uid,
          title: clampStr(tpl.title, 120),
          category: tpl.category,
          subject: clampStr(tpl.subject, 200),
          body: clampStr(tpl.body, 4000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Add 2 helpful starter filters (Recruiter priority + Newsletter cleanup)
      const f1Ref = doc(db, 'users', uid, 'filters', 'starter_recruiter');
      batch.set(f1Ref, {
        userId: uid,
        label: 'Recruiters & Interviews',
        matchType: 'keyword',
        matchValue: 'interview',
        action: 'priority',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const f2Ref = doc(db, 'users', uid, 'filters', 'starter_promos');
      batch.set(f2Ref, {
        userId: uid,
        label: 'Promo Newsletters',
        matchType: 'keyword',
        matchValue: 'unsubscribe',
        action: 'cleanup',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(userRef, {
        seededTemplates: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/templates`);
    }
  }
}

export async function updateUserSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserSettings,
      | 'digestIntervalHours'
      | 'quietHoursEnabled'
      | 'quietStart'
      | 'quietEnd'
      | 'sendBriefStatusWhenQuiet'
      | 'suggestCleanupInDigest'
      | 'browserNotifications'
      | 'userBio'
    >
  >
): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.digestIntervalHours !== undefined) {
      payload.digestIntervalHours = Math.min(24, Math.max(1, Math.round(updates.digestIntervalHours)));
    }
    if (updates.quietHoursEnabled !== undefined) payload.quietHoursEnabled = Boolean(updates.quietHoursEnabled);
    if (updates.quietStart !== undefined && /^[0-2][0-9]:[0-5][0-9]$/.test(updates.quietStart)) {
      payload.quietStart = updates.quietStart;
    }
    if (updates.quietEnd !== undefined && /^[0-2][0-9]:[0-5][0-9]$/.test(updates.quietEnd)) {
      payload.quietEnd = updates.quietEnd;
    }
    if (updates.sendBriefStatusWhenQuiet !== undefined) {
      payload.sendBriefStatusWhenQuiet = Boolean(updates.sendBriefStatusWhenQuiet);
    }
    if (updates.suggestCleanupInDigest !== undefined) {
      payload.suggestCleanupInDigest = Boolean(updates.suggestCleanupInDigest);
    }
    if (updates.browserNotifications !== undefined) {
      payload.browserNotifications = Boolean(updates.browserNotifications);
    }
    if (updates.userBio !== undefined) {
      payload.userBio = clampStr(updates.userBio, 1200);
    }
    await updateDoc(doc(db, 'users', uid, 'settings', 'preferences'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordLastDigestAt(uid: string, isoTimestamp: string): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  try {
    await updateDoc(doc(db, 'users', uid, 'settings', 'preferences'), {
      lastDigestAt: clampStr(isoTimestamp, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addSenderFilter(
  uid: string,
  input: { label: string; matchType: FilterMatchType; matchValue: string; action: FilterAction }
): Promise<string> {
  const id = makeSafeId('flt');
  const path = `users/${uid}/filters/${id}`;
  try {
    const cleanLabel = clampStr(input.label, 100) || clampStr(input.matchValue, 100);
    await setDoc(doc(db, 'users', uid, 'filters', id), {
      userId: uid,
      label: cleanLabel,
      matchType: input.matchType,
      matchValue: clampStr(input.matchValue, 200),
      action: input.action,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleSenderFilter(uid: string, filterId: string, active: boolean): Promise<void> {
  const path = `users/${uid}/filters/${filterId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'filters', filterId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSenderFilter(uid: string, filterId: string): Promise<void> {
  const path = `users/${uid}/filters/${filterId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'filters', filterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOutreachTemplate(
  uid: string,
  input: { title: string; category: TemplateCategory; subject: string; body: string }
): Promise<string> {
  const id = makeSafeId('tpl');
  const path = `users/${uid}/templates/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'templates', id), {
      userId: uid,
      title: clampStr(input.title, 120),
      category: input.category,
      subject: clampStr(input.subject, 200),
      body: clampStr(input.body, 4000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOutreachTemplate(
  uid: string,
  templateId: string,
  input: { title: string; category: TemplateCategory; subject: string; body: string }
): Promise<void> {
  const path = `users/${uid}/templates/${templateId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'templates', templateId), {
      title: clampStr(input.title, 120),
      category: input.category,
      subject: clampStr(input.subject, 200),
      body: clampStr(input.body, 4000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOutreachTemplate(uid: string, templateId: string): Promise<void> {
  const path = `users/${uid}/templates/${templateId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'templates', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createChatMessage(
  uid: string,
  input: {
    role: MessageRole;
    content: string;
    actionKind?: MessageActionKind;
    actionStatus?: MessageActionStatus;
    draftTo?: string;
    draftSubject?: string;
    draftBody?: string;
    draftThreadId?: string;
    relatedEmailIds?: string[];
    relatedEmails?: EmailSummary[];
  }
): Promise<string> {
  const id = makeSafeId('msg');
  const path = `users/${uid}/messages/${id}`;
  const cleanIds = Array.isArray(input.relatedEmailIds)
    ? input.relatedEmailIds.filter((x) => typeof x === 'string' && x.length > 0).slice(0, 20).map((x) => x.slice(0, 128))
    : [];

  try {
    await setDoc(doc(db, 'users', uid, 'messages', id), {
      userId: uid,
      role: input.role,
      content: clampStr(input.content || ' ', 12000) || '...',
      actionKind: input.actionKind ?? 'none',
      actionStatus: input.actionStatus ?? 'none',
      draftTo: clampStr(input.draftTo, 250),
      draftSubject: clampStr(input.draftSubject, 250),
      draftBody: clampStr(input.draftBody, 8000),
      draftThreadId: clampStr(input.draftThreadId, 128),
      relatedEmailIds: cleanIds,
      relatedEmails: sanitizeEmailSummaries(input.relatedEmails),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveChatProposal(
  uid: string,
  messageId: string,
  updates: {
    actionStatus: 'approved' | 'dismissed';
    draftTo?: string;
    draftSubject?: string;
    draftBody?: string;
  }
): Promise<void> {
  const path = `users/${uid}/messages/${messageId}`;
  try {
    const payload: Record<string, unknown> = {
      actionStatus: updates.actionStatus,
      updatedAt: serverTimestamp(),
    };
    if (updates.draftTo !== undefined) payload.draftTo = clampStr(updates.draftTo, 250);
    if (updates.draftSubject !== undefined) payload.draftSubject = clampStr(updates.draftSubject, 250);
    if (updates.draftBody !== undefined) payload.draftBody = clampStr(updates.draftBody, 8000);
    await updateDoc(doc(db, 'users', uid, 'messages', messageId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChatMessages(uid: string, messageIds: string[]): Promise<void> {
  const path = `users/${uid}/messages`;
  try {
    for (let i = 0; i < messageIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const id of messageIds.slice(i, i + 400)) {
        batch.delete(doc(db, 'users', uid, 'messages', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDigestReport(
  uid: string,
  input: {
    status: 'important' | 'all_clear';
    summary: string;
    importantCount: number;
    cleanupCount: number;
    estimatedKbSaved: number;
  }
): Promise<string> {
  const id = makeSafeId('dig');
  const path = `users/${uid}/digests/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'digests', id), {
      userId: uid,
      status: input.status,
      summary: clampStr(input.summary, 6000) || 'Inbox checked.',
      importantCount: Math.max(0, Math.min(500, Math.round(input.importantCount))),
      cleanupCount: Math.max(0, Math.min(500, Math.round(input.cleanupCount))),
      estimatedKbSaved: Math.max(0, Math.min(10000000, Math.round(input.estimatedKbSaved))),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function memoryStorageKey(uid: string): string {
  return `mailpulse_memories_${uid}`;
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as any)?.code;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions') || msg.includes('permission-denied');
}

export function listLocalMemories(uid: string): UserMemoryDoc[] {
  try {
    const raw = window.localStorage.getItem(memoryStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalMemories(uid: string, list: UserMemoryDoc[]): void {
  try {
    window.localStorage.setItem(memoryStorageKey(uid), JSON.stringify(list.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function addUserMemory(
  uid: string,
  input: {
    kind: MemoryKind;
    title: string;
    content: string;
    source: MemorySource;
  }
): Promise<{ item: UserMemoryDoc; storedIn: 'cloud' | 'local' }> {
  const id = makeSafeId('mem');
  const path = `users/${uid}/memories/${id}`;
  const cleanTitle = clampStr(input.title, 120) || 'Saved Memory';
  const cleanContent = clampStr(input.content, 6000);
  if (!cleanContent) {
    throw new Error('Memory content cannot be empty.');
  }
  const item: UserMemoryDoc = {
    id,
    userId: uid,
    kind: input.kind,
    title: cleanTitle,
    content: cleanContent,
    source: input.source,
    active: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'memories', id), {
      userId: uid,
      kind: input.kind,
      title: cleanTitle,
      content: cleanContent,
      source: input.source,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { item, storedIn: 'cloud' };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      const existing = listLocalMemories(uid);
      saveLocalMemories(uid, [item, ...existing]);
      return { item, storedIn: 'local' };
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleUserMemory(
  uid: string,
  memoryId: string,
  active: boolean
): Promise<'cloud' | 'local'> {
  const path = `users/${uid}/memories/${memoryId}`;
  const local = listLocalMemories(uid);
  const inLocal = local.some((m) => m.id === memoryId);
  if (inLocal) {
    saveLocalMemories(
      uid,
      local.map((m) => (m.id === memoryId ? { ...m, active: Boolean(active), updatedAt: Date.now() } : m))
    );
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'memories', memoryId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    return 'cloud';
  } catch (error) {
    if (isPermissionDeniedError(error) || inLocal) {
      return 'local';
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserMemory(
  uid: string,
  memoryId: string
): Promise<'cloud' | 'local'> {
  const path = `users/${uid}/memories/${memoryId}`;
  const local = listLocalMemories(uid);
  const inLocal = local.some((m) => m.id === memoryId);
  if (inLocal) {
    saveLocalMemories(
      uid,
      local.filter((m) => m.id !== memoryId)
    );
  }

  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
    return 'cloud';
  } catch (error) {
    if (isPermissionDeniedError(error) || inLocal) {
      return 'local';
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type { ChatMessageDoc, DigestReportDoc, OutreachTemplate, SenderFilter, UserMemoryDoc };
