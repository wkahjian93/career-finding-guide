/* Tests the real server/Code.gs and the shared browser logic. Run with: node tools/test.js */
const assert = require('assert');
const {load} = require('./gas');
const {CFG_ITEMS} = require('../docs/questions.js');
const S = require('../docs/scoring.js');
const N = require('../docs/nbri.js');

let passed = 0;
const check = (name, f) => { f(); passed++; if (process.env.VERBOSE) console.log('ok', name); };

const TEAM = 'team12', LEADER = 'leader-code-12345';
const {call, props, books, ctx} = load({TEAM_CODE: TEAM, LEADER_CODE: LEADER});
const answers = CFG_ITEMS.map((q, i) => q.kind === 'scale' ? (i % 6) + 1 : i % 2).join('');
const nbri = {picked: ['love', 'money', 'career', 'balance'], other: '', more: 'yes', top: [
  {k: 'love', cur: 4, ideal: 10, why: 'No flexibility', ten: 'Love coming to work'},
  {k: 'money', cur: 5, ideal: 10, why: 'Barely pays bills', ten: 'No debt, a holiday every year'},
  {k: 'career', cur: 2, ideal: 10, why: 'No promotion', ten: 'Move up fast'}]};
const submission = extra => Object.assign({op: 'submit', id: 'cand' + Math.random().toString(16).slice(2, 10), name: 'Mei Ling', contact: '012-345 6789', age: 22, seconds: 900, answers, nbri}, extra);

// Old Sheet from before agents existed: a 7-column header and one row.
ctx.setup();
const book = Object.values(books)[0];
assert(book, 'book created');
book.getSheets()[0].data.splice(0, Infinity,
  ['id', 'submitted_at', 'name', 'contact', 'age', 'seconds', 'answers'],
  ['oldcandidate1', '2026-11-01T14:52:00.000Z', 'Old Candidate', '010-0000000', 23, 600, answers]);

check('wrong team code is refused', () => assert.equal(call({op: 'signup', teamCode: 'nope', name: 'Ali', pin: '1234'}).error, 'wrong_team_code'));
const ali = call({op: 'signup', teamCode: TEAM, name: 'Ali', pin: '1234'});
const bee = call({op: 'signup', teamCode: TEAM, name: 'Bee', pin: '5678'});
check('agents get a 40-character device key', () => { assert.match(ali.key, /^[0-9a-f]{40}$/); assert.equal(ali.me.role, 'agent'); });
check('names are unique, ignoring case', () => assert.equal(call({op: 'signup', teamCode: TEAM, name: 'ali', pin: '1111'}).error, 'name_taken'));
check('PIN must be 4 to 6 digits', () => assert.equal(call({op: 'signup', teamCode: TEAM, name: 'Cat', pin: '12'}).error, 'invalid_request'));
check('wrong leader code is refused', () => assert.equal(call({op: 'signup', teamCode: TEAM, name: 'Gina', pin: '1234', leaderCode: 'bad'}).error, 'wrong_leader_code'));
const gm = call({op: 'signup', teamCode: TEAM, name: 'Kah Jian', pin: '2468', leaderCode: LEADER, title: 'GM'});
check('leader code makes a GM', () => { assert.equal(gm.me.role, 'leader'); assert.equal(gm.me.title, 'GM'); });
check('PIN is stored hashed', () => assert(!JSON.stringify(book.getSheetByName('members').data).includes('2468')));
check('device key is stored hashed', () => assert(!JSON.stringify(book.getSheetByName('sessions').data).includes(gm.key)));

check('sign in with the right PIN', () => assert.match(call({op: 'signin', teamCode: TEAM, name: 'ALI', pin: '1234'}).key, /^[0-9a-f]{40}$/));
check('sign in with a wrong PIN fails', () => assert.equal(call({op: 'signin', teamCode: TEAM, name: 'Bee', pin: '0000'}).error, 'wrong_pin'));
check('ten wrong PINs lock that name', () => {
  for (let i = 0; i < 10; i++) call({op: 'signin', teamCode: TEAM, name: 'Bee', pin: '9999'});
  assert.equal(call({op: 'signin', teamCode: TEAM, name: 'Bee', pin: '5678'}).error, 'locked');
});
check('wrong team codes lock that name, not the team', () => {
  for (let i = 0; i < 10; i++) call({op: 'signin', teamCode: 'nope', name: 'Mallory', pin: '1111'});
  assert.equal(call({op: 'signin', teamCode: TEAM, name: 'Mallory', pin: '1111'}).error, 'locked');
  assert.match(call({op: 'signin', teamCode: TEAM, name: 'Ali', pin: '1234'}).key, /^[0-9a-f]{40}$/);
});
check('a bad device key is signed out', () => assert.equal(call({op: 'sync', key: 'f'.repeat(40)}).error, 'signed_out'));

const inv = call({op: 'newInvite', key: ali.key, name: 'Mei Ling', phone: '0123456789', friend: 'Jason'}).invite;
check('agent creates an invite', () => { assert.match(inv.id, /^[0-9a-f]{16}$/); assert.equal(inv.status, 'open'); });
check('invite link shows the agent and candidate name', () => assert.deepEqual(call({op: 'invite', id: inv.id}), {name: 'Mei Ling', agent: 'Ali', used: false}));
check('unknown invite is not found', () => assert.equal(call({op: 'invite', id: '0'.repeat(16)}).error, 'not_found'));
call({op: 'newInvite', key: ali.key, name: 'Second Person'});

const sub = submission({invite: inv.id});
check('candidate submits through the invite', () => assert.deepEqual(call(sub), {ok: true}));
check('a retried submission is not duplicated', () => { call(sub); assert.equal(call({op: 'sync', key: ali.key}).candidates.length, 1); });
check('the invite is marked done', () => assert.equal(call({op: 'invite', id: inv.id}).used, true));
check('Part 1 (CFG only) is accepted on its own', () => assert.deepEqual(call(submission({id: 'oldform00001', nbri: null})), {ok: true}));
const own = {list: ['Freedom of time', 'Money and financial freedom', 'Help my parents', 'Travel'], more: 'maybe', top: [
  {k: '', t: 'Help my parents', cur: 2, ideal: 10, why: 'No savings', ten: 'Parents retire'},
  {k: 'money', t: 'Money and financial freedom', cur: 4, ideal: 9},
  {k: '', t: 'Freedom of time', cur: 3, ideal: 10}]};
check('Part 2 is added to the same record later', () => {
  assert.deepEqual(call({op: 'nbri', id: 'oldform00001', nbri: own}), {ok: true});
  const c = call({op: 'sync', key: gm.key}).candidates.find(x => x.id === 'oldform00001');
  assert.equal(c.nbri.top[0].t, 'Help my parents'); assert.equal(c.nbri.list.length, 4);
});
check('Part 2 keeps its time taken', () => assert.equal(typeof call({op: 'sync', key: gm.key}).candidates.find(x => x.id === 'oldform00001').nbri.seconds, 'number'));
check('Part 2 is saved only once', () => {
  call({op: 'nbri', id: 'oldform00001', nbri: Object.assign({}, own, {more: 'no'})});
  assert.equal(call({op: 'sync', key: gm.key}).candidates.find(x => x.id === 'oldform00001').nbri.more, 'maybe');
});
check('Part 2 for an unknown candidate is refused', () => assert.equal(call({op: 'nbri', id: 'nobody000001', nbri: own}).error, 'not_found'));
check('own-words factors cannot repeat', () => assert.equal(call(submission({nbri: Object.assign({}, own, {top: [own.top[0], own.top[0], own.top[2]]})})).error, 'invalid_request'));
check('own-words labels show as typed, suggestions in both languages', () => {
  const s = N.nbriSummary(JSON.parse(JSON.stringify(own)));
  assert.deepEqual(s.rows[0].label, ['Help my parents', 'Help my parents']);
  assert.deepEqual(s.rows[1].label, ['Money and financial freedom', '收入与财务自由']);
  assert.deepEqual(s.others, ['Travel']);
});
check('a broken NBRI is refused', () => assert.equal(call(submission({nbri: {top: 'x'}})).error, 'invalid_request'));
check('NBRI needs exactly three factors', () => assert.equal(call(submission({nbri: Object.assign({}, nbri, {top: nbri.top.slice(0, 2)})})).error, 'invalid_request'));
check('NBRI levels must be 1 to 10', () => assert.equal(call(submission({nbri: Object.assign({}, nbri, {top: [Object.assign({}, nbri.top[0], {cur: 11}), nbri.top[1], nbri.top[2]]})})).error, 'invalid_request'));
check('NBRI factors cannot repeat', () => assert.equal(call(submission({nbri: Object.assign({}, nbri, {top: [nbri.top[0], nbri.top[0], nbri.top[2]]})})).error, 'invalid_request'));
check('own-words factor needs text', () => assert.equal(call(submission({nbri: Object.assign({}, nbri, {top: [{k: 'other', t: '', cur: 3, ideal: 9}, nbri.top[1], nbri.top[2]]})})).error, 'invalid_request'));
check('generic link goes to Unassigned with who invited them', () => assert.deepEqual(call(submission({id: 'generic00001', referrer: 'Jason'})), {ok: true}));

const aliView = call({op: 'sync', key: ali.key}), beeView = call({op: 'sync', key: bee.key}), gmView = call({op: 'sync', key: gm.key});
check('agent sees only own candidates', () => { assert.equal(aliView.candidates.length, 1); assert.equal(aliView.candidates[0].agent, ali.me.id); });
check('agent sees own invites, sent and answered', () => { assert.equal(aliView.invites.length, 2); assert.equal(aliView.invites.filter(i => i.status === 'done').length, 1); });
check('another agent sees nothing of Ali', () => { assert.equal(beeView.candidates.length, 0); assert.equal(beeView.invites.length, 0); assert.equal(beeView.members.length, 1); });
check('leader sees everyone, including old and unassigned', () => {
  assert.equal(gmView.candidates.length, 4);
  const old = gmView.candidates.find(c => c.id === 'oldcandidate1');
  assert(old && old.agent === '' && old.nbri === null);
  assert.equal(gmView.candidates.find(c => c.id === 'generic00001').referrer, 'Jason');
  assert.equal(gmView.members.length, 3);
});
check('NBRI comes back as stored', () => assert.deepEqual(aliView.candidates[0].nbri.top.map(f => f.cur), [4, 5, 2]));
check('contact is kept as text', () => assert.equal(aliView.candidates[0].contact, '012-345 6789'));

const cid = aliView.candidates[0].id;
check('another agent cannot assess Ali\'s candidate', () => assert.equal(call({op: 'assess', key: bee.key, id: cid, a: [true, true, true]}).error, 'not_found'));
check('agent answers the three questions', () => assert.deepEqual(call({op: 'assess', key: ali.key, id: cid, a: [false, false, false]}).assess.a, [false, false, false]));
check('all three No means disqualified', () => assert.equal(N.agentStatus(call({op: 'sync', key: ali.key}).candidates[0].assess).key, 'out'));
check('any Yes means qualified', () => assert.equal(N.agentStatus({a: [false, true, null]}).key, 'in'));
check('unanswered questions are pending', () => assert.equal(N.agentStatus({a: [false, null, null]}).key, 'pending'));

const sh = call({op: 'share', key: ali.key, id: cid, parts: 'cn'}).share;
check('agent gets a share token', () => assert.match(sh.token, /^[0-9a-f]{24}$/));
check('sharing again keeps the same link', () => assert.equal(call({op: 'share', key: ali.key, id: cid, parts: 'n'}).share.token, sh.token));
check('shared result shows only the chosen parts', () => {
  const r = call({op: 'result', t: sh.token});
  assert.equal(r.answers, ''); assert.equal(r.nbri.top.length, 3); assert.equal(r.agent, 'Ali');
  assert(!('contact' in r) && !('assess' in r) && !('age' in r));
});
check('a wrong share token is not found', () => assert.equal(call({op: 'result', t: 'a'.repeat(24)}).error, 'not_found'));

check('agents cannot delete candidates', () => assert.equal(call({op: 'delete', key: ali.key, id: cid}).error, 'not_allowed'));
check('leader assigns an unassigned candidate', () => {
  call({op: 'assign', key: gm.key, id: 'generic00001', agent: bee.me.id});
  assert.equal(call({op: 'sync', key: bee.key}).candidates.length, 1);
});
check('agent cancels own invite', () => {
  const open = call({op: 'sync', key: ali.key}).invites.find(i => i.status === 'open');
  call({op: 'cancelInvite', key: ali.key, id: open.id});
  assert.equal(call({op: 'invite', id: open.id}).error, 'not_found');
});
check('leader removes an agent and signs them out', () => {
  call({op: 'removeMember', key: gm.key, id: bee.me.id});
  assert.equal(call({op: 'sync', key: bee.key}).error, 'signed_out');
});
check('leader cannot remove themself', () => assert.equal(call({op: 'removeMember', key: gm.key, id: gm.me.id}).error, 'not_allowed'));
check('leader deletes a candidate', () => { call({op: 'delete', key: gm.key, id: 'oldcandidate1'}); assert.equal(call({op: 'sync', key: gm.key}).candidates.length, 3); });
check('sign out ends that phone only', () => { call({op: 'signout', key: ali.key}); assert.equal(call({op: 'sync', key: ali.key}).error, 'signed_out'); });
check('daily limit stops floods', () => {
  props.DAILY_LIMIT = '1'; props.used = '1';
  assert.equal(call(submission()).error, 'daily_limit');
  props.DAILY_LIMIT = '200';
});

check('NBRI summary ranks the biggest gap', () => {
  const s = N.nbriSummary(nbri);
  assert.equal(s.rows.length, 3); assert.equal(s.biggest.k, 'career'); assert.equal(s.rows[2].gap, 8);
});
check('CFG scoring still works', () => assert.match(S.cfgScore(answers, CFG_ITEMS).code, /^[RIASEC]{3}$/));

console.log(passed + ' checks passed');
