import {BadRequestException,ConflictException,ForbiddenException} from '@nestjs/common';
import {createHash,randomUUID} from 'node:crypto';
import type {PortalStore} from '../core/portal.store';
import type {NetworkContentRecord,NetworkAttendanceRecord} from '../core/domain';
import {enqueueVideoMail,videoRevision} from './chat-video-mail';
export const PRIVATE_CHAT_VIDEO='member_chat_video';
export function privateCallParticipants(store:PortalStore,event:NetworkContentRecord):string[]{
 if(event.type!=='event'||event.data.kind!==PRIVATE_CHAT_VIDEO)return [];
 const chat=store.networkContents.get(String(event.data.chatThreadId||''));
 if(!chat||chat.networkId!==event.networkId||chat.type!=='conversation'||chat.data.directChat!==true||['draft','archived'].includes(chat.status))return [];
 const ids=[...new Set([chat.createdByUserId,...(Array.isArray(chat.data.participantUserIds)?chat.data.participantUserIds.map(String):[])])];
 const allowed=Array.isArray(event.data.participantUserIds)?event.data.participantUserIds.map(String):[];
 return ids.length===2&&allowed.length===2&&ids.every(id=>allowed.includes(id))?ids:[];
}
export function planPrivateChatCall(store:PortalStore,networkId:string,actorId:string,targetId:string,input:Record<string,unknown>,now=Date.now()){
 const requestId=String(input.requestId||'');if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))throw new BadRequestException('Bitte die Planung erneut öffnen.');
 const duration=Number(input.durationMinutes??60),immediate=input.startsAt==null||input.startsAt==='now';
 const start=immediate?now:Date.parse(String(input.startsAt));
 if(!Number.isInteger(duration)||duration<15||duration>240||!Number.isFinite(start)||(!immediate&&start<now+60_000)||start>now+366*86400000)
  throw new BadRequestException('Bitte einen zukünftigen Termin und 15 bis 240 Minuten Dauer wählen.');
 const topic=String(input.topic??'Privater Videocall').trim();
 if(!topic||topic.length>160)throw new BadRequestException('Bitte ein Thema mit höchstens 160 Zeichen angeben.');
 const signature=createHash('sha256').update(JSON.stringify([targetId,immediate?'now':new Date(start).toISOString(),duration,topic])).digest('hex');
 const retry=[...store.networkContents.values()].find(e=>e.networkId===networkId&&e.data.kind===PRIVATE_CHAT_VIDEO&&e.createdByUserId===actorId&&e.data.requestId===requestId);
 if(retry){if(retry.data.requestSignature!==signature)throw new ConflictException('Diese Planung wurde bereits mit anderen Angaben gespeichert.');const chat=store.networkContents.get(String(retry.data.chatThreadId))!;return {chat,event:retry,created:false};}
 const pair=[actorId,targetId];
 let chat=[...store.networkContents.values()].find(c=>c.networkId===networkId&&c.type==='conversation'&&c.data.directChat===true&&!['archived','draft'].includes(c.status)&&Array.isArray(c.data.participantUserIds)&&new Set([c.createdByUserId,...c.data.participantUserIds.map(String)]).size===2&&pair.every(id=>id===c.createdByUserId||(c.data.participantUserIds as string[]).includes(id)));
 const existing=[...store.networkContents.values()].filter(e=>e.networkId===networkId&&e.data.kind===PRIVATE_CHAT_VIDEO&&e.data.eventStatus!=='cancelled'&&Date.parse(e.endsAt||'')>now&&pair.every(id=>Array.isArray(e.data.participantUserIds)&&e.data.participantUserIds.includes(id)));
 if(existing.length>=20)throw new BadRequestException('Für dieses Gespräch sind bereits 20 kommende Videocalls geplant.');
 if(chat&&Array.isArray(chat.data.messages)&&chat.data.messages.length>=1000)throw new BadRequestException('Dieser Gesprächsverlauf ist voll. Bitte einen neuen Austausch beginnen.');
 const at=new Date(now).toISOString(),stamp=new Date(start).toISOString();
 if(!chat){const target=store.users.get(targetId)!;chat={id:randomUUID(),networkId,type:'conversation',title:`Mitglieder-Chat · ${target.firstName} ${target.lastName}`.slice(0,200),description:'Vertraulicher Austausch zwischen zwei Mitgliedern.',status:'published',createdByUserId:actorId,assignedToUserId:null,startsAt:null,endsAt:null,visibility:'members',data:{category:'Sonstiger Austausch',directChat:true,participantUserIds:pair,messages:[]},createdAt:at,updatedAt:at};}
 const event:NetworkContentRecord={id:randomUUID(),networkId,type:'event',title:topic,description:'Vertrauliches Online-Meeting zwischen zwei Mitgliedern.',status:'published',createdByUserId:actorId,assignedToUserId:null,startsAt:stamp,endsAt:new Date(start+duration*60000).toISOString(),visibility:'members',data:{kind:PRIVATE_CHAT_VIDEO,chatThreadId:chat.id,participantUserIds:pair,requestId,requestSignature:signature,scheduleRevision:1,proposedByUserId:actorId,mode:'Online',meetingProvider:'internal',category:'Geschäftstreffen',timezone:'Europe/Berlin',reminderMinutes:[60,0]},createdAt:at,updatedAt:at};
 enqueueVideoMail(event,'invitation',actorId,[targetId],now);
 const actor=store.users.get(actorId)!;
 chat.data.messages=[...(Array.isArray(chat.data.messages)?chat.data.messages:[]),{id:randomUUID(),userId:actorId,author:`${actor.firstName} ${actor.lastName}`.trim(),kind:'video-call',body:immediate?'Ein privater Videocall wurde für jetzt geplant.':'Ein privater Videocall wurde geplant.',videoCallEventId:event.id,createdAt:at}];chat.updatedAt=at;
 store.networkContents.set(chat.id,chat);store.networkContents.set(event.id,event);
 for(const userId of pair){const membership=store.networkMemberships.find(m=>m.networkId===networkId&&m.userId===userId&&m.status==='active')!;
  const record:NetworkAttendanceRecord={id:randomUUID(),networkId,eventId:event.id,membershipId:membership.id,userId,response:userId===actorId?'registered':'pending',attendance:'pending',guestNames:[],companionCount:0,note:null,updatedByUserId:actorId,createdAt:at,updatedAt:at};store.networkAttendances.set(record.id,record);
 }
 return {chat,event,created:true};
}
export function privateCallConfirmed(store:PortalStore,event:NetworkContentRecord){
 const pair=privateCallParticipants(store,event);
 return event.data.eventStatus!=='cancelled'&&pair.length===2&&pair.every(id=>[...store.networkAttendances.values()].some(a=>a.eventId===event.id&&a.networkId===event.networkId&&a.userId===id&&a.response==='registered'));
}
export function respondPrivateChatCall(store:PortalStore,event:NetworkContentRecord,actorId:string,action:unknown,input:Record<string,unknown>={}){
 if(!privateCallParticipants(store,event).includes(actorId))throw new ForbiddenException('Kein Zugriff auf diesen privaten Videocall.');
 if(!['accept','decline','cancel','propose'].includes(String(action)))throw new BadRequestException('Ungültige Rückmeldung.');
 if((input.revision!==undefined||videoRevision(event)>1)&&Number(input.revision)!==videoRevision(event))throw new ConflictException('Der Terminvorschlag wurde inzwischen geändert. Bitte den aktuellen Stand laden und erneut prüfen.');
 if(event.data.eventStatus==='cancelled'||Date.parse(event.endsAt||'')<=Date.now())throw new BadRequestException('Dieser Videocall ist beendet oder abgesagt.');
 const pair=privateCallParticipants(store,event),other=pair.find(id=>id!==actorId)!,at=new Date().toISOString();
 if(action==='propose'){
  if([...(store.networkAttendances.values())].some(a=>a.eventId===event.id&&(a.attendance==='present'||a.meetingPresence?.some(s=>s.joinedAt))))throw new BadRequestException('Ein bereits begonnenes Meeting kann nicht verschoben werden.');
  const start=Date.parse(String(input.startsAt)),duration=Number(input.durationMinutes);
  if(!Number.isFinite(start)||start<Date.now()+60000||start>Date.now()+366*86400000||!Number.isInteger(duration)||duration<15||duration>240)throw new BadRequestException('Bitte einen zukünftigen Termin und 15 bis 240 Minuten Dauer wählen.');
  const history=Array.isArray(event.data.scheduleHistory)?event.data.scheduleHistory:[];
  event.data.scheduleHistory=[...history,{revision:videoRevision(event),startsAt:event.startsAt,endsAt:event.endsAt,proposedByUserId:event.data.proposedByUserId||event.createdByUserId,changedAt:at}];
  event.data.scheduleRevision=videoRevision(event)+1;event.data.proposedByUserId=actorId;
  delete event.data.confirmedAt;
  event.startsAt=new Date(start).toISOString();event.endsAt=new Date(start+duration*60000).toISOString();event.data.reminderMinutes=[60,0];
  for(const record of store.networkAttendances.values())if(record.networkId===event.networkId&&record.eventId===event.id){
   const before={response:record.response,attendance:record.attendance,guestNames:[...record.guestNames],companionCount:record.companionCount,note:record.note};
   record.response=record.userId===actorId?'registered':'pending';record.updatedAt=at;record.updatedByUserId=actorId;record.history||=[];record.history.push({at,actorUserId:actorId,before,after:{...before,response:record.response}});
  }
  enqueueVideoMail(event,'counterproposal',actorId,[other]);event.updatedAt=at;
  return store.networkContents.get(String(event.data.chatThreadId))!;
 }
 if(action==='cancel'){
  if(event.createdByUserId!==actorId)throw new ForbiddenException('Nur die planende Person darf den Videocall absagen.');event.data.eventStatus='cancelled';
  enqueueVideoMail(event,'cancelled',actorId,[other]);
 }else{
  if((event.data.proposedByUserId||event.createdByUserId)===actorId)throw new BadRequestException('Den eigenen Vorschlag haben Sie bereits bestätigt. Die Rückmeldung Ihres Gegenübers steht noch aus.');
  const record=[...store.networkAttendances.values()].find(a=>a.eventId===event.id&&a.networkId===event.networkId&&a.userId===actorId);
  if(!record)throw new ForbiddenException('Teilnahme nicht verfügbar.');
  const before={response:record.response,attendance:record.attendance,guestNames:[...record.guestNames],companionCount:record.companionCount,note:record.note};
  const response=action==='accept'?'registered':'declined';
  if(record.response!==response){record.response=response;record.updatedAt=at;record.updatedByUserId=actorId;record.history||=[];record.history.push({at:record.updatedAt,actorUserId:actorId,before,after:{...before,response}});
   if(action==='accept')event.data.confirmedAt=at;else delete event.data.confirmedAt;
   enqueueVideoMail(event,action==='accept'?'confirmed':'declined',actorId,action==='accept'?pair:[other]);
  }
 }
 event.updatedAt=new Date().toISOString();return store.networkContents.get(String(event.data.chatThreadId))!;
}
export function chatCallViews(store:PortalStore,chat:NetworkContentRecord,actorId:string){
 return [...store.networkContents.values()].filter(e=>e.networkId===chat.networkId&&e.data.chatThreadId===chat.id&&privateCallParticipants(store,e).includes(actorId)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).map(e=>{
  const attendance=[...store.networkAttendances.values()].filter(a=>a.networkId===e.networkId&&a.eventId===e.id);
  return {id:e.id,title:e.title,startsAt:e.startsAt,endsAt:e.endsAt,cancelled:e.data.eventStatus==='cancelled',createdByUserId:e.createdByUserId,proposedByUserId:e.data.proposedByUserId||e.createdByUserId,revision:videoRevision(e),confirmed:privateCallConfirmed(store,e),ownResponse:attendance.find(a=>a.userId===actorId)?.response||'pending',otherResponse:attendance.find(a=>a.userId!==actorId)?.response||'pending'};
 });
}
