import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { locationOptions, placeName, type LocationOption } from '../lib/transitData';
import { physicalPreferences, uiPreferences } from '../lib/routeAccess';
import type { RouteGroup } from '../lib/routeGroups';
import {
  cancelSpeech, earcon, listen, recognitionSupported, requestMicrophone, speakText, spell, unlockAudio, VoiceError, type ListenState,
} from '../lib/voice';
import { matchPlaces, parseGlobal, parseKeyword, parseNumber, parseSettings, parseTimeChoice, parseTransportMode, parseYesNo, placeKind, prepareIndex } from '../lib/voiceMatch';
import {
  addDays, autoPickSeats, describeSeat, isBookable, layoutFor, slotChoices, timetableChoices, todayIst,
  type Booking, type DepartureChoice,
} from '../lib/booking';
import { SeatTakenError, takenSeats } from '../lib/bookingStore';

// Kept for older imports: speech output now lives in lib/voice.
export { speakText } from '../lib/voice';

export type VoiceBookRequest = { route: RouteGroup; choice: DepartureChoice; passengers: number; assistance: string[]; firstLegSeats?: string[]; prefs: Record<string, boolean>; origin: string; destination: string };
type Props = {
  preferences: Record<string, boolean>;
  onSearch?: (from: string, to: string, prefs: Record<string, boolean>, mode: string) => Promise<RouteGroup[]>;
  onBook?: (request: VoiceBookRequest) => Promise<Booking>;
  routeDetails?: (route: RouteGroup, prefs: Record<string, boolean>) => string;
  onPreferences?: (prefs: Record<string, boolean>) => void;
  preferencesOnly?: boolean;
  disabled?: boolean;
  /** Listen for Alt+V anywhere on the page to start (one instance only). */
  hotkey?: boolean;
  /** Booking needs a signed-in account. */
  signedIn?: boolean;
  onRequireSignIn?: (route: RouteGroup, from: string, to: string) => void;
};

class Stopped extends Error { constructor() { super('Voice input stopped.'); } }
const HELP = 'Speak after the tone. Say repeat to hear the question again, or stop to end voice control.';
const titleCase = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : s);
const spokenPlace = (o: LocationOption) => `${titleCase(o.name)}${o.city !== 'Chennai' ? `, ${o.city}` : ''}, ${placeKind(o)}`;
const clockIst = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
function spokenWhen(iso: string) {
  const day = new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const today = todayIst();
  const label = day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' });
  return `${label} at ${clockIst(iso)}`;
}
function shortRoute(r: RouteGroup) {
  const parts = [r.title.replace(/→/g, ' then '), r.mode];
  if (r.legs?.length) parts.push(`leaves ${clockIst(r.legs[0].scheduled_departure)}`);
  else if (r.metro_schedule) parts.push('frequent service');
  if (r.duration_minutes != null) parts.push(`${r.duration_minutes} minutes`);
  if (r.transfers) parts.push(`${r.transfers} change${r.transfers > 1 ? 's' : ''}`);
  if (r.is_demo) parts.push('illustrative estimate');
  return parts.join(', ');
}

export default function VoiceJourney({ preferences, onSearch, onBook, routeDetails, onPreferences, preferencesOnly = false, disabled = false, hotkey = false, signedIn = false, onRequireSignIn }: Props) {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [heard, setHeard] = useState('');
  const [micState, setMicState] = useState<ListenState>('idle');
  const [timing, setTiming] = useState('');
  const active = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const note = useRef(''); // short confirmation spoken together with the next question
  // Keyboard fallback: number keys (and Y / N) answer the current question instantly.
  const typed = useRef<((alts: string[]) => void) | null>(null);
  const pendingKey = useRef<string[] | null>(null);
  const signedInRef = useRef(signedIn); signedInRef.current = signedIn;
  const prefsRef = useRef(preferences); prefsRef.current = preferences;

  const stop = () => {
    active.current = false;
    abort.current?.abort();
    cancelSpeech();
    setStatus('Voice input stopped.');
  };
  useEffect(() => () => { active.current = false; abort.current?.abort(); cancelSpeech(); }, []);

  const startRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'v' || e.key === 'V' || e.code === 'KeyV')) { e.preventDefault(); startRef.current(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hotkey]);

  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || el?.closest('input,textarea,select,[contenteditable="true"]')) return;
      const answer = /^[1-9]$/.test(e.key) ? e.key : e.key.toLowerCase() === 'y' ? 'yes' : e.key.toLowerCase() === 'n' ? 'no' : null;
      if (!answer) return;
      e.preventDefault();
      if (typed.current) typed.current([answer]);
      else { pendingKey.current = [answer]; cancelSpeech(); } // answered while the question was still being read
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [running]);

  const check = () => { if (!active.current) throw new Stopped(); };
  const say = async (text: string) => { check(); const full = note.current ? `${note.current} ${text}` : text; note.current = ''; setStatus(full); await speakText(full); check(); };

  /** Ask a question and keep asking (briefly) until the answer parses. */
  async function ask<T>(prompt: string, parse: (alts: string[]) => T | undefined, o: { reprompt?: string; quick?: boolean; tries?: number; maxMs?: number; miss?: (heard: string) => string; ready?: (alts: string[]) => boolean } = {}): Promise<T> {
    let text = prompt, misses = 0;
    const tries = o.tries ?? (o.quick ? 4 : 3);
    for (;;) {
      pendingKey.current = null;
      await say(text);
      setHeard('');
      let alts: string[];
      const turn = new AbortController();
      const stopTurn = () => turn.abort();
      abort.current?.signal.addEventListener('abort', stopTurn);
      try {
        if (pendingKey.current) { alts = pendingKey.current; pendingKey.current = null; }
        else {
        const byKey = new Promise<string[]>(resolve => { typed.current = resolve; });
        const byVoice = listen({
          accept: o.quick ? a => parse(a) !== undefined || parseGlobal(a) !== undefined : undefined,
          ready: o.ready, signal: turn.signal, onState: setMicState, onInterim: setHeard, maxMs: o.maxMs,
          onTiming: t => setTiming(t.micReadyMs < 0 ? '' : `Microphone ready ${(t.micReadyMs / 1000).toFixed(1)} s after the question${t.afterSpeechMs != null ? ` · answer taken ${(t.afterSpeechMs / 1000).toFixed(1)} s after you stopped` : ''}`),
        });
        byVoice.catch(() => {}); // ignored if a key press wins the race
        alts = await Promise.race([byVoice, byKey]);
        turn.abort(); // a key press won: stop listening (harmless if the voice answer came first)
        }
      } catch (e) {
        if (!(e instanceof VoiceError)) throw e;
        if (e.code === 'aborted') throw new Stopped();
        if (e.fatal) throw e;
        if (++misses >= tries) throw new VoiceError(e.code, 'I could not hear a reply, so voice control has stopped. Press the voice button to try again.');
        earcon('error');
        const why = e.code === 'network' ? 'Connection problem. ' : misses === 1 ? 'Sorry, I did not catch that. ' : 'I still cannot hear you. Speak a little louder or move closer to the microphone. ';
        text = why + (o.reprompt ?? prompt);
        continue;
      } finally {
        typed.current = null;
        abort.current?.signal.removeEventListener('abort', stopTurn);
      }
      setHeard(alts[0]);
      const command = parseGlobal(alts);
      if (command === 'stop') throw new Stopped();
      if (command === 'help') { text = `${HELP} ${o.reprompt ?? prompt}`; continue; }
      if (command === 'repeat') { text = prompt; continue; }
      const value = parse(alts);
      if (value !== undefined) { earcon('ok'); return value; }
      if (++misses >= tries) throw new Error('I could not understand the answer, so voice control has stopped. Press the voice button to try again, or use the form.');
      text = `${o.miss ? o.miss(alts[0]) : `Sorry, I heard ${alts[0]}.`} ${o.reprompt ?? prompt}`;
    }
  }
  const askYesNo = (prompt: string) => ask(prompt, parseYesNo, { quick: true, reprompt: 'Please say yes or no.' });

  async function selectPlace(which: 'start' | 'end'): Promise<string> {
    const first = which === 'start' ? 'Where are you starting from? Say a station, bus stop or area.' : 'Where are you going?';
    for (let round = 0; round < 3; round++) {
      const matches = await ask(round ? 'Please say the place name again.' : first, alts => { const m = matchPlaces(alts, locationOptions); return m.length ? m : undefined; },
        { reprompt: 'Say the name of a station, bus stop or area.', maxMs: 11000, miss: h => `I could not find ${h}.`,
          ready: alts => (matchPlaces(alts.slice(0, 1), locationOptions, 1)[0]?.score ?? 0) >= 0.95 });
      const [top, second] = matches;
      // An exact, unambiguous match needs no extra yes/no turn; it is read back with the next question.
      if (top.score >= 0.99 && (!second || second.score < 0.9)) {
        note.current = `${which === 'start' ? 'From' : 'To'} ${spokenPlace(top.option)}.`;
        return top.option.label;
      }
      if (matches.length === 1 || top.score - (second?.score ?? 0) >= 0.06) {
        if (await askYesNo(`${spokenPlace(top.option)}. Is that right?`) === 'yes') return top.option.label;
        continue;
      }
      const pick = await ask(
        `I found ${matches.length} matches. ${matches.map((m, i) => `Option ${i + 1}: ${spokenPlace(m.option)}.`).join(' ')} Say option and the number, like option one. Or say none of these.`,
        alts => {
          const n = parseNumber(alts, matches.length);
          if (n) return n;
          if (/\b(none of (these|them|those)|neither|nothing|different|wrong|not these)\b/i.test(alts[0] ?? '') || /^\s*none\s*$/i.test(alts[0] ?? '')) return 0;
          const byName = matchPlaces(alts, matches.map(m => m.option), 1)[0];
          return byName ? matches.findIndex(m => m.option === byName.option) + 1 : undefined;
        },
        { quick: true, reprompt: `Say option one${matches.length > 1 ? `, option two` : ''}${matches.length > 2 ? ', or option three' : ''}. You can also press the number key. Or say none of these.` });
      if (pick > 0) return matches[pick - 1].option.label;
    }
    throw new Error('I could not confirm the place. Please try again, or choose it from the list.');
  }

  const allSettings = [...physicalPreferences, ...uiPreferences];
  const labelOf = (id: string) => allSettings.find(p => p.id === id)?.label.toLowerCase() ?? id;
  const listText = (ids: string[]) => ids.length <= 1 ? ids.map(labelOf).join('') : `${ids.slice(0, -1).map(labelOf).join(', ')} and ${labelOf(ids[ids.length - 1])}`;

  /** One question for travel needs; several can be said at once ("wheelchair and lifts"). */
  async function chooseNeeds(next: Record<string, boolean>) {
    const ids = physicalPreferences.map(p => p.id);
    const current = ids.filter(id => next[id]);
    const prompt = current.length
      ? `Your travel needs are ${listText(current)}. Say same to keep them, say different needs, or say none.`
      : 'Any travel needs? You can say wheelchair, step free, or accessible toilets. Or say none.';
    const answer = await ask(prompt, alts => parseSettings(alts, ids), { quick: true, reprompt: 'Say wheelchair, step free, accessible toilets, or none.' });
    if (answer === 'keep') return;
    for (const id of ids) next[id] = answer !== 'none' && answer.includes(id);
    const chosen = ids.filter(id => next[id]);
    note.current = chosen.length ? `Okay, ${listText(chosen)}.` : 'Okay, no special needs.';
  }

  async function chooseMode(): Promise<string> {
    const mode = await ask('How do you want to travel? Say metro, bus, train, taxi, walking, or any.', parseTransportMode,
      { quick: true, reprompt: 'Say metro, bus, train, taxi, walking, or any.' });
    note.current = `${mode.spoken[0].toUpperCase()}${mode.spoken.slice(1)}.`;
    return mode.value;
  }

  async function voiceBook(route: RouteGroup, prefs: Record<string, boolean>, from: string, to: string) {
    if (!onBook) return;
    if (!isBookable(route)) { await say('Seats cannot be booked on this option because it is a road or walking estimate.'); return; }
    if (!signedInRef.current) {
      await say('Booking seats needs you to be signed in. I am opening the sign in window. Press Enter on Continue with Google. After you sign in, this route opens again so you can finish the booking.');
      onRequireSignIn?.(route, from, to);
      return;
    }
    const passengers = await ask('How many passengers? For example, say two passengers.', a => parseNumber(a, 6), { quick: true, reprompt: 'Say the number of passengers, from one to six, like two passengers. You can also press the number key.' });
    let choices = route.legs?.length ? timetableChoices(route) : slotChoices(route, from, to, todayIst());
    if (!choices.length && !route.legs?.length) choices = slotChoices(route, from, to, addDays(todayIst(), 1));
    if (!choices.length) { await say('All listed departures for this service have already left. Please search again for later departures.'); return; }
    const list = choices.slice(0, 3);
    let choice = list[0];
    if (list.length > 1) {
      const n = await ask(`Which departure? ${list.map((c, i) => `Option ${i + 1}: ${spokenWhen(c.departureAt)}`).join('. ')}. Say the option number or the time.`,
        a => parseNumber(a, list.length) ?? parseTimeChoice(a, list.map(c => c.departureAt)), { quick: true, reprompt: `Say option one${list.length > 2 ? ', option two, or option three' : ', or option two'}, or say the time. You can also press the number key.` });
      choice = list[n - 1];
    }
    const help = await askYesNo('Do you need staff assistance when boarding? Say yes or no.');
    const assistance = help === 'yes' ? [...(prefs.wheelchair || prefs.stepFree ? ['ramp'] : []), 'boarding', 'guide', 'alight'] : [];

    for (let attempt = 0; attempt < 2; attempt++) {
      const seg = choice.segments[0];
      const layout = layoutFor(seg.mode);
      const taken = (await takenSeats(choice.segments)).get(seg.serviceKey) ?? new Set<string>();
      check();
      const seats = autoPickSeats(layout, taken, passengers, prefs);
      if (!seats.length) { await say(`Sorry, there are not enough free seats on this departure for ${passengers} passengers. Please choose another departure.`); return; }
      const seatText = seats.map(id => describeSeat(layout.seats.find(s => s.id === id)!)).join('; ');
      const confirm = await askYesNo(`Book ${passengers} seat${passengers > 1 ? 's' : ''} on ${route.title.replace(/→/g, ' then ')}, ${spokenWhen(choice.departureAt)}. ${seatText}. ${choice.segments.length > 1 ? 'Seats on the connecting service will be chosen near the doors. ' : ''}No payment is needed. Say yes to confirm, or no to cancel.`);
      if (confirm === 'no') { await say('Okay, nothing was booked.'); return; }
      try {
        const booking = await onBook({ route, choice, passengers, assistance, firstLegSeats: seats, prefs, origin: from, destination: to });
        check();
        setStatus(`Booked. Reference ${booking.reference}.`);
        await say(`Booked. Your reference is ${spell(booking.reference)}. Again: ${spell(booking.reference)}. You can find this ticket under My bookings.`);
        return;
      } catch (e) {
        if (e instanceof SeatTakenError && attempt === 0) { await say('Those seats were just taken by someone else. I will choose other seats.'); continue; }
        throw e;
      }
    }
  }

  async function journeyFlow() {
    const from = await selectPlace('start');
    const to = await selectPlace('end');
    if (from === to) throw new Error('The starting point and destination are the same. Please start again.');
    const next: Record<string, boolean> = { ...prefsRef.current, voiceGuidance: true };
    const mode = await chooseMode();
    await chooseNeeds(next);
    await say('Searching for routes.');
    const results = await onSearch?.(from, to, next, mode) ?? [];
    check();
    if (!results.length) { await say('I did not find a matching route in the available timetable data. You can try other stops or change your accessibility settings.'); return; }
    const top = results.slice(0, 3);
    let intro = `I found ${results.length} route option${results.length > 1 ? 's' : ''}. ${top.map((r, i) => `Option ${i + 1}: ${shortRoute(r)}.`).join(' ')}`;
    for (;;) {
      const pick = await ask(`${intro} Say option and the number, like option one. Or say done.`,
        alts => parseNumber(alts, top.length) ?? (parseKeyword(alts, { done: /\b(done|finish|finished|exit|nothing|no thanks)\b/ }) ? 0 : undefined),
        { quick: true, reprompt: `Say option one${top.length > 1 ? ' or option two' : ''}${top.length > 2 ? ' or option three' : ''}, or press the number key. Or say done.` });
      if (pick === 0) { await say('Okay. The routes are on screen.'); return; }
      const route = top[pick - 1];
      let prompt = `Option ${pick}. ${onBook && isBookable(route) ? 'Say book to reserve seats, ' : 'Say '}details to hear more, or back for other options.`;
      for (;;) {
        const action = await ask(prompt, alts => parseKeyword(alts, {
          book: /\b(book|booking|reserve|ticket|tickets|seat|seats)\b/, details: /\b(detail|details|more|information|info|tell me)\b/,
          back: /\b(back|other|another|previous|options)\b/, done: /\b(done|finish|exit|nothing)\b/,
        }), { quick: true, reprompt: prompt });
        if (action === 'details') { await say(routeDetails?.(route, next) ?? shortRoute(route)); prompt = `${onBook && isBookable(route) ? 'Say book to reserve seats, ' : 'Say '}back for other options, or done.`; continue; }
        if (action === 'back') break;
        if (action === 'done') { await say('Okay. The routes are on screen.'); return; }
        await voiceBook(route, next, placeName(from), placeName(to));
        return;
      }
      intro = `Options: ${top.map((r, i) => `${i + 1}: ${r.title.replace(/→/g, ' then ')}.`).join(' ')}`;
    }
  }

  async function preferencesFlow() {
    const next = { ...prefsRef.current };
    const ids = allSettings.map(p => p.id);
    const current = ids.filter(id => next[id]);
    const answer = await ask(
      `Say every setting you want turned on, in one sentence. For example: wheelchair and voice guidance. The settings are wheelchair, step free, accessible toilets, high contrast, large text, and voice guidance. ${current.length ? `Now on: ${listText(current)}. Say same to keep them.` : 'Say none to turn all of them off.'}`,
      alts => parseSettings(alts, ids), { quick: true, reprompt: 'Say the settings you want on, or say none.' });
    if (answer === 'keep') { await say('Preferences not changed.'); return; }
    for (const id of ids) next[id] = answer !== 'none' && answer.includes(id);
    const on = ids.filter(id => next[id]);
    if (await askYesNo(`${on.length ? `Turn on ${listText(on)}, and turn the others off` : 'Turn all settings off'}. Say yes to save, or no to cancel.`) !== 'yes') { await say('Preferences not changed.'); return; }
    onPreferences?.(next);
    await say('Accessibility preferences saved.');
  }

  async function start() {
    if (active.current) return;
    unlockAudio();
    cancelSpeech();
    if (!recognitionSupported()) {
      const msg = 'Speech recognition is not available in this browser. Use Google Chrome or Microsoft Edge, or use the dropdowns.';
      setStatus(msg); void speakText(msg); return;
    }
    active.current = true;
    abort.current = new AbortController();
    setRunning(true); setHeard('');
    prepareIndex(locationOptions);
    try {
      setStatus('Requesting microphone…');
      await requestMicrophone(); // one permission prompt up front, never mid-conversation
      check();
      let introHeard = false;
      try { introHeard = localStorage.getItem('accessgo.voiceIntro.v1') === '1'; localStorage.setItem('accessgo.voiceIntro.v1', '1'); } catch { /* ignore */ }
      if (!preferencesOnly && !introHeard) note.current = 'Voice planning. Speak after the tone. Say stop at any time.';
      await (preferencesOnly ? preferencesFlow() : journeyFlow());
    } catch (e) {
      if (!(e instanceof Stopped) && active.current) {
        const msg = e instanceof Error ? e.message : 'Voice input failed.';
        setStatus(msg); earcon('error'); await speakText(msg);
      }
    } finally {
      active.current = false;
      note.current = '';
      setRunning(false); setMicState('idle');
    }
  }
  startRef.current = () => { if (!disabled || running) { if (running) stop(); else void start(); } };

  const listening = micState === 'listening' || micState === 'hearing';
  return (
    <div className="voice-panel">
      <button type="button" className={`secondary-button voice-button${running ? ' is-running' : ''}`} disabled={disabled && !running}
        onClick={running ? stop : () => void start()} aria-keyshortcuts={hotkey ? 'Alt+V' : undefined}
        aria-label={running ? 'Stop voice input' : preferencesOnly ? 'Set accessibility preferences by voice' : 'Plan and book a journey by voice'}>
        {running ? <Square size={17} /> : <Mic size={18} />} {running ? 'Stop voice input' : preferencesOnly ? 'Set preferences by voice' : 'Plan journey by voice'}
        {hotkey && !running && <kbd aria-hidden="true">Alt+V</kbd>}
      </button>
      {running && (
        <div className={`voice-meter${listening ? ' is-listening' : ''}`} aria-hidden="true">
          <span className="voice-dot" />
          <span className="voice-meter-label">{listening ? (micState === 'hearing' ? 'Hearing you…' : 'Listening — speak now') : micState === 'starting' ? 'Starting microphone…' : 'Speaking…'}</span>
        </div>
      )}
      <p role="status" aria-live="polite" className="voice-status">
        {status || (preferencesOnly ? 'Say all the settings you want on in one sentence, for example "wheelchair and voice guidance". Microphone permission is required.' : 'Say where you are starting, where you are going, how you want to travel and any travel needs. Then book seats by voice. Microphone permission is required.')}
      </p>
      {running && <p className="voice-heard">Tip: you can also press a number key, or Y for yes and N for no.</p>}
      {running && heard && <p className="voice-heard" aria-hidden="true">Heard: “{heard}”</p>}
      {timing && <p className="voice-timing" aria-hidden="true">{timing}</p>}
    </div>
  );
}