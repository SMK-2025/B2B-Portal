import {describe,it,expect} from "vitest";
import {PDFDocument} from "pdf-lib";
import {attendancePdf,pdfAttendanceSelection} from "./attendance-pdf";
const rows=[{memberName:"Mara Müller",organizationName:"Hotelbedarf GmbH",response:"registered" as const,attendance:"pending" as const,companionCount:1,guestNames:["Alex Groß"]},{memberName:"Ben",organizationName:"Beratung",response:"declined" as const,attendance:"absent" as const,companionCount:0,guestNames:[]}];
describe("real PDF-only attendance downloads",()=>{
 it("applies server-side response, attendance and search filters",()=>{
  expect(pdfAttendanceSelection(rows,{response:"registered",attendance:"pending",search:"HOTEL"}).rows).toEqual([rows[0]]);
  expect(pdfAttendanceSelection(rows,{response:"pending"}).rows).toEqual([]);
  expect(()=>pdfAttendanceSelection(rows,{attendance:"forged"})).toThrow();
  expect(()=>pdfAttendanceSelection(rows,{search:"x".repeat(201)})).toThrow();
 });
 it("creates a genuine PDF with embedded fonts and a meaningful title",async()=>{
  const file=await attendancePdf({networkName:"Testnetzwerk",title:"Unternehmertreffen Düsseldorf",startsAt:"2026-12-22T10:00:00Z",filterLabel:"Nur Zusagen",rows});
  expect(Buffer.from(file).subarray(0,5).toString()).toBe("%PDF-");
  const doc=await PDFDocument.load(file);expect(doc.getPageCount()).toBe(1);expect(doc.getTitle()).toContain("Düsseldorf");
 });
 it("paginates long rosters and oversized guest lists instead of clipping them",async()=>{
  const many=Array.from({length:75},(_,i)=>({...rows[0],memberName:"Mitglied "+i,organizationName:"Ein Unternehmen mit einem sehr langen Namen für den Umbruchtest",guestNames:i===0?Array.from({length:20},(_,j)=>"Sehr langer Gastname "+j+" mit weiteren Namensbestandteilen ".repeat(12)):rows[0].guestNames}));
  const file=await attendancePdf({networkName:"Testnetzwerk",title:"Großes Netzwerktreffen",filterLabel:"Alle",rows:many});
  expect((await PDFDocument.load(file)).getPageCount()).toBeGreaterThan(3);
 });
});
