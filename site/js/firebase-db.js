// Seul module qui parle à Firebase : connexion anonyme et accès à la Realtime Database.
// Il expose la même interface que memory-db.js, ce qui permet de tester roti-store.js sans Firebase.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {
  getAuth, signInAnonymously, GoogleAuthProvider, signInWithPopup, signOut,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {
  getDatabase, ref, onValue, get, set, update, remove, push, onDisconnect, runTransaction, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js';

export function createFirebaseDb(firebaseConfig) {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getDatabase(app);
  let uid = null;
  let offset = 0;

  return {
    TIMESTAMP: serverTimestamp(),
    get uid() { return uid; },

    /**
     * Connexion anonyme : l'identifiant est conservé par le navigateur (rechargements, onglets).
     * Une session Google de l'administrateur, si elle existe, est gardée telle quelle.
     */
    async start() {
      await auth.authStateReady();
      if (!auth.currentUser) await signInAnonymously(auth);
      uid = auth.currentUser.uid;
      onValue(ref(db, '.info/serverTimeOffset'), (snap) => { offset = snap.val() ?? 0; });
      return uid;
    },

    /** Adresse e-mail vérifiée du compte Google connecté (null en connexion anonyme). */
    get email() {
      const user = auth.currentUser;
      return user && !user.isAnonymous && user.emailVerified ? user.email : null;
    },

    /** Connexion Google (administrateur) ; la page est ensuite rechargée par l'appelant. */
    async signInAdmin() {
      await signInWithPopup(auth, new GoogleAuthProvider());
      uid = auth.currentUser.uid;
    },

    /** Retour à une connexion anonyme. */
    async signOutAdmin() {
      await signOut(auth);
      await signInAnonymously(auth);
      uid = auth.currentUser.uid;
    },

    serverNow() { return Date.now() + offset; },

    onValue(path, callback) {
      return onValue(ref(db, path), (snap) => callback(snap.val()), () => callback(null));
    },
    async get(path) { return (await get(ref(db, path))).val(); },
    set(path, value) { return set(ref(db, path), value); },
    update(path, patch) { return update(ref(db, path), patch); },
    remove(path) { return remove(ref(db, path)); },

    /** Transaction : `fn(valeur)` renvoie la nouvelle valeur, ou undefined pour abandonner. */
    async transaction(path, fn) {
      const result = await runTransaction(ref(db, path), fn);
      return result.committed;
    },

    /** Écrit `value` seulement si rien n'existe : les règles refusent d'écraser une valeur existante. */
    claim(path, value) {
      return set(ref(db, path), value).then(() => true, () => false);
    },

    onConnection(callback) {
      return onValue(ref(db, '.info/connected'), (snap) => callback(snap.val() === true));
    },

    /** Présence : une entrée par onglet sous `path`, retirée par le serveur à la déconnexion. */
    presence(path) {
      let current = null;
      let active = true;
      const open = async () => {
        current = push(ref(db, path));
        await onDisconnect(current).remove();
        await set(current, true);
      };
      const stop = onValue(ref(db, '.info/connected'), (snap) => {
        if (snap.val() === true && active) open().catch(() => {});
      });
      return async () => {
        active = false;
        stop();
        if (current) {
          await onDisconnect(current).cancel().catch(() => {});
          await remove(current).catch(() => {});
        }
      };
    },
  };
}
