import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatVideoPlan,ChatVideoCard} from '../../apps/web/src/app/components/member-chat-video';
import {savePortalSession,portalRequest} from '../../apps/web/src/app/lib/portal-api';
import '../../apps/web/src/app/chat-header-layout.css';
import '../../apps/web/src/app/member-recommendations.css';
const actor=new URL(location.href).searchParams.get('member')==='bob'?'bob':'alice';
const people=[{userId:'alice',name:'Alice Testmitglied',company:'Testunternehmen A',role:'partner'},{userId:'bob',name:'Bob Testmitglied',company:'Testunternehmen B',role:'partner'}];
savePortalSession('synthetic-'+actor,false);
function Test(){const [view,setView]=useState<any>(null),[thread,setThread]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{const poll=()=>void portalRequest<any>('/test/view',{token:'synthetic-'+actor}).then(v=>{setView(v);if(v.chat)setThread(v.chat);}).catch(e=>setError(String(e)));poll();const t=setInterval(poll,1500);return()=>clearInterval(t);},[]);
 return <main className="networkPortal partnerChat" style={{fontFamily:'system-ui',padding:20,maxWidth:1100,margin:'auto','--network-accent':'#536bdb','--network-border':'#dfe3ee','--network-soft':'#f1f3fa'} as React.CSSProperties}><h1>Isolierter Portal-Videotest · {actor}</h1><p>Nur künstliche Mitglieder. Keine echte Datenbank, kein E-Mail-Versand.</p>{view&&<><ChatVideoPlan networkId={view.networkId} targetId={actor==='alice'?'bob':'alice'} people={people.filter(p=>p.userId!==actor)} canPlanTarget={()=>true} onUpdate={t=>setThread(t)}/>{thread?.videoCalls?.map((call:any)=><ChatVideoCard key={call.id} call={call} networkId={view.networkId} currentUserId={actor} people={people} onUpdate={t=>setThread(t)}/>)}<pre id="test-evidence">{JSON.stringify(view.evidence,null,2)}</pre></>}{error&&<p role="alert">{error}</p>}</main>;
}
createRoot(document.getElementById('root')!).render(<Test/>);
