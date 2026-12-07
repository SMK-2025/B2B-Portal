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
        <div className={styles.topline}><span className={styles.symbolPlate}><img className={styles.symbol} src="/icons/unternehmer-netzwerke-symbol.svg" width="52" height="52" alt=""/></span><span>UNSER NAME ÄNDERT SICH.<br/>IHRE VERBINDUNGEN BLEIBEN.</span></div>
        <p className={styles.previous}>Aus B2B-Matching.de wird</p>
        <span className={styles.formerName} aria-hidden="true">B2B-Matching.de</span>
        <h2 id="rebrand-title" className={styles.wordmark}><strong>unternehmer-</strong><span>netzwerke.de</span></h2>
        <div className={styles.launchLine} aria-hidden="true"/>
      </div>
      <div className={styles.body}>
        <p className={styles.headline}>Neuer Name.<br/>Neues Portal.<br/><span>Noch mehr Netzwerke.</span></p>
        <p id="rebrand-description" className={styles.description}>Sie sind schon dabei. Ihr Konto, Ihr Passwort und Ihre Unternehmensseite ziehen mit. Melden Sie sich einfach wie gewohnt an.</p>
        <div className={styles.actions}><a href="/anmelden" onClick={dismiss}>Mein Netzwerk öffnen</a><button onClick={dismiss}>Erst einmal umschauen</button></div>
      </div>
    </div>
  </dialog>;
}
