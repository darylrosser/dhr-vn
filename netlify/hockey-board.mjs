// The broom hockey leaderboard (the game is in src/js/favourites.js): a top 10
// of three-letter arcade initials. No dependencies, so the dev server
// (build.mjs) can run it against a stand-in store; on Netlify the function in
// functions/hockey.mjs runs it against a Netlify Blobs store.
//
//   GET  /api/hockey                       → { top }
//   POST /api/hockey { start: true }       → { token }   (when a game kicks off)
//   POST /api/hockey { token, initials, score }
//                                          → { top, rank }  (rank 0: didn't make it)
//
// Scores are counted in the browser, so anyone could post 999. The token makes
// that a bit harder: it's signed here with the time the game began, so the
// server knows how long the game really lasted, and books only arrive every
// 0.65s at the very quickest, so a score can't be more than that allows. Each
// token counts once.
//
// The store holds one record: { secret, top: [{ i, s, d }], used: [nonce] }.
// `store` is { load() → { data, etag } | null, save(data, etag) → true if saved
// (false if someone else saved first) }.

import crypto from 'node:crypto';

const SIZE = 10;
const QUICKEST = 650;  // ms between books at the very quickest (favourites.js, toss)
const LONGEST = 3 * 60 * 60 * 1000;
const RUDE = new Set(('ASS CUM CNT COK CUK DIK DIC FAG FAP FCK FUC FUK FUQ GAY JEW JIZ KKK KYS NAZ NIG NGR '
  + 'PIS POO PUS RAP SEX SHT SLT TIT TWT VAG WTF XXX').split(' '));

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const sign = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('base64url');

// read-modify-write, again if someone else wrote in between
async function update(store, change) {
  for (let tries = 0; tries < 5; tries++) {
    const got = await store.load();
    const data = got?.data || { secret: crypto.randomBytes(32).toString('base64url'), top: [], used: [] };
    const result = change(data);
    if (!result.write) return result;
    if (await store.save(data, got?.etag)) return result;
  }
  throw new Error('busy');
}

export async function handle(req, store) {
  if (req.method === 'GET') {
    const got = await store.load();
    return json({ top: got?.data.top || [] });
  }
  if (req.method !== 'POST') return json({ error: 'GET or POST' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }

  if (body.start) {
    // first game ever makes the secret, so this one may write
    const { token } = await update(store, (data) => {
      const fresh = !data.made;
      if (fresh) data.made = Date.now();
      const text = `${Date.now()}.${crypto.randomBytes(8).toString('base64url')}`;
      return { token: `${text}.${sign(data.secret, text)}`, write: fresh };
    });
    return json({ token });
  }

  const initials = String(body.initials || '').toUpperCase();
  const score = Number(body.score);
  if (!/^[A-Z]{3}$/.test(initials)) return json({ error: 'three letters' }, 400);
  if (RUDE.has(initials)) return json({ error: 'try some other letters' }, 400);
  if (!Number.isInteger(score) || score < 1 || score > 999) return json({ error: 'bad score' }, 400);
  const [time, nonce, mac] = String(body.token || '').split('.');

  try {
    const result = await update(store, (data) => {
      if (!mac || sign(data.secret, `${time}.${nonce}`) !== mac) return { error: 'bad token' };
      const took = Date.now() - Number(time);
      if (!(took > 0 && took < LONGEST)) return { error: 'too old' };
      if (score > 1 + took / QUICKEST) return { error: 'too quick' };
      if (data.used.includes(nonce)) return { error: 'already in' };
      data.used = [...data.used, nonce].slice(-500);
      const entry = { i: initials, s: score, d: new Date().toISOString().slice(0, 10) };
      // ties: the earlier score stays ahead
      const at = data.top.findIndex((e) => score > e.s);
      const top = [...data.top];
      top.splice(at < 0 ? top.length : at, 0, entry);
      data.top = top.slice(0, SIZE);
      const rank = data.top.indexOf(entry) + 1;
      return { top: data.top, rank, write: true };
    });
    if (result.error) return json({ error: result.error }, 400);
    return json({ top: result.top, rank: result.rank });
  } catch {
    return json({ error: 'busy, try again' }, 503);
  }
}
