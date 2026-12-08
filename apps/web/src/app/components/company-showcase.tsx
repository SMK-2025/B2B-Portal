"use client";
import {useEffect,useState,type CSSProperties} from 'react';
import {portalApiUrl} from '../lib/portal-api';
import './company-showcase.css';
type Company={key:string;name:string;websiteUrl:string|null;logoPath:string|null};
export function CompanyShowcase(){
 const [companies,setCompanies]=useState<Company[]>([]),[paused,setPaused]=useState(false);
 useEffect(()=>{
  if(!portalApiUrl)return;let mounted=true;let controller:AbortController|undefined;
  const load=async()=>{if(document.visibilityState!=='visible')return;controller?.abort();controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),6000);
   try{const response=await fetch(`${portalApiUrl}/api/public/companies`,{cache:'no-store',credentials:'omit',signal:controller.signal});if(!response.ok){if(mounted)setCompanies([]);return;}const body=await response.json();if(mounted)setCompanies(Array.isArray(body.companies)?body.companies.filter((c:Company)=>typeof c.name==='string'&&/^[a-f0-9]{32}$/.test(c.key)):[]);}catch{if(mounted)setCompanies([]);}finally{clearTimeout(timeout);}
  };
  void load();const timer=setInterval(()=>void load(),60_000);document.addEventListener('visibilitychange',load);
  return()=>{mounted=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',load);};
 },[]);
 if(!companies.length)return null;
 const repeats=Math.max(1,Math.ceil(10/companies.length)),cards=Array.from({length:repeats},()=>companies).flat();
 const card=(company:Company,duplicate:boolean,index:number)=>{
  const body=<>{company.logoPath&&<img src={`${portalApiUrl}${company.logoPath}`} alt="" width={160} height={64} loading="lazy" decoding="async" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>}<span>{company.name}</span></>;
  return company.websiteUrl?<a className="companyShowcaseCard" key={`${company.key}-${index}`} href={company.websiteUrl} target="_blank" rel="noopener noreferrer" tabIndex={duplicate?-1:undefined} aria-label={`${company.name} – Unternehmenshomepage öffnen`}>{body}</a>:<div className="companyShowcaseCard" key={`${company.key}-${index}`}>{body}</div>;
 };
 return <section className={`companyShowcase${paused?' is-paused':''}`} aria-labelledby="company-showcase-title">
  <div className="companyShowcaseHeading"><div><p>Unternehmen auf unserer Plattform</p><h2 id="company-showcase-title">Hier sind Unternehmen bereits dabei.</h2></div><button type="button" onClick={()=>setPaused(v=>!v)} aria-pressed={paused}>{paused?'Laufband fortsetzen':'Laufband pausieren'}</button></div>
  <div className="companyShowcaseViewport" tabIndex={0} aria-label="Unternehmenslogos und Links. Beim Fokussieren pausiert das Laufband.">
   <div className="companyShowcaseTrack" style={{'--company-duration':`${Math.max(35,cards.length*4)}s`} as CSSProperties}>
    <div className="companyShowcaseGroup">{cards.map((c,i)=>card(c,i>=companies.length,i))}</div>
    <div className="companyShowcaseGroup" aria-hidden="true">{cards.map((c,i)=>card(c,true,i))}</div>
   </div>
  </div>
 </section>;
}
