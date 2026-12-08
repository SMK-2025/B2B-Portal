import {randomUUID} from 'node:crypto';
import type {NetworkContentRecord} from '../core/domain';
export type ChatVideoMailKind='invitation'|'counterproposal'|'confirmed'|'declined'|'cancelled';
export type ChatVideoMail={id:string;kind:ChatVideoMailKind;revision:number;actorId:string;recipients:string[];createdAt:string};
export type ChatVideoMailCandidate={key:string;networkId:string;eventId:string;mailId:string;userId:string;revision:number};
export function videoRevision(event:NetworkContentRecord){return Number(event.data.scheduleRevision)||1;}
export function enqueueVideoMail(event:NetworkContentRecord,kind:ChatVideoMailKind,actorId:string,recipients:string[],now=Date.now()){
 const mails=Array.isArray(event.data.videoMails)?event.data.videoMails as ChatVideoMail[]:[];
 const revision=videoRevision(event);
 // One transactional notice of each kind per proposal and recipient group.
 if(mails.some(m=>m.kind===kind&&m.revision===revision&&m.actorId===actorId))return;
 event.data.videoMails=[...mails,{id:randomUUID(),kind,revision,actorId,recipients:[...new Set(recipients)],createdAt:new Date(now).toISOString()}];
}
export function videoMailCandidates(event:NetworkContentRecord,now:Date):ChatVideoMailCandidate[]{
 if(event.type!=='event'||event.data.kind!=='member_chat_video')return [];
 return (Array.isArray(event.data.videoMails)?event.data.videoMails as ChatVideoMail[]:[])
  .filter(m=>m.revision===videoRevision(event)&&now.getTime()-Date.parse(m.createdAt)<24*3600000&&Date.parse(m.createdAt)<=now.getTime())
  .flatMap(m=>m.recipients.map(userId=>({key:JSON.stringify(['chat-video-mail',event.networkId,event.id,m.id,userId]),networkId:event.networkId,eventId:event.id,mailId:m.id,userId,revision:m.revision})));
}
export function chatVideoMailText(kind:ChatVideoMailKind,topic:string,actor:string,when:string){
 const texts={
  invitation:{subject:`Terminvorschlag: ${topic}`,body:`${actor} lädt Sie zu einem gemeinsamen Online-Meeting ein. Thema: ${topic}. Vorgeschlagener Termin: ${when}. Bitte melden Sie sich im Portal an und bestätigen Sie den Termin. Falls er nicht passt, können Sie ihn ablehnen oder direkt einen anderen Termin vorschlagen.`,cta:'Terminvorschlag ansehen'},
  counterproposal:{subject:`Neuer Terminvorschlag: ${topic}`,body:`${actor} schlägt einen anderen Termin für Ihr Online-Meeting vor. Thema: ${topic}. Neuer Vorschlag: ${when}. Der bisherige Termin ist nicht mehr bestätigt. Bitte prüfen und bestätigen Sie den neuen Vorschlag nach dem Login oder schlagen Sie einen anderen Termin vor.`,cta:'Neuen Termin prüfen'},
  confirmed:{subject:`Termin bestätigt: ${topic}`,body:`Ihr gemeinsames Online-Meeting ist bestätigt. Thema: ${topic}. Termin: ${when}. Beide Teilnehmer haben diesen Termin akzeptiert. Sie erhalten eine Erinnerung eine Stunde vorher und eine weitere Nachricht zum Meetingstart. Bei kurzfristiger Vereinbarung entfällt die bereits verstrichene Stunden-Erinnerung.`,cta:'Bestätigten Termin ansehen'},
  declined:{subject:`Terminvorschlag abgelehnt: ${topic}`,body:`${actor} hat den aktuellen Terminvorschlag zu „${topic}“ abgelehnt. Termin: ${when}. Im Mitglieder-Chat können Sie einen neuen gemeinsamen Termin vorschlagen.`,cta:'Anderen Termin vereinbaren'},
  cancelled:{subject:`Online-Meeting abgesagt: ${topic}`,body:`${actor} hat Ihr Online-Meeting zu „${topic}“ abgesagt. Bisheriger Termin: ${when}. Für diesen Termin werden keine weiteren Erinnerungen versendet.`,cta:'Mitglieder-Chat öffnen'},
 };
 return texts[kind];
}
