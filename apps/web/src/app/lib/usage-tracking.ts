import {CONSENT_KEY,parseConsent} from './analytics-consent';
import {USAGE_VERSION,usagePage,usageSource} from './usage-contract';
import {getPortalSession,portalApiUrl} from './portal-api';
const KEY='un-usage-session-v1';
type Saved={token:string;last:number};type EventRow={id:string;area:string;page:string;action:string;target:string;seconds:number};
let pending:Promise<string|undefined>|null=null,queue:EventRow[]=[];
export function usageAllowed(){try{const raw=localStorage.getItem(CONSENT_KEY);const c=JSON.parse(raw||'null');return Boolean(parseConsent(raw)&&c.usage===true&&c.usageVersion===USAGE_VERSION);}catch{return false;}}
export function authorizedUsageToken(){try{if(!usageAllowed())return undefined;const s=JSON.parse(sessionStorage.getItem(KEY)||'null');return /^[a-f0-9]{64}$/.test(s?.token)&&Date.now()>=s.last&&Date.now()-s.last<30*60000&&Date.now()>=s.created&&Date.now()-s.created<24*3600000?s.token as string:undefined;}catch{return undefined;}}
async function post(path:string,body:unknown,authenticated=true){if(!portalApiUrl)return null;try{const token=authenticated?getPortalSession():null;const r=await fetch(`${portalApiUrl}/api/marketing/usage/${path}`,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),keepalive:true,signal:AbortSignal.timeout(5000)});return r.ok?await r.json():null;}catch{return null;}}
async function session(){let token=authorizedUsageToken();if(token)return token;if(!usageAllowed())return;
 if(!pending)pending=(async()=>{const landing=usagePage(location.pathname);if(!landing)return;const value=await post('session',{consent:USAGE_VERSION,...usageSource(location.search,document.referrer,location.origin),device:innerWidth<768?'mobile':innerWidth<1100?'tablet':'desktop',landing});if(value?.token&&usageAllowed()){try{sessionStorage.setItem(KEY,JSON.stringify({token:value.token,last:Date.now(),created:Date.now()}));return value.token;}catch{void post('revoke',{token:value.token},false);return;}}if(value?.token)void post('revoke',{token:value.token},false);})().finally(()=>{pending=null;});return pending;
}
export function trackUsage(action:string,target='',seconds=0){
 if(!usageAllowed())return;const page=usagePage(location.pathname);if(!page)return;
 const area=page.startsWith('portal_')?'portal':['registration','login','verification','password'].includes(page)?'onboarding':'website';
 if(queue.length>=100)return;queue.push({id:crypto.randomUUID(),area,page,action,target,seconds});if(queue.length>=10)void flushUsage();
}
export async function flushUsage(){if(!usageAllowed()||!queue.length)return;const token=await session();if(!token||!usageAllowed()){queue=[];return;}try{const old=JSON.parse(sessionStorage.getItem(KEY)||'null');sessionStorage.setItem(KEY,JSON.stringify({token,last:Date.now(),created:old?.created||Date.now()}));}catch{queue=[];return;}const events=queue.splice(0,20);await post('events',{token,events});}
export function revokeUsage(){queue=[];let token;try{token=JSON.parse(sessionStorage.getItem(KEY)||'null')?.token;sessionStorage.removeItem(KEY);}catch{}if(token)void post('revoke',{token},false);}
