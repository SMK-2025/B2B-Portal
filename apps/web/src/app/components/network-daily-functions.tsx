"use client";
import {useId, useState} from 'react';
import Link from 'next/link';
import {marketingHref} from '../lib/marketing-pages';
import './network-daily-functions.css';

const journeys = [
  {label:'Unternehmen entdecken', icon:'search', title:'Die richtige Leistung. Ein direkter Kontakt.', text:'Sie suchen Unterstützung für Ihr nächstes Vorhaben? Entdecken Sie Unternehmen und Leistungen in Ihrem Netzwerk. Auf der Unternehmensseite sehen Sie, wer dahintersteht und worüber sich ein Gespräch lohnt.'},
  {label:'Ins Gespräch kommen', icon:'chat', title:'Vom ersten Hallo zum persönlichen Austausch.', text:'Schreiben Sie dem passenden Mitglied direkt. Planen Sie einen Videocall, stimmen Sie den Termin miteinander ab und teilen Sie im Gespräch Ihren Bildschirm – ohne das Portal zu verlassen.'},
  {label:'Gemeinsam weiterkommen', icon:'connect', title:'Ein Kontakt hilft weiter. Ein Netzwerk noch mehr.', text:'Empfehlen Sie einen hilfreichen Kontakt, machen Sie auf Ihr Angebot aufmerksam oder laden Sie zu einer Veranstaltung ein. So bleibt Ihr Netzwerk auch zwischen persönlichen Treffen in Bewegung.'},
] as const;
const tools = [
  ['company','Ihr Unternehmen zeigen','Eine eigene Unternehmensseite mit Logo, persönlichem Foto, Leistungen, Angeboten und Gesuchen.'],
  ['search','Passende Unternehmen finden','Nach Unternehmen und Leistungen suchen und die Menschen dahinter kennenlernen.'],
  ['chat','Direkt miteinander schreiben','Im Mitglieder-Chat Fragen klären, Bilder teilen und konkrete Vorhaben besprechen.'],
  ['video','Videocalls & Bildschirm teilen','Jetzt sprechen oder einen Termin abstimmen. Persönlich, direkt und innerhalb des Portals.'],
  ['connect','Kontakte empfehlen','Anderen Mitgliedern mit einem passenden Kontakt weiterhelfen und Empfehlungen nachverfolgen.'],
  ['offer','Angebote & Gesuche teilen','Zeigen, was Ihr Unternehmen leistet – und sagen, wobei Sie Unterstützung suchen.'],
  ['calendar','Veranstaltungen organisieren','Vor Ort oder online zusammenkommen. Mit Anmeldung, Teilnehmerübersicht und Erinnerungen für Angemeldete.'],
  ['board','Im Netzwerk auf dem Laufenden bleiben','Beiträge am Schwarzen Brett entdecken, kommentieren und reagieren. Im Netzwerk-Puls sehen, was sich bewegt.'],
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
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/></svg>;
}
function Person({small=false}:{small?:boolean}) {
  return <span className={`ndf-person${small?' ndf-person-small':''}`} aria-hidden="true"><svg viewBox="0 0 80 80" fill="none"><circle cx="40" cy="29" r="13" fill="currentColor"/><path d="M14 78V67a26 26 0 0 1 52 0v11" fill="currentColor"/></svg></span>;
}
export function NetworkDailyFunctions({city,prefix=''}:{city?:string;prefix?:string}) {
  const [selected,setSelected]=useState(0);
  const id=useId();
  return <section className="cm-section networkDailyFunctions" aria-labelledby={`${id}-title`}>
    <header className="ndf-heading">
      <p className="cm-eyebrow">Ihr Netzwerk. Jeden Tag voller Möglichkeiten.</p>
      <h2 id={`${id}-title`}>Ein Kontakt ist erst der Anfang.<br/><em>Machen Sie mehr daraus.</em></h2>
      <p>{city?`Ihr Unternehmernetzwerk ${city} ist mehr als ein Ort zum Kennenlernen.`:'Gute Kontakte brauchen mehr als einen Eintrag in einer Liste.'} Unternehmen finden, miteinander sprechen, sich weiterempfehlen und gemeinsam etwas auf die Beine stellen. Alles an einem Ort. Dann, wenn es in Ihren Alltag passt.</p>
    </header>
    <div className="ndf-experience">
      <div className="ndf-journeys" role="tablist" aria-label="Möglichkeiten im Netzwerk entdecken" aria-orientation="vertical">
        {journeys.map((journey,index)=><button type="button" role="tab" key={journey.label} id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-selected={selected===index} tabIndex={selected===index?0:-1} onClick={()=>setSelected(index)} onKeyDown={event=>{
          if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
          event.preventDefault();
          const next=event.key==='Home'?0:event.key==='End'?journeys.length-1:(index+(['ArrowDown','ArrowRight'].includes(event.key)?1:journeys.length-1))%journeys.length;
          setSelected(next); document.getElementById(`${id}-tab-${next}`)?.focus();
        }}><span className="ndf-tab-icon"><FunctionIcon kind={journey.icon}/></span><span>{journey.label}</span><span className="ndf-tab-mark" aria-hidden="true">+</span></button>)}
        <p>So kann Ihr Netzwerkalltag aussehen.</p>
      </div>
      <div className="ndf-panels">
        {journeys.map((journey,index)=><div className="ndf-panel" key={journey.label} role="tabpanel" id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`} hidden={selected!==index} tabIndex={0}>
          <div className={`ndf-preview ndf-preview-${index}`} aria-label="Illustrative Portalvorschau, keine echten Mitgliederdaten">
            <div className="ndf-preview-bar"><span className="ndf-window-dots" aria-hidden="true">•••</span><span>{city?`Ihr Netzwerk in ${city}`:'Ihr Unternehmernetzwerk'}</span><span>Beispielansicht</span></div>
            {index===0?<div className="ndf-discover"><div className="ndf-mock-search"><FunctionIcon kind="search"/><span>Wen möchten Sie kennenlernen?</span></div><div className="ndf-company-preview"><Person/><div><span className="ndf-overline">Menschen hinter Unternehmen</span><strong>Hier beginnt Ihr nächster Kontakt.</strong><p>Leistungen kennenlernen. Gemeinsamkeiten entdecken.</p><span className="ndf-preview-pill">Unternehmensseite entdecken</span></div></div><div className="ndf-keywords"><span>Unternehmen</span><span>Leistungen</span><span>Angebote & Gesuche</span></div></div>
            :index===1?<div className="ndf-conversation"><div className="ndf-message"><Person small/><p>Guten Tag! Ihre Leistung passt zu unserem Vorhaben.</p></div><div className="ndf-message ndf-message-reply"><p>Lassen Sie uns darüber sprechen. Passt Ihnen ein Videocall?</p></div><div className="ndf-call"><span className="ndf-call-icon"><FunctionIcon kind="video"/></span><div><strong>Persönlich ins Gespräch kommen</strong><span>Termin abstimmen · Bildschirm teilen</span></div><span className="ndf-call-person"><Person small/></span></div></div>
            :<div className="ndf-together"><div className="ndf-recommendation"><span className="ndf-call-icon"><FunctionIcon kind="connect"/></span><div><span className="ndf-overline">Eine Empfehlung kann viel bewegen.</span><strong>„Ich kenne jemanden, der Ihnen helfen kann.“</strong></div></div><div className="ndf-activity"><FunctionIcon kind="calendar"/><div><strong>Zusammenkommen</strong><span>Vor Ort oder im Online-Meeting</span></div></div><div className="ndf-activity"><FunctionIcon kind="board"/><div><strong>Wissen und Neuigkeiten teilen</strong><span>Am Schwarzen Brett Ihres Netzwerks</span></div></div></div>}
          </div>
          <div className="ndf-panel-copy"><h3>{journey.title}</h3><p>{journey.text}</p></div>
        </div>)}
      </div>
    </div>
    <div className="ndf-toolkit"><div className="ndf-toolkit-heading"><h3>Für Ihren Arbeitsalltag.<br/><span>Nicht nur fürs nächste Netzwerktreffen.</span></h3><p>Diese Möglichkeiten bringen Leben in Ihr Netzwerk.</p></div><ul>{tools.map(([icon,title,text])=><li key={title}><span className="ndf-tool-icon"><FunctionIcon kind={icon}/></span><div><h4>{title}</h4><p>{text}</p></div></li>)}</ul></div>
    <footer className="ndf-next"><div><strong>{city?`Lernen Sie Unternehmen in ${city} kennen.`:'Ihr Netzwerk wartet nicht bis zum nächsten Treffen.'}</strong><p>Regional starten. Bei Bedarf weitere Stadtnetzwerke hinzubuchen.</p></div><Link className="cm-button" href={(city?'#mitgliedschaft':'#netzwerke') as never}>{city?'Mitglied werden':'Stadtnetzwerk auswählen'}</Link><Link className="ndf-details" href={marketingHref(prefix,'funktionen') as never}>Alle Funktionen im Detail</Link></footer>
    <p className="ndf-scope">Sie nutzen die Funktionen in Ihren freigeschalteten Netzwerken. Die verfügbaren Bereiche bestimmt die jeweilige Netzwerkleitung. Vereins- und geschlossene Netzwerke bleiben zugangsbeschränkt.</p>
  </section>;
}
