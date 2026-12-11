"use client";
import {useEffect} from 'react';import {usePathname} from 'next/navigation';
import {usagePage} from '../lib/usage-contract';
import {flushUsage,revokeUsage,trackUsage,usageAllowed} from '../lib/usage-tracking';
import {trackWebsiteInteraction} from './marketing-analytics';
export function UsageTrackingBridge(){const path=usePathname();useEffect(()=>{
 const page=usagePage(path);if(!page)return;let recorded=false,lastActive=Date.now(),searchTimer:ReturnType<typeof setTimeout>,lastSearch=0;const depths=new Set<number>();
 const track=(action:string,target='')=>{trackUsage(action,target);if(!page.startsWith('portal_'))trackWebsiteInteraction(action,target);};
 const sync=()=>{if(!usageAllowed()){revokeUsage();recorded=false;return;}if(!recorded){recorded=true;trackUsage('page_view');void flushUsage();}};
 const click=(e:MouseEvent)=>{lastActive=Date.now();const el=e.target instanceof Element?e.target:null,a=el?.closest('a[href]');if(!a)return;try{const u=new URL((a as HTMLAnchorElement).href,location.origin);if(u.origin!==location.origin){if(page.startsWith('portal_'))return;track('outbound_click');}else{const target=usagePage(u.pathname);if(target?.startsWith('city:'))track('city_select',target);else if(target==='registration')track('registration_click','registration');else if(target==='login')track('login_click','login');else if(target==='features')track('features_click','features');else if(target==='own_portal')track('own_portal_click','own_portal');}void flushUsage();}catch{}};
 const scroll=()=>{lastActive=Date.now();if(page.startsWith('portal_'))return;const h=document.documentElement.scrollHeight-innerHeight;if(h<100)return;const progress=(scrollY/h)*100;for(const n of [25,50,75,100])if(progress>=n&&!depths.has(n)){depths.add(n);track('scroll_'+n);}};
 const input=(e:Event)=>{lastActive=Date.now();const target=e.target;if(!(target instanceof HTMLInputElement)||target.type!=='search'&&!target.hasAttribute('data-usage-search'))return;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(Date.now()-lastSearch<3000)return;lastSearch=Date.now();track(page==='cities'||page==='home'?'city_search':'member_search');},700);};
 const outcome=(e:Event)=>{const a=(e as CustomEvent).detail;if(typeof a==='string')trackUsage(a==='message_sent'&&page==='portal_board'?'comment_sent':a);};
 const hide=()=>{if(document.visibilityState==='hidden')void flushUsage();};
 const timer=setInterval(()=>{if(document.visibilityState==='visible'&&document.hasFocus()&&Date.now()-lastActive<60000)trackUsage('engagement','',30);void flushUsage();},30000);
 sync();window.addEventListener('consent-updated',sync);window.addEventListener('storage',sync);window.addEventListener('un-usage-action',outcome);document.addEventListener('click',click,true);document.addEventListener('input',input,true);window.addEventListener('scroll',scroll,{passive:true});document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',hide);
 return()=>{clearInterval(timer);clearTimeout(searchTimer);void flushUsage();window.removeEventListener('consent-updated',sync);window.removeEventListener('storage',sync);window.removeEventListener('un-usage-action',outcome);document.removeEventListener('click',click,true);document.removeEventListener('input',input,true);window.removeEventListener('scroll',scroll);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',hide);};
 },[path]);return null;}
