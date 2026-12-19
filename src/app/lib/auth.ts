// Authentication (Firebase Auth). Separate from encryption: signing in or resetting a password
// never gives access to encrypted content; that needs the vault passphrase or recovery key.
import { useSyncExternalStore } from 'react';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, onIdTokenChanged, reauthenticateWithPopup,
  reauthenticateWithCredential, EmailAuthProvider, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '../../shared/firebase';
import { clearSealedCache } from './cases';
import { forgetDevice } from '../../crypto/device';

export type Session =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User; verified: boolean; onboarded: boolean };

let session: Session = { status: 'loading' };
const listeners = new Set<() => void>();
const set = (s: Session) => { session = s; listeners.forEach(l => l()); };

const isVerified = (u: User) => u.emailVerified || u.providerData.some(p => p.providerId === 'google.com');

async function refresh(user: User | null) {
  if (!user) return set({ status: 'signed-out' });
  const verified = isVerified(user);
  let onboarded = false;
  try { onboarded = (await getDoc(doc(db, 'users', user.uid))).data()?.onboarded === true; } catch { /* rules deny until created */ }
  set({ status: 'signed-in', user, verified, onboarded });
}
onIdTokenChanged(auth, u => { void refresh(u); });

export const useSession = () =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => session);
export const reloadSession = async () => { await auth.currentUser?.reload(); await auth.currentUser?.getIdToken(true); await refresh(auth.currentUser); };

const google = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
const continueUrl = () => ({ url: location.origin + '/signin', handleCodeInApp: false });

export const signInEmail = (email: string, pw: string) => signInWithEmailAndPassword(auth, email.trim(), pw);
export const signInGoogle = () => signInWithPopup(auth, google());
export async function signUpEmail(email: string, pw: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), pw);
  await sendEmailVerification(cred.user, continueUrl());
  return cred;
}
export const resendVerification = () => auth.currentUser ? sendEmailVerification(auth.currentUser, continueUrl()) : Promise.resolve();
export const sendReset = (email: string) => sendPasswordResetEmail(auth, email.trim(), continueUrl());
/** Signing out also forgets this device's remembered vault key, so the next person on this computer cannot open cases. */
export async function signOutNow() {
  const uid = auth.currentUser?.uid;
  if (uid) await forgetDevice(uid).catch(() => undefined);
  await clearSealedCache().catch(() => undefined);
  await signOut(auth);
}

/** Account deletion needs a fresh sign-in (the server checks it was within 5 minutes). */
export async function deleteAccount(password?: string) {
  const u = auth.currentUser;
  if (!u) return;
  if (u.providerData.some(p => p.providerId === 'google.com')) await reauthenticateWithPopup(u, google());
  else if (password && u.email) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
  await u.getIdToken(true);   // carry the new sign-in time
  // The server removes every case, photo, portfolio and link, then the sign-in itself.
  await httpsCallable(functions, 'deleteMyAccount')({});
  await forgetDevice(u.uid).catch(() => undefined);
  await clearSealedCache().catch(() => undefined);
  await signOut(auth).catch(() => undefined);
}
