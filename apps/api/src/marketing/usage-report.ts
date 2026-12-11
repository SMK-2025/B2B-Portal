import type {PortalStore} from '../core/portal.store';
import {campaignOverview} from './marketing-report';
export function usageReport(data:{sessions:any[];events:any[]},store:PortalStore,paid:string[]|null,days:number){
 const {sessions,events}=data,ids=(action:string)=>new Set(events.filter(e=>e.action===action).map(e=>e.session_id));
 function table(key:'page'|'action'|'target',area?:string,pageViewsOnly=false){const map=new Map<string,{key:string;count:number;sessions:Set<string>}>();for(const e of events){if(area&&e.area!==area||!e[key]||pageViewsOnly&&e.action!=='page_view')continue;const row=map.get(e[key])||{key:e[key],count:0,sessions:new Set<string>()};row.count+=Number(e.count);row.sessions.add(e.session_id);map.set(e[key],row);}return [...map.values()].map(v=>({...v,sessions:v.sessions.size})).sort((a,b)=>b.count-a.count).slice(0,30);}
 const summarize=(field:string)=>[...new Set(sessions.map(s=>s[field]))].map(key=>({key,sessions:sessions.filter(s=>s[field]===key).length,registrations:sessions.filter(s=>s[field]===key&&s.user_id&&store.users.has(s.user_id)).length})).sort((a,b)=>b.sessions-a.sessions);
 const registered=new Set(sessions.filter(s=>s.user_id&&store.users.has(s.user_id)).map(s=>s.user_id));
 const cohorts=sessions.map(s=>({id:s.id,campaign:s.source,source:s.source,medium:s.medium,creative:'',created_at:s.created_at,user_id:s.user_id}));
 const outcomes=campaignOverview(cohorts,[],store,paid).groups;
 const step1=ids('registration_step_1'),step2=ids('registration_step_2'),step3=ids('registration_step_3');
 const oldEnough=(id:string)=>{const s=sessions.find(s=>s.id===id);const times=events.filter(e=>e.session_id===id).map(e=>Date.parse(e.last_at));return s&&Date.now()-Math.max(Date.parse(s.created_at),...times)>30*60000;};
 return {days,measuredSessions:sessions.length,websiteSessions:new Set(events.filter(e=>e.area==='website').map(e=>e.session_id)).size,portalSessions:new Set(events.filter(e=>e.area==='portal').map(e=>e.session_id)).size,
 pageViews:events.filter(e=>e.action==='page_view'&&e.area==='website').reduce((n,e)=>n+Number(e.count),0),engagedSeconds:events.filter(e=>e.action==='engagement').reduce((n,e)=>n+Number(e.seconds),0),registered:registered.size,
 sources:summarize('source'),devices:summarize('device'),landingPages:summarize('landing'),pages:table('page','website',true),interactions:table('action','website').filter(e=>e.key!=='page_view'&&e.key!=='engagement'),portal:table('action','portal'),portalPages:table('page','portal',true),cityInterest:table('target').filter(e=>e.key.startsWith('city:')),outcomes,
 registration:{step1:step1.size,step2:step2.size,step3:step3.size,submitted:ids('registration_submitted').size,errors:ids('form_error').size,dropAfterStep1:[...step1].filter(id=>!step2.has(id)&&!ids('registration_submitted').has(id)&&!sessions.find(s=>s.id===id)?.user_id&&oldEnough(id)).length,dropAfterStep2:[...step2].filter(id=>!ids('registration_submitted').has(id)&&!sessions.find(s=>s.id===id)?.user_id&&oldEnough(id)).length},
 external:{ga4:'configured_public_only',searchConsole:'domain_verified',linkedin:'not_connected',demographics:'not_available'},
 };
}
