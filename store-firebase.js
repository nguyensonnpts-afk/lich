import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

export async function open() {
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);
  const auth = getAuth(app);
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const uid = user.uid;
  const event = id => doc(db, "events", id);
  const vote = (id, who) => doc(db, "events", id, "votes", who);

  return {
    uid,
    async createEvent(data) {
      const ref = doc(collection(db, "events"));
      await setDoc(ref, { ...data, owner: uid, createdAt: serverTimestamp() });
      return ref.id;
    },
    updateEvent: (id, data) => updateDoc(event(id), data),
    watchEvent: (id, next, fail) =>
      onSnapshot(event(id), s => {
        // Bản đệm trống chưa có nghĩa là sự kiện không tồn tại.
        if (s.exists() || !s.metadata.fromCache) next(s.exists() ? s.data() : null);
      }, fail),
    watchVotes: (id, next, fail) =>
      onSnapshot(collection(db, "events", id, "votes"),
        s => next(s.docs.map(d => ({ ...d.data(), uid: d.id }))), fail),
    saveVote: (id, data) => setDoc(vote(id, uid), { ...data, updatedAt: serverTimestamp() }),
    deleteVote: (id, who) => deleteDoc(vote(id, who)),
  };
}
