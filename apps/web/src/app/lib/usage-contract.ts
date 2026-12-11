import contract from '../../../../api/src/marketing/usage-events.json';
import {CITY_NETWORKS} from './city-networks';
export const USAGE_VERSION=contract.version;
export function usagePage(path:string):string|null{
 if(/^\/(api|entwurf|uebergabe|zugang|team-einladung)/i.test(path)||path.startsWith('/portal/admin'))return null;
 const city=CITY_NETWORKS.find(c=>c.route.toLowerCase()===path.toLowerCase());if(city)return 'city:'+city.key;
 if(path.startsWith('/portal/')){const suffix=path.split('/').at(-1);return ({mitglieder:'portal_members',kommunikation:'portal_chat',chat:'portal_chat',veranstaltungen:'portal_events',themen:'portal_board','schwarzes-brett':'portal_board',konto:'portal_account',buchen:'portal_account',empfehlungen:'portal_recommendations',profil:'portal_company'} as Record<string,string>)[suffix||'']||(/\/unternehmen\/|\/dienstleister\//.test(path)?'portal_company':'portal_home');}
 return ({'/':'home','/netzwerke':'cities','/funktionen':'features','/vorteile':'benefits','/fuer-wen':'audience','/so-funktionierts':'how_it_works','/fragen':'faq','/eigenes-portal':'own_portal','/sicherheit':'security','/registrieren':'registration','/anmelden':'login','/email-bestaetigen':'verification','/passwort-vergessen':'password','/passwort-zuruecksetzen':'password'} as Record<string,string>)[path]||(/^\/(datenschutz|cookies|agb|impressum|barrierefreiheit)/.test(path)?'legal':null);
}
export function usageSource(search:string,referrer:string,origin:string){
 const p=new URLSearchParams(search);const src=(p.get('utm_source')||'').toLowerCase(),medium=(p.get('utm_medium')||'').toLowerCase();
 if(contract.sources.includes(src))return {source:src,medium:contract.media.includes(medium)?medium:'other'};
 if(p.has('ml'))return {source:'email',medium:'email'};
 try{const u=new URL(referrer);if(u.origin===origin)return {source:'direct',medium:'direct'};const h=u.hostname.replace(/^www\./,'');if(h==='linkedin.com'||h.endsWith('.linkedin.com'))return {source:'linkedin',medium:'social'};if(/(^|\.)google\.(com|de|at|ch|co\.uk|fr|nl|it|es)$/.test(h))return {source:'google',medium:'organic'};if(h==='bing.com'||h.endsWith('.bing.com'))return {source:'bing',medium:'organic'};if(h==='facebook.com'||h.endsWith('.facebook.com'))return {source:'facebook',medium:'social'};if(h==='instagram.com'||h.endsWith('.instagram.com'))return {source:'instagram',medium:'social'};return {source:'other',medium:'referral'};}catch{return {source:'direct',medium:'direct'};}
}
/** Classifies only successful operations. No bodies, private IDs, message text or search terms leave this function. */
export function usageOutcome(path:string,method:string,body:unknown){
 if(method!=='POST')return null;
 if(path==='/networks/participation/request'||path==='/auth/register')return 'registration_submitted';
 if(path==='/organizations')return 'booking_submitted';
 if(/^\/payments\/orders\/[^/]+\/sepa-checkout$/.test(path))return 'sepa_handoff';
 if(/^\/networks\/[^/]+\/chat-video$/.test(path))return 'video_planned';
 if(/^\/networks\/[^/]+\/events\/[^/]+\/meeting\/access$/.test(path))return 'video_joined';
 if(/^\/networks\/[^/]+\/events\/[^/]+\/attendance\/self$/.test(path))return 'event_registered';
 if(/^\/networks\/[^/]+\/profile$/.test(path))return 'profile_saved';
 if(/^\/networks\/[^/]+\/content\/[^/]+\/recommendations$/.test(path))return 'recommendation_sent';
 if(/^\/networks\/[^/]+\/content\/[^/]+\/replies$/.test(path)){const kind=(body as {kind?:unknown})?.kind;return kind==='reaction'?'reaction_sent':kind==='message'?'message_sent':'comment_sent';}
 if(/^\/networks\/[^/]+\/content\/[^/]+\/reactions$/.test(path))return 'reaction_sent';
 if(/^\/networks\/[^/]+\/content$/.test(path)){const type=(body as {type?:unknown})?.type;return type==='event'?'event_created':type==='announcement'?'board_posted':null;}
 return null;
}
