/**
 * Dirty Dozen Security Test Suite Specification for MailPulse firestore.rules
 * Validates identity isolation, schema integrity, shadow-field blocking,
 * temporal integrity, terminal state locking, and array guarding.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: { uid: string; emailVerified: boolean };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-user profile read blocked',
    actor: { uid: 'uid_B', emailVerified: true },
    operation: 'get',
    path: '/users/uid_A',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write blocked',
    actor: { uid: 'uid_A', emailVerified: false },
    operation: 'create',
    path: '/users/uid_A',
    payload: {
      userId: 'uid_A',
      displayName: 'Test User',
      email: 'test@example.com',
      seededTemplates: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity spoofing on filter create blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'create',
    path: '/users/uid_A/filters/f1',
    payload: {
      userId: 'uid_B',
      label: 'Recruiter',
      matchType: 'domain',
      matchValue: 'stripe.com',
      action: 'priority',
      active: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on template blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'create',
    path: '/users/uid_A/templates/t1',
    payload: {
      userId: 'uid_A',
      title: 'Cold Pitch',
      category: 'recruiter',
      subject: 'Hello',
      body: 'Body text',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned subcollection write without parent profile blocked',
    actor: { uid: 'uid_orphan', emailVerified: true },
    operation: 'create',
    path: '/users/uid_orphan/filters/f1',
    payload: {
      userId: 'uid_orphan',
      label: 'Orphan',
      matchType: 'keyword',
      matchValue: 'interview',
      action: 'priority',
      active: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID poisoning with invalid characters blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'create',
    path: '/users/uid_A/filters/bad..id$$$',
    payload: {
      userId: 'uid_A',
      label: 'Bad ID',
      matchType: 'keyword',
      matchValue: 'test',
      action: 'mute',
      active: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Forged client timestamp on digest create blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'create',
    path: '/users/uid_A/digests/d1',
    payload: {
      userId: 'uid_A',
      status: 'all_clear',
      summary: 'No urgent emails',
      importantCount: 0,
      cleanupCount: 2,
      estimatedKbSaved: 42,
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable createdAt mutation on filter update blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'update',
    path: '/users/uid_A/filters/f1',
    payload: {
      createdAt: '2022-01-01T00:00:00Z',
      active: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value poisoning on settings digestIntervalHours blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'update',
    path: '/users/uid_A/settings/preferences',
    payload: {
      digestIntervalHours: 999,
      userBio: 'x'.repeat(2000),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal actionStatus revert on chat message blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'update',
    path: '/users/uid_A/messages/m_approved',
    payload: {
      actionStatus: 'pending',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unbounded or invalid relatedEmailIds array blocked',
    actor: { uid: 'uid_A', emailVerified: true },
    operation: 'create',
    path: '/users/uid_A/messages/m_bad_arr',
    payload: {
      userId: 'uid_A',
      role: 'assistant',
      content: 'Summary',
      actionKind: 'trash_emails',
      actionStatus: 'pending',
      draftTo: '',
      draftSubject: '',
      draftBody: '',
      draftThreadId: '',
      relatedEmailIds: [12345],
      relatedEmails: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Digest update and cross-user message list blocked',
    actor: { uid: 'uid_B', emailVerified: true },
    operation: 'list',
    path: '/users/uid_A/messages',
    expected: 'PERMISSION_DENIED',
  },
];
