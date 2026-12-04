/*
 * GlobalRisk public feedback board (/feedback).
 * Reads tickets straight from Firestore; anyone can read. Admins sign in with
 * Google and, if their email is on the admins/ allow-list, can change a
 * ticket's status, reply, or delete it. firestore.rules enforces all of this
 * server-side; the UI only hides controls a visitor could not use anyway.
 */
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const PAGE = 40;

const STATUS = {
  open: 'Open', in_progress: 'In progress', planned: 'Planned',
  resolved: 'Resolved', closed: 'Closed', wont_fix: 'Won’t fix',
};
const TYPE = { bug: 'Issue', feature: 'Feature', feedback: 'Feedback' };
const IMG_OK = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (ts) => {
  const d = ts && ts.toDate ? ts.toDate() : null;
  if (!d) return 'just now';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 30 * 86400) return Math.floor(s / 86400) + 'd ago';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const listEl = $('#fbb-list'), moreBtn = $('#fbb-more'), adminEl = $('#fbb-admin');
const filt = { type: '', status: '', q: '' };
let F, A, db, auth;                       // firestore + auth modules, instances
let tickets = [], lastDoc = null, isAdmin = false, user = null;
const open = new Set();                   // expanded ticket ids
const fileCache = new Map();              // file id → data URL
const privCache = new Map();              // ticket id → private doc

function setupMessage(html) {
  listEl.innerHTML = `<div class="fbb-empty">${html}</div>`;
  moreBtn.hidden = true;
}

async function boot() {
  let cfg;
  try { cfg = await (await fetch('/api/firebase-config')).json(); } catch { cfg = null; }
  if (!cfg || !cfg.configured) {
    setupMessage('The feedback board is being set up.');
    return;
  }
  const [appM, fsM, authM] = await Promise.all([
    import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js'), import(SDK + 'firebase-auth.js'),
  ]);
  F = fsM; A = authM;
  const app = appM.initializeApp(cfg.config);
  db = F.getFirestore(app);
  auth = A.getAuth(app);
  A.onAuthStateChanged(auth, onAuth);
  wireUi();
  await loadPage();
  await openFromHash();
}

/* ---- data ------------------------------------------------------------- */
async function loadPage() {
  const parts = [F.collection(db, 'tickets'), F.orderBy('createdAt', 'desc'), F.limit(PAGE)];
  if (lastDoc) parts.splice(2, 0, F.startAfter(lastDoc));
  try {
    const snap = await F.getDocs(F.query(...parts));
    snap.forEach((d) => { if (!tickets.some((t) => t.id === d.id)) tickets.push({ id: d.id, ...d.data() }); });
    lastDoc = snap.docs[snap.docs.length - 1] || lastDoc;
    moreBtn.hidden = snap.size < PAGE;
    render();
  } catch (e) {
    setupMessage('Could not load tickets right now. Please try again in a moment.');
    console.error(e);
  }
}

async function openFromHash() {
  const m = /^#t-([A-Za-z0-9]+)$/.exec(location.hash);
  if (!m) return;
  const id = m[1];
  if (!tickets.some((t) => t.id === id)) {
    try {
      const d = await F.getDoc(F.doc(db, 'tickets', id));
      if (d.exists()) tickets.unshift({ id: d.id, ...d.data() });
    } catch { /* fall through */ }
  }
  if (!tickets.some((t) => t.id === id)) return;
  filt.type = ''; filt.status = ''; filt.q = '';
  open.add(id); render();
  const el = document.getElementById('t-' + id);
  if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); }
}

async function fileData(f) {
  if (fileCache.has(f.id)) return fileCache.get(f.id);
  const d = await F.getDoc(F.doc(db, 'ticket_files', f.id));
  const url = d.exists() && IMG_OK.test(d.get('data') || '') ? d.get('data') : '';
  fileCache.set(f.id, url);
  return url;
}

/* ---- rendering -------------------------------------------------------- */
function visible() {
  const q = filt.q.trim().toLowerCase();
  return tickets.filter((t) => (!filt.type || t.type === filt.type)
    && (!filt.status || t.status === filt.status)
    && (!q || (t.title + ' ' + t.message + ' ' + t.name + ' #' + t.num).toLowerCase().includes(q)));
}

function renderStats() {
  const n = { '': tickets.length, bug: 0, feature: 0, feedback: 0 };
  tickets.forEach((t) => { if (t.type in n) n[t.type]++; });
  document.querySelectorAll('[data-count]').forEach((el) => { el.textContent = n[el.dataset.count] || ''; });
}

const ICON_IMG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>';
const ICON_REPLY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';

function ticketHtml(t) {
  const isOpen = open.has(t.id);
  const files = Array.isArray(t.files) ? t.files : [];
  const status = STATUS[t.status] ? t.status : 'open';
  let h = `<article class="fbt${isOpen ? ' open' : ''}" id="t-${esc(t.id)}">`
    + `<button type="button" class="fbt-head" aria-expanded="${isOpen}" data-toggle="${esc(t.id)}">`
    + `<span class="fbt-dot st-${status}" title="${esc(STATUS[status])}"></span>`
    + `<span class="fbt-main"><span class="fbt-title">${esc(t.title || t.message)}</span>`
    + `<span class="fbt-meta">#${esc(t.num || '')} · ${esc(TYPE[t.type] || 'Feedback')} · <span class="fbt-st st-${status}">${esc(STATUS[status])}</span>`
    + ` · ${esc(t.name || 'Anonymous')} · ${esc(when(t.createdAt))}</span></span>`
    + `<span class="fbt-ind">${files.length ? `<span title="${files.length} image${files.length > 1 ? 's' : ''}">${ICON_IMG}${files.length}</span>` : ''}`
    + `${t.adminNote ? `<span class="fbt-ind-reply" title="The team replied">${ICON_REPLY}</span>` : ''}</span>`
    + `</button>`;
  if (isOpen) {
    h += `<div class="fbt-body"><p class="fbt-msg">${esc(t.message)}</p>`;
    if (files.length) {
      h += '<div class="fbt-files">' + files.map((f) => `<button type="button" class="fbt-file" data-file="${esc(f.id)}" aria-label="View ${esc(f.name)}">`
        + `<img alt="${esc(f.name)}" data-src-file="${esc(f.id)}" /></button>`).join('') + '</div>';
    }
    if (t.adminNote) h += `<div class="fbt-reply"><span class="fbt-reply-h">GlobalRisk team</span><p>${esc(t.adminNote)}</p></div>`;
    h += `<a class="fbt-link" href="#t-${esc(t.id)}">Copy link</a>`;
    if (isAdmin) h += adminHtml(t);
    h += '</div>';
  }
  return h + '</article>';
}

function adminHtml(t) {
  const p = privCache.get(t.id);
  const priv = p === undefined ? '<em>Loading reporter details…</em>'
    : !p ? '<em>No private details.</em>'
    : ['email', 'page', 'viewport', 'ua'].filter((k) => p[k]).map((k) => `<div><span>${k}</span>${k === 'email'
      ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : esc(p[k])}</div>`).join('') || '<em>No private details.</em>';
  return `<form class="fbt-admin" data-admin="${esc(t.id)}">`
    + `<div class="fbt-admin-h">Admin</div>`
    + `<div class="fbt-priv">${priv}</div>`
    + `<label>Status <select name="status">${Object.keys(STATUS).map((k) => `<option value="${k}"${k === t.status ? ' selected' : ''}>${STATUS[k]}</option>`).join('')}</select></label>`
    + `<label>Public response <textarea name="adminNote" rows="3" maxlength="4000" placeholder="Shown publicly under the ticket">${esc(t.adminNote || '')}</textarea></label>`
    + `<div class="fbt-admin-actions"><button type="button" class="fbt-del" data-del="${esc(t.id)}">Delete ticket</button>`
    + `<span class="fbt-saved" aria-live="polite"></span><button type="submit" class="fbt-save">Save</button></div></form>`;
}

function render() {
  renderStats();
  const list = visible();
  if (!tickets.length) { listEl.innerHTML = '<div class="fbb-empty">No feedback yet.</div>'; return; }
  listEl.innerHTML = list.length ? list.map(ticketHtml).join('') : '<div class="fbb-empty">No tickets match these filters.</div>';
  // fill in screenshots and admin details for expanded tickets
  listEl.querySelectorAll('img[data-src-file]').forEach(async (img) => {
    const t = tickets.find((x) => (x.files || []).some((f) => f.id === img.dataset.srcFile));
    const f = t && t.files.find((x) => x.id === img.dataset.srcFile);
    if (!f) return;
    const url = await fileData(f).catch(() => '');
    if (url) img.src = url; else img.closest('.fbt-file').classList.add('missing');
  });
  if (isAdmin) open.forEach((id) => { if (!privCache.has(id)) loadPriv(id); });
}

async function loadPriv(id) {
  privCache.set(id, undefined);
  try {
    const d = await F.getDoc(F.doc(db, 'ticket_private', id));
    privCache.set(id, d.exists() ? d.data() : null);
  } catch { privCache.set(id, null); }
  render();
}

/* ---- admin ------------------------------------------------------------ */
async function onAuth(u) {
  user = u; isAdmin = false;
  if (u && u.email) {
    try { isAdmin = (await F.getDoc(F.doc(db, 'admins', u.email))).exists() && u.emailVerified; } catch { isAdmin = false; }
  }
  adminEl.innerHTML = !u
    ? '<button type="button" class="fbb-signin" id="fbb-signin">Admin</button>'
    : `<span class="fbb-who" title="${esc(u.email)}">${isAdmin ? 'Admin' : 'Not an admin'}</span>`
      + '<button type="button" class="fbb-signin" id="fbb-signout">Sign out</button>';
  render();
}

function wireUi() {
  document.querySelectorAll('.fbb-tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.fbb-tabs button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    filt.type = b.dataset.type; render();
  }));
  $('#fbb-status').addEventListener('change', (e) => { filt.status = e.target.value; render(); });
  let qT; $('#fbb-q').addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => { filt.q = e.target.value; render(); }, 150); });
  moreBtn.addEventListener('click', () => { moreBtn.disabled = true; loadPage().finally(() => { moreBtn.disabled = false; }); });
  window.addEventListener('hashchange', openFromHash);

  adminEl.addEventListener('click', async (e) => {
    if (e.target.id === 'fbb-signin') {
      try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); }
      catch (err) { if (err.code !== 'auth/popup-closed-by-user') alert('Sign-in failed: ' + (err.code || err.message)); }
    } else if (e.target.id === 'fbb-signout') {
      await A.signOut(auth);
    }
  });

  listEl.addEventListener('click', async (e) => {
    const tog = e.target.closest('[data-toggle]');
    if (tog) {
      const id = tog.dataset.toggle;
      if (open.has(id)) open.delete(id); else open.add(id);
      render();
      return;
    }
    const link = e.target.closest('.fbt-link');
    if (link) {
      e.preventDefault();
      const url = location.origin + location.pathname + link.getAttribute('href');
      try { await navigator.clipboard.writeText(url); link.textContent = 'Link copied'; } catch { location.hash = link.getAttribute('href'); }
      setTimeout(() => { link.textContent = 'Copy link'; }, 1600);
      return;
    }
    const fileBtn = e.target.closest('[data-file]');
    if (fileBtn) {
      const img = fileBtn.querySelector('img');
      if (img && img.src) lightbox(img.src, img.alt);
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del && isAdmin) {
      const t = tickets.find((x) => x.id === del.dataset.del);
      if (!t || !confirm(`Delete ticket #${t.num} permanently? This cannot be undone.`)) return;
      try {
        const b = F.writeBatch(db);
        b.delete(F.doc(db, 'tickets', t.id));
        b.delete(F.doc(db, 'ticket_private', t.id));
        (t.files || []).forEach((f) => b.delete(F.doc(db, 'ticket_files', f.id)));
        await b.commit();
        tickets = tickets.filter((x) => x !== t); open.delete(t.id); render();
      } catch (err) { alert('Could not delete: ' + (err.code || err.message)); }
    }
  });

  listEl.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-admin]');
    if (!form || !isAdmin) return;
    e.preventDefault();
    const t = tickets.find((x) => x.id === form.dataset.admin);
    const status = form.status.value, adminNote = form.adminNote.value.trim();
    const saved = form.querySelector('.fbt-saved'), btn = form.querySelector('.fbt-save');
    btn.disabled = true; saved.textContent = 'Saving…';
    try {
      await F.updateDoc(F.doc(db, 'tickets', t.id), { status, adminNote, updatedAt: F.serverTimestamp() });
      Object.assign(t, { status, adminNote });
      render();
      const s2 = document.querySelector(`[data-admin="${t.id}"] .fbt-saved`);
      if (s2) s2.textContent = 'Saved';
    } catch (err) {
      saved.textContent = 'Could not save: ' + (err.code || err.message);
      btn.disabled = false;
    }
  });

  const lb = $('#fbb-lightbox');
  lb.addEventListener('click', () => { lb.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !lb.hidden) lb.hidden = true; });
}

function lightbox(src, alt) {
  const lb = $('#fbb-lightbox');
  const img = lb.querySelector('img');
  img.src = src; img.alt = alt || '';
  lb.hidden = false;
  lb.querySelector('.fbb-lb-close').focus();
}

boot();
