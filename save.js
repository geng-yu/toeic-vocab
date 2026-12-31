// Where progress is kept: always in this browser, and, once the person connects it, in a secret gist in their own GitHub
// account, so a phone and a computer share one save. A gist is GitHub's notepad: it is not part of the website's repository.
const Save = (() => {
  const LOCAL = 'toeic-vocab', STORE = 'toeic-vocab-github', FILE = 'toeic-vocab-progress.json', API = 'https://api.github.com';
  const fail = code => Object.assign(new Error(code), {code});
  const read = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  let g = {key: '', id: '', was: '', ...read(STORE)};

  // One shape for the gist and the backup file. Anything that does not look like progress is dropped on the way in.
  const wrap = docs => JSON.stringify({app: 'toeic-vocab', v: 1, saved: new Date().toISOString(), docs});
  const num = x => typeof x === 'number' && isFinite(x);
  function unwrap(text) {
    let d; try { d = JSON.parse(text); } catch { throw fail('file'); }
    if (d?.app !== 'toeic-vocab' || !d.docs || typeof d.docs !== 'object') throw fail('file');
    const out = {};
    for (const [id, v] of Object.entries(d.docs)) {
      if (!v || typeof v !== 'object') continue;
      if (id === 'me') out.me = {set: String(v.set || 'd01'), round: num(v.round) ? v.round : 0, auto: v.auto !== false, rate: [0.75, 1, 1.2].includes(v.rate) ? v.rate : 1, ai: !!v.ai, read: num(v.read) ? v.read : 0, t: num(v.t) ? v.t : 0};
      else if (/^[da]\d\d$/.test(id)) out[id] = {w: Object.fromEntries(Object.entries(v.w || {}).filter(([k, x]) => /^\d+_\d+$/.test(k) && Array.isArray(x) && x.length === 4 && x.every(num))), r: (Array.isArray(v.r) ? v.r : []).map(x => num(x) ? x : 0)};
    }
    return out;
  }

  async function http(path, opt = {}) {
    let r;
    try { r = await fetch(API + path, {...opt, cache: 'no-store', headers: {accept: 'application/vnd.github+json', authorization: 'Bearer ' + g.key, ...(opt.body && {'content-type': 'application/json'})}}); }
    catch { throw fail(navigator.onLine === false ? 'offline' : 'network'); }
    if (r.ok) return r.json();
    if (r.status === 401) throw fail('key');
    if (r.status === 429 || r.headers.get('x-ratelimit-remaining') === '0') throw fail('limit');
    if (r.status === 403) throw fail(/rate limit/i.test(await r.text().catch(() => '')) ? 'limit' : 'permission');
    throw fail(r.status === 404 ? 'gone' : 'network');
  }
  async function find() {                      // the save another device made: the oldest one, so every device picks the same
    for (let n = 1; n <= 10; n++) {
      const l = await http(`/gists?per_page=100&page=${n}`), hit = l.filter(x => x.files?.[FILE]).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
      if (hit.length) return hit[0].id; if (l.length < 100) return '';
    }
    return '';
  }
  async function make(docs) { return (await http('/gists', {method: 'POST', body: JSON.stringify({description: '多益單字陪練的進度，網頁自動存檔用，請不要刪除', public: false, files: {[FILE]: {content: wrap(docs)}}})})).id; }

  return {
    FILE, wrap, unwrap, read: () => read(LOCAL), write: v => write(LOCAL, v),
    on: () => !!(g.key && g.id), url: () => g.id ? 'https://gist.github.com/' + g.id : '',
    // Opens GitHub's own form with the name, the one permission and a one-year life already filled in.
    link: 'https://github.com/settings/personal-access-tokens/new?name=toeic-vocab&description=' + encodeURIComponent('多益單字陪練：只用來存進度') + '&expires_in=366&gists=write',
    // Connects a key: the save this device used before, else one found in the account, else a new one. True when it made a new one.
    async connect(key, docs) {
      const old = g, was = g.id || g.was || ''; let made = false; g = {key, id: was, was};
      try {
        if (was) await http('/gists/' + was).catch(e => { if (e.code !== 'gone') throw e; g.id = ''; });
        if (!g.id) g.id = await find();
        if (!g.id) { g.id = await make(docs).catch(e => { throw e.code === 'gone' ? fail('permission') : e; }); made = true; }
        write(STORE, g); return made;
      } catch (e) { g = old; throw e; }
    },
    off() { g = {key: '', id: '', was: g.id || g.was || ''}; write(STORE, g); },
    bag: () => g.key && g.id ? {key: g.key, id: g.id} : null,                          // for the code that sets up another device
    adopt(x) { if (/^[\w-]{10,300}$/.test(x?.key) && /^[0-9a-f]{20,40}$/i.test(x?.id)) { g = {key: x.key, id: x.id, was: ''}; write(STORE, g); return true; } return false; },
    async pull() { const d = await http('/gists/' + g.id), t = d.files?.[FILE]?.content; try { return unwrap(t || ''); } catch { return {}; } },
    async push(docs) { await http('/gists/' + g.id, {method: 'PATCH', body: JSON.stringify({files: {[FILE]: {content: wrap(docs)}}})}); },
    async again(docs) { g.id = await find() || await make(docs); write(STORE, g); },   // the gist was deleted
    why: e => ({
      key: 'GitHub 說這把鑰匙不對，或已經過期。重新拿一把貼上就好，進度還在這台裝置裡。',
      permission: '這把鑰匙沒有 Gists 權限。用上面的按鈕重新拿一把，「Gists」那一項已經幫你選好了。',
      limit: 'GitHub 說太頻繁了，等幾分鐘會自己再試。', offline: '現在沒有網路，進度先留在這台裝置，連上後會自動存。',
      gone: 'GitHub 上的存檔不見了，會重新建立一份。', file: '這個檔案不是單字陪練的備份檔。'
    })[e?.code] || '連不上 GitHub，進度先留在這台裝置，稍後會再試。'
  };
})();
if (typeof module !== 'undefined') module.exports = Save;
