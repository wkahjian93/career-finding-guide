/* Needs Based Recruiting Interview (NBRI): what matters to the candidate in an ideal career,
   their top three, and how their current job and their ideal compare on each (1 to 10).
   Shared by the candidate form, the team app and the result page. */
const NBRI_FACTORS = [
  // key, English, Chinese, what 1 means, what 10 means
  ['love', 'Love what I do', '热爱自己的工作', ['I dread going to work', '每天都怕去上班'], ['It feels like a hobby, not work', '像兴趣一样，不觉得是在工作']],
  ['money', 'Money and financial freedom', '收入与财务自由', ['The pay is not worth my time', '收入不值得我付出的时间'], ['Paid fully for my talent and effort', '收入完全对得起我的能力和付出']],
  ['career', 'A strong career path', '清晰的晋升路线', ['No chance to move up', '完全没有晋升机会'], ['I can move up as fast as my talent allows', '能力到哪里，就能升到哪里']],
  ['boss', 'Be my own boss', '自己当老板', ['Someone else decides everything', '一切由别人决定'], ['I run my own business', '经营属于自己的事业']],
  ['balance', 'Work-life balance and family time', '工作与生活平衡、陪伴家人', ['No time for family or myself', '没有时间陪家人或照顾自己'], ['Time for family whenever I need it', '需要时随时能陪伴家人']],
  ['growth', 'Keep growing every year', '每年持续成长', ['I stay the same every year', '每年都原地踏步'], ['I grow and use more of my talents every year', '每年都在成长，发挥更多潜能']],
  ['impact', 'Meaningful work that helps people', '有意义、能帮助他人的工作', ['My work makes no difference to anyone', '我的工作对别人没有影响'], ['My work changes people\'s lives', '我的工作能改变别人的生活']],
  ['recognition', 'Recognition and respect', '被认可与尊重', ['Nobody notices my effort', '没有人看见我的努力'], ['My effort is seen and respected', '我的付出被看见、被尊重']],
  ['flexible', 'Flexible time', '时间自由', ['Fixed hours, no say at all', '时间固定，没有选择'], ['I plan my own schedule', '自己安排时间']],
  ['team', 'Great people to work with', '优秀的团队伙伴', ['I work alone or with people who drain me', '独自工作或同事让我疲惫'], ['A team that pushes me to grow', '有一群推动我成长的伙伴']],
  ['security', 'Security and stability', '安稳与保障', ['I worry about tomorrow', '对未来充满担忧'], ['I feel secure about my future', '对未来感到安心']]
];
const NBRI_OTHER = ['other', 'Something else', '其他', ['Very poor', '非常差'], ['Perfect for me', '完全符合我']];

/* Talking points for the agent only. Honest, no income or acceptance promises. */
const NBRI_TALK = {
  love: ['Ask what they would love to do every day, then share real stories of helping families.', '先问对方每天最想做什么，再分享帮助家庭的真实故事。'],
  money: ['Explain that income follows activity and results. Never promise a figure; use approved illustrations only.', '说明收入来自活动量和成果。不要承诺任何数字，只用核准的资料说明。'],
  career: ['Walk through the agency path (Agent, UM, GM) and what each step really takes.', '讲解代理晋升路线（顾问、UM、GM）以及每一步真正需要付出什么。'],
  boss: ['Explain they build their own practice, with a team and system behind them.', '说明他们经营的是自己的事业，背后有团队和系统支持。'],
  balance: ['Be honest: the first months need many evenings and weekends. Flexibility comes later, with discipline.', '坦白说：头几个月需要很多晚上和周末，时间自由要靠纪律慢慢换来。'],
  growth: ['Show the training path: bootcamp, coaching, and real skills they will build.', '介绍培训路线：新人训练营、辅导，以及能学到的真实技能。'],
  impact: ['Share a real claim story (anonymised) to show the difference the work makes.', '分享真实理赔故事（隐去身份），让对方看到这份工作的意义。'],
  recognition: ['Mention recognition and awards, but keep it realistic and tied to effort.', '可以提到表扬和奖项，但要实际，并与付出挂钩。'],
  flexible: ['They plan their own schedule, but must keep a weekly activity rhythm.', '时间自己安排，但必须保持每周的活动节奏。'],
  team: ['Invite them to a Monday meeting or SG FARLIM to meet the team.', '邀请对方参加周一会议或到 SG FARLIM 认识团队。'],
  security: ['Be honest that early income is not fixed. Discuss a savings buffer or starting part-time.', '坦白早期收入不固定，可讨论预备储蓄或先兼职开始。'],
  other: ['Ask them to describe it in their own words, then link it to how the career works.', '请对方用自己的话描述，再连结到这份事业的实际情况。']
};

function nbriFactor(k) { return NBRI_FACTORS.find(f => f[0] === k) || NBRI_OTHER; }
// The candidate's own words, or the suggestion's English and Chinese when they tapped one unchanged.
function nbriLabel(f) {
  if (f.k && f.k !== 'other' && (!f.t || f.t === nbriFactor(f.k)[1])) return nbriFactor(f.k).slice(1, 3);
  const t = f.t || NBRI_OTHER[1];
  return [t, t];
}

function nbriSummary(n) {
  if (!n || !Array.isArray(n.top)) return null;
  const rows = n.top.map((f, i) => Object.assign({rank: i + 1, label: nbriLabel(f), gap: f.ideal - f.cur}, f));
  const biggest = rows.slice().sort((a, b) => b.gap - a.gap || a.rank - b.rank)[0];
  const tops = rows.map(r => r.label[0].toLowerCase());
  const others = Array.isArray(n.list) && n.list.length ? n.list.filter(t => !tops.includes(String(t).toLowerCase()))
    : (n.picked || []).filter(k => !n.top.some(f => f.k === k)).map(k => nbriFactor(k)[1]);
  return {rows, biggest, more: n.more, others};
}

const NBRI_MORE = {yes: ['Yes, wants to know more', '想进一步了解'], maybe: ['Maybe', '可能'], no: ['Not now', '暂时不用']};

/* The agent's three questions. Any Yes qualifies; three No answers disqualify. */
const AGENT_QUESTIONS = [
  ['If this candidate became an insurance agent, would you buy from them?', '如果这位候选人成为保险顾问，你会向他/她购买吗？'],
  ['Do they have a great market behind them?', '他/她背后有很好的市场吗？'],
  ['Do they have a good learning attitude, and can they mix with us and SG?', '他/她学习态度良好，能融入我们和 SG 吗？']
];
function agentStatus(assess) {
  const a = assess && Array.isArray(assess.a) ? assess.a : [null, null, null];
  if (a.some(v => v === true)) return {key: 'in', yes: a.filter(v => v === true).length, label: ['Qualified', '合格']};
  if (a.length === 3 && a.every(v => v === false)) return {key: 'out', yes: 0, label: ['Disqualified', '不合格']};
  return {key: 'pending', yes: 0, label: ['Not assessed', '未评估']};
}

if (typeof module !== 'undefined') module.exports = {NBRI_FACTORS, NBRI_OTHER, NBRI_TALK, NBRI_MORE, AGENT_QUESTIONS, nbriFactor, nbriLabel, nbriSummary, agentStatus};
