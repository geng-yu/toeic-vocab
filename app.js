{
const $ = i => document.getElementById(i), G = Grade, log = $('log'), box = $('say');
const THEME = {d01:'求職招募',d02:'公司規章',d03:'辦公事務 1',d04:'辦公事務 2',d05:'辦公事務 3',d06:'休閒活動',d07:'行銷 1',d08:'行銷 2',d09:'經濟景氣',d10:'購物',d11:'產品開發',d12:'生產製造',d13:'客戶服務',d14:'旅遊機場',d15:'合約',d16:'商業交易',d17:'物流配送',d18:'飯店餐廳',d19:'營收業績',d20:'會計財務',d21:'企業動態',d22:'會議',d23:'員工福利',d24:'人事升遷',d25:'交通',d26:'銀行',d27:'投資',d28:'住宅建築',d29:'環境',d30:'健康醫療',a01:'Day 1–10',a11:'Day 11–20',a21:'Day 21–30'};
const SPK = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';

// ---------- small helpers ----------
// Every value goes in as text, never as markup: AI answers and typed text included.
const h = (tag, at, ...kids) => {
  const e = document.createElement(tag);
  for (const k in at || {}) { const v = at[k]; if (v == null || v === false) continue; if (k === 'click') e.addEventListener('click', v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false && x !== ''));
  return e;
};
const p = (...c) => h('p', null, ...c), eng = (t, tag = 'b') => h(tag, {lang: 'en'}, t);
const spk = (fn, label = '聽發音') => { const b = h('button', {class: 's', type: 'button', 'aria-label': label, title: label, click: fn}); b.innerHTML = SPK; return b; };
const down = () => { log.scrollTop = log.scrollHeight; };
const put = (cls, ...c) => { const e = h('div', {class: 'm ' + cls}, ...c); log.append(e); down(); return e; };
const tut = (...c) => put('t', ...c), you = t => { const e = h('div', {class: 'm'}, h('div', {class: 'u'}, t)); log.append(e); down(); };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const today = () => { const d = new Date(); return Math.floor((d - d.getTimezoneOffset() * 6e4) / 864e5); };
const mean = w => w.m.map(([k, m]) => `(${k}) ${m}`).join('　'), plain = w => w.m.map(x => x[1]).join('；');
const kk = w => h('span', {class: 'kk'}, [...new Set(w.k)].map(k => `/${k}/`).join(' ')), col = w => w.c.replaceAll('~', w.w);
// ---------- words, progress, saving ----------
let W = [], SETS = [], by = {}, known = new Map();
const P = {}, R = {}, me = {set: 'd01', round: 0, auto: true, rate: 1, ai: false, read: 0};
const key = w => w.d + '_' + w.i, stat = w => P[w.s]?.[key(w)];
const dueNow = () => W.filter(w => { const s = stat(w); return s && s[1] <= today(); }).sort((a, b) => stat(a)[1] - stat(b)[1]);
const missed = () => W.filter(w => { const s = stat(w); return s && s[3] && s[0] < 3; }).sort((a, b) => stat(b)[3] - stat(a)[3]);
const body = id => id === 'me' ? {...me} : {w: P[id] || {}, r: R[id] || []};
const seenTimes = x => x ? x[2] + x[3] : 0, held = () => [...(me.t ? ['me'] : []), ...Object.keys(P)];
// Every stored copy (this device's, the account's) is merged in word by word: the one that has seen more answers wins,
// so practice done while the account could not be reached is never lost. True when memory held more than the copy.
function take(id, v) {
  if (!v) return false;
  if (id === 'me') { const old = (v.t || 0) < (me.t || 0); if (!old && state === 'boot') Object.assign(me, v); return old; }
  if (!by[id]) return false;
  const w = {...v.w}, r = Array.from(v.r || [], x => x || 0); let more = false;
  for (const [k, x] of Object.entries(P[id] || {})) if (seenTimes(x) > seenTimes(w[k])) { w[k] = x; more = true; }
  (R[id] || []).forEach((x, i) => { if ((x || 0) > (r[i] || 0)) { r[i] = x; more = true; } });
  P[id] = w; R[id] = Array.from(r, x => x || 0); return more;
}
function keep(...ids) { const a = Save.read(); for (const id of ids) { take(id, a[id]); a[id] = body(id); } Save.write(a); }   // the copy on this device
function touch(id) { if (id === 'me') me.t = Date.now(); keep(id); clearTimeout(saveTimer); saveTimer = setTimeout(sync, 1500); }
let saveTimer, busy = null, again = false, bad = '', last = 0;
function status() {
  const on = Save.on(), t = !on ? '進度只存在這台裝置。到設定連上 GitHub，手機和電腦就會同步。' : bad ? Save.why({code: bad}) : busy && !last ? '正在讀取 GitHub 上的進度…' : '進度已經存到你的 GitHub，手機和電腦會同步。';
  $('save').textContent = t; $('ghNow').textContent = on ? t : '現在只存在這台裝置。連上你的 GitHub，手機和電腦就會共用同一份進度。'; $('ghNow').className = on && !bad ? 'good' : '';
}
// Reads the save on GitHub, merges it in, and writes back only when this device knew more. Never overwrites another device's practice.
function sync() {
  if (!Save.on()) return Promise.resolve(status());
  if (busy) { again = true; return busy; }
  const all = () => Object.fromEntries(held().map(id => [id, body(id)]));
  busy = (async () => {
    const go = async () => {
      const docs = await Save.pull(); let more = false;
      for (const [id, v] of Object.entries(docs)) if (take(id, v)) more = true;
      if (held().some(id => !docs[id])) more = true;
      keep(...held()); if (more) await Save.push(all());
    };
    try { await go(); } catch (e) { if (e.code !== 'gone') throw e; await Save.again(all()); await go(); }   // deleted on GitHub: make a new one
    bad = ''; last = Date.now();
  })().catch(e => { bad = e.code || 'network'; if (!['key', 'permission'].includes(bad)) { clearTimeout(saveTimer); saveTimer = setTimeout(sync, 60000); } })
    .finally(() => { busy = null; status(); if (state !== 'boot') side(); if (again) { again = false; sync(); } });
  status(); return busy;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 30000) sync(); });
addEventListener('online', () => sync());

// ---------- sound: recorded words, and the device's own English voice for sentences ----------
const A = new Audio(), files = {}; let turn = 0, blob = '', unlocked = false;
addEventListener('pointerdown', () => { if (unlocked) return; unlocked = true; A.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='; A.play().catch(() => {}); }, {once: true});
const track = s => files[s] ??= fetch(`audio/${s}.mp3`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).catch(e => { delete files[s]; throw e; });
function hush() { turn++; A.pause(); try { speechSynthesis.cancel(); } catch {} $('hush').hidden = true; }
function clip(w, v) {                          // resolves when the word has been heard
  return track(w.s).then(b => new Promise((ok, no) => {
    const [at, n] = w.a[v]; URL.revokeObjectURL(blob); blob = URL.createObjectURL(new Blob([b.slice(at, at + n)], {type: 'audio/mpeg'}));
    A.src = blob; A.playbackRate = me.rate; A.onended = ok; A.onerror = no; A.onpause = () => A.ended || ok(); A.play().catch(no);
  }));
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function play(w, keep) {                 // one word, both readings if it has two
  if (!keep) hush(); const mine = turn;
  try { for (let v = 0; v < w.a.length && mine === turn; v++) { if (v) await wait(260); await clip(w, v); } }
  catch { if (mine === turn) await say([w.w.replace('V-ing', 'doing')], true); }
}
let line = Promise.resolve();
const later = w => { const mine = turn; line = line.then(() => mine === turn ? play(w, true) : 0).then(() => wait(320)); };
// A calm natural voice if the device has one. Some browsers list their voices only a moment after the page opens.
const SPEAK = 'speechSynthesis' in window; if (SPEAK) speechSynthesis.getVoices();
const voice = () => { const a = speechSynthesis.getVoices().filter(v => /^en[-_]US/i.test(v.lang)); for (const r of [/natural|neural|premium|enhanced/i, /google us english/i, /samantha|ava|allison|aria|jenny|zoe/i]) { const v = a.find(x => r.test(x.name)); if (v) return v; } return a.find(v => v.default) || a[0] || null; };
// One sentence at a time: long readings stop halfway in some browsers. Titles such as Ms. do not end a sentence.
const sentences = t => t.replace(/([.!?]["”’']?)\s+(?=["“‘']?[A-Z0-9])/g, '$1\n').replace(/\b(Mr|Mrs|Ms|Dr|St|No|Inc|Co|Ltd|Corp|Jan|Feb|Mar|Apr|Aug|Sept|Oct|Nov|Dec|a\.m|p\.m)\.\n/g, '$1. ').split('\n').map(x => x.trim()).filter(Boolean);
async function say(parts, keep) {              // sentences
  if (!keep) hush(); const mine = turn; parts = parts.flatMap(sentences); if (!parts.length) return;
  if (!SPEAK) { tut(p('這個瀏覽器不能朗讀整句，單字發音還是可以按。換 Chrome 或 Safari 就能聽。')); return; }
  $('hush').hidden = false;
  try {
    for (const t of parts) { if (mine !== turn) return; await new Promise(ok => { const u = new SpeechSynthesisUtterance(t), v = voice(); u.lang = 'en-US'; if (v) u.voice = v; u.rate = me.rate; u.onend = u.onerror = ok; setTimeout(ok, 4000 + t.length * 220 / me.rate); speechSynthesis.speak(u); }); }
  } finally { if (mine === turn) $('hush').hidden = true; }
}
const english = t => (t.match(/[A-Za-z][A-Za-z0-9'’".,:;!?$%&()\/ –-]*/g) || []).map(s => s.trim()).filter(s => /[a-z]{2}/i.test(s) && !/^\(?[a-z]{1,4}\.?\)?$/i.test(s));

// ---------- what the page is waiting for ----------
let state = 'boot', Q = null, doc = null, pre = null, ctl = null, chipNow = [];
function chips(list) { chipNow = list; $('chips').replaceChildren(...list.filter(Boolean).map(([t, fn, main]) => h('button', {type: 'button', class: main && 'p', click: fn}, t))); }
const ASK = {list: '打「開始」，或直接問老師', zh: '打中文意思', en: '打英文', self: '打「對」或「不對」', read: '例如 1a 2b 3c', done: '打「下一回」，或直接問老師', wait: '稍等一下…'};
function mode(s, hint) { state = s; box.placeholder = ASK[hint || s] || ''; const en = hint === 'en'; box.lang = en ? 'en' : 'zh-Hant'; if (matchMedia('(pointer:fine)').matches && !$('side').classList.contains('open')) box.focus({preventScroll: true}); }
const count = (n, all) => { $('cnt').textContent = all ? `${n} / ${all}` : ''; $('track').firstElementChild.style.width = all ? 100 * n / all + '%' : 0; };
const show = w => { $('cw').textContent = w.w; $('cm').textContent = plain(w); };

// ---------- a round: listen ----------
const card = w => { const e = h('button', {class: 'wc', type: 'button', click: () => { show(w); play(w); }}, eng(w.w), kk(w), h('span', null, mean(w)), w.c && h('span', {class: 'co'}, col(w)), w.n && h('span', {class: 'co'}, w.n)); e.w = w; return e; };
const cards = ws => { const e = h('div', {class: 'm cards'}, ws.map(card)); e.style.maxWidth = '900px'; log.append(e); return e; };
async function listen(grid) {
  hush(); const mine = turn; $('hush').hidden = false;
  for (const c of grid.children) { if (mine !== turn) break; c.classList.add('now'); c.scrollIntoView({block: 'nearest'}); await play(c.w, true); c.classList.remove('now'); if (mine === turn) await wait(550); }
  if (mine === turn) $('hush').hidden = true;
}
function openRound(id, r, quiet) {
  stopAll(); const s = by[id], ws = s.rounds[r], times = R[id]?.[r] || 0, first = !Object.values(P).some(x => Object.keys(x).length);
  Object.assign(me, {set: id, round: r}); if (!quiet) touch('me');
  $('ttl').textContent = `${s.name}　第 ${r + 1} 回`; count(0, 0); log.textContent = ''; show(ws[0]); track(id).catch(() => {});
  if (first) tut(p('嗨，我是你的單字陪練。你只要打字，發音我來唸。'), p('每一回照順序走三步：先聽 10 個左右的字，再打字測驗，最後讀一篇用這些字寫的多益短文。'), !AI.ready() && p('短文要用 AI 寫，按下面的「設定 AI」先設定一次。還沒設定也沒關係，單字現在就能練。'));
  tut(p(`${s.name}，第 ${r + 1} 回，共 ${s.rounds.length} 回。`, times ? `這一回你練過 ${times} 次了。` : `這一回有 ${ws.length} 個字。`, '點卡片聽發音，跟著唸一次，準備好就開始測驗。'));
  const grid = cards(ws); log.scrollTop = 0; side();
  chips([['開始測驗', () => begin(ws, 'round'), true], ['全部唸一遍', () => listen(grid)], ['先讀短文', () => read(ws, null)], ['下一回', nextRound], !AI.ready() && ['設定 AI', settings]]); mode('list'); pending = null;
}
function nextRound() { let i = SETS.indexOf(by[me.set]), r = me.round + 1; if (r >= SETS[i].rounds.length) { r = 0; i = (i + 1) % SETS.length; } openRound(SETS[i].id, r); }
function stopAll() { hush(); ctl?.abort(); ctl = null; pre?.ctl.abort(); pre = null; Q = null; doc = null; turns.length = 0; }

// ---------- a round: typed quiz ----------
function begin(ws, kind) {
  if (kind !== 'round') { stopAll(); log.textContent = ''; $('ttl').textContent = kind === 'due' ? '複習：到期的字' : '複習：錯過的字'; tut(p(kind === 'due' ? `這 ${ws.length} 個字今天該複習了，直接考你。` : `這 ${ws.length} 個是你錯過、還沒記牢的字，直接考你。`)); } else hush();
  pre?.ctl.abort(); pre = null; doc = null;
  const a = kind === 'round' ? shuffle(ws).map(w => ({w, t: 'zh'})) : [], b = shuffle(ws).map((w, i) => ({w, t: i % 2 && !/\b(A|B|V-ing)\b/.test(w.w) ? 'ear' : 'en'}));
  Q = {kind, ws, list: [...a, ...b], all: a.length + b.length, asked: 0, ok: 0, bad: new Set(), soft: new Set(), part: ''};
  chips([]); next();
}
function next() {
  if (!Q.list.length) return finish();
  const c = Q.cur = Q.list.shift(), part = c.t === 'zh' ? 1 : 2;
  if (Q.part !== part && !c.re) { Q.part = part; tut(p(part === 1 ? '第一部分：看英文，打中文意思。' : Q.kind === 'round' ? '第二部分：看中文或聽發音，打出英文。' : '看中文或聽發音，打出英文。'));
    if (part === 2 && Q.kind === 'round' && me.ai && AI.ready()) prepare(Q.ws, Q.bad); }
  pose();
}
function pose() {
  const c = Q.cur, w = c.w, head = c.re ? '再考一次' : `第 ${Q.asked + 1} 題`; count(Q.asked, Q.all);
  if (c.t === 'zh') { put('q', h('small', null, head), eng(w.w), h('div', {class: 'row'}, kk(w), spk(() => play(w)))); show({...w, m: [['', '？']]}); if (me.auto) later(w); }
  else if (c.t === 'en') put('q', h('small', null, head), h('b', {class: 'zh'}, mean(w)), h('div', {class: 'gap', lang: 'en'}, G.gap(w.w, c.hint || 1)), w.c && h('small', null, w.c.replaceAll('~', '＿＿')));
  else { put('q', h('small', null, head + '：聽發音'), spk(() => play(w), '再聽一次'), c.hint && h('div', {class: 'gap', lang: 'en'}, G.gap(w.w, c.hint))); later(w); }
  chips([['不會', () => handle('不會')], c.t !== 'en' && ['再聽一次', () => play(w)], c.t !== 'zh' && ['提示', hint]]); mode('quiz', c.t === 'zh' ? 'zh' : 'en');
}
function hint() { const c = Q.cur; c.hint = (c.hint || 1) + (c.t === 'ear' && !c.hint ? 0 : 1); tut(p('提示：', h('span', {class: 'gap', lang: 'en'}, G.gap(c.w.w, c.hint)), c.t === 'ear' ? `　${mean(c.w)}` : '')); mode('quiz', 'en'); }
function answer(t) {
  const c = Q.cur, w = c.w, quit = /^(不會|不知道|不曉得|忘了|pass|跳過)$/i.test(t);
  if (c.t === 'zh') {
    if (quit) return settle('bad'); if (G.zh(t, w)) return settle('good');
    tut(p('單字表寫的是「', plain(w), '」。你打的意思一樣嗎？')); chips([['一樣，算對', () => handle('對')], ['不一樣', () => handle('不對')]]); return mode('self');
  }
  const v = quit ? 'no' : G.en(t, w, known);
  if (v === 'ok' || v === 'form' || v === 'typo') return settle(v);
  if (quit || c.tries) return settle('bad');
  c.tries = 1; if (v !== 'other') Q.bad.add(w); c.hint = Math.max((c.hint || 1) + 1, 2);
  const o = v === 'other' && known.get(G.flat(t));
  tut(p(o ? h('span', null, eng(o.w), ` 是「${plain(o)}」。這題要的是另一個字：`) : '還不對。給你提示，再試一次：', h('span', {class: 'gap', lang: 'en'}, G.gap(w.w, c.hint)), c.t === 'ear' ? `　${mean(w)}` : '')); mode('quiz', 'en');
}
function settle(how) {
  const c = Q.cur, w = c.w, good = how !== 'bad';
  if (!c.re) { Q.asked++; if (good && !c.tries && !c.hint) Q.ok++; }
  if (!good) { Q.bad.add(w); const again = (c.again || 0) + 1; if (again < 3) Q.list.splice(Math.min(3, Q.list.length), 0, {w, t: c.t, re: true, again}); } else if (c.hint && !Q.bad.has(w)) Q.soft.add(w);
  const say1 = {form: '對，原本的寫法是', typo: '對，拼字差一點'}[how] || (good ? '對' : '再記一次');
  tut(h('div', {class: 'r ' + (good ? 'yes' : 'nope')}, h('strong', null, say1), h('div', null, eng(w.w), ' ', kk(w), ' ', spk(() => play(w)), h('div', null, mean(w)), w.c && h('div', {class: 'zhp'}, col(w)), !good && w.n && h('div', {class: 'zhp'}, w.n))));
  show(w); if (me.auto && c.t !== 'ear' && (c.t === 'en' || !good)) later(w);
  next();
}
function finish() {
  const q = Q, ids = new Set(), day = today(); Q = {...q, over: true}; count(q.all, q.all);
  for (const w of q.ws) { (P[w.s] ??= {})[key(w)] = G.review(stat(w), q.bad.has(w) ? 'bad' : q.soft.has(w) ? 'soft' : 'good', day); ids.add(w.s); }
  if (q.kind === 'round') { const r = R[me.set] ??= []; for (let i = 0; i < by[me.set].rounds.length; i++) r[i] ??= 0; r[me.round]++; ids.add(me.set); }
  ids.forEach(touch); side();
  tut(p(`測驗結束。${q.all} 題裡，第一次就答對 ${q.ok} 題。`), p(q.bad.size ? `有 ${q.bad.size} 個字還不熟，明天會再考你一次：` : '這一回的字全部記住了，過幾天會再抽考。'));
  if (q.bad.size) cards([...q.bad]); down();
  chips([['讀短文', () => read(q.ws, q.bad), true], q.bad.size && ['再練錯的字', () => begin([...q.bad], 'miss')], ['下一回', nextRound]]); mode('done');
}

// ---------- the AI: a passage from these words, and questions to the teacher ----------
// What to press after the AI could not answer: try again, switch to another one, or open the settings.
let pending = null;                            // what the person asked for when the AI was not set up yet
function ways(e, retry, label) {               // the fourth field marks a button as part of the repair, gone once it worked
  const set = ['none', 'bad_key', 'old_key', 'leaked', 'verify', 'no_free_project', 'no_credit', 'denied'].includes(e?.code), stuck = ['day_limit', 'no_model', 'no_free'].includes(e?.code), out = [];
  if (!set && !stuck) out.push(['再試一次', retry, true, true]);
  for (const o of AI.others(e || {})) out.push([`改用 ${o.name}`, () => { AI.pick(o.id, o.model); side(); retry(); }, !out.length, true]);
  pending = set ? [label, retry, true] : null; if (set || stuck && !out.length) out.push(['設定 AI', settings, !out.length, true]);
  return out;
}
const KINDS = ['e-mail', 'notice', 'memo', 'advertisement', 'article', 'letter'];
const wordLines = ws => ws.map(w => `- ${w.w} ${mean(w)}`).join('\n');
function storyPrompt(ws, bad) {
  const kind = KINDS[Math.random() * KINDS.length | 0];
  return `你是多益閱讀出題老師。請用下面的單字寫一篇多益 Part 7 風格的英文短文（文類：${kind}），再出 3 題選擇題。
學生是台灣人，程度大約多益 450–550。

單字（至少用到 ${Math.max(5, ws.length - 2)} 個，用表上的意思，每個自然地出現一次，可以變化詞形）：
${wordLines(ws)}
${bad?.size ? `學生剛剛答錯，一定要用到的字：${[...bad].map(w => w.w).join('、')}\n` : ''}
短文規則：
- 80 到 120 個英文字，2 到 4 段。句子短，其他用字都用基礎單字。
- 內容要前後合理，像真的職場文件。日期和星期要對得上，不確定就不要寫星期。
- 把用到的單字用星號包起來，例如 *launched*。

題目規則：
- 3 題，英文，每題 4 個選項，只有一個正確。題型分別是：主旨或目的、細節、推論或 NOT 題（NOT 要大寫）。
- 正確答案要換句話說，不要照抄文章原字。錯的選項要能從文章明確排除。
- 選項不要加 A、B、C、D。解說提到選項時，直接寫選項的內容，不要寫字母，因為順序會被打亂。

解說用繁體中文（台灣用語），像一對一家教，簡短清楚。

只回傳一個 JSON 物件：
{"type":"${kind}","title":"主旨或標題（英文）","text":["英文第一段","英文第二段"],"zh":["第一段中文翻譯","第二段中文翻譯"],"q":[{"q":"英文題目","o":["選項","選項","選項","選項"],"k":0,"zh":"題目的中文","ev":"文章裡的答案句，照抄英文，不加星號","why":"為什麼是這個答案，哪裡換句話說","trap":"最容易選錯的選項錯在哪裡"}]}
k 是正確選項的位置，從 0 開始算。寫完先自己檢查：每題只有一個選項說得通，k 指的就是它，ev 那一句真的在文章裡。`;
}
const str = x => typeof x === 'string' && x.trim() ? x.trim() : '';
function tidy(d) {                             // check the shape, then mix the options so the answer letter is fair
  const list = a => (Array.isArray(a) ? a : [a]).map(str).filter(Boolean), text = list(d?.text), q = (Array.isArray(d?.q) ? d.q : []).slice(0, 3).map(x => {
    const o = list(x?.o).map(s => s.replace(/^\(?[A-D][).]\s+/, '')), k = +x?.k; if (!str(x?.q) || o.length !== 4 || !(k >= 0 && k < 4)) return null;
    const mix = shuffle([0, 1, 2, 3]); return {q: str(x.q).replace(/^\d+[.)]\s*/, ''), o: mix.map(i => o[i]), k: 'ABCD'[mix.indexOf(k)], zh: str(x.zh), ev: str(x.ev).replaceAll('*', ''), why: str(x.why), trap: str(x.trap)};
  }).filter(Boolean);
  if (!text.length || q.length < 2) throw {code: 'invalid_json'};
  return {type: str(d.type) || 'notice', title: str(d.title).replaceAll('*', ''), text, zh: list(d.zh), q};
}
const same = ws => ws.map(key).join();
function prepare(ws, bad) {
  const c = new AbortController(), job = {id: same(ws) + AI.name(), ctl: c};
  job.p = AI.json(storyPrompt(ws, bad), tidy, c.signal).then(d => ({...d, by: AI.name()}));
  job.p.catch(() => {}); pre = job; return job;
}
async function read(ws, bad) {
  hush(); doc = null; const job = pre && pre.id === same(ws) + AI.name() ? pre : prepare(ws, bad); pre = null; ctl = job.ctl;
  const line1 = p(AI.ready() ? `${AI.name()} 正在用這些字寫短文，大約要等 10 到 30 秒…` : '…'), m = tut(line1);
  chips([['先不讀', () => { ctl?.abort(); }]]); mode('wait');
  try { const d = await job.p; if (ctl !== job.ctl) return; m.remove(); if (!me.ai) { me.ai = true; touch('me'); } doc = {...d, ws}; paper(); }
  catch (e) { if (ctl !== job.ctl) return; m.replaceChildren(line1); const stop = e?.code === 'cancelled'; line1.textContent = stop ? '好，先不讀。' : AI.why(e); line1.style.whiteSpace = 'pre-wrap'; chips([...(stop ? [['讀短文', () => read(ws, bad)]] : ways(e, () => read(ws, bad), '讀短文')), ['下一回', nextRound]]); mode('done'); }
  finally { if (ctl === job.ctl) ctl = null; }
}
function find(t) { let f = G.flat(t); for (const x of [f, f.replace(/'s?$/, ''), f.replace(/s$/, ''), f.replace(/es$/, ''), f.replace(/ies$/, 'y'), f.replace(/d$/, ''), f.replace(/ed$/, ''), f.replace(/ied$/, 'y'), f.replace(/ing$/, ''), f.replace(/ing$/, 'e'), f.replace(/(.)\1(ed|ing)$/, '$1'), f.replace(/ly$/, '')]) if (known.has(x)) return known.get(x); }
function look(t, at) {
  const w = find(t), old = at.parentElement.querySelector('.look'); old?.remove();
  const e = h('div', {class: 'm look'}, eng(w ? w.w : t), ' ', w && kk(w), ' ', spk(() => w ? play(w) : say([t])), h('div', null, w ? mean(w) : ['這個字不在單字表裡。', h('button', {type: 'button', style: 'color:var(--act);text-decoration:underline;min-height:44px', click: () => handle(`短文裡的「${t}」是什麼意思？`)}, '問老師')]));
  at.after(e); if (w) { show(w); play(w); } else say([t]);
}
const words = (s, at) => s.split(/([A-Za-z][A-Za-z'’-]*)/).map((x, i) => i % 2 ? h('span', {click: () => look(x, at())}, x) : x);
function paper() {
  const d = doc, sheet = h('div', {class: 'm doc'}), at = () => sheet;
  sheet.append(h('h3', null, d.title), ...d.text.map(t => h('p', null, t.split(/\*([^*]+)\*/).map((x, i) => i % 2 ? h('mark', null, words(x, at)) : words(x, at)))));
  const n = d.q.length, top = tut(p(`${d.by} 用這些字寫好了，黃色是單字表裡的字。點任何一個字都可以聽發音、看意思。`), p(eng(`Questions 1–${n} refer to the following ${d.type}.`, 'span')));
  log.append(sheet, h('div', {class: 'm'}, d.q.map((q, i) => h('div', {class: 'ques'}, h('p', null, `${i + 1}. ${q.q}`), h('ol', null, q.o.map((o, j) => h('li', null, `(${'ABCD'[j]}) ${o}`)))))));
  tut(p(`看完打答案，例如「${d.q.map((_, i) => i + 1 + 'abc'[i]).join(' ')}」。`)); top.scrollIntoView({block: 'start'});
  chips([['唸給我聽', () => say(d.text.map(t => t.replaceAll('*', '')))], ['下一回', nextRound]]); mode('read');
}
function mark(t) {
  const d = doc, got = G.choices(t, d.q.length), lack = d.q.map((_, i) => i + 1).filter(i => !got[i]);
  if (lack.length) { tut(p(lack.length === d.q.length ? '我沒看懂答案，請用「1a 2b 3c」這種寫法。想問問題就在句尾加「？」。' : `還缺第 ${lack.join('、')} 題，請三題一起打。`)); return; }
  const ok = d.q.filter((q, i) => got[i + 1] === q.k).length; me.read = (me.read || 0) + 1; touch('me');
  const m = tut(p(`閱讀答對 ${ok} / ${d.q.length} 題。`), d.q.map((q, i) => { const y = got[i + 1] === q.k; return h('div', {class: 'exp'}, h('div', {class: 'r ' + (y ? 'yes' : 'nope')}, h('strong', null, y ? '對' : '不對'), h('div', null, `第 ${i + 1} 題，答案是 (${q.k})`, y ? '' : `，你選 (${got[i + 1]})`)), h('p', {lang: 'en'}, q.q), q.zh && p(q.zh), h('p', {lang: 'en'}, `(${q.k}) ${q.o['ABCD'.indexOf(q.k)]}`), q.ev && h('blockquote', {lang: 'en'}, q.ev), q.why && p(q.why), q.trap && p('陷阱：', q.trap)); }), d.zh.length > 0 && h('div', {class: 'exp zhp'}, p('短文翻譯'), d.zh.map(z => p(z))));
  m.scrollIntoView({block: 'start'}); const s = doc.ws; doc = {...d, done: true};
  chips([['下一回', nextRound, true], ['再讀一篇', () => read(s, new Set())], ['唸給我聽', () => say(d.text.map(x => x.replaceAll('*', '')))]]); mode('done');
}
const turns = [];
function rules() {
  const ws = Q?.ws || by[me.set].rounds[me.round];
  return `你是「多益單字陪練」網頁裡的英文老師，正在跟一位台灣學生打字聊天。他的目標是多益 550，程度大約 450–550。
回答規則：
- 用繁體中文（台灣用語）解說。英文例句後面附中文翻譯，句子用多益常見的職場情境。
- 先講答案，再給 1 到 2 個例句。簡短，不要長篇大論。
- 只用純文字，不要表格、標題或 Markdown 符號。列點用「- 」開頭。
- 詞性用「名詞、動詞、形容詞、副詞」。音標用 KK 音標。
- 他要你出題時，一次最多 5 題，等他回答完再逐題解說。
- 你只看得到下面的單字${doc ? '和短文' : ''}，看不到他其他的進度。
他現在練的單字：
${wordLines(ws)}
${doc ? `剛剛讀的短文：\n${doc.text.join('\n').replaceAll('*', '')}\n題目：\n${doc.q.map((q, i) => `${i + 1}. ${q.q} ${q.o.map((o, j) => `(${'ABCD'[j]}) ${o}`).join(' ')}${doc.done ? ` 答案 ${q.k}` : ''}`).join('\n')}${doc.done ? '' : '\n他還沒作答，不要直接說出答案。'}` : ''}${state === 'quiz' && Q?.cur ? `\n他正在測驗，目前這題考的字是「${Q.cur.w.w}」，除非他直接問這個字，不要說出答案。` : ''}`;
}
async function ask(t) {
  hush(); const back = {state, chips: chipNow.filter(c => c && !c[3]), ph: box.placeholder, quiz: state === 'quiz' && Q && !Q.over}, head = rules(), out = p('想一下…'), m = tut(out), mine = ctl = new AbortController(); let fix = null;
  turns.push({role: 'user', content: t}); while (turns.length > 14) turns.shift(); while (turns[0].role !== 'user') turns.shift();
  chips([['停止', () => mine.abort()]]); mode('wait'); const clean = s => s.replace(/\*\*|^#+ /gm, '');
  try {
    const r = await AI.ask({system: head, messages: [...turns]}, mine.signal);
    out.textContent = clean(r.text) + (r.truncated ? '\n（太長了，先講到這裡）' : ''); turns.push({role: 'assistant', content: r.text}); if (!me.ai) { me.ai = true; touch('me'); }
    if (english(r.text).length) m.append(spk(() => say(english(out.textContent)), '唸英文的部分')); down();
  } catch (e) { turns.pop(); const stop = e?.code === 'cancelled'; out.textContent = stop ? '好，先停在這裡。' : AI.why(e); if (!stop && ctl === mine) fix = ways(e, () => ask(t), '再問一次'); }
  if (ctl !== mine) return; ctl = null;
  if (back.quiz) return pose(); chips(fix ? [...fix, ...back.chips.map(c => [c[0], c[1]])] : back.chips); state = back.state === 'wait' ? 'done' : back.state; box.placeholder = back.ph; if (matchMedia('(pointer:fine)').matches) box.focus({preventScroll: true});
}

// ---------- typing ----------
function handle(t) {
  if (state === 'wait' || state === 'boot') return;
  you(t); const q = /[?？]$/.test(t) || /^(請問|老師)/.test(t);
  if (q && state !== 'self') return ask(t);
  if (state === 'quiz' || state === 'self') { hush(); line = Promise.resolve(); }
  if (state === 'quiz') return answer(t);
  if (state === 'self') return settle(/^(對|一樣|算對|是|yes|y|ok)/i.test(t) ? 'good' : 'bad');
  if (/^(下一回|下一課|可以下一|next)/i.test(t)) return nextRound();
  if (state === 'read') return mark(t);
  if (state === 'list' && /^(開始|測驗|可以了|好|start|go)/i.test(t)) return begin(by[me.set].rounds[me.round], 'round');
  if (state === 'done' && Q?.over && /^(讀短文|閱讀|短文|讀)/.test(t)) return read(Q.ws, Q.bad);
  ask(t);
}
$('form').addEventListener('submit', e => { e.preventDefault(); const t = box.value.trim(); if (!t || state === 'wait' || state === 'boot') return; box.value = ''; handle(t); });

// ---------- side panel ----------
let openSet = '';
function side() {
  const seen = W.filter(stat), know = seen.filter(w => stat(w)[0] >= 3), d = dueNow(), m = missed(), n = x => x.toLocaleString('en-US');
  $('nKnow').textContent = n(know.length); $('nSeen').textContent = n(seen.length); $('nAll').textContent = n(W.length);
  $('bDue').disabled = !d.length; $('bDue').className = d.length ? 'hot' : ''; $('bDue').textContent = d.length ? `複習今天到期的 ${d.length} 個字` : '今天沒有要複習的字';
  $('bMiss').disabled = !m.length; $('bMiss').textContent = m.length ? `只練錯過的 ${m.length} 個字` : '目前沒有錯字';
  if (!openSet) openSet = me.set;
  $('sets').replaceChildren(...SETS.map(s => {
    const c = s.words.filter(stat).length, on = s.id === openSet;
    return h('li', {class: on && 'on'}, h('button', {type: 'button', 'aria-expanded': String(on), click: () => { openSet = on && s.id !== me.set ? me.set : s.id; side(); }}, h('b', null, s.day), h('span', null, s.theme), h('em', null, `${c}/${s.words.length}`)),
      on && h('div', {class: 'dots'}, s.rounds.map((_, r) => h('button', {type: 'button', 'aria-label': `第 ${r + 1} 回`, class: [(R[s.id]?.[r] || 0) > 0 && 'did', s.id === me.set && r === me.round && 'now'].filter(Boolean).join(' '), click: () => { shut(); openRound(s.id, r); }}, r + 1))));
  }));
  $('auto').checked = me.auto; $('rate').value = String(me.rate); picker(); status();
}
const shut = () => { $('side').classList.remove('open'); $('pick').setAttribute('aria-expanded', 'false'); };
$('pick').addEventListener('click', () => { openSet = me.set; side(); $('side').classList.add('open'); $('pick').setAttribute('aria-expanded', 'true'); $('side').scrollTop = 0; $('sets').querySelector('.on')?.scrollIntoView({block: 'center'}); $('shut').focus(); });
$('shut').addEventListener('click', shut);
addEventListener('keydown', e => { if (e.key === 'Escape' && $('side').classList.contains('open')) { e.preventDefault(); shut(); $('pick').focus(); } });
$('bDue').addEventListener('click', () => { shut(); begin(dueNow().slice(0, 12), 'due'); });
$('bMiss').addEventListener('click', () => { shut(); begin(missed().slice(0, 12), 'miss'); });
$('auto').addEventListener('change', e => { me.auto = e.target.checked; touch('me'); });
$('rate').addEventListener('change', e => { me.rate = +e.target.value; touch('me'); });
$('hush').addEventListener('click', hush);

// ---------- the same practice for any other AI ----------
const portable = s => `你是我的多益單字陪練老師。我是台灣人，目標多益 550 分。我只能打字回答，請照下面的方式陪我練最後面那份單字表。

1. 一次只練 10 個字，照順序來。
2. 先列出這 10 個字，每個字寫一句簡短的多益例句，附中文。我說「唸給我聽」時，請只回英文單字和英文例句，不要夾中文，方便我按朗讀鍵聽發音。
3. 接著考我。一次只出一題，等我回答再出下一題：
   - 前 10 題：你給英文，我打中文意思。
   - 後 10 題：你給中文和英文的第一個字母，我打英文。
   - 我答錯時先給提示，讓我再試一次。再錯才公布答案，而且隔 3 題要再考我一次。
4. 考完列出我答錯的字，再用這 10 個字寫一篇 80 到 120 字的多益 Part 7 短文（e-mail、公告或備忘錄），出 3 題四選一的英文題目。我會這樣回答：1a 2b 3c。
5. 批改時用繁體中文解說：正確答案、答案在哪一句、怎麼換句話說、陷阱在哪裡。
6. 只用單字表上的意思，不要自己加別的字進來考。全程用純文字，不要表格。
7. 練完 10 個字，問我要不要繼續下 10 個。

單字表：${s.name}
${s.words.map((w, i) => `${i + 1}. ${w.w} ${mean(w)}`).join('\n')}

現在從第 1 到第 10 個字開始。`;
$('bCopy').addEventListener('click', async e => {
  const b = e.currentTarget, s = by[openSet || me.set], t = portable(s);
  try { await navigator.clipboard.writeText(t); b.textContent = `已複製 ${s.name}，去 Gemini 貼上`; }
  catch { const a = h('textarea', {rows: 6, 'aria-label': '提示詞', style: 'width:100%;font-size:16px;color:#141829;background:#fff'}); a.value = t; b.after(a); a.select(); b.textContent = '請手動複製下面的文字'; }
  setTimeout(() => { b.textContent = '複製這一天，貼到 Gemini 聊天'; }, 6000);
});

// ---------- start ----------
async function load() {
  const list = await fetch('words.json').then(r => { if (!r.ok) throw 0; return r.json(); });
  W = list; const g = {}; for (const w of W) (g[w.s] ??= []).push(w);
  SETS = Object.keys(THEME).filter(id => g[id]).map(id => { const core = id[0] === 'd', n = +id.slice(1); return by[id] = {id, words: g[id], rounds: G.rounds(g[id]), day: core ? `Day ${n}` : '進階', theme: THEME[id], name: core ? `Day ${n} ${THEME[id]}` : `進階 ${THEME[id]}`}; });
  for (const w of W) { const f = G.flat(w.w); if (!known.has(f) || w.w === f) known.set(f, w); }
}
// ---------- settings: which AI, and where progress is saved ----------
const cfg = $('cfg'), opt = (v, t, on) => { const o = h('option', {value: v}, t); o.selected = on; return o; };
function picker() {                            // the quick switch in the side panel: every AI that has a key, with its models
  const ids = AI.ready_list(), now = AI.use + '|' + AI.model;
  $('aiPick').replaceChildren(...(ids.length ? ids.map(id => { const g = h('optgroup', {label: AI.LIST[id].name}); g.append(...AI.known(id).filter((m, i) => i < 8 || m.id === AI.modelOf(id)).map(m => opt(id + '|' + m.id, m.name + (AI.isFree(id, m.id) ? '（免費）' : ''), id + '|' + m.id === now))); return g; }) : [opt('', '還沒設定', true)]));
  $('aiPick').disabled = !ids.length;
}
$('aiPick').addEventListener('change', e => { const v = e.target.value, i = v.indexOf('|'); AI.pick(v.slice(0, i), v.slice(i + 1)); picker(); });
let who = AI.use;
function form() {                              // the AI part of the settings, for the company chosen at the top
  const a = AI.LIST[who], on = AI.has(who);
  $('aiWho').replaceChildren(...Object.entries(AI.LIST).map(([id, x]) => opt(id, x.label + (AI.has(id) ? '　✓' : ''), id === who)));
  $('aiTip').textContent = a.tip; $('aiLink').href = a.link; $('aiLink').textContent = `1. 拿 ${a.name} 金鑰 ↗`;
  $('aiKey').value = ''; $('aiKey').placeholder = on ? '已經存好了，要換才需要貼' : '在這裡貼上';
  $('aiModel').replaceChildren(...AI.known(who).map(m => opt(m.id, m.name + (AI.isFree(who, m.id) ? '（免費）' : ''), m.id === AI.modelOf(who))));
  $('aiDel').hidden = !on; $('aiGo').textContent = on ? '再測試一次' : '測試並儲存'; $('ghForm').hidden = Save.on() && !['key', 'permission'].includes(bad); $('ghOn').hidden = !Save.on(); if (Save.on()) $('ghUrl').href = $('ghUrl').textContent = Save.url();
}
const tell = (id, t, cls = '') => { $(id).textContent = t; $(id).className = 'msg ' + cls; };
function settings() { shut(); hush(); who = AI.use; form(); for (const m of ['aiMsg', 'ghMsg', 'mvMsg', 'bkMsg']) tell(m, ''); status(); cfg.showModal(); cfg.scrollTop = 0; }
$('gear').addEventListener('click', settings); $('bCfg').addEventListener('click', settings); $('cfgX').addEventListener('click', () => cfg.close());
cfg.addEventListener('close', () => {
  side(); if (!AI.ready() || !['list', 'read', 'done'].includes(state)) return;
  const rest = chipNow.filter(c => c && c[0] !== '設定 AI'), go = pending; pending = null;
  if (go) chips([go, ...rest.filter(c => c[0] !== go[0]).map(c => [c[0], c[1]])]); else if (rest.length < chipNow.filter(Boolean).length) chips(rest);
});
$('aiWho').addEventListener('change', e => { who = e.target.value; form(); tell('aiMsg', AI.has(who) ? `已經有 ${AI.LIST[who].name} 的金鑰，按「再測試一次」就會改用它。` : ''); });
$('aiModel').addEventListener('change', e => { if (AI.has(who)) { AI.setModel(who, e.target.value); tell('aiMsg', `已換成 ${AI.nameOf(who, e.target.value)}。`, 'good'); } });
$('aiGo').addEventListener('click', async () => {
  const id = who, name = AI.LIST[id].name, typed = AI.clean($('aiKey').value), from = AI.owner(typed), old = AI.key(id), model = $('aiModel').value;
  if (!typed && !old) return tell('aiMsg', '先把金鑰貼到上面的格子裡。', 'badly');
  if (from === 'github') return tell('aiMsg', '這是 GitHub 的存檔鑰匙，要貼在下面「進度存檔」那裡。', 'badly');
  if (from && from !== id) return tell('aiMsg', `這看起來是 ${AI.LIST[from].name} 的金鑰。先在最上面選 ${AI.LIST[from].name}，再貼一次。`, 'badly');
  if (typed) AI.setKey(id, typed); AI.setModel(id, model); $('aiGo').disabled = true; tell('aiMsg', `正在問 ${name}…`);
  try { const m = await AI.test(id); AI.pick(id); form(); tell('aiMsg', `成功！現在用 ${m} 當老師。按「完成」就可以開始讀短文。`, 'good'); }
  catch (e) {                                  // keep a new key only when the company clearly accepted it, for example with today's requests used up
    if (['day_limit', 'too_fast', 'busy', 'no_model', 'no_free', 'no_credit', 'verify', 'no_free_project', 'empty', 'bad_request'].includes(e.code)) { AI.pick(id); form(); }
    else { AI.setKey(id, old); form(); $('aiKey').value = typed; }
    tell('aiMsg', AI.why(e), 'badly');
  }
  finally { $('aiGo').disabled = false; picker(); }
});
$('aiDel').addEventListener('click', () => { AI.setKey(who, ''); const n = AI.LIST[who].name; form(); picker(); tell('aiMsg', `已經從這台裝置刪掉 ${n} 的金鑰。`); });
$('ghLink').href = Save.link;
$('ghGo').addEventListener('click', async () => {
  const k = AI.clean($('ghKey').value), from = AI.owner(k);
  if (!k) return tell('ghMsg', '先把鑰匙貼到上面的格子裡。', 'badly');
  if (from && from !== 'github') return tell('ghMsg', '這是 AI 的金鑰，要貼在上面「AI 老師」那裡。', 'badly');
  $('ghGo').disabled = true; tell('ghMsg', '正在連線…');
  try { const made = await Save.connect(k, Object.fromEntries(held().map(id => [id, body(id)]))); bad = ''; last = 0; await sync(); $('ghKey').value = ''; form(); tell('ghMsg', bad ? Save.why({code: bad}) : made ? '連好了，已經在你的 GitHub 建立存檔。要在手機或另一台電腦用，看下面的「換到另一台裝置」。' : `連好了，找到原本的存檔，你練過 ${W.filter(stat).length} 個字。`, bad ? 'badly' : 'good'); }
  catch (e) { tell('ghMsg', Save.why(e), 'badly'); }
  finally { $('ghGo').disabled = false; }
});
$('ghOff').addEventListener('click', () => { Save.off(); bad = ''; last = 0; form(); status(); tell('ghMsg', '這台裝置不再同步。GitHub 上的存檔還在，隨時可以再連。'); });
// One line of text that sets up another device: the keys, the chosen models and which save to use.
const pack = d => 'VOCAB1.' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
$('mvOut').addEventListener('click', async () => {
  const a = AI.bag(), g = Save.bag(); if (!Object.keys(a.key).length && !g) return tell('mvMsg', '先在上面設定 AI 或連上 GitHub，才有東西可以搬。', 'badly');
  const t = pack({a, g});
  try { await navigator.clipboard.writeText(t); tell('mvMsg', '已複製。傳給自己，到另一台裝置的設定裡貼上。', 'good'); }
  catch { $('mvIn').value = t; $('mvIn').select(); tell('mvMsg', '請把上面格子裡的整串字複製起來。'); }
});
$('mvGo').addEventListener('click', async () => {
  const t = AI.clean($('mvIn').value).match(/VOCAB1\.([\w-]+)/)?.[1]; let d;
  if (!t) return tell('mvMsg', '這不是設定碼。設定碼是「VOCAB1.」開頭的一長串字。', 'badly');
  try { d = unpack(t); } catch { return tell('mvMsg', '設定碼不完整，回到原本那台重新複製一次。', 'badly'); }
  $('mvGo').disabled = true; tell('mvMsg', '正在設定…'); const n = AI.unpack(d.a), g = Save.adopt(d.g); if (g) { bad = ''; last = 0; await sync(); }
  who = AI.use; form(); picker(); $('mvIn').value = ''; $('mvGo').disabled = false;
  tell('mvMsg', [n ? `AI 設定好了，現在用 ${AI.name()}。` : '', !g ? '' : bad ? Save.why({code: bad}) : `進度同步好了，你練過 ${W.filter(stat).length} 個字。`].filter(Boolean).join('\n') || '這串設定碼裡沒有東西，回到原本那台重新複製一次。', bad && g || !n && !g ? 'badly' : 'good');
});
$('bkOut').addEventListener('click', async () => {
  const name = `toeic-vocab-backup-${new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}.json`, file = new File([Save.wrap(Object.fromEntries(held().map(id => [id, body(id)])))], name, {type: 'application/json'});
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [file]})) { try { await navigator.share({files: [file]}); return tell('bkMsg', '備份好了。', 'good'); } catch (e) { if (e.name === 'AbortError') return; } }
  const u = URL.createObjectURL(file), a = h('a', {href: u, download: name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); tell('bkMsg', `已下載 ${name}。`, 'good');
});
$('bkIn').addEventListener('click', () => $('bkFile').click());
$('bkFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const docs = Save.unwrap(await f.text()), was = W.filter(stat).length; for (const [id, v] of Object.entries(docs)) if (id !== 'me') take(id, v); keep(...held()); sync(); side(); const now = W.filter(stat).length; tell('bkMsg', `讀好了，練過的字從 ${was} 個變成 ${now} 個。`, 'good'); }
  catch (x) { tell('bkMsg', Save.why(x), 'badly'); }
});

// Phones: keep the typing box above the keyboard. The page takes the height that is really visible.
const vv = window.visualViewport;
if (vv && matchMedia('(pointer:coarse)').matches) { const fit = () => { if (vv.scale > 1.05) return; document.body.style.height = vv.height + 'px'; scrollTo(0, 0); if (state === 'quiz' || state === 'self') down(); }; vv.addEventListener('resize', fit); fit(); }

async function link() {                        // this device's copy first, then the save on GitHub
  for (const [k, v] of Object.entries(Save.read())) take(k, v);
  if (Save.on()) await sync(); else status();
}
async function start() {
  try { await load(); } catch { $('boot').replaceChildren(p('單字檔沒有載入成功。'), h('button', {type: 'button', style: 'min-height:44px;text-decoration:underline', click: () => location.reload()}, '重新載入')); return; }
  $('boot').firstElementChild.textContent = '正在讀取你的進度…'; await Promise.race([link(), wait(6000)]);
  const s = by[me.set] ? me.set : 'd01'; openRound(s, Math.min(me.round, by[s].rounds.length - 1), true);
}
start();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
if (!/firefox/i.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {});   // Firefox would ask the person
}
