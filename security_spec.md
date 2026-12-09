# MailPulse Security Specification

## Data Invariants
1. **Strict Owner Isolation (PII Protection)**: Every document under `/users/{userId}` and its subcollections (`settings`, `filters`, `templates`, `messages`, `digests`) is strictly private to the authenticated user whose `request.auth.uid == userId`. No cross-user `get` or `list` access is permitted.
2. **Master Gate Parent Integrity**: No subcollection document (`settings`, `filters`, `templates`, `messages`, `digests`) can be read or written unless the parent `/users/{userId}` profile document exists and its `userId` equals `request.auth.uid`.
3. **Verified Email Mandate**: All write operations require `request.auth.token.email_verified == true`.
4. **Immutable Ownership & Temporal Integrity**: `userId` and `createdAt` are immutable after creation. `createdAt == request.time` is enforced on create; `updatedAt == request.time` is enforced on create and update.
5. **Terminal Action State Locking**: Once a `ChatMessage` proposal transitions its `actionStatus` to `'approved'` or `'dismissed'`, no further updates to that message are allowed.
6. **Bounded Payloads & Array Guarding**: Every string has an explicit `.size()` limit matching `firebase-blueprint.json`; `relatedEmailIds` is capped at 20 strings and `relatedEmails` is capped at 15 maps with index-0 type guards; all single-document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars).

## Dirty Dozen Adversarial Payloads
1. **Cross-User Profile Read**: Authenticated user `uid_B` attempts `get` on `/users/uid_A`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/uid_A`. Expected: `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User `uid_A` creates `/users/uid_A/filters/f1` with `userId: "uid_B"`. Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User `uid_A` creates `/users/uid_A/templates/t1` with an extra undeclared field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
5. **Orphaned Subcollection Write**: User `uid_A` writes `/users/uid_A/filters/f1` when parent `/users/uid_A` does not exist. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: User `uid_A` creates `/users/uid_A/filters/invalid..id$$$` with invalid characters or >128 length. Expected: `PERMISSION_DENIED`.
7. **Forged Client Timestamp**: User `uid_A` creates `/users/uid_A/digests/d1` with a backdated `createdAt` timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: User `uid_A` updates `/users/uid_A/filters/f1` attempting to alter `createdAt` or `userId`. Expected: `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: User `uid_A` updates `/users/uid_A/settings/preferences` setting `digestIntervalHours: 999` (out of 1–24 range) or a 5KB `userBio`. Expected: `PERMISSION_DENIED`.
10. **Terminal State Bypass**: User `uid_A` attempts to update a `ChatMessage` whose `actionStatus` is already `'approved'` back to `'pending'`. Expected: `PERMISSION_DENIED`.
11. **Unbounded Array / Invalid Element Type**: User `uid_A` creates a `ChatMessage` with `relatedEmailIds` containing 25 items or non-string element `[12345]`. Expected: `PERMISSION_DENIED`.
12. **Digest Mutation / Cross-User List**: User `uid_A` attempts to update an immutable `DigestReport`, or user `uid_B` attempts to `list` `/users/uid_A/messages`. Expected: `PERMISSION_DENIED`.
