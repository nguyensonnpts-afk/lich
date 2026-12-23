import { firebaseConfig } from "./config.js";

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

/* ---------- Ngày giờ: khóa ngày "YYYY-MM-DD", ô = số thứ tự nửa tiếng trong ngày ---------- */
const FIRST_DAY = "2026-12-01";
const pad = n => String(n).padStart(2, "0");
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = key => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d); };
const mondayOf = key => addDays(key, -((dateOf(key).getDay() + 6) % 7));
const today = () => keyOf(new Date());
const firstOpen = () => (today() > FIRST_DAY ? today() : FIRST_DAY);
const DOW = ["CN", "Th 2", "Th 3", "Th 4", "Th 5", "Th 6", "Th 7"];
const dm = key => { const d = dateOf(key); return `${d.getDate()}/${d.getMonth() + 1}`; };
const dayName = key => `${DOW[dateOf(key).getDay()]}, ${dm(key)}`;
const clock = slot => `${slot >> 1}:${slot % 2 ? "30" : "00"}`;

/* ---------- Bộ nhớ riêng của máy (có thể bị trình duyệt chặn) ---------- */
const local = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bỏ qua */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* bỏ qua */ } },
};

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 3500);
}
function message(title, text) {
  for (const id of ["home", "event"]) $(id).hidden = true;
  $("msg-title").textContent = title;
  $("msg-text").textContent = text;
  $("message").hidden = false;
}
const withTimeout = promise => Promise.race([
  promise,
  new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 12000)),
]);

function fillHours(from, to, a, b) {
  from.replaceChildren(...Array.from({ length: 24 }, (_, h) => new Option(`${h}:00`, h)));
  to.replaceChildren(...Array.from({ length: 24 }, (_, h) => new Option(`${h + 1}:00`, h + 1)));
  from.value = a;
  to.value = b;
}
function readEvent(p) {
  const data = {
    title: $(`${p}-title`).value.trim(), desc: $(`${p}-desc`).value.trim(),
    from: +$(`${p}-from`).value, to: +$(`${p}-to`).value,
  };
  if (!data.title) return toast("Bạn chưa nhập tên sự kiện."), null;
  if (data.from >= data.to) return toast("Giờ kết thúc phải sau giờ bắt đầu."), null;
  return data;
}

/* ---------- Mặt đồng hồ 24 giờ, 12 giờ trưa ở trên cùng ---------- */
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const initial = name => [...name.trim().split(/\s+/).at(-1)][0].toLocaleUpperCase("vi");
const svg = (tag, attrs, text) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text !== undefined) n.textContent = text;
  return n;
};
const polar = (r, hour) => {
  const a = (hour - 12) * Math.PI / 12;
  return `${(200 + r * Math.sin(a)).toFixed(2)} ${(200 - r * Math.cos(a)).toFixed(2)}`;
};
const arc = (r, from, to) => `M${polar(r, from)}A${r} ${r} 0 ${to - from > 12 ? 1 : 0} 1 ${polar(r, to)}`;
function drawFace(dial) {
  const ticks = svg("g", { class: "ticks" });
  for (let i = 0; i < 144; i++) {
    const h = i / 6, big = i % 18 === 0;
    ticks.append(svg("path", { d: `M${polar(big ? 180 : i % 6 ? 189 : 185, h)}L${polar(195, h)}`, class: big ? "big" : "" }));
  }
  dial.append(ticks);
  for (let h = 0; h < 24; h += 3) {
    const [x, y] = polar(165, h).split(" ");
    dial.append(svg("text", { x, y: +y + 5, class: "num" }, h));
  }
  const hand = svg("g", { class: "hand" });
  hand.append(svg("path", { d: "M200 22V-4" }), svg("circle", { cx: 200, cy: -6, r: 3 }));
  const tick = () => {
    const d = new Date();
    hand.setAttribute("transform", `rotate(${(d.getHours() + d.getMinutes() / 60 - 12) * 15} 200 200)`);
  };
  tick();
  setInterval(tick, 60000);
  dial.append(hand);
}

/* ---------- Hiệu ứng cuộn ---------- */
function onScroll(fn) {
  let queued = false;
  const run = () => { queued = false; fn(); };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  fn();
}
function revealOnScroll() {
  if (calm.matches) return;
  const seen = new IntersectionObserver(list => list.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
  }), { rootMargin: "0px 0px -8%" });
  for (const n of document.querySelectorAll(".reveal")) { n.classList.add("wait"); seen.observe(n); }
}

/* ---------- Trang tạo sự kiện ---------- */
function startHome(store) {
  document.body.classList.add("at-home");
  $("home").hidden = false;
  fillHours($("c-from"), $("c-to"), 8, 22);
  const recent = local.get("recent", []);
  $("recent").hidden = !recent.length;
  $("recent-list").replaceChildren(...recent.map(r =>
    el("li", {}, el("a", { href: `?e=${encodeURIComponent(r.id)}`, textContent: r.title }))));
  startTale();
  $("create").addEventListener("submit", async e => {
    e.preventDefault();
    const data = readEvent("c");
    if (!data) return;
    const btn = e.submitter ?? $("create").querySelector(".primary");
    btn.disabled = true;
    try {
      location.href = `?e=${await withTimeout(store.createEvent(data))}`;
    } catch (err) {
      console.error(err);
      toast("Chưa tạo được sự kiện. Kiểm tra mạng rồi thử lại.");
      btn.disabled = false;
    }
  });
}

// Mặt đồng hồ đứng yên khi cuộn: ba vòng giờ rảnh hiện dần rồi lộ ra khoảng chung.
function startTale() {
  const dial = $("tale-dial"), steps = [...document.querySelectorAll(".step")];
  drawFace(dial);
  revealOnScroll();
  const shared = svg("path", { d: `${arc(146, 19, 21)}L${polar(62, 21)}A62 62 0 0 0 ${polar(62, 19)}Z`, class: "shared" });
  dial.append(shared);
  const rings = [[136, [[17, 22]]], [112, [[8, 11], [19, 23]]], [88, [[13, 15], [18, 21]]]].map(([r, spans]) => {
    dial.append(svg("circle", { cx: 200, cy: 200, r, class: "track" }));
    return spans.map(([a, b]) => {
      const p = svg("path", { d: arc(r, a, b), class: "span", pathLength: 1 });
      dial.append(p);
      return p;
    });
  });
  const time = svg("text", { x: 200, y: 197, class: "big-text" }, "19–21");
  const note = svg("text", { x: 200, y: 218, class: "small-text" }, "3/3 người rảnh");
  dial.append(time, note);
  const ticks = dial.querySelector(".ticks");
  onScroll(() => {
    // Mỗi bước chạy từ 0 đến 1 khi chữ của nó đi từ mép dưới lên giữa màn hình.
    const done = steps.map(s => clamp((innerHeight - s.getBoundingClientRect().top) / (innerHeight * .75)));
    const draw = [done[0], clamp(done[1] * 2), clamp(done[1] * 2 - 1)];
    rings.forEach((ring, i) => ring.forEach(p => { p.style.strokeDashoffset = 1 - draw[i]; p.style.opacity = draw[i] ? 1 : 0; }));
    const end = clamp(done[2] * 1.6 - .6);
    for (const n of [shared, time, note]) n.style.opacity = end;
    if (!calm.matches) ticks.style.transform = `rotate(${scrollY / 12}deg)`;
    document.body.classList.toggle("light", done[0] > .55);
  });
  $("to-top").onclick = () => {
    scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
    $("c-title").focus({ preventScroll: true });
  };
}

/* ---------- Trang sự kiện ---------- */
function startEvent(store, id) {
  let event = null, votes = [];
  let week = mondayOf(firstOpen());
  let mine = null;          // Map ngày -> Set ô, khác null khi đang chọn giờ
  let history = [];
  let focusUid = null;      // chỉ xem lịch của một người
  let picked = null;        // ô đang xem chi tiết: {key, slot}
  let cells = new Map();    // "ngày|ô" -> phần tử
  let built = "";           // lưới đang vẽ cho tuần/chế độ nào
  let best = null;          // khoảng giờ nhiều người rảnh nhất
  const draftKey = `draft-${id}`;

  const toMap = slots => new Map(Object.entries(slots ?? {}).map(([k, v]) => [k, new Set(v)]));
  const toSlots = map => Object.fromEntries(
    [...map].filter(([, s]) => s.size).map(([k, s]) => [k, [...s].sort((a, b) => a - b)]));
  const clone = map => new Map([...map].map(([k, s]) => [k, new Set(s)]));
  const myVote = () => votes.find(v => v.uid === store.uid);
  const weekDays = () => Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const isOpen = key => key >= firstOpen();
  const inHours = s => s >= event.from * 2 && s < event.to * 2;
  const freeAt = (key, slot, list = votes) => list.filter(v => v.slots?.[key]?.includes(slot));

  function saveDraft() {
    local.set(draftKey, { slots: toSlots(mine), name: $("name").value, note: $("note").value });
  }

  /* --- Vẽ --- */
  function buildGrid() {
    const days = weekDays();
    const wanted = [week, event.from, event.to, !!mine, today()].join();
    if (wanted === built) return paint();
    built = wanted;
    $("range").textContent = `${dm(days[0])} – ${dm(days[6])}/${dateOf(days[6]).getFullYear()}`;
    $("prev").disabled = week <= mondayOf(FIRST_DAY);
    $("date").value = days.find(isOpen) ?? days[6];
    $("days").replaceChildren(el("span"), ...days.map(key => {
      const b = el("button", { type: "button", disabled: !mine || !isOpen(key) },
        DOW[dateOf(key).getDay()], el("b", { textContent: dateOf(key).getDate() }));
      b.dataset.day = key;
      b.classList.toggle("today", key === today());
      b.classList.toggle("off", !isOpen(key));
      if (mine) b.title = "Chọn hoặc bỏ cả ngày";
      return b;
    }));
    cells = new Map();
    const out = [];
    for (let s = event.from * 2; s < event.to * 2; s++) {
      if (s % 2 === 0) out.push(el("span", { className: "hour", textContent: clock(s) }));
      for (const key of days) {
        const c = el("button", { type: "button", className: "cell" });
        c.dataset.key = key;
        c.dataset.slot = s;
        c.classList.toggle("half", s % 2 === 1);
        c.classList.toggle("past", !isOpen(key));
        cells.set(`${key}|${s}`, c);
        out.push(c);
      }
    }
    $("grid").replaceChildren(...out);
    $("grid").classList.toggle("edit", !!mine);
    paint();
  }

  function heat(level) {
    // Hồng nhạt -> đỏ rượu; người rảnh nhiều nhất là đậm nhất.
    const stops = [[247, 221, 217], [205, 104, 120], [78, 14, 36]];
    const at = level < .6 ? [0, level / .6] : [1, (level - .6) / .4];
    const mix = stops[at[0]].map((v, i) => Math.round(v + (stops[at[0] + 1][i] - v) * at[1]));
    return `rgb(${mix})`;
  }
  const shown = () => (focusUid ? votes.filter(v => v.uid === focusUid) : votes);
  function maxFree() {
    let max = 0;
    const tally = new Map();
    for (const v of shown()) for (const [k, list] of Object.entries(v.slots ?? {}))
      for (const s of list) if (inHours(s)) {
        const n = (tally.get(`${k}|${s}`) ?? 0) + 1;
        tally.set(`${k}|${s}`, n);
        max = Math.max(max, n);
      }
    return max;
  }

  function paint(preview) {
    const list = mine ? votes.filter(v => v.uid !== store.uid) : shown();
    const max = mine ? 0 : maxFree();
    for (const [ref, c] of cells) {
      const key = c.dataset.key, slot = +c.dataset.slot;
      const n = freeAt(key, slot, list).length;
      let on = !!mine?.get(key)?.has(slot);
      if (preview?.has(ref)) on = preview.get(ref);
      c.classList.toggle("mine", on);
      c.classList.toggle("sel", !mine && picked?.key === key && picked.slot === slot);
      c.textContent = mine && n ? n : "";
      c.style.background = !mine && n ? heat(max === 1 ? 1 : (n - 1) / (max - 1)) : "";
      const when = `${dayName(key)} ${clock(slot)}`;
      c.setAttribute("aria-label", mine ? `${when}, ${n} người khác rảnh` : `${when}, ${n} người rảnh`);
      if (mine) c.setAttribute("aria-pressed", on); else c.removeAttribute("aria-pressed");
    }
    if (mine) {
      const s = Object.values(toSlots(mine)).reduce((a, x) => a + x.length, 0);
      const weeks = new Set(Object.keys(toSlots(mine)).map(mondayOf)).size;
      $("sum").textContent = s ? `Đã chọn ${String(s / 2).replace(".", ",")} giờ trong ${weeks} tuần.` : "Bạn chưa chọn khung giờ nào.";
      $("undo").disabled = !history.length;
    } else {
      $("legend").replaceChildren("Ít người rảnh", el("i"), max ? `Nhiều nhất: ${max}/${votes.length} người` : "Nhiều người rảnh");
    }
    showDetail();
    showDial();
    showWeeks();
  }

  function showDetail() {
    $("detail").hidden = !picked || !!mine;
    if (!picked || mine) return;
    const free = freeAt(picked.key, picked.slot);
    const busy = votes.filter(v => !free.includes(v));
    const names = l => l.map(v => v.name).join(", ");
    $("detail").textContent = `${dayName(picked.key)}, ${clock(picked.slot)}–${clock(picked.slot + 1)}\n`
      + (free.length ? `Rảnh (${free.length}): ${names(free)}` : "Chưa có ai rảnh")
      + (busy.length ? `\nChưa rảnh (${busy.length}): ${names(busy)}` : "");
  }

  function showWeeks() {
    const weeks = new Set();
    const add = slots => Object.entries(slots ?? {}).forEach(([k, s]) => s.length && weeks.add(mondayOf(k)));
    if (mine) add(toSlots(mine)); else votes.forEach(v => add(v.slots));
    $("weeks").replaceChildren(...[...weeks].sort().map(w => {
      const b = el("button", { type: "button", textContent: `${dm(w)} – ${dm(addDays(w, 6))}` });
      b.setAttribute("aria-current", w === week);
      b.onclick = () => go(w);
      return b;
    }));
  }

  function showSide() {
    const runs = [];
    const days = new Set(votes.flatMap(v => Object.keys(v.slots ?? {})));
    for (const key of days) {
      if (key < today()) continue;
      let run = null;
      for (let s = event.from * 2; s < event.to * 2; s++) {
        const free = freeAt(key, s);
        const who = free.map(v => v.uid).join();
        if (run && who === run.who) { run.end = s + 1; continue; }
        run = free.length ? { key, start: s, end: s + 1, who, names: free.map(v => v.name) } : null;
        if (run) runs.push(run);
      }
    }
    runs.sort((a, b) => b.names.length - a.names.length || (b.end - b.start) - (a.end - a.start) || a.key.localeCompare(b.key));
    $("best").replaceChildren(...(runs.length ? runs.slice(0, 5).map(r => {
      const b = el("button", { type: "button" },
        el("b", {}, el("span", { textContent: dayName(r.key) }), " ", el("span", { textContent: `${clock(r.start)}–${clock(r.end)}` })),
        `${r.names.length}/${votes.length} người rảnh`);
      b.onclick = () => {
        if (!mine) picked = { key: r.key, slot: r.start };
        go(mondayOf(r.key));
        $("days").scrollIntoView({ block: "start" });
      };
      return el("li", {}, b);
    }) : [el("li", { className: "empty", textContent: "Chưa có ai vote. Gửi link cho nhóm để bắt đầu." })]));

    $("people").replaceChildren(...(votes.length ? votes.map(v => {
      const face = el("span", { className: "face", textContent: initial(v.name) });
      const text = el("span", {}, v.uid === store.uid ? `${v.name} (bạn)` : v.name);
      if (v.note) text.append(el("small", { textContent: v.note }));
      const who = el("button", { type: "button", className: "who" }, face, text);
      who.setAttribute("aria-pressed", focusUid === v.uid);
      who.title = "Chỉ xem lịch của người này";
      who.onclick = () => focusOn(v.uid);
      const li = el("li", {}, who);
      if (event.owner === store.uid || v.uid === store.uid) li.append(deleteButton(v));
      return li;
    }) : [el("li", { className: "empty", textContent: "Chưa có ai." })]));
    $("count").textContent = votes.length ? `${votes.length} người đã vote` : "Chưa có ai vote";
    best = runs[0] ?? null;
    showCrew();
    showDial();
  }

  function showCrew() {
    $("crew").replaceChildren(...votes.slice(0, 9).map(v => {
      const b = el("button", { type: "button", className: "face", textContent: initial(v.name), title: v.name });
      b.setAttribute("aria-label", `Xem lịch của ${v.name}`);
      b.setAttribute("aria-pressed", focusUid === v.uid);
      b.onclick = () => focusOn(v.uid);
      return b;
    }), votes.length > 9 ? `+${votes.length - 9}` : "");
  }

  // Vòng 24 giờ của một ngày: ô đang xem, hoặc ngày có giờ đẹp nhất.
  const dial = $("day-dial");
  drawFace(dial);
  const segs = Array.from({ length: 48 }, (_, s) => {
    const p = svg("path", { d: arc(128, s / 2 + .04, s / 2 + .46), class: "seg" });
    p.style.transitionDelay = `${s * 14}ms`;
    dial.append(p);
    return p;
  });
  const [dayText, timeText, freeText] = [[172, "small-text"], [211, "big-text"], [236, "small-text"]].map(([y, c]) => {
    const t = svg("text", { x: 200, y, class: c });
    dial.append(t);
    return t;
  });
  function showDial() {
    const at = picked && !mine ? { key: picked.key, start: picked.slot, end: picked.slot + 1 } : best;
    const count = s => (at ? freeAt(at.key, s).length : 0);
    const max = Math.max(1, ...segs.map((_, s) => count(s)));
    segs.forEach((p, s) => { p.style.strokeOpacity = count(s) ? .25 + .75 * count(s) / max : .07; });
    dayText.textContent = at ? dayName(at.key) : "Chưa có";
    timeText.textContent = at ? `${clock(at.start)}–${clock(at.end)}` : "giờ chung";
    freeText.textContent = at ? `${count(at.start)}/${votes.length} người rảnh` : "";
    $("day-label").textContent = `${dayText.textContent} ${timeText.textContent} ${freeText.textContent}`;
  }
  function focusOn(uid) {
    if (mine) return toast("Lưu hoặc hủy phần đang chọn trước nhé.");
    focusUid = focusUid === uid ? null : uid;
    render();
  }

  function deleteButton(v) {
    const b = el("button", { type: "button", className: "del", textContent: "Xóa" });
    b.setAttribute("aria-label", `Xóa vote của ${v.name}`);
    b.onclick = async () => {
      if (!b.dataset.sure) {
        b.dataset.sure = "1";
        b.textContent = "Xóa thật?";
        setTimeout(() => { delete b.dataset.sure; b.textContent = "Xóa"; }, 4000);
        return;
      }
      try { await withTimeout(store.deleteVote(id, v.uid)); } catch (e) { console.error(e); toast("Chưa xóa được. Thử lại nhé."); }
    };
    return b;
  }

  function render() {
    $("title").textContent = $("bar-title").textContent = event.title;
    $("desc").textContent = event.desc;
    $("desc").hidden = !event.desc;
    document.title = `${event.title} | Tìm thời gian rảnh`;
    $("settings").hidden = event.owner !== store.uid;
    if (focusUid && !votes.some(v => v.uid === focusUid)) focusUid = null;
    const one = votes.find(v => v.uid === focusUid);
    $("cal-title").textContent = mine ? "Chọn giờ rảnh của bạn" : one ? `Lịch rảnh của ${one.name}` : "Lịch rảnh cả nhóm";
    $("hint").textContent = mine
      ? (matchMedia("(pointer: coarse)").matches
        ? "Chạm để chọn một ô, nhấn giữ rồi vuốt để chọn nhiều ô. Chạm vào tên ngày để chọn cả ngày."
        : "Bấm rồi kéo để chọn nhiều ô. Bấm vào tên ngày để chọn cả ngày.") + " Bấm ‹ › để sang tuần khác, giờ đã chọn vẫn được giữ."
      : "Màu càng đậm càng nhiều người rảnh. Bấm vào một ô để xem ai rảnh.";
    $("bar-vote").textContent = mine ? "Lưu vote" : myVote() ? "Sửa vote" : "Vote";
    $("editing").hidden = $("tools").hidden = $("form").hidden = !mine;
    $("vote").hidden = $("legend").hidden = !!mine;
    $("vote").textContent = myVote() ? "Sửa vote của bạn" : "Vote lịch rảnh";
    showSide();
    buildGrid();
  }

  function go(w) {
    const old = week;
    week = w < mondayOf(FIRST_DAY) ? mondayOf(FIRST_DAY) : w;
    buildGrid();
    if (week !== old && !calm.matches)
      for (const n of [$("days"), $("grid")])
        n.animate([{ transform: `translateX(${week > old ? 28 : -28}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
          { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  /* --- Chọn giờ --- */
  function change(fn) {
    history.push(clone(mine));
    if (history.length > 50) history.shift();
    fn();
    saveDraft();
    paint();
  }
  const setSlot = (key, slot, on) => {
    if (!mine.has(key)) mine.set(key, new Set());
    mine.get(key)[on ? "add" : "delete"](slot);
  };

  // Kéo tạo hình chữ nhật từ ô đầu đến ô hiện tại; ô đầu quyết định là chọn hay bỏ.
  let drag = null;
  function rect(to) {
    const days = weekDays(), out = new Map();
    const [d1, d2] = [days.indexOf(drag.key), days.indexOf(to.key)].sort((a, b) => a - b);
    const [s1, s2] = [drag.slot, to.slot].sort((a, b) => a - b);
    for (let d = d1; d <= d2; d++) if (isOpen(days[d]))
      for (let s = s1; s <= s2; s++) out.set(`${days[d]}|${s}`, drag.on);
    return out;
  }
  const infoOf = node => {
    const c = node?.closest?.(".cell");
    return c && { key: c.dataset.key, slot: +c.dataset.slot };
  };
  function beginDrag(at) {
    drag = { ...at, on: !mine.get(at.key)?.has(at.slot) };
    drag.area = rect(at);
    paint(drag.area);
  }
  function moveDrag(x, y) {
    const at = infoOf(document.elementFromPoint(x, y));
    if (!at) return;
    drag.area = rect(at);
    paint(drag.area);
  }
  function endDrag() {
    const area = drag.area;
    drag = null;
    change(() => area.forEach((on, ref) => { const [k, s] = ref.split("|"); setSlot(k, +s, on); }));
  }
  function cancelDrag() { if (drag) { drag = null; paint(); } }

  const grid = $("grid");
  grid.addEventListener("mousedown", e => {
    const at = infoOf(e.target);
    if (e.button || !mine || !at || !isOpen(at.key)) return;
    beginDrag(at);
  });
  addEventListener("mousemove", e => { if (drag && !touch) moveDrag(e.clientX, e.clientY); });
  addEventListener("mouseup", () => { if (drag && !touch) endDrag(); });

  // Cảm ứng: vuốt thường để cuộn trang, nhấn giữ mới bắt đầu tô.
  let touch = null;
  const dropTouch = () => { clearTimeout(touch?.timer); touch = null; };
  grid.addEventListener("touchstart", e => {
    if (!mine) return;
    if (e.touches.length > 1) { dropTouch(); cancelDrag(); return; }
    const at = infoOf(e.target), t = e.touches[0];
    if (!at || !isOpen(at.key)) return;
    touch = { at, x: t.clientX, y: t.clientY };
    touch.timer = setTimeout(() => { beginDrag(at); navigator.vibrate?.(15); }, 220);
  }, { passive: true });
  grid.addEventListener("touchmove", e => {
    if (!touch) return;
    const t = e.touches[0];
    if (drag) { e.preventDefault(); moveDrag(t.clientX, t.clientY); }
    else if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 8) dropTouch();
  }, { passive: false });
  grid.addEventListener("touchend", e => {
    if (!touch) return;
    e.preventDefault();
    if (!drag) beginDrag(touch.at);
    dropTouch();
    endDrag();
  });
  grid.addEventListener("touchcancel", () => { dropTouch(); cancelDrag(); });
  grid.addEventListener("contextmenu", e => { if (mine) e.preventDefault(); });
  grid.addEventListener("click", e => {
    const at = infoOf(e.target);
    if (!at) return;
    if (!mine) { picked = at; paint(); return; }
    // detail 0 = bấm bằng bàn phím; chuột và cảm ứng đã xử lý ở trên.
    if (e.detail === 0 && isOpen(at.key)) change(() => setSlot(at.key, at.slot, !mine.get(at.key)?.has(at.slot)));
  });

  $("days").addEventListener("click", e => {
    const key = e.target.closest("button")?.dataset.day;
    if (!key || !mine) return;
    const all = [];
    for (let s = event.from * 2; s < event.to * 2; s++) all.push(s);
    const on = !all.every(s => mine.get(key)?.has(s));
    change(() => all.forEach(s => setSlot(key, s, on)));
  });

  $("copy").onclick = () => {
    const from = weekDays().filter(k => mine.get(k)?.size);
    if (!from.length) return toast("Tuần này chưa chọn giờ nào để chép.");
    change(() => from.forEach(k => mine.get(k).forEach(s => setSlot(addDays(k, 7), s, true))));
    go(addDays(week, 7));
    toast("Đã chép sang tuần này.");
  };
  $("clear").onclick = () => change(() => weekDays().forEach(k => mine.delete(k)));
  $("undo").onclick = () => { mine = history.pop(); saveDraft(); paint(); };

  function startEditing() {
    const draft = local.get(draftKey, null), saved = myVote();
    mine = toMap(draft?.slots ?? saved?.slots);
    history = [];
    focusUid = picked = null;
    $("name").value = draft?.name || saved?.name || local.get("name", "");
    $("note").value = draft?.note ?? saved?.note ?? "";
    render();
  }
  $("vote").onclick = () => { startEditing(); $("cal-title").scrollIntoView({ block: "start" }); };
  $("cancel").onclick = () => { mine = null; local.del(draftKey); render(); };
  for (const f of ["name", "note"]) $(f).addEventListener("input", saveDraft);
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("name").value.trim(), slots = toSlots(mine);
    if (!name) return toast("Bạn chưa nhập tên.");
    if (!Object.keys(slots).length) return toast("Bạn chưa chọn khung giờ nào.");
    $("save").disabled = true;
    $("save").textContent = "Đang lưu…";
    try {
      await withTimeout(store.saveVote(id, { name, note: $("note").value.trim(), slots }));
      local.set("name", name);
      local.del(draftKey);
      mine = null;
      render();
      $("cal-title").scrollIntoView({ block: "start" });
      toast("Đã lưu vote của bạn.");
    } catch (err) {
      console.error(err);
      toast("Chưa lưu được. Giờ bạn chọn vẫn còn, kiểm tra mạng rồi bấm lại nhé.");
    } finally {
      $("save").disabled = false;
      $("save").textContent = "Xác nhận vote";
    }
  });

  /* --- Hiệu ứng cuộn --- */
  const head = document.querySelector(".head");
  revealOnScroll();
  onScroll(() => {
    if (!head.offsetHeight) return;   // trang sự kiện chưa hiện
    const room = document.documentElement.scrollHeight - innerHeight;
    $("bar").classList.toggle("on", scrollY > head.offsetHeight - 80);
    $("bar").style.setProperty("--read", room > 0 ? clamp(scrollY / room) : 0);
    if (!calm.matches) head.style.setProperty("--go", clamp(scrollY / head.offsetHeight));
  });
  $("bar-vote").onclick = () => { if (!mine) $("vote").click(); else $("form").scrollIntoView({ behavior: "smooth" }); };

  /* --- Nút khác --- */
  $("prev").onclick = () => go(addDays(week, -7));
  $("next").onclick = () => go(addDays(week, 7));
  $("date").addEventListener("click", () => { try { $("date").showPicker(); } catch { /* trình duyệt tự mở */ } });
  $("date").addEventListener("change", () => { if ($("date").value) go(mondayOf($("date").value)); });
  $("share").onclick = async () => {
    const url = location.href.split("#")[0];
    try { await navigator.clipboard.writeText(url); toast("Đã sao chép link. Gửi cho nhóm thôi!"); }
    catch { toast(url); }
  };
  $("settings").onclick = () => {
    fillHours($("e-from"), $("e-to"), event.from, event.to);
    $("e-title").value = event.title;
    $("e-desc").value = event.desc;
    $("dlg").showModal();
  };
  $("e-cancel").onclick = () => $("dlg").close();
  $("edit").addEventListener("submit", async e => {
    e.preventDefault();
    const data = readEvent("e");
    if (!data) return;
    try { await withTimeout(store.updateEvent(id, data)); $("dlg").close(); }
    catch (err) { console.error(err); toast("Chưa lưu được. Thử lại nhé."); }
  });

  /* --- Đồng bộ --- */
  const fail = err => {
    console.error(err);
    if (event) toast("Mất kết nối đồng bộ. Tải lại trang để thử lại.");
    else message("Chưa mở được sự kiện", "Kiểm tra mạng rồi tải lại trang.");
  };
  let gotVotes = false;
  function ready(first) {
    if (!event || !gotVotes) return;
    $("event").hidden = false;
    $("message").hidden = true;
    if (first && local.get(draftKey, null)) startEditing();
    else if (drag) showSide();        // đừng dựng lại lưới khi đang kéo
    else if (mine) { showSide(); paint(); }
    else render();
  }
  store.watchEvent(id, data => {
    const first = !event, hours = event && data && (event.from !== data.from || event.to !== data.to);
    event = data;
    if (!data) return message("Không tìm thấy sự kiện", "Link có thể bị thiếu ký tự. Xin lại link từ người tạo nhé.");
    local.set("recent", [{ id, title: data.title }, ...local.get("recent", []).filter(r => r.id !== id)].slice(0, 10));
    if (hours) { cancelDrag(); if (gotVotes) render(); } else ready(first);
  }, fail);
  store.watchVotes(id, data => {
    const first = !gotVotes;
    gotVotes = true;
    votes = data.sort((a, b) => a.name.localeCompare(b.name, "vi"));
    ready(first);
  }, fail);
}

/* ---------- Khởi động ---------- */
const online = !!firebaseConfig.apiKey;
$("demo").hidden = online;
try {
  const { open } = await import(online ? "./store-firebase.js" : "./store-local.js");
  const store = await withTimeout(open());
  const id = new URLSearchParams(location.search).get("e");
  if (id && !id.includes("/")) startEvent(store, id); else startHome(store);
} catch (err) {
  console.error(err);
  message("Chưa kết nối được", "Kiểm tra mạng rồi tải lại trang.");
}
