// Archive of Ours v1.4.7：同人文库（SullyOS 自定义 App，接口版本 2）
const CATS = ['原著向', '原著分歧', '成熟情感向', '成人向', '慢热', '现代AU', '古代AU', '奇幻AU', '日常', '角色研究', '匿名作品', '暗黑血腥'];
const GORE = '本篇为暗黑血腥向（R18G）：要有直白、详细、不回避的血腥、伤残、死亡与恐怖氛围描写，写透疼痛、恐惧与心理的崩塌，重视人物动机与情节，不回避惨烈和令人不适的细节。不写现实中可照做的作案、制毒、制爆方法，不写性暴力与非自愿内容，不涉及未成年人。';
const RATING = { G: '全年龄', T: '青少年', M: '成熟', E: '成人' };
const WARN = ['无警告适用', '作者选择不使用警告', '主要角色死亡', '详细暴力描写'];
const MODES = { eval: '让他评价这篇作品', read: '故意把这一段念给他听', fav: '问他最喜欢哪个版本的我们' };
const NAV = [['works', 'Works', '作品'], ['bm', 'Bookmarks', '收藏'], ['hist', 'History', '历史'], ['acc', 'Account', '账号']];
const LENS = [
  ['500', '约 500 字（短，一次点开）'],
  ['1000', '约 1000 字'],
  ['2000', '约 2000 字（分 2 节）'],
  ['3500', '约 3500 字（分 3 节）'],
  ['5000', '约 5000 字（分 4 节）'],
  ['rand', '随机 1000–5000 字'],
];
const SEC = 1250;   // 每节最多约这么多字，一次生成写不下更长的
const MAXW = 60;    // 作品库上限，超过会优先清掉没读过的旧作品
const MT = (n) => Math.min(4000, n);   // 文档规定 maxTokens 最多 4000
// 换个角色来读时可选的情绪（第一项是随机）
const EMOS = [['rand', '随机'], ['品评', '认真品评'], ['吃醋', '吃醋'], ['嫌弃', '嫌弃'], ['感动', '被打动'], ['尴尬', '尴尬'], ['好笑', '被逗笑'], ['心动', '心动'], ['生气', '生气'], ['复杂', '五味杂陈']];
// Fic Exchange 点文
const OCC = ['生日', '纪念日', '节日', '想和好', '想安慰他', '没什么理由，就是想要'];
const GIFTTO = [['char', '送给他'], ['user', '送给我'], ['both', '送给我们两个']];
const GLEN = [['800', '约 800 字（一次点开）'], ['1500', '约 1500 字（分 2 节）'], ['2500', '约 2500 字（分 2 节）']];
const KIND = { tag: '词条', work: '作品', author: '作者' };
// 作品没带作者留言时，点 Kudos 彩蛋用的备用句子
const KTHX = [
  '{a} 看到你的 Kudos 了，今晚的更新动力 +1。',
  '谢谢你点的这一下，{a} 正在屏幕那头偷偷笑。',
  '{a}：被读到就已经很幸运了，还被点赞，谢谢。',
  '{a} 把这个 Kudos 截图存起来了（没人知道）。',
  '来自 {a} 的一句：你的喜欢我收到了，会好好写下去。',
  '{a} 盯着通知看了三遍。谢谢你。',
];
const DEFAULT_PRESETS = [
  '作者对他们两个人的理解很细，读到最后有点说不出话。',
  '有一处他的反应我觉得不太像他本人，不过整体我很喜欢。',
  '请问后面还会写吗？很想看他们接下来的样子。',
];
const ERR = {
  denied: '这次没有同意，点一下可以重试。',
  limit_reached: '今天的次数用完了。',
  no_api: '还没有配置可用的模型 API。',
  busy: '上一个请求还没结束。',
  not_user_triggered: '需要你亲手点一下才能生成。',
  model_failed: '模型没有写出来，点一下重试。',
  input_too_long: '聊天记录太长了，换个角色试试。',
  parse: '模型返回的格式不对，点一下重试。',
  dup: '这一节和已有的内容重复了，点一下重试。',
  character_not_granted: '这个角色没有授权给本 App，请重新挑选。',
  invalid_argument: '内容不合规矩，没有写进去。',
  unavailable: '这项能力暂时不可用。',
  output_limit: '模型把输出额度用完了还没写出来，点一下重试，或在设置里关掉思考。',
};
const WERR = {
  denied: '这次没有写进去。',
  not_user_triggered: '请再点一下按钮。',
  character_not_granted: '这个角色用不了了，请重新挑选。',
};

const S = {
  ch: null, user: null, chat: '', wb: [], data: null, canSave: true, chars: [], reactEmo: 'rand', kTick: 0, wbusy: false, showSrch: false, scOpen: {},
  settings: { len: 'rand', custom: '', me: { name: '', bio: '' }, co: [], cc: false, pal: '#990000', gore: false },
  chap: 1, cmAnon: false, reactWho: null, confirmClean: false,
  sel: null, cardFull: false, tidyOpen: false, pdel: false, cfm: '', cfmP: -1,
  view: 'works', open: null, busy: false, msg: '', showFilter: false, confirmRegen: false,
  filter: { cat: '', rating: '', status: '', tag: '', q: '', sort: 'new' },
};

const CSS = [
  'html, body { background: #fbf8f1; }',
  '.app { color: #2a2a2a; font-family: Georgia, "Songti SC", "Noto Serif CJK SC", serif; font-size: 15px; line-height: 1.6; }',
  '.top { background: #900; color: #fff; padding: 10px 52px 0 12px; }',
  '.top h1 { margin: 0 0 6px; font-size: 18px; font-weight: normal; }',
  '.nav { display: flex; gap: 2px; margin-right: -40px; }',
  '.nav button { flex: 1; min-width: 0; min-height: 48px; padding: 4px 0; border: 0; background: none; color: #fff; font: inherit; font-size: 14px; line-height: 1.25; }',
  '.nav button small { font-size: 12px; }',
  '.nav button.on { background: #fbf8f1; color: #900; }',
  '#msg { position: sticky; top: 0; z-index: 5; padding: 8px 12px; background: #f3e7c9; border-bottom: 1px solid #d9c89a; font-size: 14px; }',
  '.page { padding: 10px 12px 28px; }',
  'button { font: inherit; }',
  'button.lnk { background: none; border: 0; padding: 4px 0; color: #900; text-decoration: underline; text-align: left; min-height: 32px; }',
  'button.lnk.b { font-weight: bold; font-size: 16px; }',
  'button.lnk.tag { font-size: 13px; margin-right: 10px; min-height: 28px; }',
  'button.act { min-height: 44px; padding: 0 12px; border: 1px solid #aaa; border-radius: 3px; background: #eee; color: #222; font-size: 14px; margin: 4px 6px 4px 0; }',
  'button.act.on { background: #900; color: #fff; border-color: #900; }',
  'button.act.wide { display: block; width: 100%; height: auto; padding: 8px 12px; text-align: left; line-height: 1.5; }',
  'button.act:disabled, button.lnk:disabled { opacity: 0.5; }',
  'button.mark { min-width: 36px; min-height: 36px; border: 0; background: none; color: #c0341d; font-size: 14px; }',
  '.work { border: 1px solid #bbb; background: #fff; padding: 8px 10px; margin: 10px 0; }',
  '.meta { font-size: 13px; color: #555; }',
  '.rt { display: inline-block; padding: 0 6px; color: #fff; font-size: 12px; }',
  '.rG { background: #5a9a1c; } .rT { background: #c9a400; } .rM { background: #d97000; }',
  '.sum { margin: 6px 0 4px; padding-left: 10px; border-left: 3px solid #ddd; font-size: 14px; }',
  '.stats { font-size: 12px; color: #666; }',
  '.panel { border: 1px solid #bbb; background: #f4f0e6; padding: 8px 10px; margin: 8px 0; }',
  '.panel label { display: block; font-size: 13px; color: #444; margin-top: 6px; }',
  'select { width: 100%; padding: 8px; font-size: 16px; border: 1px solid #aaa; background: #fff; }',
  'textarea { width: 100%; padding: 8px; font-size: 16px; line-height: 1.6; font-family: inherit; border: 1px solid #aaa; background: #fff; }',
  'h2 { font-size: 19px; margin: 8px 0 2px; font-weight: normal; }',
  'h3 { font-size: 15px; margin: 18px 0 6px; border-bottom: 1px solid #bbb; padding-bottom: 2px; }',
  '.note { background: #f4f0e6; border: 1px solid #ddd; padding: 6px 10px; margin: 8px 0; font-size: 14px; }',
  '.text p { margin: 0 0 12px; text-indent: 2em; font-size: 16px; line-height: 1.95; }',
  '.anno { margin: 0 0 12px; padding: 8px 10px; border-left: 3px solid #c0341d; background: #fff3ef; font-size: 14px; line-height: 1.7; color: #5a2a22; white-space: pre-wrap; }',
  '.react { margin: 10px 0; padding: 8px 10px; border: 1px solid #c9b88a; background: #fffaf0; white-space: pre-wrap; font-size: 14px; line-height: 1.8; }',
  '.cm { border-top: 1px solid #ddd; padding: 8px 0; font-size: 14px; }',
  '.cm .rp { margin: 4px 0 0 14px; padding-left: 8px; border-left: 2px solid #ccc; color: #444; }',
  '.muted { color: #777; font-size: 13px; }',
  '.empty { text-align: center; padding: 30px 10px; color: #666; }',
  '.rE { background: #b00020; }',
  '.totop { position: fixed; right: 14px; bottom: 18px; width: 44px; height: 44px; border-radius: 22px; border: 0; background: #900; color: #fff; font-size: 20px; opacity: 0.9; z-index: 9; }',
  '.totop[hidden] { display: none; }',
  '.rbox { margin: 6px 0 4px 14px; }',
  '.cm .who { color: #900; }',
  'input.txt { width: 100%; box-sizing: border-box; padding: 8px; font-size: 16px; border: 1px solid #aaa; background: #fff; font-family: inherit; }',
  '.row { display: flex; gap: 6px; align-items: center; margin: 6px 0; }',
  '.row input.txt { flex: 1; min-width: 0; }',
  'button.kthx { display: block; width: 100%; margin: 8px 0; padding: 8px 10px; border: 1px dashed #c9b88a; background: #fffaf0; color: #5a4a22; text-align: left; font-size: 14px; line-height: 1.7; animation: kin 0.4s ease; }',
  'button.kthx[hidden] { display: none; }',
  '@keyframes kin { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }',
  '.badge { display: inline-block; padding: 0 6px; margin-right: 6px; border: 1px solid #900; color: #900; font-size: 12px; }',
  '.srow { border-top: 1px solid #ddd; padding: 6px 0; }',
  '.gift { color: #900; font-size: 13px; }',
  'button.lnk.strike { color: #888; text-decoration: line-through; }',
  '.offer { border: 1px solid #c9b88a; background: #fffaf0; padding: 8px 10px; margin: 8px 0; }',
  '.sn { border-radius: 2px; }',
  '.selp { margin: 6px 0 16px; padding: 8px 10px; border: 1px solid #900; background: #fffdf8; text-indent: 0; }',
  '.chars { margin: 6px 0; font-size: 20px; line-height: 2.4; }',
  '.cx { display: inline-block; min-width: 30px; padding: 2px 4px; margin: 1px; text-align: center; border: 1px solid #ddd; background: #fff; border-radius: 3px; }',
  '.selq { margin: 6px 0; padding: 6px 8px; border-left: 3px solid #900; background: #f4f0e6; font-size: 14px; line-height: 1.7; }',
  'button.sw { width: 36px; height: 36px; border-radius: 18px; border: 2px solid #fff; box-shadow: 0 0 0 1px #aaa; margin: 4px 8px 4px 0; color: #fff; font-size: 16px; padding: 0; vertical-align: middle; }',
  'input[type=color] { width: 44px; height: 36px; padding: 0; border: 1px solid #aaa; vertical-align: middle; background: #fff; }',
  '.qitem { margin: 12px 0; border-top: 1px dashed #bbb; padding-top: 6px; }'
].join('\n');

const st = document.createElement('style');
st.textContent = CSS;
document.head.appendChild(st);
const root = document.createElement('div');
root.className = 'app';
document.body.appendChild(root);
const topB = document.createElement('button');
topB.className = 'totop';
topB.textContent = '↑';
topB.setAttribute('aria-label', '回到顶部');
topB.hidden = true;
document.body.appendChild(topB);
function goTop() { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
topB.addEventListener('click', goTop);
document.addEventListener('scroll', (e) => {
  const t = e.target;
  const isDoc = t === document || t === document.documentElement || t === document.body;
  const y = isDoc ? (window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0) : (t.scrollTop || 0);
  topB.hidden = y < 500;
}, true);

// ---------- 小工具 ----------
function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function btn(text, act, id, cls) {
  const b = h('button', cls || 'lnk', text);
  b.dataset.act = act;
  if (id != null) b.dataset.id = String(id);
  return b;
}
function genBtn(text, act, id, cls) {
  const b = btn(text, act, id, cls);
  b.dataset.gen = '1';
  b.disabled = S.busy;
  return b;
}
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pad = (n) => (n < 10 ? '0' + n : String(n));
function fmt(t) { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function fmtT(t) { const d = new Date(t); return fmt(t) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function cut(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) : s; }
function find(id) { return S.data.works.find((w) => w.id === id); }
function uName() { return S.user ? S.user.name : '用户'; }
function errText(e) { return ERR[e && e.message] || '出错了（' + (e && e.message) + '），稍后再试。'; }
function sel(attr, key, val, opts) {
  const s = h('select');
  s.dataset[attr] = key;
  opts.forEach((o) => { const op = h('option', null, o[1]); op.value = o[0]; s.appendChild(op); });
  s.value = val;
  return s;
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
function qMatch(w, q) {
  const hay = [w.title, w.author, w.cat, w.ship, w.summary].concat(w.tags || []).join('\n').toLowerCase();
  return String(q).toLowerCase().split(/\s+/).filter((x) => x).every((x) => hay.indexOf(x) >= 0);
}
function giftWho(g) { return g.who === 'user' ? uName() : g.who === 'both' ? S.ch.name + ' 与 ' + uName() : S.ch.name; }
function toggleEl(id) { const e = document.getElementById(id); if (e) e.hidden = !e.hidden; }
function setMsg(t) {
  S.msg = t;
  const m = document.getElementById('msg');
  if (m) { m.textContent = t; m.hidden = !t; }
}
function setBusy(v) {
  S.busy = v;
  root.querySelectorAll('[data-gen]').forEach((b) => { b.disabled = v; });
}
async function save() {
  if (!S.canSave) return false;
  try { await sully.storage.set(dkey(), S.data); return true; } catch (e) { console.warn('没存上：' + e.message); return false; }
}
async function saveAndClear() {
  const ok = await save();
  setMsg(ok ? '' : (S.canSave ? '没存上，可能是作品太多了。可以去 Account 清空一些。' : '读取旧存档失败，这次的内容不会被保存。'));
  return ok;
}
async function saveSettings() {
  try { await sully.storage.set('settings', S.settings); return true; } catch (e) { console.warn('设置没存上：' + e.message); return false; }
}
async function gen(opts) {
  if (S.busy) throw new Error('busy');
  setBusy(true);
  try { const r = await sully.model.generate(opts); return r.text; } finally { setBusy(false); }
}
function parse(text) {
  const s = String(text).replace(/`{3}(?:json)?/gi, ' ').replace(/\s*\n\s*/g, ' ');
  const a = s.indexOf('{');
  if (a < 0) throw new Error('parse');
  const b = s.lastIndexOf('}');
  if (b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { /* 往下试着修复被截断的 JSON */ } }
  const fixed = repairJson(s.slice(a));
  if (fixed && typeof fixed === 'object') return fixed;
  throw new Error('parse');
}
// 输出被截断、JSON 不完整时，尽量把已经写好的正文段落捞出来
function salvageBody(text) {
  const s = String(text).replace(/\s*\n\s*/g, ' ');
  const k = s.indexOf('"body"');
  if (k < 0) return null;
  let i = s.indexOf('[', k);
  if (i < 0) return null;
  i += 1;
  const out = [];
  while (i < s.length) {
    const c = s[i];
    if (c === ']') break;
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && !(s[j] === '"' && s[j - 1] !== '\\')) j++;
      const raw = s.slice(i + 1, j);
      if (j >= s.length && raw.length < 40) break;
      try { out.push(JSON.parse('"' + raw + '"')); } catch (e) { out.push(raw); }
      i = j + 1;
    } else i += 1;
  }
  return out;
}

// ---------- 字数规划 ----------
function pickTarget() {
  const v = S.settings.len;
  if (v === 'rand') return ri(10, 50) * 100;
  const n = parseInt(v, 10);
  return n > 0 ? n : 1500;
}
function secPlan(target) {
  const n = Math.max(1, Math.ceil(target / SEC));
  return { n: n, per: Math.round(target / n) };
}

// ---------- 提示词 ----------
const MATURE = 'AO3 上成人向（M/E 级）作品占相当大的比例，这个社区也一样：每一批新作品里以 M 或 E 级为主，可以是有剧情的成人情感（Porn with Plot），也可以是偏重亲密场景的 PWP。M/E 级的正文可以直接、具体、完整地写出亲密行为本身：欲望、身体、性器官、触碰、节奏、体位、体液、气息、声音、主动权、事前的试探与事后的余温都要写透；用直白、明确、露骨的语言，不忌粗俗或明确的器官词汇，不回避生理细节，不淡出、不留白、不省略、不打码、不遮挡、不用隐晦比喻替代，也不以切镜头跳过；性爱场景必须写出完整过程与细节。亲密场景同样要有人物性格、对白和关系推进，不把人物写成没有人格的欲望工具。G/T 级则不写亲密场景。\n';
const RULES = '规则：人物均为成年人（若角色设定里的年龄不足18岁、或明显是未成年人，则一律不写恋爱与亲密内容，只写友情、亲情或日常）；同人作品是他人的想象，与正式剧情相区分。绝不出现：未成年人的任何性内容、强奸或非自愿（Rape/Non-Con）及其浪漫化、Dubcon。\n' + MATURE;
const RTG = {
  G: '本篇为 G 级全年龄：没有任何情欲或露骨的暴力描写，亲密最多到牵手、拥抱、额头相抵，重在日常、情绪与陪伴。',
  T: '本篇为 T 级：可以有亲吻和暧昧的氛围，但不写露骨的亲密内容。',
  M: '本篇为 M 级：直接、明确、具体地写情欲与亲密场景，细节完整，不淡出、不留白。',
  E: '本篇为 E 级成人向：按上述成人向规则直接、具体、完整地写出亲密场景，不回避、不省略、不淡出、不打码、不遮挡，要有人物性格与对白。',
};
const TAGGUIDE = '每篇作品按 AO3 的标签体系填写：Rating 分级（G 大众、T 青少年、M 成熟、E 成人）；Archive Warnings 内容警告（只能从「无警告适用」「作者选择不使用警告」「主要角色死亡」「详细暴力描写」里选 1 到 2 个）；Relationship 配对（A/B 表示恋爱关系，A & B 表示友情亲情等非恋爱关系，多人可写 A/B/C）；Additional Tags 附加标签由作者自由填写，常见的有：Fluff、Angst、Hurt/Comfort、Slow Burn、Alternate Universe、ABO、Fix-It、Established Relationship、Enemies to Lovers、Friends to Lovers、Mutual Pining、Unrequited Love、Found Family、Time Travel、Soulmate AU、Genderswap、Arranged Marriage、MPreg、Polyamory、One Shot、Drabble、Epistolary、PWP、Porn with Plot、Hurt/No Comfort、No Beta We Die Like Men、Dead Dove: Do Not Eat 等，也可以写作者自己的吐槽长句；不要全部照抄这个清单，混着用，每篇的组合不同。成人向作品可以按实际内容打 PWP、Porn with Plot 等标签。\n';
const JSONRULE = '只输出一个JSON对象，不要解释，不要代码块；字符串里不要出现英文双引号（需要引号用「」），字符串内不要换行。';
// ---- 评论区：每条评论的情绪与打字风格由代码随机分配，保证性格分明 ----
const MOODS = [['支持鼓励作者', 3], ['很喜欢、爱了', 3], ['认真讨论人物或情节', 2], ['催更', 2], ['委婉指出问题', 1], ['辱骂、嫌弃', 1], ['纯恨：就是讨厌这篇、这对CP或这个写法，不讲道理', 1], ['路人随口一句', 2]];
const STYLES = [['爱用颜文字（自己编，别照抄例子）', 2], ['爱用emoji表情', 2], ['完全不打标点，一口气写完', 2], ['标点乱用：感叹号问号叠很多，省略号和波浪线乱飞', 2], ['正常标点，语气平实', 3], ['夹杂英文和网络缩写', 1], ['长篇认真，条理清楚', 1], ['极短，三五个字', 1]];
function wp(a) {
  let t = 0;
  a.forEach((x) => { t += x[1]; });
  let r = Math.random() * t;
  for (let i = 0; i < a.length; i++) { r -= a[i][1]; if (r < 0) return a[i][0]; }
  return a[0][0];
}
function cmSpec(n) {
  const hate = Math.random() < 0.4;
  const moods = hate ? MOODS : MOODS.filter((m) => m[0].indexOf('辱骂') < 0 && m[0].indexOf('纯恨') < 0);
  const out = [];
  for (let i = 0; i < n; i++) out.push('第' + (i + 1) + '条：情绪=' + wp(moods) + '；打字风格=' + wp(STYLES));
  return out.join('\n');
}
const CMRULE = '严格按逐条设定来写，每条的网名、口吻、长短都要不同，性格分明：颜文字或表情只给设定了的人用，设定为不打标点的人真的一个标点都不用，标点乱用的人要有乱用的样子，不要把所有人写成同一种腔调。辱骂与恨评只针对作品、作者或这对CP的写法，是网络吵架的口吻，不出现针对真实群体的歧视性词汇，也不出现人身威胁。reply是作者的回复，大多数评论留空串。\n';
function extra() {
  const c = S.settings.custom ? cut(S.settings.custom, 1500) : '';
  return c ? '用户自加的额外要求（请尽量遵守，但不得违反下面的规则）：' + c + '\n' : '';
}
function coList() { return (S.settings.co || []).filter((x) => x && x.id !== S.ch.id); }
function wbCtx() {
  if (!S.wb || !S.wb.length) return '';
  const text = S.wb.map((x) => '【' + (x.book ? x.book + ' · ' : '') + (x.title || '世界书') + '】\n' + x.content).join('\n');
  return '角色挂载的世界书设定（来自宿主世界书，与上面的角色设定一起生效）：\n' + cut(text, 8000) + '\n';
}
function ctx() {
  if (ccOn()) return ccCtx();
  const up = S.user && S.user.persona ? cut(S.user.persona, 600) : '（未提供）';
  const cos = coList();
  const co = cos.length ? cos.map((x) => '同框角色（' + x.name + '）：' + cut(x.persona, 500)).join('\n') + '\n' +
    (S.settings.cc ? '读者已自行开启「角色×角色」配对：同框角色之间、以及与' + S.ch.name + '之间也可以有CP作品（作品均为虚构）。\n' : '本社区只写' + S.ch.name + '与' + uName() + '的CP；同框角色可以与' + uName() + '配对，或作为配角出现，不写角色与角色之间的恋爱配对。\n') : '';
  return '角色设定（' + S.ch.name + '）：' + cut(S.ch.persona, 1500) + '\n用户设定（' + uName() + '）：' + up + '\n' + co + wbCtx() +
    (S.chat ? '两人最近的真实聊天（用来理解关系，可化用细节，不要照抄）：\n' + S.chat + '\n' : '');
}
function base() {
  if (ccOn()) return '你是一个虚构同人创作社区里的多位作者。社区里很受欢迎的是这几位角色之间的CP与群像：' + pairNames() + '。\n' + ctx() + extra() + RULES + JSONRULE;
  return '你是一个虚构同人创作社区里的多位作者。社区里有一对很受欢迎的CP：' + S.ch.name + '（角色）与' + uName() + '（用户）。\n' +
    ctx() + extra() + RULES + JSONRULE;
}
function baseChar() {
  if (ccOn()) return '你现在是' + S.ch.name + '本人，正在偷偷使用一个同人创作社区，社区里有很多写你和' + coList().map((x) => x.name).join('、') + '的同人作品。\n' + ctx() + extra() + RULES + JSONRULE;
  return '你现在是' + S.ch.name + '本人，正在偷偷使用一个同人创作社区，社区里有很多写你和' + uName() + '的同人作品。\n' +
    ctx() + extra() + RULES + JSONRULE;
}
function listPrompt(hint) {
  const have = S.data.works.slice(-30).map((w) => '《' + w.title + '》').join('、');
  const cos = coList();
  const n = S.ch.name;
  return '请生成6篇风格迥异的原创同人作品的信息，要像 AO3 上真实的作品页。' + TAGGUIDE +
    '类别（cat）从这些里选且尽量不重复：' + CATS.filter((c) => S.settings.gore || c !== '暗黑血腥').join('、') + '。' +
    '作者各不相同，用匿名ID，文风、视角、对两人关系的理解都不同。标题要有文学感，可中可英。' +
    '每篇的附加标签数量不要固定：有的3个，有的6个，有的10个，在3到10个之间随意；标签要具体、有同人圈的味道，可以是短语或长句，比如关系走向、梗、视角、情绪、作者的吐槽。' +
    (S.settings.gore ? '读者开启了「暗黑血腥」专区：这6篇里至少 2 篇为暗黑血腥向（cat 填「暗黑血腥」，rating 填 E，warn 选「详细暴力描写」，可再加「主要角色死亡」，标签写 Horror、Gore、Graphic Depictions Of Violence、Body Horror、Dead Dove: Do Not Eat 之类），其余仍按下面的分级写。' : '') + '这6篇的分级以成人向为主：至少 4 篇为 E 或 M 级（以 E 级为主，正文直接、露骨、完整地描写亲密场景，不淡出、不留白、不省略细节），其余可为 T 或 G 级作为调剂；约三分之一是连载（chapters 填 2 到 8，status 连载或完结均可），其余是一发完结（chapters 填 1，status 完结）。' +
    (ccOn() ? ccListClause() : cos.length ? '同框角色：' + cos.map((x) => x.name).join('、') + '。约三分之一的作品让他们出现（与' + uName() + '配对，或作为重要配角' + (S.settings.cc ? '；也可以是' + n + '与他们的CP' : '') + '），ship 标签相应写成 A/B、A/B/C 等。' : '') +
    (have ? '社区里已有这些作品，新作品的标题、题材、设定都不要和它们重复：' + have + '。' : '') +
    (hint ? '这一批作品要围绕读者搜索的词条「' + cut(hint, 40) + '」来写：至少一半的作品在标签或题材里直接体现这个词条（仍然遵守上面的分级与规则），其余自由发挥。' : '') +
    '输出格式：{"works":[{"title":"","author":"","cat":"","rating":"G或T或M或E","ship":"配对标签，如 A/B","warn":["内容警告"],"tags":["标签","标签"],"summary":"60字以内","chapters":1,"status":"完结或连载","style":"文风一句话"}]}';
}

// ---------- 数据 ----------
function warnOf(a) {
  const o = [];
  (Array.isArray(a) ? a : []).forEach((t) => { const v = String(t).trim(); if (WARN.indexOf(v) >= 0 && o.indexOf(v) < 0) o.push(v); });
  return o.length ? o.slice(0, 2) : ['作者选择不使用警告'];
}
function mk(x, i, now) {
  let cat = String(x.cat || '');
  if (CATS.indexOf(cat) < 0) cat = CATS.find((c) => cat.indexOf(c) >= 0) || '原著向';
  let ch = Math.max(1, Math.min(12, parseInt(x.chapters, 10) || 1));
  if (x.status !== '完结' && ch < 2) ch = ri(2, 4);
  const pub = now - ri(5, 200) * 86400000;
  const target = pickTarget();
  const tags = [];
  (Array.isArray(x.tags) ? x.tags : []).forEach((t) => {
    const v = cut(t, 40).trim();
    if (v && tags.indexOf(v) < 0 && tags.length < 12) tags.push(v);
  });
  return {
    id: 'w' + now + '_' + i,
    title: cut(x.title, 60), author: cut(x.author || '匿名作者', 30), cat: cat,
    rating: RATING[x.rating] ? x.rating : 'T',
    tags: tags,
    summary: cut(x.summary, 200), style: cut(x.style, 60), ship: cut(x.ship, 60), warn: warnOf(x.warn), ext: [], chapRead: 1,
    chapters: ch, status: x.status === '完结' ? '完结' : '连载',
    pub: pub, upd: Math.min(now, pub + ri(0, 90) * 86400000),
    target: target, sec: 0, secTotal: secPlan(target).n,
    stats: { words: target, cm: ri(3, 80), kudos: ri(40, 1800), bm: ri(10, 400), hits: ri(800, 30000) },
    body: null,
  };
}
function fresh() { return { v: 2, works: [], kudos: {}, marks: {}, history: [], reviews: {}, drafts: [], secret: null, caught: [], profile: null, searches: null, exch: [], hl: [] }; }
function upgrade(d) {
  if (!d || (d.v !== 1 && d.v !== 2) || !Array.isArray(d.works)) return fresh();
  const f = fresh();
  Object.keys(f).forEach((k) => { if (d[k] === undefined) d[k] = f[k]; });
  d.v = 2;
  d.works.forEach((w) => {
    if (w.secTotal === undefined) {
      if (w.body) { w.sec = 1; w.secTotal = 1; w.target = w.body.join('').length; }
      else { w.target = pickTarget(); w.sec = 0; w.secTotal = secPlan(w.target).n; w.stats.words = w.target; }
    }
  });
  return d;
}
function evictable(w) {
  return !w.gift && !S.data.marks[w.id] && !S.data.kudos[w.id] && !(S.data.secret && S.data.secret.items.some((i) => i.wid === w.id)) && !(S.data.hl || []).some((x) => x.wid === w.id);
}
function prune() {
  while (S.data.works.length > MAXW) {
    let i = S.data.works.findIndex((w) => !w.body && evictable(w));
    if (i < 0) i = S.data.works.findIndex((w) => evictable(w));
    if (i < 0) break;
    S.data.works.splice(i, 1);
  }
}

async function loadChar(ch) {
  S.ch = ch; S.canSave = true; S.user = null; S.chat = '';
  if (S.settings.cc && !coList().length) S.settings.cc = false;
  let d = null;
  try { d = await sully.storage.get(dkey()); } catch (e) { S.canSave = false; console.warn('读取存档失败：' + e.message); }
  S.data = upgrade(d);
  try { S.user = await sully.user.profile(); } catch (e) { if (e.message !== 'denied') console.warn(e.message); }
  try { S.chars = await sully.characters.list(); } catch (e) { S.chars = []; console.warn('读不到角色列表：' + e.message); }
  S.reactWho = null;
  S.wb = [];
  try {
    const entries = await sully.worldbook.list(ch.id);
    S.wb = (Array.isArray(entries) ? entries : [])
      .filter((x) => x && x.content && String(x.content).trim())
      .map((x) => ({ book: String(x.book || ''), title: String(x.title || ''), content: String(x.content) }));
  } catch (e) { if (e.message !== 'denied') console.warn('读不到世界书：' + e.message); }
  try {
    const rows = await sully.chat.recent(ch.id, { limit: 20 });
    const u = uName();
    S.chat = cut(rows.map((r) => (r.role === 'user' ? u : ch.name) + '：' + r.text).join('\n'), 3000);
  } catch (e) { console.warn('读不到聊天：' + e.message); }
  try { await sully.storage.set('last', ch.id); } catch (e) { /* 忽略 */ }
  S.view = 'works'; S.open = null;
  render();
  if (!S.canSave) setMsg('读取旧存档失败，这次打开的内容不会保存。');
}

// ---------- 生成 ----------
async function genList(replace, hint) {
  if (S.busy) return;
  if (!replace && S.data.works.length >= MAXW && !S.data.works.some(evictable)) {
    setMsg('作品库满了（' + MAXW + ' 篇），而且每一篇都被你点过赞或收藏了，没法自动清理。去 Account 取消一些收藏，或点「清理作品」。');
    return;
  }
  setMsg('正在向社区征稿……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'list', system: base(), prompt: listPrompt(hint), maxTokens: MT(4200) }));
    const arr = (j.works || []).filter((x) => x && x.title);
    if (arr.length < 1) throw new Error('parse');
    const now = Date.now();
    if (replace) { const dr = S.data.drafts; const pf = S.data.profile; const sr = S.data.searches; const ex = S.data.exch; const hl0 = S.data.hl; S.data = fresh(); S.data.drafts = dr; S.data.profile = pf; S.data.searches = sr; S.data.exch = ex; S.data.hl = hl0 || []; }
    const have = {};
    S.data.works.forEach((w) => { have[w.title] = true; });
    const add = arr.slice(0, 6).filter((x) => !have[cut(x.title, 60)]).map((x, i) => mk(x, i, now));
    if (!add.length) throw new Error('parse');
    S.data.works = S.data.works.concat(add);
    prune();
    S.confirmRegen = false;
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

// ---------- 章节 ----------
function chapOf(w, n) {
  if (n <= 1) return w;
  w.ext = w.ext || [];
  if (!w.ext[n - 2]) { const t = pickTarget(); w.ext[n - 2] = { body: null, annos: [], sec: 0, secTotal: secPlan(t).n, target: t }; }
  return w.ext[n - 2];
}
function peekChap(w, n) { return n <= 1 ? w : (w.ext || [])[n - 2]; }
function totalWords(w) {
  let t = (w.body || []).join('').length;
  (w.ext || []).forEach((c) => { t += (c && c.body ? c.body.join('').length : 0); });
  return t;
}

// 写第 n 章的下一节（作品第一次点开写 1-1，并带出评论区等；之后是续写或下一章）
async function writeSection(w, n) {
  const nm = S.ch.name;
  const u = uName();
  const c = chapOf(w, n);
  const idx = c.sec + 1;
  const first = idx === 1;
  const last = idx >= c.secTotal;
  const book = n === 1 && first;
  const per = Math.round(c.target / c.secTotal);
  const min = Math.round(per * 0.9);
  const done = (c.body || []).join('\n');
  const cos = coList();
  let p = '请为作品《' + w.title + '》写第 ' + n + ' 章' +
    (w.chapters > 1 ? '（作品共 ' + w.chapters + ' 章，' + (w.status === '连载' ? '目前连载中' : '已完结') + '）' : '（全文只有这一章）') +
    (c.secTotal === 1 ? '' : '的第 ' + idx + ' 节（本章共 ' + c.secTotal + ' 节）') +
    '。作者：' + w.author + '；类别：' + w.cat + '；分级：' + w.rating + '；' + (w.ship ? '配对：' + w.ship + '；' : '') +
    '文风：' + w.style + '；简介：' + w.summary + '；标签：' + w.tags.join('、') + '。\n';
  if (w.cat === '暗黑血腥') p += GORE + '\n';
  else if (RTG[w.rating]) p += RTG[w.rating] + '\n';
  if (w.gift) {
    const g = w.gift;
    p += '这是一篇 Fic Exchange 贺文（点文）：读者「' + u + '」指定的场合是「' + g.occ + '」' + (g.date ? '（日期 ' + g.date + '）' : '') + '，收礼人是' +
      (g.who === 'user' ? u : g.who === 'both' ? nm + '与' + u + '两个人' : nm) + '。点文要求：' + (g.wishes || '没有特别要求，作者自由发挥') +
      '。故事要紧扣这个场合，有仪式感和心意，是认真写给收礼人的一份礼物，不是随手一篇。\n';
  }
  if (first && n > 1) {
    const pv = peekChap(w, n - 1);
    if (pv && pv.body) p += '上一章的结尾（请自然衔接，不要重复）：' + pv.body.join('').slice(-1200) + '\n';
  }
  if (!first) p += '本章已写出的正文（请直接接着往下写，不要重复，人称、时态、文风保持一致）：\n' + done.slice(-6000) + '\n';
  let fmtS = '{';
  if (book) fmtS += '"pre":"' + (w.gift ? '作者献词，写给收礼人，说明这是接了点文写的贺文，60字内' : '作者前记，60字内，可带同人网络语气') + '",';
  fmtS += '"body":["段落","段落"],';
  if (last) fmtS += '"post":"作者后记，80字内",';
  fmtS += '"annos":[{"p":0,' + (cos.length ? '"who":"批注者的名字",' : '') + '"text":""}]';
  const cn = ri(3, 8);
  if (book) {
    fmtS += ',"comments":[{"name":"读者ID","text":"","reply":""}],"anon":{"name":"匿名ID","text":"","os":""},' +
      '"presets":["","",""],"charNote":"","charTags":["",""],"charKudos":true,"thanks":["","",""]';
  }
  fmtS += '}';
  p += '输出格式：' + fmtS + '\n';
  p += '要求：body是若干段落（每段80到200字），本节正文总计约 ' + per + ' 字，不要少于 ' + min + ' 字；必须是有具体情境、环境、动作、对白、心理和情节推进的完整小说，符合所写文风。';
  if (!last) p += '本节写到情节的一个自然停顿处，后面还有下一节，所以不要收尾、不要写结局、不要写「未完待续」。';
  else if (n < w.chapters) p += '这是本章最后一节：本章在一个小高潮或悬念处收束，后面还有第 ' + (n + 1) + ' 章，不要写成全文结局。';
  else if (w.status === '连载') p += '这是目前最新的一章，停在一个让读者想催更的地方，不要写成全文结局。';
  else if (w.chapters > 1) p += '这是全文最后一章，要让整篇完整收束（可以留余味）。';
  else p += '这是一发完结的短篇，本节要让整篇完整收束（可以留余味）。';
  p += 'annos共' + (first ? '2到3' : '1到2') + '条，p是本节内的段落序号（从0开始），text是' + nm + '读到这一段时的私人OS和小动作，40到70字，必须针对该段具体内容，不要统一害羞嘴硬，可以是认同、异议、意外、认真品评。';
  if (cos.length) p += '批注不一定都由' + nm + '写：同框角色（' + cos.map((x) => x.name).join('、') + '）也可以读到这里并留下批注，who 填他的名字；不是必须，' + nm + '仍是主力。';
  if (book) {
    p += 'comments共' + cn + '条，逐条设定如下：\n' + cmSpec(cn) + '\n' + CMRULE +
      'anon是' + nm + '用匿名账号留下的评论（指出细节、补充习惯或难得夸奖）及发送前的真实OS。' +
      'presets是三条' + u + '可以用匿名身份发的短评（各40字内，针对这篇的具体内容），依次是：夸作者对两人的理解；指出某处人物设定的偏差；询问后续或催更。' +
      'charNote是' + nm + '私下收藏这篇的具体理由，30字内；charTags是他给这篇打的私人标签，1到3个，每个8字内。' +
      'thanks是作者本人的三句小话，读者给这篇点 Kudos 时偶尔会弹出来：每句25字内，口吻符合这位作者（有的害羞、有的碎碎念、有的搞怪、有的郑重），内容是感谢点赞的读者、或写这篇时的一点小心情，三句各不相同，不要出现读者的名字。';
  }
  const raw = await gen({ purpose: n === 1 && first ? 'read' : 'more', system: base(), prompt: p, maxTokens: MT(book ? 5200 : 4000) });
  let j;
  try { j = parse(raw); } catch (e) {
    const sb = salvageBody(raw);
    if (!sb || sb.length < (first ? 2 : 1)) throw new Error('parse');
    j = { body: sb };
  }
  const raw0 = (Array.isArray(j.body) ? j.body : []).map((x) => String(x)).filter((x) => x.trim());
  const dd = dedupe(c.body || [], raw0);
  const paras = dd.paras;
  if (paras.length < (first ? 2 : 1)) throw new Error(raw0.length > paras.length ? 'dup' : 'parse');
  const cu0 = cutsOf(c);
  const off = (c.body || []).length;
  c.body = (c.body || []).concat(paras);
  c.cuts = cu0.concat([c.body.length]);
  const annos = (Array.isArray(j.annos) ? j.annos : []).filter((a) => a && a.text && Number.isInteger(Number(a.p)) && dd.map[Number(a.p)] !== undefined)
    .map((a) => ({ p: off + dd.map[Number(a.p)], text: String(a.text), who: cut(a.who, 16) }));
  c.annos = (c.annos || []).concat(annos);
  if (book) {
    w.pre = cut(j.pre, 200);
    w.comments = (Array.isArray(j.comments) ? j.comments : []).filter((x) => x && x.text).slice(0, 10)
      .map((x) => ({ name: cut(x.name || '路过读者', 24), text: String(x.text), reply: x.reply ? String(x.reply) : '' }));
    w.anon = j.anon && j.anon.text ? { name: cut(j.anon.name || 'Guest', 24), text: String(j.anon.text), os: String(j.anon.os || '') } : null;
    w.presets = (Array.isArray(j.presets) ? j.presets : []).map((x) => cut(x, 80)).filter((x) => x.trim()).slice(0, 3);
    w.charNote = cut(j.charNote, 80);
    w.charTags = (Array.isArray(j.charTags) ? j.charTags : []).map((x) => cut(x, 12)).filter((x) => x.trim()).slice(0, 3);
    w.charKudos = j.charKudos !== false;
    w.thanks = (Array.isArray(j.thanks) ? j.thanks : []).map((x) => cut(x, 50)).filter((x) => x.trim()).slice(0, 3);
  }
  if (last && j.post) c.post = cut(j.post, 300);
  c.sec = idx;
  if (last) w.stats.words = totalWords(w);
}

async function openWork(id) {
  const w = find(id);
  if (!w || S.busy) return;
  if (!w.body) {
    setMsg('正在翻开《' + w.title + '》……（等待确认）');
    try { await writeSection(w, 1); } catch (e) { setMsg(errText(e)); return; }
  }
  const now = Date.now();
  const hs = S.data.history.find((x) => x.id === id);
  if (hs) { hs.n += 1; hs.t = now; } else S.data.history.push({ id: id, t: now, first: now, n: 1 });
  await saveAndClear();
  S.open = id; S.view = 'read'; S.chap = 1;
  render();
}

async function moreWork(id) {
  const w = find(id);
  const c = w ? peekChap(w, S.chap) : null;
  if (!w || S.busy || !c || !c.body || c.sec >= c.secTotal) return;
  setMsg('正在写第 ' + S.chap + ' 章的第 ' + (c.sec + 1) + ' 节……（等待确认）');
  try { await writeSection(w, S.chap); } catch (e) { setMsg(errText(e)); return; }
  await saveAndClear();
  render();
}

async function gotoChap(n) {
  const w = find(S.open);
  if (!w || S.busy || n < 1 || n > w.chapters) return;
  const c = peekChap(w, n);
  if (!c || !c.body) {
    setMsg('正在翻到第 ' + n + ' 章……（等待确认）');
    try { await writeSection(w, n); } catch (e) { setMsg(errText(e)); return; }
    w.chapRead = Math.max(w.chapRead || 1, n);
    await saveAndClear();
  } else setMsg('');
  S.chap = n;
  S.pdel = false; S.cfmP = -1; S.cfm = '';
  render();
  goTop();
}

// 可以来读这一篇的角色：本篇主角、同框角色、以及以前挑给本 App 的所有角色
function readerList() {
  const out = [{ id: S.ch.id, name: S.ch.name }];
  const seen = {};
  seen[S.ch.id] = true;
  coList().concat(S.chars || []).forEach((x) => {
    if (x && x.id && !seen[x.id]) { seen[x.id] = true; out.push({ id: x.id, name: x.name }); }
  });
  return out;
}
function whoList() { return readerList(); }
function readerSel() {
  const rl = readerList();
  const cur = rl.some((x) => x.id === S.reactWho) ? S.reactWho : S.ch.id;
  return sel('w', 'who', cur, rl.map((x) => [x.id, x.name]));
}

async function react(mode, rep, whoId) {
  const w = find(S.open);
  const c = w ? peekChap(w, S.chap) : null;
  if (!w || S.busy || !c || !c.body) return;
  const rl = readerList();
  const who = rl.find((x) => x.id === (whoId || S.reactWho)) || rl[0];
  const main = who.id === S.ch.id;
  const n = who.name;
  const u = uName();
  const pool = EMOS.slice(1);
  const ek = S.reactEmo || 'rand';
  const emo = ek === 'rand' ? pool[ri(0, pool.length - 1)] : (EMOS.find((x) => x[0] === ek) || pool[0]);
  // 不是主角的角色来读：补一点他和用户最近的聊天，让他知道自己和用户是什么关系
  let rel = '';
  if (!main) {
    try {
      const rows = await sully.chat.recent(who.id, { limit: 10 });
      rel = cut(rows.map((r) => (r.role === 'user' ? u : n) + '：' + r.text).join('\n'), 1200);
    } catch (e) { if (e.message !== 'denied') console.warn('读不到' + n + '的聊天：' + e.message); }
  }
  let head;
  if (main) head = '他正在偷偷读同人文《' + w.title + '》，已读到的正文：\n' + c.body.join('\n').slice(0, 9000) + '\n\n';
  else head = n + ' 被 ' + u + ' 拉来（或无意间）读了一篇同人文《' + w.title + '》。这篇写的是 ' + pairNames() + '，' + (ccOn() && coList().some((x) => x.id === who.id) ? n + ' 本人也是故事里的人之一。' : n + ' 不是故事里的人。') + '同人里的 ' + S.ch.name + ' 设定：' + cut(S.ch.persona, 400) + '\n' +
    n + ' 与 ' + u + '、与 ' + S.ch.name + ' 之间是什么关系，一律以 ' + n + ' 自己的角色设定为准，不要硬写成CP或三角，除非他的设定本身如此。' +
    (rel ? '\n' + n + ' 和 ' + u + ' 最近的聊天（用来把握他们的关系和语气）：\n' + rel : '') + '\n已读到的正文：\n' + c.body.join('\n').slice(0, 9000) + '\n\n';
  let q;
  if (mode === 'eval') q = main ? '用户点了「让' + n + '评价这篇作品」。请写他认真读完后的反应。' : u + '把这篇文推到 ' + n + ' 面前，请他评价。请写他读完后的反应。';
  else if (mode === 'read') q = u + '故意把下面这一段念给 ' + n + ' 听：「' + c.body[ri(0, c.body.length - 1)] + '」。请写他听的时候的反应。';
  else if (main) q = '用户问他：「你最喜欢哪个版本的我们？」请结合这些作品来回答：' + S.data.works.map((x) => '《' + x.title + '》').join('、') + '。';
  else q = u + '问 ' + n + '：「如果这些故事里写的是你和我，你想要哪一个版本？」请结合这些作品来回答：' + S.data.works.map((x) => '《' + x.title + '》').join('、') + '。';
  const prompt = head + q +
    '\n这次他的主要情绪是「' + emo[1] + '」，请自然地写出这种情绪，但表现方式必须符合他自己的性格，不要写成千篇一律的脸红嘴硬。' +
    '\n写一段150到250字的小剧场，包含他的动作、实际说出口的话，以及括号里没说出口的OS。要引用或讨论正文里的具体情节。只输出小剧场文字。';
  setMsg(n + '正在看……（等待确认）');
  try {
    const text = await gen({
      purpose: 'react', character: who.id, maxTokens: 700, prompt: prompt,
      system: '这是同人番外互动：社区里的作品是他人所写的想象，不是正式剧情。所有人物均为成年人；遇到成人向内容时，他的反应要贴近原文，可以直白、具体地回应其中的亲密情节，不刻意回避、不淡出、不删减露骨细节，保持人物性格与语气。\n' + extra(),
    });
    const r = { mode: mode, text: text.trim(), t: Date.now(), who: main ? '' : n, whoId: who.id, emo: emo[1] };
    putReview(w.id, r, rep);
    await save();
    setMsg('');
    renderReacts(w.id);
  } catch (e) { setMsg(errText(e)); }
}

// ---------- 把这篇带给角色：记忆、私信 ----------
function ficCard(w, note) {
  const u = uName();
  const css = '<style>.ao{border:1px solid #bbb;background:#fffdf8;color:#2a2a2a;font-size:14px;line-height:1.6}.ao .hd{background:#900;color:#fff;padding:4px 10px;font-size:12px}.ao .bd{padding:8px 10px}.ao .tt{font-weight:bold;color:#900;font-size:16px}.ao .mt{font-size:12px;color:#555}.ao .sm{margin:6px 0;padding-left:8px;border-left:3px solid #ddd}.ao .nt{margin-top:8px;padding:6px 8px;background:#fff3ef;border-left:3px solid #c0341d}</style>';
  return css + '<div class="ao"><div class="hd">Archive of Ours · 同人推荐</div><div class="bd">' +
    '<div class="tt">《' + esc(w.title) + '》</div>' +
    '<div class="mt">by ' + esc(w.author) + ' · ' + esc(RATING[w.rating]) + (w.ship ? ' · ' + esc(w.ship) : '') + (w.gift ? ' · 🎁 ' + esc(w.gift.occ) + '贺文' : '') + '</div>' +
    '<div class="mt">' + w.tags.slice(0, 8).map(esc).join('、') + '</div>' +
    '<div class="sm">' + esc(w.summary) + '</div>' +
    '<div class="nt">' + esc(u) + '：' + esc(note || '读到这一篇，想让你也看看。') + '</div>' +
    '</div></div>';
}
function sentText(w) {
  const s = w.sent;
  if (!s) return '';
  const a = [];
  if (s.mem) a.push('已记入「' + s.mem.who + '」的记忆 ' + fmtT(s.mem.t));
  if (s.dm) a.push('已私信发给「' + s.dm.who + '」 ' + fmtT(s.dm.t));
  return a.join('　') + '（可在应用管理里查看或撤销）';
}
function setWBusy(v) {
  S.wbusy = v;
  root.querySelectorAll('[data-wr]').forEach((b) => { b.disabled = v; });
}
async function writeFic(kind) {
  const w = find(S.open);
  if (!w || S.wbusy) return;
  const rl = readerList();
  const who = rl.find((x) => x.id === S.reactWho) || rl[0];
  const ta = document.getElementById('lovenote');
  const note = cut(String(ta ? ta.value : '').trim(), 200);
  const u = uName();
  setWBusy(true);
  setMsg('等待确认……（' + (kind === 'mem' ? '写入记忆' : '发送私信') + '）');
  try {
    if (kind === 'mem') {
      const content = u + ' 在同人站 Archive of Ours 上读到一篇写 ' + S.ch.name + ' 与 ' + u + ' 的同人文，很喜欢：《' + w.title + '》（作者 ' + w.author + '；分级 ' + RATING[w.rating] +
        (w.ship ? '；配对 ' + w.ship : '') + '；标签：' + w.tags.slice(0, 8).join('、') + '）。简介：' + w.summary +
        (w.gift ? '（这是 ' + u + ' 点的一篇「' + w.gift.occ + '」贺文）' : '') + (note ? '\n' + u + ' 想说：' + note : '') + '\n（同人作品是他人的想象，与正式剧情无关。）';
      await sully.write('fic-memory', { character: who.id, content: content });
    } else {
      await sully.write('fic-dm', { character: who.id, html: ficCard(w, note) });
    }
    w.sent = w.sent || {};
    w.sent[kind] = { t: Date.now(), who: who.name };
    await save();
    setMsg(kind === 'mem' ? '已记进 ' + who.name + ' 的日度记忆。' : '私信卡片已发给 ' + who.name + '。');
    const sl = document.getElementById('sentline');
    if (sl) sl.textContent = sentText(w);
  } catch (e) { setMsg(WERR[e.message] || errText(e)); } finally { setWBusy(false); }
}
function wrBtn(text, act) {
  const b = btn(text, act, null, 'act');
  b.dataset.wr = '1';
  b.disabled = S.wbusy;
  return b;
}

// ---------- 角色×角色模式 ----------
function ccOn() { return !!S.ch && !!S.settings.cc && coList().length > 0; }
function pairNames() { return ccOn() ? [S.ch.name].concat(coList().map((x) => x.name)).join('、') : S.ch.name + ' 与 ' + uName(); }
function dkey() { return (ccOn() ? 'd:cc:' : 'd:') + S.ch.id; }
function ccCtx() {
  return '角色设定（' + S.ch.name + '）：' + cut(S.ch.persona, 1500) + '\n' +
    coList().map((x) => '角色设定（' + x.name + '）：' + cut(x.persona, 800)).join('\n') + '\n' + wbCtx() +
    '这是「角色×角色」专区：读者只想看这些角色之间的故事。作品里不出现「' + uName() + '」这位读者本人，也不写任何角色与' + uName() + '的CP。作品均为虚构。\n';
}
function ccListClause() {
  const names = [S.ch.name].concat(coList().map((x) => x.name));
  return '当前是角色×角色专区，所有作品的配对都只在这些角色之间：' + names.join('、') + '。每篇至少写其中两位之间的关系（也可以是三人以上的群像），ship 写成 A/B（恋爱）或 A & B（非恋爱），不要出现「' + uName() + '」。约一半的作品以' + S.ch.name + '为主角之一，其余可以是其他角色之间的故事。';
}
async function setCC(on, stay) {
  if (S.busy || S.wbusy) return;
  if (on && !coList().length) {
    setMsg('先在 Account 里添加至少一位同框角色，再开启角色×角色模式。');
    S.view = 'acc'; S.open = null;
    render();
    return;
  }
  await save();
  S.settings.cc = on;
  await saveSettings();
  S.canSave = true;
  let d = null;
  try { d = await sully.storage.get(dkey()); } catch (e) { S.canSave = false; console.warn('读取存档失败：' + e.message); }
  S.data = upgrade(d);
  S.open = null; S.sel = null;
  S.filter = { cat: '', rating: '', status: '', tag: '', q: '', sort: 'new' };
  if (!stay) S.view = 'works';
  render();
  setMsg(S.canSave ? (on ? '已切到角色×角色专区，作品库是单独的一份。' : '已切回「你×' + S.ch.name + '」的作品库。') : '读取旧存档失败，这次的内容不会保存。');
}

// ---------- JSON 修复：输出被截断时，退回到最后一个完整的元素 ----------
function repairJson(t) {
  const stack = [];
  const snaps = [];
  let inStr = false;
  let esc1 = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (esc1) esc1 = false;
      else if (ch === '\\') esc1 = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') {
      stack.pop();
      if (stack.length) snaps.push([i + 1, stack.slice()]);
    }
  }
  snaps.sort((x, y) => (x[1].length - y[1].length) || (y[0] - x[0]));
  for (let k = 0; k < snaps.length && k < 30; k++) {
    const cand = t.slice(0, snaps[k][0]) + snaps[k][1].slice().reverse().join('');
    try { return JSON.parse(cand); } catch (e) { /* 换一个切点再试 */ }
  }
  return null;
}

// ---------- 段落去重、分节记录 ----------
function normP(s) { return String(s).replace(/[\s\u3000，。！？、；：“”‘’「」『』（）()…—~～.,!?;:"'\-]/g, ''); }
function dedupe(old, add) {
  const keys = old.map(normP);
  const out = [];
  const map = {};
  add.forEach((p, i) => {
    const k = normP(p);
    const dup = k.length >= 12 && keys.some((o) => o === k ||
      (o.length >= 20 && k.length >= 20 && (o.indexOf(k) >= 0 || k.indexOf(o) >= 0 || o.slice(0, 30) === k.slice(0, 30))));
    if (dup) return;
    keys.push(k);
    map[i] = out.length;
    out.push(p);
  });
  return { paras: out, map: map };
}
function cutsOf(c) {
  const len = (c.body || []).length;
  const k = c.sec || 0;
  if (Array.isArray(c.cuts) && c.cuts.length === k) return c.cuts.slice();
  const a = [];
  for (let i = 1; i <= k; i++) a.push(Math.round(len * i / k));
  return a;
}
// 重写本章最后一节：先拿掉，再按原来的设定重新生成；失败就原样还回去
async function redoLast() {
  const w = find(S.open);
  const n = S.chap;
  const c = w ? peekChap(w, n) : null;
  if (!w || S.busy || !c || !c.body || c.sec < 1) return;
  const snap = { body: c.body.slice(), annos: (c.annos || []).slice(), sec: c.sec, post: c.post, cuts: c.cuts };
  const book = n === 1 && c.sec === 1;
  const bs = book ? { pre: w.pre, comments: w.comments, anon: w.anon, presets: w.presets, charNote: w.charNote, charTags: w.charTags, charKudos: w.charKudos, thanks: w.thanks } : null;
  const cu = cutsOf(c);
  const keep = c.sec > 1 ? cu[c.sec - 2] : 0;
  c.body = c.body.slice(0, keep);
  c.annos = (c.annos || []).filter((a) => a.p < keep);
  c.sec -= 1;
  c.cuts = cu.slice(0, c.sec);
  delete c.post;
  setMsg('正在重写第 ' + n + ' 章的第 ' + (c.sec + 1) + ' 节……（等待确认）');
  try { await writeSection(w, n); } catch (e) {
    c.body = snap.body; c.annos = snap.annos; c.sec = snap.sec; c.cuts = snap.cuts;
    if (snap.post !== undefined) c.post = snap.post;
    if (bs) Object.assign(w, bs);
    setMsg(errText(e) + '（原来的内容还在）');
    return;
  }
  S.cfm = '';
  await saveAndClear();
  render();
}
// 删除本章最后一节（只有一节时删掉整章，但第一章第一节不能删）
async function dropLast() {
  const w = find(S.open);
  const n = S.chap;
  const c = w ? peekChap(w, n) : null;
  S.cfm = '';
  if (!w || S.busy || !c || !c.body || c.sec < 1) return;
  if (n === 1 && c.sec <= 1) { setMsg('第一章的第一节删不掉（作品的评论区等都挂在它上面），可以用「重写最后一节」。'); render(); return; }
  if (c.sec <= 1) {
    if ((w.ext || []).slice(n - 1).some((x) => x && x.body)) { setMsg('后面的章节还在，请先从最后一章往前删。'); render(); return; }
    w.ext[n - 2] = null;
    w.chapRead = Math.min(w.chapRead || 1, n - 1);
    S.chap = n - 1;
  } else {
    const cu = cutsOf(c);
    const keep = cu[c.sec - 2];
    c.body = c.body.slice(0, keep);
    c.annos = (c.annos || []).filter((a) => a.p < keep);
    c.sec -= 1;
    c.cuts = cu.slice(0, c.sec);
    delete c.post;
  }
  w.stats.words = Math.max(1, totalWords(w));
  await saveAndClear();
  render();
  goTop();
  setMsg('已删除。');
}

// ---------- 划线 / 选字 / 金句卡片 ----------
const AO3 = '#990000';
const PALS = [['#990000', 'AO3 红'], ['#c9a400', '蜜金'], ['#5a9a1c', '青草'], ['#2a6fb5', '海蓝'], ['#7b4bb7', '藕紫'], ['#d6567c', '樱粉'], ['#444444', '墨灰']];
function okHex(c) { return /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c).toLowerCase() : AO3; }
function rgba(hex, a) {
  const n = parseInt(okHex(hex).slice(1), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function lightHex(hex) {
  const n = parseInt(okHex(hex).slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.72;
}
function sentRanges(t) {
  const out = [];
  let s = 0;
  const re = /[。！？!?…]+[」』”’）)]*|\.+(?=\s)|\n/g;
  let m;
  while ((m = re.exec(t))) {
    const e = m.index + m[0].length;
    if (e > s) out.push([s, e]);
    s = e;
  }
  if (s < t.length) out.push([s, t.length]);
  return out.length ? out : [[0, t.length]];
}
function toks(para, lo, hi) {
  const out = [];
  const re = /[A-Za-z0-9]+(?:['’][A-Za-z]+)?|[\s\S]/g;
  const seg = para.slice(lo, hi);
  let m;
  while ((m = re.exec(seg))) out.push([lo + m.index, lo + m.index + m[0].length]);
  return out;
}
// 划线记录存的是 段落序号+偏移+原文；段落被删或改了序号，就按原文重新找
function locate(c, x) {
  const b = c.body || [];
  if (b[x.p] && b[x.p].slice(x.s, x.e) === x.text) return true;
  for (let i = 0; i < b.length; i++) {
    const k = b[i].indexOf(x.text);
    if (k >= 0) { x.p = i; x.s = k; x.e = k + x.text.length; return true; }
  }
  return false;
}
function fillPara(q, w, c, n, i) {
  const para = c.body[i] || '';
  const sr = sentRanges(para);
  const hs = (S.data.hl || []).filter((x) => x.wid === w.id && x.n === n && locate(c, x) && x.p === i);
  const cs = {};
  cs[0] = 1; cs[para.length] = 1;
  sr.forEach((r) => { cs[r[0]] = 1; cs[r[1]] = 1; });
  hs.forEach((x) => { cs[x.s] = 1; cs[x.e] = 1; });
  const pts = Object.keys(cs).map(Number).sort((a, b) => a - b);
  const nodes = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    if (b <= a) continue;
    let si = sr.findIndex((r) => a >= r[0] && a < r[1]);
    if (si < 0) si = 0;
    const sp = h('span', 'sn', para.slice(a, b));
    sp.dataset.act = 'sn';
    sp.dataset.id = i + '|' + si;
    const hh = hs.find((x) => a >= x.s && b <= x.e);
    if (hh) {
      sp.className = 'sn hl';
      sp.dataset.hid = hh.id;
      sp.style.background = rgba(hh.c, 0.22);
      sp.style.borderBottom = '2px solid ' + okHex(hh.c);
    }
    nodes.push(sp);
  }
  q.replaceChildren(...nodes);
  if ((c.annos || []).some((a) => a.p === i)) q.appendChild(btn(' ✦', 'anno', i, 'mark'));
  if (S.pdel) q.appendChild(btn(S.cfmP === i ? ' 确认删除？' : ' 🗑', 'delp', i, 'mark'));
}
function selCtx() {
  const s0 = S.sel;
  const w = find(S.open);
  const c = w ? peekChap(w, S.chap) : null;
  if (!s0 || !c || !c.body || !c.body[s0.p]) return null;
  const para = c.body[s0.p];
  const sr = sentRanges(para);
  s0.a = Math.max(0, Math.min(s0.a, sr.length - 1));
  s0.b = Math.max(s0.a, Math.min(s0.b, sr.length - 1));
  const lo = sr[s0.a][0];
  const hi = sr[s0.b][1];
  s0.s = Math.max(lo, Math.min(s0.s, hi));
  s0.e = Math.max(s0.s, Math.min(s0.e, hi));
  return { w: w, c: c, para: para, lo: lo, hi: hi, text: para.slice(s0.s, s0.e), ctx: para.slice(lo, hi), a: s0.s - lo, b: s0.e - lo };
}
function srcOf(k, full) {
  const f = full || S.cardFull;
  return { color: okHex(S.settings.pal), text: k.text, ctx: f ? k.ctx : k.text, a: f ? k.a : 0, b: f ? k.b : k.text.length, title: k.w.title, author: k.w.author, n: S.chap, note: S.sel ? S.sel.note : '' };
}
function hlSrc(x, full) {
  const f = full || S.cardFull;
  return { color: x.c, text: x.text, ctx: f ? x.ctx : x.text, a: f ? x.a : 0, b: f ? x.b : x.text.length, title: x.title, author: x.author, n: x.n, note: x.note };
}
// 摘录卡片：全部用行内样式，一页里放多张不同颜色的也不会串色；默认 AO3 配色
function quoteCard(o) {
  const col = okHex(o.color);
  const hd = lightHex(col) ? '#222' : '#fff';
  const ctx = String(o.ctx || o.text || '');
  const a = Math.max(0, Math.min(o.a || 0, ctx.length));
  const b = Math.max(a, Math.min(o.b == null ? ctx.length : o.b, ctx.length));
  const mid = ctx.slice(a, b) ? '<mark style="background:' + rgba(col, 0.28) + ';color:inherit;border-bottom:2px solid ' + col + '">' + esc(ctx.slice(a, b)) + '</mark>' : '';
  const q = esc(ctx.slice(0, a)) + mid + esc(ctx.slice(b));
  return '<div style="border:1px solid ' + (col === AO3 ? '#bbb' : col) + ';background:#fffdf8;color:#2a2a2a;font-size:14px;line-height:1.7;margin:6px 0">' +
    '<div style="background:' + col + ';color:' + hd + ';padding:4px 10px;font-size:12px">Archive of Ours · 摘录</div>' +
    '<div style="padding:10px 12px"><blockquote style="margin:0;padding:6px 10px;border-left:3px solid ' + col + ';background:' + rgba(col, 0.08) + ';font-size:15px">' + q + '</blockquote>' +
    '<div style="margin-top:6px;font-size:12px;color:#555">—— 《' + esc(o.title) + '》 by ' + esc(o.author) + ' · Chapter ' + (o.n || 1) + '</div>' +
    (o.note ? '<div style="margin-top:8px;padding:6px 8px;background:' + rgba(col, 0.08) + ';border-left:3px solid ' + col + '">' + esc(uName()) + '：' + esc(o.note) + '</div>' : '') +
    '</div></div>';
}
function syncNote() {
  const e = document.getElementById('selnote');
  if (e && S.sel) S.sel.note = cut(String(e.value || '').trim(), 200);
}
function renderSel() {
  const k = selCtx();
  const old = document.getElementById('selp');
  if (!k) { if (old) old.remove(); return; }
  const s0 = S.sel;
  const pal = okHex(S.settings.pal);
  const d = h('div', 'selp');
  d.id = 'selp';
  d.appendChild(h('div', 'muted', '点第一个字，再点最后一个字，选中中间这一段；再点一下重新选。'));
  const g = h('div', 'chars');
  toks(k.para, k.lo, k.hi).forEach((t) => {
    const x = k.para.slice(t[0], t[1]);
    if (x === '\n') return;
    const on = t[0] >= s0.s && t[1] <= s0.e;
    const sp = h('span', 'cx' + (on ? ' on' : ''), x === ' ' ? '\u00a0' : x);
    sp.dataset.act = 'cx';
    sp.dataset.id = t[0] + '-' + t[1];
    if (on) { sp.style.background = pal; sp.style.borderColor = pal; sp.style.color = lightHex(pal) ? '#222' : '#fff'; }
    g.appendChild(sp);
  });
  d.appendChild(g);
  const sr = sentRanges(k.para);
  const ex = h('div');
  if (s0.a > 0) ex.appendChild(btn('＋上一句', 'selprev', null, 'act'));
  if (s0.b < sr.length - 1) ex.appendChild(btn('＋下一句', 'selnext', null, 'act'));
  ex.appendChild(btn('全选这段', 'selall', null, 'act'));
  d.appendChild(ex);
  const nd = h('div');
  nd.append(btn('◀起点', 'nud', 's-', 'act'), btn('起点▶', 'nud', 's+', 'act'), btn('◀终点', 'nud', 'e-', 'act'), btn('终点▶', 'nud', 'e+', 'act'));
  d.appendChild(nd);
  d.appendChild(h('div', 'selq', k.text ? '「' + k.text + '」' : '（还没选中文字）'));
  d.appendChild(h('div', 'muted', '颜色（划线和卡片共用，默认 AO3 红，也可以自己调）：'));
  const cr = h('div');
  PALS.forEach((x) => {
    const b = h('button', 'sw', pal === x[0] ? '✓' : '');
    b.dataset.act = 'pal';
    b.dataset.id = x[0];
    b.style.background = x[0];
    b.setAttribute('title', x[1]);
    cr.appendChild(b);
  });
  const ci = h('input');
  ci.setAttribute('type', 'color');
  ci.value = pal;
  ci.dataset.pc = '1';
  cr.appendChild(ci);
  d.appendChild(cr);
  const nt = h('input', 'txt');
  nt.id = 'selnote';
  nt.setAttribute('placeholder', '批注 / 想对他说的话（可选，200字内）');
  nt.setAttribute('maxlength', '200');
  nt.value = s0.note || '';
  d.appendChild(nt);
  d.appendChild(h('div', 'muted', '让谁来看：'));
  d.appendChild(readerSel());
  d.appendChild(btn('＋ 挑选其他角色', 'pickreader', null, 'act'));
  const ops = h('div');
  ops.appendChild(genBtn('💭 他读到这句在想什么', 'qthink', null, 'act wide'));
  ops.appendChild(btn(s0.hid ? '🖍 更新划线' : '🖍 划线', 'qhl', null, 'act'));
  if (s0.hid) ops.appendChild(btn('取消划线', 'qhlx', null, 'act'));
  ops.append(wrBtn('🃏 卡片私信发给他', 'qcard'), wrBtn('🧠 记进他的记忆', 'qmem'));
  d.appendChild(ops);
  const tk = h('div', 'react', s0.th || '');
  tk.id = 'thinkbox';
  tk.hidden = !s0.th;
  d.appendChild(tk);
  d.appendChild(btn(S.cardFull ? '☑ 卡片带上整句' : '☐ 卡片只放选中的字', 'cardfull', null, 'act'));
  d.appendChild(h('div', 'muted', '卡片预览：'));
  const pv = h('div');
  pv.innerHTML = quoteCard(srcOf(k));
  d.appendChild(pv);
  d.appendChild(btn('✕ 收起', 'selx', null, 'act'));
  if (old) old.replaceWith(d);
  else {
    const pe = document.getElementById('pp' + s0.p);
    if (pe) pe.after(d);
  }
}
async function addHl() {
  const k = selCtx();
  const s0 = S.sel;
  if (!k || !k.text.trim()) { setMsg('先选中想划线的字句。'); return; }
  syncNote();
  const prev = S.data.hl || [];
  const keep = prev.filter((x) => !(x.wid === k.w.id && x.n === S.chap && x.p === s0.p && x.s < s0.e && x.e > s0.s));
  if (keep.length >= 300) { setMsg('金句本满了（300 条），先去金句本删掉一些。'); return; }
  const id = 'h' + Date.now() + ri(10, 99);
  keep.push({ id: id, wid: k.w.id, n: S.chap, p: s0.p, s: s0.s, e: s0.e, text: k.text, ctx: k.ctx, a: k.a, b: k.b, c: okHex(S.settings.pal), note: s0.note || '', title: k.w.title, author: k.w.author, t: Date.now() });
  S.data.hl = keep;
  s0.hid = id;
  await save();
  const q = document.getElementById('pp' + s0.p);
  if (q) fillPara(q, k.w, k.c, S.chap, s0.p);
  renderSel();
  setMsg('已划线，收进金句本。');
}
async function delHl() {
  const k = selCtx();
  const s0 = S.sel;
  if (!k || !s0.hid) return;
  S.data.hl = (S.data.hl || []).filter((x) => x.id !== s0.hid);
  s0.hid = null;
  await save();
  const q = document.getElementById('pp' + s0.p);
  if (q) fillPara(q, k.w, k.c, S.chap, s0.p);
  renderSel();
  setMsg('已取消划线。');
}

// ---------- 他读到这一句在想什么 ----------
async function readHead(who, w, c) {
  const n = who.name;
  const u = uName();
  const body = c.body.join('\n').slice(0, 9000);
  if (who.id === S.ch.id) return '他正在偷偷读同人文《' + w.title + '》，已读到的正文：\n' + body + '\n\n';
  let rel = '';
  try {
    const rows = await sully.chat.recent(who.id, { limit: 10 });
    rel = cut(rows.map((r) => (r.role === 'user' ? u : n) + '：' + r.text).join('\n'), 1200);
  } catch (e) { if (e.message !== 'denied') console.warn('读不到' + n + '的聊天：' + e.message); }
  return n + ' 被 ' + u + ' 拉来（或无意间）读了一篇同人文《' + w.title + '》。这篇写的是 ' + pairNames() + '，' +
    (ccOn() && coList().some((x) => x.id === who.id) ? n + ' 本人也是故事里的人之一。' : n + ' 不是故事里的人。') +
    '同人里的 ' + S.ch.name + ' 设定：' + cut(S.ch.persona, 400) + '\n' +
    n + ' 与 ' + u + '、与 ' + S.ch.name + ' 之间是什么关系，一律以 ' + n + ' 自己的角色设定为准，不要硬写成CP或三角，除非他的设定本身如此。' +
    (rel ? '\n' + n + ' 和 ' + u + ' 最近的聊天（用来把握他们的关系和语气）：\n' + rel : '') + '\n已读到的正文：\n' + body + '\n\n';
}
function putReview(wid, r, rep) {
  const arr = (S.data.reviews[wid] = S.data.reviews[wid] || []);
  const i = rep ? arr.findIndex((x) => x.t === Number(rep)) : -1;
  if (i >= 0) arr[i] = r; else arr.push(r);
}
function renderReacts(wid) {
  const box = document.getElementById('reacts');
  if (box) box.replaceChildren(...(S.data.reviews[wid] || []).map(reactNode));
}
async function thinkQuote(o, rep) {
  const w = find(S.open);
  const c = w ? peekChap(w, S.chap) : null;
  if (!w || S.busy || !c || !c.body) return;
  const rl = readerList();
  const who = rl.find((x) => x.id === (o.whoId || S.reactWho)) || rl[0];
  const main = who.id === S.ch.id;
  const n = who.name;
  const u = uName();
  const pool = EMOS.slice(1);
  const ek = S.reactEmo || 'rand';
  const emo = ek === 'rand' ? pool[ri(0, pool.length - 1)] : (EMOS.find((x) => x[0] === ek) || pool[0]);
  setMsg(n + '正在看……（等待确认）');
  try {
    const head = await readHead(who, w, c);
    const q = '读者「' + u + '」把正文里的这一处指给' + (main ? '他' : ' ' + n + ' ') + '看：「' + o.text + '」' +
      (o.ctx && o.ctx !== o.text ? '（所在的句子：「' + o.ctx + '」）' : '') + '。请写' + n + '读到这里时在想什么。';
    const prompt = head + q + '\n这次他的主要情绪是「' + emo[1] + '」，请自然地写出这种情绪，但表现方式必须符合他自己的性格，不要写成千篇一律的脸红嘴硬。' +
      '\n写一段100到200字的小剧场：他读到这里时的停顿或小动作、可能说出口的话，以及括号里没说出口的OS，重点放在这一处具体的字句上（可以抓住其中的某个词）。只输出小剧场文字。';
    const text = await gen({
      purpose: 'react', character: who.id, maxTokens: 700, prompt: prompt,
      system: '这是同人番外互动：社区里的作品是他人所写的想象，不是正式剧情。所有人物均为成年人；遇到成人向内容时，他的反应要贴近原文，可以直白、具体地回应其中的亲密情节，不刻意回避、不淡出、不删减露骨细节，保持人物性格与语气。\n' + extra(),
    });
    const r = { mode: 'quote', text: text.trim(), t: Date.now(), who: main ? '' : n, whoId: who.id, emo: emo[1], q: cut(o.text, 200), ctx: cut(o.ctx || '', 300) };
    putReview(w.id, r, rep);
    await save();
    setMsg('');
    renderReacts(w.id);
    if (!rep && S.sel) {
      S.sel.th = '【' + (main ? '' : n + '·') + '读到这一句' + (r.emo ? '·' + r.emo : '') + '】\n' + r.text;
      const tb = document.getElementById('thinkbox');
      if (tb) { tb.textContent = S.sel.th; tb.hidden = false; }
    }
  } catch (e) { setMsg(errText(e)); }
}

// ---------- 把这一句带给他：卡片私信、记忆 ----------
async function writeQuote(kind, o) {
  if (S.wbusy) return;
  const rl = readerList();
  const who = rl.find((x) => x.id === S.reactWho) || rl[0];
  const u = uName();
  setWBusy(true);
  setMsg('等待确认……（' + (kind === 'mem' ? '写入记忆' : '发送私信') + '）');
  try {
    if (kind === 'mem') {
      const content = u + ' 在同人站 Archive of Ours 读《' + o.title + '》（作者 ' + o.author + '）时，划下了这一句：「' + String(o.ctx || o.text).trim() + '」' +
        (o.text && o.text !== o.ctx ? '（特别留意的是「' + o.text + '」）' : '') + (o.note ? '\n' + u + ' 想说：' + o.note : '') + '\n（同人作品是他人的想象，与正式剧情无关。）';
      await sully.write('quote-memory', { character: who.id, content: content });
      setMsg('已记进 ' + who.name + ' 的日度记忆。');
    } else {
      await sully.write('quote-card', { character: who.id, html: quoteCard(o) });
      setMsg('摘录卡片已发给 ' + who.name + '。');
    }
  } catch (e) { setMsg(WERR[e.message] || errText(e)); } finally { setWBusy(false); }
}

// ---------- 金句本 ----------
function viewHl(p) {
  S.sel = null;
  p.appendChild(btn('← 返回收藏', 'nav', 'bm'));
  p.appendChild(h('h2', null, '📌 金句本'));
  p.appendChild(h('div', 'muted', '读文时选中文字点「划线」，就会收进这里。每一条都可以做成卡片私信发给他，或者记进他的记忆。想存成图片的话，直接给卡片截屏就行。'));
  const all = (S.data.hl || []).slice().sort((a, b) => b.t - a.t);
  if (!all.length) { p.appendChild(h('div', 'empty', '还没有划线。去读一篇文，轻点正文里的一句话试试。')); return; }
  p.appendChild(h('div', 'muted', '发给谁：'));
  p.appendChild(readerSel());
  p.appendChild(btn('＋ 挑选其他角色', 'pickreader', null, 'act'));
  p.appendChild(btn(S.cardFull ? '☑ 卡片带上整句' : '☐ 卡片只放划线的字', 'cardfull', null, 'act'));
  p.appendChild(h('div', 'muted', '共 ' + all.length + ' 条'));
  all.forEach((x) => {
    const w = find(x.wid);
    const d = h('div', 'qitem');
    const pv = h('div');
    pv.innerHTML = quoteCard(hlSrc(x));
    d.appendChild(pv);
    const row = h('div');
    if (w && w.body) row.appendChild(btn('📖 回原文', 'hljump', x.id, 'act'));
    const b1 = wrBtn('🃏 发卡片', 'hlcard');
    b1.dataset.id = x.id;
    const b2 = wrBtn('🧠 记进记忆', 'hlmem');
    b2.dataset.id = x.id;
    row.append(b1, b2, btn('🗑 删除', 'hldel', x.id, 'act'));
    d.appendChild(row);
    p.appendChild(d);
  });
}

// ---------- 彩蛋 Kudos ----------
function kudosEgg(w) {
  if (!w || Math.random() > 0.35) return;
  const box = document.getElementById('kthx');
  if (!box) return;
  const pool = w.thanks && w.thanks.length ? w.thanks : KTHX.map((t) => t.replace('{a}', w.author));
  box.textContent = '✉ 作者 ' + w.author + '：' + pool[ri(0, pool.length - 1)];
  box.hidden = false;
  const tk = ++S.kTick;
  setTimeout(() => { if (S.kTick === tk) box.hidden = true; }, 8000);
}

function presetsOf(w) { return w.presets && w.presets.length ? w.presets : DEFAULT_PRESETS; }

// ---------- 评论 ----------
function cmName() { return S.cmAnon ? '匿名网友' : (S.settings.me && S.settings.me.name ? S.settings.me.name : '路过读者'); }
function anLabel() { return (S.cmAnon ? '☑' : '☐') + ' 匿名评论（发送后显示为「匿名网友」）'; }
function whoLine() { return '以「' + cmName() + '」的身份发送' + (!S.cmAnon && !(S.settings.me && S.settings.me.name) ? '（还没设网名，可以去 Account 的「我的主页」设置）' : ''); }
function replyTarget(w, key) {
  const k = key.charAt(0);
  const i = Number(key.slice(1));
  if (k === 'c' && w.comments && w.comments[i]) return { name: w.comments[i].name, text: w.comments[i].text };
  if (k === 'a' && w.anon) return { name: w.anon.name, text: w.anon.text, isChar: true };
  if (k === 'u' && w.userCm && w.userCm[i]) return { name: w.userCm[i].name, text: w.userCm[i].text, isMe: true };
  return null;
}

async function postComment(text, to) {
  const w = find(S.open);
  if (!w || S.busy) return;
  text = cut(String(text || '').trim(), 200);
  if (!text) { setMsg('先写点什么，或者点一条现成的。'); return; }
  const n = S.ch.name;
  const anon = S.cmAnon;
  const who = cmName();
  const c = peekChap(w, S.chap) || w;
  let head;
  if (to) head = '读者「' + who + '」回复了「' + to.name + '」在《' + w.title + '》下的评论（「' + cut(to.text, 120) + '」），说：「' + text + '」。';
  else head = '一位读者「' + who + '」在《' + w.title + '》下留言：「' + text + '」。';
  const prompt = head + '\n作者：' + w.author + '，文风：' + w.style + '。作品正文摘录：' + (c.body || []).join('').slice(0, 1200) + '\n' +
    '请写两样东西：reply是' + (to ? '被回复的人（' + to.name + (to.isChar ? '，其实是' + n + '自己' : '') + '；如果是作者的评论则由作者）' : '作者') + '的回复（1到3句，符合其口吻和文风）；' +
    'react是' + n + '发现这条' + (to ? '回复' : '留言') + '时的反应小剧场（120到200字，含他的动作、实际说出口的话和括号里没说出口的OS）。' +
    (to && to.isChar ? '被回复的评论正是他自己用匿名账号留的，他看到居然有人回复了自己。' : '') +
    '他并不确定留言的人是谁' + (anon ? '' : '（对方的网名是「' + who + '」，他可以对这个网名有想法，但不能确定）') + '；如果留言里提到认识原型本人，他要对这一点有具体反应。要结合留言和作品的具体内容。\n' +
    '输出格式：{"reply":"","react":""}';
  setMsg('正在发送……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'anoncm', system: base(), prompt: prompt, maxTokens: 900 }));
    if (!j.react) throw new Error('parse');
    (w.userCm = w.userCm || []).push({ text: text, name: who, anon: anon, to: to ? { name: to.name, text: cut(to.text, 50) } : null, reply: cut(j.reply, 300), react: String(j.react), t: Date.now() });
    w.stats.cm += 1;
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

async function genMoreCm() {
  const w = find(S.open);
  if (!w || S.busy) return;
  const c = peekChap(w, S.chap) || w;
  const n = ri(3, 6);
  const have = (w.comments || []).slice(-8).map((x) => x.name + '：' + cut(x.text, 40)).join('｜');
  const prompt = '作品《' + w.title + '》（' + w.cat + '；分级 ' + w.rating + '；作者 ' + w.author + '；文风 ' + w.style + '）的正文摘录：' + (c.body || []).join('').slice(0, 1500) + '\n' +
    (have ? '已有评论（新评论不要重复这些观点和网名）：' + have + '\n' : '') +
    '请再写 ' + n + ' 条新的读者评论，逐条设定如下：\n' + cmSpec(n) + '\n' + CMRULE +
    '输出格式：{"comments":[{"name":"读者ID","text":"","reply":""}]}';
  setMsg('正在刷新评论区……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'morecm', system: base(), prompt: prompt, maxTokens: 1800 }));
    const arr = (Array.isArray(j.comments) ? j.comments : []).filter((x) => x && x.text).slice(0, 8)
      .map((x) => ({ name: cut(x.name || '路过读者', 24), text: String(x.text), reply: x.reply ? String(x.reply) : '' }));
    if (!arr.length) throw new Error('parse');
    w.comments = (w.comments || []).concat(arr);
    w.stats.cm += arr.length;
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

async function genProfile() {
  if (S.busy) return;
  const au = Array.from(new Set(S.data.works.map((w) => w.author))).slice(0, 20);
  if (au.length < 2) { setMsg('先去 Works 征稿，他才有可以订阅的作者。'); return; }
  const n = S.ch.name;
  const ws = S.data.works.slice(-15).map((w) => '《' + w.title + '》').join('、');
  const prompt = '请生成' + n + '在这个同人社区里自己注册的匿名账号资料。用户名必须符合他的性格和匿名习惯，不能直接用本名或显而易见的外号。个人简介和他在现实里的说话方式可以不同，但人格一致，60字内。\n' +
    'subs是他订阅的 3 位作者，必须从这个名单里选：' + au.join('、') + '；每位写具体的订阅理由（40字内，结合这位作者作品的特点）和他等这位作者更新时的反应（40字内，含小动作）。\n' +
    'cms是他的评论历史 2 条：on是作品名（可从这些里选：' + ws + '），text是他匿名时留下的评论（40字内）。\n' +
    '输出格式：{"name":"","bio":"","subs":[{"author":"","reason":"","wait":""}],"cms":[{"on":"","text":""}]}';
  setMsg('正在翻他的账号资料……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'profile', system: baseChar(), prompt: prompt, maxTokens: 1500 }));
    const subs = (Array.isArray(j.subs) ? j.subs : []).filter((x) => x && x.author && x.reason).slice(0, 3)
      .map((x) => ({ author: cut(x.author, 30), reason: String(x.reason), wait: String(x.wait || '') }));
    if (!j.name || !subs.length) throw new Error('parse');
    S.data.profile = {
      t: Date.now(), name: cut(j.name, 30), bio: cut(j.bio, 200), reg: Date.now() - ri(60, 500) * 86400000, subs: subs,
      cms: (Array.isArray(j.cms) ? j.cms : []).filter((x) => x && x.text).slice(0, 3).map((x) => ({ on: cut(x.on, 60), text: String(x.text) })),
    };
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

async function genSecret() {
  if (S.busy) return;
  const ws = S.data.works.slice(-40);
  if (ws.length < 2) { setMsg('先去 Works 征稿，才有东西可藏。'); return; }
  const n = S.ch.name;
  const list = ws.map((w, i) => '[' + i + '] 《' + w.title + '》（' + w.cat + '；标签：' + w.tags.slice(0, 6).join('、') + '）' + w.summary +
    (w.body ? ' 正文开头：' + w.body[0].slice(0, 80) : '')).join('\n');
  const k = Math.min(3, ws.length);
  const prompt = '社区里有这些同人作品：\n' + list + '\n请从中选 ' + k + ' 篇，是' + n + '最不愿被别人发现自己在读的：不一定是成熟情感向，也可以是过于准确地触及私人情感、过于甜蜜、或与他现实身份反差极大的。' +
    '每一篇都要写出他把它藏进「特别私人收藏夹」的具体原因，要结合这篇的具体内容，也要符合他的性格。\n' +
    '输出格式：{"items":[{"i":0,"tag":"私人标签，8字内","reason":"他自己写的收藏理由，第一人称，60到100字","os":"点开时才会看到的真实OS，40到80字"}]}';
  setMsg('正在翻他的私人收藏夹……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'secret', system: baseChar(), prompt: prompt, maxTokens: 1800 }));
    const seen = {};
    const items = (Array.isArray(j.items) ? j.items : []).filter((x) => x && x.reason && Number.isInteger(Number(x.i)) && ws[Number(x.i)] && !seen[Number(x.i)] && (seen[Number(x.i)] = true))
      .map((x) => ({ wid: ws[Number(x.i)].id, tag: cut(x.tag, 12), reason: String(x.reason), os: String(x.os || '') }));
    if (!items.length) throw new Error('parse');
    S.data.secret = { t: Date.now(), items: items };
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

async function genDraft() {
  if (S.busy) return;
  const n = S.ch.name;
  const have = S.data.drafts.map((d) => '《' + d.title + '》').join('、');
  const prompt = '请以' + n + '的身份，生成一份他自己偷偷写的同人草稿（还没有发布）。他可以用另一条世界线、另一种身份或第三人称来写自己与' + uName() + '，也可以借同人写现实里不容易直接说出口的话。' +
    '草稿要符合他的知识结构、写作能力、语言习惯和审美：不是每个人都擅长写作，可以笨拙但细节准确，可以过于严谨，可以含蓄，也可以出乎意料地细腻。' +
    (have ? '他已经有这些草稿，这次要写不同的：' + have + '。' : '') + '\n' +
    '输出格式：{"title":"","tags":["标签"],"summary":"50字内","motive":"创作动机，第一人称，60字内","body":["段落","段落"],"edits":[{"old":"旧版句子","new":"新版句子","why":"修改原因，30字内"}]}\n' +
    '要求：tags 3到8个；body总计350到600字，有具体情境、人物动作和对白；edits恰好2条，new必须是body里实际出现的句子，old是被他删掉的旧句子。';
  setMsg('正在翻他的草稿箱……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'profile', system: baseChar(), prompt: prompt, maxTokens: 2500 }));
    const body = (Array.isArray(j.body) ? j.body : []).map((x) => String(x)).filter((x) => x.trim());
    if (!j.title || body.length < 2) throw new Error('parse');
    const now = Date.now();
    S.data.drafts.unshift({
      id: 'dr' + now, t: now, title: cut(j.title, 60),
      tags: (Array.isArray(j.tags) ? j.tags : []).map((x) => cut(x, 40)).filter((x) => x.trim()).slice(0, 10),
      summary: cut(j.summary, 200), motive: cut(j.motive, 200), body: body,
      edits: (Array.isArray(j.edits) ? j.edits : []).filter((e) => e && e.old && e.new).slice(0, 3)
        .map((e) => ({ old: String(e.old), new: String(e.new), why: cut(e.why, 100) })),
    });
    S.data.drafts = S.data.drafts.slice(0, 6);
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

async function genSearches() {
  if (S.busy) return;
  const n = S.ch.name;
  const u = uName();
  const au = Array.from(new Set(S.data.works.map((w) => w.author))).slice(0, 15);
  const ws = S.data.works.slice(-15).map((w) => '《' + w.title + '》');
  const prompt = '请生成' + n + '在这个同人社区搜索框里的最近搜索记录，共 9 条，按时间从近到远。这是只有他自己知道的东西，要诚实，直面内心，不为了体面而美化。' +
    '搜什么、怎么搜、坦率到什么程度，都必须符合他的性格：克制的人可能只敲很短很冷静的词，直白的人就直白。\n' +
    'q 是搜索框里实际敲的词（中文或英文标签都可以）；kind 为 tag（词条或标签）、work（作品名）、author（作者名）三选一。大致构成：' +
    '5到6条 tag——其中至少2条是被欲望驱动搜的（比如 PWP、Porn with Plot、事后、占有欲、Praise Kink、吃醋之后的亲密、深夜失控一类的词条，直白、露骨、具体，不回避粗俗或性相关的器官词，只涉及成年人与双方自愿），' +
    '至少2条是被情绪驱动搜的（比如 虐、刀子、甜、糖、HE、BE、Hurt/Comfort、Fix-It，或者「想被哄」「想哭一场」这种直白的心情）；' +
    '1到2条 work——作品名' + (ws.length ? '，可从这些里选：' + ws.join('、') : '') + '，也可以是他听说过的虚构作品；' +
    '1到2条 author——作者名' + (au.length ? '，可从这些里选：' + au.join('、') : '') + '。\n' +
    'when 是搜索的时间点或情境，12字内，如「凌晨02:41」「刚和' + u + '聊完」「会议间隙」；why 是他当时为什么搜这个的真实OS，第一人称，30到60字，要具体；times 是这个词他搜过几次（1到6）；' +
    'del 为 true 表示他搜完又手动把这条记录删掉了（全部条目里有 1 到 2 条为 true，其余为 false）。\n' +
    '输出格式：{"items":[{"q":"","kind":"tag","when":"","why":"","times":1,"del":false}]}';
  setMsg('正在翻他的搜索记录……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'secret', system: baseChar(), prompt: prompt, maxTokens: MT(2200) }));
    const items = (Array.isArray(j.items) ? j.items : []).filter((x) => x && x.q && x.why).slice(0, 10).map((x) => ({
      q: cut(String(x.q).trim(), 40), kind: KIND[x.kind] ? x.kind : 'tag', when: cut(x.when, 20), why: String(x.why),
      times: Math.max(1, Math.min(9, parseInt(x.times, 10) || 1)), del: x.del === true,
    }));
    if (items.length < 3) throw new Error('parse');
    S.data.searches = { t: Date.now(), items: items };
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

function viewSearch(p) {
  const r = h('div', 'row');
  const i = h('input', 'txt');
  i.id = 'wq';
  i.setAttribute('maxlength', '40');
  i.setAttribute('placeholder', '搜索作品名、作者、标签…');
  i.setAttribute('enterkeyhint', 'search');
  i.value = S.filter.q || '';
  r.append(i, btn('搜索', 'dosearch', null, 'act'));
  p.appendChild(r);
  p.appendChild(btn(S.showSrch ? '▾ 收起他的最近搜索' : '👁 偷看 ' + S.ch.name + ' 的最近搜索', 'srchtog', null, 'act'));
  if (!S.showSrch) return;
  const sr = S.data.searches;
  const box = h('div', 'panel');
  box.appendChild(h('div', 'muted', '他搜索框里的最近记录。点词条，会用它在你们的作品里搜一遍；站内没有的，可以按这个词条向社区征稿。'));
  if (!sr) {
    box.appendChild(h('div', 'empty', '还没翻过。'));
    box.appendChild(genBtn('翻他的搜索记录', 'gensearch', null, 'act'));
    p.appendChild(box);
    return;
  }
  box.appendChild(h('div', 'muted', '最近翻开：' + fmtT(sr.t)));
  sr.items.forEach((it, k) => {
    const d = h('div', 'srow');
    const line = h('div');
    line.append(h('span', 'badge', KIND[it.kind] || '词条'), btn(it.q, 'sq', k, 'lnk b' + (it.del ? ' strike' : '')));
    d.appendChild(line);
    const cnt = S.data.works.filter((w) => qMatch(w, it.q)).length;
    d.appendChild(h('div', 'stats', it.when + ' · 搜过 ' + it.times + ' 次' + (it.del ? ' · 搜完又手动删掉了' : '') + ' · 站内 ' + cnt + ' 篇'));
    d.appendChild(btn('▸ 为什么搜这个', 'sw', k, 'lnk tag'));
    const an = h('div', 'anno', it.why);
    an.id = 'sw' + k;
    an.hidden = true;
    d.appendChild(an);
    box.appendChild(d);
  });
  box.appendChild(genBtn('换一批搜索记录', 'gensearch', null, 'act'));
  p.appendChild(box);
}

// ---------- 阅读现场 ----------
async function genScene(wid) {
  if (S.busy) return;
  const w = find(wid);
  const hs = S.data.history.find((x) => x.id === wid);
  if (!w || !hs) return;
  const n = S.ch.name;
  const u = uName();
  const hr = new Date(hs.t).getHours();
  const slot = hr < 5 ? '深夜' : hr < 9 ? '清晨' : hr < 12 ? '上午' : hr < 14 ? '午休' : hr < 18 ? '下午' : hr < 23 ? '晚上' : '深夜';
  const prompt = '他在 ' + fmtT(hs.t) + '（' + slot + '）偷偷读同人文《' + w.title + '》（' + w.cat + '；标签：' + w.tags.slice(0, 6).join('、') + '），这篇他一共点开过 ' + hs.n + ' 次。' +
    '正文开头：「' + (w.body || []).join('').slice(0, 300) + '」。\n' +
    '请写一段80到150字的「阅读现场」小剧场：他在什么地方、是什么状态、用什么姿势偷偷读；' + u + '突然出现时他怎么应付（具体的动作，加一两句实际说出口的话，可带括号里的OS）。' +
    '这是一个很日常的瞬间，不是大场面；时间段要和上面的「' + slot + '」吻合；怎么应付必须符合' + n + '的真实人格，不要千篇一律地脸红嘴硬，也不一定会被发现。只输出小剧场文字，不要标题。';
  setMsg('他好像没注意到你……（等待确认）');
  try {
    const text = await gen({
      purpose: 'caught', character: S.ch.id, maxTokens: 500, prompt: prompt,
      system: '这是同人番外互动：社区里的作品是他人所写的想象，不是正式剧情。所有人物均为成年人；遇到成人向内容时，他的反应要贴近原文，可以直白、具体地回应其中的亲密情节，不刻意回避、不淡出、不删减露骨细节，保持人物性格与语气。\n' + extra(),
    });
    hs.scene = { text: text.trim(), t: Date.now() };
    S.scOpen[wid] = true;
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

// ---------- Fic Exchange 点文 ----------
async function exchPost() {
  if (S.busy) return;
  const g = (id) => { const e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; };
  const occ = g('xo') || OCC[0];
  const who = g('xf') || 'char';
  const date = g('xd');
  const wishes = cut(g('xw'), 200);
  const rating = RATING[g('xr')] ? g('xr') : 'T';
  const len = g('xl') || '1500';
  const n = S.ch.name;
  const u = uName();
  const to = who === 'user' ? u : who === 'both' ? n + '与' + u + '两个人' : n;
  const prompt = '读者「' + u + '」在同人社区的 Fic Exchange（贺文征集）板块发布了一条点文：\n场合：' + occ + (date ? '（日期 ' + date + '）' : '') + '\n收礼人：' + to +
    '\n分级要求：' + rating + '（' + RATING[rating] + '）\n点文要求：' + (wishes || '没有特别要求，请作者自由发挥') + '\n' + (RTG[rating] ? RTG[rating] + '\n' : '') +
    '请生成 3 位社区作者来接单。作者用匿名ID，各不相同，有同人圈的味道；每位对这两个人和这个场合的理解、想写的角度、文风都不一样。' +
    '每位包含：author 作者ID；claim 接单留言，30字内，像在点文帖下的回复；title 打算写的贺文标题，有文学感；pitch 打算怎么写，60字内，要紧扣场合和点文要求；style 文风一句话；' +
    'cat 类别，从这些里选：' + CATS.filter((c) => S.settings.gore || c !== '暗黑血腥').join('、') + '；tags 附加标签，4到7个，不要写 Gift Fic 和 Fic Exchange（程序会自动加）。\n' +
    '输出格式：{"offers":[{"author":"","claim":"","title":"","pitch":"","style":"","cat":"","tags":["",""]}]}';
  setMsg('正在发布点文，等作者接单……（等待确认）');
  try {
    const j = parse(await gen({ purpose: 'exch', system: base(), prompt: prompt, maxTokens: MT(1800) }));
    const offers = (Array.isArray(j.offers) ? j.offers : []).filter((x) => x && x.author && x.title && x.pitch).slice(0, 3).map((x) => ({
      author: cut(x.author, 30), claim: cut(x.claim, 80), title: cut(x.title, 60), pitch: cut(x.pitch, 160), style: cut(x.style, 60), cat: cut(x.cat, 20),
      tags: (Array.isArray(x.tags) ? x.tags : []).map((t) => cut(t, 40).trim()).filter((t) => t).slice(0, 7),
    }));
    if (offers.length < 2) throw new Error('parse');
    const now = Date.now();
    S.data.exch.unshift({ id: 'x' + now, t: now, occ: occ, who: who, date: date, wishes: wishes, rating: rating, len: len, offers: offers, wid: null });
    S.data.exch = S.data.exch.slice(0, 6);
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

async function exchPick(eid, oi) {
  const ex = S.data.exch.find((x) => x.id === eid);
  const of = ex && ex.offers ? ex.offers[Number(oi)] : null;
  if (!ex || !of || S.busy) return;
  if (ex.wid && find(ex.wid)) { openWork(ex.wid); return; }
  const now = Date.now();
  const w = mk({
    title: of.title, author: of.author, cat: of.cat, rating: ex.rating, ship: S.ch.name + '/' + uName(), warn: ['无警告适用'],
    tags: ['Gift Fic', 'Fic Exchange', ex.occ].concat(of.tags), summary: of.pitch, chapters: 1, status: '完结', style: of.style,
  }, 0, now);
  const tg = parseInt(ex.len, 10) || 1500;
  w.target = tg; w.secTotal = secPlan(tg).n;
  w.pub = now; w.upd = now;
  w.stats = { words: tg, cm: ri(2, 12), kudos: ri(8, 90), bm: ri(1, 20), hits: ri(60, 600) };
  w.gift = { eid: ex.id, occ: ex.occ, who: ex.who, date: ex.date, wishes: ex.wishes };
  S.data.works.push(w);
  ex.wid = w.id;
  prune();
  await save();
  await openWork(w.id);
}

function viewExch(p) {
  p.appendChild(btn('← 返回作品列表', 'back'));
  p.appendChild(h('h2', null, 'Fic Exchange 贺文征集'));
  p.appendChild(h('div', 'muted', '给 ' + S.ch.name + ' 点一篇文。生日、纪念日、想和好的那天，发一条点文，社区作者会来接单；你挑一位，TA 就为你们写一篇贺文。写好之后，可以在文末把它记进他的记忆，或者私信发给他。'));
  const f = h('div', 'panel');
  f.appendChild(h('label', null, '场合'));
  const so = sel('x', 'o', OCC[0], OCC.map((x) => [x, x]));
  so.id = 'xo';
  f.appendChild(so);
  f.appendChild(h('label', null, '送给谁'));
  const sf = sel('x', 'f', 'char', GIFTTO);
  sf.id = 'xf';
  f.appendChild(sf);
  f.appendChild(h('label', null, '日期（可选，比如他的生日）'));
  const di = h('input', 'txt');
  di.id = 'xd';
  di.setAttribute('type', 'date');
  f.appendChild(di);
  f.appendChild(h('label', null, '点文要求（200字内）'));
  const ta = h('textarea');
  ta.id = 'xw';
  ta.setAttribute('rows', '3');
  ta.setAttribute('maxlength', '200');
  ta.setAttribute('placeholder', '例如：想看他笨拙地准备惊喜；不要太虐；结尾要有一句生日快乐。');
  f.appendChild(ta);
  f.appendChild(h('label', null, 'Rating 分级'));
  const sr = sel('x', 'r', 'T', [['G', '全年龄'], ['T', '青少年'], ['M', '成熟'], ['E', '成人']]);
  sr.id = 'xr';
  f.appendChild(sr);
  f.appendChild(h('label', null, '字数'));
  const sl = sel('x', 'l', '1500', GLEN);
  sl.id = 'xl';
  f.appendChild(sl);
  f.appendChild(genBtn('发布点文，等作者接单', 'exchpost', null, 'act'));
  p.appendChild(f);
  p.appendChild(h('h3', null, '我的点文（' + S.data.exch.length + '）'));
  if (!S.data.exch.length) p.appendChild(h('div', 'muted', '还没有发过点文。'));
  S.data.exch.forEach((ex) => {
    const d = h('div', 'work');
    d.appendChild(h('div', null, '🎁 ' + ex.occ + (ex.date ? ' · ' + ex.date : '') + ' · 送给 ' + giftWho(ex)));
    d.appendChild(h('div', 'stats', '发布于 ' + fmtT(ex.t) + ' · 分级 ' + RATING[ex.rating] + ' · 约 ' + ex.len + ' 字'));
    if (ex.wishes) d.appendChild(h('div', 'note', '点文要求：' + ex.wishes));
    const done = ex.wid ? find(ex.wid) : null;
    if (done) {
      d.appendChild(h('div', 'muted', '已选定作者：'));
      d.appendChild(btn('《' + done.title + '》', 'open', done.id, 'lnk b'));
      d.appendChild(h('span', 'muted', '  by ' + done.author + (done.body ? '' : '（还没动笔，点标题让 TA 动笔）')));
    } else {
      d.appendChild(h('div', 'muted', ex.offers.length + ' 位作者来接单了：'));
      ex.offers.forEach((o, i) => {
        const e = h('div', 'offer');
        e.appendChild(h('div', null, o.author + '：' + o.claim));
        e.appendChild(h('div', 'meta', '打算写《' + o.title + '》· ' + o.style));
        e.appendChild(h('div', 'sum', o.pitch));
        if (o.tags.length) e.appendChild(h('div', 'stats', o.tags.join(' · ')));
        e.appendChild(genBtn('请 TA 动笔', 'exchpick', ex.id + '|' + i, 'act'));
        d.appendChild(e);
      });
    }
    p.appendChild(d);
  });
}

function latestHist() {
  const hs = S.data.history.slice().sort((a, b) => b.t - a.t);
  for (let i = 0; i < hs.length; i++) if (find(hs[i].id)) return hs[i];
  return null;
}

async function genCaught() {
  if (S.busy) return;
  const hs = latestHist();
  const w = hs ? find(hs.id) : null;
  if (!w || !w.body) { setMsg('还没有浏览记录。先读一篇作品。'); return; }
  const n = S.ch.name;
  const u = uName();
  const prompt = '他正在偷偷读同人文《' + w.title + '》（' + w.cat + '；标签：' + w.tags.slice(0, 8).join('、') + '），已读到的内容开头：「' + w.body.join('').slice(0, 500) + '」。\n' +
    '这时' + u + '突然出现，撞见了他在读。请写一段300到500字的完整小场景：他在哪里、是什么状态、' + u + '怎么出现的，他的动作、实际说出口的话，以及括号里没说出口的OS。' +
    '他可以坦然分享作品、尝试转移话题、解释自己的文学兴趣、邀请' + u + '一起读、替某位作者的创作理解辩护，或者直接承认自己喜欢这篇文章；具体怎么做必须符合' + n + '的真实人格，不要千篇一律地脸红嘴硬。只输出场景文字。';
  setMsg('他好像没注意到你走过来……（等待确认）');
  try {
    const text = await gen({
      purpose: 'caught', character: S.ch.id, maxTokens: 1200, prompt: prompt,
      system: '这是同人番外互动：社区里的作品是他人所写的想象，不是正式剧情。所有人物均为成年人；遇到成人向内容时，他的反应要贴近原文，可以直白、具体地回应其中的亲密情节，不刻意回避、不淡出、不删减露骨细节，保持人物性格与语气。\n' + extra(),
    });
    S.data.caught.unshift({ wid: w.id, text: text.trim(), t: Date.now() });
    S.data.caught = S.data.caught.slice(0, 6);
    await saveAndClear();
    render();
  } catch (e) { setMsg(errText(e)); }
}

// ---------- 视图 ----------
function render() {
  const top = h('div', 'top');
  top.appendChild(h('h1', null, 'Archive of Ours'));
  const nav = h('div', 'nav');
  const cur = S.view === 'read' || S.view === 'exch' ? 'works' : S.view === 'drafts' ? 'acc' : S.view === 'hl' ? 'bm' : S.view;
  NAV.forEach((x) => {
    const b = h('button', cur === x[0] ? 'on' : '');
    b.dataset.act = 'nav';
    b.dataset.id = x[0];
    b.append(h('span', null, x[1]), h('br'), h('small', null, x[2]));
    nav.appendChild(b);
  });
  top.appendChild(nav);
  const msg = h('div', null, S.msg);
  msg.id = 'msg';
  msg.hidden = !S.msg;
  const page = h('div', 'page');
  if (!S.ch) {
    page.appendChild(h('div', 'empty', '先挑一位角色，让社区为你们写故事。'));
    page.appendChild(btn('挑选角色', 'pick', null, 'act'));
  } else if (S.view === 'read') viewRead(page);
  else if (S.view === 'bm') viewBm(page);
  else if (S.view === 'hist') viewHist(page);
  else if (S.view === 'acc') viewAcc(page);
  else if (S.view === 'drafts') viewDrafts(page);
  else if (S.view === 'exch') viewExch(page);
  else if (S.view === 'hl') viewHl(page);
  else viewWorks(page);
  root.replaceChildren(top, msg, page);
}

function blurb(w) {
  const d = h('div', 'work');
  const t = h('div');
  const tb = btn(w.title, 'open', w.id, 'lnk b');
  if (!w.body) tb.dataset.gen = '1';
  t.append(tb, h('span', 'muted', '  by ' + w.author));
  const meta = h('div', 'meta');
  meta.append(h('span', 'rt r' + w.rating, RATING[w.rating]), h('span', null, ' ' + w.cat + ' · ' + w.status + ' · 更新 ' + fmt(w.upd) +
    (w.body && w.sec < w.secTotal ? ' · 读到第 ' + w.sec + '/' + w.secTotal + ' 节' : '')));
  if (w.gift) meta.appendChild(h('span', 'gift', '  🎁 贺文'));
  const tags = h('div');
  [w.cat].concat(w.tags.filter((x) => x !== w.cat)).forEach((x) => tags.appendChild(btn(x, 'tag', x, 'lnk tag')));
  const s = w.stats;
  const wr = h('div', 'meta', '⚠ ' + (w.warn && w.warn.length ? w.warn.join(' · ') : '未标注警告'));
  if (w.ship) { wr.appendChild(h('span', null, '　')); wr.appendChild(btn(w.ship, 'tag', w.ship, 'lnk tag')); }
  d.append(t, meta, wr, tags, h('div', 'sum', w.summary),
    h('div', 'stats', '发布 ' + fmt(w.pub) + ' · Words ' + s.words + ' · Chapters ' + w.chapters + (w.status === '连载' ? '/?' : '/' + w.chapters) + ' · Comments ' + s.cm +
      ' · Kudos ' + (s.kudos + (S.data.kudos[w.id] ? 1 : 0)) + ' · Bookmarks ' + s.bm + ' · Hits ' + s.hits));
  return d;
}

function viewWorks(p) {
  const pairTxt = ccOn() ? [S.ch.name].concat(coList().map((x) => x.name)).join(' / ') : S.ch.name + ' / ' + uName();
  p.appendChild(h('h2', null, pairTxt + ' 的作品'));
  p.appendChild(h('div', 'muted', 'Relationship：' + pairTxt.replace(/ \/ /g, '/')));
  const ccp = h('div', 'panel');
  ccp.appendChild(btn((ccOn() ? '☑' : '☐') + ' 角色×角色模式', 'cctog', null, 'act wide' + (ccOn() ? ' on' : '')));
  ccp.appendChild(h('div', 'muted', ccOn()
    ? '现在是角色×角色专区：作品里没有你，每次征稿都是 ' + pairTxt + ' 之间的故事。这里的作品库和「你×' + S.ch.name + '」的分开存放，切回去不会丢。'
    : '想看自己家的角色之间的故事？开启后会自动把你摘出去，作品库换成角色×角色（要先在 Account 里添加同框角色），和「你×角色」的作品分开存放。'));
  p.appendChild(ccp);
  viewSearch(p);
  const row = h('div');
  row.append(genBtn('＋ 向社区征稿', 'genlist', null, 'act'), ccOn() ? h('span') : btn('🎁 Fic Exchange 点文', 'exch', null, 'act'), btn(S.showFilter ? '▾ 收起筛选' : '▸ 筛选与排序', 'ftoggle', null, 'act'));
  p.appendChild(row);
  p.appendChild(h('div', 'muted', '每次征稿新增 6 篇（现有 ' + S.data.works.length + ' 篇，上限 ' + MAXW + '）。满了会自动清掉没读过、没收藏的旧作品；你收藏或点过赞的不会被清。'));
  if (S.showFilter) {
    const f = h('div', 'panel');
    f.appendChild(h('label', null, '类别'));
    f.appendChild(sel('f', 'cat', S.filter.cat, [['', '全部'], ['原著向', '原著向'], ['原著分歧', '原著分歧'], ['成熟情感向', '成熟情感向'], ['成人向', '成人向'], ['慢热', '慢热'], ['AU', 'AU（全部）'], ['日常', '日常'], ['角色研究', '角色研究'], ['匿名作品', '匿名作品'], ['暗黑血腥', '暗黑血腥（R18G）']]));
    f.appendChild(h('label', null, 'Rating 分级'));
    f.appendChild(sel('f', 'rating', S.filter.rating, [['', '全部'], ['G', '全年龄'], ['T', '青少年'], ['M', '成熟'], ['E', '成人']]));
    f.appendChild(h('label', null, '完结状态'));
    f.appendChild(sel('f', 'status', S.filter.status, [['', '全部'], ['完结', '完结'], ['连载', '连载中']]));
    f.appendChild(h('label', null, '排序'));
    f.appendChild(sel('f', 'sort', S.filter.sort, [['new', '最近更新'], ['kudos', 'Kudos 最多'], ['hits', 'Hits 最多']]));
    p.appendChild(f);
  }
  if (S.filter.tag) {
    const t = h('div', 'note');
    t.append(h('span', null, '标签：' + S.filter.tag + '  '), btn('✕ 清除', 'cleartag'));
    p.appendChild(t);
  }
  if (S.filter.q) {
    const t = h('div', 'note');
    t.append(h('span', null, '搜索：' + S.filter.q + '  '), btn('✕ 清除', 'clearq'));
    p.appendChild(t);
    p.appendChild(genBtn('＋ 按「' + cut(S.filter.q, 12) + '」向社区征稿', 'genlistq', null, 'act'));
  }
  if (!S.data.works.length) {
    p.appendChild(h('div', 'empty', '还没有作品。点上面的「向社区征稿」，让社区为你们写点什么。'));
    return;
  }
  const f = S.filter;
  let a = S.data.works.filter((w) =>
    (!f.cat || (f.cat === 'AU' ? w.cat.indexOf('AU') >= 0 : w.cat === f.cat)) &&
    (!f.rating || w.rating === f.rating) && (!f.status || w.status === f.status) &&
    (!f.tag || w.tags.indexOf(f.tag) >= 0 || w.cat === f.tag || w.ship === f.tag) &&
    (!f.q || qMatch(w, f.q)));
  a = a.slice().sort((x, y) => f.sort === 'kudos' ? y.stats.kudos - x.stats.kudos : f.sort === 'hits' ? y.stats.hits - x.stats.hits : y.upd - x.upd);
  p.appendChild(h('div', 'muted', '共 ' + a.length + ' 篇作品'));
  if (!a.length) p.appendChild(h('div', 'empty', '没有符合条件的作品。'));
  a.forEach((w) => p.appendChild(blurb(w)));
  p.appendChild(h('p', 'muted', '点标题会生成该作品的开头一节，较长的作品可以在文末点「继续往下读」。生成后永久保存在本机。'));
  p.appendChild(genBtn('＋ 向社区征稿', 'genlist', null, 'act'));
}

function reactNode(r) {
  const d = h('div', 'react');
  d.appendChild(h('div', 'muted', '【' + (r.who ? r.who + '·' : '') + (r.mode === 'quote' ? '读到这一句' : MODES[r.mode]) + (r.emo ? '·' + r.emo : '') + '】' + fmtT(r.t)));
  if (r.q) d.appendChild(h('div', 'selq', '「' + cut(r.q, 80) + '」'));
  d.appendChild(h('div', null, r.text));
  const ops = h('div');
  ops.append(genBtn('🎲 重roll', 'rrev', r.t, 'lnk tag'), btn('🗑 删除', 'drev', r.t, 'lnk tag'));
  d.appendChild(ops);
  return d;
}

function viewRead(p) {
  const w = find(S.open);
  const n = S.chap || 1;
  const c = peekChap(w, n);
  S.sel = null;
  p.appendChild(btn('← 返回作品列表', 'back'));
  p.appendChild(h('h2', null, w.title));
  p.appendChild(h('div', 'muted', 'by ' + w.author));
  const meta = h('div', 'meta');
  meta.append(h('span', 'rt r' + w.rating, RATING[w.rating]), h('span', null, ' ' + w.cat + ' · ' + w.status + ' · Chapter ' + n + '/' + w.chapters + (w.status === '连载' ? '+' : '') +
    (c.secTotal > 1 ? ' · 第 ' + c.sec + '/' + c.secTotal + ' 节' : '')));
  p.appendChild(meta);
  p.appendChild(h('div', 'meta', 'Archive Warnings：' + (w.warn && w.warn.length ? w.warn.join('、') : '未标注')));
  if (w.ship) { const r = h('div', 'meta', 'Relationship：'); r.appendChild(btn(w.ship, 'tag', w.ship, 'lnk tag')); p.appendChild(r); }
  const tags = h('div');
  w.tags.forEach((x) => tags.appendChild(btn(x, 'tag', x, 'lnk tag')));
  p.appendChild(tags);
  if (w.gift && n === 1) {
    p.appendChild(h('div', 'note', '🎁 Fic Exchange 贺文 · 场合：' + w.gift.occ + (w.gift.date ? ' · ' + w.gift.date : '') + ' · 点文人：' + uName() + ' · 献给：' + giftWho(w.gift)));
  }
  if (n === 1) {
    p.appendChild(h('div', 'note', 'Summary：' + w.summary));
    if (w.pre) p.appendChild(h('div', 'note', (w.gift ? '作者献词：' : '作者前记：') + w.pre));
  } else p.appendChild(h('h3', null, 'Chapter ' + n));
  const text = h('div', 'text');
  (c.body || []).forEach((para, i) => {
    const q = h('p');
    q.id = 'pp' + i;
    fillPara(q, w, c, n, i);
    const as = (c.annos || []).filter((a) => a.p === i);
    text.appendChild(q);
    if (as.length) {
      const an = h('div', 'anno', as.map((a) => (a.who ? a.who + '：' : '') + a.text).join('\n'));
      an.id = 'an' + i;
      an.hidden = true;
      text.appendChild(an);
    }
  });
  p.appendChild(text);
  if (c.sec < c.secTotal) {
    p.appendChild(h('div', 'muted', '本章已读约 ' + (c.body || []).join('').length + ' 字 / 全章约 ' + c.target + ' 字 · 第 ' + c.sec + '/' + c.secTotal + ' 节'));
    p.appendChild(genBtn('继续往下读（第 ' + (c.sec + 1) + ' 节）', 'more', w.id, 'act'));
  } else {
    if (c.post) p.appendChild(h('div', 'note', '作者后记：' + c.post));
    if (n < w.chapters) p.appendChild(genBtn('下一章 →（Chapter ' + (n + 1) + '）', 'chap', n + 1, 'act'));
    else p.appendChild(h('div', 'muted', w.status === '连载' ? '— 作者暂时还没有更新后面的章节 —' : '— 完 —'));
  }
  const nv = h('div');
  if (n > 1) nv.appendChild(btn('← 上一章', 'chap', n - 1, 'act'));
  nv.appendChild(btn('↑ 回到顶部', 'top', null, 'act'));
  p.appendChild(nv);
  p.appendChild(h('div', 'muted', '红色 ✦ 是 ' + S.ch.name + ' 留下的阅读批注，点开偷看。轻点正文里的任意一句，可以选字、划线、问他怎么想、做成卡片。'));
  const tr = h('div');
  tr.append(btn('✎ 整理本章（重写 / 删除）', 'tidy', null, 'act'), btn('📌 金句本 (' + (S.data.hl || []).length + ')', 'hlbook', null, 'act'));
  p.appendChild(tr);
  const tb = h('div', 'panel');
  tb.id = 'tidybox';
  tb.hidden = !S.tidyOpen;
  tb.appendChild(h('div', 'muted', '「最后一节」是本章最近生成的那一节（现在是第 ' + c.sec + ' 节）。模型抽风、段落重复时，可以重写或删掉它；重写失败的话，原来的内容会保留。'));
  tb.appendChild(genBtn('🎲 重写最后一节', 'redo', null, 'act'));
  tb.appendChild(btn(S.cfm === 'drop' ? '再点一次：确认删除最后一节' : '🗑 删除最后一节', 'droplast', null, 'act' + (S.cfm === 'drop' ? ' on' : '')));
  tb.appendChild(btn(S.pdel ? '✔ 退出逐段删除' : '✂ 逐段删除模式', 'pdel', null, 'act' + (S.pdel ? ' on' : '')));
  tb.appendChild(h('div', 'muted', '逐段删除：每一段后面会出现 🗑，点两下删掉那一段，重复的段落用这个最快。'));
  p.appendChild(tb);

  const ak = h('div');
  const kb = btn((S.data.kudos[w.id] ? '♥ 已 Kudos' : '♡ Kudos') + ' (' + (w.stats.kudos + (S.data.kudos[w.id] ? 1 : 0)) + ')', 'kudos', w.id, 'act' + (S.data.kudos[w.id] ? ' on' : ''));
  kb.id = 'bk';
  const mb = btn(S.data.marks[w.id] ? '★ 已收藏' : '☆ Bookmark', 'mark', w.id, 'act' + (S.data.marks[w.id] ? ' on' : ''));
  mb.id = 'bb';
  ak.append(kb, mb);
  p.appendChild(ak);
  const kt = h('button', 'kthx');
  kt.id = 'kthx';
  kt.dataset.act = 'kthxhide';
  kt.hidden = true;
  p.appendChild(kt);
  const hint = [];
  if (w.charKudos) hint.push('♥ ' + S.ch.name + ' 悄悄点过 Kudos');
  if (w.charNote) hint.push('他私下收藏了这篇（见 Bookmarks）');
  if (hint.length) p.appendChild(h('div', 'muted', hint.join('　')));

  p.appendChild(h('h3', null, '喜欢这一篇？带给他'));
  p.appendChild(h('div', 'muted', '记忆会写进他的日度记忆；私信是一张文章卡片，出现在你们的聊天里。写入不会让他立刻回复，每一笔都会先问你确认。'));
  p.appendChild(h('div', 'muted', '发给谁（和下面「让谁来看」同步）：'));
  p.appendChild(readerSel());
  const ln = h('textarea');
  ln.id = 'lovenote';
  ln.setAttribute('rows', '2');
  ln.setAttribute('maxlength', '200');
  ln.setAttribute('placeholder', '想对他说的话（可选，200字内）');
  p.appendChild(ln);
  const wb = h('div');
  wb.append(wrBtn('🧠 记进他的记忆', 'wmem'), wrBtn('💌 私信发给他', 'wdm'));
  p.appendChild(wb);
  const sl = h('div', 'muted', sentText(w));
  sl.id = 'sentline';
  p.appendChild(sl);

  p.appendChild(h('h3', null, '当事人正在审文'));
  p.appendChild(h('div', 'muted', '让谁来看这一篇（可以换成别的角色，比如你在别的角色账号里生成的故事，请这位来读）：'));
  p.appendChild(readerSel());
  p.appendChild(btn('＋ 挑选其他角色', 'pickreader', null, 'act'));
  p.appendChild(h('div', 'muted', '他读完的情绪：'));
  p.appendChild(sel('e', 'emo', S.reactEmo || 'rand', EMOS));
  Object.keys(MODES).forEach((k) => p.appendChild(genBtn(MODES[k], 'react', k, 'act')));
  const rs = h('div');
  rs.id = 'reacts';
  (S.data.reviews[w.id] || []).forEach((r) => rs.appendChild(reactNode(r)));
  p.appendChild(rs);

  p.appendChild(h('h3', null, 'Comments (' + (w.stats.cm) + ')'));
  const replyBox = (d, key) => {
    d.appendChild(btn('回复', 'rp', key, 'lnk tag'));
    const rb = h('div', 'rbox');
    rb.id = 'rb' + key;
    rb.hidden = true;
    const ta = h('textarea');
    ta.id = 'rt' + key;
    ta.setAttribute('rows', '2');
    ta.setAttribute('maxlength', '200');
    ta.setAttribute('placeholder', '回复（200字内）');
    const an = btn(anLabel(), 'anontog', null, 'act');
    an.dataset.anlabel = '1';
    const wl2 = h('div', 'muted', whoLine());
    wl2.dataset.cmwho = '1';
    rb.append(ta, wl2, an, genBtn('发送回复', 'rsend', key, 'act'));
    d.appendChild(rb);
  };
  (w.comments || []).forEach((cm, i) => {
    const d = h('div', 'cm');
    d.appendChild(h('div', null, cm.name + '：' + cm.text));
    if (cm.reply) d.appendChild(h('div', 'rp', '作者回复：' + cm.reply));
    replyBox(d, 'c' + i);
    p.appendChild(d);
  });
  if (w.anon) {
    const d = h('div', 'cm');
    d.appendChild(h('div', null, w.anon.name + '：' + w.anon.text));
    d.appendChild(btn('▸ 这个匿名账号……', 'anon', null, 'lnk tag'));
    const rv = h('div', 'anno', '其实是 ' + S.ch.name + '。发送前的 OS：' + w.anon.os);
    rv.id = 'anonrv';
    rv.hidden = true;
    d.appendChild(rv);
    replyBox(d, 'a');
    p.appendChild(d);
  }
  (w.userCm || []).forEach((cm, i) => {
    const d = h('div', 'cm');
    const line = h('div');
    line.append(h('span', 'who', (cm.name || 'Guest') + (cm.anon ? '' : '')), h('span', 'muted', '（你）'));
    line.append(h('span', null, (cm.to ? ' 回复 ' + cm.to.name : '') + '：' + cm.text));
    d.appendChild(line);
    if (cm.reply) d.appendChild(h('div', 'rp', (cm.to ? cm.to.name + ' / 作者' : '作者') + '回复：' + cm.reply));
    d.appendChild(btn('▸ 他发现这条评论时……', 'ucm', i, 'lnk tag'));
    const rv = h('div', 'anno', cm.react);
    rv.id = 'ur' + i;
    rv.hidden = true;
    d.appendChild(rv);
    replyBox(d, 'u' + i);
    p.appendChild(d);
  });
  p.appendChild(genBtn('继续生成评论', 'morecm', null, 'act'));

  p.appendChild(h('h3', null, '发表评论'));
  p.appendChild(h('div', 'muted', '默认用你在「我的主页」里设的网名；勾上「匿名评论」就显示为「匿名网友」。点一条现成的，或者自己写。'));
  const an0 = btn(anLabel(), 'anontog', null, 'act');
  an0.dataset.anlabel = '1';
  const wl0 = h('div', 'muted', whoLine());
  wl0.dataset.cmwho = '1';
  p.append(an0, wl0);
  presetsOf(w).forEach((t, i) => p.appendChild(genBtn(t, 'acm', String(i), 'act wide')));
  const ta = h('textarea');
  ta.id = 'cmbox';
  ta.setAttribute('rows', '3');
  ta.setAttribute('maxlength', '200');
  ta.setAttribute('placeholder', '自己写一条（200字内）');
  p.appendChild(ta);
  p.appendChild(genBtn('发送自己写的', 'acm', 'c', 'act'));
}

function viewBm(p) {
  p.appendChild(h('h2', null, 'Bookmarks'));
  p.appendChild(btn('📌 金句本 (' + (S.data.hl || []).length + ')', 'hlbook', null, 'act'));
  p.appendChild(h('h3', null, '我的收藏'));
  const mine = S.data.works.filter((w) => S.data.marks[w.id]);
  if (!mine.length) p.appendChild(h('div', 'muted', '还没有收藏。读完一篇后点 Bookmark。'));
  mine.forEach((w) => p.appendChild(blurb(w)));
  p.appendChild(h('h3', null, S.ch.name + ' 的私人收藏'));
  const his = S.data.works.filter((w) => w.body && w.charNote);
  if (!his.length) p.appendChild(h('div', 'muted', '他还没收藏什么。你读过的作品里，他看中的会出现在这里。'));
  his.forEach((w) => {
    const d = h('div', 'work');
    const hs = S.data.history.find((x) => x.id === w.id);
    d.append(btn(w.title, 'open', w.id, 'lnk b'), h('span', 'muted', '  by ' + w.author),
      h('div', 'note', 'Bookmark Notes：' + w.charNote),
      h('div', 'stats', '仅自己可见 · 收藏于 ' + (hs ? fmt(hs.first || hs.t) : '—') + ' · 你读过 ' + (hs ? hs.n : 0) + ' 次' +
        (w.charTags && w.charTags.length ? ' · 私人标签：' + w.charTags.join('、') : '')));
    p.appendChild(d);
  });

  p.appendChild(h('h3', null, '🔒 特别私人收藏夹'));
  p.appendChild(h('div', 'muted', '他最不愿被别人发现自己在读的几篇。'));
  p.appendChild(genBtn(S.data.secret ? '再翻一次（会换一批）' : '打开特别私人收藏夹', 'secret', null, 'act'));
  if (S.data.secret) {
    p.appendChild(h('div', 'muted', '最近翻开：' + fmtT(S.data.secret.t)));
    S.data.secret.items.forEach((it, i) => {
      const w = find(it.wid);
      if (!w) return;
      const d = h('div', 'work');
      d.append(btn(w.title, 'open', w.id, 'lnk b'), h('span', 'muted', '  by ' + w.author));
      if (it.tag) d.appendChild(h('div', 'stats', '私人标签：' + it.tag));
      d.appendChild(h('div', 'note', '他的收藏理由：' + it.reason));
      if (it.os) {
        d.appendChild(btn('▸ 看他当时真实的 OS', 'sos', i, 'lnk tag'));
        const o = h('div', 'anno', it.os);
        o.id = 'so' + i;
        o.hidden = true;
        d.appendChild(o);
      }
      p.appendChild(d);
    });
  }
}

function viewHist(p) {
  p.appendChild(h('h2', null, 'History'));
  const hs = S.data.history.slice().sort((a, b) => b.t - a.t);
  if (!hs.length) p.appendChild(h('div', 'muted', '还没有阅读记录。'));
  hs.forEach((x) => {
    const w = find(x.id);
    if (!w) return;
    const d = h('div', 'work');
    d.append(btn(w.title, 'open', w.id, 'lnk b'), h('span', 'muted', '  by ' + w.author),
      h('div', 'stats', '最近访问 ' + fmtT(x.t) + ' · 第 ' + (w.chapRead || 1) + ' 章' + (w.secTotal > 1 ? '（读到第 ' + w.sec + '/' + w.secTotal + ' 节）' : '') + ' · 阅读 ' + x.n + ' 次'));
    d.appendChild(x.scene ? btn('▸ 查看当时的阅读现场', 'scene', w.id, 'lnk tag') : genBtn('▸ 查看当时的阅读现场', 'scene', w.id, 'lnk tag'));
    if (x.scene) {
      const sc = h('div', 'react');
      sc.id = 'sc' + w.id;
      sc.hidden = !S.scOpen[w.id];
      sc.append(h('div', 'muted', '【阅读现场】' + fmtT(x.scene.t)), h('div', null, x.scene.text), genBtn('换一个现场', 'scene2', w.id, 'lnk tag'));
      d.appendChild(sc);
    }
    p.appendChild(d);
  });
}

function viewAcc(p) {
  p.appendChild(h('h2', null, 'My Account'));
  const d = h('div', 'work');
  d.appendChild(h('div', null, '当前角色：' + S.ch.name));
  d.appendChild(h('div', 'stats', '作品 ' + S.data.works.length + ' 篇 · 已读 ' + S.data.history.length + ' 篇 · Kudos ' +
    Object.keys(S.data.kudos).length + ' · 收藏 ' + Object.keys(S.data.marks).length + ' · 草稿 ' + S.data.drafts.length));
  p.appendChild(d);
  p.appendChild(btn('切换角色', 'pick', null, 'act'));
  viewMe(p);
  viewCo(p);
  viewGore(p);
  viewHer(p);

  p.appendChild(h('h3', null, '他的最新浏览记录'));
  const hs = latestHist();
  const lw = hs ? find(hs.id) : null;
  if (!lw) p.appendChild(h('div', 'muted', '还没有浏览记录。先读一篇作品，这里才会出现。'));
  else {
    const c = h('div', 'work');
    c.append(h('div', null, '《' + lw.title + '》'),
      h('div', 'stats', '最近访问 ' + fmtT(hs.t) + (lw.secTotal > 1 ? ' · 读到第 ' + lw.sec + '/' + lw.secTotal + ' 节' : '') + ' · 阅读 ' + hs.n + ' 次'));
    p.appendChild(c);
    p.appendChild(genBtn('走过去，看看他在读什么', 'caught', null, 'act'));
    p.appendChild(btn('打开这篇', 'open', lw.id, 'act'));
  }
  S.data.caught.forEach((c) => {
    const w = find(c.wid);
    const r = h('div', 'react');
    r.appendChild(h('div', 'muted', '【被撞见了】' + (w ? '《' + w.title + '》' : '') + ' ' + fmtT(c.t)));
    r.appendChild(h('div', null, c.text));
    p.appendChild(r);
  });

  p.appendChild(h('h3', null, '草稿箱'));
  p.appendChild(h('div', 'muted', '他自己写的、没打算发布的东西。'));
  p.appendChild(btn('▸ 翻开草稿箱（' + S.data.drafts.length + '）', 'drafts', null, 'act'));

  p.appendChild(h('h3', null, '设置'));
  const pn = h('div', 'panel');
  pn.appendChild(h('label', null, '每篇作品字数（对之后新征的稿生效）'));
  pn.appendChild(sel('s', 'len', S.settings.len, LENS));
  pn.appendChild(h('div', 'muted', '一次生成写不了太长，所以长文会分成几节，每节在文末点「继续往下读」，每节需要确认一次。'));
  p.appendChild(pn);
  p.appendChild(genBtn(S.confirmRegen ? '再点一次：清空并重新征稿' : '清空全部作品并重新征稿', 'regen', null, 'act'));
  p.appendChild(h('div', 'muted', '这个会清掉现有作品、收藏、历史（草稿箱和账号资料保留）。只想多要几篇的话，去 Works 点「向社区征稿」就行。'));
  p.appendChild(genBtn(S.confirmClean ? '再点一次：确认清理' : '清理作品（保留收藏 / Kudos / 特别收藏夹）', 'clean', null, 'act'));
  p.appendChild(h('div', 'muted', '作品库满了又想腾位置时用。只删没收藏、没点赞的作品。'));

  p.appendChild(h('h3', null, '自加提示词'));
  p.appendChild(h('div', 'muted', '写给所有生成用的额外要求，比如文风偏好、称呼、想多看的题材、要避开的内容。之后每次生成都会带上。'));
  const ta = h('textarea');
  ta.id = 'cprompt';
  ta.setAttribute('rows', '6');
  ta.setAttribute('maxlength', '1500');
  ta.setAttribute('placeholder', '例如：文风冷一点，少用感叹号；他叫她「小满」；多来点日常和暗恋视角。');
  ta.value = S.settings.custom || '';
  p.appendChild(ta);
  const rw = h('div');
  rw.append(btn('保存', 'savecp', null, 'act'), btn('清空', 'clearcp', null, 'act'));
  p.appendChild(rw);
}

function viewMe(p) {
  p.appendChild(h('h3', null, '我的主页'));
  p.appendChild(h('div', 'muted', '你在评论区用的网名。设一个不容易被认出来的，路人就不会一眼看出你是原型本人；不设的话显示为「路过读者」。'));
  const me = S.settings.me || { name: '', bio: '' };
  const pn = h('div', 'panel');
  pn.appendChild(h('label', null, '网名'));
  const i1 = h('input', 'txt');
  i1.id = 'menm';
  i1.setAttribute('maxlength', '24');
  i1.setAttribute('placeholder', '例如：夜航船上的猫');
  i1.value = me.name || '';
  pn.appendChild(i1);
  pn.appendChild(h('label', null, '个人简介（自己看的，不会影响生成）'));
  const i2 = h('textarea');
  i2.id = 'mebio';
  i2.setAttribute('rows', '2');
  i2.setAttribute('maxlength', '120');
  i2.value = me.bio || '';
  pn.appendChild(i2);
  pn.appendChild(btn('保存主页', 'saveme', null, 'act'));
  p.appendChild(pn);
  const mine = [];
  S.data.works.forEach((w) => (w.userCm || []).forEach((c) => mine.push({ w: w, c: c })));
  p.appendChild(h('div', 'muted', '我的评论：' + mine.length + ' 条'));
  mine.sort((a, b) => b.c.t - a.c.t).slice(0, 5).forEach((x) => {
    p.appendChild(h('div', 'cm', '《' + x.w.title + '》 ' + (x.c.name || '') + '：' + cut(x.c.text, 40)));
  });
}

function viewGore(p) {
  p.appendChild(h('h3', null, '暗黑血腥（R18G）'));
  p.appendChild(h('div', 'muted', '开启后，每次征稿会出现血腥、暴力、恐怖向的作品（分级 E，带「详细暴力描写」警告），也可以在筛选里单独看。所有作品均为虚构，只面向成年角色；不写性暴力和非自愿内容。默认关闭。'));
  p.appendChild(btn((S.settings.gore ? '☑' : '☐') + ' 允许暗黑血腥向', 'goretog', null, 'act wide' + (S.settings.gore ? ' on' : '')));
}
function viewCo(p) {
  const cos = coList();
  p.appendChild(h('h3', null, '同框角色（可选）'));
  p.appendChild(h('div', 'muted', '加入后，征稿时会出现有他们的作品（与你配对，或作为配角）。阅读批注和「审文」互动也可以让他们来，不是必须。最多 3 位。'));
  cos.forEach((x) => {
    const d = h('div', 'cm');
    d.append(h('span', null, x.name + '　'), btn('移除', 'rmco', x.id, 'lnk tag'));
    p.appendChild(d);
  });
  if (cos.length < 3) p.appendChild(btn('＋ 添加同框角色', 'addco', null, 'act'));
  if (cos.length) {
    const pn = h('div', 'panel');
    pn.appendChild(h('div', 'muted', '声明：本 App 制作者不支持、不推崇 CC 恋（角色×角色）。这个选项仅供喜欢此类同人的读者自行开启，所有作品均为虚构创作，与原作及正式剧情无关。'));
    pn.appendChild(btn((ccOn() ? '☑' : '☐') + ' 角色×角色模式（作品库单独存放，不含你）', 'cctog', null, 'act wide' + (ccOn() ? ' on' : '')));
    p.appendChild(pn);
  }
}

function viewHer(p) {
  p.appendChild(h('h3', null, S.ch.name + ' 的账号资料'));
  p.appendChild(genBtn(S.data.profile ? '刷新他的账号资料' : '翻开他的账号资料', 'profile', null, 'act'));
  const pr = S.data.profile;
  if (!pr) { p.appendChild(h('div', 'muted', '他自己注册的匿名账号：用户名、简介、订阅的作者、评论历史。')); return; }
  const d = h('div', 'work');
  d.appendChild(h('div', null, '用户名：' + pr.name));
  d.appendChild(h('div', 'stats', '注册于 ' + fmt(pr.reg) + ' · 订阅 ' + pr.subs.length + ' 位作者'));
  d.appendChild(h('div', 'note', '个人简介：' + pr.bio));
  p.appendChild(d);
  p.appendChild(h('div', 'muted', '订阅的作者'));
  pr.subs.forEach((x) => {
    const e = h('div', 'work');
    e.append(h('div', null, '🔔 ' + x.author), h('div', 'note', '订阅理由：' + x.reason));
    if (x.wait) e.appendChild(h('div', 'anno', '等更新时：' + x.wait));
    p.appendChild(e);
  });
  if (pr.cms && pr.cms.length) {
    p.appendChild(h('div', 'muted', '评论历史'));
    pr.cms.forEach((x) => p.appendChild(h('div', 'cm', (x.on ? '《' + x.on + '》：' : '') + x.text)));
  }
}

function viewDrafts(p) {
  p.appendChild(btn('← 返回账号', 'nav', 'acc'));
  p.appendChild(h('h2', null, 'Drafts 草稿箱'));
  p.appendChild(h('div', 'muted', S.ch.name + ' 没发布过的东西。他大概不知道你能看到。'));
  p.appendChild(genBtn(S.data.drafts.length ? '再翻一份草稿' : '翻开他的草稿本', 'gendraft', null, 'act'));
  if (!S.data.drafts.length) p.appendChild(h('div', 'empty', '还没翻过。'));
  S.data.drafts.forEach((dr, di) => {
    const d = h('div', 'work');
    d.appendChild(h('h3', null, dr.title));
    d.appendChild(h('div', 'stats', 'Unposted draft · ' + fmtT(dr.t)));
    if (dr.tags.length) d.appendChild(h('div', 'meta', 'Tags：' + dr.tags.join('、')));
    d.appendChild(h('div', 'sum', 'Summary：' + dr.summary));
    d.appendChild(h('div', 'note', '创作动机：' + dr.motive));
    const tx = h('div', 'text');
    dr.body.forEach((para) => tx.appendChild(h('p', null, para)));
    d.appendChild(tx);
    dr.edits.forEach((e, ei) => {
      d.appendChild(btn('▸ 他改过的一句（' + (ei + 1) + '）', 'edit', di + '_' + ei, 'lnk tag'));
      const x = h('div', 'anno', '旧版：' + e.old + '\n新版：' + e.new + '\n原因：' + e.why);
      x.id = 'ed' + di + '_' + ei;
      x.hidden = true;
      d.appendChild(x);
    });
    p.appendChild(d);
  });
}

// ---------- 事件 ----------
const ACT = {
  nav: (id) => { S.view = id; S.open = null; S.confirmRegen = false; S.confirmClean = false; S.pdel = false; S.cfmP = -1; S.cfm = ''; S.sel = null; render(); },
  back: () => { S.view = 'works'; S.open = null; S.pdel = false; S.cfmP = -1; S.cfm = ''; S.sel = null; render(); },
  tag: (id) => { S.filter.tag = id; S.view = 'works'; S.open = null; render(); },
  cleartag: () => { S.filter.tag = ''; render(); },
  ftoggle: () => { S.showFilter = !S.showFilter; render(); },
  genlist: () => genList(false),
  genlistq: () => genList(false, S.filter.q),
  dosearch: () => {
    const e = document.getElementById('wq');
    S.filter.q = cut(String(e ? e.value : '').trim(), 40);
    S.filter.tag = '';
    render();
  },
  clearq: () => { S.filter.q = ''; render(); },
  srchtog: () => { S.showSrch = !S.showSrch; render(); },
  gensearch: () => genSearches(),
  sq: (id) => {
    const it = S.data.searches && S.data.searches.items[Number(id)];
    if (!it) return;
    S.filter.q = it.q;
    S.filter.tag = '';
    render();
  },
  sw: (id) => toggleEl('sw' + id),
  exch: () => { S.view = 'exch'; S.open = null; render(); },
  exchpost: () => exchPost(),
  exchpick: (id) => { const a = String(id).split('|'); exchPick(a[0], a[1]); },
  scene: (id) => {
    const hs = S.data.history.find((x) => x.id === id);
    if (hs && hs.scene) {
      S.scOpen[id] = !S.scOpen[id];
      const e = document.getElementById('sc' + id);
      if (e) e.hidden = !S.scOpen[id];
    } else genScene(id);
  },
  scene2: (id) => genScene(id),
  pickreader: async () => {
    try {
      const c = await sully.characters.pick();
      if (!c) return;
      if (!(S.chars || []).some((x) => x.id === c.id)) S.chars.push(c);
      S.reactWho = c.id;
      root.querySelectorAll('select[data-w]').forEach((s) => s.replaceWith(readerSel()));
    } catch (e) { setMsg(errText(e)); }
  },
  wmem: () => writeFic('mem'),
  wdm: () => writeFic('dm'),
  kthxhide: () => { const b = document.getElementById('kthx'); if (b) b.hidden = true; },
  open: (id) => openWork(id),
  more: (id) => moreWork(id),
  react: (id) => react(id),
  acm: (id) => {
    const w = find(S.open);
    let text = '';
    if (id === 'c') { const t = document.getElementById('cmbox'); text = t ? String(t.value || '').trim() : ''; }
    else text = w ? (presetsOf(w)[Number(id)] || '') : '';
    postComment(text, null);
  },
  rp: (id) => toggleEl('rb' + id),
  rsend: (id) => {
    const w = find(S.open);
    const t = document.getElementById('rt' + id);
    postComment(t ? t.value : '', w ? replyTarget(w, id) : null);
  },
  anontog: () => {
    S.cmAnon = !S.cmAnon;
    root.querySelectorAll('[data-anlabel]').forEach((b) => { b.textContent = anLabel(); });
    root.querySelectorAll('[data-cmwho]').forEach((b) => { b.textContent = whoLine(); });
  },
  morecm: () => genMoreCm(),
  chap: (id) => gotoChap(Number(id)),
  top: () => goTop(),
  profile: () => genProfile(),
  saveme: async () => {
    const a = document.getElementById('menm');
    const b = document.getElementById('mebio');
    S.settings.me = { name: cut(String(a ? a.value : '').trim(), 24), bio: cut(String(b ? b.value : '').trim(), 120) };
    const ok = await saveSettings();
    setMsg(ok ? '主页已保存。之后评论默认用这个网名。' : '没存上，稍后再试。');
  },
  addco: async () => {
    try {
      const c = await sully.characters.pick();
      if (!c || c.id === S.ch.id) return;
      S.settings.co = (S.settings.co || []).filter((x) => x.id !== c.id);
      if (S.settings.co.length >= 3) { setMsg('最多 3 位同框角色。'); return; }
      S.settings.co.push({ id: c.id, name: c.name, persona: cut(c.persona, 600) });
      await saveSettings();
      setMsg('');
      render();
    } catch (e) { setMsg(errText(e)); }
  },
  rmco: async (id) => {
    const remain = (S.settings.co || []).filter((x) => x.id !== id && x.id !== S.ch.id).length;
    if (ccOn() && remain === 0) await setCC(false, true);
    S.settings.co = (S.settings.co || []).filter((x) => x.id !== id);
    if (!S.settings.co.length) S.settings.cc = false;
    await saveSettings();
    render();
  },
  cctog: () => setCC(!ccOn()),
  goretog: async () => { S.settings.gore = !S.settings.gore; await saveSettings(); render(); },
  clean: async () => {
    if (!S.confirmClean) { S.confirmClean = true; render(); return; }
    const before = S.data.works.length;
    S.data.works = S.data.works.filter((w) => !evictable(w));
    S.confirmClean = false;
    await saveAndClear();
    render();
    setMsg('已清理 ' + (before - S.data.works.length) + ' 篇。');
  },
  secret: () => genSecret(),
  caught: () => genCaught(),
  gendraft: () => genDraft(),
  drafts: () => { S.view = 'drafts'; render(); },
  regen: () => {
    if (!S.confirmRegen) { S.confirmRegen = true; render(); return; }
    genList(true);
  },
  cardfull: () => { S.cardFull = !S.cardFull; if (S.sel) { syncNote(); renderSel(); } else render(); },
  sn: (id, el) => {
    const a = String(id).split('|');
    const p0 = Number(a[0]);
    const si = Number(a[1]);
    const w = find(S.open);
    const c = w ? peekChap(w, S.chap) : null;
    if (!c || !c.body || !c.body[p0]) return;
    const sr = sentRanges(c.body[p0]);
    const x = el && el.dataset && el.dataset.hid ? (S.data.hl || []).find((y) => y.id === el.dataset.hid) : null;
    S.sel = { p: p0, a: si, b: si, s: sr[si][0], e: sr[si][1], anchor: null, hid: null, note: '', th: '' };
    if (x && locate(c, x) && x.p === p0) {
      const sa = sr.findIndex((r) => x.s >= r[0] && x.s < r[1]);
      const sb = sr.findIndex((r) => x.e - 1 >= r[0] && x.e - 1 < r[1]);
      S.sel.a = sa < 0 ? si : sa;
      S.sel.b = sb < 0 ? S.sel.a : sb;
      S.sel.s = x.s; S.sel.e = x.e; S.sel.hid = x.id; S.sel.note = x.note || '';
    }
    const old = document.getElementById('selp');
    if (old) old.remove();
    renderSel();
  },
  cx: (id) => {
    const k = selCtx();
    if (!k) return;
    syncNote();
    const t = String(id).split('-').map(Number);
    const s0 = S.sel;
    if (!s0.anchor) { s0.anchor = t; s0.s = t[0]; s0.e = t[1]; }
    else { s0.s = Math.min(s0.anchor[0], t[0]); s0.e = Math.max(s0.anchor[1], t[1]); s0.anchor = null; }
    renderSel();
  },
  nud: (id) => {
    const k = selCtx();
    if (!k) return;
    syncNote();
    const s0 = S.sel;
    const ts = toks(k.para, k.lo, k.hi).filter((t) => k.para.slice(t[0], t[1]) !== '\n');
    s0.anchor = null;
    if (id === 's-') { const t = ts.filter((x) => x[0] < s0.s).pop(); if (t) s0.s = t[0]; }
    else if (id === 's+') { const t = ts.find((x) => x[0] > s0.s && x[0] < s0.e); if (t) s0.s = t[0]; }
    else if (id === 'e-') { const t = ts.filter((x) => x[1] < s0.e && x[1] > s0.s).pop(); if (t) s0.e = t[1]; }
    else if (id === 'e+') { const t = ts.find((x) => x[1] > s0.e); if (t) s0.e = t[1]; }
    renderSel();
  },
  selprev: () => { if (!S.sel) return; syncNote(); S.sel.a = Math.max(0, S.sel.a - 1); renderSel(); },
  selnext: () => { if (!S.sel) return; syncNote(); S.sel.b += 1; renderSel(); },
  selall: () => { const k = selCtx(); if (!k) return; syncNote(); S.sel.s = k.lo; S.sel.e = k.hi; S.sel.anchor = null; renderSel(); },
  selx: () => { const old = document.getElementById('selp'); if (old) old.remove(); S.sel = null; },
  pal: async (id) => {
    S.settings.pal = okHex(id);
    await saveSettings();
    if (S.sel) { syncNote(); renderSel(); }
  },
  qhl: () => addHl(),
  qhlx: () => delHl(),
  qthink: () => {
    const k = selCtx();
    if (!k) return;
    syncNote();
    if (!k.text.trim()) { setMsg('先选中想让他看的字句。'); return; }
    thinkQuote({ text: k.text.trim(), ctx: k.ctx.trim() });
  },
  qcard: () => {
    const k = selCtx();
    if (!k) return;
    syncNote();
    if (!k.text.trim()) { setMsg('先选中想做成卡片的字句。'); return; }
    writeQuote('card', srcOf(k));
  },
  qmem: () => {
    const k = selCtx();
    if (!k) return;
    syncNote();
    if (!k.text.trim()) { setMsg('先选中想记下的字句。'); return; }
    writeQuote('mem', srcOf(k, true));
  },
  hlbook: () => { S.view = 'hl'; S.open = null; S.sel = null; render(); goTop(); },
  hljump: (id) => {
    const x = (S.data.hl || []).find((y) => y.id === id);
    const w = x ? find(x.wid) : null;
    const c = w ? peekChap(w, x.n) : null;
    if (!w || !c || !c.body) { setMsg('这一章已经不在了。'); return; }
    S.open = w.id; S.view = 'read'; S.chap = x.n; S.pdel = false;
    render();
    goTop();
  },
  hlcard: (id) => { const x = (S.data.hl || []).find((y) => y.id === id); if (x) writeQuote('card', hlSrc(x)); },
  hlmem: (id) => { const x = (S.data.hl || []).find((y) => y.id === id); if (x) writeQuote('mem', hlSrc(x, true)); },
  hldel: async (id, b) => {
    if (!b || b.dataset.cf !== '1') { if (b) { b.dataset.cf = '1'; b.textContent = '再点一次确认删除'; } return; }
    S.data.hl = (S.data.hl || []).filter((y) => y.id !== id);
    await save();
    render();
  },
  tidy: () => { S.tidyOpen = !S.tidyOpen; toggleEl('tidybox'); },
  redo: () => redoLast(),
  droplast: (id, b) => {
    if (S.cfm !== 'drop') { S.cfm = 'drop'; if (b) { b.textContent = '再点一次：确认删除最后一节'; b.className = 'act on'; } return; }
    dropLast();
  },
  pdel: () => { S.pdel = !S.pdel; S.cfmP = -1; render(); },
  delp: async (id) => {
    const i = Number(id);
    const w = find(S.open);
    const c = w ? peekChap(w, S.chap) : null;
    if (!w || !c || !c.body || !c.body[i]) return;
    if (S.cfmP !== i) {
      const prev = S.cfmP;
      S.cfmP = i;
      [prev, i].forEach((j) => {
        const q = document.getElementById('pp' + j);
        if (q && j >= 0) fillPara(q, w, c, S.chap, j);
      });
      return;
    }
    S.cfmP = -1;
    if (c.body.length <= 1) { setMsg('至少要留一段，可以用「重写最后一节」。'); render(); return; }
    const cu = cutsOf(c);
    c.body.splice(i, 1);
    c.annos = (c.annos || []).filter((a) => a.p !== i).map((a) => (a.p > i ? Object.assign({}, a, { p: a.p - 1 }) : a));
    c.cuts = cu.map((v) => (v > i ? v - 1 : v));
    S.sel = null;
    await saveAndClear();
    render();
  },
  rrev: (id) => {
    const w = find(S.open);
    const r = w ? (S.data.reviews[w.id] || []).find((x) => x.t === Number(id)) : null;
    if (!r) return;
    const rl = readerList();
    const whoId = r.whoId || (r.who ? (rl.find((x) => x.name === r.who) || {}).id : S.ch.id) || S.ch.id;
    if (r.mode === 'quote') thinkQuote({ text: r.q, ctx: r.ctx, whoId: whoId }, r.t);
    else react(r.mode, r.t, whoId);
  },
  drev: async (id, b) => {
    if (!b || b.dataset.cf !== '1') { if (b) { b.dataset.cf = '1'; b.textContent = '再点一次确认删除'; } return; }
    const w = find(S.open);
    if (!w) return;
    S.data.reviews[w.id] = (S.data.reviews[w.id] || []).filter((x) => x.t !== Number(id));
    await save();
    renderReacts(w.id);
  },
  anno: (id) => toggleEl('an' + id),
  anon: () => toggleEl('anonrv'),
  ucm: (id) => toggleEl('ur' + id),
  sos: (id) => toggleEl('so' + id),
  edit: (id) => toggleEl('ed' + id),
  kudos: async (id) => {
    const adding = !S.data.kudos[id];
    if (S.data.kudos[id]) delete S.data.kudos[id]; else S.data.kudos[id] = true;
    const w = find(id);
    const b = document.getElementById('bk');
    if (b && w) {
      const on = !!S.data.kudos[id];
      b.textContent = (on ? '♥ 已 Kudos' : '♡ Kudos') + ' (' + (w.stats.kudos + (on ? 1 : 0)) + ')';
      b.className = 'act' + (on ? ' on' : '');
    }
    if (adding) kudosEgg(w);
    await save();
  },
  mark: async (id) => {
    if (S.data.marks[id]) delete S.data.marks[id]; else S.data.marks[id] = true;
    const b = document.getElementById('bb');
    if (b) { const on = !!S.data.marks[id]; b.textContent = on ? '★ 已收藏' : '☆ Bookmark'; b.className = 'act' + (on ? ' on' : ''); }
    await save();
  },
  savecp: async () => {
    const t = document.getElementById('cprompt');
    S.settings.custom = cut(String(t ? t.value : '').trim(), 1500);
    const ok = await saveSettings();
    setMsg(ok ? (S.settings.custom ? '已保存。之后的生成都会带上这段话。' : '已清空。') : '没存上，稍后再试。');
  },
  clearcp: async () => {
    S.settings.custom = '';
    const t = document.getElementById('cprompt');
    if (t) t.value = '';
    const ok = await saveSettings();
    setMsg(ok ? '已清空。' : '没存上，稍后再试。');
  },
  pick: async () => {
    try {
      const c = await sully.characters.pick();
      if (c) await loadChar(c);
    } catch (e) { setMsg(errText(e)); }
  },
};

root.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const fn = ACT[b.dataset.act];
  if (fn) fn(b.dataset.id, b);
});
root.addEventListener('change', (e) => {
  const t = e.target;
  if (!t || !t.dataset) return;
  if (t.dataset.pc) {
    S.settings.pal = okHex(t.value);
    saveSettings();
    if (S.sel) { syncNote(); renderSel(); }
    return;
  }
  if (t.dataset.w) {
    S.reactWho = t.value;
    root.querySelectorAll('select[data-w]').forEach((s) => { if (s !== t) s.value = t.value; });
  } else if (t.dataset.e) { S.reactEmo = t.value; }
  else if (t.dataset.f) { S.filter[t.dataset.f] = t.value; render(); }
  else if (t.dataset.s) {
    S.settings[t.dataset.s] = t.value;
    saveSettings().then((ok) => setMsg(ok ? '已保存，之后新征的稿按这个字数来。' : '没存上，稍后再试。'));
  }
});

root.addEventListener('keydown', (e) => {
  if (e.target && e.target.id === 'wq' && e.key === 'Enter' && !e.isComposing) ACT.dosearch();
});

async function start() {
  render();
  try {
    const s = await sully.storage.get('settings');
    if (s && typeof s === 'object') S.settings = { len: s.len || 'rand', custom: s.custom || '', me: Object.assign({ name: '', bio: '' }, s.me || {}), co: Array.isArray(s.co) ? s.co : [], cc: !!s.cc, pal: okHex(s.pal), gore: !!s.gore };
  } catch (e) { console.warn('读不到设置：' + e.message); }
  try {
    const list = await sully.characters.list();
    let last = null;
    try { last = await sully.storage.get('last'); } catch (e) { /* 忽略 */ }
    const ch = list.find((c) => c.id === last) || list[0];
    if (ch) await loadChar(ch); else render();
  } catch (e) { setMsg(errText(e)); }
}
start();
