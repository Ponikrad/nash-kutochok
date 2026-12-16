(() => {
  "use strict";

  const cfg = window.APP_CONFIG || {};
  const DEMO = !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY;
  const sb = DEMO ? null : window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

  const CATEGORIES = [
    { id: "active",  label: "Активності", icon: "🎾" },
    { id: "food",    label: "Їжа",        icon: "🍜" },
    { id: "trips",   label: "Поїздки",    icon: "🧳" },
    { id: "culture", label: "Культура",   icon: "🎭" },
    { id: "home",    label: "Вдома",      icon: "🕯️" },
    { id: "other",   label: "Інше",       icon: "✨" },
  ];
  const catById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

  // ---------- helpers ----------
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, ...children) => {
    const n = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    });
    children.flat().forEach((c) => c != null && c !== false && n.append(c.nodeType ? c : String(c)));
    return n;
  };
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => new Date(s + "T00:00:00");
  const firstOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const today = () => ymd(new Date());
  const fmtDate = (d) =>
    d ? new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", year: "numeric" }).format(new Date(d)) : "";
  const fmtDay = (s) =>
    new Intl.DateTimeFormat("uk-UA", { weekday: "short", day: "numeric", month: "short" }).format(parseYmd(s));
  const toEmail = (login) => (login.includes("@") ? login.trim() : `${login.trim().toLowerCase()}@${cfg.LOGIN_DOMAIN}`);
  const loginOf = (s = "") => s.split("@")[0];
  const displayName = (s = "") => (cfg.NAMES && cfg.NAMES[loginOf(s)]) || loginOf(s);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(16).slice(2));
  const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function resizeImage(file, max, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("resize"))), "image/jpeg", quality);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Не вдалося відкрити «${file.name}»`)); };
      img.src = url;
    });
  }
  const blobToDataUrl = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

  // ---------- data layer: demo (localStorage) ----------
  const local = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { throw new Error("Браузер не має місця для демо-даних"); } },
  };
  const byNewest = (a, b) => b.created_at.localeCompare(a.created_at);

  const demoApi = {
    async signIn(login) { const u = { email: toEmail(login) }; sessionStorage.setItem("demo_user", JSON.stringify(u)); return u; },
    async signOut() { sessionStorage.removeItem("demo_user"); },
    async currentUser() { try { return JSON.parse(sessionStorage.getItem("demo_user")); } catch { return null; } },
    async list(t) { return local.get(t).sort(byNewest); },
    async insert(t, row) { const all = local.get(t); const r = { id: uid(), created_at: new Date().toISOString(), ...row }; all.push(r); local.set(t, all); return r; },
    async update(t, id, patch) { local.set(t, local.get(t).map((x) => (x.id === id ? { ...x, ...patch } : x))); },
    async remove(t, id) { local.set(t, local.get(t).filter((x) => x.id !== id)); },
    async listPhotos() { return this.list("photos"); },
    async addPhoto(file, meta) { const url = await blobToDataUrl(await resizeImage(file, 900, 0.8)); return this.insert("photos", { url, ...meta }); },
    async deletePhoto(p) { return this.remove("photos", p.id); },
    async listAvatars() { return local.get("avatars"); },
    async setAvatar(login, file) {
      const url = await blobToDataUrl(await resizeImage(file, 200, 0.8));
      local.set("avatars", [...local.get("avatars").filter((a) => a.id !== login), { id: login, version: String(Date.now()), url }]);
    },
    async removeAvatar(login) { local.set("avatars", local.get("avatars").filter((a) => a.id !== login)); },
    async updateProfile(name, oldName) {
      const u = await this.currentUser();
      u.user_metadata = { ...(u.user_metadata || {}), display_name: name };
      sessionStorage.setItem("demo_user", JSON.stringify(u));
      for (const t of ["wishes", "photos", "media", "important_dates"])
        local.set(t, local.get(t).map((x) => (x.author_name === oldName ? { ...x, author_name: name } : x)));
      return u;
    },
    async changePassword() { throw new Error("у демо-режимі пароля немає"); },
  };

  // ---------- data layer: Supabase ----------
  const must = ({ data, error }) => { if (error) throw error; return data; };
  const SIGN_TTL = 60 * 60 * 6;
  const sbApi = {
    async signIn(login, password) { return must(await sb.auth.signInWithPassword({ email: toEmail(login), password })).user; },
    async signOut() { await sb.auth.signOut(); },
    async currentUser() { const { data } = await sb.auth.getSession(); return data.session?.user || null; },
    async list(t) { return must(await sb.from(t).select("*").order("created_at", { ascending: false })); },
    async insert(t, row) { return must(await sb.from(t).insert(row).select().single()); },
    async update(t, id, patch) { must(await sb.from(t).update(patch).eq("id", id)); },
    async remove(t, id) { must(await sb.from(t).delete().eq("id", id)); },
    async listPhotos() {
      const rows = await this.list("photos");
      if (!rows.length) return rows;
      const signed = must(await sb.storage.from("photos").createSignedUrls(rows.map((r) => r.path), SIGN_TTL));
      const byPath = Object.fromEntries(signed.map((s) => [s.path, s.signedUrl]));
      return rows.map((r) => ({ ...r, url: byPath[r.path] }));
    },
    async addPhoto(file, meta) {
      const blob = await resizeImage(file, 1800, 0.85);
      const path = `${new Date().getFullYear()}/${uid()}.jpg`;
      must(await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" }));
      const row = await this.insert("photos", { path, ...meta });
      const { signedUrl } = must(await sb.storage.from("photos").createSignedUrl(path, SIGN_TTL));
      return { ...row, url: signedUrl };
    },
    async deletePhoto(p) {
      must(await sb.storage.from("photos").remove([p.path]));
      await this.remove("photos", p.id);
    },
    // аватарки: avatars/<логін>-<час>.jpg у тому ж бакеті
    async avatarFiles() {
      const files = must(await sb.storage.from("photos").list("avatars"));
      return files.map((f) => f.name).filter((n) => n.endsWith(".jpg")).sort();
    },
    async listAvatars() {
      const latest = {};
      (await this.avatarFiles()).forEach((n) => { latest[n.slice(0, n.lastIndexOf("-"))] = n; });
      const names = Object.values(latest);
      if (!names.length) return [];
      const signed = must(await sb.storage.from("photos").createSignedUrls(names.map((n) => "avatars/" + n), SIGN_TTL));
      return Object.keys(latest).map((login, i) => ({ id: login, version: names[i], url: signed[i].signedUrl }));
    },
    async setAvatar(login, file) {
      const blob = await resizeImage(file, 400, 0.85);
      const name = `${login}-${Date.now()}.jpg`;
      must(await sb.storage.from("photos").upload("avatars/" + name, blob, { contentType: "image/jpeg" }));
      await this.removeAvatar(login, name);
    },
    async removeAvatar(login, keep) {
      const old = (await this.avatarFiles()).filter((n) => n.startsWith(login + "-") && n !== keep);
      if (old.length) must(await sb.storage.from("photos").remove(old.map((n) => "avatars/" + n)));
    },
    // профіль
    async updateProfile(name) {
      const { user } = must(await sb.auth.updateUser({ data: { display_name: name } }));
      // оновити підпис і на вже доданих записах
      for (const t of ["wishes", "photos", "media", "important_dates"])
        must(await sb.from(t).update({ author_name: name }).eq("created_by", user.id));
      return user;
    },
    async changePassword(password) { must(await sb.auth.updateUser({ password })); },
    // push-сповіщення
    async savePush(sub, prefs) {
      const j = sub.toJSON();
      must(await sb.from("push_subscriptions").upsert({
        endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, login: state.me, prefs,
        user_agent: navigator.userAgent.slice(0, 200),
      }, { onConflict: "endpoint" }));
    },
    async getPush(endpoint) { return must(await sb.from("push_subscriptions").select("*").eq("endpoint", endpoint).maybeSingle()); },
    async updatePushPrefs(endpoint, prefs) { must(await sb.from("push_subscriptions").update({ prefs }).eq("endpoint", endpoint)); },
    async deletePush(endpoint) { must(await sb.from("push_subscriptions").delete().eq("endpoint", endpoint)); },
    async testPush() {
      const { data, error } = await sb.functions.invoke("notify", { body: { type: "test" } });
      if (error) {
        let detail = "";
        try { const res = error.context; detail = `${res.status} ${await res.text()}`; } catch {}
        throw new Error(detail || error.message);
      }
      return (data && data.sent) || 0;
    },
  };

  const api = DEMO ? demoApi : sbApi;

  // лічильник записів: щоб перечитування не затерло зміну, зроблену тим часом
  let writes = 0, writing = 0;
  ["insert", "update", "remove", "addPhoto", "deletePhoto", "updateProfile", "setAvatar", "removeAvatar"].forEach((k) => {
    const run = api[k].bind(api);
    api[k] = (...args) => { writes++; writing++; return run(...args).finally(() => { writing--; }); };
  });

  // ---------- state ----------
  const state = {
    user: null, me: "",
    wishes: [], photos: [], media: [], dates: [], avatars: [],
    status: "todo", cat: "all", newCat: "active",
    calMonth: firstOfMonth(new Date()), calSel: today(),
    mStatus: "want", mKind: "all", newKind: "movie",
    openPhoto: null,
  };
  const author = () => (state.user.user_metadata && state.user.user_metadata.display_name) || displayName(state.user.email);

  // ---------- modal ----------
  function openModal(...children) {
    $("#modal-card").replaceChildren(...children.flat().filter(Boolean));
    $("#modal").hidden = false;
    const first = $("#modal-card").querySelector("textarea, input:not([type=file])");
    if (first) first.focus();
  }
  // закрили вікно — те, чим поділились, більше не пропонуємо
  const closeModal = () => { $("#modal").hidden = true; sessionStorage.removeItem("shared"); };
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });

  // ---------- форми за «+» (кіно, фото) ----------
  const veil = $("#veil");
  const closeSheet = () => {
    document.querySelectorAll(".add-card.open").forEach((f) => f.classList.remove("open"));
    veil.classList.remove("show");
  };
  document.querySelectorAll(".fab").forEach((b) =>
    b.addEventListener("click", () => { $("#" + b.dataset.form).classList.add("open"); veil.classList.add("show"); })
  );
  document.querySelectorAll(".sheet-close").forEach((b) => b.addEventListener("click", closeSheet));
  veil.addEventListener("click", closeSheet);
  // клавіатура на Android накриває fixed-елементи, тож піднімаємо форму над нею
  if (window.visualViewport) {
    const vv = window.visualViewport, root = document.documentElement.style;
    const sync = () => {
      root.setProperty("--kb", Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + "px");
      root.setProperty("--vvh", vv.height + "px");
    };
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    sync();
  }

  // ---------- auth ----------
  document.querySelectorAll(".site-title").forEach((n) => (n.textContent = cfg.SITE_TITLE || "Наш куточок"));
  document.title = cfg.SITE_TITLE || "Наш куточок";

  function showLogin() {
    $("#app").hidden = true;
    $("#login-screen").hidden = false;
    $("#demo-hint").hidden = !DEMO;
    $("#login").focus();
  }

  // ---------- посилання ----------
  const URL_RE = /https?:\/\/[^\s<>"]+/g;
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  const plainLinks = (text) => text.replace(URL_RE, hostOf);
  // у примітках замість довгої адреси — клікабельна назва сайту
  function linkify(text) {
    const out = [];
    let from = 0;
    for (const m of text.matchAll(URL_RE)) {
      const url = m[0].replace(/[.,;:!?]+$/, "");
      out.push(text.slice(from, m.index),
        el("a", { class: "note-link", href: url, target: "_blank", rel: "noopener noreferrer", onclick: (e) => e.stopPropagation() }, "🔗 " + hostOf(url)));
      from = m.index + url.length;
    }
    out.push(text.slice(from));
    return out;
  }

  // ---------- «Поділитися» з інших застосунків ----------
  // Android відкриває сайт з ?title=&text=&url= (share_target у маніфесті). Запам'ятовуємо, щоб пережити вхід
  (function catchShare() {
    const q = new URLSearchParams(location.search);
    const keys = ["title", "text", "url"];
    const [title, text, url] = keys.map((k) => (q.get(k) || "").trim());
    if (!title && !text && !url) return;
    sessionStorage.setItem("shared", JSON.stringify({ title, text, url }));
    keys.forEach((k) => q.delete(k));
    history.replaceState(null, "", location.pathname + (String(q) ? "?" + q : "") + location.hash);
  })();

  // посилання часто приходить у text, а не в url; слова біля нього — це назва
  function readShare({ title, text, url }) {
    const links = [...new Set([url, text, title].join(" ").match(URL_RE) || [])];
    const words = [title, text].map((s) => s.replace(URL_RE, " ").trim()).find(Boolean) || "";
    const [first = "", ...rest] = words.split("\n").map((s) => s.trim()).filter(Boolean);
    return { title: first.slice(0, 120), note: [...rest, ...links].join("\n") };
  }

  function openSharedWish() {
    const raw = sessionStorage.getItem("shared");
    if (!raw) return;
    const shared = readShare(JSON.parse(raw));
    const title = el("input", { value: shared.title, maxlength: 120, required: true, placeholder: "Як назвемо?", "aria-label": "Назва" });
    const note = el("textarea", { rows: 3, placeholder: "Деталі (необов'язково)", "aria-label": "Деталі" }, shared.note);
    const cat = el("select", { "aria-label": "Категорія" }, options(CATEGORIES.map((c) => [c.id, `${c.icon} ${c.label}`]), "other"));
    openEditModal("Нова хотілка", [title, note, cat], async () => {
      const row = await api.insert("wishes", {
        title: title.value.trim(), note: note.value.trim() || null, category: cat.value, done: false, author_name: author(),
      });
      state.wishes.unshift(row);
      if (state.status === "done") setStatus("todo");
      renderWishesAll();
    });
  }

  async function showApp(user) {
    state.user = user;
    state.me = loginOf(user.email);
    $("#login-screen").hidden = true;
    $("#app").hidden = false;
    $("#user-name").textContent = author();
    const safe = (p, label) => p.catch((e) => { toast(`Помилка (${label}): ${e.message}`); return []; });
    [state.wishes, state.photos, state.media, state.dates, state.avatars] = await Promise.all([
      safe(api.list("wishes"), "хотілки"),
      safe(api.listPhotos(), "фото"),
      safe(api.list("media"), "кіно"),
      safe(api.list("important_dates"), "дати"),
      api.listAvatars().catch(() => []),
    ]);
    renderWishesAll();
    renderMedia();
    renderPhotos();
    renderInstallHint();
    openTabFromHash();
    openSharedWish();
    loadedAt = urlsAt = Date.now();
  }

  // ---------- перечитування ----------
  // Партнер міг щось додати, поки застосунок був згорнутий, тож при поверненні беремо свіже
  const URL_REFRESH = 1000 * 60 * 60 * 3; // посилання на фото живуть 6 год
  let loadedAt = 0, urlsAt = 0, reloading = false;
  const noUrl = (list) => list.map(({ url, ...row }) => row);
  const signature = (w, p, m, d, a) => JSON.stringify([w, noUrl(p), m, d, noUrl(a)]);
  // старі посилання лишаються, щоб картинки не вантажились заново (нова аватарка має іншу version)
  const keepUrls = (old, fresh) => {
    const key = (x) => x.id + (x.version || "");
    const known = new Map(old.map((x) => [key(x), x.url]));
    fresh.forEach((x) => { if (known.has(key(x))) x.url = known.get(key(x)); });
  };
  // об'єкти лишаються тими самими, щоб відкриті меню й модалки не втратили зв'язок із записом
  const merge = (old, fresh) => {
    const byId = new Map(old.map((x) => [x.id, x]));
    return fresh.map((f) => { const o = byId.get(f.id); return o ? Object.assign(o, f) : f; });
  };

  async function reloadData() {
    if (!state.user || reloading || Date.now() - loadedAt < 10000) return;
    reloading = true;
    const before = writes;
    try {
      const [wishes, photos, media, dates, avatars] = await Promise.all([
        api.list("wishes"), api.listPhotos(), api.list("media"), api.list("important_dates"),
        api.listAvatars().catch(() => state.avatars),
      ]);
      if (!state.user || writing || writes !== before) return;
      loadedAt = Date.now();
      const stale = loadedAt - urlsAt > URL_REFRESH;
      if (!stale && signature(wishes, photos, media, dates, avatars) === signature(state.wishes, state.photos, state.media, state.dates, state.avatars)) return;
      if (stale) urlsAt = loadedAt;
      else {
        keepUrls(state.photos, photos);
        keepUrls(state.avatars, avatars);
      }
      state.avatars = avatars;
      state.wishes = merge(state.wishes, wishes);
      state.photos = merge(state.photos, photos);
      state.media = merge(state.media, media);
      state.dates = merge(state.dates, dates);
      renderWishesAll(); renderMedia(); renderPhotos();
    } catch {
      // немає мережі: лишаємо те, що є
    } finally {
      reloading = false;
    }
  }
  window.addEventListener("online", reloadData);

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#login-form button");
    const err = $("#login-error");
    err.hidden = true;
    btn.disabled = true;
    try {
      const user = await api.signIn($("#login").value, $("#password").value);
      $("#password").value = "";
      await showApp(user);
    } catch (ex) {
      err.textContent = /invalid/i.test(ex.message) ? "Невірний логін або пароль" : "Не вдалося увійти: " + ex.message;
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  $("#logout").addEventListener("click", async () => { await api.signOut(); state.user = null; showLogin(); });

  const togetherDays = () =>
    cfg.TOGETHER_SINCE ? Math.floor((Date.now() - parseYmd(cfg.TOGETHER_SINCE)) / 86400000) : null;

  // ---------- tabs ----------
  document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => {
      closeSheet();
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
      document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== "tab-" + t.dataset.tab));
      window.scrollTo({ top: 0 });
    })
  );

  // =====================================================
  // ХОТІЛКИ
  // =====================================================
  function renderCatChips() {
    $("#wish-cats").replaceChildren(...CATEGORIES.map((c) =>
      el("button", { type: "button", class: "chip" + (state.newCat === c.id ? " active" : ""), onclick: () => { state.newCat = c.id; renderCatChips(); } }, `${c.icon} ${c.label}`)
    ));
    const all = [{ id: "all", icon: "", label: "Усе" }, ...CATEGORIES];
    $("#cat-filter").replaceChildren(...all.map((c) =>
      el("button", { type: "button", class: "chip" + (state.cat === c.id ? " active" : ""), onclick: () => { state.cat = c.id; renderCatChips(); renderWishes(); } }, `${c.icon} ${c.label}`.trim())
    ));
    $("#cal-cat").replaceChildren(...CATEGORIES.map((c) => el("option", { value: c.id }, `${c.icon} ${c.label}`)));
  }

  function renderWishesAll() { renderWishes(); renderCalendar(); renderBanner(); }

  function renderWishes() {
    const list = state.wishes.filter((w) =>
      (state.status === "all" || (state.status === "done" ? w.done : !w.done)) &&
      (state.cat === "all" || w.category === state.cat)
    );
    const feed = state.status === "done";
    $("#wish-list").classList.toggle("memories", feed);
    $("#wish-list").replaceChildren(...(feed ? memoryFeed(list) : list.map(wishItem)));
    const empty = $("#wish-empty");
    empty.hidden = list.length > 0;
    empty.textContent = state.status === "done"
      ? "Тут з'являтиметься все, що ви вже здійснили ✨"
      : "Напишіть угорі першу хотілку: куди піти, що спробувати, що побачити";
  }

  // нас двоє: чуже ім'я — це завжди партнер
  const partnerLogin = () => Object.keys(cfg.NAMES || {}).find((k) => k !== state.me);
  // кружечок з фото (або першою літерою); колір обідка: свій коричневий, партнера шавлієвий
  const who = (name) => {
    if (!name) return null;
    const mine = name === author();
    const pic = state.avatars.find((a) => a.id === (mine ? state.me : partnerLogin()));
    return el("span", { class: "avatar" + (mine ? "" : " them") + (pic ? " pic" : ""), title: name },
      pic ? el("img", { src: pic.url, alt: "" }) : name.trim()[0].toUpperCase());
  };
  const avatar = (name) => name && el("span", { class: "by", title: name }, who(name), name);

  function wishItem(w) {
    const c = catById(w.category);
    const memPhotos = state.photos.filter((p) => p.wish_id === w.id);
    const overdue = !w.done && w.planned_for && w.planned_for < today();
    return el("li", { class: "wish" + (w.done ? " done" : "") },
      el("div", { class: "wish-tile", "aria-hidden": "true" }, c.icon),
      el("div", { class: "wish-body" },
        el("div", { class: "wish-title" }, w.title),
        w.note && el("div", { class: "wish-note", onclick: (e) => e.currentTarget.classList.toggle("open") }, linkify(w.note)),
        el("div", { class: "wish-meta" },
          w.planned_for && el("button", {
            type: "button", class: "plan-badge" + (overdue ? " overdue" : ""),
            title: "Відкрити в календарі", onclick: () => goToDay(w.planned_for),
          }, fmtDay(w.planned_for)),
          avatar(w.author_name),
          w.done && w.done_at && el("span", { class: "done-date" }, `✓ ${fmtDate(w.done_at)}`)
        ),
        w.done && w.memory_text && el("blockquote", { class: "memory" }, w.memory_text),
        memPhotos.length > 0 && el("div", { class: "thumbs" },
          memPhotos.slice(0, 6).map((p) => el("img", { src: p.url, alt: "", loading: "lazy", onclick: () => openLightbox(p, memPhotos) }))
        ),
        w.done && !w.memory_text && !memPhotos.length &&
          el("button", { type: "button", class: "link-btn", onclick: () => openMemoryModal(w) }, "Додати спогад")
      ),
      el("div", { class: "wish-side" },
        el("button", {
          class: "check" + (w.done ? " on" : ""), "aria-pressed": w.done ? "true" : "false",
          title: w.done ? "Повернути в «Хочемо»" : "Здійснили!", "aria-label": w.done ? "Повернути в «Хочемо»" : "Позначити як здійснене",
          onclick: () => toggleWish(w),
        }, "✓"),
        el("button", { class: "icon-btn more-btn", title: "Ще", "aria-label": "Інші дії", onclick: () => openWishMenu(w) }, "⋯")
      )
    );
  }

  // «Здійснили»: стрічка спогадів за місяцями, найновіші зверху
  function memoryFeed(list) {
    const out = [];
    let month = "";
    for (const w of [...list].sort((a, b) => String(b.done_at || "").localeCompare(String(a.done_at || "")))) {
      const m = w.done_at ? new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric" }).format(new Date(w.done_at)) : "Колись";
      if (m !== month) { month = m; out.push(el("li", { class: "mem-month" }, m)); }
      out.push(memoryCard(w));
    }
    return out;
  }

  function memoryCard(w) {
    const photos = state.photos.filter((p) => p.wish_id === w.id);
    return el("li", { class: "mem" },
      photos.length
        ? el("button", { type: "button", class: "mem-photo", onclick: () => openLightbox(photos[0], photos) },
            el("img", { src: photos[0].url, alt: "", loading: "lazy" }),
            photos.length > 1 && el("span", { class: "mem-count" }, `+${photos.length - 1}`))
        : el("button", { type: "button", class: "mem-photo mem-blank", onclick: () => openMemoryModal(w) },
            el("span", { class: "mem-ic" }, catById(w.category).icon), el("span", {}, "Додати фото")),
      el("div", { class: "mem-title" }, w.title),
      w.memory_text && el("p", { class: "mem-text" }, w.memory_text),
      el("div", { class: "mem-foot" },
        el("span", {}, fmtDate(w.done_at)), avatar(w.author_name),
        el("button", { type: "button", class: "icon-btn more-btn", "aria-label": "Інші дії", onclick: () => openWishMenu(w) }, "⋯"))
    );
  }

  function openWishMenu(w) {
    const act = (label, fn) => el("button", { type: "button", class: "btn btn-soft", onclick: () => { closeModal(); fn(); } }, label);
    openModal(
      el("h2", {}, w.title),
      el("div", { class: "sheet" },
        act("✏️  Змінити", () => openEditWish(w)),
        !w.done && act(w.planned_for ? "📅  Змінити дату" : "📅  Запланувати на дату", () => openPlanModal(w)),
        w.done && act("📝  Спогад і фото", () => openMemoryModal(w)),
        w.done && act("🗓  Змінити дату здійснення", () => openDoneDateModal(w)),
        act(w.done ? "↺  Повернути в «Хочемо»" : "✓  Позначити як здійснене", () => toggleWish(w)),
        act("🗑  Видалити", () => removeWish(w))
      ),
      el("div", { class: "modal-actions" }, el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, "Скасувати"))
    );
  }

  // спільна форма редагування: поля + «Зберегти»
  function openEditModal(heading, fields, save) {
    const submit = el("button", { type: "submit", class: "btn btn-primary" }, "Зберегти");
    const form = el("form", { class: "edit-form" }, fields,
      el("div", { class: "modal-actions" },
        el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, "Скасувати"), submit));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      submit.disabled = true;
      try { await save(); closeModal(); toast("Збережено 🤎"); }
      catch (ex) { toast("Не вдалося: " + ex.message); submit.disabled = false; }
    });
    openModal(el("h2", {}, heading), form);
  }
  const options = (list, current) => list.map(([v, label]) => el("option", { value: v, selected: v === current }, label));

  function openEditWish(w) {
    const title = el("input", { value: w.title, maxlength: 120, required: true, "aria-label": "Назва" });
    const note = el("textarea", { rows: 3, maxlength: 500, placeholder: "Деталі (необов'язково)", "aria-label": "Деталі" }, w.note || "");
    const cat = el("select", { "aria-label": "Категорія" }, options(CATEGORIES.map((c) => [c.id, `${c.icon} ${c.label}`]), w.category));
    openEditModal("Змінити хотілку", [title, note, cat], async () => {
      const patch = { title: title.value.trim() || w.title, note: note.value.trim() || null, category: cat.value };
      await api.update("wishes", w.id, patch);
      Object.assign(w, patch);
      renderWishesAll();
    });
  }

  function openEditMedia(m) {
    const title = el("input", { value: m.title, maxlength: 120, required: true, "aria-label": "Назва" });
    const note = el("input", { value: m.note || "", maxlength: 300, placeholder: "Примітка (необов'язково)", "aria-label": "Примітка" });
    const kind = el("select", { "aria-label": "Тип" }, options([["movie", "🎬 Фільм"], ["series", "📺 Серіал"]], m.kind));
    openEditModal(m.kind === "series" ? "Змінити серіал" : "Змінити фільм", [title, note, kind], () =>
      patchMedia(m, { title: title.value.trim() || m.title, note: note.value.trim() || null, kind: kind.value }));
  }

  // Здійснили: Джек радіє, сиплються кавові зернята; дотик закриває одразу
  function celebrate(w) {
    const scene = $("#board-pet .pet-scene").cloneNode(true);
    const jack = scene.querySelector("#pet-jack");
    scene.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    jack.style.transition = "none";
    jack.style.transform = "translate(160px, 150px)";
    scene.setAttribute("class", "pet-scene react");
    scene.setAttribute("viewBox", "118 68 84 86");
    Object.assign(scene.dataset, { pose: "sit", mode: "stand", time: "day" });
    scene.querySelector(".say").textContent = "ура!";

    const rain = el("div", { class: "party-rain" });
    const tones = ["#7a5236", "#97704c", "#c29b72", "#5d3d28"];
    for (let i = 0; i < 46; i++) {
      const bean = el("span");
      bean.innerHTML = BEAN;
      bean.style.cssText = `left:${Math.random() * 100}%;--s:${14 + Math.random() * 14}px;--t:${1.3 + Math.random() * 1.2}s;--d:${Math.random() * 0.9}s;--r:${Math.random() * 720 - 360}deg;--c:${pickRandom(tones)}`;
      rain.append(bean);
    }
    const box = el("div", { class: "party", role: "status" }, rain,
      el("div", { class: "party-card" }, scene, el("b", {}, "Здійснили!"), el("span", {}, w.title)));
    document.body.append(box);
    try { navigator.vibrate?.([30, 50, 30]); } catch {}

    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); box.remove(); resolve(); };
      const timer = setTimeout(done, 2800);
      box.addEventListener("click", done);
    });
  }

  async function toggleWish(w) {
    const patch = { done: !w.done, done_at: !w.done ? new Date().toISOString() : null };
    try {
      await api.update("wishes", w.id, patch);
      Object.assign(w, patch);
      renderWishesAll();
      if (patch.done) {
        await celebrate(w);
        openMemoryModal(w, true);
      }
    } catch (e) { toast("Не вдалося: " + e.message); }
  }

  async function removeWish(w) {
    if (!confirm(`Видалити «${w.title}»?`)) return;
    try {
      await api.remove("wishes", w.id);
      state.wishes = state.wishes.filter((x) => x.id !== w.id);
      renderWishesAll();
    } catch (e) { toast("Не вдалося: " + e.message); }
  }

  const composer = $("#wish-form");
  composer.addEventListener("focusin", () => composer.classList.add("open"));
  document.addEventListener("pointerdown", (e) => {
    if (!composer.contains(e.target) && !$("#wish-title").value.trim() && !$("#wish-note").value.trim())
      composer.classList.remove("open");
  });

  $("#wish-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("#wish-title").value.trim();
    if (!title) return;
    const btn = $("#wish-form button[type=submit]");
    btn.disabled = true;
    try {
      const row = await api.insert("wishes", {
        title, note: $("#wish-note").value.trim() || null, category: state.newCat, done: false, author_name: author(),
      });
      state.wishes.unshift(row);
      $("#wish-title").value = "";
      $("#wish-note").value = "";
      composer.classList.remove("open");
      document.activeElement && document.activeElement.blur();
      if (state.status === "done") setStatus("todo");
      renderWishesAll();
      toast("Додано 🤎");
    } catch (ex) { toast("Не вдалося додати: " + ex.message); }
    finally { btn.disabled = false; }
  });

  function setStatus(f) {
    state.status = f;
    document.querySelectorAll("#status-filter button").forEach((b) => b.classList.toggle("active", b.dataset.f === f));
  }
  document.querySelectorAll("#status-filter button").forEach((b) =>
    b.addEventListener("click", () => { setStatus(b.dataset.f); renderWishes(); })
  );

  function showRandom(box, pool, emptyText, render) {
    if (!pool.length) box.replaceChildren(el("div", {}, emptyText));
    else {
      const x = pickRandom(pool);
      box.replaceChildren(
        el("div", { class: "muted small" }, "Доля вирішила:"),
        el("div", { class: "big" }, render(x)),
        el("button", { class: "btn btn-ghost btn-sm", onclick: () => (box.hidden = true) }, "Ок, сховати")
      );
    }
    box.hidden = false;
  }

  // крейдяний кубик на дошці: перекидається й випадає іншою гранню
  const PIPS = [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]]; // зсуви від центру
  const FACES = [[0], [1, 2], [1, 0, 2], [1, 4, 3, 2], [1, 4, 0, 3, 2], [1, 4, 5, 6, 3, 2]];
  let face = 4;
  function rollDie() {
    face = (face + 1 + Math.floor(Math.random() * 5)) % 6;
    const dots = FACES[face].map((i) => {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", 20 + PIPS[i][0] * 6.5);
      c.setAttribute("cy", 20 + PIPS[i][1] * 6.5);
      c.setAttribute("r", 2.5);
      return c;
    });
    const swap = () => $("#die-pips").replaceChildren(...dots);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
    $("#random-wish svg").animate([
      { transform: "rotate(-10deg)" },
      { transform: "translateY(-8px) rotate(170deg) scale(1.12)", offset: 0.5 },
      { transform: "rotate(350deg)" },
    ], { duration: 520, easing: "cubic-bezier(.3,.7,.3,1)" });
    setTimeout(swap, 200);
  }

  $("#random-wish").addEventListener("click", () => {
    rollDie();
    showRandom($("#random-result"),
      state.wishes.filter((w) => !w.done && (state.cat === "all" || w.category === state.cat)),
      "Немає з чого вибирати, спершу додайте хотілку 🙂",
      (w) => `${catById(w.category).icon} ${w.title}`);
  });

  // ---------- план і спогад ----------
  function openPlanModal(w) {
    const input = el("input", { type: "date", value: w.planned_for || (state.calSel >= today() ? state.calSel : today()) });
    const setDate = async (v) => {
      try {
        await api.update("wishes", w.id, { planned_for: v });
        w.planned_for = v;
        closeModal();
        renderWishesAll();
        toast(v ? `Заплановано на ${fmtDay(v)} 📅` : "Дату прибрано");
      } catch (e) { toast("Не вдалося: " + e.message); }
    };
    openModal(
      el("h2", {}, "Коли йдемо? 📅"),
      el("p", { class: "muted" }, `${catById(w.category).icon} ${w.title}`),
      input,
      el("div", { class: "modal-actions" },
        w.planned_for && el("button", { type: "button", class: "btn btn-ghost", onclick: () => setDate(null) }, "Прибрати дату"),
        el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, "Скасувати"),
        el("button", { type: "button", class: "btn btn-primary", onclick: () => input.value && setDate(input.value) }, "Зберегти")
      )
    );
  }

  const doneDay = (w) => (w.done_at ? ymd(new Date(w.done_at)) : today());
  const dayToIso = (day) => new Date(day + "T12:00:00").toISOString();

  async function setDoneDate(w, day) {
    if (!day || day === doneDay(w)) return;
    const done_at = dayToIso(day);
    await api.update("wishes", w.id, { done_at });
    w.done_at = done_at;
  }

  function openDoneDateModal(w) {
    const input = el("input", { type: "date", value: doneDay(w), max: today() });
    openModal(
      el("h2", {}, "Коли здійснили? 🗓"),
      el("p", { class: "muted" }, `${catById(w.category).icon} ${w.title}`),
      input,
      el("div", { class: "modal-actions" },
        el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, "Скасувати"),
        el("button", { type: "button", class: "btn btn-primary", onclick: async () => {
          try { await setDoneDate(w, input.value); closeModal(); renderWishesAll(); toast("Дату змінено"); }
          catch (e) { toast("Не вдалося: " + e.message); }
        } }, "Зберегти"))
    );
  }

  function openMemoryModal(w, justDone = false) {
    const when = el("input", { type: "date", value: doneDay(w), max: today() });
    const ta = el("textarea", { rows: 4, maxlength: 2000, placeholder: "Що запам'яталось? Що було найкращим?" }, w.memory_text || "");
    const file = el("input", { type: "file", accept: "image/*", multiple: true });
    const label = el("span", {}, "📎 Додати фото");
    file.addEventListener("change", () => (label.textContent = file.files.length ? `📎 Вибрано фото: ${file.files.length}` : "📎 Додати фото"));
    const existing = state.photos.filter((p) => p.wish_id === w.id);
    const save = el("button", { type: "button", class: "btn btn-primary" }, "Зберегти");

    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        await setDoneDate(w, when.value);
        const text = ta.value.trim() || null;
        if (text !== (w.memory_text || null)) {
          await api.update("wishes", w.id, { memory_text: text });
          w.memory_text = text;
        }
        const files = [...file.files];
        for (const [i, f] of files.entries()) {
          save.textContent = `Завантажую ${i + 1}/${files.length}…`;
          try {
            const p = await api.addPhoto(f, {
              caption: w.title, taken_on: when.value || w.planned_for || today(), author_name: author(), wish_id: w.id,
            });
            state.photos.unshift(p);
          } catch (ex) { toast(ex.message); }
        }
        closeModal();
        renderWishesAll();
        renderPhotos();
        if (text || files.length) toast("Спогад збережено 🤎");
      } catch (ex) {
        toast("Не вдалося: " + ex.message);
        save.disabled = false;
        save.textContent = "Зберегти";
      }
    });

    openModal(
      el("h2", {}, justDone ? "Ура! Як це було? ✨" : "Спогад 📝"),
      el("p", { class: "muted" }, `${catById(w.category).icon} ${w.title}`),
      el("label", { class: "date-field" }, "Коли здійснили", when),
      ta,
      existing.length > 0 && el("div", { class: "thumbs" }, existing.map((p) => el("img", { src: p.url, alt: "" }))),
      el("label", { class: "file-drop" }, file, label),
      el("div", { class: "modal-actions" },
        el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, justDone ? "Пізніше" : "Скасувати"),
        save
      )
    );
  }

  // =====================================================
  // КАЛЕНДАР
  // =====================================================
  function goToDay(day) {
    state.calSel = day;
    state.calMonth = firstOfMonth(parseYmd(day));
    renderCalendar();
    document.querySelector('.tab[data-tab="calendar"]').click();
  }

  const doneDayOf = (w) => (w.done_at ? ymd(new Date(w.done_at)) : "");

  function renderCalendar() {
    const m = state.calMonth, y = m.getFullYear(), mo = m.getMonth();
    $("#cal-title").textContent = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric" }).format(m);

    const byDay = {};
    state.wishes.forEach((w) => { if (w.planned_for) (byDay[w.planned_for] ||= []).push(w); });
    const datesByDay = {};
    allDates().forEach((d) => { const k = occInMonth(d, y, mo + 1); if (k) (datesByDay[k] ||= []).push(d); });

    // фото-спогади по днях
    const shots = {};
    state.photos.forEach((p) => {
      const w = p.wish_id && state.wishes.find((x) => x.id === p.wish_id);
      const k = p.taken_on || (w && w.done && doneDayOf(w));
      if (k) (shots[k] ||= []).push(p);
    });

    const offset = (new Date(y, mo, 1).getDay() + 6) % 7;
    const days = new Date(y, mo + 1, 0).getDate();
    const t = today();
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(el("div", { class: "cal-cell blank" }));
    for (let d = 1; d <= days; d++) {
      const key = `${y}-${pad(mo + 1)}-${pad(d)}`;
      const items = byDay[key] || [];
      const special = datesByDay[key] || [];
      const icons = [
        ...special.map((x) => el("span", {}, kindById(x.kind).icon)),
        ...items.map((w) => el("span", { class: w.done ? "is-done" : "" }, catById(w.category).icon)),
      ].slice(0, 3);
      cells.push(el("button", {
        type: "button",
        class: ["cal-cell", key === t && "today", key === state.calSel && "sel", items.length && "has", special.length && "special", key < t && "past", shots[key] && "photo"].filter(Boolean).join(" "),
        onclick: () => { state.calSel = key; renderCalendar(); },
      },
        shots[key] && el("img", { class: "cal-photo", src: shots[key][0].url, alt: "", loading: "lazy" }),
        el("span", { class: "cal-num" }, d),
        el("span", { class: "cal-icons" }, icons)
      ));
    }
    $("#cal-grid").replaceChildren(...cells);

    $("#cal-day-title").textContent = new Intl.DateTimeFormat("uk-UA", { weekday: "long", day: "numeric", month: "long" }).format(parseYmd(state.calSel));
    // заплановане на день і здійснене того дня
    const dayItems = [...new Set([...(byDay[state.calSel] || []), ...state.wishes.filter((w) => w.done && doneDayOf(w) === state.calSel)])];
    // фото дня, яких ще не видно в самих хотілках
    const loose = (shots[state.calSel] || []).filter((p) => !dayItems.some((w) => w.id === p.wish_id));
    $("#cal-day-photos").replaceChildren(...loose.map((p) =>
      el("button", { type: "button", class: "cal-shot", "aria-label": p.caption || "Фото", onclick: () => openLightbox(p, loose) },
        el("img", { src: p.url, alt: "", loading: "lazy" }))));
    $("#cal-sheet-title").textContent = "На " + new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long" }).format(parseYmd(state.calSel));
    const [sy, sm] = splitYmd(state.calSel);
    const dayDates = allDates().filter((d) => occInMonth(d, sy, sm) === state.calSel);
    $("#cal-day-list").replaceChildren(...dayDates.map((d) => dateItem(d, state.calSel)), ...dayItems.map(wishItem));
    $("#cal-day-empty").hidden = dayItems.length + dayDates.length + loose.length > 0;

    const free = state.wishes.filter((w) => !w.done && !w.planned_for);
    $("#cal-pick").replaceChildren(
      el("option", { value: "" }, free.length ? "— вибрати з хотілок —" : "— усі хотілки вже заплановані —"),
      ...free.map((w) => el("option", { value: w.id }, `${catById(w.category).icon} ${w.title}`))
    );

    const up = [
      ...state.wishes.filter((w) => !w.done && w.planned_for && w.planned_for >= t)
        .map((w) => ({ day: w.planned_for, text: `${catById(w.category).icon} ${w.title}` })),
      ...allDates().map((d) => ({ d, day: nextOcc(d) }))
        .filter((x) => x.day >= t && daysUntil(x.day) <= 60)
        .map(({ d, day }) => ({ day, special: true, text: `${kindById(d.kind).icon} ${d.title}`, note: dateNote(d, day) })),
    ].sort((a, b) => a.day.localeCompare(b.day)).slice(0, 10);
    $("#cal-upcoming").replaceChildren(...up.map((x) =>
      el("li", { class: x.special ? "special" : "", onclick: () => goToDay(x.day) },
        el("span", { class: "up-date" }, daysUntil(x.day) <= 1 ? untilText(x.day) : fmtDay(x.day)),
        el("span", {}, x.text, x.note ? el("span", { class: "muted small" }, ` · ${plainLinks(x.note)}`) : null))
    ));
    $("#cal-upcoming-box").hidden = up.length === 0;
    renderDatesList();
    renderStory();
  }

  const shiftMonth = (n) => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + n, 1); renderCalendar(); };
  $("#cal-prev").addEventListener("click", () => shiftMonth(-1));
  $("#cal-next").addEventListener("click", () => shiftMonth(1));
  $("#cal-today").addEventListener("click", () => { state.calSel = today(); state.calMonth = firstOfMonth(new Date()); renderCalendar(); });

  $("#cal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pick = $("#cal-pick").value;
    const title = $("#cal-new").value.trim();
    if (!pick && !title) return toast("Вибери хотілку або напиши нову подію");
    const btn = $("#cal-form button[type=submit]");
    btn.disabled = true;
    try {
      if (pick) {
        await api.update("wishes", pick, { planned_for: state.calSel });
        state.wishes.find((w) => w.id === pick).planned_for = state.calSel;
      } else {
        const row = await api.insert("wishes", {
          title, category: $("#cal-cat").value, done: false, planned_for: state.calSel, author_name: author(),
        });
        state.wishes.unshift(row);
        $("#cal-new").value = "";
      }
      renderWishesAll();
      closeSheet();
      toast(`Заплановано на ${fmtDay(state.calSel)} 📅`);
    } catch (ex) { toast("Не вдалося: " + ex.message); }
    finally { btn.disabled = false; }
  });

  // =====================================================
  // НАША ІСТОРІЯ: нитка від початку до сьогодні й трохи наперед
  // =====================================================
  let storyOpen = false;
  const dayNum = (day) => Math.round((parseYmd(day) - parseYmd(cfg.TOGETHER_SINCE)) / 86400000);

  function storyEvents() {
    const t = today(), since = cfg.TOGETHER_SINCE, list = [];
    state.wishes.forEach((w) => {
      if (w.done && w.done_at) list.push({ day: doneDayOf(w), type: "wish", w, photos: state.photos.filter((p) => p.wish_id === w.id) });
    });
    state.media.forEach((m) => {
      if (m.status === "watched" && m.watched_at) list.push({ day: ymd(new Date(m.watched_at)), type: "film", m });
    });
    // фото з альбому без хотілки, по днях
    const loose = {};
    state.photos.forEach((p) => {
      const w = p.wish_id && state.wishes.find((x) => x.id === p.wish_id);
      if (!(w && w.done) && p.taken_on) (loose[p.taken_on] ||= []).push(p);
    });
    Object.entries(loose).forEach(([day, photos]) => list.push({ day, type: "photos", photos }));
    // віхи: річниці та разові дати, що вже минули
    state.dates.forEach((d) => {
      if ((d.kind === "anniversary" || !d.yearly) && d.date <= t && d.date !== since) list.push({ day: d.date, type: "mile", d });
    });
    if (since) list.push({ day: since, type: "start" });
    return list.sort((a, b) => a.day.localeCompare(b.day) || (b.type === "start") - (a.type === "start"));
  }

  function knot(heart) {
    const k = el("span", { class: "st-knot" + (heart ? " heart" : ""), "aria-hidden": "true" });
    if (heart) k.textContent = "♥";
    else k.innerHTML = BEAN;
    return k;
  }

  function storyCard(e, all) {
    const shot = (p) => el("button", { type: "button", class: "st-img", "aria-label": p.caption || "Відкрити фото", onclick: () => openLightbox(p, all) },
      el("img", { src: p.url, alt: "", loading: "lazy" }));
    if (e.type === "start") return el("div", { class: "st-start" },
      el("b", {}, "Тут усе почалося"), el("span", {}, fmtDate(e.day)));
    if (e.type === "mile") return el("div", { class: "st-mile" },
      el("b", {}, e.d.title),
      el("button", { type: "button", class: "icon-btn", "aria-label": "Видалити подію", onclick: () => removeDate(e.d) }, "✕"));
    if (e.type === "film") {
      const ratings = Object.entries(e.m.ratings || {}).filter(([, v]) => v);
      return el("div", { class: "st-film" },
        el("span", { class: "st-stub", "aria-hidden": "true" }, e.m.kind === "series" ? "📺" : "🎬"),
        el("div", {}, el("b", {}, e.m.title),
          ratings.map(([k, v]) => el("div", { class: "st-rate" }, who(k === state.me ? author() : displayName(k)), beans(v)))));
    }
    if (e.type === "photos") return e.photos.length === 1
      ? el("div", { class: "st-paper" }, shot(e.photos[0]), e.photos[0].caption && el("div", { class: "st-title" }, e.photos[0].caption))
      : el("div", { class: "st-fan" }, e.photos.slice(0, 3).map((p) => el("div", { class: "st-paper" }, shot(p))));
    const { w, photos } = e;
    return el("div", { class: "st-paper" + (photos.length ? "" : " note") },
      photos.length > 0 && shot(photos[0]),
      photos.length > 1 && el("span", { class: "st-more" }, `+${photos.length - 1}`),
      el("div", { class: "st-title" }, photos.length ? w.title : `${catById(w.category).icon} ${w.title}`),
      w.memory_text && el("p", { class: "st-text" }, w.memory_text));
  }

  function renderStory() {
    if (!storyOpen) return;
    const t = today(), out = [];
    let month = "";
    const nice = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long" });
    const events = storyEvents(), all = events.flatMap((e) => e.photos || []);
    events.forEach((e) => {
      const m = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric" }).format(parseYmd(e.day));
      if (m !== month) { month = m; out.push(el("li", { class: "st-month" }, m)); }
      const n = cfg.TOGETHER_SINCE ? dayNum(e.day) : 0;
      out.push(el("li", { class: "st-item is-" + e.type },
        knot(e.type === "start" || e.type === "mile"),
        e.type !== "start" && el("div", { class: "st-when" }, el("span", {}, nice.format(parseYmd(e.day))), n > 0 && el("small", {}, `день ${n}`)),
        storyCard(e, all)));
    });
    out.push(el("li", { class: "st-item is-now" }, knot(true),
      el("div", { class: "st-today" }, el("b", {}, "Сьогодні"),
        cfg.TOGETHER_SINCE && el("span", {}, `${dayNum(t)} ${plural(dayNum(t), "день", "дні", "днів")} разом, далі буде`))));
    state.wishes.filter((w) => !w.done && w.planned_for && w.planned_for >= t)
      .sort((a, b) => a.planned_for.localeCompare(b.planned_for)).slice(0, 3)
      .forEach((w) => out.push(el("li", { class: "st-item is-ahead" }, knot(),
        el("button", { type: "button", class: "st-ahead", onclick: () => goToDay(w.planned_for) },
          el("span", {}, fmtDay(w.planned_for)), el("b", {}, `${catById(w.category).icon} ${w.title}`)))));
    $("#story-list").replaceChildren(...out);
  }

  function showStory(on) {
    storyOpen = on;
    document.querySelectorAll("#photo-view button").forEach((b) => b.classList.toggle("active", (b.dataset.v === "story") === on));
    $("#tab-photos").classList.toggle("story-on", on);
    $("#photo-title").textContent = on ? "Наша історія" : "Наш альбом";
    $("#story").hidden = !on;
    renderStory();
  }
  document.querySelectorAll("#photo-view button").forEach((b) => b.addEventListener("click", () => showStory(b.dataset.v === "story")));
  $("#story-add").addEventListener("click", () => openDateModal(today(), {
    heading: "Подія для історії ♥", placeholder: "Наприклад: перше побачення", yearly: false, kind: "other",
    hint: "З'явиться в історії на свою дату.",
  }));

  // =====================================================
  // ВАЖЛИВІ ДАТИ
  // =====================================================
  const DATE_KINDS = [
    { id: "birthday",    label: "День народження", icon: "🎂" },
    { id: "anniversary", label: "Річниця",          icon: "💍" },
    { id: "holiday",     label: "Свято",            icon: "🎉" },
    { id: "other",       label: "Інше",             icon: "⭐" },
  ];
  const kindById = (id) => DATE_KINDS.find((k) => k.id === id) || DATE_KINDS[3];
  const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const splitYmd = (s) => s.split("-").map(Number);
  const mkDay = (y, m, d) => `${y}-${pad(m)}-${pad(m === 2 && d === 29 && !isLeap(y) ? 28 : d)}`;
  const daysUntil = (s) => Math.round((parseYmd(s) - parseYmd(today())) / 86400000);
  const untilText = (s) => {
    const n = daysUntil(s);
    if (n === 0) return "сьогодні";
    if (n === 1) return "завтра";
    if (n < 0) return fmtDate(s);
    return `через ${n} ${plural(n, "день", "дні", "днів")}`;
  };

  function allDates() {
    const list = [...state.dates];
    const since = cfg.TOGETHER_SINCE;
    if (since) {
      const md = since.slice(5);
      const dup = state.dates.some((d) => d.yearly && d.date.slice(5) === md);
      if (!dup) list.push({ id: "together", title: "Наша річниця", date: since, kind: "anniversary", yearly: true, virtual: true });
    }
    return list;
  }

  function nextOcc(d, from = today()) {
    if (!d.yearly) return d.date;
    const [oy, m, dd] = splitYmd(d.date);
    const y = Math.max(splitYmd(from)[0], oy);
    const c = mkDay(y, m, dd);
    return c < from ? mkDay(y + 1, m, dd) : c;
  }
  function occInMonth(d, y, mo1) {
    const [oy, m, dd] = splitYmd(d.date);
    if (d.yearly) return m === mo1 && y >= oy ? mkDay(y, m, dd) : null;
    return oy === y && m === mo1 ? d.date : null;
  }
  function dateNote(d, occ) {
    if (!d.yearly) return "";
    const n = splitYmd(occ)[0] - splitYmd(d.date)[0];
    if (n <= 0) return "";
    return d.kind === "birthday" ? `виповнюється ${n}` : `${n} ${plural(n, "рік", "роки", "років")}`;
  }

  function dateItem(d, occ, extra) {
    const k = kindById(d.kind);
    return el("li", { class: "wish date-item" },
      el("div", { class: "wish-icon" }, k.icon),
      el("div", { class: "wish-body" },
        el("div", { class: "wish-title" }, d.title),
        extra && el("span", { class: "plan-badge", onclick: () => goToDay(occ) }, extra),
        el("div", { class: "wish-meta" }, [k.label, dateNote(d, occ), d.yearly ? "щороку" : fmtDate(d.date)].filter(Boolean).join(" · "))
      ),
      el("div", { class: "wish-actions" },
        !d.virtual && el("button", { class: "icon-btn", title: "Видалити", onclick: () => removeDate(d) }, "✕"))
    );
  }

  function renderDatesList() {
    const t = today();
    const list = allDates().map((d) => ({ d, occ: nextOcc(d) }))
      .sort((a, b) => (a.occ < t) - (b.occ < t) || a.occ.localeCompare(b.occ));
    $("#dates-list").replaceChildren(...list.map(({ d, occ }) => dateItem(d, occ, `📅 ${untilText(occ)}`)));
    $("#dates-empty").hidden = list.length > 0;
  }

  function openDateModal(day, preset = {}) {
    const title = el("input", { placeholder: preset.placeholder || "Наприклад: День народження мами", maxlength: 100 });
    const date = el("input", { type: "date", value: day || state.calSel });
    const kind = el("select", {}, DATE_KINDS.map((k) => el("option", { value: k.id, selected: k.id === preset.kind }, `${k.icon} ${k.label}`)));
    const yearly = el("input", { type: "checkbox", checked: preset.yearly !== false });
    const save = el("button", { type: "button", class: "btn btn-primary" }, "Зберегти");
    save.addEventListener("click", async () => {
      if (!title.value.trim() || !date.value) return toast("Вкажи назву і дату");
      save.disabled = true;
      try {
        const row = await api.insert("important_dates", {
          title: title.value.trim(), date: date.value, kind: kind.value, yearly: yearly.checked, author_name: author(),
        });
        state.dates.push(row);
        closeModal();
        renderCalendar();
        renderBanner();
        toast("Дату додано ⭐");
      } catch (e) { toast("Не вдалося: " + e.message); save.disabled = false; }
    });
    openModal(
      el("h2", {}, preset.heading || "Важлива дата ⭐"),
      title,
      el("div", { class: "row" }, date, kind),
      el("label", { class: "check-row" }, yearly, "Повторювати щороку"),
      el("p", { class: "muted small" }, preset.hint || "Для дня народження вкажи рік народження, і сайт порахує, скільки виповнюється."),
      el("div", { class: "modal-actions" },
        el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, "Скасувати"), save)
    );
  }

  async function removeDate(d) {
    if (!confirm(`Видалити «${d.title}»?`)) return;
    try {
      await api.remove("important_dates", d.id);
      state.dates = state.dates.filter((x) => x.id !== d.id);
      renderCalendar();
      renderBanner();
    } catch (e) { toast("Не вдалося: " + e.message); }
  }

  $("#add-date").addEventListener("click", () => openDateModal(today()));
  $("#cal-add-date").addEventListener("click", () => openDateModal(state.calSel));

  // Дошка: привітання, найближчі плани і дати, маленька статистика
  function renderBanner() { renderBoard(); }

  // Джек 🐹: вдень біжить у колесі, їсть насіння, вмивається, чухається й позіхає; з 20:00 до 7:00 спить. Дотик: реакція.
  // Коли є плани, великої сцени немає: маленький Джек сидить у куточку дошки.
  const isNight = () => { const h = new Date().getHours(); return h >= 20 || h < 7; };
  let pet = null;
  function startPet(corner) {
    if (pet) return pet.setCorner(corner);
    const box = $("#board-pet"), foot = document.querySelector(".board-foot");
    const scene = document.querySelector(".pet-scene");
    const mv = $("#pet-jack"), flip = scene.querySelector(".ham-flip"), wheel = $("#pet-wheel"), say = $("#pet-say");
    const POS = { wheel: [62, 138], out: [124, 150], sit: [160, 150], sleep: [236, 150] };
    const VIEW = { full: "0 0 330 160", corner: "122 80 76 74" };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let isCorner = corner, epoch = 0, target = 0, spd = 0, ang = 0, last = 0, raf = 0;
    const CANCEL = {};
    const wait = (ms) => { const t = epoch; return new Promise((res, rej) => setTimeout(() => (t === epoch ? res() : rej(CANCEL)), ms)); };
    const place = ([x, y], ms = 0, ease = "linear") => {
      mv.style.transition = ms ? `transform ${ms}ms ${ease}` : "none";
      mv.style.transform = `translate(${x}px, ${y}px)`;
    };
    const pose = (p) => { scene.dataset.pose = p; };
    const face = (back) => flip.classList.toggle("back", !!back);
    const setTime = (t) => { scene.dataset.time = t; };

    // колесо розганяється й докочується по інерції (rAF працює лише поки воно рухається)
    const tick = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      spd += (target - spd) * Math.min(1, dt * (target > spd ? 3 : 1.4));
      ang = (ang + spd * dt) % 360;
      wheel.setAttribute("transform", `rotate(${ang.toFixed(1)} 62 90)`);
      raf = target > 0 || spd > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    const mode = (m) => {
      scene.dataset.mode = m || "";
      target = m === "run" ? 420 : 0;
      if (target && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };

    async function sleepTillMorning(at) {
      setTime("night"); mode(""); face(false); scene.classList.remove("stuffed"); pose("sleep"); place(at);
      while (isNight()) await wait(30000);
      setTime("day");
    }

    // те, що Джек робить сидячи (спільне для сцени й куточка)
    async function sitAround() {
      mode("look"); await wait(1800);
      mode("eat"); await wait(4500);
      scene.classList.add("stuffed"); mode("wash"); await wait(2700);
      mode("idle"); await wait(1200);
      mode("scratch"); await wait(1900);
      mode("stand"); await wait(3400);
      mode("yawn"); await wait(2600);
    }

    async function lifeLoop() {
      for (;;) {
        if (isNight()) {
          await sleepTillMorning(POS.sleep);
          pose("side"); place(POS.wheel);
          await wait(600);
        }
        setTime("day"); scene.classList.remove("stuffed"); pose("side"); face(false); place(POS.wheel);
        mode("run"); await wait(5200);
        mode("hop"); place(POS.out, 650, "ease-out"); await wait(700);
        mode("walk"); place(POS.sit, 1500); await wait(1500);
        mode(""); await wait(250);
        pose("sit"); await sitAround();
        mode(""); pose("side"); face(true); await wait(350);
        mode("walk"); place(POS.out, 1500); await wait(1500);
        face(false); mode("hop"); place(POS.wheel, 650, "ease-in"); await wait(700);
      }
    }

    async function cornerLoop() {
      for (;;) {
        if (isNight()) await sleepTillMorning(POS.sit);
        setTime("day"); scene.classList.remove("stuffed"); pose("sit"); place(POS.sit);
        mode("idle"); await wait(2500);
        await sitAround();
        mode("idle"); await wait(5000);
      }
    }

    function start() {
      epoch++;
      scene.setAttribute("viewBox", isCorner ? VIEW.corner : VIEW.full);
      box.classList.toggle("corner", isCorner);
      foot.classList.toggle("has-pet", isCorner);
      if (isCorner) foot.append(box); else foot.before(box);
      mode(""); face(false); scene.classList.remove("stuffed");
      if (reduced) {
        const night = isNight();
        setTime(night ? "night" : "day"); pose(night ? "sleep" : "sit"); place(night && !isCorner ? POS.sleep : POS.sit);
        return;
      }
      (isCorner ? cornerLoop() : lifeLoop()).catch((e) => { if (e !== CANCEL) console.error(e); });
    }

    scene.addEventListener("click", () => {
      if (reduced) return;
      say.textContent = scene.dataset.pose === "sleep" ? "мрр…" : ["піп!", "піп-піп!", "хрум?"][Math.floor(Math.random() * 3)];
      scene.classList.remove("react"); void scene.getBoundingClientRect(); scene.classList.add("react");
      setTimeout(() => scene.classList.remove("react"), 1400);
      if (navigator.vibrate) navigator.vibrate(12);
    });
    $("#pet-plan").addEventListener("click", () => goToDay(today()));

    pet = { setCorner(c) { if (c !== isCorner) { isCorner = c; start(); } } };
    start();
  }

  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? "Доброї ночі" : h < 12 ? "Доброго ранку" : h < 18 ? "Добрий день" : "Добрий вечір";
  }

  function whenText(day) {
    const n = daysUntil(day);
    if (n === 0) return "Сьогодні";
    if (n === 1) return "Завтра";
    if (n < 7) return `За ${n} ${plural(n, "день", "дні", "днів")}`;
    return fmtDay(day);
  }

  // Сезони по три місяці: прикраса вгорі дошки, те, що летить, речі Джека й біля будиночка
  const SEASONS = {
    winter: { lines: ["Джек гріється в новій шапочці", "Джек чекає на перший сніг у мисочці"],
      fall: { count: 30, size: [2, 5], time: [8, 18], colors: ["#fff8ec"] } },
    spring: { lines: ["Джек нюхає перші квіти", "Джек причепурився до весни"],
      fall: { count: 18, size: [6, 10], time: [9, 18], colors: ["#fbf3e4", "#e3d5ee", "#f4ead9"] } },
    summer: { lines: ["Джеку пасує капелюх", "Джек ховається від спеки в тіні"],
      fall: { count: 16, size: [3, 4.5], time: [4, 8], colors: ["#ffe08a", "#fff0b8"] } },
    autumn: { lines: ["Джек запасає насіння на зиму", "Джек перевіряє, чи стиглий гарбуз"],
      fall: { count: 14, size: [8, 13], time: [9, 17], colors: ["#d9a441", "#b9803c", "#9a6b43", "#8e8a4f"] } },
  };
  // ?season=spring в адресі показує інший сезон, щоб подивитись наперед
  function currentSeason() {
    const asked = new URLSearchParams(location.search).get("season");
    if (SEASONS[asked]) return asked;
    return ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"][new Date().getMonth()];
  }

  const blossom = (x, y, c) => [0, 72, 144, 216, 288].map((a) => {
    const r = (a * Math.PI) / 180;
    return `<circle cx="${x + Math.cos(r) * 3.4}" cy="${y + Math.sin(r) * 3.4}" r="3.1" fill="${c}"/>`;
  }).join("") + `<circle cx="${x}" cy="${y}" r="2.2" fill="#e6b54e"/>`;
  const leaf = (x, y, angle, c, k = 1) =>
    `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${k})"><path d="M0 0C6 2 7 10 0 15C-7 10-6 2 0 0Z" fill="${c}"/><path d="M0 0V12" stroke="#6b4a33" stroke-width=".6" opacity=".6"/></g>`;
  // що висить на нитці: at — точки на кожній дузі, draw малює одну прикрасу
  const GARLANDS = {
    winter: { at: [0.2, 0.5, 0.8], draw: (x, y, i) => {
      const c = ["#ffd58a", "#b9c79a", "#f4ead9", "#e0ab6e"][i % 4];
      return `<g class="bulb" style="--d:${-(i % 7) * 0.45}s"><circle cx="${x}" cy="${y + 6}" r="8" fill="${c}" opacity=".18"/>` +
        `<rect x="${x - 1.6}" y="${y}" width="3.2" height="3.4" rx=".8" fill="#8a6a4d"/><ellipse cx="${x}" cy="${y + 6.6}" rx="2.8" ry="3.8" fill="${c}"/></g>`;
    } },
    spring: { at: [0.12, 0.32, 0.52, 0.72, 0.9], draw: (x, y, i) =>
      i % 2 ? leaf(x, y - 1, -40, "#8fa06c", 0.7) + leaf(x, y - 1, 45, "#a9ba86", 0.6)
            : blossom(x, y + 3, ["#fdf8ed", "#e3d5ee"][(i >> 1) % 2]) },
    summer: { at: [0.12, 0.31, 0.5, 0.69, 0.88], draw: (x, y, i) => {
      const c = ["#eebc47", "#a9ba86", "#f4ead9", "#a9c3c8"][i % 4];
      return `<path d="M${x - 6} ${y - 1}L${x + 6} ${y - 1}L${x} ${y + 12}Z" fill="${c}"/>`;
    } },
    autumn: { at: [0.14, 0.34, 0.54, 0.74, 0.92], draw: (x, y, i) =>
      leaf(x, y - 1, [-28, 16, -8, 32, -36][i % 5], ["#d9a441", "#b9803c", "#8e8a4f", "#e5b552"][i % 4]) },
  };

  let decorated = "";
  function setSeason() {
    const name = currentSeason();
    document.documentElement.dataset.season = name;
    if (decorated === name) return;
    decorated = name;
    document.querySelectorAll("use.acc").forEach((u) => u.setAttribute("href", "#acc-" + name));
    const board = $("#board"), NS = "http://www.w3.org/2000/svg";
    board.querySelectorAll(":scope > .fall, :scope > .garland").forEach((n) => n.remove());

    const { count, size, time, colors } = SEASONS[name].fall;
    const fall = el("div", { class: "fall " + name, "aria-hidden": "true" });
    const between = ([a, b]) => a + Math.random() * (b - a);
    for (let i = 0; i < count; i++) {
      const bit = el("span"), t = between(time);
      bit.style.cssText = `left:${Math.random() * 100}%;--s:${between(size)}px;--t:${t}s;--d:${-Math.random() * t}s;` +
        `--x:${Math.random() * 40 - 20}px;--y:${8 + Math.random() * 84}%;--dy:${Math.random() * 36 - 18}px;--c:${colors[i % colors.length]};opacity:${0.35 + Math.random() * 0.5}`;
      fall.append(bit);
    }
    board.prepend(fall);

    const garland = document.createElementNS(NS, "svg");
    garland.setAttribute("class", "garland");
    garland.setAttribute("aria-hidden", "true");
    board.append(garland);
    const { at, draw } = GARLANDS[name];
    // провисає дугами по ширині дошки
    const hang = () => {
      const w = board.clientWidth;
      if (!w || !garland.isConnected) return;
      const n = Math.max(3, Math.round(w / 110)), step = (w - 16) / n;
      let wire = "M8 8", items = "";
      for (let i = 0; i < n; i++) {
        const x0 = 8 + i * step;
        wire += ` Q${x0 + step / 2} 30 ${x0 + step} 8`;
        at.forEach((t, j) => { items += draw(x0 + step * t, 8 + 44 * t * (1 - t), i * at.length + j); });
      }
      garland.setAttribute("viewBox", `0 0 ${w} 40`);
      garland.innerHTML = `<path d="${wire}" fill="none" stroke="#8a6a4d" stroke-width="1.4"/>${items}`;
    };
    new ResizeObserver(hang).observe(board);
  }

  // «Цього дня»: спогад, якому сьогодні виповнюється рівно місяць, два, рік…
  function monthsSince(day) {
    const now = new Date();
    const months = (now.getFullYear() - day.getFullYear()) * 12 + now.getMonth() - day.getMonth();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return months > 0 && now.getDate() === Math.min(day.getDate(), lastDay) ? months : 0;
  }
  function onThisDay() {
    const found = [];
    state.wishes.forEach((w) => {
      const n = w.done && w.done_at ? monthsSince(new Date(w.done_at)) : 0;
      if (n) found.push({ n, title: w.title, icon: catById(w.category).icon, photo: state.photos.find((p) => p.wish_id === w.id) });
    });
    state.photos.forEach((p) => {
      const n = !p.wish_id && p.taken_on ? monthsSince(parseYmd(p.taken_on)) : 0;
      if (n) found.push({ n, title: p.caption || "Фото з альбому", photo: p });
    });
    // річниці важливіші за місяці, з фото — за записи без фото
    return found.sort((a, b) => (b.n % 12 === 0) - (a.n % 12 === 0) || !!b.photo - !!a.photo || b.n - a.n)[0];
  }
  function agoText(n) {
    if (n % 12 === 0) return n === 12 ? "Рік тому" : `${n / 12} ${plural(n / 12, "рік", "роки", "років")} тому`;
    return n === 1 ? "Місяць тому" : `${n} ${plural(n, "місяць", "місяці", "місяців")} тому`;
  }
  function renderOnThisDay() {
    const box = $("#board-memory"), m = onThisDay();
    box.hidden = !m;
    if (!m) return;
    box.replaceChildren(
      el("span", { class: "bm-pic" }, m.photo ? el("img", { src: m.photo.url, alt: "" }) : m.icon),
      el("span", { class: "bm-text" }, el("span", { class: "bm-when" }, agoText(m.n)), el("span", { class: "bm-title" }, m.title)));
    box.onclick = () => {
      if (m.photo) return openLightbox(m.photo);
      setStatus("done");
      renderWishes();
      $("#status-filter").scrollIntoView({ behavior: "smooth" });
    };
  }

  function renderBoard() {
    if (!state.user) return;
    renderOnThisDay();
    setSeason();
    $("#greeting").textContent = `${greeting()}, ${author()}`;

    const t = today();
    const items = [
      ...state.wishes.filter((w) => !w.done && w.planned_for && w.planned_for >= t)
        .map((w) => ({ day: w.planned_for, what: `${catById(w.category).icon} ${w.title}` })),
      ...allDates().map((d) => ({ d, day: nextOcc(d) }))
        .filter((x) => x.day >= t && daysUntil(x.day) <= 30)
        .map(({ d, day }) => ({ day, what: `${kindById(d.kind).icon} ${d.title}`, note: dateNote(d, day) })),
    ].sort((a, b) => a.day.localeCompare(b.day)).slice(0, 3);

    $("#board-next").replaceChildren(...items.map((i) =>
      el("button", { type: "button", class: "next-item", onclick: () => goToDay(i.day) },
        el("span", { class: "next-when" }, whenText(i.day)),
        el("span", { class: "next-what" }, i.what, i.note ? el("small", {}, plainLinks(i.note)) : null))));
    $("#board-next").hidden = items.length === 0;
    $("#board-pet").hidden = false;
    if (!items.length) {
      const lines = [
        "Планів поки немає, тож Джек тренується за вас",
        "Поки ви вирішуєте, Джек уже при ділі",
        "Джек нагадує: насінинка сама себе не з'їсть",
        ...SEASONS[currentSeason()].lines,
      ];
      $("#pet-line").textContent = isNight()
        ? "Джек уже спить. Може, запланувати щось на завтра?"
        : lines[Math.floor(Date.now() / 86400000) % lines.length];
    }
    startPet(items.length > 0);

    const days = togetherDays();
    const stat = (n, label) => el("div", {}, el("b", {}, n), label);
    $("#board-stats").replaceChildren(...[
      days !== null && el("button", { type: "button", class: "stat-link", onclick: () => {
        document.querySelector('.tab[data-tab="photos"]').click();
        showStory(true);
      } }, el("b", {}, days), plural(days, "день разом ›", "дні разом ›", "днів разом ›")),
      stat(state.wishes.filter((w) => !w.done).length, "хочемо"),
      stat(state.wishes.filter((w) => w.done).length, "здійснили"),
      days === null && stat(state.photos.length, "фото"),
    ].filter(Boolean));
  }

  // =====================================================
  // ВСТАНОВЛЕННЯ НА ТЕЛЕФОН
  // =====================================================
  let installPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; renderInstallHint(); });
  window.addEventListener("appinstalled", () => { installPrompt = null; $("#install-hint").hidden = true; });

  const ua = navigator.userAgent;
  const isIOSDevice = () => /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = () => /android/i.test(ua);
  const isMobile = () => isIOSDevice() || isAndroid();
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function installInstructions() {
    if (isIOSDevice()) {
      return /crios|fxios|edgios/i.test(ua)
        ? "Відкрий сайт у Safari, натисни «Поділитися» (квадрат зі стрілкою), а потім «На початковий екран»."
        : "Натисни «Поділитися» (квадрат зі стрілкою внизу), прокрути й вибери «На початковий екран».";
    }
    if (isAndroid()) return "Натисни меню браузера ⋮ і вибери «Встановити», «Додати на головний екран» або «Додати на домашній екран».";
    return "Відкрий цей сайт на телефоні: просто відскануй QR-код камерою.";
  }

  async function promptInstall() {
    if (!installPrompt) return false;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $("#install-hint").hidden = true;
    return true;
  }

  // Плашка зверху — тільки на телефоні і тільки поки сайт не встановлено
  function renderInstallHint() {
    const box = $("#install-hint");
    let dismissed = false;
    try { dismissed = localStorage.getItem("install_dismissed") === "1"; } catch {}
    if (!state.user || !isMobile() || isStandalone() || dismissed) { box.hidden = true; return; }
    box.replaceChildren(...[
      el("div", { class: "install-ic" }, el("img", { src: "icons/icon-192.png", alt: "" })),
      el("div", { class: "wish-body" },
        el("b", {}, "Додай «Куточок» на екран телефону"),
        el("div", { class: "small muted" }, installPrompt ? "Він відкриватиметься як звичайний застосунок" : installInstructions())),
      installPrompt && el("button", { class: "btn btn-primary btn-sm", onclick: promptInstall }, "Встановити"),
      el("button", { class: "icon-btn", title: "Сховати (можна знайти в ⚙️)", onclick: () => {
        try { localStorage.setItem("install_dismissed", "1"); } catch {}
        box.hidden = true;
      } }, "✕"),
    ].filter(Boolean));
    box.hidden = false;
  }

  // QR-код з адресою сайту (для комп'ютера) — бібліотека вантажиться тільки коли треба
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    return new Promise((res, rej) => {
      const sc = document.createElement("script");
      sc.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
      sc.onload = res; sc.onerror = rej;
      document.head.append(sc);
    });
  }
  function qrBox() {
    const box = el("div", { class: "qr" });
    const url = location.href.split("#")[0];
    loadQr().then(() => {
      const q = window.qrcode(0, "M");
      q.addData(url); q.make();
      box.innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
      box.append(el("div", { class: "muted small" }, url.replace(/^https?:\/\//, "")));
    }).catch(() => box.append(el("div", { class: "muted small" }, url)));
    return box;
  }

  // =====================================================
  // РЕЗЕРВНА КОПІЯ
  // =====================================================
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // поля заголовків ZIP: [кількість байтів, число]
  function pack(...fields) {
    const view = new DataView(new ArrayBuffer(fields.reduce((s, [size]) => s + size, 0)));
    let at = 0;
    for (const [size, v] of fields) {
      size === 2 ? view.setUint16(at, v, true) : view.setUint32(at, v, true);
      at += size;
    }
    return new Uint8Array(view.buffer);
  }
  // ZIP без стиснення (JPEG уже стиснутий); list = [{ name, blob }]
  async function makeZip(list) {
    const d = new Date(), enc = new TextEncoder(), parts = [], dir = [];
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let offset = 0;
    for (const { name, blob } of list) {
      const n = enc.encode(name), crc = crc32(new Uint8Array(await blob.arrayBuffer())), size = blob.size;
      // 0x0800: назви в UTF-8
      const common = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc], [4, size], [4, size], [2, n.length], [2, 0]];
      parts.push(pack([4, 0x04034b50], ...common), n, blob);
      dir.push(pack([4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), n);
      offset += 30 + n.length + size;
    }
    const dirSize = dir.reduce((s, x) => s + x.length, 0);
    const end = pack([4, 0x06054b50], [2, 0], [2, 0], [2, list.length], [2, list.length], [4, dirSize], [4, offset], [2, 0]);
    return new Blob([...parts, ...dir, end], { type: "application/zip" });
  }

  const lastBackup = () => { try { return localStorage.getItem("last_backup"); } catch { return null; } };

  // Усі записи (data.json) і всі фото одним архівом у «Завантаження»
  async function saveBackup(progress) {
    const [wishes, photos, media, dates] = await Promise.all([
      api.list("wishes"), api.listPhotos(), api.list("media"), api.list("important_dates"),
    ]);
    const list = [], rows = [];
    let failed = 0;
    for (const [i, p] of photos.entries()) {
      progress(`Фото ${i + 1} з ${photos.length}…`);
      const { url, ...row } = p;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status);
        const caption = (p.caption || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, " ").trim().slice(0, 40);
        const file = `photos/${[p.taken_on || p.created_at.slice(0, 10), caption, `(${i + 1})`].filter(Boolean).join(" ")}.jpg`;
        list.push({ name: file, blob: await res.blob() });
        rows.push({ ...row, file });
      } catch {
        failed++;
        rows.push(row);
      }
    }
    progress("Пакую…");
    const data = { exported_at: new Date().toISOString(), wishes, photos: rows, media, important_dates: dates };
    list.unshift({ name: "data.json", blob: new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }) });
    const href = URL.createObjectURL(await makeZip(list));
    const a = el("a", { href, download: `kutochok-${today()}.zip` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    return { photos: photos.length, failed };
  }

  function backupSection() {
    const note = el("p", { class: "muted small" });
    const draw = () => {
      note.textContent = "Архів з усіма записами й фото у «Завантаженнях». " +
        (lastBackup() ? `Остання копія на цьому пристрої: ${fmtDate(lastBackup())}` : "Тут копію ще не зберігали.");
    };
    draw();
    const btn = el("button", { type: "button", class: "btn btn-soft btn-sm" }, "💾 Зберегти копію");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "Збираю…";
      try {
        const res = await saveBackup((text) => (btn.textContent = text));
        if (res.failed) toast(`Архів збережено, але без ${res.failed} з ${res.photos} фото. Спробуй ще раз`);
        else {
          try { localStorage.setItem("last_backup", new Date().toISOString()); } catch {}
          draw();
          toast("Копію збережено 💾");
        }
      } catch (e) { toast("Не вдалося зберегти копію: " + e.message); }
      btn.disabled = false;
      btn.textContent = "💾 Зберегти копію";
    });
    return section("💾 Резервна копія", note, btn);
  }

  // =====================================================
  // НАЛАШТУВАННЯ ⚙️
  // =====================================================
  function section(title, ...children) {
    return el("div", { class: "set-section" }, el("h3", {}, title), ...children);
  }

  // кадрування аватарки: фото тягнуть пальцем, масштаб — щипком або повзунком.
  // Повертає квадратний JPEG або null, якщо передумали
  function cropPhoto(file) {
    return new Promise((resolve, reject) => {
      const src = URL.createObjectURL(file);
      const img = new Image();
      img.onerror = () => { URL.revokeObjectURL(src); reject(new Error(`Не вдалося відкрити «${file.name}»`)); };
      img.onload = () => {
        img.alt = "";
        const stage = el("div", { class: "crop-stage" }, img);
        const zoom = el("input", { type: "range", min: 1, max: 4, step: 0.01, value: 1, "aria-label": "Масштаб" });
        const cancel = el("button", { type: "button", class: "btn btn-ghost" }, "Скасувати");
        const save = el("button", { type: "button", class: "btn btn-primary" }, "Зберегти");
        const box = el("div", { class: "crop", role: "dialog", "aria-modal": "true", "aria-label": "Кадрування фото" },
          el("div", { class: "crop-card" },
            el("h2", {}, "Посунь і наблизь"), stage, zoom,
            el("div", { class: "modal-actions" }, cancel, save)));
        document.body.append(box);

        const size = stage.clientWidth, base = size / Math.min(img.naturalWidth, img.naturalHeight);
        let k = base, x = (size - img.naturalWidth * k) / 2, y = (size - img.naturalHeight * k) / 2;
        // фото завжди закриває всю рамку
        const draw = () => {
          x = Math.min(0, Math.max(size - img.naturalWidth * k, x));
          y = Math.min(0, Math.max(size - img.naturalHeight * k, y));
          img.style.width = img.naturalWidth * k + "px";
          img.style.transform = `translate(${x}px, ${y}px)`;
        };
        // наближення навколо точки (ax, ay)
        const scaleTo = (z, ax = size / 2, ay = size / 2) => {
          z = Math.min(4, Math.max(1, z));
          const next = base * z;
          x = ax - (ax - x) * (next / k);
          y = ay - (ay - y) * (next / k);
          k = next;
          zoom.value = z;
          draw();
        };
        draw();

        const points = new Map();
        const at = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
        const pinch = () => {
          const [a, b] = [...points.values()];
          return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        };
        stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); points.set(e.pointerId, at(e)); });
        stage.addEventListener("pointermove", (e) => {
          const prev = points.get(e.pointerId);
          if (!prev) return;
          const before = points.size === 2 && pinch(), now = at(e);
          points.set(e.pointerId, now);
          if (points.size === 1) { x += now.x - prev.x; y += now.y - prev.y; draw(); }
          else if (before && before.d) {
            const after = pinch();
            x += after.x - before.x;
            y += after.y - before.y;
            scaleTo((k / base) * (after.d / before.d), after.x, after.y);
          }
        });
        ["pointerup", "pointercancel"].forEach((t) => stage.addEventListener(t, (e) => points.delete(e.pointerId)));
        stage.addEventListener("wheel", (e) => {
          e.preventDefault();
          const p = at(e);
          scaleTo((k / base) * (e.deltaY < 0 ? 1.1 : 1 / 1.1), p.x, p.y);
        }, { passive: false });
        zoom.addEventListener("input", () => scaleTo(Number(zoom.value)));

        const finish = (result) => {
          document.removeEventListener("keydown", onKey, true);
          box.remove();
          URL.revokeObjectURL(src);
          resolve(result);
        };
        // Escape закриває лише кадрування, а не налаштування під ним
        const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); finish(null); } };
        document.addEventListener("keydown", onKey, true);
        cancel.addEventListener("click", () => finish(null));
        save.addEventListener("click", () => {
          const c = document.createElement("canvas");
          c.width = c.height = 400;
          c.getContext("2d").drawImage(img, -x / k, -y / k, size / k, size / k, 0, 0, 400, 400);
          c.toBlob((b) => finish(b), "image/jpeg", 0.92);
        });
      };
      img.src = src;
    });
  }

  // своя аватарка: вибрати фото або прибрати
  function avatarPicker() {
    const box = el("div", { class: "avatar-edit" });
    const input = el("input", { type: "file", accept: "image/*", hidden: true });
    const change = async (action, done) => {
      box.classList.add("busy");
      try {
        await action();
        state.avatars = await api.listAvatars();
        renderWishesAll(); renderMedia();
        toast(done);
      } catch (e) { toast("Не вдалося: " + e.message); }
      box.classList.remove("busy");
      draw();
    };
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      try {
        const cropped = await cropPhoto(file);
        if (cropped) change(() => api.setAvatar(state.me, cropped), "Аватарку змінено 🤎");
      } catch (e) { toast(e.message); }
    });
    function draw() {
      const has = state.avatars.some((a) => a.id === state.me);
      const face = who(author());
      face.classList.add("big");
      box.replaceChildren(face,
        el("button", { type: "button", class: "btn btn-soft btn-sm", onclick: () => input.click() }, has ? "📷 Інше фото" : "📷 Вибрати фото"),
        ...(has ? [el("button", { type: "button", class: "link-btn", onclick: () => change(() => api.removeAvatar(state.me), "Аватарку прибрано") }, "Прибрати")] : []),
        input);
    }
    draw();
    return box;
  }

  function openSettings() {
    // Профіль
    const nameInput = el("input", { value: author(), maxlength: 40, placeholder: "Як тебе підписувати" });
    const saveName = el("button", { type: "button", class: "btn btn-soft btn-sm" }, "Зберегти");
    saveName.addEventListener("click", async () => {
      const name = nameInput.value.trim();
      const old = author();
      if (!name || name === old) return;
      saveName.disabled = true;
      try {
        state.user = await api.updateProfile(name, old);
        $("#user-name").textContent = author();
        [state.wishes, state.photos, state.media, state.dates] = await Promise.all([
          api.list("wishes"), api.listPhotos(), api.list("media"), api.list("important_dates"),
        ]);
        renderWishesAll(); renderMedia(); renderPhotos();
        toast("Ім'я змінено 🤎");
      } catch (e) { toast("Не вдалося: " + e.message); }
      saveName.disabled = false;
    });

    // Встановлення
    let install;
    if (isStandalone()) install = el("p", { class: "muted small" }, "✅ Ти вже користуєшся встановленим застосунком.");
    else if (installPrompt) install = el("button", { type: "button", class: "btn btn-primary btn-sm", onclick: async () => { await promptInstall(); closeModal(); } }, "📱 Встановити застосунок");
    else install = el("div", { class: "install-steps" },
      el("p", { class: "muted small" }, installInstructions()),
      !isMobile() && qrBox());

    // Пароль
    const pass = el("input", { type: "password", placeholder: "Новий пароль (мін. 6 символів)", autocomplete: "new-password", minlength: 6 });
    const savePass = el("button", { type: "button", class: "btn btn-soft btn-sm" }, "Змінити");
    savePass.addEventListener("click", async () => {
      if (pass.value.length < 6) return toast("Пароль має бути щонайменше 6 символів");
      savePass.disabled = true;
      try { await api.changePassword(pass.value); pass.value = ""; toast("Пароль змінено 🔒"); }
      catch (e) { toast("Не вдалося: " + e.message); }
      savePass.disabled = false;
    });

    openModal(
      el("h2", {}, "Налаштування ⚙️"),
      section("👤 Я", avatarPicker(), el("p", { class: "muted small" }, "Так тебе підписуватиме на хотілках, фото й фільмах (і на вже доданих теж)."),
        el("div", { class: "inline-form" }, nameInput, saveName)),
      section("📱 Застосунок на телефоні", install),
      section("🌙 Тема", el("p", { class: "muted small" }, "«Авто» вмикає вечірню тему з 20:00 до 7:00. Діє на цьому пристрої."), themeSwitch()),
      section("🔔 Сповіщення", el("button", { type: "button", class: "btn btn-soft btn-sm", onclick: openNotifyModal }, "Налаштувати сповіщення")),
      backupSection(),
      section("🔒 Пароль", el("div", { class: "inline-form" }, pass, savePass)),
      el("div", { class: "modal-actions" },
        el("button", { type: "button", class: "btn btn-ghost", onclick: async () => { closeModal(); await api.signOut(); state.user = null; showLogin(); } }, "Вийти з акаунта"),
        el("button", { type: "button", class: "btn btn-primary", onclick: closeModal }, "Готово"))
    );
  }
  $("#settings-btn").addEventListener("click", openSettings);

  // =====================================================
  // ВЕЧІРНЯ ТЕМА
  // =====================================================
  const getThemeMode = () => { try { return localStorage.getItem("theme") || "auto"; } catch { return "auto"; } };
  function applyTheme() {
    const m = getThemeMode(), h = new Date().getHours();
    const dark = m === "dark" || (m === "auto" && (h >= 20 || h < 7));
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#18110d" : "#f1e6d8");
  }
  function themeSwitch() {
    const wrap = el("div", { class: "seg theme-seg" });
    const opts = [["auto", "Авто"], ["light", "Світла"], ["dark", "Вечірня"]];
    const draw = () => wrap.replaceChildren(...opts.map(([v, label]) =>
      el("button", { type: "button", class: getThemeMode() === v ? "active" : "", onclick: () => {
        try { localStorage.setItem("theme", v); } catch {}
        applyTheme(); draw();
      } }, label)));
    draw();
    return wrap;
  }
  applyTheme();
  setInterval(applyTheme, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { applyTheme(); renderBoard(); reloadData(); } });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    // Коли з'являється нова версія сайту — один раз перезавантажитись, щоб її показати
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
      })
      .catch(() => {});
  }

  // Відкрити вкладку з адреси (#calendar, #wishes…), напр. після натискання на сповіщення
  function openTabFromHash() {
    const t = document.querySelector(`.tab[data-tab="${location.hash.slice(1)}"]`);
    if (t && state.user) t.click();
  }
  window.addEventListener("hashchange", openTabFromHash);

  // =====================================================
  // СПОВІЩЕННЯ
  // =====================================================
  const PUSH_PREFS = [
    { key: "reminders", label: "Важливі дати й плани", hint: "зранку: що сьогодні, завтра і через тиждень" },
    { key: "partner",   label: "Новини від другої половинки", hint: "коли додано нову хотілку" },
  ];
  const defaultPrefs = () => ({ reminders: true, partner: true });
  const b64ToUint8 = (b64) => {
    const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };

  async function openNotifyModal() {
    const head = el("h2", {}, "Сповіщення 🔔");
    const closeBtn = () => el("button", { type: "button", class: "btn btn-ghost", onclick: closeModal }, "Закрити");
    const info = (text) => openModal(head, el("p", { class: "muted" }, text), el("div", { class: "modal-actions" }, closeBtn()));

    if (DEMO || !cfg.VAPID_PUBLIC_KEY)
      return info("Сповіщення запрацюють, коли буде налаштований Supabase і VAPID_PUBLIC_KEY у config.js (інструкція в README).");
    if (isIOSDevice() && !isStandalone())
      return info("На iPhone сповіщення працюють тільки у встановленому застосунку (iOS 16.4+). Додай сайт на початковий екран (Поділитися → На початковий екран), відкрий його звідти і натисни 🔔 там.");
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
      return info("Цей браузер не підтримує сповіщення 😕");
    if (Notification.permission === "denied")
      return info("Сповіщення заблоковані в налаштуваннях телефону чи браузера. Дозволь їх для цього сайту і спробуй ще раз.");

    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();

    if (!sub) {
      const on = el("button", { type: "button", class: "btn btn-primary" }, "🔔 Увімкнути");
      on.addEventListener("click", async () => {
        on.disabled = true;
        try {
          if ((await Notification.requestPermission()) !== "granted") {
            toast("Без дозволу сповіщення не прийдуть");
            on.disabled = false;
            return;
          }
          const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(cfg.VAPID_PUBLIC_KEY) });
          await api.savePush(s, defaultPrefs());
          toast("Сповіщення увімкнено 🎉");
          openNotifyModal();
        } catch (e) { toast("Не вдалося: " + e.message); on.disabled = false; }
      });
      return openModal(head,
        el("p", { class: "muted" }, "Нагадаю про дні народження, річниці й плани, а ще повідомлю, коли друга половинка додасть нову хотілку."),
        el("div", { class: "modal-actions" }, closeBtn(), on));
    }

    let row = await api.getPush(sub.endpoint).catch(() => null);
    if (!row) await api.savePush(sub, defaultPrefs()).catch(() => {});
    const prefs = { ...defaultPrefs(), ...((row && row.prefs) || {}) };

    const boxes = PUSH_PREFS.map((p) => {
      const cb = el("input", { type: "checkbox", checked: prefs[p.key] });
      cb.addEventListener("change", async () => {
        prefs[p.key] = cb.checked;
        try { await api.updatePushPrefs(sub.endpoint, prefs); }
        catch (e) { toast("Не вдалося: " + e.message); cb.checked = !cb.checked; prefs[p.key] = cb.checked; }
      });
      return el("label", { class: "check-row pref" }, cb,
        el("div", {}, el("div", { class: "pref-label" }, p.label), el("div", { class: "pref-hint" }, p.hint)));
    });

    const test = el("button", { type: "button", class: "btn btn-soft" }, "Надіслати тестове");
    test.addEventListener("click", async () => {
      test.disabled = true;
      try {
        const n = await api.testPush();
        toast(n ? "Надіслано, зачекай кілька секунд 📬" : "Не знайшов цей пристрій. Вимкни й увімкни сповіщення ще раз");
      } catch (e) { toast("Не вдалося: " + e.message); }
      test.disabled = false;
    });
    const off = el("button", { type: "button", class: "btn btn-ghost" }, "Вимкнути тут");
    off.addEventListener("click", async () => {
      await api.deletePush(sub.endpoint).catch(() => {});
      await sub.unsubscribe().catch(() => {});
      toast("Сповіщення на цьому пристрої вимкнено");
      closeModal();
    });

    openModal(head,
      el("p", { class: "muted small" }, "✅ На цьому пристрої сповіщення увімкнені. Що надсилати:"),
      boxes,
      el("div", { class: "modal-actions" }, off, test),
      el("div", { class: "modal-actions" }, closeBtn()));
  }
  $("#notify-btn").addEventListener("click", openNotifyModal);

  // =====================================================
  // ФІЛЬМИ І СЕРІАЛИ
  // =====================================================
  const STATUS_LABEL = { want: "Хочемо", watching: "Дивимось", watched: "Переглянули" };

  function renderMedia() {
    const list = state.media.filter((m) => m.status === state.mStatus && (state.mKind === "all" || m.kind === state.mKind));
    if (state.mStatus === "watched") list.sort((a, b) => (b.watched_at || "").localeCompare(a.watched_at || ""));
    $("#media-list").replaceChildren(...list.map(mediaItem));
    const empty = $("#media-empty");
    empty.hidden = list.length > 0;
    empty.textContent = {
      want: "Список порожній. Що хочете подивитись? 🍿",
      watching: "Зараз нічого не дивитесь",
      watched: "Тут з'являться переглянуті фільми з вашими оцінками",
    }[state.mStatus];
    renderStory();
  }

  // оцінка кавовими зернятками (без onSet — лише показ)
  const BEAN = '<svg viewBox="0 0 20 20"><ellipse cx="10" cy="10" rx="6.4" ry="8.4" transform="rotate(35 10 10)"/><path d="M14.2 5C9.6 7.4 11.6 11.8 6 15"/></svg>';
  function beans(value, onSet) {
    return el("span", { class: "beans", ...(onSet ? {} : { title: `${value} з 5` }) },
      [1, 2, 3, 4, 5].map((n) => {
        const b = el(onSet ? "button" : "span", {
          class: "bean" + (n <= value ? " on" : ""),
          ...(onSet ? { type: "button", "aria-label": `${n} з 5`, onclick: () => onSet(n) } : {}),
        });
        b.innerHTML = BEAN;
        return b;
      })
    );
  }

  // фільм чи серіал як квиток у кіно
  function mediaItem(m) {
    const series = m.kind === "series";
    const ratings = m.ratings || {};
    let next = null;
    if (m.status === "want" && series) next = ["▶ Почали дивитись", "watching"];
    else if (m.status === "want") next = ["✓ Подивились", "watched"];
    else if (m.status === "watching") next = ["✓ Додивились", "watched"];

    const date = (m.status === "watched" && m.watched_at) || m.created_at;
    const others = Object.entries(ratings).filter(([k, v]) => k !== state.me && v);

    return el("li", { class: "ticket " + m.status },
      el("div", { class: "tk-stub", "aria-hidden": "true" },
        el("span", { class: "tk-ic" }, series ? "📺" : "🎬"), el("span", { class: "tk-kind" }, series ? "серіал" : "фільм")),
      el("div", { class: "tk-body" },
        el("div", { class: "tk-head" },
          el("div", { class: "wish-title" }, m.title),
          m.status !== "want" && el("button", { class: "icon-btn", title: "Повернути в «Хочемо»", "aria-label": "Повернути в «Хочемо»", onclick: () => setMediaStatus(m, "want") }, "↺"),
          el("button", { class: "icon-btn", title: "Змінити", "aria-label": "Змінити", onclick: () => openEditMedia(m) }, "✎"),
          el("button", { class: "icon-btn", title: "Видалити", "aria-label": "Видалити", onclick: () => removeMedia(m) }, "✕")),
        m.note && el("div", { class: "wish-note", onclick: (e) => e.currentTarget.classList.toggle("open") }, linkify(m.note)),
        series && m.status === "watching" && el("div", { class: "tk-seat" },
          "зупинились на ", el("b", {}, m.progress || "—"),
          el("button", { type: "button", class: "link-btn", onclick: () => editProgress(m) }, "змінити")),
        m.status === "watched" && el("div", { class: "tk-ratings" },
          el("div", {}, who(author()), beans(ratings[state.me] || 0, (n) => rateMedia(m, n))),
          others.map(([k, v]) => el("div", {}, who(displayName(k)), beans(v)))),
        el("div", { class: "tk-foot" },
          who(m.author_name),
          el("span", { class: "tk-date" }, new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short" }).format(new Date(date))),
          next && el("button", { type: "button", class: "btn btn-soft btn-sm", onclick: () => setMediaStatus(m, next[1]) }, next[0])))
    );
  }

  async function patchMedia(m, patch) {
    await api.update("media", m.id, patch);
    Object.assign(m, patch);
    renderMedia();
  }

  async function setMediaStatus(m, status) {
    try {
      await patchMedia(m, { status, watched_at: status === "watched" ? new Date().toISOString() : null });
      toast(status === "watched" ? "Переглянули! Тепер оцініть зернятками ☕" : `Перенесено в «${STATUS_LABEL[status]}»`);
    } catch (e) { toast("Не вдалося: " + e.message); }
  }

  async function rateMedia(m, n) {
    try { await patchMedia(m, { ratings: { ...(m.ratings || {}), [state.me]: n } }); }
    catch (e) { toast("Не вдалося: " + e.message); }
  }

  async function editProgress(m) {
    const v = prompt("На якій серії зупинились? Наприклад: S2E5", m.progress || "S1E1");
    if (v === null) return;
    try { await patchMedia(m, { progress: v.trim() || null }); } catch (e) { toast("Не вдалося: " + e.message); }
  }

  async function removeMedia(m) {
    if (!confirm(`Видалити «${m.title}»?`)) return;
    try {
      await api.remove("media", m.id);
      state.media = state.media.filter((x) => x.id !== m.id);
      renderMedia();
    } catch (e) { toast("Не вдалося: " + e.message); }
  }

  document.querySelectorAll("#media-kind-new button").forEach((b) =>
    b.addEventListener("click", () => {
      state.newKind = b.dataset.k;
      document.querySelectorAll("#media-kind-new button").forEach((x) => x.classList.toggle("active", x === b));
    })
  );
  document.querySelectorAll("#media-status button").forEach((b) =>
    b.addEventListener("click", () => {
      state.mStatus = b.dataset.s;
      document.querySelectorAll("#media-status button").forEach((x) => x.classList.toggle("active", x === b));
      renderMedia();
    })
  );
  document.querySelectorAll("#media-kind .chip").forEach((b) =>
    b.addEventListener("click", () => {
      state.mKind = b.dataset.k;
      document.querySelectorAll("#media-kind .chip").forEach((x) => x.classList.toggle("active", x === b));
      renderMedia();
    })
  );

  $("#media-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("#media-title").value.trim();
    if (!title) return;
    const btn = $("#media-form button[type=submit]");
    btn.disabled = true;
    try {
      const row = await api.insert("media", {
        title, kind: state.newKind, status: "want", note: $("#media-note").value.trim() || null,
        ratings: {}, author_name: author(),
      });
      state.media.unshift(row);
      $("#media-title").value = "";
      $("#media-note").value = "";
      if (state.mStatus !== "want") document.querySelector('#media-status [data-s="want"]').click();
      else renderMedia();
      toast("Додано в список 🍿");
      closeSheet();
    } catch (ex) { toast("Не вдалося додати: " + ex.message); }
    finally { btn.disabled = false; }
  });

  $("#random-media").addEventListener("click", () =>
    showRandom($("#media-random-result"),
      state.media.filter((m) => m.status === "want" && (state.mKind === "all" || m.kind === state.mKind)),
      "У списку «Хочемо» поки порожньо 🍿",
      (m) => `${m.kind === "series" ? "📺" : "🎬"} ${m.title}`)
  );

  // =====================================================
  // ФОТО
  // =====================================================
  function renderPhotos() {
    $("#photo-grid").replaceChildren(...state.photos.map((p) =>
      el("figure", { class: "polaroid", onclick: () => openLightbox(p) },
        el("img", { src: p.url, alt: p.caption || "фото", loading: "lazy" }),
        el("figcaption", {}, p.caption || (p.taken_on ? fmtDate(p.taken_on) : ""))
      )
    ));
    $("#photo-empty").hidden = state.photos.length > 0;
    renderCalendar();
    renderBoard();
  }

  $("#photo-file").addEventListener("change", (e) => {
    const n = e.target.files.length;
    $("#file-label").textContent = n ? `📎 Вибрано фото: ${n}` : "📎 Вибрати фото";
  });

  $("#photo-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const files = [...$("#photo-file").files];
    if (!files.length) return;
    const btn = $("#photo-form button[type=submit]");
    btn.disabled = true;
    const meta = { caption: $("#photo-caption").value.trim() || null, taken_on: $("#photo-date").value || null, author_name: author() };
    let ok = 0;
    for (const [i, f] of files.entries()) {
      btn.textContent = `Завантажую ${i + 1}/${files.length}…`;
      try { state.photos.unshift(await api.addPhoto(f, meta)); ok++; } catch (ex) { toast(ex.message); }
    }
    btn.textContent = "Додати в альбом";
    btn.disabled = false;
    $("#photo-form").reset();
    $("#file-label").textContent = "📎 Вибрати фото";
    if (ok) { toast(`Додано фото: ${ok} 📷`); closeSheet(); }
    renderPhotos();
  });

  // list — по чому гортати: альбом, один спогад, день календаря чи вся історія
  let lbList = [];
  function openLightbox(p, list = state.photos) {
    lbList = list.some((x) => x.id === p.id) ? list : [p];
    showPhoto(p);
    $("#lightbox").hidden = false;
  }
  const lbIndex = () => lbList.findIndex((x) => state.openPhoto && x.id === state.openPhoto.id);
  function stepPhoto(d) {
    const next = lbList[lbIndex() + d];
    if (next) showPhoto(next);
  }
  function showPhoto(p) {
    state.openPhoto = p;
    const wish = p.wish_id && state.wishes.find((w) => w.id === p.wish_id);
    $("#lb-img").src = p.url;
    $("#lb-caption").textContent = p.caption || "";
    $("#lb-meta").textContent = [
      p.taken_on && fmtDate(p.taken_on),
      p.author_name && `додав(ла) ${p.author_name}`,
      wish && "спогад до хотілки",
    ].filter(Boolean).join(" · ");
    const i = lbIndex(), many = lbList.length > 1;
    $("#lb-count").textContent = many ? `${i + 1} / ${lbList.length}` : "";
    $("#lb-prev").hidden = !many || i === 0;
    $("#lb-next").hidden = !many || i === lbList.length - 1;
    // сусідні вантажимо наперед, щоб гортання не чекало
    [lbList[i - 1], lbList[i + 1]].forEach((n) => { if (n) new Image().src = n.url; });
  }
  // підпис і дату вже доданого фото можна змінити
  function openEditPhoto(p) {
    const caption = el("input", { value: p.caption || "", maxlength: 140, placeholder: "Підпис (необов'язково)", "aria-label": "Підпис" });
    const date = el("input", { type: "date", value: p.taken_on || "", "aria-label": "Дата фото" });
    const wish = p.wish_id && state.wishes.find((w) => w.id === p.wish_id);
    const hint = wish && wish.done && el("p", { class: "muted small" },
      "Це спогад до хотілки: в «Нашій історії» він стоїть на даті здійснення. Її міняють у меню «⋯» самої хотілки.");
    openEditModal("Змінити фото", [caption, date, hint], async () => {
      const patch = { caption: caption.value.trim() || null, taken_on: date.value || null };
      await api.update("photos", p.id, patch);
      Object.assign(p, patch);
      renderPhotos();
      if (state.openPhoto) showPhoto(p);
    });
  }

  const closeLightbox = () => { $("#lightbox").hidden = true; state.openPhoto = null; };
  $("#lb-edit").addEventListener("click", () => state.openPhoto && openEditPhoto(state.openPhoto));
  $("#lb-prev").addEventListener("click", () => stepPhoto(-1));
  $("#lb-next").addEventListener("click", () => stepPhoto(1));
  document.addEventListener("keydown", (e) => {
    if ($("#lightbox").hidden || !$("#modal").hidden) return;
    if (e.key === "ArrowLeft") stepPhoto(-1);
    if (e.key === "ArrowRight") stepPhoto(1);
  });
  // свайп по фото: вліво — наступне, вправо — попереднє
  let swipe = null;
  const lbStage = $("#lb-stage");
  lbStage.addEventListener("pointerdown", (e) => {
    swipe = e.isPrimary && !e.target.closest("button") ? { x: e.clientX, y: e.clientY } : null;
  });
  lbStage.addEventListener("pointercancel", () => { swipe = null; });
  lbStage.addEventListener("pointerup", (e) => {
    if (!swipe || !e.isPrimary) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepPhoto(dx < 0 ? 1 : -1);
  });
  $("#lb-close").addEventListener("click", closeLightbox);
  $("#lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox") closeLightbox(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeLightbox(); closeModal(); closeSheet(); } });
  $("#lb-delete").addEventListener("click", async () => {
    const p = state.openPhoto;
    if (!p || !confirm("Видалити це фото?")) return;
    try {
      await api.deletePhoto(p);
      state.photos = state.photos.filter((x) => x.id !== p.id);
      closeLightbox();
      renderPhotos();
      renderWishesAll();
    } catch (e) { toast("Не вдалося: " + e.message); }
  });

  // ---------- start ----------
  renderCatChips();
  (async () => {
    const user = await api.currentUser().catch(() => null);
    user ? showApp(user) : showLogin();
  })();
})();
