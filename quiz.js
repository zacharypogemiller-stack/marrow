// Marrow: practice rounds (Type it, Find it, Name it, Sprint), answer checking and saved progress.
// The quiz points at bones with the viewer's outline and label. It never changes a bone's colour.

const $ = (s) => document.querySelector(s);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const LEVELS = [
  { id: 'easy', name: 'Easy', what: 'groups' },
  { id: 'medium', name: 'Medium', what: 'bones' },
  { id: 'hard', name: 'Hard', what: 'pieces, with side' },
];
export const MODES = [
  { id: 'type', name: 'Learn', how: 'The name is shown. Type it to learn it. Warm-up only.' },
  { id: 'find', name: 'Find it', how: 'A name is shown. Click that bone.' },
  { id: 'recall', name: 'Name it', how: 'Only the bone lights up. Name it from memory.' },
];
const SPRINT_SECONDS = 60, ROUND = 10;   // a round asks up to ROUND items, the ones not yet done first

// ---------- answers ----------
const ORD = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const REGION = { c: 'cervical vertebra', t: 'thoracic vertebra', l: 'lumbar vertebra' };
const SIDE_WORDS = /\b(left|right|lt|rt|l|r)\b/g;
const SYN = {   // everyday or older names, all in normalised form
  'hip': ['coxal', 'os coxae', 'innominate', 'pelvic', 'pelvis'],
  'triquetral': ['triquetrum'], 'navicular of foot': ['navicular'], 'scaphoid': ['navicular of hand'],
  'body of sternum': ['sternal body', 'gladiolus', 'sternum body', 'mesosternum'], 'manubrium': ['manubrium of sternum'],
  'xiphoid process': ['xiphoid', 'xiphisternum'], 'inferior nasal concha': ['inferior turbinate', 'inferior concha'],
  'atlas': ['c1', 'first cervical vertebra'], 'axis': ['c2', 'second cervical vertebra'],
  'mandible': ['jaw', 'jawbone', 'lower jaw'], 'maxilla': ['upper jaw', 'maxillary'], 'zygomatic': ['cheekbone', 'cheek', 'malar', 'zygoma'],
  'clavicle': ['collarbone', 'collar'], 'scapula': ['shoulder blade'], 'patella': ['kneecap', 'knee cap'], 'coccyx': ['tailbone', 'tail'],
  'malleus': ['hammer'], 'incus': ['anvil'], 'stapes': ['stirrup'], 'femur': ['thighbone', 'thigh'], 'tibia': ['shinbone', 'shin'],
  'calcaneus': ['heel', 'calcaneum', 'heelbone'], 'talus': ['astragalus', 'ankle'], 'trapezium': ['greater multangular'], 'trapezoid': ['lesser multangular'],
  'humerus': ['upper arm'], 'cranial': ['cranium', 'skull cap', 'braincase', 'neurocranium'], 'facial': ['face', 'viscerocranium'],
  'ear ossicle': ['ossicle', 'middle ear', 'ear'], 'tooth': ['teeth'], 'sacrum and coccyx': ['sacrum coccyx'],
};
const FINGER = { thumb: ['first finger', 'pollex'], index: ['second', 'pointer'], middle: ['third'], ring: ['fourth'], little: ['fifth', 'pinky', 'pinkie', 'small'] };
const TOE = { big: ['first', 'great', 'hallux'], second: [], third: [], fourth: [], little: ['fifth', 'small', 'pinky'] };

export function norm(s) {
  s = ` ${s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ')} `.replace(/\s+/g, ' ');
  s = s.replace(/^ ([ctl])(\d{1,2}) $/, ' $1 $2 ');                                           // t9 -> t 9
  s = s.replace(/ (\d{1,2})(st|nd|rd|th)? /g, (_, n) => ` ${ORD[+n] || n} `);                 // 5 / 5th -> fifth
  s = s.replace(/[a-z]{4,}/g, (w) => { if (ORD.includes(w)) return w; const near = ORD.filter((o) => lev(w, o) === 1); return near.length === 1 ? near[0] : w; });   // fifht -> fifth
  s = s.replace(new RegExp(`^ ([ctl]) ?(${ORD.join('|')}) $`), (_, r, n) => ` ${n} ${REGION[r]} `);   // T9 -> ninth thoracic vertebra
  for (const k of ['rib', 'metacarpal', 'metatarsal', 'costal cartilage', 'cervical vertebra', 'thoracic vertebra', 'lumbar vertebra'])
    s = s.replace(new RegExp(` ${k}s? (${ORD.join('|')}) `), (_, o) => ` ${o} ${k} `);      // rib fifth -> fifth rib
  s = s.replace(/ (the|os|bones?|of the) /g, (m, w) => (w === 'of the' ? ' of ' : ' '));
  s = s.replace(/ secondary /g, ' ').replace(/ vertebrae /g, ' vertebra ').replace(/ phalanges /g, ' phalanx ');
  s = s.replace(/ maxillary (?=(\w+ )?(incisor|canine|premolar|molar))/g, ' upper ').replace(/ mandibular (?=(\w+ )?(incisor|canine|premolar|molar))/g, ' lower ');
  s = s.replace(/ cuspid /g, ' canine ').replace(/ bicuspid /g, ' premolar ');
  return s.replace(/\s+/g, ' ').trim().replace(/(?<=\w{4})s$/, '');                        // plural -> singular
}
const strip = (s) => s.replace(SIDE_WORDS, ' ').replace(/\s+/g, ' ').trim();

function forms(name) {   // every accepted way of saying one name (already normalised, side removed)
  const base = strip(norm(name)), out = new Set([base]);
  for (const [k, v] of Object.entries(SYN)) if (base === k || base === norm(k)) v.forEach((x) => out.add(norm(x)));
  let m = base.match(/^(proximal|middle|distal) phalanx of (\w+) (finger|toe)$/) || base.match(/^(proximal|distal) phalanx of (thumb)$/);
  if (m) {
    const [, row, digit, kind = 'finger'] = m, alias = (kind === 'toe' ? TOE : FINGER)[digit] || [];
    for (const a of [digit, ...alias]) { out.add(`${row} phalanx of ${a} ${kind}`); out.add(`${row} phalanx of ${a}`); out.add(`${row} phalanx ${a}`); out.add(`${a} ${row} phalanx`); out.add(`${a} ${kind} ${row} phalanx`); out.add(`${row} ${a} ${kind}`); }
  }
  for (const f of [...out]) if (f.endsWith(' vertebra')) out.add(f.replace(/ vertebra$/, ''));
  for (const f of [...out]) if (f.endsWith(' tooth')) out.add(f.replace(/ tooth$/, ''));   // "upper first molar" = "upper first molar tooth"
  return out;
}
function lev(a, b) {   // edit distance; swapping two neighbouring letters counts as one typo
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
// Words that tell neighbouring bones apart must be exact; small typos are forgiven only elsewhere,
// and only when the closest name in the round is the one being asked about.
const KEYWORDS = new Set([...ORD, 'upper', 'lower', 'proximal', 'middle', 'distal', 'cervical', 'thoracic', 'lumbar',
  'medial', 'intermediate', 'lateral', 'central', 'true', 'false', 'floating', 'incisor', 'canine', 'premolar', 'molar']);
const keys = (s) => s.split(' ').filter((w) => KEYWORDS.has(w)).sort().join(' ');
function distance(said, item) {
  let best = Infinity;
  for (const f of item.forms) if (keys(f) === keys(said)) best = Math.min(best, lev(said, f));
  return best;
}
// ---------- smart correct ----------
// Each typed word is fixed to the closest word the round knows, when exactly one word is that close.
// Words that tell bones apart (third / fourth, upper / lower) are full words of their own, so a typo in one
// lands on the right word, while a different real word is never "fixed" into another.
const FILLER = new Set(['of', 'the', 'a', 'an', 'bone', 'os', 'tooth']);
const tokens = (s) => s.split(' ').filter((w) => w && !FILLER.has(w));
const bag = (s) => tokens(s).sort().join(' ');
const EXTRA = ['left', 'right', 'bones', 'vertebrae', 'phalanges', 'teeth', 'maxillary', 'mandibular', 'cuspid', 'bicuspid', 'secondary', 'finger', 'toe', 'thumb'];
const BASE_VOCAB = new Set([...ORD, ...KEYWORDS, ...EXTRA, ...Object.entries(SYN).flat(2).flatMap((x) => x.split(' ')),
  ...Object.entries(FINGER).flat(2), ...Object.entries(TOE).flat(2)].filter((w) => /^[a-z]+$/.test(w)));
const vocabs = new WeakMap();
function vocabOf(pool) {
  if (!vocabs.has(pool)) { const v = new Set(BASE_VOCAB); for (const it of pool) for (const f of it.forms) for (const w of f.split(' ')) if (/^[a-z]+$/.test(w)) v.add(w); vocabs.set(pool, v); }
  return vocabs.get(pool);
}
export function spell(input, vocab) {
  let fixed = false;
  const text = input.toLowerCase().replace(/[a-z]{4,}/g, (w) => {
    if (vocab.has(w) || vocab.has(w.replace(/e?s$/, ''))) return w;
    const tol = w.length >= 10 ? 3 : w.length >= 6 ? 2 : 1;
    let best = null, bd = Infinity, tie = false;
    for (const v of vocab) {
      if (v.length < 3 || Math.abs(v.length - w.length) > tol) continue;
      const d = lev(w, v); if (d < bd) { bd = d; best = v; tie = false; } else if (d === bd) tie = true;
    }
    if (best && bd <= tol && !tie) { fixed = true; return best; }
    return w;
  });
  return { text, fixed };
}
// two items are the same bone when only the side differs (left / right in Hard)
const sameBone = (a, b) => a === b || a.key === b.key || strip(norm(a.title)) === strip(norm(b.title));
const holds = (it, t) => [...it.forms].some((f) => { const fw = new Set(tokens(f)); return t.every((w) => fw.has(w)); });

// returns { ok, close, partial, sideWrong }
export function check(input, item, needSide, pool = [item]) {
  const sp = spell(input, vocabOf(pool));
  const said = norm(sp.text), noSide = strip(said);
  if (!noSide) return { ok: false };
  let d = distance(noSide, item), partial = false;
  if (d > 0 && [...item.forms].some((f) => bag(f) === bag(noSide))) d = 0;          // any word order
  if (d > 0) {
    const allowed = Math.max(1, Math.floor(noSide.length / 9));
    let ok = d <= allowed && !pool.some((o) => !sameBone(o, item) && distance(noSide, o) <= d);
    if (!ok) {   // a shorter name is fine when it fits this bone and no other in the round
      const t = tokens(noSide);
      if (t.length && holds(item, t) && !pool.some((o) => !sameBone(o, item) && holds(o, t))) { ok = true; partial = true; d = 0; }
    }
    if (!ok) return { ok: false };
  }
  if (needSide && item.side !== 'mid') {
    const s = (said.match(SIDE_WORDS) || [])[0];
    const side = s && (s[0] === 'l' ? 'left' : 'right');
    if (side !== item.side) return { ok: false, sideWrong: true };
  }
  return { ok: true, close: d > 0 || sp.fixed, partial };
}

// Search: names that match what was typed, with the same typo fixing, everyday names and any word order.
export function search(q, names) {
  const raw = q.trim().toLowerCase(); if (!raw) return [];
  const direct = names.filter((n) => n.includes(raw)).sort((a, b) => a.indexOf(raw) - b.indexOf(raw));
  const fm = new Map(names.map((n) => [n, [...forms(n)]]));
  const vocab = new Set(BASE_VOCAB); for (const fs of fm.values()) for (const f of fs) for (const w of f.split(' ')) if (/^[a-z]+$/.test(w)) vocab.add(w);
  const t = tokens(strip(norm(spell(raw, vocab).text)));
  if (!t.length) return direct;
  // every typed word must start a word of the name (so "temp" finds temporal while typing)
  const fuzzy = names.filter((n) => !direct.includes(n) && fm.get(n).some((f) => { const fw = tokens(f); return t.every((w) => fw.some((x) => x.startsWith(w))); }));
  return [...direct, ...fuzzy];
}

// ---------- the items for a section at a level ----------
export function items(sec, level) {
  const by = new Map();
  for (const p of level === 'hard' ? sec.parts : sec.learn) {
    const key = level === 'easy' ? p.group : level === 'medium' ? p.bone : p.name;
    if (!by.has(key)) by.set(key, { key, parts: [] });
    by.get(key).parts.push(p);
  }
  return [...by.values()].map((it) => {
    const p = it.parts[0];
    const title = level === 'easy' ? p.group : level === 'medium' ? p.bone : p.name;
    return {
      key: it.key, title: cap(title), side: level === 'hard' ? p.side : 'mid',
      meshes: it.parts.map((x) => sec.byName.get(x.name)),
      forms: level === 'easy' ? new Set([...forms(p.group), ...forms(p.group.replace(/ (bones|vertebrae)$/, ''))]) : forms(title),
    };
  });
}

// ---------- saved progress ----------
// Per level, shared by every section (bone names are unique across the skeleton, so the Femur known in
// Lower limb is the Femur known in Whole skeleton too):
//   seen: met in Learn · f: found right first time · n: named right first time (Name it or Sprint)
//   k: KNOWN. Right first time in any test (Find it, Name it, Sprint) makes a bone known; a wrong
//      answer, a hint or "Show me" in any test takes it away again. Learn is a warm-up and never counts.
// Medium also counts a bone known when every one of its Hard pieces is known (left and right femur = femur).
// Sprint bests stay per section and level.
const KEY = 'marrow:v3';
function load() {
  let d; try { d = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (d && d.levels) return d;
  d = { levels: {}, sprint: {} };
  try {   // carry v2 over once (v2 is left in place untouched): any find or name right first time counts as known
    const old = JSON.parse(localStorage.getItem('marrow:v2')) || {};
    for (const [key, v] of Object.entries(old)) {
      const lvl = key.split('|')[1], L = (d.levels[lvl] ||= { seen: [], f: [], n: [], k: [] });
      for (const x of ['seen', 'f', 'n']) L[x] = [...new Set([...L[x], ...(v[x] || [])])];
      L.k = [...new Set([...L.k, ...(v.f || []), ...(v.n || [])])];
      if (v.sprint) d.sprint[key] = Math.max(d.sprint[key] || 0, v.sprint);
    }
  } catch {}
  save(d);
  return d;
}
const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
// parts (optional): the section's parts, so Medium can count bones whose Hard pieces are all known
function prog(sec, lvl, parts) {
  const d = load(), L = d.levels[lvl] || {};
  const p = { sec, lvl, seen: new Set(L.seen || []), f: new Set(L.f || []), n: new Set(L.n || []), k: new Set(L.k || []), sprint: d.sprint[`${sec}|${lvl}`] || 0, viaHard: new Set() };
  if (lvl === 'medium' && parts) {
    const hard = new Set((d.levels.hard || {}).k || []), pieces = new Map();
    for (const x of parts) { if (!pieces.has(x.bone)) pieces.set(x.bone, []); pieces.get(x.bone).push(x.name); }
    for (const [bone, names] of pieces) if (names.every((n) => hard.has(n))) p.viaHard.add(bone);
  }
  return p;
}
function keep(p) {
  const d = load();
  d.levels[p.lvl] = { seen: [...p.seen], f: [...p.f], n: [...p.n], k: [...p.k] };
  if (p.sprint) d.sprint[`${p.sec}|${p.lvl}`] = p.sprint;
  save(d);
}
const isKnown = (p, key) => p.k.has(key) || p.viaHard.has(key);
const tickOf = (p, mode) => (mode === 'type' ? p.seen : mode === 'find' ? p.f : p.n);
function stats(p, keys) {
  const c = (set) => keys.filter((k) => set.has(k)).length;
  return { total: keys.length, seen: c(p.seen), found: c(p.f), named: c(p.n), known: keys.filter((k) => isKnown(p, k)).length };
}
// the item keys of a level, from the parts alone (no model needed): used for the menu bars
export function keysOf(parts, learn, lvl) {
  const src = lvl === 'hard' ? parts : learn;
  return [...new Set(src.map((p) => (lvl === 'easy' ? p.group : lvl === 'medium' ? p.bone : p.name)))];
}
// what Continue does next. Everything known: a mixed review. Otherwise test the bones you have learned
// but do not know yet (Find it, or Name it if you already found them); when fewer than half a round
// are waiting, learn the next new batch first.
function suggest(p, keys) {
  const u = keys.filter((k) => !isKnown(p, k));
  if (!u.length) return { mode: 'recall', review: true };
  const t = u.filter((k) => p.seen.has(k)), fresh = u.length - t.length;
  if (fresh && t.length < ROUND / 2) return { mode: 'type', review: false };
  const needFind = t.filter((k) => !p.f.has(k)).length;
  return { mode: needFind * 2 >= t.length ? 'find' : 'recall', review: false };
}

// ---------- the panel ----------
let api, level = 'medium', game = null;

export function init(a) {
  api = a; try { level = localStorage.getItem('marrow:level'); } catch {} if (!LEVELS.some((l) => l.id === level)) level = 'medium';
  addEventListener('marrow:section', () => { if (game) stop(true); renderPractice(); renderBars(); });
  renderPractice(); renderBars();
  addEventListener('keydown', (e) => { if (e.defaultPrevented || e.target.closest?.('#find,dialog')) return; if (game && e.key === 'Escape') stop(false); else if (!game && onEnd && !$('#game')?.hidden) onEnd(e); });
}

// the menu: one small bar per level, filled by the share of items known
function renderBars() {
  for (const s of api.SECTIONS) {
    const a = document.querySelector(`.sections a[data-id="${s.id}"]`); if (!a) continue;
    api.partsFor(s).then(({ parts, learn }) => {
      let d = a.querySelector('.dots'); if (!d) { d = document.createElement('span'); d.className = 'dots'; a.querySelector('span:nth-child(2)').append(d); }
      const st = LEVELS.map((l) => stats(prog(s.id, l.id, parts), keysOf(parts, learn, l.id)));
      d.innerHTML = st.map((x, i) => `<i class="${x.known === x.total ? 'full' : ''}" title="${LEVELS[i].name}: ${x.known} of ${x.total} known"><b style="width:${Math.round(x.known / x.total * 100)}%"></b></i>`).join('');
      d.setAttribute('aria-label', st.map((x, i) => `${LEVELS[i].name} ${x.known} of ${x.total} known`).join(', '));
    });
  }
}

const unit = (lvl, n) => (lvl === 'easy' ? (n === 1 ? 'group' : 'groups') : lvl === 'medium' ? (n === 1 ? 'bone' : 'bones') : (n === 1 ? 'piece' : 'pieces'));
function renderPractice() {
  const sec = api.sec; if (!sec) return;
  const el = $('#practice');
  const st = Object.fromEntries(LEVELS.map((l) => [l.id, stats(prog(sec.id, l.id, sec.parts), items(sec, l.id).map((x) => x.key))]));
  const cur = st[level], p = prog(sec.id, level, sec.parts), next = suggest(p, items(sec, level).map((x) => x.key)), nm = MODES.find((m) => m.id === next.mode).name;
  const round = Math.min(ROUND, cur.total);
  const counts = { type: ['learned', cur.seen], find: ['found', cur.found], recall: ['named', cur.named] };
  el.innerHTML = `
    <div class="levels" role="radiogroup" aria-label="Level">
      ${LEVELS.map((l) => { const x = st[l.id]; return `<button role="radio" aria-checked="${l.id === level}" data-level="${l.id}">
        <b>${l.name}</b><span>${x.total} ${l.what}</span>
        <span class="known mono">${x.known === x.total ? 'all known' : `${x.known}/${x.total} known`}</span><i class="meter"><b style="width:${Math.round(x.known / x.total * 100)}%"></b></i></button>`; }).join('')}
    </div>
    <button class="start" data-mode="${next.mode}" ${next.review ? 'data-review="1"' : ''}>${next.review ? 'Review' : 'Continue'}: ${nm} <span>${next.review ? `${round} ${unit(level, round)}, mixed` : next.mode === 'type' ? `${Math.min(ROUND, cur.total - cur.seen)} new ${unit(level, 2)}` : `${round} ${unit(level, round)}`}</span></button>
    <p class="status-line">${cur.known === cur.total ? `You know every ${unit(level, 1)} here. ${level !== 'hard' ? `Try ${LEVELS[LEVELS.findIndex((l) => l.id === level) + 1].name} next, or keep them fresh with a review.` : 'Keep them fresh with a review or a Sprint.'}`
      : `You know <b>${cur.known} of ${cur.total}</b> ${unit(level, 2)}. Continue asks the ones you do not know yet.`}</p>
    <ol class="steps">
      ${MODES.map((m, i) => { const [word, n] = counts[m.id]; return `<li><button data-mode="${m.id}">
        <i class="mono">${n === cur.total ? '✓' : i + 1}</i><div><b>${m.name}</b><p>${m.how}</p></div>
        <span class="mono score">${word} ${n}/${cur.total}</span></button></li>`; }).join('')}
      <li><button data-mode="sprint"><i class="mono">+</i><div><b>Sprint</b><p>${SPRINT_SECONDS} seconds. Name as many as you can. Each one named first time counts as known.</p></div>
        <span class="mono score">${p.sprint ? `best ${p.sprint}` : ''}</span></button></li>
    </ol>
    <p class="note">Get a ${unit(level, 1)} right first time in Find it, Name it or Sprint and it counts as known; a miss, a hint or Show me takes it off again. Progress is shared, so bones you know here count in every section.${level === 'medium' ? ' Knowing every piece of a bone in Hard counts here too.' : ''} Typos, any word order and short names that fit only one bone are fine.</p>
    <button class="linkish" id="reset-progress">Reset progress for this section</button>`;
  el.querySelectorAll('[data-level]').forEach((b) => (b.onclick = () => { level = b.dataset.level; try { localStorage.setItem('marrow:level', level); } catch {} renderPractice(); $(`#practice [data-level=${level}]`)?.focus(); }));
  el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => start(b.dataset.mode, null, !!b.dataset.review)));
  const rp = $('#reset-progress'); let armed = false;
  rp.onclick = () => {   // asks twice before clearing
    if (!armed) { armed = true; rp.textContent = 'Click again to clear this section’s progress'; setTimeout(() => { armed = false; rp.textContent = 'Reset progress for this section'; }, 4000); return; }
    // progress is shared, so this clears this section's bones (at every level) from it, and its Sprint bests
    const d = load();
    for (const l of LEVELS) { const L = d.levels[l.id]; if (!L) continue; const mine = new Set(items(sec, l.id).map((x) => x.key)); for (const x of ['seen', 'f', 'n', 'k']) L[x] = (L[x] || []).filter((k) => !mine.has(k)); delete d.sprint[`${sec.id}|${l.id}`]; }
    save(d); renderPractice(); renderBars(); $('#practice .start')?.focus();
  };
}

// ---------- a round ----------
// only: item keys to ask (the ones just missed); mixed: a review of everything, not the not-yet-done first
function pickRound(mode, all, p, mixed) {
  if (mixed) return shuffle(all).slice(0, ROUND);
  // Learn takes new bones first; a test takes the learned-but-not-known ones first, then other unknown ones,
  // and only fills up with known ones when nothing else is left
  const rank = (x) => {
    const k = x.key, known = isKnown(p, k);
    if (mode === 'type') return known ? 3 : p.seen.has(k) ? 1 : 0;
    if (known) return 3;
    if (!p.seen.has(k)) return 2;
    return (mode === 'find' ? p.f.has(k) : p.n.has(k)) ? 1 : 0;
  };
  return shuffle(all).sort((a, b) => rank(a) - rank(b)).slice(0, ROUND);
}
function start(mode, only = null, mixed = false) {
  const sec = api.sec, all = items(sec, level), p = prog(sec.id, level, sec.parts);
  const pool = only ? all.filter((x) => only.includes(x.key)) : mode === 'sprint' ? all : pickRound(mode, all, p, mixed);
  const keys = all.map((x) => x.key);
  game = { mode, sec: sec.id, pool, all, p, keys, before: stats(p, keys), prevSprint: p.sprint, review: !!only, queue: mode === 'sprint' ? [] : shuffle(pool), retried: new Set(), missed: new Set(), missedKeys: new Set(),
    firstTry: 0, total: pool.length, n: 0, cur: null, tries: 0, t0: performance.now(), score: 0, revealed: false, streak: 0, bestStreak: 0 };
  document.querySelectorAll('[role=tab]').forEach((t) => (t.hidden = true));
  $('#bones').hidden = true; $('#practice').hidden = true;
  let g = $('#game'); if (!g) { g = document.createElement('section'); g.id = 'game'; $('#panel').append(g); }
  g.hidden = false;
  api.setQuiz({ onPick, label, target: () => game?.cur?.meshes || [] });
  if (mode === 'sprint') { game.end = performance.now() + SPRINT_SECONDS * 1000; game.timer = setInterval(tick, 200); }
  nextItem();
}
// save a tick (right first time) or take it away (missed), straight away so stopping early keeps it
function mark(it, ok) {
  const p = game.p, set = tickOf(p, game.mode === 'sprint' ? 'recall' : game.mode), test = game.mode !== 'type';
  if (ok) { set.add(it.key); if (test) p.k.add(it.key); }
  else if (test) { set.delete(it.key); p.k.delete(it.key); p.viaHard.delete(it.key); }
  keep(p);
}
// the first slip on an item (wrong answer, wrong click, hint) means it was not right first time: untick it now
function slip(it) { if (game.tries === 0 && game.mode !== 'type') mark(it, false); game.tries++; }
// one pending step at a time: a newer step, Stop or the end cancels the older one
function later(fn, ms) { const g = game; clearTimeout(g.timeout); g.timeout = setTimeout(() => { if (game === g) fn(); }, ms); }
function nextItem() {
  clearTimeout(game.timeout);
  if (game.mode === 'sprint') { let it; do { it = game.pool[Math.floor(Math.random() * game.pool.length)]; } while (game.pool.length > 1 && it === game.cur); game.cur = it; }
  else { game.cur = game.queue.shift(); if (!game.cur) return finish(); }
  game.tries = 0; game.revealed = false; game.locked = false; game.n++;
  api.focus(game.mode === 'find' ? [] : game.cur.meshes, { fresh: true });
  if (game.mode === 'find') api.frame();
  draw();
}

function label(m) {
  if (!game?.cur || !game.cur.meshes.includes(m)) return { title: cap(m.userData.part.name), sub: 'not this one' };
  if (game.mode === 'type' || game.revealed) return { title: game.cur.title, sub: '' };
  return { title: '?', sub: '' };
}

function draw(msg = '', tone = '') {
  const g = $('#game'), m = game.mode, it = game.cur;
  const lvl = LEVELS.find((l) => l.id === level).name, name = m === 'sprint' ? 'Sprint' : MODES.find((x) => x.id === m).name;
  const prog = m === 'sprint' ? '' : `${Math.min(game.n, game.total + game.retried.size)} / ${game.total + game.retried.size}`;
  const prompt = m === 'type' ? it.title : m === 'find' ? `Find: ${it.title}` : m === 'recall' || m === 'sprint' ? (game.revealed ? it.title : 'What is this?') : '';
  const needSide = level === 'hard' && it.side !== 'mid';
  g.innerHTML = `
    <p class="kicker mono">${lvl} · ${name}${game.review ? ' · review' : ''}${prog ? ` · ${prog}` : ''}${game.streak >= 3 ? ` · <b class="streak">${game.streak} in a row</b>` : ''}</p>
    ${m === 'sprint' ? `<p class="clock mono" id="clock">${Math.ceil(Math.max(0, game.end - performance.now()) / 1000)}</p><p class="tally mono">${game.score} named</p>` : ''}
    <h2 class="prompt">${esc(prompt)}</h2>
    ${needSide && m !== 'find' ? '<p class="note">Say the side too, for example “left …”.</p>' : ''}
    ${m === 'find' ? '<p class="note">Click it on the model. To reach a bone inside another, Option-click the outer one (or use Peel) to see through it; that never counts as an answer.</p>' :
      `<form id="answer" autocomplete="off"><label class="sr" for="ans">Your answer</label>
        <input id="ans" class="answer" placeholder="Type the name" spellcheck="false" autocapitalize="off">
        <button class="go">Check</button></form>`}
    <p class="feedback ${tone}" role="status" aria-live="polite">${msg}</p>
    <div class="gamebar">
      ${m !== 'type' ? `<button id="hint">Hint</button>` : ''}
      <button id="skip">${m === 'sprint' ? 'Skip' : 'Show me'}</button>
      <button id="quit">Stop</button>
    </div>
    ${m === 'sprint' ? '' : `<div class="bar"><i style="width:${Math.round((game.n - 1) / (game.total + game.retried.size) * 100)}%"></i></div>`}`;
  const f = $('#answer');
  if (f) { f.onsubmit = (e) => { e.preventDefault(); answer($('#ans').value); }; setTimeout(() => $('#ans')?.focus({ preventScroll: true }), 0); }
  else if (m === 'find') { const h = g.querySelector('.prompt'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
  $('#quit').onclick = () => stop(false);
  $('#skip').onclick = reveal;
  if ($('#hint')) $('#hint').onclick = hint;
}

function hint() {
  const typed = $('#ans')?.value || '';
  const t = game.cur.title; slip(game.cur);
  const shown = t.split(' ').map((w) => w[0] + '·'.repeat(Math.max(0, w.length - 1))).join(' ');
  if (game.mode === 'find') { api.focus(game.cur.meshes); draw('It is outlined now. Click it.'); return; }
  draw(`Starts like: <span class="mono">${esc(shown)}</span>`);
  if ($('#ans')) $('#ans').value = typed;
}
function drawFeedback(msg, tone = '') { const f = document.querySelector('#game .feedback'); if (f) { f.className = `feedback ${tone}`; f.innerHTML = msg; } }

function reveal() {
  if (!game || (game.revealed && !game.locked)) return;
  game.locked = false;
  const it = game.cur;
  game.revealed = true; miss(it);
  api.focus(it.meshes, { fly: game.mode === 'find' });
  if (game.mode === 'sprint') { draw(`It was <b>${esc(it.title)}</b>.`, 'bad'); later(nextItem, 1100); return; }
  draw(`It is <b>${esc(it.title)}</b>. It will come back once.`, 'bad');
  later(nextItem, 1600);
}
function miss(it) {
  game.missed.add(it.title); game.missedKeys.add(it.key); game.streak = 0; mark(it, false);
  if (game.mode !== 'sprint' && !game.retried.has(it.key)) { game.retried.add(it.key); game.queue.push(it); }
}

// a right answer: count it, keep the streak, and give the outline a short swell
function right(it) {
  const first = game.tries === 0 && !game.retried.has(it.key);
  if (first) game.firstTry++; else if (game.mode !== 'sprint') { game.missed.add(it.title); game.missedKeys.add(it.key); }
  if (first || game.mode === 'type') mark(it, true);
  game.streak = first || game.mode === 'sprint' ? game.streak + 1 : 0; game.bestStreak = Math.max(game.bestStreak, game.streak);
  game.score++; game.revealed = true;
  api.pulse?.();
}
function answer(text) {
  if (!text.trim() || game.revealed) return;
  const it = game.cur, r = check(text, it, level === 'hard', game.all);
  if (r.ok) {
    right(it);
    draw(r.partial ? `Right. Full name: <b>${esc(it.title)}</b>.` : r.close ? `Right. It is spelled <b>${esc(it.title)}</b>.` : 'Right.', 'good');
    later(nextItem, game.mode === 'sprint' ? 350 : r.close || r.partial ? 1300 : 650);
    return;
  }
  if (game.mode === 'type') game.tries++; else if (!r.sideWrong) slip(it);
  game.streak = 0;
  if (game.mode === 'type') { drawFeedback(r.sideWrong ? 'Check the side.' : `Not quite. Type <b>${esc(it.title)}</b>.`, 'bad'); if (game.tries === 1) miss(it); return; }
  if (game.mode === 'sprint') { drawFeedback(r.sideWrong ? 'Right bone, wrong side.' : 'Not that one. Try again or skip.', 'bad'); return; }
  if (r.sideWrong) { drawFeedback('Right bone, wrong side. Try again.', 'bad'); return; }
  if (game.tries >= 2) return reveal();
  drawFeedback('Not that one. One more try, or ask for a hint.', 'bad');
}

function onPick(m) {
  if (!game || game.mode !== 'find' || game.revealed || game.locked) return;
  const it = game.cur;
  if (it.meshes.includes(m)) {
    right(it);
    api.focus(it.meshes, { fly: false });
    draw('Right.', 'good'); later(nextItem, 800);
  } else {
    slip(it); game.streak = 0;
    api.focus([m], { fly: false });   // show what was clicked, by name, so the miss teaches something
    if (game.tries >= 2) { game.locked = true; later(reveal, 900); drawFeedback(`That is the ${esc(m.userData.part.name)}.`, 'bad'); return; }
    drawFeedback(`That is the ${esc(m.userData.part.name)}. One more try.`, 'bad');
  }
}

function tick() {
  const left = game.end - performance.now(); const c = $('#clock');
  if (c) c.textContent = Math.ceil(Math.max(0, left) / 1000);
  if (left <= 0) finish();
}

function finish() {
  const g = game; clearInterval(g.timer); clearTimeout(g.timeout); game = null; api.setQuiz(null);
  if (g.mode === 'sprint' && g.score > g.p.sprint) { g.p.sprint = g.score; keep(g.p); }
  const after = stats(g.p, g.keys), gained = after.known - g.before.known, lvl = LEVELS.find((l) => l.id === level);
  renderBars();
  const name = g.mode === 'sprint' ? 'Sprint' : MODES.find((x) => x.id === g.mode).name;
  const secs = Math.round((performance.now() - g.t0) / 1000), time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const allKnown = after.known === after.total, justFinished = allKnown && g.before.known < after.total;
  const next = suggest(g.p, g.keys), nextName = MODES.find((m) => m.id === next.mode).name;
  const head = g.mode === 'sprint' ? `${g.score} named` : `${g.firstTry} of ${g.total} right first time`;
  const dSeen = after.seen - g.before.seen;
  const change = gained > 0 ? `<b class="up">+${gained}</b> known.`
    : g.mode === 'type' ? (dSeen > 0 ? `${dSeen} new ${unit(level, dSeen)} learned. Get them right in Find it or Name it to make them known.` : 'Learn is a warm-up. Find it, Name it and Sprint are what make a bone known.')
    : gained < 0 ? `${-gained} ${unit(level, -gained)} to redo.` : '';
  const sprintNote = g.mode === 'sprint' ? (g.score > g.prevSprint ? ' A new best.' : ` Best: ${g.prevSprint}.`) : '';
  $('#game').innerHTML = `
    <p class="kicker mono">${lvl.name} · ${name}${g.review ? ' · missed ones' : ''} · ${time}</p>
    <h2 class="prompt done">${justFinished ? `Every ${unit(level, 1)} known` : head}</h2>
    <p class="note">${justFinished ? `${head}. ` : ''}${change}${sprintNote}${g.bestStreak >= 3 ? ` Longest run: ${g.bestStreak} in a row.` : ''}</p>
    <div class="progress"><p class="mono">${after.known} of ${after.total} ${unit(level, 2)} known</p><i class="meter"><b class="was" style="width:${Math.round(g.before.known / after.total * 100)}%"></b><b class="now" style="width:${Math.round(g.before.known / after.total * 100)}%"></b></i></div>
    ${g.missed.size ? `<p class="grp"><span>To look at again</span><span class="mono">${g.missed.size}</span></p><ul class="missed">${[...g.missed].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="gamebar">
      <button id="next" class="primary">${next.review ? 'Review' : 'Continue'}: ${nextName}</button>
      ${g.missedKeys.size && g.mode !== 'sprint' ? `<button id="review">Redo the ${g.missedKeys.size} missed</button>` : ''}
      <button id="back">Back</button>
    </div>
    <p class="note keys">Enter: continue · Esc: back</p>`;
  // the bar fills from where you were to where you are now
  requestAnimationFrame(() => requestAnimationFrame(() => { const b = $('#game .progress .now'); if (b) b.style.width = `${Math.round(after.known / after.total * 100)}%`; }));
  $('#next').onclick = () => start(next.mode, null, next.review);
  if ($('#review')) $('#review').onclick = () => start(g.mode, [...g.missedKeys]);
  $('#back').onclick = () => stop(true);
  $('#next').focus();   // Enter takes the obvious next step
  onEnd = (e) => { if (e.key === 'Escape' && $('#back')) { e.preventDefault(); stop(true); } };
}
let onEnd = null;

function stop(silent) {
  onEnd = null;
  if (game) { clearInterval(game.timer); clearTimeout(game.timeout); game = null; api.setQuiz(null); }
  const g = $('#game'); if (g) g.hidden = true;
  api.frame();   // back to the whole section
  document.querySelectorAll('[role=tab]').forEach((t) => (t.hidden = false));
  $('#tab-practice').click();
  renderPractice();
}
