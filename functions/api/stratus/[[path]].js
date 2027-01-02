/**
 * Stratus online: who is there, friends, a queue, lobbies and the first contact between two browsers. The fight itself goes from browser to browser.
 * Cloudflare Pages Function. Needs one D1 database bound as STRATUS_DB and one secret STRATUS_ADMIN (Settings > Bindings / Variables). Without them it answers "setup" and the game stays offline.
 */
const SQL = [
  `CREATE TABLE IF NOT EXISTS p(id TEXT PRIMARY KEY,key TEXT,name TEXT,seen INTEGER,st TEXT,q TEXT DEFAULT '',qt INTEGER DEFAULT 0)`,
  'CREATE TABLE IF NOT EXISTS f(a TEXT,b TEXT,ok INTEGER,PRIMARY KEY(a,b))',
  'CREATE TABLE IF NOT EXISTS m(n INTEGER PRIMARY KEY AUTOINCREMENT,a TEXT,b TEXT,k TEXT,d TEXT,t INTEGER)',
  'CREATE INDEX IF NOT EXISTS mb ON m(b,n)', 'CREATE INDEX IF NOT EXISTS ps ON p(seen)',
  'CREATE TABLE IF NOT EXISTS film(n INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,ver TEXT,about TEXT,size INTEGER,d TEXT)',
  'CREATE TABLE IF NOT EXISTS tex(n INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,name TEXT,about TEXT,size INTEGER,parts INTEGER,open INTEGER DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS texd(n INTEGER,i INTEGER,d TEXT,PRIMARY KEY(n,i))',
  'CREATE TABLE IF NOT EXISTS lim(k TEXT PRIMARY KEY,c INTEGER,t INTEGER)',
  // infamy: v now, best ever, w wins, l losses. fight: who sat where; fp: who came and what he says about the end (-1 nothing yet, 0 blue, 1 red, 2 draw, 9 the host has left)
  'CREATE TABLE IF NOT EXISTS inf(id TEXT PRIMARY KEY,v INTEGER DEFAULT 0,best INTEGER DEFAULT 0,w INTEGER DEFAULT 0,l INTEGER DEFAULT 0)', 'CREATE INDEX IF NOT EXISTS iv ON inf(v)',
  'CREATE TABLE IF NOT EXISTS fight(id TEXT PRIMARY KEY,t INTEGER,e INTEGER DEFAULT 0,host TEXT,seats TEXT,k TEXT,done INTEGER DEFAULT 0)', 'CREATE INDEX IF NOT EXISTS fk ON fight(k,t)', 'CREATE INDEX IF NOT EXISTS fe ON fight(done,e)',
  'CREATE TABLE IF NOT EXISTS fp(f TEXT,p TEXT,s INTEGER,w INTEGER DEFAULT -1,g INTEGER DEFAULT 0,PRIMARY KEY(f,p))']
const HERE = 15000, WAIT = 20000, MODES = ['coop', 'duel'], rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('')
const out = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''), nick = (v) => str(v, 40).normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16)
const same = (a, b) => { const e = new TextEncoder(), x = e.encode(a), y = e.encode(b); let d = x.length ^ y.length; for (let i = 0; i < y.length; i++) d |= (x[i] ?? 0) ^ y[i]; return d === 0 }
let ready = false
// GET /api/stratus/status: is the server part switched on? Says only yes or no, never a value.
export async function onRequestGet({ env, params }) {
  if ((params.path ?? []).join('/') !== 'status') return out({ error: 'what' }, 404)
  let db = false; try { db = !!(env.STRATUS_DB && await env.STRATUS_DB.prepare('SELECT 1 AS a').first()) } catch { /* bound but not reachable */ }
  return out({ name: 'Stratus', function: true, db, admin: !!env.STRATUS_ADMIN, online: db })
}
export async function onRequestPost({ request, env, params }) {
  const db = env.STRATUS_DB; if (!db) return out({ error: 'setup' }, 503)
  const from = request.headers.get('origin'); if (from && new URL(from).host !== new URL(request.url).host) return out({ error: 'origin' }, 403)
  if (+(request.headers.get('content-length') ?? 0) > 1_600_000) return out({ error: 'size' }, 413)
  let b; try { b = await request.json() } catch { return out({ error: 'json' }, 400) }
  if (!ready) { await db.batch(SQL.map((s) => db.prepare(s))); ready = true }
  const now = Date.now(), q = (s, ...a) => db.prepare(s).bind(...a), what = (params.path ?? []).join('/')
  // so many times in so many seconds, per key
  const many = async (k, max, sec) => { const r = await q('INSERT INTO lim(k,c,t) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET c=CASE WHEN t<?3 THEN 1 ELSE c+1 END,t=CASE WHEN t<?3 THEN ?2 ELSE t END RETURNING c', k, now, now - sec * 1000).first(); return r.c > max }
  const ip = request.headers.get('cf-connecting-ip') ?? '', who = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('stratus' + ip)))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('')
  try {
    if (what === 'hello') {
      const name = nick(b.name); if (name.length < 2) return out({ error: 'name' }, 400)
      if (await many('h' + who, 20, 3600)) return out({ error: 'slow' }, 429)
      const id = rnd(8), key = rnd(24); await q(`INSERT INTO p(id,key,name,seen,st) VALUES(?,?,?,?,'menu')`, id, key, name, now).run(); return out({ id, key, name })
    }
    if (what === 'tex/list') return out({ tex: (await q('SELECT n,t,name,about,size,parts FROM tex WHERE open=1 ORDER BY n DESC LIMIT 50').all()).results })
    if (what === 'tex/get') { const r = await q('SELECT texd.d FROM texd JOIN tex ON tex.n=texd.n WHERE texd.n=? AND texd.i=? AND tex.open=1', b.n | 0, b.i | 0).first(); return r ? out(r) : out({ error: 'gone' }, 404) }
    if (what.startsWith('admin/')) {
      if (!env.STRATUS_ADMIN) return out({ error: 'setup' }, 503)
      const bad = await q('SELECT c,t FROM lim WHERE k=?', 'a' + who).first(); if (bad && bad.c >= 8 && bad.t > now - 3600_000) return out({ error: 'slow' }, 429)
      if (!same(str(b.pass, 200), env.STRATUS_ADMIN)) { await many('a' + who, 8, 3600); return out({ error: 'password' }, 403) }
      const a = what.slice(6)
      if (a === 'state') return out({ films: (await q('SELECT n,t,ver,about,size FROM film ORDER BY n DESC LIMIT 200').all()).results, tex: (await q('SELECT n,t,name,about,size,open FROM tex ORDER BY n DESC LIMIT 50').all()).results, people: (await q('SELECT COUNT(*) c FROM p').first()).c, online: (await q('SELECT COUNT(*) c FROM p WHERE seen>?', now - HERE).first()).c })
      if (a === 'film') return out(await q('SELECT n,t,ver,about,d FROM film WHERE n=?', b.n | 0).first() ?? {})
      if (a === 'film/del') { await q('DELETE FROM film WHERE n=?', b.n | 0).run(); return out({}) }
      if (a === 'tex/new') { const r = await q('INSERT INTO tex(t,name,about,size,parts) VALUES(?,?,?,?,?) RETURNING n', now, nick(b.name) || 'Textures', str(b.about, 200), Math.min(b.size | 0, 3e7), Math.min(b.parts | 0, 40)).first(); return out(r) }
      if (a === 'tex/part') { if (typeof b.d !== 'string' || b.d.length > 1_200_000 || !(b.i >= 0 && b.i < 40)) return out({ error: 'size' }, 413); await q('INSERT OR REPLACE INTO texd(n,i,d) VALUES(?,?,?)', b.n | 0, b.i | 0, b.d).run(); return out({}) }
      if (a === 'tex/open') { await q('UPDATE tex SET open=? WHERE n=?', b.open ? 1 : 0, b.n | 0).run(); return out({}) }
      if (a === 'tex/del') { await db.batch([q('DELETE FROM texd WHERE n=?', b.n | 0), q('DELETE FROM tex WHERE n=?', b.n | 0)]); return out({}) }
      return out({ error: 'what' }, 404)
    }
    const me = await q('SELECT * FROM p WHERE id=?', str(b.id, 40)).first(); if (!me || !same(str(b.key, 80), me.key)) return out({ error: 'login' }, 401)
    if (what === 'beat') {
      // still here; what came for me since last time; who else is here
      const st = ['menu', 'lobby', 'queue', 'fight'].includes(b.st) ? b.st : 'menu'
      if (now - me.seen > 8000 || me.st !== st) await q('UPDATE p SET seen=?,st=? WHERE id=?', now, st, me.id).run()
      if (Math.random() < 0.01) await db.batch([q('DELETE FROM m WHERE t<?', now - 120_000), q('DELETE FROM lim WHERE t<?', now - 86_400_000), q('DELETE FROM fp WHERE f IN (SELECT id FROM fight WHERE t<?)', now - 172_800_000), q('DELETE FROM fight WHERE t<?', now - 172_800_000)])
      if (me.q) await pair(q, db, me.q, now)
      const r = { now, mail: (await q('SELECT n,a,k,d FROM m WHERE b=? AND n>? ORDER BY n LIMIT 60', me.id, b.last | 0).all()).results, q: (await q('SELECT q FROM p WHERE id=?', me.id).first()).q }
      if (b.list) { r.on = (await q('SELECT p.id,name,st,IFNULL(v,0) v FROM p LEFT JOIN inf ON inf.id=p.id WHERE seen>? AND p.id<>? ORDER BY name COLLATE NOCASE LIMIT 200', now - HERE, me.id).all()).results
        r.friends = (await q(`SELECT p.id,p.name,CASE WHEN p.seen>?1 THEN p.st ELSE '' END st,f.ok,f.a=?2 mine FROM f JOIN p ON p.id=CASE WHEN f.a=?2 THEN f.b ELSE f.a END WHERE f.a=?2 OR f.b=?2`, now - HERE, me.id).all()).results; r.wait = (await q(`SELECT COUNT(*) c FROM p WHERE q<>'' AND seen>?`, now - HERE).first()).c }
      return out(r)
    }
    if (what === 'name') { const name = nick(b.name); if (name.length < 2) return out({ error: 'name' }, 400); await q('UPDATE p SET name=? WHERE id=?', name, me.id).run(); return out({ name }) }
    if (what === 'bye') { await q(`UPDATE p SET seen=0,q='' WHERE id=?`, me.id).run(); return out({}) }
    if (what === 'queue') { const m = MODES.includes(b.mode) ? b.mode : ''; await q('UPDATE p SET q=?,qt=?,seen=? WHERE id=?', m, now, now, me.id).run(); return out({ q: m }) }
    if (what === 'friend') {
      const to = str(b.to, 40); if (to === me.id) return out({ error: 'self' }, 400); if (await many('f' + me.id, 40, 3600)) return out({ error: 'slow' }, 429)
      if (b.no) { await q('DELETE FROM f WHERE (a=?1 AND b=?2) OR (a=?2 AND b=?1)', me.id, to).run(); return out({}) }
      if (!await q('SELECT id FROM p WHERE id=?', to).first()) return out({ error: 'gone' }, 404)
      const asked = await q('UPDATE f SET ok=1 WHERE a=? AND b=?', to, me.id).run(); if (!asked.meta.changes) await q('INSERT OR IGNORE INTO f(a,b,ok) VALUES(?,?,0)', me.id, to).run(); return out({})
    }
    if (what === 'mail') {   // invite, answer, leave, and the first contact of two browsers (sig)
      const k = str(b.k, 8), d = JSON.stringify(b.d ?? null); if (!['invite', 'yes', 'no', 'leave', 'sig'].includes(k) || d.length > 20_000) return out({ error: 'mail' }, 400)
      if (await many('m' + me.id, 240, 60)) return out({ error: 'slow' }, 429); await q('INSERT INTO m(a,b,k,d,t) VALUES(?,?,?,?,?)', me.id, str(b.to, 40), k, d, now).run(); return out({})
    }
    // ---- infamy. The host opens a fight, everybody who is really in it joins with his own key, and at the end everybody says who won
    if (what === 'fight') {
      const seats = Array.isArray(b.seats) && b.seats.length === 4 ? b.seats.map((x) => str(x, 40) || null) : null, ids = seats?.filter(Boolean) ?? []; if (!ids.includes(me.id) || new Set(ids).size !== ids.length) return out({ error: 'seats' }, 400)
      if (await many('g' + me.id, 60, 3600)) return out({ error: 'slow' }, 429)
      const f = rnd(8), k = [ids.filter((x) => seats.indexOf(x) < 2).sort().join(), ids.filter((x) => seats.indexOf(x) > 1).sort().join()].sort().join('|')
      await db.batch([q('INSERT INTO fight(id,t,host,seats,k) VALUES(?,?,?,?,?)', f, now, me.id, JSON.stringify(seats), k), q('INSERT INTO fp(f,p,s) VALUES(?,?,?)', f, me.id, seats.indexOf(me.id))]); return out({ f })
    }
    if (what === 'fight/join') {
      const f = await q('SELECT * FROM fight WHERE id=? AND done=0 AND t>?', str(b.f, 20), now - 60_000).first(), i = f ? JSON.parse(f.seats).indexOf(me.id) : -1; if (i < 0) return out({ error: 'gone' }, 404)
      await q('INSERT OR IGNORE INTO fp(f,p,s) VALUES(?,?,?)', f.id, me.id, i).run(); return out({})
    }
    if (what === 'fight/end') {
      const f = await q('SELECT * FROM fight WHERE id=?', str(b.f, 20)).first(), w = [0, 1, 2, 9].includes(b.w) ? b.w : 2; if (!f || now - f.t < MIN) return out({ error: 'gone' }, 404)
      if (!f.done) { await db.batch([q('UPDATE fp SET w=? WHERE f=? AND p=? AND w=-1', w, f.id, me.id), q('UPDATE fight SET e=? WHERE id=? AND e=0', now, f.id)]); await settle(q, db, f, now) }
      const g = await q('SELECT g FROM fp WHERE f=? AND p=?', f.id, me.id).first(); return out({ done: (await q('SELECT done FROM fight WHERE id=?', f.id).first()).done, g: g?.g ?? 0 })
    }
    if (what === 'top') {
      for (const f of (await q('SELECT * FROM fight WHERE done=0 AND e>0 AND e<? LIMIT 5', now - LATE).all()).results) await settle(q, db, f, now)
      const mine = await q('SELECT v,best,w,l FROM inf WHERE id=?', me.id).first() ?? { v: 0, best: 0, w: 0, l: 0 }
      return out({ top: (await q('SELECT p.name,p.id=?1 me,v,w,l FROM inf JOIN p ON p.id=inf.id WHERE v>0 ORDER BY v DESC,w DESC LIMIT 100', me.id).all()).results, mine: { ...mine, place: mine.v ? (await q('SELECT COUNT(*) c FROM inf WHERE v>?', mine.v).first()).c + 1 : 0 } })
    }
    if (what === 'film') {   // only when the player has switched it on
      const d = JSON.stringify(b.film ?? null); if (d.length < 200 || d.length > 1_500_000) return out({ error: 'size' }, 413); if (await many('u' + me.id, 30, 86400)) return out({ error: 'slow' }, 429)
      if ((await q('SELECT SUM(size) s FROM film').first()).s > 3e8) return out({ error: 'full' }, 507)
      await q('INSERT INTO film(t,ver,about,size,d) VALUES(?,?,?,?,?)', now, str(b.ver, 40), str(b.about, 200), d.length, d).run(); return out({})
    }
    return out({ error: 'what' }, 404)
  } catch (e) { return out({ error: 'server', why: str(String(e?.message ?? e), 120) }, 500) }
}
// Beaten by players: 10% of your infamy is gone. Winners: 100 and 10% of what the losers have on average. Against bots only: 25 for a win, ten times a day, nothing to lose.
const MIN = 20000, LATE = 90000, WIN = 100, SHARE = 0.1, BOT = 25, BOTS = 10, SAME = 5
async function settle(q, db, f, now) {
  const P = (await q('SELECT fp.p,s,fp.w w,IFNULL(v,0) v FROM fp LEFT JOIN inf ON inf.id=fp.p WHERE f=?', f.id).all()).results, said = P.filter((x) => x.w >= 0), e = f.e || now
  if (!said.length || (said.length < P.length && now - e < LATE)) return
  if (!(await q('UPDATE fight SET done=1 WHERE id=? AND done=0', f.id).run()).meta.changes) return   // only one of us counts it
  const votes = {}; for (const x of said) votes[x.w] = (votes[x.w] ?? 0) + 1; const [a, b] = Object.entries(votes).sort((x, y) => y[1] - x[1]); if (b && a[1] === b[1]) return   // they say different things: it does not count
  const w = +a[0], real = new Set(P.map((x) => x.s >> 1)).size === 2, S = [], day = now - 86_400_000
  const give = (x, d, won) => { const g = Math.max(-x.v, Math.round(d)); S.push(q('INSERT INTO inf(id,v,best,w,l) VALUES(?1,MAX(0,?2),MAX(0,?2),?3,?4) ON CONFLICT(id) DO UPDATE SET v=MAX(0,v+?2),best=MAX(best,v+?2),w=w+?3,l=l+?4', x.p, g, won ? 1 : 0, won ? 0 : 1), q('UPDATE fp SET g=? WHERE f=? AND p=?', g, f.id, x.p)) }
  if (w === 9) { const h = P.find((x) => x.p === f.host); if (h && real) give(h, -h.v * SHARE, false) }
  else if (w < 2) {
    const won = P.filter((x) => x.s >> 1 === w && x.w === w), lost = P.filter((x) => x.s >> 1 !== w)
    if (real) { if ((await q('SELECT COUNT(*) c FROM fight WHERE k=? AND t>? AND done=1', f.k, day).first()).c > SAME) return; const pot = lost.reduce((n, x) => n + x.v, 0) / lost.length * SHARE; for (const x of won) give(x, WIN + pot, true); for (const x of lost) give(x, -x.v * SHARE, false) }
    else for (const x of won) if ((await q('SELECT COUNT(*) c FROM fp JOIN fight ON fight.id=fp.f WHERE fp.p=? AND g=? AND fight.t>?', x.p, BOT, day).first()).c < BOTS) give(x, BOT, true)
  }
  if (S.length) await db.batch(S)
}
// Four together at once; when somebody has waited 20 s, whoever is there, and bots take the empty places. Alone too: then it is a fight with three bots.
async function pair(q, db, mode, now) {
  const l = (await q('SELECT id,name,qt FROM p WHERE q=? AND seen>? ORDER BY qt LIMIT 4', mode, now - HERE).all()).results; if (!l.length || (l.length < 4 && now - l[0].qt < WAIT)) return
  const got = []; for (const p of l) if ((await q(`UPDATE p SET q='' WHERE id=? AND q=?`, p.id, mode).run()).meta.changes) got.push({ id: p.id, name: p.name }); if (!got.length) return
  // coop: blue fills first. duel: one on each side in turn
  const seat = mode === 'coop' ? [0, 1, 2, 3] : [0, 2, 1, 3], d = JSON.stringify({ lob: rnd(6), mode, host: got[0].id, seats: got.map((p, i) => ({ ...p, at: seat[i] })) })
  await db.batch(got.map((p) => q(`INSERT INTO m(a,b,k,d,t) VALUES('',?,'match',?,?)`, p.id, d, now)))
}
