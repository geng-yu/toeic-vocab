// The AI that writes the passages and answers questions.
// Every request goes straight from this browser to the company the person picked, with the person's own key.
// Keys stay in this browser: they are never in the repository, the backup file or the GitHub save.
const AI = (() => {
  const STORE = 'toeic-vocab-ai';
  const LIST = {
    gemini: {name: 'Gemini', label: 'Gemini（Google，有免費額度，建議）', link: 'https://aistudio.google.com/apikey',
      tip: '用 Google 帳號登入就能免費拿金鑰，不用信用卡。學校帳號打不開的話，改用個人 Gmail。',
      free: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']},
    openai: {name: 'ChatGPT', label: 'ChatGPT（OpenAI，要先儲值）', link: 'https://platform.openai.com/api-keys',
      tip: '和 ChatGPT 的月費分開算，要另外儲值才能用。', free: [], first: 'gpt-6-luna', base: 'https://api.openai.com/v1'},
    claude: {name: 'Claude', label: 'Claude（Anthropic，要先儲值）', link: 'https://platform.claude.com/settings/keys',
      tip: '和 Claude 的月費分開算，要另外儲值才能用。', free: [], first: 'claude-haiku-5-5'},
    openrouter: {name: 'OpenRouter', label: 'OpenRouter（一把金鑰用很多家，有免費模型）', link: 'https://openrouter.ai/settings/keys',
      tip: '名字最後有「:free」的模型免費，沒儲值的帳號每天大約 50 次。', free: ['openrouter/free'], base: 'https://openrouter.ai/api/v1'}
  };
  const NICE = {'gemini-helium': 'Gemini Helium', 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.6-flash': 'Gemini 3.6 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite', 'openrouter/free': 'OpenRouter 免費模型'};

  // ---- what this browser remembers ----
  let s = {use: 'gemini', key: {}, model: {}, list: {}};
  try { const a = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; s = {use: LIST[a.use] ? a.use : 'gemini', key: {...a.key}, model: {...a.model}, list: {...a.list}}; } catch {}
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(s)); return true; } catch { return false; } };
  const modelOf = id => s.model[id] || LIST[id].free[0] || LIST[id].first;
  const nameOf = (id, m) => NICE[m] || s.list[id]?.find(x => x.id === m)?.name || m;
  const has = id => !!s.key[id], ready = () => has(s.use);
  const isFree = (id, m) => LIST[id].free.includes(m) || /:free$/.test(m);
  const known = id => { const a = s.list[id]?.length ? s.list[id] : LIST[id].free.concat(LIST[id].first || []).map(m => ({id: m, name: NICE[m] || m})), now = modelOf(id); return a.some(x => x.id === now) ? a : [{id: now, name: nameOf(id, now)}, ...a]; };

  // ---- one request ----
  const fail = (code, more) => Object.assign(new Error(code), {code, ...more});
  async function http(url, opt, signal) {
    const c = new AbortController(); let slow = false;
    const t = setTimeout(() => { slow = true; c.abort(); }, 120000), stop = () => c.abort();
    if (signal?.aborted) stop(); signal?.addEventListener('abort', stop);
    let r, text;
    try { r = await fetch(url, {...opt, signal: c.signal, cache: 'no-store', credentials: 'omit'}); text = await r.text(); }
    catch { throw fail(signal?.aborted ? 'cancelled' : slow ? 'slow' : navigator.onLine === false ? 'offline' : 'network'); }
    finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
    let d = null; try { d = JSON.parse(text); } catch {}
    return {ok: r.ok, status: r.status, d, text};
  }
  function trouble(r) {                        // the company's error, sorted by what the person can do about it
    const all = r.text.slice(0, 6000), e = (Array.isArray(r.d) ? r.d[0] : r.d)?.error, msg = String(e?.message || '').split('\n')[0].slice(0, 200), n = r.status;
    const is = x => x.test(all);
    if (is(/API_KEY_INVALID|API key not valid|API key expired|invalid x-api-key|incorrect api key|invalid_api_key/i)) return fail('bad_key', {msg});
    if (is(/leaked/i)) return fail('leaked', {msg}); if (n >= 400 && n < 404 && is(/unrestricted/i)) return fail('old_key', {msg});
    if (n === 401) return fail('bad_key', {msg});
    if (n === 402 || is(/insufficient_quota|credit balance|requires more credits/i)) return fail('no_credit', {msg});
    if (n === 403) return fail(is(/VERIFICATION_REQUIRED|verify your project|project verification/i) ? 'verify' : is(/free tier is not available/i) ? 'no_free_project' : 'denied', {msg});
    if (n === 404) return fail('no_model', {msg});
    if (n === 429) {
      if (is(/limit: 0\b/)) return fail('no_free', {msg});
      const wait = Math.ceil(+(all.match(/retry(?:Delay"?\s*:\s*"| in )([\d.]+)\s*s/i)?.[1] || 0));
      return fail(is(/PerDay|per[ -]day|quota_exceeded/i) ? 'day_limit' : 'too_fast', {msg, wait});
    }
    if (n >= 500) return fail('busy', {msg});
    return fail('bad_request', {msg});
  }
  const bare = new Set();                      // models that turned the optional settings down: ask them without
  async function once(id, model, q, signal) {
    const key = s.key[id], extra = !bare.has(id + model), J = {'content-type': 'application/json'}; let r, text, cut;
    if (id === 'gemini') {
      const g = {}; if (extra) { g.thinkingConfig = {thinkingLevel: 'low'}; if (q.json) g.responseMimeType = 'application/json'; }
      r = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {method: 'POST', headers: {...J, 'x-goog-api-key': key},
        body: JSON.stringify({...(q.system && {systemInstruction: {parts: [{text: q.system}]}}), contents: q.messages.map(m => ({role: m.role === 'assistant' ? 'model' : 'user', parts: [{text: m.content}]})), generationConfig: g})}, signal);
      if (r.ok) { const c = r.d?.candidates?.[0]; text = (c?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join(''); cut = c?.finishReason === 'MAX_TOKENS'; }
    } else if (id === 'claude') {
      r = await http('https://api.anthropic.com/v1/messages', {method: 'POST', headers: {...J, 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'},
        body: JSON.stringify({model, max_tokens: 16000, ...(q.system && {system: q.system}), messages: q.messages})}, signal);
      if (r.ok) { text = (r.d?.content || []).filter(x => x.type === 'text').map(x => x.text).join(''); cut = r.d?.stop_reason === 'max_tokens'; }
    } else {
      r = await http(LIST[id].base + '/chat/completions', {method: 'POST', headers: {...J, authorization: 'Bearer ' + key},
        body: JSON.stringify({model, messages: [...(q.system ? [{role: 'system', content: q.system}] : []), ...q.messages], ...(extra && id === 'openai' && {reasoning_effort: 'low'}), ...(extra && q.json && {response_format: {type: 'json_object'}})})}, signal);
      if (r.ok && r.d?.error) r = {...r, ok: false, status: +r.d.error.code || 500};
      if (r.ok) { const c = r.d?.choices?.[0], m = c?.message?.content; text = Array.isArray(m) ? m.map(x => x.text || '').join('') : m || ''; cut = c?.finish_reason === 'length'; }
    }
    if (r.ok) { if (!text?.trim()) throw fail('empty'); return {text, truncated: !!cut}; }
    const e = trouble(r); if (e.code === 'bad_request' && extra) { bare.add(id + model); return once(id, model, q, signal); }
    throw e;
  }
  const spent = new Map();                     // models whose free requests ran out, and when
  async function ask(q, signal) {
    const id = s.use, model = modelOf(id); if (!has(id)) throw fail('none', {id});
    try {
      try { return await once(id, model, q, signal); }
      catch (e) { if (e.code !== 'busy') throw e; await new Promise(r => setTimeout(r, 2500)); if (signal?.aborted) throw fail('cancelled'); return await once(id, model, q, signal); }
    } catch (e) { if (e.code === 'day_limit') spent.set(model, Date.now()); throw Object.assign(e, {id, model}); }
  }
  function parse(t) {
    const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) throw fail('invalid_json'); t = t.slice(a, b + 1);
    try { return JSON.parse(t); } catch {}
    try { return JSON.parse(t.replace(/[\u0000-\u001f]+/g, ' ').replace(/,\s*([}\]])/g, '$1')); } catch { throw fail('invalid_json'); }
  }
  async function json(prompt, check, signal) { // one quiet second try when the answer cannot be used
    for (let n = 0; ; n++) {
      const r = await ask({messages: [{role: 'user', content: prompt}], json: true}, signal);
      try { return check(parse(r.text)); } catch (e) { if (n || e.code !== 'invalid_json') throw Object.assign(e, {id: s.use, model: modelOf(s.use)}); }
    }
  }

  // ---- settings: the models a key can use, and a real test ----
  const NOT_TEXT = {openrouter: /embed|image|tts|audio|whisper|moderation|guard/i, other: /embed|image|tts|audio|speech|live|transcri|robot|computer|omni|decision|banana|research|realtime|moderation|search|codex|instruct|sora|whisper/i};
  async function models(id) {
    const key = s.key[id]; let r, a;
    if (id === 'gemini') { r = await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {headers: {'x-goog-api-key': key}}); if (!r.ok) throw trouble(r); a = (r.d?.models || []).filter(m => /^models\/gemini-/.test(m.name) && (m.supportedGenerationMethods || []).includes('generateContent')).map(m => ({id: m.name.slice(7), name: m.displayName || m.name.slice(7)})); }
    else if (id === 'claude') { r = await http('https://api.anthropic.com/v1/models?limit=100', {headers: {'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'}}); if (!r.ok) throw trouble(r); a = (r.d?.data || []).map(m => ({id: m.id, name: m.display_name || m.id})); }
    else { r = await http(LIST[id].base + '/models', {headers: {authorization: 'Bearer ' + key}}); if (!r.ok) throw trouble(r); a = (r.d?.data || []).map(m => ({id: m.id, name: m.name || m.id})); if (id === 'openai') a = a.filter(m => /^(gpt-|o\d|chatgpt-)/.test(m.id)); }
    a = a.filter(m => !(NOT_TEXT[id] || NOT_TEXT.other).test(m.id)); if (id === 'openrouter' && !a.some(m => m.id === 'openrouter/free')) a.unshift({id: 'openrouter/free', name: NICE['openrouter/free']});
    const order = m => { const i = LIST[id].free.indexOf(m.id); return i >= 0 ? i : isFree(id, m.id) ? 50 : m.id === LIST[id].first ? 60 : 99; };
    a = a.map((m, i) => ({...m, name: NICE[m.id] || m.name, i})).sort((x, y) => order(x) - order(y) || x.i - y.i).map(({id, name}) => ({id, name}));
    return id === 'openrouter' ? a.filter(m => isFree(id, m.id)).slice(0, 60).concat(a.filter(m => !isFree(id, m.id)).slice(0, 200)) : a;
  }
  async function test(id) {                    // checks the key, refreshes the list, then asks the chosen model for one word
    const was = s.use; s.use = id;
    try {
      let list = null; try { list = await models(id); } catch (e) { if (!['bad_request', 'no_model', 'denied'].includes(e.code)) throw e; }
      if (list?.length) { s.list[id] = list; const now = modelOf(id); if (!list.some(m => m.id === now)) s.model[id] = list[0].id; }
      await ask({messages: [{role: 'user', content: 'Reply with the single word OK.'}]}); save(); return nameOf(id, modelOf(id));
    } catch (e) { s.use = was; throw Object.assign(e, {id, model: modelOf(id)}); }
  }
  // Which company a pasted key belongs to, when its first letters say so.
  const owner = k => /^sk-ant-/.test(k) ? 'claude' : /^sk-or-/.test(k) ? 'openrouter' : /^sk-/.test(k) ? 'openai' : /^(AIza|AQ\.)/.test(k) ? 'gemini' : /^(github_pat_|gh[a-z]_)/.test(k) ? 'github' : '';
  const clean = k => k.replace(/[\s\u200b-\u200d\ufeff"'`]/g, '');

  // Something else to switch to after a failure: another free model first, then another company with a key.
  function others(e) {
    const out = [], old = 864e5 / 2, id = s.use, now = modelOf(id);
    if (['day_limit', 'too_fast', 'busy', 'slow', 'no_model', 'no_free', 'empty', 'invalid_json'].includes(e.code)) for (const m of LIST[id].free) if (m !== now && !(Date.now() - spent.get(m) < old) && (!s.list[id]?.length || s.list[id].some(x => x.id === m))) { out.push({id, model: m}); break; }
    for (const o in LIST) if (o !== id && has(o)) out.push({id: o, model: modelOf(o)});
    return out.slice(0, 2).map(o => ({...o, name: nameOf(o.id, o.model)}));
  }

  function why(e) {
    const a = LIST[e?.id || s.use], who = a.name, m = nameOf(e?.id || s.use, e?.model || modelOf(e?.id || s.use)), note = e?.msg ? `\n（${who} 的說明：${e.msg}）` : '';
    return {
      none: '還沒有設定 AI。單字測驗和發音不用 AI，短文和問老師才需要。',
      bad_key: `${who} 說這把金鑰不對。重新複製一次再貼上。如果是剛申請的，等一分鐘再試。`,
      leaked: `這把金鑰曾經外流，被 ${who} 停用了。重新申請一把就好。`,
      old_key: 'Google 不再接受這種舊式金鑰。到拿金鑰的頁面重新建立一把就好。',
      verify: 'Google 要你先驗證這個專案。打開拿金鑰的頁面，按「Verify project」，用手機掃描 QR code。',
      no_free_project: 'Google 沒有給這個專案免費額度。換一個 Google 帳號申請金鑰試試看。',
      no_free: `${m} 沒有免費額度，換一個模型就好。`,
      no_credit: `${who} 的儲值用完了，或還沒有儲值。`,
      denied: `${who} 不讓這把金鑰使用。${note}`,
      no_model: `找不到「${m}」，可能已經停用了，換一個模型就好。`,
      day_limit: `${m} 今天的免費次數用完了。每個模型分開計算，換一個模型就能繼續。${(e?.id || s.use) === 'gemini' ? '次數每天下午 3、4 點（台灣時間）重新計算。' : ''}`,
      too_fast: `問得太快了，等 ${e?.wait > 0 ? e.wait : 60} 秒再試，或先換一個模型。`,
      busy: `${who} 現在太忙，等一下再試。`,
      slow: '等太久了，再試一次，或換一個模型。',
      offline: '現在沒有網路。單字測驗還是可以練，連上網路再讀短文。',
      network: `連不上 ${who}。先檢查網路，再試一次。${e?.id === 'openai' ? '金鑰不對或沒有儲值時也會這樣。' : ''}`,
      empty: '這次 AI 沒有回答，再試一次。',
      invalid_json: '這次寫出來的格式不對，再試一次，或換一個模型。',
      bad_request: `${who} 沒有接受這次的要求。換一個模型試試看。${note}`
    }[e?.code] || '出了一點問題，再試一次。';
  }

  return {
    LIST, ask, json, test, others, why, owner, clean, has, ready, isFree, known, nameOf,
    get use() { return s.use; }, get model() { return modelOf(s.use); }, modelOf,
    name: () => nameOf(s.use, modelOf(s.use)), key: id => s.key[id] || '',
    setKey(id, k) { if (k) s.key[id] = k; else { delete s.key[id]; delete s.list[id]; if (s.use === id) s.use = Object.keys(LIST).find(has) || 'gemini'; } return save(); },
    pick(id, m) { s.use = id; if (m) s.model[id] = m; save(); }, setModel(id, m) { s.model[id] = m; save(); },
    ready_list: () => Object.keys(LIST).filter(has),
    bag: () => ({use: s.use, key: {...s.key}, model: {...s.model}}),                    // for the code that sets up another device
    unpack(x) { let n = 0; for (const id in LIST) { const k = x?.key?.[id], m = x?.model?.[id]; if (typeof k === 'string' && k && k.length < 600) { s.key[id] = clean(k); n++; if (typeof m === 'string' && m.length < 200) s.model[id] = m; } } if (has(x?.use)) s.use = x.use; else if (!has(s.use)) s.use = Object.keys(LIST).find(has) || 'gemini'; save(); return n; }
  };
})();
if (typeof module !== 'undefined') module.exports = AI;
