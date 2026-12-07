"use client";

import {useEffect,useRef,useState} from "react";
import {CONSENT_KEY,parseConsent} from "../lib/analytics-consent";
import styles from "./rebrand-announcement.module.css";

const NOTICE_KEY="un-rebrand-notice-2026-12";

export function RebrandAnnouncement(){
  const [visible,setVisible]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    let disposed=false;
    const consider=()=>{
      clearTimeout(timer);
      try{
        if(localStorage.getItem(NOTICE_KEY)==="dismissed")return;
        // Privacy choices always come first, including rejecting optional uses.
        if(!parseConsent(localStorage.getItem(CONSENT_KEY)))return;
      }catch{return;}
      timer=setTimeout(()=>{
        if(disposed)return;
        if(document.querySelector('[aria-modal="true"]:not(dialog),dialog[open]')){consider();return;}
        setVisible(true);
      },1000);
    };
    consider();
    window.addEventListener("consent-updated",consider);
    return()=>{disposed=true;clearTimeout(timer);window.removeEventListener("consent-updated",consider);};
  },[]);
  useEffect(()=>{
    if(!visible||!dialog.current)return;
    const previous=document.activeElement as HTMLElement|null;
    const previousOverflow=document.body.style.overflow;
    const element=dialog.current;
    element.showModal();
    document.body.style.overflow="hidden";
    return()=>{element.close();document.body.style.overflow=previousOverflow;previous?.focus();};
  },[visible]);
  function dismiss(){
    try{localStorage.setItem(NOTICE_KEY,"dismissed");}catch{}
    setVisible(false);
  }
  if(!visible)return null;
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="rebrand-title" aria-describedby="rebrand-description"
    onCancel={event=>{event.preventDefault();dismiss();}}
    onClick={event=>{if(event.target===event.currentTarget)dismiss();}}>
    <div className={styles.content}>
      <button className={styles.close} onClick={dismiss} aria-label="Hinweis schließen" autoFocus><span aria-hidden="true">×</span></button>
      <div className={styles.stage}>
        <div className={styles.halo} aria-hidden="true"/>
        <span className={styles.orbitOne} aria-hidden="true">Regional.</span>
        <span className={styles.orbitTwo} aria-hidden="true">Bundesweit.</span>
        <img className={styles.symbol} src="/icons/unternehmer-netzwerke-symbol.svg" width="84" height="84" alt=""/>
        <p className={styles.previous}>Aus B2B-Matching.de wird</p>
        <h2 id="rebrand-title" className={styles.wordmark}><strong>unternehmer-</strong><span>netzwerke.de</span></h2>
        <span className={styles.sparkOne} aria-hidden="true"/><span className={styles.sparkTwo} aria-hidden="true"/>
      </div>
      <div className={styles.body}>
        <p className={styles.eyebrow}>Neuer Name. Gleiche Verbindung.</p>
        <p className={styles.headline}>Mehr Netzwerk.<br/>Schon im Namen.</p>
        <p id="rebrand-description" className={styles.description}>Ein Name, der zeigt, worum es geht: Unternehmen verbinden. Kontakte knüpfen. Gemeinsam mehr möglich machen.</p>
        <div className={styles.reassurance}><span aria-hidden="true">✓</span><p>Ihr Zugang bleibt. Ihr Netzwerk auch.<small>Bestehendes Konto, Profile und Passwort bleiben erhalten. Auf der neuen Domain bitte einmal neu anmelden.</small></p></div>
        <div className={styles.actions}><button onClick={dismiss}>Neuen Auftritt entdecken</button><a href="/anmelden" onClick={dismiss}>Zu meinem Netzwerk</a></div>
        <p className={styles.footnote}>Regional oder bundesweit. Schön, dass Sie dabei sind.</p>
      </div>
    </div>
  </dialog>;
}
