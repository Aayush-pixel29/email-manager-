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
    title: 'Recently Funded Startup Founder (Seed / Series A)',
    category: 'cold_pitch',
    subject: 'Congrats on {{company}} {{funding_round}} — Full-Stack / AI Engineer ready to ship',
    body: `Hi {{founder_name}},

Congrats on {{company}}'s recent {{funding_round}}! I looked closely at {{company_product}} and love how you're solving {{problem_space}}.

Present: I'm currently {{current_status}} focused on building production full-stack & AI systems.
Past & Proof of Work: Previously {{past_internship_or_experience}}, and I recently shipped:
• {{project_1_name}} — {{project_1_impact}} ({{project_1_link}})
• {{project_2_name}} — {{project_2_impact}} ({{project_2_link}})

Why {{company}}: Now that you're scaling post-funding, I'd love to help ship {{specific_area}} fast with zero hand-holding. I've attached my resume ({{resume_name}}).

Open to a quick 10-minute chat this week?

Best,
{{my_name}}
Portfolio: {{portfolio_url}} | GitHub: {{github_url}} | LinkedIn: {{linkedin_url}}
Phone: {{phone}} | Email: {{my_email}}`,
  },
  {
    title: 'CTO / Engineering Manager (Builder-to-Builder)',
    category: 'recruiter',
    subject: 'Engineer who ships {{core_stack}} — interested in {{team_or_role}} at {{company}}',
    body: `Hi {{recipient_name}},

I've been following {{company}}'s engineering work on {{product_or_tech}} and wanted to reach out directly.

What I'm doing now: {{current_status}}, building end-to-end systems in {{skills}}.
Relevant projects I built:
• {{project_1_name}} ({{project_1_stack}}): {{project_1_impact}} — {{project_1_link}}
• {{project_2_name}} ({{project_2_stack}}): {{project_2_impact}} — {{project_2_link}}

Why I can contribute fast: I own features from architecture to production deployment and enjoy ambiguous, high-velocity startup problems. Resume attached ({{resume_name}}).

Would you or someone on your engineering team be open to a quick 10-min intro?

Thanks,
{{my_name}}
GitHub: {{github_url}} | Portfolio: {{portfolio_url}} | LinkedIn: {{linkedin_url}}
Phone: {{phone}} | Email: {{my_email}}`,
  },
  {
    title: 'Technical Recruiter / HR (ATS-Matched Application)',
    category: 'recruiter',
    subject: '{{role}} Application — {{my_name}} ({{top_3_skills}})',
    body: `Hi {{recruiter_name}},

I noticed {{company}} is hiring for the {{role}} role and wanted to send a direct note alongside my attached resume ({{resume_name}}).

Quick snapshot:
• Present: {{current_status}}
• Experience & Internships: {{past_internship_or_experience}}
• Key Shipped Projects: {{project_1_name}} ({{project_1_link}}) & {{project_2_name}} ({{project_2_link}})
• Core Stack: {{skills}}

I'm excited about {{company}}'s work on {{company_product}} and can ramp up quickly in {{key_requirement}}. Happy to complete any technical assessment or hop on a quick call this week.

Best regards,
{{my_name}}
LinkedIn: {{linkedin_url}} | GitHub: {{github_url}} | Portfolio: {{portfolio_url}}
Phone: {{phone}} | Email: {{my_email}}`,
  },
  {
    title: 'Warm Engineer Referral Request',
    category: 'referral',
    subject: 'Quick question on {{company}} eng team + {{role}} referral?',
    body: `Hi {{recipient_name}},

Hope your week is going well! I saw you're building on the {{team_name}} team at {{company}}—really admire your work on {{product_or_feature}}.

I'm currently {{current_status}} and recently shipped {{project_1_name}} ({{project_1_link}}) using {{skills}}. I'm applying for the {{role}} opening at {{company}} and attached my resume ({{resume_name}}).

If my background looks like a strong fit, would you be open to referring me or sharing what your team looks for most?

Really appreciate your time,
{{my_name}}
GitHub: {{github_url}} | LinkedIn: {{linkedin_url}} | Portfolio: {{portfolio_url}}`,
  },
  {
    title: '4-Day High-Signal Follow-Up',
    category: 'follow_up',
    subject: 'Re: {{original_subject}}',
    body: `Hi {{recipient_name}},

Quick bump on my note from {{days_ago}} days ago in case it got buried!

Since then, I also pushed an update to {{recent_project_or_win}} ({{project_link}}). Still very excited about contributing to {{company}}'s {{team_or_role}}—resume is attached again for convenience.

Let me know if there's a better person on the team to reach out to.

Best,
{{my_name}}
Phone: {{phone}} | GitHub: {{github_url}} | LinkedIn: {{linkedin_url}}`,
  },
  {
    title: 'Post-Interview Thank You & Value-Add',
    category: 'follow_up',
    subject: 'Thank you — {{role}} conversation at {{company}}',
    body: `Hi {{interviewer_name}},

Thank you for taking the time to speak with me today about the {{role}} role at {{company}}. I especially enjoyed diving into {{discussion_topic}}.

Thinking more about {{technical_challenge_discussed}}, I'd love to bring my hands-on experience from {{relevant_project}} to help move that forward. Please let me know if any additional code samples or references would be helpful.

Warm regards,
{{my_name}}
Portfolio: {{portfolio_url}} | GitHub: {{github_url}} | LinkedIn: {{linkedin_url}}`,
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
