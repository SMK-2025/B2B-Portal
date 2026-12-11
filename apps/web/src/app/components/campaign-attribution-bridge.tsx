"use client";
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {authorizedCampaignToken,campaignAllowed,captureCampaign,revokeCampaign} from '../lib/campaign-attribution';
import {portalRequest} from '../lib/portal-api';
export function CampaignAttributionBridge(){
 const path=usePathname();
 useEffect(()=>{
  let running=false;
  const record=async()=>{if(running)return;if(!campaignAllowed()){revokeCampaign();return;}running=true;try{await captureCampaign();const token=authorizedCampaignToken();if(token&&path==='/registrieren')await portalRequest('/marketing/registration-start',{body:{token}});}catch{}finally{running=false;}};
  void record();window.addEventListener('consent-updated',record);window.addEventListener('storage',record);return()=>{window.removeEventListener('consent-updated',record);window.removeEventListener('storage',record);};
 },[path]);return null;
}
