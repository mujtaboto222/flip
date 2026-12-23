// The dentist's professional profile, kept in memory for the session (shown at once; refreshed in the background).
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { cleanProfile, emptyProfile, type Profile } from '../../shared/profile';
import { onLock } from './vault';

let memo: { uid: string; p: Profile } | null = null;
onLock.add(() => { memo = null; });

export const seenProfile = (uid: string) => memo?.uid === uid ? memo.p : null;
export const loadProfile = (uid: string) => getDoc(doc(db, 'profiles', uid)).then(s => cleanProfile(s.data() ?? {})).catch(() => emptyProfile())
  .then(p => { memo = { uid, p }; return p; });
