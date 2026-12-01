"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getPortalSession, portalRequest } from "../lib/portal-api";
import { useNetworkAccess } from "./network-shell";
import { NetworkThreadDialog } from "./network-exchange-workspace";
import "../network-notifications.css";

type Notice = {
  id:string; type?:string; readAt:string|null; createdAt:string;
  network?:{id:string;slug:string;name:string}; destination?:string;
  data:{title:string;contentId?:string;welcomeMembershipId?:string;partnerMembershipId?:string;creditMonths?:number;connectionId?:string;
    connection?:{id:string;status:string;peerId:string;peerName:string;membershipId?:string;canRespond:boolean;canChat:boolean};
    event?:{title:string;description:string;startsAt:string|null;endsAt:string|null;imageUrl:string|null};
  };
};

export function NetworkNotifications() {
  const router=useRouter(), access=useNetworkAccess();
  const [items,setItems]=useState<Notice[]>([]),[open,setOpen]=useState(false),[selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
  const acknowledged=useRef(new Set<string>());
  async function load(){
    if(!getPortalSession()||!access?.networkId)return;
    try{
      const rows=await portalRequest<Notice[]>('/networks/account/network-inbox',{token:getPortalSession()||''});
      setItems(rows.map(n=>acknowledged.current.has(n.id)?{...n,readAt:n.readAt||new Date().toISOString()}:n));
    }catch{setError('Hinweise konnten nicht aktualisiert werden. Bitte erneut versuchen.');}
  }
  useEffect(()=>{
    setOpen(false);void load();
    const refresh=()=>{void load();};
    window.addEventListener('network-connections-updated',refresh);
    window.addEventListener('network-notifications-updated',refresh);
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},20000);
    return ()=>{clearInterval(timer);window.removeEventListener('network-connections-updated',refresh);window.removeEventListener('network-notifications-updated',refresh);};
  },[access?.networkId]);
  async function markRead(rows:Notice[]){
    const groups=new Map<string,string[]>();
    for(const n of rows.filter(n=>!n.readAt)){const id=n.network?.id;if(id)groups.set(id,[...(groups.get(id)||[]),n.id]);}
    for(const [networkId,ids] of groups){
      await portalRequest(`/networks/${networkId}/notifications/read`,{token:getPortalSession()||'',body:{ids}});
      ids.forEach(id=>acknowledged.current.add(id));
      setItems(previous=>previous.map(n=>ids.includes(n.id)?{...n,readAt:n.readAt||new Date().toISOString()}:n));
    }
  }
  async function allRead(){
    setBusy(true);setError('');
    try{await markRead(items);setFeedback('Alle angezeigten Hinweise sind gelesen.');}catch{setError('Gelesen-Status konnte nicht vollständig gespeichert werden. Bitte erneut versuchen.');}finally{setBusy(false);}
  }
  async function openNotice(n:Notice, destination?:string){
    setError('');
    try{await markRead([n]);}catch{setError('Gelesen-Status konnte nicht gespeichert werden. Bitte erneut versuchen.');return;}
    if(n.data.connection?.canRespond&&!destination){setFeedback(`Anfrage von ${n.data.connection.peerName}: Bitte unten annehmen oder ablehnen.`);return;}
    if(destination){setOpen(false);router.push(destination as never);return;}
    if(n.data.creditMonths!==undefined){setOpen(false);router.push('/portal/konto');return;}
    if(n.data.contentId&&n.network?.id===access?.networkId&&!n.data.event&&!n.data.welcomeMembershipId&&!n.data.partnerMembershipId&&!n.destination?.includes('/kommunikation')){
      setSelected(n.data.contentId);setOpen(false);return;
    }
    if(n.destination){setOpen(false);router.push(n.destination as never);}
  }
  async function decide(n:Notice,status:'accepted'|'declined'){
    if(!n.network||!n.data.connection)return;
    setBusy(true);setError('');setFeedback('');
    try{
      await portalRequest(`/networks/${n.network.id}/connections/${n.data.connection.id}/decision`,{token:getPortalSession()||'',body:{status}});
      acknowledged.current.add(n.id);await load();
      window.dispatchEvent(new Event('network-connections-updated'));
      setFeedback(status==='accepted'?`Mit ${n.data.connection.peerName} vernetzt. Die Kontaktaktionen stehen direkt am Hinweis bereit.`:'Die Anfrage wurde abgelehnt.');
    }catch(e){setError(e instanceof Error?e.message:'Anfrage konnte nicht beantwortet werden.');}finally{setBusy(false);}
  }
  const unread=items.filter(n=>!n.readAt).length;
  return <>
    <button type="button" className="networkNewsTrigger" aria-label={`Benachrichtigungen${unread?`: ${unread} ungelesen`:''}`} aria-expanded={open} aria-controls="network-news-panel" title="Neuigkeiten und Vernetzungsanfragen" onClick={()=>{setOpen(!open);setFeedback('');setError('');void load();}}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
      {unread>0&&<span className="networkNotificationBadge">{unread}</span>}
    </button>
    {open&&<section id="network-news-panel" className="networkNotificationPanel networkActionableNews" aria-label="Benachrichtigungen">
      <header><div><h2>Neuigkeiten aus Ihren Netzwerken</h2><small>{unread?`${unread} ungelesen`:'Alles gelesen'}</small></div><button type="button" onClick={()=>setOpen(false)} aria-label="Benachrichtigungen schließen">×</button></header>
      <button type="button" className="newsMarkAll" disabled={busy||!unread} onClick={()=>void allRead()}>Alle als gelesen markieren</button>
      {error&&<p role="alert">{error}</p>}{feedback&&<p role="status">{feedback}</p>}
      {items.map(n=>{
        const c=n.data.connection,base=`/portal/netzwerk/${n.network?.slug}`;
        return <article key={n.id} className={`networkNewsItem newsActionCard ${n.readAt?'read':'unread'}`}>
          <button type="button" className="newsOpen" disabled={busy} onClick={()=>void openNotice(n)}>
            {n.data.event?.imageUrl&&<img src={n.data.event.imageUrl} alt=""/>}
            <span className="networkNewsCopy">
              {n.network&&n.network.id!==access?.networkId&&<small>{n.network.name}</small>}
              <span className="newsItemMeta"><small>{c?'VERNETZUNG':n.data.event?'VERANSTALTUNG':'NEUIGKEIT'}</small><small>{n.readAt?'Gelesen':'Ungelesen'}</small></span>
              <strong>{c?.status==='accepted'?`Mit ${c.peerName} vernetzt`:c?.status==='declined'?'Vernetzungsanfrage abgeschlossen':n.data.event?.title||n.data.title}</strong>
              {n.data.event&&<span>{n.data.event.description}</span>}
              <small>{new Date(n.data.event?.startsAt||n.createdAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'})}</small>
              {!c&&<span className="networkNewsCta">{n.data.event?'Veranstaltung ansehen':n.data.welcomeMembershipId||n.data.partnerMembershipId?'Unternehmensseite ansehen':n.destination?.includes('/kommunikation')?'Chat öffnen':n.data.contentId?'Beitrag öffnen':'Hinweis öffnen'}</span>}
            </span>
          </button>
          {c&&<div className="newsActions">
            {c.canRespond&&<><button type="button" className="newsPrimary" disabled={busy} onClick={()=>void decide(n,'accepted')}>Annehmen</button><button type="button" disabled={busy} onClick={()=>void decide(n,'declined')}>Ablehnen</button></>}
            {c.canChat&&<button type="button" className="newsPrimary" disabled={busy} onClick={()=>void openNotice(n,`${base}/kommunikation?partner=${encodeURIComponent(c.peerId)}`)}>Nachricht schreiben</button>}
            {c.membershipId&&<button type="button" disabled={busy} onClick={()=>void openNotice(n,`${base}/mitglieder?profil=${encodeURIComponent(c.membershipId!)}`)}>Unternehmensseite</button>}
          </div>}
        </article>;
      })}
      {!items.length&&<p>Noch keine neuen Hinweise.</p>}
    </section>}
    {selected&&<NetworkThreadDialog contentId={selected} onClose={()=>{setSelected(null);void load();}}/>}
  </>;
}
