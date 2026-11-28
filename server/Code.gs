/* Career Finding Guide server (Google Apps Script).
   Candidates fill in the CFG through an agent's invite link and submit it; the NBRI (career wishes)
   is optional and saved onto the same record afterwards. Agents sign in with the
   team code, their name and a PIN, and see only their own candidates. Leaders (UM, GM) see everyone.

   Script properties (Project Settings > Script properties):
     TEAM_CODE      required, at least 6 characters; agents need it to create an account or sign in
     LEADER_CODE    required, at least 10 characters; creating an account with it makes a leader
     DAILY_LIMIT    optional, most candidate submissions accepted per day (default 200)
     LOGIN_API      REDEFINE Login address: agents sign in with phone + email + PIN (the same on every REDEFINE app)
     LOGIN_KEY      REDEFINE Login read-only key: terminated agents are removed within about 10 minutes
   With LOGIN_API set, only leaders (with LEADER_CODE) can still create an account the old way.
*/
var ANSWER_PATTERN = /^[01]{178}[1-7]{12}$/;
var NBRI_KEYS = ['love', 'money', 'career', 'boss', 'balance', 'growth', 'impact', 'recognition', 'flexible', 'team', 'security', 'other'];
var TABS = {
  candidates: ['id', 'submitted_at', 'name', 'contact', 'age', 'seconds', 'answers', 'invite', 'agent', 'referrer', 'nbri', 'assess', 'share'],
  invites: ['id', 'created', 'agent', 'name', 'phone', 'friend', 'status', 'candidate'],
  members: ['id', 'name', 'pin', 'role', 'title', 'created', 'removed', 'central', 'centralOff'],
  sessions: ['key', 'member', 'created']
};

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function setProp(k, v) { PropertiesService.getScriptProperties().setProperty(k, String(v)); }
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail(code) { var e = new Error(code); e.appCode = code; throw e; }
function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }

function doGet() { return reply({ok: true, app: 'Career Finding Guide'}); }

function doPost(e) {
  try {
    return reply(handle(JSON.parse(e.postData.contents)));
  } catch (err) {
    if (err.appCode) return reply({error: err.appCode});
    console.error('server error: ' + (err && err.name) + ' ' + (err && err.message));
    return reply({error: 'server_error'});
  }
}

function handle(q) {
  // REDEFINE Login: at most every 10 minutes, the first request reads the login's agent list and removes
  // terminated members. If the list cannot be read, nothing changes and the request goes on.
  try { if (loginDue()) { var ll = centralList(); if (ll) locked(function () { loginSync(ll); }); } } catch (e) {}
  switch (q.op) {
    case 'rlsignin': return rlSignIn(q);
    case 'invite': return inviteInfo(q);
    case 'submit': return locked(function () { return submit(q); });
    case 'nbri': return locked(function () { return addNbri(q); });
    case 'result': return sharedResult(q);
    case 'signup': return locked(function () { return signup(q); });
    case 'signin': return signin(q);
  }
  var me = who(q.key);
  switch (q.op) {
    case 'sync': return sync(me);
    case 'newInvite': return locked(function () { return newInvite(me, q); });
    case 'cancelInvite': return locked(function () { return cancelInvite(me, q); });
    case 'assess': return locked(function () { return assess(me, q); });
    case 'share': return locked(function () { return share(me, q); });
    case 'delete': return locked(function () { return deleteCandidate(me, q); });
    case 'assign': return locked(function () { return assign(me, q); });
    case 'removeMember': return locked(function () { return removeMember(me, q); });
    case 'centrallink': return centralLink(me, q);
    case 'signout': return locked(function () { return signout(q); });
  }
  fail('invalid_request');
}

function locked(f) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return f(); } finally { lock.releaseLock(); }
}

/* ---------- Sheet tabs: the first tab holds candidates (it predates the others) ---------- */
var BOOK = null, READY = {};   // opened once per request
function book() {
  if (BOOK) return BOOK;
  var id = prop('SHEET_ID');
  if (id) { try { return (BOOK = SpreadsheetApp.openById(id)); } catch (e) {} }
  BOOK = SpreadsheetApp.create('Career Finding Guide Results');
  setProp('SHEET_ID', BOOK.getId());
  return BOOK;
}
function tab(name) {
  var b = book(), s = name === 'candidates' ? b.getSheets()[0] : (b.getSheetByName(name) || b.insertSheet(name));
  if (READY[name]) return s;
  READY[name] = true;
  var want = TABS[name], last = s.getLastColumn(), have = last ? s.getRange(1, 1, 1, last).getValues()[0] : [];
  if (have.length < want.length || have[0] !== want[0]) { s.getRange(1, 1, 1, want.length).setValues([want]); s.setFrozenRows(1); }
  return s;
}
function rows(name) {
  var h = TABS[name], v = tab(name).getDataRange().getValues();
  return v.slice(1).map(function (r, i) {
    var o = {_row: i + 2};
    h.forEach(function (k, j) { o[k] = r[j] === undefined || r[j] === null ? '' : r[j]; });
    return o;
  });
}
// The leading apostrophe keeps each value as plain text in the Sheet.
function cells(name, o) { return TABS[name].map(function (k) { var v = o[k]; return typeof v === 'string' && v !== '' ? "'" + v : v === undefined || v === null ? '' : v; }); }
function add(name, o) { tab(name).appendRow(cells(name, o)); }
function put(name, o) { tab(name).getRange(o._row, 1, 1, TABS[name].length).setValues([cells(name, o)]); }
function find(name, id) { return rows(name).filter(function (r) { return String(r.id) === String(id); })[0] || null; }
function iso(v) { var d = new Date(v); return isNaN(d) ? '' : d.toISOString(); }
function json(v) { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }

/* ---------- sign-in ---------- */
function sha(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function randomId(n) { var s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g, ''); return s.slice(0, n); }
function throttle(key, limit) {
  var cache = CacheService.getScriptCache(), n = +(cache.get('fails:' + key) || 0);
  if (n >= (limit || 10)) fail('locked');
  return function () { cache.put('fails:' + key, String(n + 1), 900); Utilities.sleep(600); };
}
// Wrong team codes lock that name after 10 tries, and everyone only after 50, so one person cannot lock out the team.
function checkTeamCode(code, name) {
  var missAll = throttle('team', 50), missName = throttle('team:' + String(name || '').toLowerCase()), team = prop('TEAM_CODE');
  if (team.length >= 6 && String(code || '') === team) return;
  missAll(); missName(); fail('wrong_team_code');
}
function active(m) { return m && !m.removed; }
function memberByName(name) {
  var n = name.toLowerCase();
  return rows('members').filter(function (m) { return active(m) && String(m.name).toLowerCase() === n; })[0] || null;
}
function startSession(m) {
  var key = randomId(40);
  add('sessions', {key: sha(key), member: m.id, created: new Date().toISOString()});
  return {key: key, me: publicMember(m)};
}
function publicMember(m) { return {id: String(m.id), name: String(m.name), role: String(m.role), title: String(m.title), linked: !!m.central}; }

function signup(q) {
  if (prop('LOGIN_API') && !q.leaderCode) fail('use_login');   // agents join with their REDEFINE login now
  checkTeamCode(q.teamCode, q.name);
  var name = str(q.name, 40), pin = String(q.pin || '');
  if (name.length < 2 || !/^\d{4,6}$/.test(pin)) fail('invalid_request');
  if (memberByName(name)) fail('name_taken');
  var role = 'agent', title = 'Agent';
  if (q.leaderCode) {
    var miss = throttle('leader'), leader = prop('LEADER_CODE');
    if (!(leader.length >= 10 && String(q.leaderCode) === leader)) { miss(); fail('wrong_leader_code'); }
    role = 'leader'; title = q.title === 'GM' ? 'GM' : 'UM';
  }
  var m = {id: randomId(12), name: name, role: role, title: title, created: new Date().toISOString(), removed: ''};
  m.pin = sha(m.id + ':' + pin);
  add('members', m);
  return startSession(m);
}

function signin(q) {
  checkTeamCode(q.teamCode, q.name);
  var name = str(q.name, 40), miss = throttle('pin:' + name.toLowerCase()), m = memberByName(name);
  if (!m || String(m.pin) !== sha(m.id + ':' + String(q.pin || ''))) { miss(); fail('wrong_pin'); }
  return startSession(m);
}

function who(key) {
  if (!/^[0-9a-f]{40}$/.test(String(key || ''))) fail('signed_out');
  var h = sha(key), s = rows('sessions').filter(function (r) { return r.key === h; })[0];
  var m = s && find('members', s.member);
  if (!active(m)) fail('signed_out');
  return m;
}
function signout(q) {
  var h = sha(String(q.key)), s = rows('sessions').filter(function (r) { return r.key === h; })[0];
  if (s) tab('sessions').deleteRow(s._row);
  return {ok: true};
}

/* ---------- REDEFINE Login: the same phone + email + PIN on every REDEFINE app ----------
   The phone signs in with the login service and sends its token (op 'rlsignin'); this server asks the login
   service who it is and finds the linked member. First time: old name + old PIN links the old account (all
   candidates stay), a leader can link a member by phone, or "I am new" makes a linked agent account. */
function titleName(v) {
  v = str(v, 40).replace(/\s+/g, ' ');
  if (v !== v.toUpperCase()) return v;   // already typed with care: keep it
  return v.toLowerCase().replace(/(^|[\s\-'(\/])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
}
function centralCheck(token) {   // {id, name, phone} for an active agent, else null
  var base = prop('LOGIN_API'); if (!base || !token) return null;
  try {
    var r = UrlFetchApp.fetch(base + '/api/check', {method: 'post', contentType: 'application/json', payload: JSON.stringify({token: token}), muteHttpExceptions: true});
    if (r.getResponseCode() !== 200) return null;
    var j = JSON.parse(r.getContentText() || '{}'); return j && j.ok && j.agent ? j.agent : null;
  } catch (e) { return null; }
}
function centralList() {   // [{id, name, phone, status}], or null when not set up or unreachable
  var base = prop('LOGIN_API'), k = prop('LOGIN_KEY'); if (!base || !k) return null;
  try {
    var r = UrlFetchApp.fetch(base + '/svc/agents', {headers: {'x-service-key': k}, muteHttpExceptions: true});
    if (r.getResponseCode() !== 200) { console.warn('REDEFINE Login list: HTTP ' + r.getResponseCode()); return null; }
    var j = JSON.parse(r.getContentText() || '{}'); return j && j.ok && j.agents ? j.agents : null;
  } catch (e) { console.warn('REDEFINE Login list failed'); return null; }
}
function centralFindPhone(phone) {   // the active login account with this phone number, or null
  var d = String(phone || '').replace(/\D/g, ''); if (d.charAt(0) === '0') d = '60' + d.slice(1);
  if (!/^60\d{8,10}$/.test(d)) return null;
  return (centralList() || []).filter(function (a) { return a.phone === d && a.status === 'active'; })[0] || null;
}
function loginDue() {   // true at most once every 10 minutes, and only when REDEFINE Login is set up
  if (!prop('LOGIN_API') || !prop('LOGIN_KEY')) return false;
  var c = CacheService.getScriptCache(); if (c.get('rl_due')) return false;
  c.put('rl_due', '1', 600); return true;
}
function rlSignIn(q) {
  var ag = centralCheck(str(q.rltoken, 200));   // outside the lock: it waits for the login service
  if (!ag || !ag.id) fail('login_failed');
  var aid = String(ag.id);
  return locked(function () {
    var all = rows('members'), m = all.filter(function (x) { return active(x) && String(x.central || '') === aid; })[0];
    if (m) return startSession(m);
    if (all.some(function (x) { return !active(x) && String(x.central || '') === aid; })) fail('removed');   // never a fresh account for a removed person
    if (q.oldName) {
      var name = str(q.oldName, 40), miss = throttle('pin:' + name.toLowerCase()), o = memberByName(name);
      if (!o || !o.pin || String(o.pin) !== sha(o.id + ':' + String(q.oldPin || ''))) { miss(); fail('wrong_old'); }
      if (o.central) fail('already_linked');
      o.central = aid; o.centralOff = ''; put('members', o);
      return Object.assign(startSession(o), {linked: true});
    }
    if (!q.create) fail('not_linked_yet');
    var nm = titleName(ag.name);
    if (memberByName(nm)) fail('name_in_use');   // probably their old account
    var n = {id: randomId(12), name: nm, pin: '', role: 'agent', title: 'Agent', created: new Date().toISOString(), removed: '', central: aid, centralOff: ''};
    add('members', n);
    return Object.assign(startSession(n), {created: true});
  });
}
// A leader links an existing member to a login account, once, by the agent's phone number.
function centralLink(me, q) {
  leaderOnly(me);   // checked before anything is looked up
  var found = centralFindPhone(str(q.phone, 30));   // outside the lock: it waits for the login service
  return locked(function () {
    var m = find('members', q.id);
    if (!active(m)) fail('not_found');
    if (!found) fail('no_login_match');
    if (m.central) fail('already_linked');
    if (rows('members').some(function (x) { return String(x.central || '') === String(found.id); })) fail('already_linked');
    m.central = String(found.id); m.centralOff = ''; put('members', m);
    return {ok: true, linked: true, name: String(found.name)};
  });
}
/* A member whose login was terminated or deleted is removed like the leader's Remove (signed out everywhere);
   a login restored brings back only members this removed, never one a leader removed by hand.
   Safety: an empty list, or a list with none of the linked logins, changes nothing. */
function loginSync(list) {
  if (!list || !list.length) return {changed: 0, skipped: 'empty'};
  var byId = {}; list.forEach(function (x) { byId[String(x.id)] = x; });
  var linked = rows('members').filter(function (x) { return x.central; });
  if (!linked.length) return {changed: 0};
  if (linked.length >= 2 && !linked.some(function (x) { return byId[String(x.central)]; })) return {changed: 0, skipped: 'no_match'};
  var off = [], back = 0, now = new Date().toISOString();
  linked.forEach(function (m) {
    var l = byId[String(m.central)], on = !!l && l.status === 'active';
    if (!on && active(m)) { m.removed = now; m.centralOff = '1'; put('members', m); off.push(String(m.id)); }
    else if (on && !active(m) && String(m.centralOff) === '1') { m.removed = ''; m.centralOff = ''; put('members', m); back++; }
  });
  if (off.length) rows('sessions').filter(function (x) { return off.indexOf(String(x.member)) >= 0; }).reverse().forEach(function (x) { tab('sessions').deleteRow(x._row); });
  return {changed: off.length + back, removed: off.length, restored: back};
}

/* ---------- what each person can see ---------- */
function isLeader(m) { return m.role === 'leader'; }
function mine(me, c) { return isLeader(me) || String(c.agent) === String(me.id); }
function candidateOut(c) {
  var share = String(c.share || '').split('|');
  return {id: String(c.id), at: iso(c.submitted_at), name: String(c.name), contact: String(c.contact), age: c.age, seconds: c.seconds,
    answers: String(c.answers), invite: String(c.invite), agent: String(c.agent), referrer: String(c.referrer),
    nbri: json(c.nbri), assess: json(c.assess), share: share[0] ? {token: share[0], parts: share[1] || 'cn'} : null};
}
function sync(me) {
  var members = rows('members').filter(active).map(publicMember);
  var invites = rows('invites').filter(function (i) { return i.status !== 'cancelled' && (isLeader(me) || String(i.agent) === String(me.id)); })
    .map(function (i) { return {id: String(i.id), at: iso(i.created), agent: String(i.agent), name: String(i.name), phone: String(i.phone), friend: String(i.friend), status: String(i.status), candidate: String(i.candidate)}; });
  var candidates = rows('candidates').filter(function (c) { return ANSWER_PATTERN.test(String(c.answers)) && iso(c.submitted_at) && mine(me, c); })
    .map(candidateOut).reverse();
  return {me: publicMember(me), members: isLeader(me) ? members : members.filter(function (m) { return m.id === String(me.id); }), invites: invites.reverse(), candidates: candidates};
}

/* ---------- invites ---------- */
function newInvite(me, q) {
  var name = str(q.name, 80);
  if (!name) fail('invalid_request');
  var i = {id: randomId(16), created: new Date().toISOString(), agent: me.id, name: name, phone: str(q.phone, 20), friend: str(q.friend, 80), status: 'open', candidate: ''};
  add('invites', i);
  return {invite: {id: i.id, at: i.created, agent: String(me.id), name: i.name, phone: i.phone, friend: i.friend, status: 'open', candidate: ''}};
}
function cancelInvite(me, q) {
  var i = find('invites', q.id);
  if (!i || !(isLeader(me) || String(i.agent) === String(me.id))) fail('not_found');
  if (i.status === 'open') { i.status = 'cancelled'; put('invites', i); }
  return {ok: true};
}
function inviteInfo(q) {
  var i = /^[0-9a-f]{16}$/.test(String(q.id || '')) && find('invites', q.id);
  if (!i || i.status === 'cancelled') fail('not_found');
  var m = find('members', i.agent);
  return {name: String(i.name), agent: m ? String(m.name) : '', used: i.status === 'done'};
}

/* ---------- candidate submission ---------- */
function underDailyLimit() {
  var day = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd');
  var used = prop('day') === day ? +prop('used') : 0, limit = +prop('DAILY_LIMIT') || 200;
  if (used >= limit) fail('daily_limit');
  setProp('day', day); setProp('used', used + 1);
}
function int(v, lo, hi) { var n = +v; if (!(n % 1 === 0 && n >= lo && n <= hi)) fail('invalid_request'); return n; }
// Each top factor is the candidate's own words (t), optionally tagged with a suggestion key (k).
function cleanNbri(n) {
  if (!n || typeof n !== 'object' || !Array.isArray(n.top) || n.top.length !== 3) fail('invalid_request');
  var seen = {}, top = n.top.map(function (f) {
    f = f || {};
    var k = NBRI_KEYS.indexOf(f.k) >= 0 ? f.k : '', t = str(f.t, 60), key = (t || k).toLowerCase();
    if (!t && (!k || k === 'other')) fail('invalid_request');
    if (seen[key]) fail('invalid_request');
    seen[key] = 1;
    return {k: k, t: t, cur: int(f.cur, 1, 10), ideal: int(f.ideal, 1, 10), why: str(f.why, 500), ten: str(f.ten, 500)};
  });
  var list = (Array.isArray(n.list) ? n.list : []).map(function (s) { return str(s, 60); }).filter(String).slice(0, 10);
  var picked = (Array.isArray(n.picked) ? n.picked : []).filter(function (k) { return NBRI_KEYS.indexOf(k) >= 0; }).slice(0, NBRI_KEYS.length);
  if (['yes', 'maybe', 'no'].indexOf(n.more) < 0) fail('invalid_request');
  var seconds = Math.max(0, Math.min(86400, Math.round(+n.seconds || 0)));
  return JSON.stringify({top: top, list: list, picked: picked, other: str(n.other, 60), more: n.more, seconds: seconds});
}
// Part 2 arrives after the CFG; it is saved once onto the candidate's record.
function addNbri(q) {
  var c = /^[\w-]{8,40}$/.test(String(q.id || '')) ? find('candidates', q.id) : null;
  if (!c) fail('not_found');
  if (!c.nbri) { c.nbri = cleanNbri(q.nbri); put('candidates', c); }
  return {ok: true};
}
function submit(q) {
  if (q.website) return {ok: true};   // hidden field only bots fill in
  var id = String(q.id || ''), name = str(q.name, 80), contact = str(q.contact, 20), answers = String(q.answers || '');
  if (!/^[\w-]{8,40}$/.test(id) || !name || !/^[\d+\-\s()]{7,20}$/.test(contact) || !ANSWER_PATTERN.test(answers)) fail('invalid_request');
  var age = int(q.age, 15, 90), nbri = q.nbri == null ? '' : cleanNbri(q.nbri),   // older form pages send no NBRI
      seconds = Math.max(0, Math.round(+q.seconds || 0));
  if (find('candidates', id)) return {ok: true};   // retried submission
  var invite = /^[0-9a-f]{16}$/.test(String(q.invite || '')) ? find('invites', q.invite) : null;
  if (invite && invite.status === 'cancelled') invite = null;
  underDailyLimit();
  add('candidates', {id: id, submitted_at: new Date().toISOString(), name: name, contact: contact, age: age, seconds: seconds, answers: answers,
    invite: invite ? String(invite.id) : '', agent: invite ? String(invite.agent) : '', referrer: str(q.referrer, 80), nbri: nbri, assess: '', share: ''});
  if (invite && invite.status === 'open') { invite.status = 'done'; invite.candidate = id; put('invites', invite); }
  return {ok: true};
}

/* ---------- agent actions on a candidate ---------- */
function candidateFor(me, id) {
  var c = find('candidates', id);
  if (!c || !mine(me, c)) fail('not_found');
  return c;
}
function assess(me, q) {
  var c = candidateFor(me, q.id), a = Array.isArray(q.a) ? q.a.slice(0, 3) : [];
  while (a.length < 3) a.push(null);
  a = a.map(function (v) { return v === true || v === false ? v : null; });
  c.assess = JSON.stringify({a: a, by: String(me.name), at: new Date().toISOString()});
  put('candidates', c);
  return {assess: JSON.parse(c.assess)};
}
function share(me, q) {
  var c = candidateFor(me, q.id), parts = String(q.parts || '');
  parts = (parts.indexOf('c') >= 0 ? 'c' : '') + (parts.indexOf('n') >= 0 ? 'n' : '');
  if (!parts) fail('invalid_request');
  var token = String(c.share || '').split('|')[0] || randomId(24);
  c.share = token + '|' + parts;
  put('candidates', c);
  return {share: {token: token, parts: parts}};
}
function sharedResult(q) {
  var t = String(q.t || '');
  if (!/^[0-9a-f]{24}$/.test(t)) fail('not_found');
  var c = rows('candidates').filter(function (r) { return String(r.share).split('|')[0] === t; })[0];
  if (!c) fail('not_found');
  var parts = String(c.share).split('|')[1] || '', m = c.agent ? find('members', c.agent) : null;
  return {name: String(c.name), agent: m ? String(m.name) : '', answers: parts.indexOf('c') >= 0 ? String(c.answers) : '',
    nbri: parts.indexOf('n') >= 0 ? json(c.nbri) : null};
}

/* ---------- leader-only actions ---------- */
function leaderOnly(me) { if (!isLeader(me)) fail('not_allowed'); }
function deleteCandidate(me, q) {
  leaderOnly(me);
  var c = find('candidates', q.id);
  if (c) tab('candidates').deleteRow(c._row);
  return {ok: true};
}
function assign(me, q) {
  leaderOnly(me);
  var c = find('candidates', q.id), agent = String(q.agent || '');
  if (!c) fail('not_found');
  if (agent && !active(find('members', agent))) fail('not_found');
  c.agent = agent; put('candidates', c);
  return {ok: true};
}
function removeMember(me, q) {
  leaderOnly(me);
  var m = find('members', q.id);
  if (!m || String(m.id) === String(me.id)) fail('not_allowed');
  m.removed = new Date().toISOString(); put('members', m);
  rows('sessions').filter(function (s) { return String(s.member) === String(m.id); }).reverse()
    .forEach(function (s) { tab('sessions').deleteRow(s._row); });
  return {ok: true};
}

/* Run once from the editor to create the Sheet tabs and approve access. */
function setup() {
  Object.keys(TABS).forEach(tab);
  if (prop('TEAM_CODE').length < 6) console.warn('Add TEAM_CODE (at least 6 characters) in Script properties.');
  if (prop('LEADER_CODE').length < 10) console.warn('Add LEADER_CODE (at least 10 characters) in Script properties.');
  console.log('Ready: ' + book().getUrl());
}
