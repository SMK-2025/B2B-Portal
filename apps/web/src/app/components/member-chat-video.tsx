"use client";
import dynamic from 'next/dynamic';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {portalRequest,getPortalSession} from '../lib/portal-api';
import {partnerBranding} from '../lib/partner-branding';
import {useNetworkAccess} from './network-shell';
import './member-chat-video.css';
const VideoMeeting=dynamic(()=>import('./network-video-meeting').then(m=>m.NetworkVideoMeeting),{ssr:false});
export const chatVideoEnabled=process.env.NEXT_PUBLIC_VIDEO_MEETINGS_ENABLED==='true';
export type ChatVideoCall={id:string;title:string;startsAt:string;endsAt:string;cancelled:boolean;createdByUserId:string;proposedByUserId?:string;revision?:number;confirmed?:boolean;ownResponse:string;otherResponse:string};
type Person={userId:string;name:string;company:string;role:string};
export function ChatVideoPlan({networkId,targetId,people,onUpdate,canPlanTarget}:{networkId:string;targetId:string;people:Person[];onUpdate:(thread:any,targetId:string)=>void;canPlanTarget:(targetId:string)=>boolean}){
 const access=useNetworkAccess();
 const dialog=useRef<HTMLDialogElement>(null),requestId=useRef('');
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[mode,setMode]=useState('now');
 useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open]);
 async function plan(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;const form=new FormData(e.currentTarget),target=String(form.get('targetUserId'));
  if(!canPlanTarget(target))return;
  setBusy(true);setError('');
  try{
   const startsAt=mode==='now'?'now':new Date(String(form.get('startsAt'))).toISOString();
   const thread=await portalRequest(`/networks/${encodeURIComponent(networkId)}/chat-video`,{token:getPortalSession()||'',body:{requestId:requestId.current,targetUserId:target,topic:form.get('topic'),startsAt,durationMinutes:Number(form.get('durationMinutes'))}});
   setOpen(false);onUpdate(thread,target);
  }catch(e){setError(e instanceof Error?e.message:'Der Videocall konnte nicht geplant werden.');}finally{setBusy(false);}
 }
 return <><button type="button" className="recommendationTrigger chatVideoTrigger" style={partnerBranding(access)} aria-haspopup="dialog" aria-expanded={open} onClick={()=>{requestId.current=crypto.randomUUID();setMode('now');setError('');setOpen(true);}}>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 10 6-3v10l-6-3"/></svg><span>Videocall planen</span></button>
  {open&&<dialog ref={dialog} className="chatVideoPlan" aria-labelledby="chat-video-plan-title" onCancel={e=>{if(busy)e.preventDefault();else setOpen(false);}}>
   <header><div><small>PERSÖNLICH IM AUSTAUSCH</small><h2 id="chat-video-plan-title">Zum Videocall verabreden.</h2></div><button type="button" aria-label="Planung schließen" disabled={busy} onClick={()=>setOpen(false)}>×</button></header>
   <form onSubmit={plan}><label>Mitglied auswählen<select name="targetUserId" defaultValue={targetId} required disabled={busy}>{people.map(p=><option key={p.userId} value={p.userId}>{p.name}{p.company?` · ${p.company}`:''}</option>)}</select></label>
    <label>Thema des Online-Meetings<input name="topic" maxLength={160} required disabled={busy} placeholder="Worum möchten Sie sich austauschen?"/></label>
    <fieldset disabled={busy}><legend>Wann möchten Sie sprechen?</legend><label><input type="radio" name="mode" value="now" checked={mode==='now'} onChange={()=>setMode('now')}/>Jetzt</label><label><input type="radio" name="mode" value="later" checked={mode==='later'} onChange={()=>setMode('later')}/>Termin planen</label></fieldset>
    {mode==='later'&&<label>Datum und Uhrzeit (Ihre Ortszeit)<input type="datetime-local" name="startsAt" required disabled={busy}/></label>}
    <label>Dauer<select name="durationMinutes" defaultValue="60" disabled={busy}>{[15,30,45,60,90,120].map(v=><option key={v} value={v}>{v} Minuten</option>)}</select></label>
    <p>Ihr Gegenüber erhält eine E-Mail mit Ihrem Terminvorschlag und kann ihn nach dem Login bestätigen, ablehnen oder einen anderen Termin vorschlagen. Nach der Bestätigung erhalten Sie beide Erinnerungen eine Stunde vorher und zum Start. Nur Sie beide erhalten Zugang zum Videoraum.</p>
    {error&&<p role="alert" className="chatVideoError">{error}</p>}
    <button className="networkPrimary" type="submit" disabled={busy}>{busy?'Wird geplant …':mode==='now'?'Videocall für jetzt planen':'Termin im Chat planen'}</button>
   </form></dialog>}
 </>;
}
export function ChatVideoCard({call,networkId,currentUserId,people,onUpdate,highlighted=false}:{call:ChatVideoCall;networkId:string;currentUserId:string;people:Person[];onUpdate:(thread:any)=>void;highlighted?:boolean}){
 const [now,setNow]=useState(Date.now()),[room,setRoom]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[proposing,setProposing]=useState(false);
 const card=useRef<HTMLElement>(null);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{if(highlighted){card.current?.scrollIntoView({block:'center',behavior:'smooth'});card.current?.focus({preventScroll:true});}},[highlighted,call.id]);
 useEffect(()=>{setProposing(false);},[call.revision]);
 const start=Date.parse(call.startsAt),end=Date.parse(call.endsAt),remaining=Math.max(0,Math.ceil((start-now)/1000)),ended=now>=end+15*60000,creator=currentUserId===call.createdByUserId;
 const confirmed=call.confirmed??(call.ownResponse==='registered'&&call.otherResponse==='registered'),proposer=(call.proposedByUserId||call.createdByUserId)===currentUserId;
 const countdown=remaining>=86400?`${Math.floor(remaining/86400)} Tagen`:remaining>=3600?`${Math.floor(remaining/3600)}:${String(Math.floor(remaining%3600/60)).padStart(2,'0')}:${String(remaining%60).padStart(2,'0')} Std.`:`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')} Min.`;
 async function respond(action:string,details:Record<string,unknown>={}){setBusy(true);setError('');try{onUpdate(await portalRequest(`/networks/${encodeURIComponent(networkId)}/chat-video/${encodeURIComponent(call.id)}/response`,{token:getPortalSession()||'',body:{action,revision:call.revision||1,...details}}));setProposing(false);}catch(e){setError(e instanceof Error?e.message:'Rückmeldung fehlgeschlagen.');}finally{setBusy(false);}}
 async function propose(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=new FormData(e.currentTarget);try{await respond('propose',{startsAt:new Date(String(form.get('startsAt'))).toISOString(),durationMinutes:Number(form.get('durationMinutes'))});}catch{setError('Bitte Datum und Uhrzeit prüfen.');}}
 return <article ref={card} tabIndex={-1} className={`chatVideoCard${highlighted?' chatVideoCardHighlighted':''}`} aria-label={`Online-Meeting: ${call.title}`}><small>PRIVATER VIDEOCALL · {confirmed?'TERMIN BESTÄTIGT':'TERMINABSTIMMUNG'}</small><h3>{call.title}</h3><p className="chatVideoTiming">{call.cancelled?'Termin abgesagt':ended?'Online-Meeting beendet':!confirmed?'Ihr Terminvorschlag':remaining>0?`Online-Meeting startet in ${countdown}`:'Ihr Online-Meeting kann starten.'}</p>
  <time dateTime={call.startsAt}>{new Date(call.startsAt).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})} – {new Date(call.endsAt).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}</time>
  {!call.cancelled&&!ended&&<><p>{confirmed?'Termin akzeptiert. Sie beide haben zugesagt.':call.ownResponse==='declined'?'Sie haben diesen Vorschlag abgelehnt. Schlagen Sie einen anderen Termin vor.':call.otherResponse==='declined'?'Ihr Gegenüber hat den Vorschlag abgelehnt. Vereinbaren Sie einen anderen Termin.':proposer?'Ihr Vorschlag wartet auf die Bestätigung Ihres Gegenübers.':'Bitte bestätigen Sie den Vorschlag oder schlagen Sie einen anderen Termin vor.'}</p><div className="chatVideoActions">
   {!proposer&&call.ownResponse!=='registered'&&<button type="button" disabled={busy} onClick={()=>void respond('accept')}>Termin bestätigen</button>}
   <button type="button" className="networkPrimary" disabled={busy||!confirmed||call.ownResponse!=='registered'||now<start-15*60000} onClick={()=>setRoom(true)}>Meeting öffnen</button>
   <button type="button" disabled={busy} aria-expanded={proposing} onClick={()=>setProposing(!proposing)}>Anderen Termin vorschlagen</button>
   {creator&&<button type="button" disabled={busy} onClick={()=>void respond('cancel')}>Termin absagen</button>}
   {!proposer&&!creator&&call.ownResponse!=='declined'&&<button type="button" disabled={busy} onClick={()=>void respond('decline')}>Ablehnen</button>}
  </div>{now<start-15*60000&&<p><small>Der Videoraum öffnet nach beiderseitiger Bestätigung 15 Minuten vor Beginn.</small></p>}
  {proposing&&<form className="chatVideoCounterproposal" onSubmit={propose}><h4>Anderen Termin vorschlagen</h4><label>Datum und Uhrzeit (Ihre Ortszeit)<input type="datetime-local" name="startsAt" required disabled={busy}/></label><label>Dauer<select name="durationMinutes" defaultValue={String(Math.round((end-start)/60000))} disabled={busy}>{[15,30,45,60,90,120,240].map(v=><option key={v} value={v}>{v} Minuten</option>)}</select></label><p>Ihre Zusage gilt für den neuen Vorschlag. Die andere Person muss diesen Termin erneut bestätigen.</p><button className="networkPrimary" type="submit" disabled={busy}>{busy?'Wird übermittelt …':'Gegenvorschlag senden'}</button><button type="button" disabled={busy} onClick={()=>setProposing(false)}>Abbrechen</button></form>}</>}
  {error&&<p className="chatVideoError" role="alert">{error}</p>}
  {room&&confirmed&&!call.cancelled&&<VideoMeeting networkId={networkId} eventId={call.id} title={call.title} people={people} onClose={()=>setRoom(false)}/>}
 </article>;
}
