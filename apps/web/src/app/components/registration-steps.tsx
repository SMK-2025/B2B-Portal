"use client";
import {useEffect} from 'react';
import {trackUsage,usageAllowed} from '../lib/usage-tracking';
import "./registration-steps.css";
export function RegistrationSteps({step,invited=false}:{step:number;invited?:boolean}){
 const current=Math.max(1,Math.min(3,step));
 useEffect(()=>{let sent=false;const record=()=>{if(!sent&&usageAllowed()){sent=true;trackUsage('registration_step_'+current);}};record();window.addEventListener('consent-updated',record);return()=>window.removeEventListener('consent-updated',record);},[current]);
 const labels=invited?["Einladung","Zugang","Abschluss"]:["Unternehmen & Zugang","Netzwerke & Preis","Buchung"];
 return <nav className="registrationSteps" aria-label="Registrierung in drei Schritten"><ol>{labels.map((label,index)=><li key={label} aria-current={index+1===current?"step":undefined} className={index+1<current?"completed":""}><span aria-hidden="true">{index+1<current?"✓":index+1}</span><b>{label}</b></li>)}</ol></nav>;
}
