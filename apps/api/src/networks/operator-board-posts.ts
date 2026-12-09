import {BadRequestException,ConflictException} from '@nestjs/common';
import {createHash,randomUUID} from 'node:crypto';
import type {PortalStore} from '../core/portal.store';
import type {NetworkContentRecord} from '../core/domain';
import {featureEnabled} from './network-features';
import {requiredText} from '../core/validation';
import {decodePublicImage} from './homepage-media';
export const OPERATOR_BOARD_POST='operator_board_post';
export function operatorBoardNetworks(store:PortalStore){return [...store.networks.values()].filter(n=>n.status==='active'&&featureEnabled(n,'board')).sort((a,b)=>a.name.localeCompare(b.name,'de'));}
export function operatorBoardAudience(store:PortalStore,input:Record<string,unknown>,canReceive:(userId:string,networkId:string)=>boolean){
 const available=operatorBoardNetworks(store),ids=input.allNetworks===true?available.map(n=>n.id).sort():Array.isArray(input.networkIds)?[...new Set(input.networkIds.map(String))].sort():[];
 if(!ids.length||ids.some(id=>!available.some(n=>n.id===id)))throw new BadRequestException('Bitte mindestens ein aktives Netzwerk mit eingeschaltetem Schwarzen Brett auswählen.');
 const title=requiredText(input.title,'Titel',2,160),description=requiredText(input.description,'Beitrag',2,5000),sendEmail=input.sendEmail===true;
 const imageUrl=input.imageUrl===undefined||input.imageUrl===null||input.imageUrl===''?null:input.imageUrl;
 if(imageUrl!==null&&!decodePublicImage(imageUrl))throw new BadRequestException('Bitte ein gültiges JPG-, PNG- oder WebP-Bild mit maximal 1,5 MB auswählen.');
 const assignments=new Map<string,string>();
 for(const networkId of ids)for(const m of store.networkMemberships)if(m.networkId===networkId&&canReceive(m.userId,networkId)&&!assignments.has(m.userId))assignments.set(m.userId,networkId);
 const audienceHash=createHash('sha256').update(JSON.stringify([ids,title,description,sendEmail,[...assignments].sort(),imageUrl])).digest('hex');
 return {ids,title,description,sendEmail,assignments,audienceHash,imageUrl};
}
export function publishOperatorBoard(store:PortalStore,actorId:string,input:Record<string,unknown>,canReceive:(userId:string,networkId:string)=>boolean){
 const requestId=String(input.requestId||'');if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))throw new BadRequestException('Bitte die Veröffentlichung erneut vorbereiten.');
 const existing=[...store.networkContents.values()].filter(p=>p.data.kind===OPERATOR_BOARD_POST&&p.data.operatorRequestId===requestId&&p.createdByUserId===actorId);
 if(existing.length){if(existing[0].data.audienceHash!==input.audienceHash)throw new ConflictException('Diese Veröffentlichung wurde bereits mit anderen Angaben gespeichert.');return {posts:existing,created:false};}
 const plan=operatorBoardAudience(store,input,canReceive);
 if(input.audienceHash!==plan.audienceHash)throw new ConflictException('Auswahl oder Empfänger haben sich geändert. Bitte die Vorschau erneut prüfen.');
 const groupId=randomUUID(),at=new Date().toISOString();
 const posts:NetworkContentRecord[]=plan.ids.map(networkId=>({id:randomUUID(),networkId,type:'topic',title:plan.title,description:plan.description,status:'published',visibility:'members',createdByUserId:actorId,assignedToUserId:null,startsAt:null,endsAt:null,createdAt:at,updatedAt:at,
  data:{kind:OPERATOR_BOARD_POST,category:'unternehmer-netzwerke.de · Portalmitteilung',imageUrl:plan.imageUrl||'/images/unternehmer-netzwerke-logo.png',boardImageIsLogo:!plan.imageUrl,operatorPost:true,operatorBroadcastId:groupId,operatorRequestId:requestId,audienceHash:plan.audienceHash,operatorSendEmail:plan.sendEmail,operatorMailUserIds:plan.sendEmail?[...plan.assignments].filter(([,id])=>id===networkId).map(([id])=>id):[]}}));
 for(const post of posts)store.networkContents.set(post.id,post);
 return {posts,created:true};
}
