import {CONSENT_KEY,parseConsent,publicAnalyticsPath} from './analytics-consent';
import {portalRequest} from './portal-api';
export const LINKEDIN_CONSENT='2026-12-11-linkedin-v1';
export const LINKEDIN_KEY='un-linkedin-attribution-v1';
export function linkedInClick(search:string){const value=new URLSearchParams(search).get('li_fat_id');return value&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)?value:null;}
export function linkedInAllowed(){try{const raw=localStorage.getItem(CONSENT_KEY),saved=JSON.parse(raw||'null');return Boolean(parseConsent(raw)&&saved.linkedIn===true&&saved.linkedInVersion===LINKEDIN_CONSENT);}catch{return false;}}
export function authorizedLinkedInToken(){try{if(!linkedInAllowed())return undefined;const saved=JSON.parse(localStorage.getItem(LINKEDIN_KEY)||'null');return /^[a-f0-9]{64}$/.test(saved?.token)&&Number.isFinite(saved?.createdAt)&&Date.now()>=saved.createdAt&&Date.now()-saved.createdAt<30*86400000?saved.token as string:undefined;}catch{return undefined;}}
let inFlight:Promise<void>|null=null;
export function captureLinkedIn(){if(!inFlight)inFlight=capture().finally(()=>{inFlight=null;});return inFlight;}
async function capture(){
 if(!linkedInAllowed()||!publicAnalyticsPath(location.pathname)||authorizedLinkedInToken())return;
 const clickId=linkedInClick(location.search);if(!clickId)return;
 const response=await portalRequest<{token:string|null}>('/marketing/linkedin/visit',{body:{clickId,consent:LINKEDIN_CONSENT}});
 if(!response.token)return;
 if(linkedInAllowed()){try{localStorage.setItem(LINKEDIN_KEY,JSON.stringify({token:response.token,createdAt:Date.now()}));return;}catch{}}
 void portalRequest('/marketing/linkedin/revoke',{body:{token:response.token}}).catch(()=>{});
}
export function revokeLinkedIn(){let token;try{token=JSON.parse(localStorage.getItem(LINKEDIN_KEY)||'null')?.token;localStorage.removeItem(LINKEDIN_KEY);}catch{}if(typeof token==='string')void portalRequest('/marketing/linkedin/revoke',{body:{token}}).catch(()=>{});}
