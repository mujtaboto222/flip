import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

let env: RulesTestEnvironment;
const alice = () => env.authenticatedContext('alice', { email_verified: true }).firestore();
const bob = () => env.authenticatedContext('bob', { email_verified: true }).firestore();
const unverified = () => env.authenticatedContext('alice', { email_verified: false }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-dental-portfolio',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'cases/c1'), { ownerId: 'alice', enc: 'x', assetIds: [], contentVersion: 1, updatedAt: new Date(0) });
    await setDoc(doc(db, 'portfolios/p1'), { ownerId: 'alice', slug: 'dr-a', activeVersion: null, encDraft: 'x', updatedAt: new Date(0) });
    await setDoc(doc(db, 'portfolios/p1/versions/v1'), { assetRefs: [] });
    await setDoc(doc(db, 'shares/p1'), { proofHash: 'h', mode: 'unlisted' });
    await setDoc(doc(db, 'subscriptions/alice'), { planId: 'free' });
    await setDoc(doc(db, 'plans/free'), { maxCases: 5 });
    await setDoc(doc(db, 'users/alice/private/keys'), { v: 1, keyCheck: 'k', wrappedByRecovery: 'w' });
  });
});

describe('default deny and cross-account isolation', () => {
  it('anonymous users read nothing private', async () => {
    await assertFails(getDoc(doc(anon(), 'cases/c1')));
    await assertFails(getDoc(doc(anon(), 'portfolios/p1')));
    await assertFails(getDoc(doc(anon(), 'shares/p1')));
    await assertFails(getDoc(doc(anon(), 'users/alice/private/keys')));
  });
  it('another user cannot read or edit my case, portfolio, versions or keys', async () => {
    await assertFails(getDoc(doc(bob(), 'cases/c1')));
    await assertFails(updateDoc(doc(bob(), 'cases/c1'), { enc: 'evil', updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(bob(), 'portfolios/p1')));
    await assertFails(getDoc(doc(bob(), 'portfolios/p1/versions/v1')));
    await assertFails(getDoc(doc(bob(), 'users/alice/private/keys')));
  });
  it('unknown collections are denied', async () => {
    await assertFails(setDoc(doc(alice(), 'anything/x'), { a: 1 }));
  });
});

describe('owner access', () => {
  it('owner reads and edits own case content', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'cases/c1')));
    await assertSucceeds(updateDoc(doc(alice(), 'cases/c1'), { enc: 'y', updatedAt: serverTimestamp() }));
  });
  it('owner cannot create or delete cases directly (plan limits live in Functions)', async () => {
    await assertFails(setDoc(doc(alice(), 'cases/c2'), { ownerId: 'alice', enc: 'x' }));
    await assertFails(deleteDoc(doc(alice(), 'cases/c1')));
  });
  it('owner cannot move a case to another account', async () => {
    await assertFails(updateDoc(doc(alice(), 'cases/c1'), { ownerId: 'bob', updatedAt: serverTimestamp() }));
  });
  it('unverified email cannot write clinical data', async () => {
    await assertFails(updateDoc(doc(unverified(), 'cases/c1'), { enc: 'y', updatedAt: serverTimestamp() }));
  });
});

describe('server-only fields', () => {
  it('owner cannot set publish pointer, slug or sharing', async () => {
    await assertFails(updateDoc(doc(alice(), 'portfolios/p1'), { activeVersion: 'v9', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(alice(), 'portfolios/p1'), { slug: 'taken', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(alice(), 'portfolios/p1'), { encDraft: 'z', updatedAt: serverTimestamp() }));
  });
  it('owner cannot write subscription, usage, shares, slugs or plans', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'subscriptions/alice')));
    await assertFails(setDoc(doc(alice(), 'subscriptions/alice'), { planId: 'premium' }));
    await assertFails(setDoc(doc(alice(), 'usage/alice'), { cases: 0 }));
    await assertFails(setDoc(doc(alice(), 'shares/p1'), { proofHash: 'mine' }));
    await assertFails(setDoc(doc(alice(), 'slugs/dr-a'), { pid: 'p1' }));
    await assertFails(setDoc(doc(alice(), 'plans/free'), { maxCases: 999 }));
    await assertFails(setDoc(doc(alice(), 'portfolios/p1/versions/v2'), { assetRefs: [] }));
  });
  it('country is a two-letter code', async () => {
    const make = (country: string) => setDoc(doc(alice(), 'users/alice'), { specialty: 'ortho', country, createdAt: serverTimestamp() });
    await assertFails(make('Saudi Arabia'));
    await assertSucceeds(make('SA'));
    await assertFails(updateDoc(doc(alice(), 'users/alice'), { country: 'sa', updatedAt: serverTimestamp() }));
  });
  it('a consent record says what it covers, and only the kinds we know', async () => {
    const add = (n: string, kind: string) => setDoc(doc(alice(), `consents/${n}`), { uid: 'alice', kind, caseId: 'p1', declarationVersion: 1, contentVersion: 1, accepted: true, acceptedAt: serverTimestamp() });
    await assertSucceeds(add('k1', 'public'));
    await assertSucceeds(add('k2', 'pdf'));
    await assertFails(add('k3', 'anything'));
  });
  it('only the suspended owner can read why, and nobody can lift it', async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'suspensions/alice'), { reason: 'test' }));
    await assertSucceeds(getDoc(doc(alice(), 'suspensions/alice')));
    await assertFails(getDoc(doc(bob(), 'suspensions/alice')));
    await assertFails(deleteDoc(doc(alice(), 'suspensions/alice')));
  });
  it('legal acceptance holds versions and the server time only', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice'), { specialty: 'ortho', legal: { terms: 1, privacy: 1, acceptedAt: new Date(0) }, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(alice(), 'users/alice'), { specialty: 'ortho', legal: { terms: 1, privacy: 1, acceptedAt: serverTimestamp(), ip: 'x' }, createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice'), { specialty: 'ortho', legal: { terms: 1, privacy: 1, acceptedAt: serverTimestamp() }, createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice'), { specialty: 'endo', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(alice(), 'users/alice'), { legal: { terms: 2, privacy: 2, acceptedAt: new Date(0) } }));
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice'), { legal: { terms: 2, privacy: 2, acceptedAt: serverTimestamp() }, updatedAt: serverTimestamp() }));
  });
  it('analytics are readable by the portfolio owner only and written by nobody', async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'analytics/p1/days/20261219'), { day: '20261219', opens: 1 }));
    await assertSucceeds(getDoc(doc(alice(), 'analytics/p1/days/20261219')));
    await assertFails(getDoc(doc(bob(), 'analytics/p1/days/20261219')));
    await assertFails(setDoc(doc(alice(), 'analytics/p1/days/20261219'), { opens: 99 }));
    await assertFails(getDoc(doc(alice(), 'internal/analyticsKey')));
    await assertFails(getDoc(doc(alice(), 'analyticsSeen/x')));
  });
  it('users doc cannot carry a plan or role', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice'), { specialty: 'ortho', plan: 'premium', createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice'), { specialty: 'ortho', createdAt: serverTimestamp() }));
  });
  it('plans are publicly readable', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'plans/free')));
  });
});

describe('keys and consents', () => {
  it('key check value cannot be swapped', async () => {
    await assertFails(updateDoc(doc(alice(), 'users/alice/private/keys'), { keyCheck: 'other' }));
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/private/keys'), { wrappedByPassphrase: 'p', updatedAt: serverTimestamp() }));
  });
  it('consents are append-only and must be accepted', async () => {
    const ok = { uid: 'alice', caseId: 'c1', declarationVersion: 1, contentVersion: 1, accepted: true, acceptedAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(alice(), 'consents/k1'), ok));
    await assertFails(setDoc(doc(alice(), 'consents/k2'), { ...ok, accepted: false }));
    await assertFails(setDoc(doc(alice(), 'consents/k3'), { ...ok, uid: 'bob' }));
    await assertFails(updateDoc(doc(alice(), 'consents/k1'), { accepted: false }));
    await assertFails(deleteDoc(doc(alice(), 'consents/k1')));
  });
  it('assets cannot be created or changed by clients (quota lives in registerAsset)', async () => {
    await assertFails(setDoc(doc(alice(), 'assets/a1'), { ownerId: 'alice', variants: {}, wrappedDEK: 'w', createdAt: serverTimestamp() }));
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'assets/a1'), { ownerId: 'alice', variants: {}, wrappedDEK: 'w' }); });
    await assertSucceeds(getDoc(doc(alice(), 'assets/a1')));
    await assertFails(updateDoc(doc(alice(), 'assets/a1'), { wrappedDEK: 'x' }));
    await assertFails(getDoc(doc(bob(), 'assets/a1')));
  });
});
