// Grant or remove the admin role. Run by the project owner with their own Google credentials, e.g. in
// Cloud Shell or after `gcloud auth application-default login`:
//   cd functions && node scripts/grant-admin.mjs <project-id> <email> [--remove]
// The person must sign out and in again (or wait up to an hour) for the change to reach their browser.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const [projectId, email, flag] = process.argv.slice(2);
if (!projectId || !email) { console.error('Usage: node scripts/grant-admin.mjs <project-id> <email> [--remove]'); process.exit(1); }
initializeApp({ credential: applicationDefault(), projectId });
const user = await getAuth().getUserByEmail(email);
const admin = flag !== '--remove';
await getAuth().setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin });
// The role document gives the account every feature without plan limits (read by the Functions only).
await getFirestore().doc(`roles/${user.uid}`).set({ admin, updatedAt: FieldValue.serverTimestamp() });
await getFirestore().collection('auditLogs').add({ actor: 'command-line', action: admin ? 'grant-admin' : 'remove-admin', target: `user:${user.uid}`, reason: '', at: FieldValue.serverTimestamp() });
console.log(`${email} is ${admin ? 'now' : 'no longer'} an administrator of ${projectId}.`);
