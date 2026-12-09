"use client";
import {useEffect,useRef,useState} from 'react';
import type {VideoTrack} from './network-video-client';
import {nextSpeaker,type SpeakerState} from './video-speaker';
export function useVideoSpeaker(tracks:VideoTrack[]){
 const [speaker,setSpeaker]=useState(''),state=useRef<SpeakerState>({peerId:'',changedAt:0});
 const context=useRef<AudioContext|null>(null);
 const sources=useRef(new Map<string,{peerId:string;source:MediaStreamAudioSourceNode;analyser:AnalyserNode}>());
 useEffect(()=>{
  if(typeof AudioContext==='undefined')return;
  const audio=tracks.filter(t=>t.kind==='audio'&&t.stream.getAudioTracks().some(a=>a.readyState==='live'));
  if(!audio.length){for(const p of sources.current.values()){p.source.disconnect();p.analyser.disconnect();}sources.current.clear();return;}
  try{
   const ctx=context.current||(context.current=new AudioContext());
   void ctx.resume().catch(()=>{});
   const ids=new Set(audio.map(t=>t.id));
   for(const [id,p] of sources.current)if(!ids.has(id)){p.source.disconnect();p.analyser.disconnect();sources.current.delete(id);}
   for(const track of audio)if(!sources.current.has(track.id)){
    const source=ctx.createMediaStreamSource(track.stream),analyser=ctx.createAnalyser();analyser.fftSize=512;source.connect(analyser);
    // Not connected to the speakers: existing media elements handle playback exactly once.
    sources.current.set(track.id,{peerId:track.peerId,source,analyser});
   }
  }catch{/* Volume detection must never interrupt the call. */}
 },[tracks]);
 useEffect(()=>{
  const timer=setInterval(()=>{
   const levels=[...sources.current.values()].map(({peerId,analyser})=>{const data=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(data);const level=Math.sqrt(data.reduce((sum,n)=>sum+((n-128)/128)**2,0)/data.length);return {peerId,level};});
   const next=nextSpeaker(state.current,levels,Date.now());if(next!==state.current){state.current=next;setSpeaker(next.peerId);}
  },300);
  return()=>{clearInterval(timer);for(const p of sources.current.values()){p.source.disconnect();p.analyser.disconnect();}sources.current.clear();void context.current?.close();context.current=null;};
 },[]);
 return {speaker,resume:()=>{void context.current?.resume().catch(()=>{});}};
}
