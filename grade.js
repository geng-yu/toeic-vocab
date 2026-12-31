// Pure rules: marking typed answers, spacing reviews, splitting rounds. No page access here.
const Grade = (() => {
  // ---- Chinese meanings ----
  const trimZh = s => s.replace(/[\s.。…~～·!！?？'"「」]/g, '').replace(/^(使|令|把|將|被)(?=..)/, '').replace(/(?<=.)(的|地|了|著)$/, '');
  const parts = s => s.split(/[；;，,、\/／()（）]+/).map(trimZh).filter(Boolean);
  const neg = s => /[不無非沒未]/.test(s);
  const pieces = s => Array.from({length: Math.max(0, s.length - 1)}, (_, i) => s.slice(i, i + 2));
  function close(a, t) {
    if (a === t) return true;
    if (neg(a) !== neg(t)) return false;
    if (a.length === 1) return t.length <= 2 && t.includes(a);
    if (t.includes(a) || (t.length > 1 && a.includes(t))) return true;
    const short = a.length < t.length ? a : t, long = short === a ? t : a;
    return pieces(short).some(p => long.includes(p)) && 2 * 2 >= short.length;
  }
  // true = clearly the listed meaning; false = not sure, so the learner decides
  const zh = (typed, w) => parts(typed).some(a => w.m.some(([, m]) => parts(m).some(t => close(a, t))));

  // ---- English spelling ----
  const flat = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`]/g, "'").replace(/[-‐–]/g, ' ').replace(/[.!,;]+$/g, '').replace(/\s+/g, ' ').trim();
  function dist(a, b) {
    const d = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let p = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j++) { const q = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] !== b[j - 1])); p = q; }
    }
    return d[b.length];
  }
  const swapped = (a, b) => { // two neighbouring letters in the wrong order: lanuch
    if (a.length !== b.length) return false;
    const i = [...a].findIndex((c, k) => c !== b[k]);
    return i >= 0 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  };
  const forms = t => { const f = flat(t); return [f, f.replace(/ (v ing|to do|do)$/, ''), f.replace(/v ing$/, 'doing')]; };
  const bases = s => [s, s.replace(/s$/, ''), s.replace(/es$/, ''), s.replace(/d$/, ''), s.replace(/ed$/, ''), s.replace(/ing$/, ''), s.replace(/ing$/, 'e'), s.replace(/ies$/, 'y'), s.replace(/ied$/, 'y')];
  // 'ok' | 'form' (right word, other ending) | 'typo' (one letter off) | 'other' (another word in the list) | 'no'
  function en(typed, w, known) {
    const a = flat(typed), f = forms(w.w);
    if (!a) return 'no';
    if (f.includes(a)) return 'ok';
    if (known && known.has(a)) return 'other';
    if (a.length > 3 && !a.includes(' ') && bases(a).includes(f[0])) return 'form';
    if (f[0].length >= 5 && f.some(x => dist(a, x) === 1 || swapped(a, x))) return 'typo';
    return 'no';
  }
  // l＿＿＿＿＿ with the first n letters shown
  function gap(term, n = 1) {
    let left = n;
    return term.split(' ').map((p, i) => {
      if (/^(V-ing|A|B)$/.test(p)) return p;
      const show = i ? Math.max(1, Math.min(p.length, left)) : Math.min(p.length, Math.max(1, left));
      left -= p.length;
      return [...p].map((c, j) => j < show || /[^\p{L}]/u.test(c) ? c : '＿').join('');
    }).join('  ');
  }

  // ---- reading answers: "1a 2b 3c", "abc", "a b c" ----
  function choices(text, n) {
    const out = {}, t = text.toLowerCase().replace(/[，、；]/g, ' ');
    for (const m of t.matchAll(/(\d)\s*[.:：)）-]?\s*\(?([a-d])(?![a-z])/g)) if (+m[1] >= 1 && +m[1] <= n) out[m[1]] = m[2].toUpperCase();
    if (!Object.keys(out).length) { const l = t.replace(/[^a-z]/g, ''); if (l.length === n && /^[a-d]+$/.test(l)) [...l].forEach((c, i) => out[i + 1] = c.toUpperCase()); }
    return out;
  }

  // ---- spaced review: [box 0-5, due day, right, wrong] ----
  const GAP = [1, 3, 7, 14, 30];
  function review(old, how, day) { // how: 'good' first try right, 'soft' needed a hint, 'bad' missed
    let [box, , right, wrong] = old || [0, 0, 0, 0];
    if (how === 'good') { box = Math.min(5, box + 1); right++; } else if (how === 'soft') { box = Math.max(1, box); right++; } else { box = 1; wrong++; }
    return [box, day + (how === 'good' ? GAP[box - 1] : 1), right, wrong];
  }
  // rounds of at most ten, as even as possible, never a leftover of one or two
  function rounds(list, max = 10) {
    const k = Math.ceil(list.length / max), base = Math.floor(list.length / k), extra = list.length % k, out = [];
    for (let i = 0, at = 0; i < k; i++) { const n = base + (i < extra ? 1 : 0); out.push(list.slice(at, at + n)); at += n; }
    return out;
  }
  return {zh, en, gap, choices, review, rounds, flat, dist, GAP};
})();
if (typeof module !== 'undefined') module.exports = Grade;
