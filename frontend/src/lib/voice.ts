// AccessGo voice engine: speech output, listening cues, microphone level check and
// speech recognition tuned for quick, accurate short answers.
//
// Why this exists (fixes for the earlier implementation):
//  * Chrome drops `onend` for utterances that get garbage-collected, so the old code
//    waited for its 8+ second fallback timer after every prompt. Utterances are now
//    kept referenced and long text is split into short chunks.
//  * The old recogniser used interimResults=false and maxAlternatives=1, so it waited
//    for Chrome's slow final result and only ever saw one (often wrong) guess. We now
//    listen to interim results, accept short answers as soon as they are recognised,
//    finish when the speaker pauses, and keep up to 5 alternatives for matching.
//  * Users often began speaking before the microphone was live, so the first word was
//    cut off. A short tone now plays the moment the microphone is actually listening.
//  * A silent or too-quiet microphone used to end the whole flow. It now retries and
//    tells the user whether it heard nothing or heard them too quietly.

type SRAlternative = { transcript: string; confidence: number };
type SRResult = { readonly length: number; readonly isFinal: boolean; [index: number]: SRAlternative };
type SREvent = { resultIndex: number; results: { readonly length: number; [index: number]: SRResult } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;
const browser = window as Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
const RecognitionImpl = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;

export const recognitionSupported = () => Boolean(RecognitionImpl);
export const synthesisSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// ---------------------------------------------------------------------------
// Speech output
// ---------------------------------------------------------------------------
const RATE_KEY = 'accessgo.speechRate.v1';
let speechRate = (() => { try { const v = Number(localStorage.getItem(RATE_KEY)); return v >= 0.6 && v <= 2 ? v : 1; } catch { return 1; } })();
export const getSpeechRate = () => speechRate;
export function setSpeechRate(rate: number) {
  speechRate = Math.min(2, Math.max(0.6, rate));
  try { localStorage.setItem(RATE_KEY, String(speechRate)); } catch { /* storage unavailable */ }
}

let cachedVoice: SpeechSynthesisVoice | null | undefined;
const VOICE_KEY = 'accessgo.speechVoice.v1';
if (synthesisSupported()) window.speechSynthesis.addEventListener?.('voiceschanged', () => { cachedVoice = undefined; });
const langOf = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase();
/** English voices the user can choose from, on-device voices first (they start speaking instantly). */
export function englishVoices(): SpeechSynthesisVoice[] {
  if (!synthesisSupported()) return [];
  return window.speechSynthesis.getVoices().filter(v => langOf(v).startsWith('en'))
    .sort((a, b) => Number(b.localService) - Number(a.localService) || Number(langOf(b) === 'en-in') - Number(langOf(a) === 'en-in') || a.name.localeCompare(b.name));
}
export const getVoiceName = () => { try { return localStorage.getItem(VOICE_KEY) ?? ''; } catch { return ''; } };
export function setVoiceName(name: string) {
  try { if (name) localStorage.setItem(VOICE_KEY, name); else localStorage.removeItem(VOICE_KEY); } catch { /* storage unavailable */ }
  cachedVoice = undefined;
}
function preferredVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined) return cachedVoice;
  const voices = window.speechSynthesis.getVoices();
  const chosen = getVoiceName();
  // Default: an on-device voice. Online ("Natural"/Google) voices sound nicer but add a
  // network delay before every sentence, which made the conversation feel laggy.
  cachedVoice = (chosen ? voices.find(v => v.name === chosen) : undefined)
    ?? voices.find(v => langOf(v) === 'en-in' && v.localService)
    ?? voices.find(v => langOf(v).startsWith('en') && v.localService)
    ?? voices.find(v => langOf(v) === 'en-in')
    ?? voices.find(v => langOf(v).startsWith('en'))
    ?? null;
  return cachedVoice;
}

// Keep live utterances referenced: Chrome otherwise garbage-collects them and never fires onend.
const liveUtterances = new Set<SpeechSynthesisUtterance>();
const speechWaiters = new Set<() => void>();
let speechEpoch = 0;

/** Stop anything being spoken and release everyone waiting on it. */
export function cancelSpeech() {
  speechEpoch++;
  if (synthesisSupported()) window.speechSynthesis.cancel();
  for (const resolve of [...speechWaiters]) resolve();
  speechWaiters.clear();
  liveUtterances.clear();
}

function chunkText(text: string): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?;:])\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (!sentence) continue;
    if ((current + ' ' + sentence).trim().length > 300 && current) { chunks.push(current); current = sentence; }
    else current = (current + ' ' + sentence).trim();
  }
  if (current) chunks.push(current);
  return chunks;
}

function speakChunk(text: string): Promise<void> {
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    const voice = preferredVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = speechRate;
    liveUtterances.add(utterance);
    let started = false, done = false;
    const words = text.split(/\s+/).length;
    // ~150 words per minute at rate 1, plus a small buffer. Only a safety net now.
    const maxMs = (words / (2.5 * speechRate)) * 1000 + 2500;
    const finish = () => {
      if (done) return; done = true;
      clearTimeout(hardStop); clearTimeout(noStart);
      liveUtterances.delete(utterance); speechWaiters.delete(finish);
      resolve();
    };
    const hardStop = window.setTimeout(finish, maxMs);
    // If the engine never starts (a known Chrome quirk straight after cancel()), do not stall.
    const noStart = window.setTimeout(() => { if (!started && !window.speechSynthesis.speaking) finish(); }, 2500);
    utterance.onstart = () => { started = true; };
    utterance.onend = finish;
    utterance.onerror = finish;
    speechWaiters.add(finish);
    window.speechSynthesis.speak(utterance);
  });
}

/** Speak text and resolve when it has finished (or was cancelled). */
export async function speakText(text: string): Promise<void> {
  if (!synthesisSupported() || !text.trim()) return;
  const epoch = speechEpoch;
  for (const chunk of chunkText(text)) {
    if (epoch !== speechEpoch) return;
    await speakChunk(chunk);
  }
}

/** Spell out a booking reference one character at a time ("A, G, 7, K"). */
export const spell = (value: string) => value.replace(/[^A-Za-z0-9]/g, '').split('').join(', ');

// ---------------------------------------------------------------------------
// Earcons: short tones so a blind user knows exactly when to speak.
// ---------------------------------------------------------------------------
let audioContext: AudioContext | null = null;
/** Call from a click or key press so browsers allow the tones to play later. */
export function unlockAudio() {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioContext ??= new Ctor();
    void audioContext.resume();
  } catch { /* audio unavailable */ }
}
export function earcon(kind: 'listen' | 'ok' | 'error') {
  const ctx = audioContext;
  if (!ctx || ctx.state !== 'running') return;
  const notes = kind === 'listen' ? [660, 990] : kind === 'ok' ? [880, 1320] : [320, 240];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    const t = ctx.currentTime + i * 0.09;
    osc.type = 'sine'; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.09);
  });
}

// ---------------------------------------------------------------------------
// Microphone permission: asked once, before the first question. The stream is released
// straight away. (Holding a second microphone stream open made Windows lower the volume of
// the spoken prompts and could compete with the speech recogniser.)
// ---------------------------------------------------------------------------
export async function requestMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new VoiceError('not-allowed');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new VoiceError('audio-capture');
    // Anything else: let the recogniser try anyway.
  }
}

// ---------------------------------------------------------------------------
// Speech recognition
// ---------------------------------------------------------------------------
const messages: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow the microphone for this site using the icon in the browser address bar, then try again.',
  'service-not-allowed': 'Speech recognition is blocked in this browser. Use Google Chrome or Microsoft Edge, or use the dropdowns.',
  'audio-capture': 'No microphone was found. Connect a microphone or headset and try again.',
  'network': 'Speech recognition needs an internet connection. Check your connection and try again.',
  'no-speech': 'I did not hear anything.',
  'aborted': 'Voice input stopped.',
  'unsupported': 'Speech recognition is not available in this browser. Use Google Chrome or Microsoft Edge, or use the dropdowns.',
  'language-not-supported': 'English (India) speech recognition is not available in this browser.',
};
export class VoiceError extends Error {
  constructor(public code: string, message?: string) { super(message ?? messages[code] ?? `Voice input error: ${code}.`); }
  get retryable() { return this.code === 'no-speech' || this.code === 'network'; }
  get fatal() { return ['not-allowed', 'service-not-allowed', 'audio-capture', 'unsupported', 'aborted'].includes(this.code); }
}

export type ListenState = 'starting' | 'listening' | 'hearing' | 'idle';
export type ListenOptions = {
  /** Return true to accept an interim guess immediately (used for yes/no and numbers). */
  accept?: (alternatives: string[]) => boolean;
  /** Return true when an interim guess already looks complete (e.g. a known place name). */
  ready?: (alternatives: string[]) => boolean;
  /** Finish this long after the last word if the browser has not finalised yet. */
  settleMs?: number;
  /** Timings for the voice panel: microphone start-up and recognition delay after speaking. */
  onTiming?: (t: { micReadyMs: number; afterSpeechMs: number | null }) => void;
  /** Give up after this long with nothing heard. */
  maxMs?: number;
  signal?: AbortSignal;
  onState?: (state: ListenState) => void;
  onInterim?: (text: string) => void;
};

let recognitionLang = 'en-IN';

/** Listen for one utterance. Resolves with up to five alternative transcripts, best first. */
export function listen(options: ListenOptions = {}): Promise<string[]> {
  const Ctor = RecognitionImpl;
  if (!Ctor) return Promise.reject(new VoiceError('unsupported'));
  return new Promise((resolve, reject) => {
    const r = new Ctor();
    r.lang = recognitionLang;
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 5;
    let latest: string[] = [];
    let finished = false;
    let settleTimer = 0;
    const startedAt = performance.now();
    let audioAt = 0, lastWordAt = 0;
    let lastReadyText = '', lastReady = false;
    const finish = (error?: VoiceError) => {
      if (finished) return;
      finished = true;
      options.onTiming?.({ micReadyMs: audioAt ? audioAt - startedAt : -1, afterSpeechMs: lastWordAt ? performance.now() - lastWordAt : null });
      clearTimeout(settleTimer); clearTimeout(maxTimer);
      options.signal?.removeEventListener('abort', onAbort);
      r.onresult = null; r.onerror = null; r.onend = null; r.onaudiostart = null; r.onspeechstart = null; r.onspeechend = null;
      try { r.abort(); } catch { /* already stopped */ }
      options.onState?.('idle');
      if (error && !latest.length) reject(error);
      else if (!latest.length) reject(new VoiceError('no-speech'));
      else resolve(latest);
    };
    const onAbort = () => { latest = []; finish(new VoiceError('aborted')); };
    const maxTimer = window.setTimeout(() => finish(new VoiceError('no-speech')), options.maxMs ?? 9000);
    options.signal?.addEventListener('abort', onAbort);
    options.onState?.('starting');

    r.onaudiostart = () => { audioAt = performance.now(); earcon('listen'); options.onState?.('listening'); };
    r.onspeechstart = () => options.onState?.('hearing');
    r.onspeechend = () => { lastWordAt = lastWordAt || performance.now(); };
    r.onresult = e => {
      // continuous=false normally yields one result; join earlier final pieces defensively.
      const results = Array.from({ length: e.results.length }, (_, i) => e.results[i]);
      const last = results[results.length - 1];
      const prefix = results.slice(0, -1).map(res => res[0]?.transcript ?? '').join(' ').trim();
      const alternatives = Array.from({ length: last.length }, (_, i) => `${prefix} ${last[i]?.transcript ?? ''}`.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (!alternatives.length) return;
      latest = [...new Set(alternatives)];
      lastWordAt = performance.now();
      options.onInterim?.(latest[0]);
      if (last.isFinal) { finish(); return; }
      if (options.accept?.(latest)) { finish(); return; }
      clearTimeout(settleTimer);
      // A recognisable answer only needs a short pause to be sure the speaker has finished.
      if (latest[0] !== lastReadyText) { lastReadyText = latest[0]; lastReady = !!options.ready?.(latest); }
      settleTimer = window.setTimeout(() => finish(), lastReady ? 450 : options.settleMs ?? 900);
    };
    r.onerror = e => {
      if (e.error === 'language-not-supported' && recognitionLang !== 'en-US') recognitionLang = 'en-US';
      finish(new VoiceError(e.error === 'no-speech' ? 'no-speech' : e.error));
    };
    r.onend = () => finish();
    try { r.start(); } catch (e) { finish(new VoiceError('start-failed', e instanceof Error ? e.message : 'Could not start the microphone.')); }
  });
}
