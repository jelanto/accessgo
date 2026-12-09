// Understanding what was said: fuzzy place matching and tolerant parsing of short answers.
// Works on all recogniser alternatives, so a wrong first guess ("egg more") can still
// match the right stop ("Egmore") and "to" / "too" can still mean option two.
import type { LocationOption } from './transitData';

const STOP_WORDS = /\b(metro|station|stn|junction|jn|railway|rly|bus|stand|stop|terminus|interchange|hub|chennai|the|please|i want to go to|i want to go|go to|take me to|from|to go|i am at|i'm at|near)\b/g;
export function normPlace(s: string) {
  return s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').replace(STOP_WORDS, ' ').replace(/\b(and)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

// Rough "sounds-like" key tuned for Indian English and Tamil place names.
export function phonetic(s: string) {
  return s.toLowerCase().replace(/[^a-z ]/g, ' ')
    .replace(/zh/g, 'l').replace(/ph/g, 'f').replace(/([tdbkgsc])h/g, '$1')
    .replace(/[cq]/g, 'k').replace(/w/g, 'v').replace(/z/g, 's').replace(/x/g, 'ks')
    .replace(/(ee|ea|ie|ey|y)/g, 'i').replace(/(oo|ou|uu)/g, 'u').replace(/aa/g, 'a').replace(/h/g, '')
    .replace(/([a-z])\1+/g, '$1').replace(/\s+/g, ' ').trim();
}

export function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const similarity = (a: string, b: string) => (!a || !b ? 0 : 1 - levenshtein(a, b) / Math.max(a.length, b.length));

// Common spoken names and recogniser mishearings → names used in the data.
const ALIASES: [RegExp, string][] = [
  [/\btrichy\b|\btiruchi\b/g, 'tiruchirappalli'], [/\bkovai\b/g, 'coimbatore'], [/\bnellai\b/g, 'tirunelveli'],
  [/\btuticorin\b/g, 'thoothukudi'], [/\btanjore\b/g, 'thanjavur'], [/\bcape comorin\b|\bkanyakumari\b/g, 'kanniyakumari'],
  [/\b(tea|tee|t) nagar\b|\btnagar\b/g, 't nagar'], [/\begg more\b|\bag more\b/g, 'egmore'], [/\bcentral station\b/g, 'central'],
  [/\bst thomas\b|\bsaint thomas\b/g, 'thomas'],
  [/\bkoyambedu bus stand\b|\bomni bus\b/g, 'cmbt'], [/\bvada palani\b/g, 'vadapalani'], [/\bmyla pore\b/g, 'mylapore'],
];
function expandAliases(q: string) {
  let out = q;
  for (const [re, to] of ALIASES) out = out.replace(re, to);
  return out;
}

type Prepared = { n: string; flat: string; pflat: string; windows: { w: string; p: string; extra: number; size: number }[] };
function prepare(name: string): Prepared {
  const n = normPlace(name), nt = n.split(' ').filter(Boolean);
  const windows: Prepared['windows'] = [];
  for (let size = 1; size <= Math.min(nt.length, 4); size++)
    for (let i = 0; i + size <= nt.length; i++) { const w = nt.slice(i, i + size).join(' '); windows.push({ w, p: phonetic(w), extra: nt.length - size, size }); }
  const flat = n.replace(/ /g, '');
  return { n, flat, pflat: phonetic(n).replace(/ /g, ''), windows };
}
// Upper bound on similarity from length alone: lets us skip most comparisons cheaply.
const canReach = (a: string, b: string, min: number) => 1 - Math.abs(a.length - b.length) / Math.max(a.length, b.length, 1) >= min;
const MIN_SCORE = 0.72;

/** 0..1 score for how well a spoken phrase matches a place name. */
export function placeScore(spoken: string, name: string, pre: Prepared = prepare(name)) {
  const q = expandAliases(normPlace(spoken));
  return scorePrepared(q, phonetic(q), pre);
}
function scorePrepared(q: string, pq: string, pre: Prepared) {
  const n = pre.n;
  if (!q || !n) return 0;
  if (n === q) return 1;
  // Whole words of the name were said (e.g. "alandur" for "Arignar Anna Alandur").
  if ((' ' + n + ' ').includes(' ' + q + ' ')) return 0.95;
  // The name was said with extra words around it.
  if (n.length >= 4 && (' ' + q + ' ').includes(' ' + n + ' ')) return 0.9;
  const qflat = q.replace(/ /g, '');
  if (qflat.length < 4) return 0;
  const qsize = q.split(' ').length, pqflat = pq.replace(/ /g, '');
  let best = 0;
  if (canReach(qflat, pre.flat, MIN_SCORE)) best = Math.max(similarity(qflat, pre.flat), similarity(pqflat, pre.pflat) - 0.03);
  for (const win of pre.windows) {
    if (win.size < qsize - 1 || win.size > qsize + 1) continue;
    const penalty = 0.02 * win.extra;
    if (!canReach(q, win.w, MIN_SCORE + penalty) && !canReach(pq, win.p, MIN_SCORE + penalty + 0.03)) continue;
    const s = Math.max(similarity(q, win.w), similarity(pq, win.p) - 0.03) - penalty;
    if (s > best) best = s;
  }
  return best;
}

export type PlaceMatch = { option: LocationOption; score: number };
const kindRank = (s: LocationOption) => s.source === 'seed' ? 0 : s.id.startsWith('CMRL') ? 1 : s.id.startsWith('SRR') ? 2 : 3;
export const placeKind = (s: LocationOption) => s.source === 'seed' ? 'transport hub' : s.id.startsWith('CMRL') ? 'metro station' : s.id.startsWith('SRR') ? 'railway station' : 'bus stop';

const indexes = new WeakMap<LocationOption[], { option: LocationOption; pre: Prepared }[]>();
/** Build the search index ahead of time (call when voice planning starts). */
export function prepareIndex(options: LocationOption[]) {
  let index = indexes.get(options);
  if (!index) { index = options.filter(s => s.source === 'seed' || s.served).map(option => ({ option, pre: prepare(option.name) })); indexes.set(options, index); }
  return index;
}
/** Rank locations against every recogniser alternative. Returns unique places, best first. */
export function matchPlaces(alternatives: string[], options: LocationOption[], limit = 3): PlaceMatch[] {
  const index = prepareIndex(options);
  const scored = new Map<string, PlaceMatch>();
  const queries = [...new Set(alternatives.slice(0, 5).map(a => expandAliases(normPlace(a))).filter(Boolean))];
  queries.forEach((q, altIndex) => {
    const pq = phonetic(q), penalty = altIndex * 0.015; // trust the recogniser's first guess slightly more
    for (const item of index) {
      const score = scorePrepared(q, pq, item.pre) - penalty;
      if (score < MIN_SCORE) continue;
      // Directional duplicates of the same stop collapse to one spoken choice.
      const key = `${item.pre.n}|${item.option.city}|${kindRank(item.option)}`;
      const existing = scored.get(key);
      if (!existing || score > existing.score + 1e-9) scored.set(key, { option: item.option, score });
    }
  });
  const chennaiFirst = (s: LocationOption) => (s.city === 'Chennai' ? 0 : 1);
  return [...scored.values()].sort((a, b) => b.score - a.score || chennaiFirst(a.option) - chennaiFirst(b.option) || kindRank(a.option) - kindRank(b.option) || a.option.name.length - b.option.name.length).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Short answers
// ---------------------------------------------------------------------------
const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
const YES = /\b(yes|yeah|yea|yep|yup|ya|yah|yess|sure|ok|okay|okey|correct|right|confirm|confirmed|go ahead|proceed|do it|haan|han|ha|aama|aamaa|seri|sari)\b/;
const NO = /\b(no|nope|nah|nay|not|don't|dont|wrong|incorrect|illa|illai|venda|vendam|nahi|nahin)\b/;
/** "yes" / "no" from any alternative, tolerant of accents and Tamil/Hindi replies. */
export function parseYesNo(alternatives: string[]): 'yes' | 'no' | undefined {
  for (const raw of alternatives) {
    const a = clean(raw);
    if (/^(s|es|yes+|ys)$/.test(a)) return 'yes';
    if (/^(know|noo+)$/.test(a)) return 'no';
    const y = a.search(YES), n = a.search(NO);
    if (y >= 0 && (n < 0 || y < n)) return 'yes';
    if (n >= 0) return 'no';
  }
  return undefined;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, first: 1, '1st': 1, two: 2, second: 2, '2nd': 2, three: 3, third: 3, '3rd': 3,
  four: 4, fourth: 4, '4th': 4, five: 5, fifth: 5, '5th': 5, six: 6, sixth: 6, '6th': 6,
  seven: 7, eight: 8, nine: 9, ten: 10, single: 1, double: 2, couple: 2,
  onnu: 1, ondru: 1, rendu: 2, irandu: 2, moonu: 3, moondru: 3, naalu: 4, naangu: 4, anju: 5, aindhu: 5, aaru: 6, // Tamil
  ek: 1, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, // Hindi
};
// How short answers are often mis-heard (Indian English especially). Counted only when the
// answer is short or follows a cue word, so "I want to go" is not read as 2.
const HOMOPHONES: Record<string, number> = {
  won: 1, van: 1, wan: 1, when: 1, von: 1, juan: 1, on: 1,
  to: 2, too: 2, tu: 2, do: 2, tow: 2, toh: 2, tue: 2,
  tree: 3, free: 3, tri: 3, sri: 3, shree: 3, thri: 3, dree: 3, street: 3, trees: 3,
  for: 4, fore: 4, far: 4, foe: 4, fourr: 4, phor: 4,
  fiv: 5, fife: 5, fight: 5, hive: 5, wife: 5,
  sicks: 6, sex: 6, sick: 6, sikh: 6, seeks: 6,
};
const CUE = /^(option|options|number|no|seat|seats|choice|passenger|passengers|people|persons|person|ticket|tickets|the|choose|pick|select)$/;
/** A number between 1 and max from any alternative ("option two", "2", "second", "to", "option2"). */
export function parseNumber(alternatives: string[], max: number): number | undefined {
  for (const raw of alternatives) {
    const tokens = clean(raw).split(' ').filter(Boolean);
    const short = tokens.length <= 3;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const cue = i > 0 && CUE.test(tokens[i - 1]);
      let n: number | undefined;
      const digits = t.match(/^(?:option|number|no)?(\d+)(?:st|nd|rd|th)?$/);
      if (digits) n = Number(digits[1]);
      else if (NUMBER_WORDS[t] != null) n = NUMBER_WORDS[t];
      else if ((short || cue) && HOMOPHONES[t] != null) n = HOMOPHONES[t];
      if (n != null && n >= 1 && n <= max) return n;
    }
    if (/\b(just me|only me|myself|alone|me alone|single person)\b/.test(clean(raw))) return 1;
  }
  return undefined;
}

/** Match a spoken clock time ("8 15", "eight fifteen pm", "8:30") to one of the given times. */
export function parseTimeChoice(alternatives: string[], isoTimes: string[]): number | undefined {
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, thirty: 30, forty: 40, 'forty five': 45, fortyfive: 45, half: 30, quarter: 15 };
  const parts = isoTimes.map(iso => {
    const [h, m] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
    return { h, m };
  });
  for (const raw of alternatives) {
    const a = clean(raw).replace(/forty five/g, 'fortyfive');
    const nums = (a.match(/\d+|[a-z]+/g) ?? []).map(t => (/^\d+$/.test(t) ? Number(t) : words[t])).filter((n): n is number => n != null);
    const colon = raw.match(/(\d{1,2})[:.](\d{2})/);
    let hour: number | undefined, minute = 0;
    if (colon) { hour = Number(colon[1]); minute = Number(colon[2]); }
    else if (nums.length) {
      const first = nums[0];
      if (first >= 100) { hour = Math.floor(first / 100); minute = first % 100; } // "815"
      else { hour = first; minute = nums[1] != null && nums[1] < 60 ? nums[1] : 0; }
    }
    if (hour == null || hour > 23) continue;
    const pm = /\b(pm|p m|evening|night)\b/.test(a), am = /\b(am|a m|morning)\b/.test(a);
    const idx = parts.findIndex(p => p.m === minute && (p.h === hour || (!am && p.h === hour + 12) || (pm && p.h === hour + 12)));
    if (idx >= 0) return idx + 1;
  }
  return undefined;
}

/** Match one of a few words (e.g. book / details / done) in any alternative. */
export function parseKeyword<T extends string>(alternatives: string[], words: Record<T, RegExp>): T | undefined {
  for (const raw of alternatives) {
    const a = clean(raw);
    for (const [key, re] of Object.entries(words) as [T, RegExp][]) if (re.test(a)) return key;
  }
  return undefined;
}

export type GlobalCommand = 'stop' | 'repeat' | 'help';
/** Commands that work at every question. Only short utterances count, to avoid false hits. */
export function parseGlobal(alternatives: string[]): GlobalCommand | undefined {
  const a = clean(alternatives[0] ?? '');
  if (a.split(' ').length > 3) return undefined;
  if (/\b(stop|cancel|exit|quit|end voice|stop listening)\b/.test(a)) return 'stop';
  if (/\b(repeat|again|say again|pardon|what|sorry)\b/.test(a)) return 'repeat';
  if (/\bhelp\b/.test(a)) return 'help';
  return undefined;
}

// ---------------------------------------------------------------------------
// Transport mode and accessibility needs, each answered in one sentence.
// ---------------------------------------------------------------------------
export type VoiceMode = { value: string; spoken: string };
/** "metro", "bus or train", "any", "taxi", "walking" → the planner's transport-mode value. */
export function parseTransportMode(alternatives: string[]): VoiceMode | undefined {
  for (const raw of alternatives) {
    const a = clean(raw);
    if (/\b(any|anything|all|either|whatever|no preference|doesn't matter|does not matter|fastest|best|skip)\b/.test(a)) return { value: 'all', spoken: 'any transport' };
    if (/\b(taxi|cab|auto|car|drive|driving|road|ola|uber)\b/.test(a)) return { value: 'driving,taxi', spoken: 'taxi or road' };
    if (/\b(walk|walking|on foot)\b/.test(a)) return { value: 'walking', spoken: 'walking' };
    if (/\b(cycle|cycling|bicycle|bike)\b/.test(a)) return { value: 'cycling', spoken: 'cycling' };
    const metro = /\b(metro|metros|cmrl|underground|subway)\b/.test(a);
    const bus = /\b(bus|buses|mtc)\b/.test(a);
    const train = /\b(train|trains|rail|railway|local|suburban|mrts)\b/.test(a);
    const count = [metro, bus, train].filter(Boolean).length;
    if (count > 1 || /\bpublic( transport)?\b/.test(a)) return { value: 'bus,metro,train', spoken: 'bus, metro and train' };
    if (metro) return { value: 'metro', spoken: 'metro only' };
    if (bus) return { value: 'bus', spoken: 'bus only' };
    if (train) return { value: 'train', spoken: 'train only' };
  }
  return undefined;
}

const SETTING_WORDS: [string, RegExp][] = [
  ['wheelchair', /\b(wheel ?chairs?|wheel chair)\b/],
  ['stepFree', /\b(step ?free|no steps|ramps?|lifts?|elevators?|stairs)\b/],
  ['accessibleToilets', /\b(toilets?|restrooms?|washrooms?|bathrooms?)\b/],
  ['highContrast', /\b(high contrast|contrast)\b/],
  ['largeText', /\b(large|larger|big|bigger) (text|font|letters)\b|\blarge text\b/],
  ['voiceGuidance', /\b(voice|speech|read aloud|talking|audio) ?(guidance)?\b/],
];
/**
 * Settings named in one sentence ("wheelchair and lifts"). Returns 'none', 'keep',
 * or the list of setting ids mentioned. `allowed` limits which settings count.
 */
export function parseSettings(alternatives: string[], allowed: string[]): string[] | 'none' | 'keep' | undefined {
  for (const raw of alternatives) {
    const a = clean(raw);
    const found = SETTING_WORDS.filter(([id, re]) => allowed.includes(id) && re.test(a)).map(([id]) => id);
    if (found.length) return found;
    if (/\b(same|keep|current|as before|no change|unchanged)\b/.test(a)) return 'keep';
    if (/\b(none|nothing|no|nope|not really|skip|continue|nothing special|all off|turn off|don't need|do not need|no need)\b/.test(a)) return 'none';
  }
  return undefined;
}