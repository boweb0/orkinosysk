import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore, collection, doc, onSnapshot, setDoc, addDoc, updateDoc, deleteDoc,
  getDoc, getDocs, query, where, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const db = getFirestore(initializeApp(firebaseConfig));
const $app = document.getElementById("app");
const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];

/* ---------------- yardımcılar ---------------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = (iso) => (iso ? iso.split("-").reverse().join(".") : "");
const fmtTs = (ts) => { const d = new Date(ts); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const PW_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randPw = (n = 6) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => PW_CHARS[b % PW_CHARS.length]).join("");
async function sha(pw, salt) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + pw));
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const fullName = (s) => `${s.firstName || ""} ${s.lastName || ""}`.trim();
const byName = (a, b) => fullName(a).localeCompare(fullName(b), "tr");
async function run(fn) {
  try { await fn(); } catch (e) { console.error(e); alert("Hata: " + (e.message || e)); }
}

/* ---------------- durum ---------------- */
const S = {
  booted: false, role: null, user: null, adminDoc: null,
  teachers: [], groups: [], students: [], attendance: [], logs: [],
  loaded: {}, error: "", notice: "", loginTab: "admin", loginErr: "",
  top: "yonetim", sub: { yonetim: "yeni", izleme: "bildirim" }, tt: "gruplar",
  detail: null, edit: null, att: { groupId: null, date: today(), marks: {} }, pending: false
};
let unsubs = [];

function listen() {
  unsubs.forEach((f) => f()); unsubs = []; S.loaded = {};
  ["teachers", "groups", "students", "attendance", "logs"].forEach((key) => {
    unsubs.push(onSnapshot(collection(db, key), (snap) => {
      S[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      S.loaded[key] = true;
      if (S.role === "teacher") {
        const me = S.teachers.find((t) => t.id === S.user.id);
        if (S.loaded.teachers && (!me || !me.active)) { logout(); return; }
        if (me) S.user = me;
      }
      render();
    }, (err) => { S.error = "Veritabanı hatası: " + err.message; render(true); }));
  });
}
const allLoaded = () => ["teachers", "groups", "students", "attendance", "logs"].every((k) => S.loaded[k]);

function logout() {
  unsubs.forEach((f) => f()); unsubs = [];
  sessionStorage.removeItem("orkinos");
  Object.assign(S, { role: null, user: null, detail: null, edit: null, notice: "", loginErr: "", loaded: {}, tt: "gruplar", top: "yonetim" });
  render(true);
}

async function boot() {
  try {
    const snap = await getDoc(doc(db, "settings", "admin"));
    S.adminDoc = snap.exists() ? snap.data() : null;
    const sess = JSON.parse(sessionStorage.getItem("orkinos") || "null");
    if (sess && sess.role === "admin" && S.adminDoc) { S.role = "admin"; listen(); }
    else if (sess && sess.role === "teacher") {
      const t = await getDoc(doc(db, "teachers", sess.id));
      if (t.exists() && t.data().active) { S.role = "teacher"; S.user = { id: t.id, ...t.data() }; listen(); }
    }
  } catch (e) {
    S.error = "Veritabanına bağlanılamadı: " + e.message + " (Firestore kurallarını ve internet bağlantısını kontrol edin.)";
  }
  S.booted = true; render(true);
}

/* ---------------- veri yardımcıları ---------------- */
const groupById = (id) => S.groups.find((g) => g.id === id);
const studentsOfGroup = (gid) => S.students.filter((s) => (s.groupIds || []).includes(gid));
const myGroups = () => S.groups.filter((g) => g.teacherId === S.user.id);
const myStudents = () => { const ids = new Set(myGroups().map((g) => g.id)); return S.students.filter((s) => (s.groupIds || []).some((g) => ids.has(g))); };
const groupNames = (s) => (s.groupIds || []).map((id) => groupById(id)?.name).filter(Boolean).join(", ") || "—";
const dayOrder = (d) => { const i = DAYS.indexOf(d); return i < 0 ? 99 : i; };

function remBadge(s) {
  const r = Number(s.remaining || 0);
  if (r <= 0) return `<span class="b red">Bitti</span>`;
  if (r === 1) return `<span class="b orange">1 — yenileme</span>`;
  return `<b>${r}</b>`;
}

/* ---------------- görünümler ---------------- */
function header() {
  const who = S.role === "admin" ? "Kulüp Sahibi" : esc(S.user?.name || "Hoca");
  return `<header class="top"><div class="brand"><img src="logo.jpg" alt="" onerror="this.style.display='none'"><div><b>ORKINOS</b><small>Yüzme Spor Kulübü</small></div></div>
  <div class="user"><span>${who}</span><button class="btn sm ghost" data-act="logout">Çıkış</button></div></header>`;
}

function loginView() {
  const first = !S.adminDoc;
  let form = "";
  if (S.loginTab === "admin") {
    form = first
      ? `<form class="card" data-form="admin-setup"><h3>İlk kurulum</h3><p class="muted">Yönetici şifresini belirleyin (en az 6 karakter).</p>
         <label>Yeni şifre<input type="password" name="pw" required minlength="6" autocomplete="new-password"></label><br>
         <label>Şifre tekrar<input type="password" name="pw2" required minlength="6" autocomplete="new-password"></label>
         <button class="btn big">Şifreyi kaydet ve gir</button></form>`
      : `<form class="card" data-form="admin-login"><h3>Yönetici girişi</h3>
         <label>Şifre<input type="password" name="pw" required autocomplete="current-password"></label>
         <button class="btn big">Giriş yap</button></form>`;
  } else {
    form = `<form class="card" data-form="teacher-login"><h3>Hoca girişi</h3>
      <label>Giriş numarası<input name="code" inputmode="numeric" required autocomplete="username"></label><br>
      <label>Şifre<input type="password" name="pw" required autocomplete="current-password"></label>
      <button class="btn big">Giriş yap</button></form>`;
  }
  return `<div class="login"><div class="logo"><img src="logo.jpg" alt="" onerror="this.style.display='none'"><h1>ORKINOS</h1><small>YÜZME SPOR KULÜBÜ</small></div>
    ${S.error ? `<div class="error">${esc(S.error)}</div>` : ""}
    <div class="tabs2"><button data-act="ltab" data-v="admin" class="${S.loginTab === "admin" ? "on" : ""}">Yönetici</button>
    <button data-act="ltab" data-v="teacher" class="${S.loginTab === "teacher" ? "on" : ""}">Hoca</button></div>
    ${S.loginErr ? `<div class="error">${esc(S.loginErr)}</div>` : ""}${form}</div>`;
}

function studentTable(list, { actions = false } = {}) {
  if (!list.length) return `<p class="muted">Kayıtlı öğrenci yok.</p>`;
  const rows = list.slice().sort(byName).map((s) => {
    const nameCell = actions
      ? `<button class="btn sm ghost" data-act="detail" data-id="${s.id}">${esc(fullName(s))}</button>`
      : esc(fullName(s));
    return `<tr ${actions ? "" : `class="click" data-act="detail" data-id="${s.id}"`}>
      <td><b>${nameCell}</b></td><td>${esc(groupNames(s))}</td><td>${esc(s.phone)}</td><td>${esc(s.parentPhone) || "—"}</td>
      <td>${esc(s.age) || "—"}</td><td>${esc(s.gender) || "—"}</td><td>${remBadge(s)}</td>
      ${actions ? `<td><div class="row-actions"><button class="btn sm" data-act="edit" data-kind="student" data-id="${s.id}">Düzenle</button>
      <button class="btn sm red" data-act="del-student" data-id="${s.id}">Sil</button></div></td>` : ""}</tr>`;
  }).join("");
  return `<div class="tw"><table><thead><tr><th>Ad Soyad</th><th>Gruplar</th><th>Telefon</th><th>Veli Tel.</th><th>Yaş</th><th>Cinsiyet</th><th>Kalan seans</th>${actions ? "<th></th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function detailView() {
  const s = S.students.find((x) => x.id === S.detail);
  if (!s) { S.detail = null; return ""; }
  const hist = S.attendance.filter((a) => a.records && a.records[s.id]).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const came = hist.filter((a) => a.records[s.id] === "geldi").length;
  const rows = hist.map((a) => `<tr><td>${fmtDate(a.date)}</td><td>${esc(a.groupName)}</td>
    <td>${a.records[s.id] === "geldi" ? `<span class="b">Geldi</span>` : `<span class="b red">Gelmedi</span>`}</td><td>${esc(a.teacherName)}</td></tr>`).join("");
  return `<button class="btn ghost back" data-act="back">← Geri</button>
  <h2>${esc(fullName(s))}</h2>
  <div class="card"><div class="info">
    <div><small>Kalan seans</small><b>${Number(s.remaining || 0)}</b></div>
    <div><small>Satın alınan</small><b>${Number(s.purchased || 0)}</b></div>
    <div><small>Gruplar</small><b style="font-size:15px">${esc(groupNames(s))}</b></div>
    <div><small>Telefon</small><b style="font-size:15px">${esc(s.phone) || "—"}</b></div>
    <div><small>Veli telefonu</small><b style="font-size:15px">${esc(s.parentPhone) || "—"}</b></div>
    <div><small>Yaş / Cinsiyet</small><b style="font-size:15px">${esc(s.age) || "—"} / ${esc(s.gender) || "—"}</b></div>
    <div><small>Geldi / Gelmedi</small><b>${came} / ${hist.length - came}</b></div></div></div>
  <h3>Yoklama geçmişi</h3>
  ${hist.length ? `<div class="tw"><table><thead><tr><th>Tarih</th><th>Grup</th><th>Durum</th><th>Yoklamayı alan</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="muted">Henüz yoklama kaydı yok.</p>`}`;
}

/* ---- hoca ---- */
function teacherView() {
  if (S.detail) return `<main>${detailView()}</main>`;
  const tabs = [["gruplar", "Gruplarım"], ["ogrenciler", "Öğrenciler"], ["yoklama", "Yoklama"]];
  const nav = `<nav class="sub">${tabs.map(([k, l]) => `<button data-act="tt" data-v="${k}" class="${S.tt === k ? "on" : ""}">${l}</button>`).join("")}</nav>`;
  let body = "";
  if (S.tt === "gruplar") {
    const gs = myGroups().sort((a, b) => dayOrder(a.day) - dayOrder(b.day));
    body = gs.length ? `<div class="gcards">${gs.map((g) => `<div class="card gcard"><h3>${esc(g.name)}</h3><p class="muted">${esc(g.day)} · ${studentsOfGroup(g.id).length} öğrenci</p>
      <button class="btn" data-act="goatt" data-id="${g.id}">Yoklama al</button></div>`).join("")}</div>` : `<p class="muted">Size henüz grup atanmadı. Kulüp sahibiyle görüşün.</p>`;
  } else if (S.tt === "ogrenciler") {
    body = `<h2>Öğrencilerim</h2>${studentTable(myStudents())}`;
  } else {
    body = attendanceView();
  }
  return `<main>${nav}${body}</main>`;
}

function initAtt(gid, date) {
  const ex = S.attendance.find((a) => a.id === `${gid}_${date}`);
  S.att = { groupId: gid, date, marks: ex ? { ...ex.records } : {} };
}

function attendanceView() {
  const gs = myGroups();
  if (!gs.length) return `<p class="muted">Size atanmış grup yok.</p>`;
  if (!S.att.groupId || !gs.find((g) => g.id === S.att.groupId)) initAtt(gs[0].id, today());
  const { groupId, date, marks } = S.att;
  const ex = S.attendance.find((a) => a.id === `${groupId}_${date}`);
  const studs = studentsOfGroup(groupId).sort(byName);
  const geldi = studs.filter((s) => marks[s.id] === "geldi").length;
  const gelmedi = studs.filter((s) => marks[s.id] === "gelmedi").length;
  const rows = studs.map((s) => `<div class="att-row"><span class="nm">${esc(fullName(s))}</span><span>${remBadge(s)}</span>
    <div class="att-btns"><button class="g ${marks[s.id] === "geldi" ? "on" : ""}" data-act="mark" data-id="${s.id}" data-v="geldi">Geldi</button>
    <button class="n ${marks[s.id] === "gelmedi" ? "on" : ""}" data-act="mark" data-id="${s.id}" data-v="gelmedi">Gelmedi</button></div></div>`).join("");
  return `<h2>Yoklama</h2><div class="card grid">
    <label>Grup<select data-change="att-group">${gs.map((g) => `<option value="${g.id}" ${g.id === groupId ? "selected" : ""}>${esc(g.name)} (${esc(g.day)})</option>`).join("")}</select></label>
    <label>Tarih<input type="date" value="${date}" data-change="att-date"></label></div>
    ${ex && ex.completed ? `<div class="notice"><span>Bu günün yoklaması <b>tamamlanmış</b>. Yanlış varsa düzeltip tekrar kaydedebilirsiniz; seanslar otomatik düzelir.</span></div>` : ""}
    <div class="card">${rows || `<p class="muted">Bu grupta öğrenci yok.</p>`}
    <p class="muted">Geldi: ${geldi} · Gelmedi: ${gelmedi} · İşaretlenmemiş: ${studs.length - geldi - gelmedi}</p>
    ${studs.length ? `<button class="btn big navy" data-act="save-att">${ex && ex.completed ? "Değişiklikleri kaydet" : "Yoklamayı tamamla"}</button>` : ""}</div>`;
}

/* ---- yönetici ---- */
function studentForm(mode, s = {}) {
  const sel = new Set(s.groupIds || []);
  const showRem = mode === "old" || mode === "edit";
  const gcheck = S.groups.length
    ? S.groups.slice().sort((a, b) => a.name.localeCompare(b.name, "tr")).map((g) => `<label><input type="checkbox" name="groups" value="${g.id}" ${sel.has(g.id) ? "checked" : ""}> ${esc(g.name)}</label>`).join("")
    : `<span class="muted">Önce "Gruplar" bölümünden grup ekleyin.</span>`;
  return `<form class="card grid" data-form="student" data-mode="${mode}" data-id="${esc(s.id || "")}">
    <label>Ad<input name="firstName" required value="${esc(s.firstName)}"></label>
    <label>Soyad<input name="lastName" required value="${esc(s.lastName)}"></label>
    <label>Telefon<input name="phone" type="tel" value="${esc(s.phone)}"></label>
    <label>Veli telefonu (isteğe bağlı)<input name="parentPhone" type="tel" value="${esc(s.parentPhone)}"></label>
    <label>Yaş<input name="age" type="number" min="1" max="99" value="${esc(s.age)}"></label>
    <label>Cinsiyet<select name="gender"><option value="">Seçin</option><option ${s.gender === "Kız" ? "selected" : ""}>Kız</option><option ${s.gender === "Erkek" ? "selected" : ""}>Erkek</option></select></label>
    <label>Satın alınan seans<input name="purchased" type="number" min="0" required value="${esc(s.purchased ?? "")}"></label>
    ${showRem ? `<label>Kalan seans<input name="remaining" type="number" min="0" required value="${esc(s.remaining ?? "")}"></label>` : ""}
    <div class="full"><small class="muted">Gruplar</small><div class="checks">${gcheck}</div></div>
    <div class="full row-actions"><button class="btn">${mode === "edit" ? "Kaydet" : "Öğrenciyi ekle"}</button>
    ${mode === "edit" ? `<button type="button" class="btn ghost" data-act="cancel-edit">Vazgeç</button>` : ""}</div></form>`;
}

function groupForm(g = {}) {
  const ts = S.teachers.filter((t) => t.active || t.id === g.teacherId);
  return `<form class="card grid" data-form="group" data-id="${esc(g.id || "")}">
    <label>Grup adı<input name="title" required placeholder="Pazar A" value="${esc(g.name)}"></label>
    <label>Gün<select name="day">${DAYS.map((d) => `<option ${g.day === d ? "selected" : ""}>${d}</option>`).join("")}</select></label>
    <label>Hoca<select name="teacherId"><option value="">— Atanmadı —</option>${ts.map((t) => `<option value="${t.id}" ${g.teacherId === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>
    <div class="full row-actions"><button class="btn">${g.id ? "Kaydet" : "Grup ekle"}</button>
    ${g.id ? `<button type="button" class="btn ghost" data-act="cancel-edit">Vazgeç</button>` : ""}</div></form>`;
}

function yonetimView() {
  const sub = S.sub.yonetim;
  const tabs = [["yeni", "Yeni Öğrenci"], ["eski", "Eski Öğrenci"], ["ogrenciler", "Öğrenciler"], ["gruplar", "Gruplar"], ["hocalar", "Hocalar"], ["sifre", "Şifre"]];
  const nav = `<nav class="sub">${tabs.map(([k, l]) => `<button data-act="sub" data-v="${k}" class="${sub === k ? "on" : ""}">${l}</button>`).join("")}</nav>`;
  let body = "";
  if (sub === "yeni") body = `<h2>Yeni öğrenci kaydı</h2>${studentForm("new")}`;
  else if (sub === "eski") body = `<h2>Eski öğrenci ekle</h2><p class="muted">Daha önce kayıtlı olan öğrenciyi, kalan seans sayısıyla birlikte ekleyin.</p>${studentForm("old")}`;
  else if (sub === "ogrenciler") {
    const ed = S.edit && S.edit.kind === "student" ? S.students.find((s) => s.id === S.edit.id) : null;
    body = `<h2>Öğrenciler (${S.students.length})</h2>${ed ? studentForm("edit", ed) : ""}${studentTable(S.students, { actions: true })}`;
  } else if (sub === "gruplar") {
    const ed = S.edit && S.edit.kind === "group" ? groupById(S.edit.id) : null;
    const rows = S.groups.slice().sort((a, b) => dayOrder(a.day) - dayOrder(b.day) || a.name.localeCompare(b.name, "tr")).map((g) => {
      const t = S.teachers.find((x) => x.id === g.teacherId);
      return `<tr><td><b>${esc(g.name)}</b></td><td>${esc(g.day)}</td><td>${esc(t?.name) || "—"}</td><td>${studentsOfGroup(g.id).length}</td>
      <td><div class="row-actions"><button class="btn sm" data-act="edit" data-kind="group" data-id="${g.id}">Düzenle</button><button class="btn sm red" data-act="del-group" data-id="${g.id}">Sil</button></div></td></tr>`;
    }).join("");
    body = `<h2>Gruplar</h2>${groupForm(ed || {})}${S.groups.length ? `<div class="tw"><table><thead><tr><th>Grup</th><th>Gün</th><th>Hoca</th><th>Öğrenci</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="muted">Henüz grup yok.</p>`}`;
  } else if (sub === "hocalar") {
    const ed = S.edit && S.edit.kind === "teacher" ? S.teachers.find((t) => t.id === S.edit.id) : null;
    const rows = S.teachers.slice().sort((a, b) => a.name.localeCompare(b.name, "tr")).map((t) => `<tr><td><b>${esc(t.name)}</b></td><td>${esc(t.code)}</td>
      <td>${t.active ? `<span class="b">Aktif</span>` : `<span class="b gray">Pasif</span>`}</td>
      <td><div class="row-actions"><button class="btn sm" data-act="edit" data-kind="teacher" data-id="${t.id}">Adı düzenle</button>
      <button class="btn sm ghost" data-act="reset-teacher" data-id="${t.id}">Şifre yenile</button>
      <button class="btn sm ${t.active ? "red" : ""}" data-act="toggle-teacher" data-id="${t.id}">${t.active ? "Pasif yap" : "Aktif yap"}</button></div></td></tr>`).join("");
    body = `<h2>Hocalar</h2><form class="card grid" data-form="teacher" data-id="${esc(ed?.id || "")}">
      <label>${ed ? "Hoca adı" : "Yeni hoca (ad soyad)"}<input name="tname" required value="${esc(ed?.name)}"></label>
      <div class="row-actions" style="align-items:end"><button class="btn">${ed ? "Kaydet" : "Hoca ekle"}</button>${ed ? `<button type="button" class="btn ghost" data-act="cancel-edit">Vazgeç</button>` : ""}</div></form>
      ${S.teachers.length ? `<div class="tw"><table><thead><tr><th>Hoca</th><th>Giriş no</th><th>Durum</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="muted">Henüz hoca eklenmedi. Hoca eklenince sistem giriş numarası ve şifre oluşturur.</p>`}`;
  } else {
    body = `<h2>Yönetici şifresini değiştir</h2><form class="card grid" data-form="adminpw">
      <label>Mevcut şifre<input type="password" name="old" required autocomplete="current-password"></label>
      <label>Yeni şifre<input type="password" name="pw" required minlength="6" autocomplete="new-password"></label>
      <label>Yeni şifre tekrar<input type="password" name="pw2" required minlength="6" autocomplete="new-password"></label>
      <div class="full"><button class="btn">Şifreyi değiştir</button></div></form>`;
  }
  return nav + body;
}

function izlemeView() {
  const sub = S.sub.izleme;
  const tabs = [["bildirim", "Bildirimler"], ["tablo", "Öğrenci Tablosu"], ["hocalar", "Hocalar ve Günler"], ["istatistik", "İstatistik"]];
  const nav = `<nav class="sub">${tabs.map(([k, l]) => `<button data-act="sub" data-v="${k}" class="${sub === k ? "on" : ""}">${l}</button>`).join("")}</nav>`;
  let body = "";
  if (sub === "bildirim") {
    const low = S.students.filter((s) => Number(s.remaining || 0) <= 1).sort(byName);
    const logs = S.logs.slice().sort((a, b) => b.ts - a.ts).slice(0, 100);
    body = `<h2>Bildirimler</h2>
      <div class="card"><h3>Seansı biten / bitmek üzere olanlar (${low.length})</h3>
      ${low.length ? low.map((s) => `<div class="att-row"><span class="nm">${esc(fullName(s))}</span><span class="muted">${esc(s.phone)}</span>${remBadge(s)}</div>`).join("") : `<p class="muted">Şu an yok.</p>`}</div>
      <div class="card"><h3>Son yoklama hareketleri</h3>${logs.length ? logs.map((l) => `<div class="att-row"><span><b>${esc(l.teacherName)}</b> — ${esc(l.groupName)} grubunun ${fmtDate(l.date)} yoklamasını ${l.type === "edit" ? "<b>düzenledi</b>" : "aldı"} <span class="muted">(${esc(l.summary)})</span></span><span class="muted">${fmtTs(l.ts)}</span></div>`).join("") : `<p class="muted">Henüz yoklama alınmadı.</p>`}</div>`;
  } else if (sub === "tablo") {
    body = `<h2>Öğrenci tablosu</h2><p class="muted">Ayrıntı ve yoklama geçmişi için öğrencinin satırına dokunun.</p>${studentTable(S.students)}`;
  } else if (sub === "hocalar") {
    const trows = S.teachers.slice().sort((a, b) => a.name.localeCompare(b.name, "tr")).map((t) => {
      const gs = S.groups.filter((g) => g.teacherId === t.id).sort((a, b) => dayOrder(a.day) - dayOrder(b.day));
      return `<tr><td><b>${esc(t.name)}</b></td><td>${t.active ? `<span class="b">Aktif</span>` : `<span class="b gray">Pasif</span>`}</td><td>${gs.map((g) => `${esc(g.day)}: ${esc(g.name)}`).join(" · ") || "—"}</td></tr>`;
    }).join("");
    const grows = S.groups.slice().sort((a, b) => dayOrder(a.day) - dayOrder(b.day)).map((g) => `<tr><td><b>${esc(g.name)}</b></td>
      <td><select data-change="g-day" data-id="${g.id}">${DAYS.map((d) => `<option ${g.day === d ? "selected" : ""}>${d}</option>`).join("")}</select></td>
      <td><select data-change="g-teacher" data-id="${g.id}"><option value="">— Atanmadı —</option>${S.teachers.filter((t) => t.active || t.id === g.teacherId).map((t) => `<option value="${t.id}" ${g.teacherId === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></td></tr>`).join("");
    body = `<h2>Hocalar ve günleri</h2>${S.teachers.length ? `<div class="tw"><table><thead><tr><th>Hoca</th><th>Durum</th><th>Dersleri</th></tr></thead><tbody>${trows}</tbody></table></div>` : `<p class="muted">Henüz hoca yok.</p>`}
      <h3>Grup — gün ve hoca ataması</h3>${S.groups.length ? `<div class="tw"><table><thead><tr><th>Grup</th><th>Gün</th><th>Hoca</th></tr></thead><tbody>${grows}</tbody></table></div>` : `<p class="muted">Henüz grup yok.</p>`}`;
  } else {
    const per = {};
    S.attendance.forEach((a) => {
      const k = a.teacherId || "?";
      if (!per[k]) per[k] = { name: a.teacherName, count: 0, groups: new Set(), last: "" };
      per[k].count++; per[k].groups.add(a.groupId); if ((a.date || "") > per[k].last) per[k].last = a.date;
    });
    const trows = Object.values(per).sort((a, b) => b.count - a.count).map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${p.count}</td><td>${p.groups.size}</td><td>${fmtDate(p.last)}</td></tr>`).join("");
    const gstat = {};
    S.attendance.forEach((a) => {
      const k = a.groupId; if (!gstat[k]) gstat[k] = { name: a.groupName, n: 0, came: 0, tot: 0 };
      gstat[k].n++; Object.values(a.records || {}).forEach((v) => { gstat[k].tot++; if (v === "geldi") gstat[k].came++; });
    });
    const grows = Object.values(gstat).map((g) => `<tr><td><b>${esc(g.name)}</b></td><td>${g.n}</td><td>${g.tot ? Math.round((g.came / g.tot) * 100) : 0}%</td></tr>`).join("");
    const recent = S.attendance.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 50).map((a) => {
      const v = Object.values(a.records || {});
      return `<tr><td>${fmtDate(a.date)}</td><td>${esc(a.groupName)}</td><td>${esc(a.teacherName)}</td><td>${v.filter((x) => x === "geldi").length} / ${v.length}</td></tr>`;
    }).join("");
    body = `<h2>İstatistik</h2>
      <h3>Hoca bazında</h3>${trows ? `<div class="tw"><table><thead><tr><th>Hoca</th><th>Alınan yoklama</th><th>Farklı grup</th><th>Son yoklama</th></tr></thead><tbody>${trows}</tbody></table></div>` : `<p class="muted">Veri yok.</p>`}
      <h3>Grup bazında</h3>${grows ? `<div class="tw"><table><thead><tr><th>Grup</th><th>Ders sayısı</th><th>Devam oranı</th></tr></thead><tbody>${grows}</tbody></table></div>` : `<p class="muted">Veri yok.</p>`}
      <h3>Son yoklamalar</h3>${recent ? `<div class="tw"><table><thead><tr><th>Tarih</th><th>Grup</th><th>Hoca</th><th>Gelen / Toplam</th></tr></thead><tbody>${recent}</tbody></table></div>` : `<p class="muted">Veri yok.</p>`}`;
  }
  return nav + body;
}

function adminView() {
  if (S.detail) return `<main>${detailView()}</main>`;
  return `<main><nav class="main"><button data-act="top" data-v="yonetim" class="${S.top === "yonetim" ? "on" : ""}">Yönetim</button>
    <button data-act="top" data-v="izleme" class="${S.top === "izleme" ? "on" : ""}">İzleme</button></nav>
    ${S.top === "yonetim" ? yonetimView() : izlemeView()}</main>`;
}

function view() {
  if (!S.booted) return `<p class="boot">Yükleniyor…</p>`;
  if (!S.role) return loginView();
  const notice = S.notice ? `<main style="padding-bottom:0"><div class="notice"><span>${S.notice}</span><button class="btn sm ghost" data-act="dismiss">Kapat</button></div></main>` : "";
  const err = S.error ? `<main style="padding-bottom:0"><div class="error">${esc(S.error)}</div></main>` : "";
  if (!allLoaded()) return header() + err + `<main><p class="muted">Veriler yükleniyor…</p></main>`;
  return header() + err + notice + (S.role === "admin" ? adminView() : teacherView());
}

/* ---------------- çizim ---------------- */
function isTyping() {
  const a = document.activeElement;
  if (!a || !$app.contains(a)) return false;
  if (a.tagName === "TEXTAREA") return true;
  return a.tagName === "INPUT" && !["checkbox", "radio", "button", "submit"].includes(a.type);
}
function render(force) {
  if (!force && isTyping()) { S.pending = true; return; }
  S.pending = false;
  const y = window.scrollY;
  $app.innerHTML = view();
  window.scrollTo(0, y);
}
document.addEventListener("focusout", () => {
  if (S.pending) setTimeout(() => { if (S.pending && !isTyping()) render(true); }, 200);
});

/* ---------------- işlemler ---------------- */
async function saveAttendance() {
  const { groupId, date, marks } = S.att;
  const g = groupById(groupId); if (!g) return;
  const studs = studentsOfGroup(groupId);
  if (!studs.length) return;
  const missing = studs.filter((s) => !marks[s.id]);
  if (missing.length) { alert(`Önce herkesi işaretleyin. İşaretlenmemiş: ${missing.map(fullName).join(", ")}`); return; }
  const id = `${groupId}_${date}`;
  const ex = S.attendance.find((a) => a.id === id);
  const prev = ex ? ex.records || {} : {};
  const batch = writeBatch(db);
  studs.forEach((s) => {
    const now = marks[s.id], was = prev[s.id];
    let delta = 0;
    if (now === "geldi" && was !== "geldi") delta = -1;
    if (now !== "geldi" && was === "geldi") delta = 1;
    if (delta) {
      const rem = Math.max(0, Number(s.remaining || 0) + delta);
      batch.update(doc(db, "students", s.id), { remaining: rem, smsSent: rem > 1 ? false : !!s.smsSent });
    }
  });
  const records = { ...prev };
  studs.forEach((s) => { records[s.id] = marks[s.id]; });
  const who = S.role === "teacher" ? S.user : { id: "admin", name: "Yönetici" };
  batch.set(doc(db, "attendance", id), { groupId, groupName: g.name, date, teacherId: who.id, teacherName: who.name, records, completed: true, updatedAt: Date.now() });
  const came = studs.filter((s) => marks[s.id] === "geldi").length;
  batch.set(doc(collection(db, "logs")), { type: ex ? "edit" : "complete", teacherId: who.id, teacherName: who.name, groupId, groupName: g.name, date, ts: Date.now(), summary: `${came} geldi, ${studs.length - came} gelmedi` });
  await batch.commit();
  alert(ex ? "Yoklama güncellendi, seanslar düzeltildi." : "Yoklama tamamlandı, gelenlerin seansı düşüldü.");
}

async function handleAct(act, el) {
  const d = el.dataset;
  switch (act) {
    case "ltab": S.loginTab = d.v; S.loginErr = ""; break;
    case "logout": logout(); return;
    case "top": S.top = d.v; S.edit = null; break;
    case "sub": S.sub[S.top] = d.v; S.edit = null; break;
    case "tt": S.tt = d.v; break;
    case "detail": S.detail = d.id; window.scrollTo(0, 0); break;
    case "back": S.detail = null; break;
    case "dismiss": S.notice = ""; break;
    case "edit": S.edit = { kind: d.kind, id: d.id }; window.scrollTo(0, 0); break;
    case "cancel-edit": S.edit = null; break;
    case "goatt": S.tt = "yoklama"; initAtt(d.id, today()); break;
    case "mark": S.att.marks[d.id] = d.v; break;
    case "save-att": await run(saveAttendance); return;
    case "del-student": {
      const s = S.students.find((x) => x.id === d.id);
      if (s && confirm(`${fullName(s)} silinsin mi? Bu işlem geri alınamaz.`)) await run(() => deleteDoc(doc(db, "students", d.id)));
      return;
    }
    case "del-group": {
      const g = groupById(d.id);
      if (g && confirm(`"${g.name}" grubu silinsin mi? Öğrencilerin bu gruptaki kaydı kalkar, yoklama geçmişi saklanır.`)) {
        await run(async () => {
          const b = writeBatch(db);
          studentsOfGroup(d.id).forEach((s) => b.update(doc(db, "students", s.id), { groupIds: (s.groupIds || []).filter((x) => x !== d.id) }));
          b.delete(doc(db, "groups", d.id));
          await b.commit();
        });
      }
      return;
    }
    case "toggle-teacher": {
      const t = S.teachers.find((x) => x.id === d.id);
      if (t) await run(() => updateDoc(doc(db, "teachers", t.id), { active: !t.active }));
      return;
    }
    case "reset-teacher": {
      const t = S.teachers.find((x) => x.id === d.id);
      if (t && confirm(`${t.name} için yeni şifre oluşturulsun mu?`)) {
        await run(async () => {
          const pw = randPw(), salt = randHex(8);
          await updateDoc(doc(db, "teachers", t.id), { salt, passHash: await sha(pw, salt) });
          S.notice = `<b>${esc(t.name)}</b> için yeni şifre: <b>${pw}</b> — Giriş no: <b>${esc(t.code)}</b>. Bu şifre bir daha gösterilmez, hocaya iletin.`;
          render(true);
        });
      }
      return;
    }
  }
  render(true);
}

async function handleForm(kind, f) {
  const fd = new FormData(f);
  const v = (k) => (fd.get(k) ?? "").toString().trim();
  if (kind === "admin-setup") {
    if (v("pw") !== v("pw2")) { S.loginErr = "Şifreler aynı değil."; return render(true); }
    await run(async () => {
      const salt = randHex(8), hash = await sha(v("pw"), salt);
      await setDoc(doc(db, "settings", "admin"), { salt, hash });
      S.adminDoc = { salt, hash }; S.role = "admin"; S.loginErr = "";
      sessionStorage.setItem("orkinos", JSON.stringify({ role: "admin" })); listen(); render(true);
    });
  } else if (kind === "admin-login") {
    await run(async () => {
      if ((await sha(v("pw"), S.adminDoc.salt)) === S.adminDoc.hash) {
        S.role = "admin"; S.loginErr = ""; sessionStorage.setItem("orkinos", JSON.stringify({ role: "admin" })); listen();
      } else S.loginErr = "Şifre yanlış.";
      render(true);
    });
  } else if (kind === "teacher-login") {
    await run(async () => {
      const snap = await getDocs(query(collection(db, "teachers"), where("code", "==", v("code"))));
      const t = snap.docs[0] ? { id: snap.docs[0].id, ...snap.docs[0].data() } : null;
      if (!t || (await sha(v("pw"), t.salt)) !== t.passHash) S.loginErr = "Giriş numarası veya şifre yanlış.";
      else if (!t.active) S.loginErr = "Bu hesap pasif. Kulüp sahibiyle görüşün.";
      else { S.role = "teacher"; S.user = t; S.loginErr = ""; S.tt = "gruplar"; sessionStorage.setItem("orkinos", JSON.stringify({ role: "teacher", id: t.id })); listen(); }
      render(true);
    });
  } else if (kind === "student") {
    const mode = f.dataset.mode, id = f.dataset.id;
    const purchased = Number(v("purchased"));
    let remaining = mode === "new" ? purchased : Number(v("remaining"));
    if (!(purchased >= 0) || !(remaining >= 0)) { alert("Seans sayıları geçerli olmalı."); return; }
    const data = {
      firstName: v("firstName"), lastName: v("lastName"), phone: v("phone"), parentPhone: v("parentPhone"),
      age: v("age") ? Number(v("age")) : "", gender: v("gender"), purchased, remaining, groupIds: fd.getAll("groups")
    };
    await run(async () => {
      if (mode === "edit") {
        const old = S.students.find((s) => s.id === id);
        data.smsSent = remaining > 1 ? false : !!old?.smsSent;
        await updateDoc(doc(db, "students", id), data); S.edit = null;
      } else {
        await addDoc(collection(db, "students"), { ...data, smsSent: false, createdAt: Date.now() });
        S.notice = `<b>${esc(data.firstName)} ${esc(data.lastName)}</b> kaydedildi.`; f.reset();
      }
      render(true);
    });
  } else if (kind === "group") {
    const data = { name: v("title"), day: v("day"), teacherId: v("teacherId") };
    await run(async () => {
      if (f.dataset.id) { await updateDoc(doc(db, "groups", f.dataset.id), data); S.edit = null; }
      else { await addDoc(collection(db, "groups"), { ...data, createdAt: Date.now() }); }
      render(true);
    });
  } else if (kind === "teacher") {
    await run(async () => {
      if (f.dataset.id) { await updateDoc(doc(db, "teachers", f.dataset.id), { name: v("tname") }); S.edit = null; }
      else {
        let code; do { code = String(Math.floor(1000 + Math.random() * 9000)); } while (S.teachers.some((t) => t.code === code));
        const pw = randPw(), salt = randHex(8);
        await addDoc(collection(db, "teachers"), { name: v("tname"), code, salt, passHash: await sha(pw, salt), active: true, createdAt: Date.now() });
        S.notice = `Hoca eklendi: <b>${esc(v("tname"))}</b> — Giriş no: <b>${code}</b> — Şifre: <b>${pw}</b>. Bu şifre bir daha gösterilmez, hocaya iletin.`;
      }
      render(true);
    });
  } else if (kind === "adminpw") {
    if (v("pw") !== v("pw2")) { alert("Yeni şifreler aynı değil."); return; }
    await run(async () => {
      if ((await sha(v("old"), S.adminDoc.salt)) !== S.adminDoc.hash) { alert("Mevcut şifre yanlış."); return; }
      const salt = randHex(8), hash = await sha(v("pw"), salt);
      await setDoc(doc(db, "settings", "admin"), { salt, hash });
      S.adminDoc = { salt, hash }; S.notice = "Yönetici şifresi değiştirildi."; f.reset(); render(true);
    });
  }
}

async function handleChange(kind, el) {
  const d = el.dataset;
  if (kind === "att-group") { initAtt(el.value, S.att.date); render(true); }
  else if (kind === "att-date") { if (el.value) { initAtt(S.att.groupId, el.value); render(true); } }
  else if (kind === "g-day") await run(() => updateDoc(doc(db, "groups", d.id), { day: el.value }));
  else if (kind === "g-teacher") await run(() => updateDoc(doc(db, "groups", d.id), { teacherId: el.value }));
}

$app.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el && $app.contains(el)) handleAct(el.dataset.act, el);
});
$app.addEventListener("submit", (e) => { e.preventDefault(); handleForm(e.target.dataset.form, e.target); });
$app.addEventListener("change", (e) => {
  const el = e.target.closest("[data-change]");
  if (el) handleChange(el.dataset.change, el);
});

boot();
