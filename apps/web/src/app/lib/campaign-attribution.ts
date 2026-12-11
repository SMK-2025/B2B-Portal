import {CONSENT_KEY,parseConsent,publicAnalyticsPath} from './analytics-consent';
import {portalRequest} from './portal-api';
export const CAMPAIGN_CONSENT='2026-12-11-campaign-v1';
export const CAMPAIGN_KEY='un-campaign-attribution-v1';
const code=(s:string|null)=>s&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(s)?s:null;
export function campaignParameters(search:string){const p=new URLSearchParams(search);const campaign=code(p.get('utm_campaign')),source=code(p.get('utm_source')),medium=code(p.get('utm_medium')),creative=p.has('utm_content')?code(p.get('utm_content')):'';return campaign&&source&&medium&&creative!==null?{campaign,source,medium,creative}:null;}
export function campaignAllowed(){try{const raw=localStorage.getItem(CONSENT_KEY),choice=parseConsent(raw),extra=JSON.parse(raw||'null');return Boolean(choice&&extra.campaigns===true&&extra.campaignVersion===CAMPAIGN_CONSENT);}catch{return false;}}
export function authorizedCampaignToken(){try{if(!campaignAllowed())return undefined;const saved=JSON.parse(localStorage.getItem(CAMPAIGN_KEY)||'null');return /^[a-f0-9]{64}$/.test(saved?.token)&&Number.isFinite(saved?.createdAt)&&Date.now()>=saved.createdAt&&Date.now()-saved.createdAt<30*86400000?saved.token as string:undefined;}catch{return undefined;}}
let captureInFlight:Promise<void>|null=null;
export function captureCampaign(){if(!captureInFlight)captureInFlight=capture().finally(()=>{captureInFlight=null;});return captureInFlight;}
async function capture(){
 if(!campaignAllowed()||!publicAnalyticsPath(location.pathname)||authorizedCampaignToken())return;
 const params=campaignParameters(location.search);if(!params)return;
 const result=await portalRequest<{token:string|null}>('/marketing/visit',{body:{...params,consent:CAMPAIGN_CONSENT}});
 if(result.token&&campaignAllowed())localStorage.setItem(CAMPAIGN_KEY,JSON.stringify({token:result.token,createdAt:Date.now()}));
 else if(result.token)void portalRequest('/marketing/revoke',{body:{token:result.token}}).catch(()=>{});
}
export function revokeCampaign(){let token;try{token=JSON.parse(localStorage.getItem(CAMPAIGN_KEY)||'null')?.token;localStorage.removeItem(CAMPAIGN_KEY);}catch{}if(typeof token==='string')void portalRequest('/marketing/revoke',{body:{token}}).catch(()=>{});}
