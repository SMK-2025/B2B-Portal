import {describe,it,expect,beforeEach,afterEach,vi} from "vitest";
import {eventSeriesRule,eventSeriesDates,materializeEventSeries} from "./event-series";
import {PortalStore} from "../core/portal.store";
describe("real recurring event dates",()=>{
 beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-08T10:00:00Z"));});
 afterEach(()=>vi.useRealTimers());
 it("keeps Tuesday at 07:00 Berlin time across daylight saving changes",()=>{
  const start="2027-03-23T06:00:00.000Z",rule=eventSeriesRule({frequency:"weekly",count:3},start)!;
  expect(eventSeriesDates(start,"2027-03-23T07:00:00.000Z",rule,new Date("2028-01-01")).map(x=>x.startsAt)).toEqual([start,"2027-03-30T05:00:00.000Z","2027-04-06T05:00:00.000Z"]);
  const fall="2027-10-26T05:00:00.000Z",r=eventSeriesRule({frequency:"weekly",count:2},fall)!;
  expect(eventSeriesDates(fall,null,r,new Date("2028-01-01"))[1].startsAt).toBe("2027-11-02T06:00:00.000Z");
 });
 it("supports monthly end-of-month dates, an inclusive end date and bounded open series",()=>{
  const start="2027-01-31T06:00:00.000Z",rule=eventSeriesRule({frequency:"monthly",count:3},start)!;
  expect(eventSeriesDates(start,null,rule,new Date("2028-01-01")).map(x=>x.startsAt.slice(0,10))).toEqual(["2027-01-31","2027-02-28","2027-03-31"]);
  const weekly=eventSeriesRule({frequency:"weekly",until:"2027-02-07"},start)!;
  expect(eventSeriesDates(start,null,weekly,new Date("2028-01-01"))).toHaveLength(2);
  const open=eventSeriesRule({frequency:"weekly"},start)!;expect(eventSeriesDates(start,null,open,new Date("2027-03-01"))).toHaveLength(5);
 });
 it("rejects invalid rules and nonexistent local clock times without partial records",()=>{
  expect(()=>eventSeriesRule({frequency:"daily"},"2027-01-01T10:00:00Z")).toThrow();
  expect(()=>eventSeriesRule({frequency:"weekly",timezone:"wrong"},"2027-01-01T10:00:00Z")).toThrow();
  expect(()=>eventSeriesRule({frequency:"weekly",interval:0},"2027-01-01T10:00:00Z")).toThrow();
  const start="2027-03-21T01:30:00Z",rule=eventSeriesRule({frequency:"weekly",count:2},start)!;
  expect(()=>eventSeriesDates(start,null,rule,new Date("2028-01-01"))).toThrow(/Zeitumstellung/);
 });
 it("materializes distinct registrations per occurrence and never recreates or overwrites an edited occurrence",()=>{
  const store=new PortalStore(),start="2027-01-05T06:00:00Z",rule=eventSeriesRule({frequency:"weekly",count:3},start)!;
  const root={id:"series-root",networkId:"network",type:"event",title:"Meeting",description:"Description",status:"published",createdByUserId:"creator",startsAt:start,endsAt:null,data:{category:"Geschäftstreffen",eventSeriesRule:rule,eventSeriesTemplate:{startsAt:start,endsAt:null,title:"Meeting",description:"Description",data:{category:"Geschäftstreffen",deadline:"2027-01-04T06:00:00Z"}}}} as any;
  store.networkContents.set(root.id,root);expect(materializeEventSeries(store,root,new Date("2028-01-01"))).toBe(2);
  const occurrence=[...store.networkContents.values()].find(e=>e.id!==root.id)!;occurrence.title="Einzeltermin geändert";
  expect(Date.parse(occurrence.startsAt!)-Date.parse(String(occurrence.data.deadline))).toBe(86400000);
  expect(materializeEventSeries(store,root,new Date("2028-01-01"))).toBe(0);expect(occurrence.title).toBe("Einzeltermin geändert");
  expect(new Set([...store.networkContents.keys()]).size).toBe(3);expect(store.networkAttendances.size).toBe(0);
  // An intentional deletion is remembered by the root and must stay deleted.
  root.data.eventSeriesExcludedIds=[occurrence.id];store.networkContents.delete(occurrence.id);
  expect(materializeEventSeries(store,root,new Date("2028-01-01"))).toBe(0);
  expect(store.networkContents.has(occurrence.id)).toBe(false);
  root.data.eventSeriesStoppedAt=new Date().toISOString();expect(materializeEventSeries(store,root,new Date("2030-01-01"))).toBe(0);
 });
 it("does not backfill old occurrences after delayed publication or a scheduler restart",()=>{
  const store=new PortalStore(),start="2026-11-24T06:00:00Z",rule=eventSeriesRule({frequency:"weekly",count:5},start)!;
  const root={id:"old-root",networkId:"network",type:"event",title:"Meeting",description:"",status:"published",startsAt:start,endsAt:null,data:{eventSeriesRule:rule,eventSeriesTemplate:{startsAt:start,endsAt:null,title:"Meeting",description:"",data:{}}}} as any;
  store.networkContents.set(root.id,root);
  expect(materializeEventSeries(store,root,new Date("2027-01-01"))).toBe(2);
  expect([...store.networkContents.values()].filter(e=>e.id!==root.id).every(e=>Date.parse(e.startsAt!)>Date.now())).toBe(true);
 });
});
