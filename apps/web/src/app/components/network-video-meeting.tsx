"use client";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {getPortalSession,portalRequest} from "../lib/portal-api";
import {NetworkVideoClient,type VideoSnapshot,type VideoTrack} from "../lib/network-video-client";
import "./network-video-meeting.css";

const empty:VideoSnapshot={connected:false,peerId:"",role:"participant",peers:[],tracks:[],active:[],microphoneBlocked:false,error:""};
function Media({track,onBlocked}:{track:VideoTrack;onBlocked:()=>void}){
 const element=useRef<HTMLMediaElement|null>(null);
 useEffect(()=>{
  const media=element.current;if(!media)return;media.srcObject=track.stream;
  void media.play().catch(()=>{if(!track.local)onBlocked();});
  return ()=>{media.pause();media.srcObject=null;};
 },[track.stream,onBlocked,track.local]);
 return track.kind==="video"?<video autoPlay playsInline muted={track.local} ref={node=>{element.current=node;}}/>:
  <audio autoPlay ref={node=>{element.current=node;}}/>;
}
export function NetworkVideoMeeting({networkId,eventId,title,people,onClose}:{networkId:string;eventId:string;title:string;
 people:Array<{userId:string;name:string}>;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),client=useRef<NetworkVideoClient|null>(null),mounted=useRef(true);
 const [view,setView]=useState<VideoSnapshot>(empty),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[audioBlocked,setAudioBlocked]=useState(false);
 const heading=useId();
 const blockedAudio=useCallback(()=>setAudioBlocked(true),[]);
 useEffect(()=>{mounted.current=true;dialog.current?.showModal();return()=>{mounted.current=false;client.current?.close();};},[]);
 const name=(peerId:string)=>peerId===view.peerId?"Du":people.find(p=>p.userId===view.peers.find(peer=>peer.id===peerId)?.userId)?.name||"Netzwerkmitglied";
 async function join(){
  setBusy(true);setNotice("");client.current?.close();
  const current=new NetworkVideoClient(async()=>{
   const token=getPortalSession();if(!token)throw Error("Bitte erneut im Portal anmelden.");
   return portalRequest(`/networks/${encodeURIComponent(networkId)}/events/${encodeURIComponent(eventId)}/meeting/access`,{method:"POST",token});
  },next=>{if(mounted.current)setView(next);});
  client.current=current;
  try{await current.start(networkId,eventId);}catch(error){if(mounted.current)setNotice(error instanceof Error?error.message:"Der Videoraum konnte nicht geöffnet werden.");current.close();}
  finally{if(mounted.current)setBusy(false);}
 }
 async function action(run:()=>Promise<unknown>){if(busy)return;setBusy(true);setNotice("");try{await run();}catch(error){setNotice(error instanceof Error?error.message:"Die Aktion ist fehlgeschlagen.");}finally{if(mounted.current)setBusy(false);}}
 function leave(){client.current?.close();onClose();}
 const videos=view.tracks.filter(t=>t.kind==="video"),audios=view.tracks.filter(t=>t.kind==="audio"&&!t.local);
 return <dialog className="networkVideoDialog" ref={dialog} aria-labelledby={heading} onCancel={event=>{event.preventDefault();leave();}}>
  <header className="networkVideoHeader"><div><span>INTERNES ONLINE-MEETING</span><h2 id={heading}>{title}</h2><p>{view.connected?`${view.peers.length} ${view.peers.length===1?"Person":"Personen"} im Raum`:"Nur für angemeldete Mitglieder dieses Netzwerks."}</p></div>
   <button type="button" className="networkVideoClose" onClick={leave} aria-label="Videoraum verlassen und schließen">×</button></header>
  <div className="networkVideoBody">
   {!view.connected?<section className="networkVideoWelcome"><span aria-hidden="true">◉</span><h3>Persönlich ins Gespräch kommen.</h3>
    <p>Du trittst zunächst ohne Kamera und Mikrofon bei. Beides kannst du anschließend selbst einschalten. Eine Aufzeichnung findet nicht statt.</p>
    <button type="button" className="networkPrimary" onClick={()=>void join()} disabled={busy}>{busy?"Verbindung wird hergestellt …":"Videoraum beitreten"}</button></section>:
    <><div className="networkVideoGrid">
     {videos.map(track=><figure key={track.id} className={track.source==="screen"?"networkVideoScreen":""}>
      <Media track={track} onBlocked={blockedAudio}/><figcaption>{name(track.peerId)}{track.source==="screen"?" · Bildschirm":""}{track.local?" · Vorschau":""}</figcaption></figure>)}
     {view.peers.filter(peer=>!videos.some(track=>track.peerId===peer.id&&track.source==="camera")).map(peer=><div className="networkVideoPlaceholder" key={peer.id}><span aria-hidden="true">{name(peer.id).slice(0,1).toUpperCase()}</span><strong>{name(peer.id)}</strong><small>Kamera ausgeschaltet</small></div>)}
    </div>
    <aside className="networkVideoPeople" aria-label="Teilnehmer"><h3>Im Gespräch</h3>{view.peers.map(peer=><div key={peer.id}><span>{name(peer.id)}{peer.role==="host"?<small> · Veranstalter</small>:null}</span>
     {view.role==="host"&&peer.id!==view.peerId?<details><summary>Mikrofon</summary><button type="button" disabled={busy} onClick={()=>void action(()=>client.current!.mute(peer.id,true))}>Stummschalten</button><button type="button" disabled={busy} onClick={()=>void action(()=>client.current!.mute(peer.id,false))}>Freigeben</button></details>:null}</div>)}</aside>
    {audios.map(track=><Media key={track.id} track={track} onBlocked={blockedAudio}/>)}
    </>}
  </div>
  {(notice||view.error)&&<p className="networkVideoNotice" role="alert">{notice||view.error}</p>}
  {view.microphoneBlocked&&view.connected&&<p className="networkVideoNotice" role="status">Dein Mikrofon wurde vom Veranstalter stummgeschaltet.</p>}
  {audioBlocked&&view.connected&&<button type="button" className="networkVideoAudio" onClick={()=>{void Promise.all([...dialog.current!.querySelectorAll("audio,video")].map(media=>(media as HTMLMediaElement).play())).then(()=>setAudioBlocked(false)).catch(()=>setNotice("Bitte die Tonwiedergabe im Browser erlauben."));}}>Tonwiedergabe aktivieren</button>}
  <footer className="networkVideoControls">
   {view.connected&&<><button type="button" disabled={busy||view.microphoneBlocked} aria-pressed={view.active.includes("microphone")} onClick={()=>void action(()=>client.current!.toggle("microphone"))}>{view.active.includes("microphone")?"Mikrofon aus":"Mikrofon ein"}</button>
    <button type="button" disabled={busy} aria-pressed={view.active.includes("camera")} onClick={()=>void action(()=>client.current!.toggle("camera"))}>{view.active.includes("camera")?"Kamera aus":"Kamera ein"}</button>
    <button type="button" disabled={busy} aria-pressed={view.active.includes("screen")} onClick={()=>void action(()=>client.current!.toggle("screen"))}>{view.active.includes("screen")?"Freigabe beenden":"Bildschirm teilen"}</button></>}
   <button type="button" className="networkVideoLeave" onClick={leave}>Verlassen</button>
  </footer>
 </dialog>;
}
