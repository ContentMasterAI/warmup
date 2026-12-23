// contentmaster.ai matching server. It pairs members and keeps the reply record.
// It never sends mail, never reads mail and never receives a password or letter text.
const HOUR = 3600e3, DAY = 24 * HOUR;
export const RULES = {
  replyHours: 48, repeatDays: 14, strikes: 3, strikeDays: 30, pauseDays: 7,
  startLevel: 2, maxLevel: 20, freshHours: 26, bootstrapBelow: 10,
  joinsPerIpDay: 10, mailboxesPerDomain: 5, newPerCall: 4, reportsPerCall: 10,
};
const FREEMAIL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'fastmail.com', 'zoho.com', 'zohomail.com', 'gmx.com', 'gmx.net', 'proton.me', 'protonmail.com', 'outlook.com', 'hotmail.com', 'live.com']);
// Paths the previous server at this address still answers.
const LEGACY = /^\/(downloads|uploads|statics|app)\/|^\/(player|upload_assets)\.html$/;

class Bad extends Error { constructor(code, status, message) { super(message); this.code = code; this.status = status; } }
const json = (data, status = 200) => new Response(JSON.stringify(data, null, 1), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const today = now => new Date(now).toISOString().slice(0, 10);
const domainOf = email => email.split('@')[1];

export function canonical(email) {
  let [user, domain] = email.toLowerCase().split('@');
  user = user.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') user = user.replaceAll('.', '');
  return `${user}@${domain}`;
}

// Profile text is shown to other people's agents, so it is kept to short plain labels.
function label(value, field, max) {
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  if (!text || text.length > max) throw new Bad('bad_' + field, 400, `${field} must be 1 to ${max} characters.`);
  if (!/^[\p{L}\p{M}\p{N} ,.&'()\/+-]+$/u.test(text) || /www\.|https?|\.\w{2,}\//i.test(text)) throw new Bad('bad_' + field, 400, `${field} may contain letters, digits, spaces and , . & ' ( ) / + - only, and no links.`);
  return text;
}

async function provider(domain) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw new Bad('bad_domain', 400, 'That is not a mail domain.');
  const r = await fetch(`https://cloudflare-dns.com/dns-query?type=MX&name=${encodeURIComponent(domain)}`, { headers: { accept: 'application/dns-json' } });
  const mx = ((await r.json()).Answer || []).filter(x => x.type === 15).map(x => x.data.toLowerCase()).join(' ');
  if (!mx) throw new Bad('no_mail', 400, `${domain} has no mail server (MX record).`);
  for (const [name, re] of [['google', /google(mail)?\.com/], ['microsoft', /outlook\.com|hotmail/], ['yahoo', /yahoodns/], ['icloud', /icloud\.com/], ['zoho', /zoho/], ['fastmail', /messagingengine/]]) if (re.test(mx)) return name;
  return 'other';
}

async function body(req) {
  const text = await req.text();
  if (text.length > 20000) throw new Bad('too_large', 413, 'Request is too large.');
  let v; try { v = JSON.parse(text || '{}'); } catch { throw new Bad('bad_json', 400, 'Body must be JSON.'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Bad('bad_json', 400, 'Body must be a JSON object.');
  return v;
}

async function member(req, db) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const m = token && await db.prepare('SELECT * FROM members WHERE token_hash=?').bind(await sha(token)).first();
  if (!m) throw new Bad('not_a_member', 401, 'Unknown token. The mailbox left the network, was removed, or never joined.');
  return m;
}

async function join(req, db, now) {
  const p = await body(req);
  if (p.consent !== true) throw new Bad('consent', 400, 'Set consent to true once the owner has agreed to share this profile with matched members and to answer every letter.');
  const email = String(p.email || '').trim().toLowerCase();
  if (email.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) throw new Bad('bad_email', 400, 'email is not valid.');
  const name = label(p.name, 'name', 60), industry = label(p.industry, 'industry', 60);
  if (!Array.isArray(p.topics) || !p.topics.length || p.topics.length > 8) throw new Bad('bad_topics', 400, 'topics must be a list of 1 to 8 short labels.');
  const topics = p.topics.map(t => label(t, 'topics', 40));
  const languages = Array.isArray(p.languages) ? p.languages : ['en'];
  if (!languages.length || languages.length > 4 || languages.some(l => !/^[a-z]{2}$/.test(l))) throw new Bad('bad_languages', 400, 'languages must be 1 to 4 two-letter codes such as "en".');
  const max = p.max_per_day === undefined ? RULES.maxLevel : p.max_per_day;
  if (!Number.isInteger(max) || max < 2 || max > RULES.maxLevel) throw new Bad('bad_max', 400, `max_per_day must be 2 to ${RULES.maxLevel}.`);

  const day = today(now), ip = await sha(day + (req.headers.get('cf-connecting-ip') || 'local'));
  const r = await db.prepare('INSERT INTO rate(key,n,day) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 RETURNING n').bind(ip, day).first();
  if (r.n > RULES.joinsPerIpDay) throw new Bad('slow_down', 429, 'Too many joins from this address today.');

  const key = await sha(canonical(email)), domain = domainOf(email);
  const block = await db.prepare('SELECT until FROM blocked WHERE email_key=? AND until>?').bind(key, now).first();
  if (block) throw new Bad('blocked', 403, `This mailbox cannot join before ${today(block.until)} because letters to it went unanswered.`);
  const old = await db.prepare('SELECT id,status,last_checkin FROM members WHERE email_key=?').bind(key).first();
  if (old && old.status !== 'pending' && old.last_checkin > now - 14 * DAY) throw new Bad('already_member', 409, 'This mailbox is already a member. Use the token saved on the computer that joined. A lost token frees up after 14 days without a check-in.');
  if (!FREEMAIL.has(domain)) {
    const n = await db.prepare("SELECT COUNT(*) n FROM members WHERE email LIKE ? ESCAPE '\\' AND email_key<>?").bind('%@' + domain.replace(/[%_\\]/g, '\\$&'), key).first();
    if (n.n >= RULES.mailboxesPerDomain) throw new Bad('domain_full', 403, `A domain can have ${RULES.mailboxesPerDomain} mailboxes in the network.`);
  }
  const prov = await provider(domain), token = 'cm_' + rand(32);
  const st = [];
  if (old) st.push(...forget(db, old.id));
  st.push(db.prepare('INSERT INTO members(email,email_key,name,industry,topics,languages,provider,token_hash,status,created_at,level,max_level,rnd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(email, key, name, industry, JSON.stringify(topics), JSON.stringify(languages), prov, await sha(token), 'pending', now, RULES.startLevel, max, Math.random()));
  await db.batch(st);
  return json({ token, status: 'pending', provider: prov, next: 'Check in. The mailbox becomes active after it receives its first letter from another member.' });
}

const forget = (db, id) => [
  db.prepare('DELETE FROM letters WHERE from_id=? OR to_id=?').bind(id, id),
  db.prepare('DELETE FROM matches WHERE a=? OR b=?').bind(id, id),
  db.prepare('DELETE FROM strikes WHERE member_id=?').bind(id),
  db.prepare('DELETE FROM flags WHERE by_id=? OR against_id=?').bind(id, id),
  db.prepare('DELETE FROM members WHERE id=?').bind(id),
];

// Close matches whose 48 hours ran out. `rows` are open matches with due < now.
export async function settle(db, rows, now) {
  for (const m of rows) {
    if (m.seq === 0) { await db.prepare("UPDATE matches SET status='not_started' WHERE id=? AND status='open'").bind(m.id).run(); continue; }
    if (m.seq >= m.len) { await db.prepare("UPDATE matches SET status='done' WHERE id=? AND status='open'").bind(m.id).run(); continue; }
    const l = await db.prepare('SELECT * FROM letters WHERE match_id=? AND seq=?').bind(m.id, m.seq).first();
    if (!l) continue; // the member was removed earlier in this loop
    const who = await db.prepare('SELECT * FROM members WHERE id=?').bind(l.to_id).first();
    // Seen and unanswered, or never came back: the receiver broke the rule.
    // Checked in but could not find the letter: a delivery problem, nobody's fault.
    const fault = l.seen_at || !who || who.last_checkin < l.sent_at;
    const done = await db.prepare("UPDATE matches SET status=? WHERE id=? AND status='open'").bind(fault ? 'no_reply' : 'not_delivered', m.id).run();
    if (!done.meta.changes) continue;
    await db.prepare('UPDATE members SET credit=MIN(credit+1,5) WHERE id=?').bind(l.from_id).run();
    if (!fault || !who || who.status !== 'active') continue;
    await db.prepare('INSERT OR IGNORE INTO strikes VALUES(?,?,?)').bind(who.id, m.id, now).run();
    const n = await db.prepare('SELECT COUNT(*) n FROM strikes WHERE member_id=? AND at>?').bind(who.id, Math.max(who.strikes_from, now - RULES.strikeDays * DAY)).first();
    if (n.n >= RULES.strikes) await penalise(db, who, now);
  }
}

// First time: a pause. Second time: removed, and the address cannot rejoin.
async function penalise(db, who, now) {
  if (who.pauses >= 1) await db.batch([...forget(db, who.id), db.prepare('INSERT OR REPLACE INTO blocked VALUES(?,?)').bind(who.email_key, now + 36500 * DAY)]);
  else await db.prepare("UPDATE members SET status='paused', pauses=pauses+1, paused_until=?, strikes_from=? WHERE id=?").bind(now + RULES.pauseDays * DAY, now, who.id).run();
}

const openMatches = async (db, id) => (await db.prepare(`SELECT m.*, l.mid_hash, l.sent_at, l.seen_at, l.from_id,
   p.name, p.email, p.industry, p.topics, p.languages FROM matches m
   LEFT JOIN letters l ON l.match_id=m.id AND l.seq=m.seq
   JOIN members p ON p.id = CASE WHEN m.a=?1 THEN m.b ELSE m.a END
   WHERE m.status='open' AND (m.a=?1 OR m.b=?1) ORDER BY m.created_at`).bind(id).all()).results;
const writer = (m, seq) => seq % 2 ? m.a : m.b;

async function applyReports(db, me, reports, now) {
  const out = [];
  let open = await openMatches(db, me.id);
  for (const r of reports) {
    const m = r && open.find(x => x.id === r.match);
    const mid = r && typeof r.message_id === 'string' && /^<[^<>\s]{3,300}>$/.test(r.message_id) ? r.message_id : null;
    const no = why => out.push({ match: r && r.match, seq: r && r.seq, ok: false, why });
    if (!m) { no('match is closed or unknown'); continue; }
    if (!mid) { no('message_id must be the full Message-ID header, with < and >'); continue; }
    const hash = await sha(mid);
    if (r.kind === 'sent') {
      const seq = m.seq + 1;
      if (r.seq === m.seq && m.from_id === me.id && hash === m.mid_hash) { out.push({ match: m.id, seq: r.seq, ok: true, repeated: true }); continue; }
      if (r.seq !== seq || seq > m.len || writer(m, seq) !== me.id) { no('it is not your turn for that letter'); continue; }
      if (seq > 1 && !m.seen_at) { no('report the letter you received first'); continue; }
      const other = m.a === me.id ? m.b : m.a;
      await db.batch([
        db.prepare('INSERT OR IGNORE INTO letters(match_id,seq,from_id,to_id,mid_hash,sent_at) VALUES(?,?,?,?,?,?)').bind(m.id, seq, me.id, other, hash, now),
        db.prepare('UPDATE matches SET seq=?, due=? WHERE id=? AND seq=?').bind(seq, now + RULES.replyHours * HOUR, m.id, seq - 1),
      ]);
      Object.assign(m, { seq, mid_hash: hash, sent_at: now, seen_at: null, from_id: me.id });
      out.push({ match: m.id, seq, ok: true });
    } else if (r.kind === 'received') {
      if (r.seq !== m.seq || m.from_id === me.id) { no('no such letter is waiting for you'); continue; }
      if (hash !== m.mid_hash) { no('that Message-ID is not the one the sender reported'); continue; }
      const st = [db.prepare('UPDATE letters SET seen_at=?, folder=? WHERE match_id=? AND seq=? AND seen_at IS NULL').bind(now, ['spam', 'promotions'].includes(r.folder) ? r.folder : 'inbox', m.id, m.seq)];
      if (m.seq >= m.len) st.push(db.prepare("UPDATE matches SET status='done' WHERE id=?").bind(m.id));
      // Knowing the Message-ID proves this member can read the mailbox it registered.
      if (me.status === 'pending') { st.push(db.prepare("UPDATE members SET status='active' WHERE id=?").bind(me.id)); me.status = 'active'; }
      await db.batch(st);
      m.seen_at = now;
      if (m.seq >= m.len) open = open.filter(x => x !== m);
      out.push({ match: m.id, seq: r.seq, ok: true });
    } else no('kind must be "sent" or "received"');
  }
  return out;
}

async function raiseLevel(db, me, now) {
  const day = today(now);
  if (me.level_day === day || me.status !== 'active') return;
  if (me.level_day) {
    const s = await db.prepare(`SELECT
      (SELECT COALESCE(MAX(n),0) FROM (SELECT COUNT(*) n FROM letters WHERE from_id=?1 AND sent_at>?2 GROUP BY sent_at/86400000)) best,
      (SELECT COUNT(*) FROM strikes WHERE member_id=?1 AND at>?2) strikes`).bind(me.id, now - 3 * DAY).first();
    const f = (await db.prepare('SELECT folder FROM letters WHERE from_id=? AND seen_at IS NOT NULL ORDER BY sent_at DESC LIMIT 20').bind(me.id).all()).results;
    const spam = f.length >= 5 ? f.filter(x => x.folder === 'spam').length / f.length : 0;
    // Grow by one a day, never far ahead of what was really sent, and hold when letters land in spam.
    if (!s.strikes && spam <= 0.3) me.level = Math.min(me.max_level, me.level + 1, Math.max(RULES.startLevel, s.best + 2));
  }
  me.level_day = day;
  await db.prepare('UPDATE members SET level=?, level_day=? WHERE id=?').bind(me.level, day, me.id).run();
}

const LOAD = "(SELECT COALESCE(SUM(len)/2,0) FROM matches WHERE day=?1 AND (a=m.id OR b=m.id))";
async function pair(db, me, now) {
  const day = today(now);
  if (me.status === 'paused') return;
  const load = (await db.prepare(`SELECT ${LOAD} n, (SELECT COUNT(*) FROM matches WHERE status='open' AND (a=m.id OR b=m.id)) o,
    (SELECT COALESCE(SUM(len)/2,0) FROM matches WHERE day=?1 AND a=m.id) started,
    (SELECT COUNT(*) FROM matches WHERE status='open' AND seq=0 AND a=m.id AND day<>?1) unwritten FROM members m WHERE id=?2`).bind(day, me.id).first());
  // Openings use at most half of the day's pace, so everyone also receives letters to answer.
  // Openings left unwritten from an earlier day block new ones.
  const base = Math.max(0, Math.min(me.level - load.n, Math.ceil(me.level / 2) - load.started));
  let room = load.unwritten ? 0 : Math.min(base + me.credit, me.max_level - load.n);
  if (me.status === 'pending') room = load.o ? 0 : 1;
  if (room <= 0) return;
  const few = (await db.prepare("SELECT COUNT(*) n FROM (SELECT 1 FROM members WHERE status='active' LIMIT ?)").bind(RULES.bootstrapBelow).first()).n < RULES.bootstrapBelow;
  const cols = `SELECT m.*, ${LOAD} load, (SELECT COUNT(*) FROM matches WHERE status='open' AND (a=m.id OR b=m.id)) opened FROM members m
    WHERE m.status=?2 AND m.last_checkin>?3 AND m.id<>?4
    AND NOT EXISTS (SELECT 1 FROM matches x WHERE x.created_at>?5 AND ((x.a=?4 AND x.b=m.id) OR (x.b=?4 AND x.a=m.id)))`;
  const pick = async status => {
    const base = [day, status, now - RULES.freshHours * HOUR, me.id, now - RULES.repeatDays * DAY], pivot = Math.random();
    const hi = (await db.prepare(`${cols} AND m.rnd>=?6 ORDER BY m.rnd LIMIT 40`).bind(...base, pivot).all()).results;
    return hi.length >= 40 ? hi : hi.concat((await db.prepare(`${cols} AND m.rnd<?6 ORDER BY m.rnd LIMIT 40`).bind(...base, pivot).all()).results);
  };
  let pool = (await pick('active')).filter(c => c.level - c.load > 0);
  // While the network is tiny, two newcomers may verify each other.
  if (few) pool = pool.concat((await pick('pending')).filter(c => !c.opened));
  const mine = { t: new Set(JSON.parse(me.topics).map(x => x.toLowerCase())), l: new Set(JSON.parse(me.languages)), d: domainOf(me.email) };
  pool = pool.filter(c => (domainOf(c.email) !== mine.d || FREEMAIL.has(mine.d)) && JSON.parse(c.languages).some(l => mine.l.has(l)));
  const score = c => Math.random() + (c.level - c.load) / c.level + JSON.parse(c.topics).filter(t => mine.t.has(t.toLowerCase())).length + (c.industry.toLowerCase() === me.industry.toLowerCase() ? .5 : 0) + (c.provider !== me.provider ? 1 : 0) + (c.status === 'active' ? 2 : 0);
  pool = pool.map(c => [score(c), c]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
  const st = [], before = room;
  for (const c of pool) {
    if (room <= 0 || st.length >= RULES.newPerCall) break;
    const newbie = me.status === 'pending' || c.status === 'pending';
    const long = !newbie && room >= 2 && c.level - c.load >= 2 && Math.random() < .5;
    st.push(db.prepare("INSERT INTO matches(id,a,b,created_at,day,len,due,status) VALUES(?,?,?,?,?,?,?,'open')").bind(rand(8), me.id, c.id, now, day, long ? 4 : 2, now + RULES.replyHours * HOUR));
    room -= long ? 2 : 1;
  }
  if (!st.length) return;
  const over = before - room - base;
  if (me.status === 'active' && over > 0) st.push(db.prepare('UPDATE members SET credit=MAX(0,credit-?) WHERE id=?').bind(over, me.id));
  await db.batch(st);
}

async function checkin(req, db, now) {
  let me = await member(req, db), p = await body(req);
  const reports = Array.isArray(p.reports) ? p.reports.slice(0, RULES.reportsPerCall) : [];
  if (me.status === 'paused' && me.paused_until < now) { me.status = 'active'; await db.prepare("UPDATE members SET status='active' WHERE id=?").bind(me.id).run(); }
  const results = await applyReports(db, me, reports, now);
  await settle(db, (await db.prepare("SELECT * FROM matches WHERE status='open' AND due<? AND (a=? OR b=?) LIMIT 3").bind(now, me.id, me.id).all()).results, now);
  me = await member(req, db); // settling may have paused or removed this member
  await raiseLevel(db, me, now);
  if (p.match !== false) await pair(db, me, now);
  // Stored last, so settle() above still sees when this member was away.
  await db.prepare('UPDATE members SET last_checkin=?, rnd=? WHERE id=?').bind(now, Math.random(), me.id).run();
  const mine = new Set(JSON.parse(me.languages)), write = [], watch = [];
  for (const m of await openMatches(db, me.id)) {
    const partner = { name: m.name, email: m.email, industry: m.industry, topics: JSON.parse(m.topics), language: JSON.parse(m.languages).find(l => mine.has(l)) || 'en' };
    const next = m.seq + 1, base = { match: m.id, partner };
    if (m.seq && m.from_id !== me.id && !m.seen_at) watch.push({ ...base, seq: m.seq, message_id_sha256: m.mid_hash, sent_at: m.sent_at, reply_expected: m.seq < m.len, reply_by: m.due });
    else if (next <= m.len && writer(m, next) === me.id) write.push({ ...base, seq: next, last: next === m.len, by: m.due });
  }
  return json({ status: me.status, letters_per_day: me.level, reports: results, write, watch, ...(me.status === 'paused' ? { paused_until: me.paused_until } : {}) });
}

async function whoami(req, db, now) {
  const me = await member(req, db);
  const s = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM letters WHERE from_id=?1) sent, (SELECT COUNT(*) FROM letters WHERE to_id=?1 AND seen_at IS NOT NULL) received,
    (SELECT COUNT(*) FROM letters WHERE from_id=?1 AND folder='inbox') landed_in_inbox, (SELECT COUNT(*) FROM letters WHERE from_id=?1 AND folder='spam') landed_in_spam,
    (SELECT COUNT(*) FROM letters WHERE from_id=?1 AND folder='promotions') landed_in_promotions,
    (SELECT COUNT(*) FROM strikes WHERE member_id=?1 AND at>?2) unanswered_30_days`).bind(me.id, Math.max(me.strikes_from, now - RULES.strikeDays * DAY)).first();
  return json({ email: me.email, name: me.name, industry: me.industry, topics: JSON.parse(me.topics), languages: JSON.parse(me.languages), status: me.status, letters_per_day: me.level, max_per_day: me.max_level, joined: today(me.created_at), ...s });
}

async function leave(req, db, now) {
  const me = await member(req, db);
  const n = await db.prepare('SELECT COUNT(*) n FROM strikes WHERE member_id=? AND at>?').bind(me.id, now - RULES.strikeDays * DAY).first();
  const st = forget(db, me.id);
  // Leaving does not wipe a record of unanswered letters: wait 30 days to rejoin.
  if (n.n || me.pauses) st.push(db.prepare('INSERT OR REPLACE INTO blocked VALUES(?,?)').bind(me.email_key, now + RULES.strikeDays * DAY));
  await db.batch(st);
  return json({ left: true, deleted: 'Profile, matches and letter records are deleted.' });
}

async function flag(req, db, now) {
  const me = await member(req, db), p = await body(req);
  if (!['sales_pitch', 'unsafe', 'abuse'].includes(p.reason)) throw new Bad('bad_reason', 400, 'reason must be sales_pitch, unsafe or abuse.');
  const m = await db.prepare('SELECT * FROM matches WHERE id=? AND (a=? OR b=?)').bind(String(p.match), me.id, me.id).first();
  const got = m && await db.prepare('SELECT 1 FROM letters WHERE match_id=? AND to_id=? AND seen_at IS NOT NULL').bind(m.id, me.id).first();
  if (!got) throw new Bad('no_match', 404, 'You can report a match after you received a letter in it.');
  const against = m.a === me.id ? m.b : m.a;
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO flags VALUES(?,?,?,?,?)').bind(m.id, me.id, against, p.reason, now),
    db.prepare("UPDATE matches SET status='flagged' WHERE id=? AND status='open'").bind(m.id),
  ]);
  const who = await db.prepare('SELECT * FROM members WHERE id=?').bind(against).first();
  const n = who && await db.prepare('SELECT COUNT(DISTINCT by_id) n FROM flags WHERE against_id=? AND at>?').bind(against, Math.max(who.strikes_from, now - RULES.strikeDays * DAY)).first();
  if (who && who.status === 'active' && n.n >= 3) await penalise(db, who, now);
  return json({ reported: true, reply_needed: false });
}

export async function housekeeping(db, now) {
  await settle(db, (await db.prepare("SELECT * FROM matches WHERE status='open' AND due<? ORDER BY due LIMIT 5").bind(now).all()).results, now);
  const idle = (await db.prepare("SELECT id FROM members WHERE (status='pending' AND MAX(created_at,last_checkin)<?) OR (status<>'pending' AND last_checkin<?) LIMIT 2").bind(now - 14 * DAY, now - 60 * DAY).all()).results;
  const s = await db.prepare(`SELECT (SELECT COUNT(*) FROM members WHERE status='active' AND last_checkin>?1) active,
    (SELECT COUNT(*) FROM letters WHERE sent_at>?2) letters_7d,
    (SELECT COUNT(*) FROM matches WHERE created_at>?2 AND status IN ('done')) answered, (SELECT COUNT(*) FROM matches WHERE created_at>?2 AND status IN ('no_reply')) unanswered`).bind(now - 2 * DAY, now - 7 * DAY).first();
  await db.batch([
    ...idle.flatMap(m => forget(db, m.id)),
    db.prepare('DELETE FROM letters WHERE sent_at<?').bind(now - 45 * DAY),
    db.prepare("DELETE FROM matches WHERE created_at<? AND status<>'open'").bind(now - 45 * DAY),
    db.prepare('DELETE FROM strikes WHERE at<?').bind(now - 45 * DAY),
    db.prepare('DELETE FROM flags WHERE at<?').bind(now - 45 * DAY),
    db.prepare('DELETE FROM blocked WHERE until<?').bind(now),
    db.prepare('DELETE FROM rate WHERE day<>?').bind(today(now)),
    db.prepare("INSERT OR REPLACE INTO facts VALUES('stats',?)").bind(JSON.stringify({ ...s, at: new Date(now).toISOString() })),
  ]);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname, now = env.TEST_NOW ? env.TEST_NOW() : Date.now();
    if (url.hostname === 'www.contentmaster.ai' && !LEGACY.test(path)) return Response.redirect('https://contentmaster.ai' + path + url.search, 301);
    if (LEGACY.test(path)) return fetch(req);
    if (!env.LOCAL && url.protocol === 'http:' && url.hostname === 'contentmaster.ai') return Response.redirect(url.href.replace('http:', 'https:'), 301);
    try {
      const at = `${req.method} ${path}`;
      if (at === 'POST /api/join') return await join(req, env.DB, now);
      if (at === 'POST /api/checkin') return await checkin(req, env.DB, now);
      if (at === 'GET /api/me') return await whoami(req, env.DB, now);
      if (at === 'POST /api/leave') return await leave(req, env.DB, now);
      if (at === 'POST /api/flag') return await flag(req, env.DB, now);
      if (at === 'GET /api/provider') return json({ provider: await provider((url.searchParams.get('domain') || '').toLowerCase()) });
      if (at === 'GET /api/stats') return json(JSON.parse((await env.DB.prepare("SELECT value FROM facts WHERE key='stats'").first())?.value || '{"active":0}'));
      if (path.startsWith('/api/')) return json({ error: 'not_found', message: 'See https://contentmaster.ai/agents.md' }, 404);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.code, message: e.message }, e.status);
      console.error(e);
      return json({ error: 'server', message: 'The server failed. Try again later.' }, 500);
    }
    // Agents that ask for text get the instructions; browsers get the page.
    const accept = req.headers.get('accept') || '';
    if (path === '/' && !accept.includes('text/html')) return env.ASSETS.fetch(new URL('/agents.md', url));
    return env.ASSETS.fetch(req);
  },
  async scheduled(_event, env) { await housekeeping(env.DB, Date.now()); },
};
