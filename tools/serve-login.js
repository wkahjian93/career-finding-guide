/* Local test of the REDEFINE Login sign-in in the CFG Team app (port 5191): serves docs/ and runs the real
   server/Code.gs in memory (see gas.js) with a stand-in login service. Made-up people only; nothing is published.
     Kah Jian (GM, linked):        012-1111111 / kj@test.my  / PIN 111111
     Ali (not linked yet):         012-3333333 / ali@test.my / PIN 333333 -> "I used CFG Team before": old name Ali + old PIN 1234
     New agent (first-time code):  012-2222222 / new@test.my / code 222222 -> choose a PIN -> "I am new"
     Old way: team code local-team, leader code local-leader-code */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const {load} = require('./gas');
const ROOT = path.join(__dirname, '..', 'docs');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg'};
const FAKE = [{id: 'F1', name: 'WONG KAH JIAN', phone: '60121111111', email: 'kj@test.my', pin: '111111', status: 'active'},
  {id: 'F3', name: 'ALI', phone: '60123333333', email: 'ali@test.my', pin: '333333', status: 'active'},
  {id: 'F2', name: 'NEW AGENT TAN', phone: '60122222222', email: 'new@test.my', code: '222222', status: 'active'}], TOK = {};
function fakeLogin(p, d) {
  if (p === '/api/check') { const x = FAKE.find(y => y.id === TOK[d.token] && y.status === 'active'); return x ? {ok: true, agent: {id: x.id, name: x.name, phone: x.phone}} : {ok: false, error: 'signed_out'}; }
  if (p === '/api/logout') { delete TOK[d.token]; return {ok: true}; }
  const ph = String(d.phone || '').replace(/\D/g, '').replace(/^0/, '60'), a = FAKE.find(x => x.phone === ph && x.email === String(d.email || '').trim().toLowerCase() && x.status === 'active');
  if (!a) return {ok: false, error: 'no_match'};
  const tok = () => { const t = 'fk' + crypto.randomBytes(12).toString('hex'); TOK[t] = a.id; return {ok: true, token: t, agent: {id: a.id, name: a.name, phone: a.phone}}; };
  if (p === '/api/login') { if (a.code && d.secret === a.code) return {ok: true, next: 'set_pin'}; return a.pin && d.secret === a.pin ? tok() : {ok: false, error: 'wrong', left: 4}; }
  if (p === '/api/set-pin') { if (!a.code || d.code !== a.code) return {ok: false, error: 'wrong'}; if (!/^\d{6}$/.test(d.pin)) return {ok: false, error: 'pin_format'}; a.pin = d.pin; a.code = ''; return tok(); }
  return {ok: false, error: 'not_found'};
}
const reply = (code, obj) => ({getResponseCode: () => code, getContentText: () => JSON.stringify(obj)});
const fetchStub = (url, o) => {
  if (url === 'https://login.local/api/check') { const r = fakeLogin('/api/check', JSON.parse(o.payload)); return reply(r.ok ? 200 : 401, r); }
  if (url === 'https://login.local/svc/agents') return reply(200, {ok: true, agents: FAKE.map(a => ({id: a.id, name: a.name, phone: a.phone, status: a.status}))});
  throw new Error('no internet in this test');
};
const g = load({TEAM_CODE: 'local-team', LEADER_CODE: 'local-leader-code'}, {fetch: fetchStub});
g.ctx.setup();
const gm = g.call({op: 'signup', teamCode: 'local-team', name: 'Kah Jian', pin: '1234', leaderCode: 'local-leader-code', title: 'GM'});
g.call({op: 'signup', teamCode: 'local-team', name: 'Ali', pin: '1234'});
g.call({op: 'signup', teamCode: 'local-team', name: 'Mei Ling', pin: '1234'});
g.props.LOGIN_API = 'https://login.local'; g.props.LOGIN_KEY = 'k'.repeat(64);
g.call({op: 'rlsignin', rltoken: (() => { const t = 'seed'; TOK[t] = 'F1'; return t; })(), oldName: 'Kah Jian', oldPin: '1234'});   // the GM is already linked

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const body = fn => { let b = ''; req.on('data', d => b += d); req.on('end', () => { let d = {}; try { d = JSON.parse(b); } catch (e) {} res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(fn(d))); }); };
  if (req.method === 'POST' && url === '/api') return body(q => { const r = g.call(q); if (q.op !== 'sync') console.log(q.op, r.error || 'ok'); return r; });
  if (req.method === 'POST' && url.startsWith('/fake-login/')) { const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''); return body(d => fakeLogin(url.slice('/fake-login'.length), Object.assign(bearer ? {token: bearer} : {}, d))); }
  if (url === '/__terminate' || url === '/__restore') { FAKE[1].status = url === '/__terminate' ? 'archived' : 'active'; delete g.cache.rl_due; res.end('ok'); return; }
  if (url === '/config.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end("window.CFG_CONFIG = {api: '/api', loginApi: location.origin + '/fake-login'};"); }
  const file = path.join(ROOT, url === '/' ? 'leader.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(5191, () => console.log('CFG Team login test: http://localhost:5191'));
