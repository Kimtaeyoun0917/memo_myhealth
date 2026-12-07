/**
 * Phase 0 Payload-First Security TDD specification for firestore.rules.
 * Verifies all 12 "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 *
 * Run against Firebase Emulator Suite when installed:
 *   npx firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: { uid: string; email_verified: boolean } | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing (Cross-User Create)',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: '/users/bob/records/rec_001',
    payload: { userId: 'bob', recordedAt: '2026-12-06T08:00', monthKey: '2026-12', categories: ['weight'], weightKg: 65 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Owner Field Mismatch',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: '/users/alice/records/rec_002',
    payload: { userId: 'bob', recordedAt: '2026-12-06T08:00', monthKey: '2026-12', categories: ['weight'], weightKg: 65 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    actor: { uid: 'alice', email_verified: false },
    operation: 'create',
    path: '/users/alice/records/rec_003',
    payload: { userId: 'alice', recordedAt: '2026-12-06T08:00', monthKey: '2026-12', categories: ['weight'], weightKg: 65 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Orphaned Record Without Parent Profile',
    actor: { uid: 'new_user_no_profile', email_verified: true },
    operation: 'create',
    path: '/users/new_user_no_profile/records/rec_004',
    payload: { userId: 'new_user_no_profile', recordedAt: '2026-12-06T08:00', monthKey: '2026-12', categories: ['weight'], weightKg: 65 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection (Ghost Field)',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: '/users/alice/records/rec_005',
    payload: { userId: 'alice', isAdmin: true, recordedAt: '2026-12-06T08:00', monthKey: '2026-12', categories: ['weight'], weightKg: 65 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning (Invalid Chars / Oversized ID)',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: `/users/alice/records/${'a'.repeat(140)}`,
    payload: { userId: 'alice', recordedAt: '2026-12-06T08:00', monthKey: '2026-12', categories: ['weight'], weightKg: 65 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Timestamp Forgery (Client Clock)',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: '/users/alice/records/rec_007',
    payload: { userId: 'alice', createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable Field Tampering (Update inputSource)',
    actor: { uid: 'alice', email_verified: true },
    operation: 'update',
    path: '/users/alice/records/rec_existing',
    payload: { inputSource: 'manual' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value Poisoning (Out-of-Range Weight)',
    actor: { uid: 'alice', email_verified: true },
    operation: 'update',
    path: '/users/alice/records/rec_existing',
    payload: { weightKg: 9999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Invalid Category Array Injection',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: '/users/alice/records/rec_010',
    payload: { userId: 'alice', categories: ['weight', 'injected_category'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized String Exhaustion',
    actor: { uid: 'alice', email_verified: true },
    operation: 'create',
    path: '/users/alice/records/rec_011',
    payload: { userId: 'alice', transcript: 'x'.repeat(2000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthorized Cross-User List / Get',
    actor: { uid: 'alice', email_verified: true },
    operation: 'list',
    path: '/users/bob/records',
    expected: 'PERMISSION_DENIED',
  },
];
