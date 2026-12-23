// Chỉ dùng để chạy thử khi chưa có cấu hình Firebase.
const KEY = "lichranh-demo";
const read = () => JSON.parse(localStorage.getItem(KEY) || "{}");
const watchers = new Set();
const notify = () => watchers.forEach(f => f());
const write = change => {
  const all = read();
  change(all);
  localStorage.setItem(KEY, JSON.stringify(all));
  notify();
};
addEventListener("storage", e => e.key === KEY && notify());
const watch = f => { watchers.add(f); f(); return () => watchers.delete(f); };

export async function open() {
  let uid = sessionStorage.getItem("demo-uid");
  if (!uid) sessionStorage.setItem("demo-uid", (uid = crypto.randomUUID()));
  return {
    uid,
    async createEvent(data) {
      const id = crypto.randomUUID().slice(0, 12);
      write(a => { a[id] = { event: { ...data, owner: uid }, votes: {} }; });
      return id;
    },
    async updateEvent(id, data) { write(a => Object.assign(a[id].event, data)); },
    watchEvent: (id, next) => watch(() => next(read()[id]?.event ?? null)),
    watchVotes: (id, next) => watch(() =>
      next(Object.entries(read()[id]?.votes ?? {}).map(([who, v]) => ({ ...v, uid: who })))),
    async saveVote(id, data) { write(a => { a[id].votes[uid] = data; }); },
    async deleteVote(id, who) { write(a => { delete a[id].votes[who]; }); },
  };
}
