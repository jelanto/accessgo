import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { locationOptions, type LocationOption } from '../lib/transitData';
import { physicalPreferences, uiPreferences } from '../lib/routeAccess';

type Recognition = {lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;start():void;abort():void;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null};
const browser = window as Window & {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\b(metro|station|junction|railway|bus|terminus|chennai|the)\b/g,' ').replace(/\s+/g,' ').trim();
const aliases:Record<string,string>={'alandur':'alandur','egmore':'egmore','central':'central','madurai':'madurai','trichy':'tiruchirappalli','tiruchirappalli':'trichy'};
function choices(text:string):LocationOption[] {
  const q=norm(text); if(!q) return [];
  const alt=aliases[q];
  const ranked=locationOptions.filter(s=>s.source==='seed'||s.served).map(s=>{const n=norm(s.name);const score=n===q?0:n.includes(q)?1:alt&&n.includes(alt)?2:99;return {s,score};}).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||Number(b.s.source==='seed')-Number(a.s.source==='seed')||a.s.name.localeCompare(b.s.name));
  const unique=new Map<string,LocationOption>(); for(const {s} of ranked){const key=norm(s.name)+'|'+s.city+'|'+(s.source==='seed'?'hub':s.id.split('-')[0]); if(!unique.has(key)) unique.set(key,s);}
  return [...unique.values()].slice(0,3);
}
export function speakText(text:string):Promise<void> {return new Promise(resolve=>{if(!('speechSynthesis' in window)){resolve();return;}const utterance=new SpeechSynthesisUtterance(text);utterance.lang='en-IN';const timer=window.setTimeout(resolve, Math.max(8000,text.length*120));const done=()=>{clearTimeout(timer);resolve();};utterance.onend=done;utterance.onerror=done;window.speechSynthesis.speak(utterance);});}
export default function VoiceJourney({preferences,onSearch,onPreferences,preferencesOnly=false,disabled=false}:{preferences:Record<string,boolean>;onSearch?:(from:string,to:string,prefs:Record<string,boolean>)=>void;onPreferences?:(prefs:Record<string,boolean>)=>void;preferencesOnly?:boolean;disabled?:boolean}) {
  const [running,setRunning]=useState(false),[status,setStatus]=useState('');
  const active=useRef(false),recognition=useRef<Recognition|null>(null),rejectPending=useRef<((reason:Error)=>void)|null>(null);
  const stop=()=>{active.current=false;recognition.current?.abort();rejectPending.current?.(new Error('Voice input stopped.'));window.speechSynthesis?.cancel();setStatus('Voice input stopped.');};
  useEffect(()=>()=>{active.current=false;recognition.current?.abort();rejectPending.current?.(new Error('Voice input stopped.'));window.speechSynthesis?.cancel();},[]);
  async function ask(prompt:string):Promise<string> {
    if(!active.current) throw new Error('Voice input stopped.');setStatus(prompt);await speakText(prompt);
    if(!active.current) throw new Error('Voice input stopped.');
    const Ctor=browser.SpeechRecognition??browser.webkitSpeechRecognition;if(!Ctor)throw new Error('Voice input is not supported. Use the dropdowns or a browser with speech recognition.');
    return new Promise((resolve,reject)=>{const r=new Ctor();recognition.current=r;r.lang='en-IN';r.continuous=false;r.interimResults=false;r.maxAlternatives=1;let done=false;const finish=(err?:Error,value?:string)=>{if(done)return;done=true;clearTimeout(timer);rejectPending.current=null;recognition.current=null;if(err){r.abort();reject(err);}else resolve(value??'');};const timer=window.setTimeout(()=>finish(new Error('No speech detected. Start voice planning again.')),20000);rejectPending.current=e=>finish(e);r.onresult=e=>finish(undefined,e.results[0][0].transcript);r.onerror=e=>finish(new Error(`Voice input: ${e.error}. Check microphone permission and try again.`));r.onend=()=>finish(new Error('No speech detected. Try voice planning again.'));try{r.start();}catch(e){finish(e instanceof Error?e:new Error('Could not start microphone.'));}});
  }
  async function selectPlace(prompt:string):Promise<string>{for(let attempt=0;attempt<3;attempt++){const spoken=await ask(prompt);const opts=choices(spoken);if(!opts.length){await speakText('No matching location found. Please try a different name.');continue;}const answer=await ask(opts.map((s,i)=>`Option ${i+1}: ${s.name}, ${s.city}${s.source==='gtfs'?' '+(s.id.startsWith('MTC')?'bus stop':s.id.startsWith('CMRL')?'metro':'rail stop'):' transport hub'}.`).join(' ')+' Say option number, or repeat to try again.');const match=answer.toLowerCase().match(/\b(1|2|3|one|two|three|first|second|third)\b/);const idx=match?(['1','one','first'].includes(match[0])?0:['2','two','second'].includes(match[0])?1:2):-1;if(opts[idx])return opts[idx].label;}throw new Error('Location not confirmed. Please start again.');}
  async function start(){if(active.current)return;active.current=true;setRunning(true);try{
    if(!(browser.SpeechRecognition??browser.webkitSpeechRecognition))throw new Error('Speech recognition is unavailable in this browser. Use keyboard-accessible dropdowns.');
    async function choosePreferences(next:Record<string,boolean>){
      for(const p of [...physicalPreferences,...uiPreferences]){
        let decided=false;
        for(let i=0;i<3;i++){
          const a=await ask(`Enable ${p.label}? Currently ${next[p.id]?'on':'off'}. Say yes, no, or keep.`);
          if(/\byes\b/i.test(a)){next[p.id]=true;decided=true;break;}
          if(/\bno\b/i.test(a)){next[p.id]=false;decided=true;break;}
          if(/\bkeep\b/i.test(a)){decided=true;break;}
        }
        if(!decided)throw new Error('Preference not confirmed. Please try again.');
      }
    }
    if(preferencesOnly){
      const next={...preferences};await choosePreferences(next);
      const summary=[...physicalPreferences,...uiPreferences].filter(p=>next[p.id]).map(p=>p.label).join(', ')||'none';
      const answer=await ask(`Selected preferences: ${summary}. Say yes to save or no to cancel.`);
      if(!/\byes\b/i.test(answer))throw new Error('Preferences not changed.');
      if(active.current){onPreferences?.(next);setStatus('Accessibility preferences saved.');await speakText('Accessibility preferences saved.');}return;
    }
    const from=await selectPlace('Say your starting point.');const to=await selectPlace('Say your destination.');
    if(from===to)throw new Error('Starting point and destination must be different.');
    const next:Record<string,boolean>={...preferences,voiceGuidance:true};const answer=await ask('To keep your current accessibility preferences, say keep. To change them, say change.');
    if(/\bchange\b/i.test(answer)) await choosePreferences(next);
    else if(!/\bkeep\b/i.test(answer))throw new Error('Preference choice not confirmed. Start again.');
    const confirm=await ask(`Search from ${from} to ${to}? Say yes to search or no to cancel.`);if(!/\byes\b/i.test(confirm))throw new Error('Journey cancelled.');
    if(active.current){setStatus('Searching for matching journeys.');onSearch?.(from,to,next);}
  }catch(e){if(active.current){const msg=e instanceof Error?e.message:'Voice input failed.';setStatus(msg);await speakText(msg);}}finally{active.current=false;setRunning(false);}}
  return <div style={{marginBottom:16}}><button type="button" className="secondary-button" disabled={disabled&&!running} onClick={running?stop:start} aria-label={running?'Stop voice input':preferencesOnly?'Set accessibility preferences by voice':'Start voice journey'}>{running?<Square size={17}/>:<Mic size={18}/>} {running?'Stop voice input':preferencesOnly?'Set preferences by voice':'Plan journey by voice'}</button><p role="status" aria-live="polite" style={{margin:'6px 0'}}>{status||(preferencesOnly?'Answer yes, no or keep for each of the six settings. Microphone permission is required.':'Speak your source, destination and preferences. Microphone permission is required.')}</p></div>;
}
