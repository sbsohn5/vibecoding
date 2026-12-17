// Vercel serverless function: the only path between the site and Supabase.
// Env vars (set in Vercel): SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_PASSWORD
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || '';
const ADMIN = process.env.ADMIN_PASSWORD || '';
// Email alerts (Vercel env): RESEND_API_KEY, NOTIFY_EMAIL, optional NOTIFY_FROM. Missing values = alerts off.
const RESEND = process.env.RESEND_API_KEY || '';
const NOTIFY_TO = process.env.NOTIFY_EMAIL || '';
const NOTIFY_FROM = process.env.NOTIFY_FROM || 'StepLog <onboarding@resend.dev>';
const crypto = require('crypto');
const hashPw = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex'); };
const checkPw = (pw, stored) => { try { const [salt, h] = String(stored).split(':'); const a = crypto.scryptSync(String(pw), salt, 32), b = Buffer.from(h, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch (e) { return false; } };
const newToken = () => crypto.randomBytes(24).toString('hex');
const FAILS = new Map(); // name -> {n, until}  (per instance; basic brute-force brake)
const pub = (l) => ({ id: l.id, name: l.name, created_at: l.created_at });

function headers(extra) {
  const h = { apikey: KEY, 'Content-Type': 'application/json' };
  if (KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + KEY; // legacy service_role JWT
  return Object.assign(h, extra || {});
}
// Network calls to Supabase are retried: a cold start or a brief network blip should not fail a student's login.
async function fetchRetry(url, init) {
  let last;
  for (let i = 0; i < 3; i++) {
    try { return await fetch(url, Object.assign({}, init, { signal: AbortSignal.timeout(8000) })); }
    catch (e) { last = e; await new Promise(r => setTimeout(r, 300 * (i + 1) * (i + 1))); }
  }
  const c = last && last.cause; const code = (c && (c.code || c.name)) || (last && last.name) || 'unknown';
  console.error('Supabase unreachable:', code, c && c.message);
  const err = new Error('db_unreachable'); err.code = code; err.unreachable = true; throw err;
}
async function db(path, opts) {
  const r = await fetchRetry(`${URL_}/rest/v1/${path}`, Object.assign({}, opts, { headers: headers(opts && opts.headers) }));
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const enc = encodeURIComponent;
const clean = (s, n) => String(s == null ? '' : s).slice(0, n);

// ---- email alerts: new sign-ups and each learner's first visit of the day (KST) ----
const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const kstTime = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 16);
const SEEN = new Map(); // learner id -> day already handled (per instance)
async function sendMail(subject, text) {
  if (!RESEND || !NOTIFY_TO) return;
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: NOTIFY_FROM, to: NOTIFY_TO.split(',').map(x => x.trim()).filter(Boolean), subject, text }), signal: AbortSignal.timeout(3500) });
    if (!r.ok) console.error('notify mail failed', r.status, (await r.text()).slice(0, 200));
  } catch (e) { console.error('notify mail error', e && e.message); }
}
async function markDay(id) { // true if this is the first time today
  const day = kstDay();
  if (SEEN.get(id) === day) return false;
  const got = await db(`events?learner_id=eq.${enc(id)}&type=eq.notify&detail=eq.${day}&select=at&limit=1`);
  SEEN.set(id, day);
  if (got.length) return false;
  await db('events', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify([{ learner_id: id, at: new Date().toISOString(), type: 'notify', detail: day }]) });
  return true;
}
async function alertVisit(id, name, isNew) {
  if (!RESEND || !NOTIFY_TO) return;
  try {
    const first = await markDay(id);
    if (!isNew && !first) return;
    if (!name) { const r = (await db(`learners?id=eq.${enc(id)}&select=name`))[0]; name = r ? r.name : id; }
    const tot = isNew ? (await db('learners?select=id')).length : null;
    if (isNew) await sendMail(`[스텝로그] 새 학생 가입: ${name}`, `${name} 학생이 스텝로그에 새로 가입했어요.\n시간: ${kstDay()} ${kstTime()} (한국 시간)\n지금까지 가입한 학생: ${tot}명`);
    else await sendMail(`[스텝로그] 오늘 첫 접속: ${name}`, `${name} 학생이 오늘 처음 스텝로그에 들어왔어요.\n시간: ${kstDay()} ${kstTime()} (한국 시간)`);
  } catch (e) { console.error('alertVisit', e && e.message); }
}

async function tokenOk(id, token) {
  if (!token) return false;
  const r = (await db(`learners?id=eq.${enc(id)}&select=token`))[0];
  return !!(r && r.token && r.token === String(token));
}
// parent token is tied to the child's password: if the child changes it, parents sign in again
const pTok = (row) => row && row.pw_hash ? crypto.createHmac('sha256', KEY).update('p:' + row.id + ':' + row.pw_hash).digest('hex') : null;
async function parentOk(id, ptoken) {
  if (!ptoken) return false;
  const r = (await db(`learners?id=eq.${enc(id)}&select=id,pw_hash`))[0];
  const t = pTok(r); return !!(t && t === String(ptoken));
}
async function cheerList(id) {
  return (await db(`events?learner_id=eq.${enc(id)}&type=eq.cheer&select=at,detail&order=at.desc&limit=30`)).map(e => ({ at: e.at, text: e.detail }));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('POST only'); }
  if (!URL_ || !KEY) { res.statusCode = 500; return res.end(JSON.stringify({ error: 'Server is missing SUPABASE_URL or SUPABASE_SECRET_KEY' })); }
  let b;
  try { b = await readBody(req); } catch (e) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'bad json' })); }
  const send = (code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); };
  try {
    switch (b.action) {
      // Log in with name + password. New name -> sign up. Existing learner without a password (older account) -> sets it now.
      case 'login': {
        const name = clean(b.name, 40).trim(), pw = String(b.password || '');
        if (!name || !pw) return send(400, { error: 'name/password required' });
        if (pw.length < 4 || pw.length > 64) return send(400, { error: 'password length' });
        const f = FAILS.get(name); if (f && f.until > Date.now()) return send(429, { error: 'too many tries', wait: Math.ceil((f.until - Date.now()) / 1000) });
        let row = (await db(`learners?name=eq.${enc(name)}&select=*`))[0] || null;
        let created = false, firstSet = false;
        if (!row) {
          row = (await db('learners', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ id: 'u' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), name, pw_hash: hashPw(pw), token: newToken() }) }))[0];
          created = true;
        } else if (!row.pw_hash) {
          const token = row.token || newToken();
          await db(`learners?id=eq.${enc(row.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ pw_hash: hashPw(pw), token }) });
          row.token = token; firstSet = true;
        } else if (!checkPw(pw, row.pw_hash)) {
          const c = FAILS.get(name) || { n: 0, until: 0 }; c.n++; if (c.n >= 5) { c.until = Date.now() + 60e3; c.n = 0; } FAILS.set(name, c);
          await new Promise(r => setTimeout(r, 400));
          return send(401, { error: 'wrong password' });
        } else if (!row.token) {
          row.token = newToken(); await db(`learners?id=eq.${enc(row.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ token: row.token }) });
        }
        FAILS.delete(name);
        const st = (await db(`states?learner_id=eq.${enc(row.id)}&select=data,updated_at`))[0] || null;
        await alertVisit(row.id, row.name, created);
        return send(200, { learner: pub(row), token: row.token, state: st, created, firstSet });
      }
      case 'events': {
        const id = clean(b.id, 64); const evs = Array.isArray(b.events) ? b.events.slice(0, 500) : [];
        if (!id || !evs.length) return send(200, { ok: true, n: 0 });
        if (!(await tokenOk(id, b.token))) return send(401, { error: 'login required' });
        const rows = evs.map(e => ({ learner_id: id, at: new Date(Number(e.at) || Date.now()).toISOString(), type: clean(e.t, 20), detail: e.d == null ? null : clean(e.d, 200) }));
        await db('events', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(rows) });
        await alertVisit(id, null, false);
        return send(200, { ok: true, n: rows.length });
      }
      case 'state': {
        const id = clean(b.id, 64); if (!id || !b.data) return send(400, { error: 'id/data required' });
        if (!(await tokenOk(id, b.token))) return send(401, { error: 'login required' });
        const json = JSON.stringify(b.data); if (json.length > 400000) return send(413, { error: 'state too large' });
        await db('states?on_conflict=learner_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ learner_id: id, data: b.data, updated_at: new Date().toISOString() }]) });
        return send(200, { ok: true });
      }
      case 'admin': {
        if (!ADMIN || String(b.password || '') !== ADMIN) return send(401, { error: 'wrong password' });
        const [learners, events, states] = await Promise.all([
          db('learners?select=id,name,created_at,pw_hash&order=created_at.asc'),
          db('events?select=learner_id,at,type,detail&type=neq.notify&order=at.asc&limit=20000'),
          db('states?select=learner_id,data,updated_at'),
        ]);
        return send(200, { learners: learners.map(l => ({ id: l.id, name: l.name, created_at: l.created_at, has_pw: !!l.pw_hash })), events, states });
      }
      case 'adminRename': {
        if (!ADMIN || String(b.password || '') !== ADMIN) return send(401, { error: 'wrong password' });
        const id = clean(b.id, 64), name = clean(b.name, 40).trim();
        if (!id || !name) return send(400, { error: 'id/name required' });
        const dup = (await db(`learners?name=eq.${enc(name)}&select=id`)).filter(r => r.id !== id);
        if (dup.length) return send(409, { error: 'name exists' });
        await db(`learners?id=eq.${enc(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ name }) });
        const st = (await db(`states?learner_id=eq.${enc(id)}&select=data`))[0];
        if (st && st.data) { st.data.name = name; st.data.nameEn = name;
          await db(`states?learner_id=eq.${enc(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ data: st.data, updated_at: new Date().toISOString() }) }); }
        return send(200, { ok: true });
      }
      case 'adminAs': { // teacher switches this device to a learner (creates one if the name is new)
        if (!ADMIN || String(b.password || '') !== ADMIN) return send(401, { error: 'wrong password' });
        const name = clean(b.name, 40).trim(); if (!name) return send(400, { error: 'name required' });
        let row = (await db(`learners?name=eq.${enc(name)}&select=*`))[0] || null;
        if (!row) row = (await db('learners', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ id: 'u' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), name, token: newToken() }) }))[0];
        if (!row.token) { row.token = newToken(); await db(`learners?id=eq.${enc(row.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ token: row.token }) }); }
        const st = (await db(`states?learner_id=eq.${enc(row.id)}&select=data,updated_at`))[0] || null;
        return send(200, { learner: pub(row), token: row.token, state: st });
      }
      case 'adminResetPw': {
        if (!ADMIN || String(b.password || '') !== ADMIN) return send(401, { error: 'wrong password' });
        const id = clean(b.id, 64); if (!id) return send(400, { error: 'id required' });
        await db(`learners?id=eq.${enc(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ pw_hash: null, token: null }) });
        return send(200, { ok: true });
      }
      case 'adminDelete': {
        if (!ADMIN || String(b.password || '') !== ADMIN) return send(401, { error: 'wrong password' });
        const id = clean(b.id, 64); if (!id) return send(400, { error: 'id required' });
        await db(`learners?id=eq.${enc(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); // events/states cascade
        return send(200, { ok: true });
      }
      // ---- parent (guardian) access: read-only view of one child + cheer messages ----
      case 'parentFromStudent': { // logged-in student switches straight to the parent view
        const id = clean(b.id, 64); if (!(await tokenOk(id, b.token))) return send(401, { error: 'login required' });
        const row = (await db(`learners?id=eq.${enc(id)}&select=id,name,created_at,pw_hash`))[0] || null;
        if (!row || !row.pw_hash) return send(400, { error: 'no password' });
        const st = (await db(`states?learner_id=eq.${enc(id)}&select=data,updated_at`))[0] || null;
        return send(200, { learner: pub(row), ptoken: pTok(row), state: st, cheers: await cheerList(id) });
      }
      case 'parentLogin': { // parent signs in with the child's name + the child's password
        const name = clean(b.name, 40).trim(), pw = String(b.password || '');
        if (!name || !pw) return send(400, { error: 'name/password required' });
        const fk = 'p:' + name, f = FAILS.get(fk); if (f && f.until > Date.now()) return send(429, { error: 'too many tries' });
        const row = (await db(`learners?name=eq.${enc(name)}&select=id,name,created_at,pw_hash`))[0] || null;
        if (!row || !row.pw_hash || !checkPw(pw, row.pw_hash)) {
          const c = FAILS.get(fk) || { n: 0, until: 0 }; c.n++; if (c.n >= 5) { c.until = Date.now() + 60e3; c.n = 0; } FAILS.set(fk, c);
          await new Promise(r => setTimeout(r, 400));
          return send(401, { error: 'wrong' });
        }
        FAILS.delete(fk);
        const st = (await db(`states?learner_id=eq.${enc(row.id)}&select=data,updated_at`))[0] || null;
        return send(200, { learner: pub(row), ptoken: pTok(row), state: st, cheers: await cheerList(row.id) });
      }
      case 'parentState': {
        const id = clean(b.id, 64); if (!(await parentOk(id, b.ptoken))) return send(401, { error: 'parent login required' });
        const st = (await db(`states?learner_id=eq.${enc(id)}&select=data,updated_at`))[0] || null;
        return send(200, { state: st, cheers: await cheerList(id) });
      }
      case 'parentCheer': {
        const id = clean(b.id, 64); if (!(await parentOk(id, b.ptoken))) return send(401, { error: 'parent login required' });
        const text = clean(b.text, 200).trim(); if (!text) return send(400, { error: 'text required' });
        await db('events', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify([{ learner_id: id, at: new Date().toISOString(), type: 'cheer', detail: text }]) });
        return send(200, { ok: true, cheers: await cheerList(id) });
      }
      case 'cheers': { // student reads messages from their parent
        const id = clean(b.id, 64); if (!(await tokenOk(id, b.token))) return send(401, { error: 'login required' });
        return send(200, { cheers: await cheerList(id) });
      }
      case 'notifyTest': {
        if (!ADMIN || String(b.password || '') !== ADMIN) return send(401, { error: 'wrong password' });
        if (!RESEND || !NOTIFY_TO) return send(200, { ok: false, reason: 'RESEND_API_KEY or NOTIFY_EMAIL missing' });
        await sendMail('[스텝로그] 알림 테스트', `알림이 잘 연결됐어요.\n시간: ${kstDay()} ${kstTime()} (한국 시간)`);
        return send(200, { ok: true });
      }
      case 'ping': { await db('learners?select=id&limit=1'); return send(200, { ok: true, db: true }); }
      default: return send(400, { error: 'unknown action' });
    }
  } catch (e) {
    if (e && e.unreachable) return send(503, { error: 'db_unreachable', cause: e.code });
    return send(500, { error: String(e.message || e) });
  }
};
