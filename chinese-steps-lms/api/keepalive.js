// Daily Vercel cron (see vercel.json). A tiny read keeps the free Supabase project from being paused for inactivity.
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || '';
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const h = { apikey: KEY }; if (KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + KEY;
  try {
    const r = await fetch(`${URL_}/rest/v1/learners?select=id&limit=1`, { headers: h, signal: AbortSignal.timeout(10000) });
    res.statusCode = r.ok ? 200 : 502; res.end(JSON.stringify({ ok: r.ok, status: r.status, at: new Date().toISOString() }));
  } catch (e) {
    const c = e && e.cause; console.error('keepalive failed:', (c && c.code) || e.name, c && c.message);
    res.statusCode = 503; res.end(JSON.stringify({ ok: false, cause: (c && c.code) || e.name }));
  }
};
