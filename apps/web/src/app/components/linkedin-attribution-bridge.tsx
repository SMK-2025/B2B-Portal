"use client";
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {captureLinkedIn,linkedInAllowed,revokeLinkedIn} from '../lib/linkedin-attribution';
export function LinkedInAttributionBridge(){const path=usePathname();useEffect(()=>{
 const sync=()=>{if(!linkedInAllowed())revokeLinkedIn();else void captureLinkedIn().catch(()=>{});};
 sync();window.addEventListener('consent-updated',sync);window.addEventListener('storage',sync);
 return()=>{window.removeEventListener('consent-updated',sync);window.removeEventListener('storage',sync);};
 },[path]);return null;}
