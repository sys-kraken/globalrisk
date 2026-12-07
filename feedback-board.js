/*
 * GRSMS public feedback board (/feedback).
 * Reads tickets straight from Firestore; anyone can read. Admins sign in on
 * /admin with Google; if their email is on the admins/ allow-list they can change a
 * ticket's status, comment as the team, add internal notes, or delete it.
 * Visitors can comment and reply too: their comments go through /api/feedback,
 * which checks and rate-limits them. firestore.rules enforces all of this
 * server-side; the UI only hides controls a visitor could not use anyway.
 */
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const PAGE = 40;

const STATUS = {
  open: 'Open', in_progress: 'In progress', planned: 'Planned',
  resolved: 'Resolved', closed: 'Closed', wont_fix: 'Won’t fix',
};
const STATUS_ORDER = ['in_progress', 'planned', 'open', 'resolved', 'closed', 'wont_fix'];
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
const threads = new Map();                // ticket id → { comments, notes } | 'loading'
const drafts = new Map();                 // composer → text typed so far (survives re-renders)
const ui = { reply: '', edit: '', picker: '', mode: new Map() };   // open reply box, comment being edited, open reaction picker, admin composer mode per ticket
const RX = [['up', '👍', 'Thumbs up'], ['down', '👎', 'Thumbs down'], ['heart', '❤️', 'Heart'], ['laugh', '😄', 'Laugh'], ['party', '🎉', 'Celebrate'], ['eyes', '👀', 'Looking']];
const ICON_REACT = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>';
const MAX_COMMENT = 2000;
const catts = new Map();                  // composer → images being attached [{ id, name, data, bytes, busy }]
const MAX_FILES = 3, MAX_IN = 20 * 1024 * 1024, MAX_OUT = 650 * 1024, MAX_DIM = 1600;
const OK_TYPES = /^image\/(png|jpeg|webp|gif)$/;
const ICON_CLIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.5 3.5 0 0 1 5 5L10.3 18a2 2 0 0 1-2.8-2.8l7.9-7.9"/></svg>';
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
  // inside the admin dashboard, admin.js has already started the app
  const app = appM.getApps().length ? appM.getApp() : appM.initializeApp(cfg.config);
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

async function loadThread(id) {
  threads.set(id, 'loading');
  const get = async (path) => {
    const snap = await F.getDocs(F.query(F.collection(db, ...path), F.orderBy('createdAt', 'asc'), F.limit(500)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };
  try {
    const [comments, notes] = await Promise.all([
      get(['tickets', id, 'comments']),
      isAdmin ? get(['ticket_private', id, 'notes']).catch(() => []) : [],
    ]);
    threads.set(id, { comments, notes });
    await upgradeNote(id);
  } catch (e) {
    console.error(e);
    threads.set(id, { comments: [], notes: [], failed: true, denied: e && e.code === 'permission-denied' });
  }
  render();
}

// The old single "public response" (adminNote) becomes a real team comment the
// first time an admin opens the ticket, so it gets replies and reactions too.
async function upgradeNote(id) {
  const t = tickets.find((x) => x.id === id), th = threads.get(id);
  if (!isAdmin || !user || !t || !t.adminNote || !th || th === 'loading') return;
  try {
    const ref = F.doc(F.collection(db, 'tickets', id, 'comments'));
    const data = { body: t.adminNote, author: 'GRSMS team', uid: user.uid, kind: 'team', createdAt: F.serverTimestamp() };
    const b = F.writeBatch(db);
    b.set(ref, data);
    b.update(F.doc(db, 'tickets', id), { adminNote: '', commentCount: F.increment(1), updatedAt: F.serverTimestamp() });
    await b.commit();
    th.comments.unshift({ ...data, id: ref.id, createdAt: F.Timestamp.now() });
    t.adminNote = ''; t.commentCount = (t.commentCount || 0) + 1;
  } catch (e) { /* rules not published yet: keep showing the old response */ }
}

// a random secret kept in this browser, so the board shows this visitor the
// same name on their ticket and their comments (app.js keeps the same key)
function visitorKey() {
  try {
    let k = localStorage.getItem('grsms-fb-key');
    if (!/^[a-z0-9]{16,64}$/.test(k || '')) {
      const b = new Uint8Array(20); crypto.getRandomValues(b);
      k = Array.from(b, (x) => (x % 36).toString(36)).join('');
      localStorage.setItem('grsms-fb-key', k);
    }
    return k;
  } catch { return ''; }
}
const myName = () => { try { return localStorage.getItem('grsms-fb-name') || ''; } catch { return ''; } };
// this browser's public tag (from the server), to show which reactions are yours
const myTag = () => { try { return localStorage.getItem('grsms-fb-tag') || ''; } catch { return ''; } };
// a visitor's own comment, made in this browser (they can edit or delete it)
const isMine = (c) => !!c && !c.internal && !c.legacy && c.kind !== 'team' && !c.deleted && !!c.tag && c.tag === myTag();
async function postFeedback(body) {
  const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, key: visitorKey() }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'Could not save that right now.');
  return j;
}
const saveTag = (t) => { if (t) try { localStorage.setItem('grsms-fb-tag', t); } catch { /* storage blocked */ } };

/* ---- rendering -------------------------------------------------------- */
const statusOf = (t) => (STATUS[t.status] ? t.status : 'open');
// tickets matching the type tab and search, before the status tab
function matching() {
  const q = filt.q.trim().toLowerCase();
  return tickets.filter((t) => (!filt.type || t.type === filt.type)
    && (!q || (t.title + ' ' + t.message + ' ' + t.name + ' #' + t.num).toLowerCase().includes(q)));
}
function visible() {
  return matching().filter((t) => !filt.status || statusOf(t) === filt.status);
}

// a status tab for each status that has tickets (under the current type and search)
function renderStatusTabs() {
  const el = $('#fbb-stabs');
  if (!el) return;
  const n = {}, base = matching();
  base.forEach((t) => { n[statusOf(t)] = (n[statusOf(t)] || 0) + 1; });
  if (filt.status && !n[filt.status]) filt.status = '';      // its last ticket moved on
  const keys = STATUS_ORDER.filter((k) => n[k]);
  el.hidden = !tickets.length;
  const tab = (k, label, count) => `<button type="button" role="tab" data-status="${k}" class="${filt.status === k ? 'on' : ''}" aria-selected="${filt.status === k}">`
    + (k ? `<span class="fbt-dot st-${k}"></span>` : '') + `${esc(label)}<span class="n">${count}</span></button>`;
  el.innerHTML = tab('', 'All', base.length) + keys.map((k) => tab(k, STATUS[k], n[k])).join('');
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
    + `${commentCount(t) ? `<span title="${commentCount(t)} comment${commentCount(t) > 1 ? 's' : ''}">${ICON_REPLY}${commentCount(t)}</span>` : ''}</span>`
    + `</button>`;
  if (isOpen) {
    h += `<div class="fbt-body"><p class="fbt-msg">${esc(t.message)}</p>`;
    if (files.length) {
      h += '<div class="fbt-files">' + files.map((f) => `<button type="button" class="fbt-file" data-file="${esc(f.id)}" aria-label="View ${esc(f.name)}">`
        + `<img alt="${esc(f.name)}" data-src-file="${esc(f.id)}" /></button>`).join('') + '</div>';
    }
    h += `<a class="fbt-link" href="#t-${esc(t.id)}">Copy link</a>`;
    if (isAdmin) h += adminHtml(t);
    h += threadHtml(t);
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
    + `<div class="fbt-admin-actions"><label class="fbt-status">Status <select name="status" data-status="${esc(t.id)}">${Object.keys(STATUS).map((k) => `<option value="${k}"${k === t.status ? ' selected' : ''}>${STATUS[k]}</option>`).join('')}</select></label>`
    + `<span class="fbt-saved" aria-live="polite"></span><button type="button" class="fbt-del" data-del="${esc(t.id)}">Delete ticket</button></div></form>`;
}

/* ---- comments --------------------------------------------------------- */
const commentCount = (t) => (t.commentCount || 0) + (t.adminNote ? 1 : 0);
const ms = (ts) => (ts && ts.toMillis ? ts.toMillis() : 0);

// every comment on a ticket, the old single "team reply" (adminNote) first
function threadItems(t, th) {
  const items = [];
  if (t.adminNote) items.push({ id: '_note', body: t.adminNote, author: 'GRSMS team', kind: 'team', legacy: true });
  th.comments.forEach((c) => items.push(c));
  th.notes.forEach((n) => items.push({ ...n, internal: true }));
  return items;
}

function threadHtml(t) {
  const th = threads.get(t.id);
  let h = `<section class="fbc" aria-label="Comments"><h4 class="fbc-h">Comments${commentCount(t) ? ` <span>${commentCount(t)}</span>` : ''}</h4>`;
  if (!th || th === 'loading') return h + '<p class="fbc-none">Loading comments…</p></section>';
  const items = threadItems(t, th);
  const ids = new Set(items.map((c) => c.id));
  const tops = items.filter((c) => !c.parent || !ids.has(c.parent)).sort((a, b) => (a.legacy ? -1 : b.legacy ? 1 : ms(a.createdAt) - ms(b.createdAt)));
  if (th.failed) {
    h += th.denied && isAdmin
      ? '<p class="fbc-none fbc-warn">Firestore refused to read comments: the security rules in Firebase are older than the site. Publish the current <code>firestore.rules</code> (Firebase console → Firestore Database → Rules → Publish).</p>'
      : '<p class="fbc-none">Could not load comments right now.</p>';
  }
  else if (!tops.length) h += '<p class="fbc-none">No comments yet.</p>';
  if (tops.length) {
    h += '<ol class="fbc-list">' + tops.map((c) => {
      const replies = items.filter((r) => r.parent === c.id).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
      return `<li>${commentHtml(t, c)}`
        + (replies.length ? `<ol class="fbc-replies">${replies.map((r) => `<li>${commentHtml(t, r)}</li>`).join('')}</ol>` : '')
        + (ui.reply === t.id + ':' + c.id ? `<div class="fbc-replybox">${composerHtml(t, c.id)}</div>` : '')
        + '</li>';
    }).join('') + '</ol>';
  }
  return h + composerHtml(t, '') + '</section>';
}

function commentHtml(t, c) {
  const key = t.id + ':' + (c.internal ? 'n' : 'c') + ':' + c.id;
  const team = c.kind === 'team';
  const badges = (c.internal ? '<span class="fbc-badge internal">Internal note</span>' : '')
    + (team && !c.internal ? '<span class="fbc-badge team">Team</span>' : '')
    + (!team && c.tag && c.tag === t.tag ? '<span class="fbc-badge">Reporter</span>' : '');
  const name = team && !c.internal ? 'GRSMS team' : (c.author || 'Anonymous');
  const initials = team && !c.internal ? 'GR' : name.split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  let h = `<div class="fbc-c${c.internal ? ' internal' : ''}${team ? ' team' : ''}" id="c-${esc(c.id)}">`
    + `<span class="fbc-av" aria-hidden="true">${esc(initials)}</span><div class="fbc-main">`
    + `<div class="fbc-meta"><b>${esc(name)}</b>${badges}<span class="fbc-when">${c.legacy ? '' : esc(when(c.createdAt))}${c.editedAt ? ' · edited' : ''}</span></div>`;
  if (ui.edit === key) {
    h += `<form class="fbc-form fbc-edit" data-edit="${esc(key)}"><textarea data-draft="edit:${esc(key)}" rows="3" maxlength="${MAX_COMMENT}" aria-label="Edit comment">${esc(drafts.has('edit:' + key) ? drafts.get('edit:' + key) : c.body)}</textarea>`
      + `<div class="fbc-actions"><span class="fbc-err" aria-live="polite"></span><button type="button" class="fbc-btn ghost" data-cancel>Cancel</button><button type="submit" class="fbc-btn">Save</button></div></form>`;
  } else {
    h += c.deleted ? '<p class="fbc-body fbc-gone">This comment was deleted.</p>' : c.body ? `<p class="fbc-body">${esc(c.body)}</p>` : '';
    const files = !c.deleted && Array.isArray(c.files) ? c.files : [];
    if (files.length) {
      h += '<div class="fbt-files fbc-files">' + files.map((f) => `<button type="button" class="fbt-file" data-file="${esc(f.id)}" aria-label="View ${esc(f.name)}">`
        + `<img alt="${esc(f.name)}" data-src-file="${esc(f.id)}" /></button>`).join('') + '</div>';
    }
    const acts = [], mine = isMine(c);
    if (!c.internal && !c.legacy && !c.deleted) acts.push(reactionsHtml(t, c));
    if (!c.internal && !c.legacy) acts.push(`<button type="button" data-reply="${esc(t.id + ':' + (c.parent || c.id))}">Reply</button>`);
    if ((isAdmin && (team || c.internal)) || mine) acts.push(`<button type="button" data-edit-c="${esc(key)}">Edit</button>`);
    if (isAdmin || mine) acts.push(`<button type="button" data-del-c="${esc(key)}">Delete</button>`);
    if (acts.length) h += `<div class="fbc-acts">${acts.join('')}</div>`;
  }
  return h + '</div></div>';
}

function reactionsHtml(t, c) {
  const key = t.id + ':' + c.id, me = myTag(), rx = c.reactions || {};
  const chips = RX.filter(([k]) => Array.isArray(rx[k]) && rx[k].length).map(([k, e, label]) => {
    const mine = rx[k].includes(me) || rx[k].includes('_me');
    return `<button type="button" class="fbc-rx${mine ? ' on' : ''}" data-rx="${esc(key + ':' + k)}" aria-pressed="${mine}" title="${esc(label)}${mine ? ' (you)' : ''}">${e}<span>${rx[k].length}</span></button>`;
  }).join('');
  const picker = ui.picker === key
    ? `<span class="fbc-rx-pop" role="menu">${RX.map(([k, e, label]) => `<button type="button" role="menuitem" data-rx="${esc(key + ':' + k)}" title="${esc(label)}" aria-label="${esc(label)}">${e}</button>`).join('')}</span>`
    : '';
  return `<span class="fbc-rxs">${chips}<span class="fbc-rx-wrap"><button type="button" class="fbc-rx-add" data-rx-open="${esc(key)}" aria-label="Add a reaction" aria-expanded="${ui.picker === key}" title="React">${ICON_REACT}</button>${picker}</span></span>`;
}

// toggle a reaction at once, then settle on what the server says
async function toggleReaction(key) {
  const [tid, cid, emoji] = key.split(':');
  const th = threads.get(tid);
  const c = th && th !== 'loading' && th.comments.find((x) => x.id === cid);
  if (!c) return;
  const before = JSON.parse(JSON.stringify(c.reactions || {}));
  const rx = c.reactions = JSON.parse(JSON.stringify(before));
  const who = rx[emoji] || [], me = myTag();
  const mine = who.includes(me) || who.includes('_me');
  if (mine) { rx[emoji] = who.filter((x) => x !== me && x !== '_me'); if (!rx[emoji].length) delete rx[emoji]; }
  else rx[emoji] = who.concat(me || '_me');
  ui.picker = '';
  render();
  try {
    const r = await fetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'react', ticket: tid, comment: cid, emoji, key: visitorKey() }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'Could not save your reaction.');
    saveTag(j.tag);
    c.reactions = j.reactions || {};
  } catch (e) {
    c.reactions = before;
    console.warn(e.message);
  }
  render();
}

function composerHtml(t, parent) {
  const internal = isAdmin && !parent && ui.mode.get(t.id) === 'internal';
  const key = t.id + ':' + (parent || '') + (internal ? ':n' : '');
  const tabs = isAdmin && !parent
    ? `<div class="fbc-tabs" role="tablist">${[['public', 'Comment'], ['internal', 'Internal note']].map(([m, l]) => `<button type="button" role="tab" data-mode="${m}" data-t="${esc(t.id)}" aria-selected="${(m === 'internal') === internal}">${l}</button>`).join('')}</div>`
    : '';
  const hint = isAdmin ? (internal ? 'Only admins can see internal notes.' : 'Posted publicly as GRSMS team.')
    : (myName() ? `Comments are public. You post as <b>${esc(myName())}</b>.` : 'Comments are public and shown under a random name.');
  const ph = internal ? 'Add an internal note…' : parent ? 'Write a reply…' : 'Add a comment…';
  return `<form class="fbc-form${internal ? ' internal' : ''}" data-compose="${esc(t.id)}" data-parent="${esc(parent || '')}" data-internal="${internal ? 1 : ''}">`
    + tabs
    + `<textarea data-draft="${esc(key)}" rows="${parent ? 2 : 3}" maxlength="${MAX_COMMENT}" placeholder="${ph}" aria-label="${ph}">${esc(drafts.get(key) || '')}</textarea>`
    + (isAdmin ? '' : '<input class="fbc-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />')
    + (internal ? '' : thumbsHtml(key))
    + `<div class="fbc-actions">`
    + (internal ? '' : `<button type="button" class="fbc-attach" data-attach="${esc(key)}" title="Attach images (or paste a screenshot)" aria-label="Attach images">${ICON_CLIP}</button>`
      + `<input type="file" class="fbc-file" data-file-in="${esc(key)}" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden />`)
    + `<span class="fbc-hint">${hint}</span><span class="fbc-err" aria-live="polite"></span>`
    + (parent ? '<button type="button" class="fbc-btn ghost" data-cancel>Cancel</button>' : '')
    + `<button type="submit" class="fbc-btn">${internal ? 'Add note' : parent ? 'Reply' : 'Comment'}</button></div></form>`;
}

/* ---- images on comments: picked, pasted or dropped, shrunk before upload ---- */
const dataBytes = (d) => Math.floor((d.length - d.indexOf(',') - 1) * 3 / 4);
async function shrink(file) {
  const img = await new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); res(im); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('unreadable')); };
    im.src = u;
  });
  const k = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const fmt = c.toDataURL('image/webp', 0.8).startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  for (let q = 0.82; q >= 0.4; q -= 0.12) { const d = c.toDataURL(fmt, q); if (dataBytes(d) <= MAX_OUT) return d; }
  throw new Error('too big');
}

function thumbsHtml(key) {
  const list = catts.get(key) || [];
  if (!list.length) return '';
  return '<ul class="fbc-thumbs">' + list.map((a) => `<li class="${a.busy ? 'busy' : ''}">`
    + (a.data ? `<img src="${a.data}" alt="">` : '<span class="fbc-spin">Resizing…</span>')
    + `<button type="button" data-rm-att="${esc(key + '|' + a.id)}" aria-label="Remove ${esc(a.name)}">✕</button></li>`).join('') + '</ul>';
}

function composerError(key, msg) {
  const ta = [...listEl.querySelectorAll('[data-draft]')].find((x) => x.dataset.draft === key);
  const err = ta && ta.form.querySelector('.fbc-err');
  if (err) err.textContent = msg;
}

async function addImages(key, files) {
  const list = catts.get(key) || [];
  catts.set(key, list);
  const notes = [];
  for (const f of files) {
    if (list.length >= MAX_FILES) { notes.push('Up to ' + MAX_FILES + ' images per comment.'); break; }
    if (!OK_TYPES.test(f.type)) { notes.push((f.name || 'That file') + ' is not a PNG, JPEG, WebP or GIF image.'); continue; }
    if (f.size > MAX_IN) { notes.push(f.name + ' is larger than 20 MB.'); continue; }
    const a = { id: Math.random().toString(36).slice(2, 9), name: f.name || 'screenshot.png', busy: true };
    list.push(a); render();
    try { a.data = await shrink(f); a.bytes = dataBytes(a.data); a.busy = false; }
    catch (e) { list.splice(list.indexOf(a), 1); notes.push(a.name + ' could not be ' + (e.message === 'too big' ? 'made small enough.' : 'read.')); }
    render();
  }
  if (notes.length) composerError(key, notes.join(' '));
}
// pasted screenshots arrive as "image.png": give them a clearer name
const named = (files) => files.map((f, i) => (f.name && f.name !== 'image.png' ? f
  : new File([f], 'pasted-screenshot' + (i ? '-' + (i + 1) : '') + '.png', { type: f.type })));

// key "ticket:c|n:comment" → the ticket, the comment and whether it is a note
function findComment(key) {
  const [tid, kind, cid] = key.split(':');
  const t = tickets.find((x) => x.id === tid);
  const th = threads.get(tid);
  if (!t || !th || th === 'loading') return {};
  if (cid === '_note') return { t, th, c: { id: '_note', body: t.adminNote, legacy: true } };
  const list = kind === 'n' ? th.notes : th.comments;
  return { t, th, list, c: list.find((x) => x.id === cid), internal: kind === 'n' };
}

async function postComment(form) {
  const t = tickets.find((x) => x.id === form.dataset.compose);
  const ta = form.querySelector('textarea'), err = form.querySelector('.fbc-err'), btn = form.querySelector('[type=submit]');
  const body = ta.value.trim(), parent = form.dataset.parent || '', internal = !!form.dataset.internal;
  const imgs = internal ? [] : (catts.get(ta.dataset.draft) || []);
  if (!t) return;
  if (imgs.some((a) => a.busy)) { err.textContent = 'Still resizing your images, one moment…'; return; }
  if (body.length < 2 && !imgs.length) { err.textContent = 'Write something or attach an image first.'; ta.focus(); return; }
  btn.disabled = true; err.textContent = '';
  try {
    const th = threads.get(t.id);
    if (isAdmin) {
      const data = { body, author: internal ? (user.displayName || user.email) : 'GRSMS team', uid: user.uid, kind: 'team', createdAt: F.serverTimestamp() };
      if (parent) data.parent = parent;
      const ref = F.doc(F.collection(db, ...(internal ? ['ticket_private', t.id, 'notes'] : ['tickets', t.id, 'comments'])));
      const b = F.writeBatch(db);
      if (imgs.length) {
        data.files = imgs.map((a, i) => ({ id: t.id + '_c' + ref.id + '_' + i, name: a.name.slice(0, 120), type: a.data.slice(5, a.data.indexOf(';')) }));
        imgs.forEach((a, i) => { b.set(F.doc(db, 'ticket_files', data.files[i].id), { ticket: t.id, name: data.files[i].name, type: data.files[i].type, data: a.data }); fileCache.set(data.files[i].id, a.data); });
      }
      b.set(ref, data);
      if (!internal) b.update(F.doc(db, 'tickets', t.id), { commentCount: F.increment(1), updatedAt: F.serverTimestamp() });
      await b.commit();
      (internal ? th.notes : th.comments).push({ ...data, id: ref.id, createdAt: F.Timestamp.now() });
    } else {
      const r = await fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'comment', ticket: t.id, body, parent, key: visitorKey(), website: (form.website && form.website.value) || '',
          attachments: imgs.map((a) => ({ name: a.name, data: a.data })) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok || !j.comment) throw new Error(j.error || 'Could not post your comment right now.');
      try { localStorage.setItem('grsms-fb-name', j.comment.author); } catch { /* storage blocked */ }
      saveTag(j.comment.tag);
      (j.comment.files || []).forEach((f, i) => { if (imgs[i]) fileCache.set(f.id, imgs[i].data); });
      th.comments.push({ ...j.comment, createdAt: F.Timestamp.now() });
    }
    catts.delete(ta.dataset.draft);
    if (!internal) t.commentCount = (t.commentCount || 0) + 1;
    drafts.delete(ta.dataset.draft);
    ui.reply = '';
    render();
  } catch (e) {
    err.textContent = e.code === 'permission-denied' && isAdmin ? 'Refused by Firestore: publish the current firestore.rules in the Firebase console.'
      : e.code ? 'Could not post: ' + e.code : e.message;
    btn.disabled = false;
  }
}

async function saveEdit(form) {
  const key = form.dataset.edit;
  const { t, c, internal } = findComment(key);
  const ta = form.querySelector('textarea'), err = form.querySelector('.fbc-err');
  const body = ta.value.trim();
  if (!c) return;
  if (body.length < 2) { err.textContent = 'Write something first.'; return; }
  try {
    if (isMine(c)) {
      await postFeedback({ action: 'edit-comment', ticket: t.id, comment: c.id, body });
      Object.assign(c, { body, editedAt: F.Timestamp.now() });
    } else if (c.legacy) {
      await F.updateDoc(F.doc(db, 'tickets', t.id), { adminNote: body, updatedAt: F.serverTimestamp() });
      t.adminNote = body;
    } else {
      await F.updateDoc(F.doc(db, ...(internal ? ['ticket_private', t.id, 'notes', c.id] : ['tickets', t.id, 'comments', c.id])), { body, editedAt: F.serverTimestamp() });
      Object.assign(c, { body, editedAt: F.Timestamp.now() });
    }
    drafts.delete('edit:' + key); ui.edit = '';
    render();
  } catch (e) { err.textContent = e.code ? 'Could not save: ' + e.code : e.message; }
}

async function deleteComment(key) {
  const { t, th, list, c, internal } = findComment(key);
  if (!c) return;
  if (isMine(c) && !isAdmin) {
    if (!confirm('Delete your comment? This cannot be undone.')) return;
    try {
      const j = await postFeedback({ action: 'delete-comment', ticket: t.id, comment: c.id });
      if (j.removed) { th.comments = list.filter((x) => x !== c); t.commentCount = Math.max(0, (t.commentCount || 0) - 1); }
      else Object.assign(c, { body: '', deleted: true, reactions: undefined });   // it has replies: keep the thread
      render();
    } catch (e) { alert(e.message); }
    return;
  }
  const replies = !internal && !c.legacy ? list.filter((r) => r.parent === c.id) : [];
  const what = internal ? 'this internal note' : replies.length ? `this comment and its ${replies.length} repl${replies.length > 1 ? 'ies' : 'y'}` : 'this comment';
  if (!confirm(`Delete ${what} permanently? This cannot be undone.`)) return;
  try {
    if (c.legacy) {
      await F.updateDoc(F.doc(db, 'tickets', t.id), { adminNote: '', updatedAt: F.serverTimestamp() });
      t.adminNote = '';
    } else {
      const gone = [c, ...replies];
      const b = F.writeBatch(db);
      gone.forEach((x) => b.delete(F.doc(db, ...(internal ? ['ticket_private', t.id, 'notes', x.id] : ['tickets', t.id, 'comments', x.id]))));
      gone.forEach((x) => (x.files || []).forEach((f) => b.delete(F.doc(db, 'ticket_files', f.id))));
      if (!internal) b.update(F.doc(db, 'tickets', t.id), { commentCount: Math.max(0, (t.commentCount || 0) - gone.length), updatedAt: F.serverTimestamp() });
      await b.commit();
      const keep = list.filter((x) => !gone.includes(x));
      if (internal) th.notes = keep; else { th.comments = keep; t.commentCount = Math.max(0, (t.commentCount || 0) - gone.length); }
    }
    render();
  } catch (e) { alert('Could not delete: ' + (e.code || e.message)); }
}

function render() {
  renderStats();
  renderStatusTabs();
  const list = visible();
  if (!tickets.length) { listEl.innerHTML = '<div class="fbb-empty">No feedback yet.</div>'; return; }
  // re-rendering replaces the comment boxes: keep the one being typed in focused
  const a = document.activeElement;
  const focus = a && a.dataset && a.dataset.draft && listEl.contains(a) ? { key: a.dataset.draft, s: a.selectionStart, e: a.selectionEnd } : null;
  listEl.innerHTML = list.length ? list.map(ticketHtml).join('') : '<div class="fbb-empty">No tickets match these filters.</div>';
  if (focus) {
    const el = [...listEl.querySelectorAll('[data-draft]')].find((x) => x.dataset.draft === focus.key);
    if (el) { el.focus(); try { el.setSelectionRange(focus.s, focus.e); } catch { /* ignore */ } }
  }
  open.forEach((id) => { if (!threads.has(id)) loadThread(id); });
  // fill in screenshots and admin details for expanded tickets
  listEl.querySelectorAll('img[data-src-file]').forEach(async (img) => {
    const id = img.dataset.srcFile;
    if (!/^[A-Za-z0-9_]+$/.test(id)) return;
    const url = await fileData({ id }).catch(() => '');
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
  // signing in happens on /admin; an admin signed in there sees the controls here
  adminEl.innerHTML = isAdmin
    ? `<span class="fbb-who" title="${esc(u.email)}">Admin</span><a class="fbb-signin" href="/admin">Dashboard</a>`
    : '';
  threads.clear();                          // reload: admins also see internal notes
  render();
}

function wireUi() {
  document.querySelectorAll('.fbb-tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.fbb-tabs button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    filt.type = b.dataset.type; render();
  }));
  $('#fbb-stabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]');
    if (b && b.dataset.status !== filt.status) { filt.status = b.dataset.status; render(); }
  });
  let qT; $('#fbb-q').addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => { filt.q = e.target.value; render(); }, 150); });
  moreBtn.addEventListener('click', () => { moreBtn.disabled = true; loadPage().finally(() => { moreBtn.disabled = false; }); });
  window.addEventListener('hashchange', openFromHash);

  listEl.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.draft) drafts.set(e.target.dataset.draft, e.target.value); });
  listEl.addEventListener('keydown', (e) => {   // Ctrl/Cmd+Enter posts
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('.fbc-form textarea')) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  listEl.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-status]');
    if (!sel || !isAdmin) return;
    const t = tickets.find((x) => x.id === sel.dataset.status);
    const saved = sel.closest('form').querySelector('.fbt-saved');
    saved.textContent = 'Saving…';
    try {
      await F.updateDoc(F.doc(db, 'tickets', t.id), { status: sel.value, updatedAt: F.serverTimestamp() });
      t.status = sel.value;
      render();
      const s2 = document.querySelector(`[data-admin="${t.id}"] .fbt-saved`);
      if (s2) { s2.textContent = 'Saved'; setTimeout(() => { s2.textContent = ''; }, 1600); }
    } catch (err) { saved.textContent = 'Could not save: ' + (err.code || err.message); sel.value = t.status; }
  });

  // close the reaction picker on a click elsewhere or Escape
  document.addEventListener('click', (e) => { if (ui.picker && !e.target.closest('.fbc-rx-wrap')) { ui.picker = ''; render(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.picker) { ui.picker = ''; render(); } });

  listEl.addEventListener('change', (e) => {
    const inp = e.target.closest('[data-file-in]');
    if (inp) { addImages(inp.dataset.fileIn, [...inp.files]); inp.value = ''; }
  });
  listEl.addEventListener('paste', (e) => {
    const ta = e.target.closest('.fbc-form textarea');
    if (!ta || ta.form.dataset.internal) return;
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;                     // plain text pastes as usual
    e.preventDefault();
    addImages(ta.dataset.draft, named(files));
  });
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  listEl.addEventListener('dragover', (e) => {
    const f = e.target.closest('.fbc-form');
    if (!f || f.dataset.internal || !hasFiles(e)) return;
    e.preventDefault(); f.classList.add('over');
  });
  listEl.addEventListener('dragleave', (e) => { const f = e.target.closest('.fbc-form'); if (f && !f.contains(e.relatedTarget)) f.classList.remove('over'); });
  listEl.addEventListener('drop', (e) => {
    const f = e.target.closest('.fbc-form');
    if (!f || f.dataset.internal || !hasFiles(e)) return;
    e.preventDefault(); f.classList.remove('over');
    addImages(f.querySelector('textarea').dataset.draft, named([...e.dataTransfer.files]));
  });

  listEl.addEventListener('click', async (e) => {
    const att = e.target.closest('[data-attach]');
    if (att) { const inp = att.parentElement.querySelector('[data-file-in]'); if (inp) inp.click(); return; }
    const rm = e.target.closest('[data-rm-att]');
    if (rm) {
      const [key, id] = rm.dataset.rmAtt.split('|');
      catts.set(key, (catts.get(key) || []).filter((a) => a.id !== id));
      render();
      return;
    }
    const rxBtn = e.target.closest('[data-rx]');
    if (rxBtn) { toggleReaction(rxBtn.dataset.rx); return; }
    const rxOpen = e.target.closest('[data-rx-open]');
    if (rxOpen) {
      ui.picker = ui.picker === rxOpen.dataset.rxOpen ? '' : rxOpen.dataset.rxOpen;
      render();
      const first = ui.picker && listEl.querySelector('.fbc-rx-pop button');
      if (first) first.focus();
      return;
    }
    const mode = e.target.closest('[data-mode]');
    if (mode) { ui.mode.set(mode.dataset.t, mode.dataset.mode); render(); focusDraft(mode.dataset.t + ':' + (mode.dataset.mode === 'internal' ? ':n' : '')); return; }
    const rep = e.target.closest('[data-reply]');
    if (rep) { ui.reply = rep.dataset.reply; render(); focusDraft(rep.dataset.reply); return; }
    const ed = e.target.closest('[data-edit-c]');
    if (ed) { ui.edit = ed.dataset.editC; render(); focusDraft('edit:' + ed.dataset.editC); return; }
    if (e.target.closest('[data-cancel]')) {
      const f = e.target.closest('form');
      if (f.dataset.edit) { drafts.delete('edit:' + f.dataset.edit); ui.edit = ''; } else ui.reply = '';
      render();
      return;
    }
    const dc = e.target.closest('[data-del-c]');
    if (dc) { deleteComment(dc.dataset.delC); return; }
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
        const [cs, ns] = await Promise.all([
          F.getDocs(F.collection(db, 'tickets', t.id, 'comments')),
          F.getDocs(F.collection(db, 'ticket_private', t.id, 'notes')),
        ]);
        const b = F.writeBatch(db);
        cs.forEach((d) => { b.delete(d.ref); (d.get('files') || []).forEach((f) => b.delete(F.doc(db, 'ticket_files', f.id))); });
        ns.forEach((d) => b.delete(d.ref));
        b.delete(F.doc(db, 'tickets', t.id));
        b.delete(F.doc(db, 'ticket_private', t.id));
        (t.files || []).forEach((f) => b.delete(F.doc(db, 'ticket_files', f.id)));
        await b.commit();
        tickets = tickets.filter((x) => x !== t); open.delete(t.id); render();
      } catch (err) { alert('Could not delete: ' + (err.code || err.message)); }
    }
  });

  listEl.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.dataset.compose) { e.preventDefault(); postComment(f); }
    else if (f.dataset.edit) { e.preventDefault(); saveEdit(f); }
    else if (f.dataset.admin) e.preventDefault();
  });

  const lb = $('#fbb-lightbox');
  lb.addEventListener('click', () => { lb.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !lb.hidden) lb.hidden = true; });
}

function focusDraft(key) {
  const el = [...listEl.querySelectorAll('[data-draft]')].find((x) => x.dataset.draft === key);
  if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

function lightbox(src, alt) {
  const lb = $('#fbb-lightbox');
  const img = lb.querySelector('img');
  img.src = src; img.alt = alt || '';
  lb.hidden = false;
  lb.querySelector('.fbb-lb-close').focus();
}

boot();
