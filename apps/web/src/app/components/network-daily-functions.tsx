"use client";
import {useId} from 'react';
import Link from 'next/link';
import {marketingHref} from '../lib/marketing-pages';
import './network-daily-functions.css';

const tools = [
  ['company','Unternehmensseite'],
  ['search','Mitgliedersuche'],
  ['chat','Mitglieder-Chat'],
  ['video','Videocalls & Bildschirmfreigabe'],
  ['connect','Empfehlungen'],
  ['offer','Angebote & Gesuche'],
  ['calendar','Veranstaltungen & Online-Meetings'],
  ['board','Schwarzes Brett & Netzwerk-Puls'],
] as const;
function FunctionIcon({kind}:{kind:string}) {
  const paths:Record<string,string> = {
    search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    chat:'M4 4h16v12H9l-5 4V4M8 8h8M8 12h5',
    connect:'M9 15l6-6M8 17l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 7l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
    company:'M4 21V3h16v18M8 7h2m4 0h2M8 11h2m4 0h2M8 15h2m4 0h2M10 21v-3h4v3',
    video:'M3 6h12v12H3zM15 10l6-4v12l-6-4',
    offer:'M3 4h18v16H3zM7 8h10M7 12h10M7 16h6',
    calendar:'M4 5h16v16H4zM8 2v6M16 2v6M4 10h16M8 14h2m4 0h2M8 17h2',
    board:'M3 3h18v15H3zM8 22l4-4 4 4M7 7h10M7 11h5',
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/></svg>;
}
export function NetworkDailyFunctions({city,prefix=''}:{city?:string;prefix?:string}) {
  const id=useId();
  return <section className="cm-section networkDailyFunctions" aria-labelledby={`${id}-title`}>
    <div className="ndf-inner">
      <header className="ndf-heading">
        <p className="cm-eyebrow">Für Ihr Business gebaut</p>
        <h2 id={`${id}-title`}>Ohne Umwege <em>ans Ziel.</em></h2>
      </header>
      <ul className="ndf-functions">{tools.map(([icon,title])=><li key={icon} className={`ndf-function ndf-function-${icon}`}><span className="ndf-tool-icon"><FunctionIcon kind={icon}/></span><h3>{title}</h3></li>)}</ul>
      <footer className="ndf-footer"><Link className="cm-button" href={(city?'#mitgliedschaft':'#netzwerke') as never}>{city?'Mitglied werden':'Stadtnetzwerk auswählen'}</Link><Link className="ndf-details" href={marketingHref(prefix,'funktionen') as never}>Funktionen im Detail</Link></footer>
    </div>
  </section>;
}
