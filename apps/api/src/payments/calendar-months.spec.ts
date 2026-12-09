import {describe,it,expect} from "vitest";
import {calendarSepaPlan,berlinCalendarDate,addCalendarMonths,lastFridayBeforeMonth} from "./calendar-months";
describe("calendar-month SEPA plan: exact twelve-month contract",()=>{
  it("prorates the first and last month without extending the contract",()=>{
    const p=calendarSepaPlan("2026-12-07",990);
    expect(p.endsBefore).toBe("2027-12-07");expect(p.periods).toHaveLength(13);
    expect(p.periods[0]).toMatchObject({from:"2026-12-07",until:"2027-01-01",days:25,calendarDays:31,netCents:798,vatCents:152,grossCents:950,invoiceOn:"2026-12-07",collectOn:"2026-12-09"});
    expect(p.periods.at(-1)).toMatchObject({from:"2027-12-01",until:"2027-12-07",days:6,netCents:192,vatCents:36,grossCents:228});
    expect(p.grossCents).toBe(14136);expect(p.periods.slice(1,-1).every(x=>x.grossCents===1178)).toBe(true);
  });
  it("has twelve full invoices for a signup on the first day",()=>{
    const p=calendarSepaPlan("2027-01-01",990);expect(p.periods).toHaveLength(12);expect(p.endsBefore).toBe("2028-01-01");
    expect(p.periods.every(x=>x.days===x.calendarDays&&x.netCents===990&&x.grossCents===1178)).toBe(true);
  });
  it("uses calendar days rather than elapsed hours across both DST transitions",()=>{
    const p=calendarSepaPlan("2027-02-20",14900);
    expect(p.periods.find(x=>x.key==="2027-03")).toMatchObject({days:31,calendarDays:31,netCents:14900});
    expect(p.periods.find(x=>x.key==="2027-10")).toMatchObject({days:31,calendarDays:31,netCents:14900});
    expect(berlinCalendarDate("2026-12-31T23:30:00Z")).toBe("2027-01-01");
  });
  it("handles leap years and clamps an anniversary only when the day does not exist",()=>{
    expect(addCalendarMonths("2024-02-29",12)).toBe("2025-02-28");
    const p=calendarSepaPlan("2024-02-29",990);expect(p.periods[0]).toMatchObject({days:1,calendarDays:29,netCents:34});
    expect(p.periods.at(-1)).toMatchObject({until:"2025-02-28",days:27,calendarDays:28,netCents:955});
  });
  it.each(["2026-01-31","2026-04-30","2028-02-15","2027-12-15"])("covers every service day exactly once: %s",start=>{
    const p=calendarSepaPlan(start,990);expect(p.periods[0].from).toBe(start);expect(p.periods.at(-1)?.until).toBe(p.endsBefore);
    expect(new Set(p.periods.map(x=>x.key)).size).toBe(p.periods.length);
    p.periods.forEach((v,i)=>{if(i)expect(v.from).toBe(p.periods[i-1].until);expect(v.collectOn>=v.invoiceOn).toBe(true);expect(v.grossCents).toBe(v.netCents+v.vatCents);});
    expect(p.grossCents).toBe(p.periods.reduce((n,v)=>n+v.grossCents,0));
  });
  it.each([0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])("rejects unsafe monetary input %s",n=>{expect(()=>calendarSepaPlan("2027-01-01",n)).toThrow();});
  it("rejects invalid dates",()=>{expect(()=>calendarSepaPlan("2027-02-30",990)).toThrow();});
  it("flags very small partial months instead of attempting an invalid debit",()=>{
    const p=calendarSepaPlan("2026-12-31",990);
    expect(p.periods[0].grossCents).toBe(38);expect(p.minimumCollectionCents).toBe(50);expect(p.requiresCombinedCollection).toBe(true);
    expect(calendarSepaPlan("2026-12-07",990).requiresCombinedCollection).toBe(true);
  });
  it("collects December 22 through January together, then February on January's last Friday",()=>{
    const p=calendarSepaPlan("2026-12-22",990);
    expect(p.collections[0]).toMatchObject({periodKeys:["2026-12","2027-01"],invoiceOn:"2026-12-22",collectOn:"2026-12-24"});
    expect(p.collections[1]).toMatchObject({periodKeys:["2027-02"],collectOn:"2027-01-29",invoiceOn:"2027-01-22"});
    expect(p.collections.reduce((n,c)=>n+c.grossCents,0)).toBe(p.grossCents);
  });
  it("uses the last Friday even in leap years and across year boundaries",()=>{
    expect(lastFridayBeforeMonth("2027-02-01")).toBe("2027-01-29");
    expect(lastFridayBeforeMonth("2027-01-01")).toBe("2026-12-25");
    expect(lastFridayBeforeMonth("2024-03-01")).toBe("2024-02-23");
  });
  it.each(["2026-12-31","2027-01-02","2027-04-30"])("combines collections, not invoices or prices: %s",start=>{
    const p=calendarSepaPlan(start,990);
    expect(p.collections.every(c=>c.grossCents>=50)).toBe(true);
    expect(p.collections.reduce((n,c)=>n+c.grossCents,0)).toBe(p.grossCents);
    expect(p.collections.flatMap(c=>c.periodKeys).sort()).toEqual(p.periods.map(p=>p.key).sort());
    expect(p.collections.some(c=>c.periodKeys.length>1)).toBe(true);
    expect(p.periods).toHaveLength(13);
  });
});
