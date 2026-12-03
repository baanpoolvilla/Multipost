/* Live advice under a message box: which "@ชื่อเพจ" will be tagged, which will
   not, and a button to swap in the right name. Tag rules are the same as the
   Agent's (facebookBot._mentionSegments): exact known name, longest first. */
function _mentionNorm(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ''); }

function _mentionDice(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const left = new Map();
  for (let i = 0; i < a.length - 1; i++) { const k = a.slice(i, i + 2); left.set(k, (left.get(k) || 0) + 1); }
  let hit = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const k = b.slice(i, i + 2);
    if (left.get(k) > 0) { hit++; left.set(k, left.get(k) - 1); }
  }
  return 2 * hit / (a.length + b.length - 2);
}

// [{ kind:'ok'|'self'|'glued'|'unknown', start, end, text, suggestions:[{name,end}] }]
function analyzeMentions(text, names, self) {
  const known = [...new Set((names || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  const out = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '@' || /[A-Za-z0-9._\/-]/.test(text[i - 1] || '')) continue;
    const name = known.find(n => text.startsWith(n, i + 1));
    if (name) {
      const end = i + 1 + name.length;
      const glued = /[\p{L}\p{N}\p{M}]/u.test(text[end] || '');
      out.push({ kind: name === self ? 'self' : glued ? 'glued' : 'ok', start: i, end, text: name, suggestions: [] });
      i = end - 1;
      continue;
    }
    const line = text.slice(i + 1).split(/[\n@]/)[0].slice(0, 120);
    if (!line.trim() || /^\s/.test(line)) continue;
    // Try the line's first 1, 2, 3… words against every name: the typed name
    // can be cut short ("@Sicily Pool") or misspelled, with more text after it.
    const ends = [...line.matchAll(/\S+/g)].map(m => m.index + m[0].length);
    const best = [];
    for (const n of known) {
      if (n === self) continue;
      const want = _mentionNorm(n);
      let top = null;
      for (const e of ends) {
        const got = _mentionNorm(line.slice(0, e));
        if (got.length < 3) continue;
        const score = want.startsWith(got) ? Math.max(0.7 + 0.3 * got.length / want.length, 0) : _mentionDice(got, want);
        if (!top || score > top.score) top = { name: n, end: i + 1 + e, score };
      }
      if (top && top.score >= 0.6) best.push(top);
    }
    best.sort((a, b) => b.score - a.score);
    const end = best.length ? best[0].end : i + 1 + ends[0];
    out.push({ kind: 'unknown', start: i, end, text: text.slice(i + 1, end), suggestions: best.slice(0, 3) });
  }
  return out;
}

const MENTION_ADVICE = {
  ok:      m => `✅ จะแท็ก ${m.text}`,
  self:    m => `⚠️ ${m.text} คือเพจที่ใช้โพส น่าจะแท็กไม่ติด`,
  glued:   m => `⚠️ มีตัวอักษรติดท้ายชื่อ ${m.text} ควรเว้นวรรค`,
  unknown: m => `❌ ไม่พบเพจ "@${m.text}" จะไม่ถูกแท็ก และ @ จะติดไปในโพส`,
};

// Returns a function that refreshes the advice (call it when names or the
// posting Page change).
function attachMentionAdvisor(el, box, getNames, getSelf) {
  if (!el || !box) return () => {};
  let timer = null, shown = '';
  const fix = (m, s) => {
    const now = analyzeMentions(el.value, getNames(), getSelf()).find(x => x.start === m.start && x.text === m.text);
    if (!now) return render();
    el.focus();
    el.setSelectionRange(m.start, s.end);
    el.setRangeText(`@${s.name}`, m.start, s.end, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    render();
  };
  const render = () => {
    const names = getNames().filter(Boolean);
    const list = names.length ? analyzeMentions(el.value, names, getSelf()) : [];
    const key = JSON.stringify(list);
    if (key === shown) return; // unchanged: don't make screen readers repeat it
    shown = key;
    box.replaceChildren(...list.map(m => {
      const row = document.createElement('div');
      row.className = `mention-advice ${m.kind}`;
      row.append(MENTION_ADVICE[m.kind](m));
      if (m.suggestions.length) {
        row.append(' หมายถึง: ');
        for (const s of m.suggestions) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = s.name;
          b.addEventListener('click', () => fix(m, s));
          row.append(b, ' ');
        }
      }
      return row;
    }));
  };
  // Wait for a pause in typing, so a half-typed name is not flagged.
  const later = () => { clearTimeout(timer); timer = setTimeout(render, 600); };
  el.addEventListener('input', later);
  later();
  return later;
}

if (typeof module !== 'undefined') module.exports = { analyzeMentions };
