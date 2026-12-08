import {BadRequestException} from "@nestjs/common";
import {createHash} from "node:crypto";
import type {NetworkContentRecord} from "../core/domain";
import type {PortalStore} from "../core/portal.store";
import {calendarDate} from "./invoice-schedule";
export type EventSeriesRule={frequency:"weekly"|"monthly";interval:number;count:number|null;until:string|null;timezone:string};
const parts=(date:Date,timezone:string)=>{const a=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(date);const v=(key:string)=>Number(a.find(p=>p.type===key)!.value);return {year:v("year"),month:v("month"),day:v("day"),hour:v("hour"),minute:v("minute"),second:v("second")};};
function fromWall(wall:Date,timezone:string){const wanted=wall.getTime();let candidate=wanted;for(let i=0;i<4;i++){const p=parts(new Date(candidate),timezone),seen=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second),delta=wanted-seen;candidate+=delta;if(!delta)break;}const candidates=[candidate-3600000,candidate,candidate+3600000].filter(n=>{const p=parts(new Date(n),timezone);return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)===wanted;});if(!candidates.length)throw new BadRequestException("Ein Serientermin liegt in einer übersprungenen Uhrzeit der Zeitumstellung. Bitte eine andere Uhrzeit wählen.");return new Date(Math.min(...candidates)).toISOString();}
export function eventSeriesRule(value:unknown,startsAt:string|null):EventSeriesRule|null{
 if(!value)return null;if(!startsAt||!Number.isFinite(Date.parse(startsAt))||typeof value!=="object"||Array.isArray(value))throw new BadRequestException("Starttermin und Wiederholung fehlen oder sind ungültig.");
 const v=value as Record<string,unknown>,frequency=String(v.frequency),interval=Number(v.interval??1),count=v.count==null||v.count===""?null:Number(v.count),until=v.until?calendarDate(v.until):null,timezone=String(v.timezone||"Europe/Berlin");
 try{parts(new Date(startsAt),timezone);}catch{throw new BadRequestException("Ungültige Zeitzone.");}
 if(!["weekly","monthly"].includes(frequency)||!Number.isInteger(interval)||interval<1||interval>12||(count!==null&&(!Number.isInteger(count)||count<2||count>260)))throw new BadRequestException("Bitte einen gültigen Serienrhythmus und höchstens 260 Termine wählen.");
 const p=parts(new Date(startsAt),timezone),first=`${p.year}-${String(p.month).padStart(2,"0")}-${String(p.day).padStart(2,"0")}`;
 if(until&&until<first)throw new BadRequestException("Das Serienende liegt vor dem Starttermin.");
 return {frequency:frequency as EventSeriesRule["frequency"],interval,count,until,timezone};
}
export function eventSeriesDates(startsAt:string,endsAt:string|null,rule:EventSeriesRule,horizon=new Date(Date.now()+90*86400000)){
 const p=parts(new Date(startsAt),rule.timezone),duration=endsAt?Date.parse(endsAt)-Date.parse(startsAt):null;
 if(duration!==null&&(!Number.isFinite(duration)||duration<=0||duration>31*86400000))throw new BadRequestException("Bitte eine gültige Veranstaltungsdauer wählen.");
 const result:Array<{index:number;startsAt:string;endsAt:string|null}>=[];
 for(let i=0;i<(rule.count||5200);i++){
  let wall:Date;
  if(rule.frequency==="weekly")wall=new Date(Date.UTC(p.year,p.month-1,p.day+i*7*rule.interval,p.hour,p.minute,p.second));
  else{const month=new Date(Date.UTC(p.year,p.month-1+i*rule.interval,1)),last=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();wall=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),Math.min(p.day,last),p.hour,p.minute,p.second));}
  const localDay=wall.toISOString().slice(0,10);if(rule.until&&localDay>rule.until)break;
  const at=i===0?startsAt:fromWall(wall,rule.timezone);if(i>0&&Date.parse(at)>horizon.getTime())break;
  result.push({index:i,startsAt:at,endsAt:duration===null?null:new Date(Date.parse(at)+duration).toISOString()});
 }
 return result;
}
export function materializeEventSeries(store:PortalStore,root:NetworkContentRecord,horizon?:Date){
 const rule=root.data.eventSeriesRule as EventSeriesRule|undefined;if(!rule||root.type!=="event"||root.data.eventSeriesStoppedAt)return 0;
 const template=root.data.eventSeriesTemplate as {startsAt:string;endsAt:string|null;title:string;description:string;data:Record<string,unknown>}|undefined;if(!template)return 0;
 if(!root.data.eventSeriesStartedAt && !["published","active"].includes(root.status))return 0;
 const dates=eventSeriesDates(template.startsAt,template.endsAt,rule,horizon),now=new Date().toISOString();let count=0;
 root.data.eventSeriesStartedAt ||= now;
 const excluded=new Set(Array.isArray(root.data.eventSeriesExcludedIds)?root.data.eventSeriesExcludedIds as string[]:[]);
 for(const date of dates){if(!date.index||Date.parse(date.startsAt)<Date.parse(now))continue;const id="series-"+createHash("sha256").update(root.id+":"+date.startsAt).digest("hex").slice(0,40);if(excluded.has(id)||store.networkContents.has(id))continue;
  const data=structuredClone(template.data);delete data.eventSeriesRule;delete data.eventSeriesTemplate;delete data.comments;delete data.attendanceSummary;
  if(typeof data.deadline==="string" && Number.isFinite(Date.parse(data.deadline)))
    data.deadline=new Date(Date.parse(data.deadline)+Date.parse(date.startsAt)-Date.parse(template.startsAt)).toISOString();
  data.eventSeriesRootId=root.id;data.eventSeriesIndex=date.index;
  store.networkContents.set(id,{...root,id,title:template.title,description:template.description,status:"published",homepageGrants:undefined,startsAt:date.startsAt,endsAt:date.endsAt,data,createdAt:now,updatedAt:now});count++;
 }
 return count;
}
