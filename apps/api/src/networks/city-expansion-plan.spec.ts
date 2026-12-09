import {describe,it,expect} from "vitest";
import {cityExpansionPlan,type CityExpansionInput,type ExistingCityBooking,type ExistingCityInvoice} from "./city-expansion-plan";

const catalog=Array.from({length:80},(_,i)=>"city-"+String(i+1).padStart(2,"0"));
const booking=(overrides:Partial<ExistingCityBooking>={}):ExistingCityBooking=>({orderId:"old",kind:"city",citySlugs:[catalog[0]],nationwide:false,from:"2026-06-01",until:"2027-06-01",revision:"old-revision",...overrides});
const invoice=(overrides:Partial<ExistingCityInvoice>={}):ExistingCityInvoice=>({orderId:"old",invoiceId:"UN-0000001",from:"2026-12-01",until:"2027-01-01",netCents:990,vatCents:188,grossCents:1178,status:"paid",...overrides});
const input=(overrides:Partial<CityExpansionInput>={}):CityExpansionInput=>({accountId:"account",startsOn:"2026-12-09",activeCitySlugs:catalog,additionalCitySlugs:[catalog[1]],blockedCitySlugs:[],existingBookings:[booking()],existingInvoices:[],...overrides});

describe("existing-account city expansion: new common twelve-month term",()=>{
  it("renews all selected city memberships from expansion day, not the old expiry",()=>{
    const p=cityExpansionPlan(input());
    expect(p.startsOn).toBe("2026-12-09");expect(p.endsBefore).toBe("2027-12-09");
    expect(p.minimumTermMonths).toBe(12);expect(p.selectedSlugs).toEqual(catalog.slice(0,2));
    expect(p.monthlyNetCents).toBe(1980);expect(p.sourceRevisions).toEqual([{orderId:"old",revision:"old-revision"}]);
  });
  it.each([[1,990,false],[5,4950,false],[9,8910,false],[10,14900,true],[80,14900,true]])("uses %i cities, %i cents and nationwide=%s",(count,cents,all)=>{
    const p=cityExpansionPlan(input({existingBookings:[],additionalCitySlugs:catalog.slice(0,count)}));
    expect(p.monthlyNetCents).toBe(cents);expect(p.nationwide).toBe(all);expect(p.coveredSlugs).toHaveLength(all?80:count);
  });
  it("counts old cities toward nationwide access at the tenth city",()=>{
    const p=cityExpansionPlan(input({existingBookings:[booking({citySlugs:catalog.slice(0,9)})],additionalCitySlugs:[catalog[9]]}));
    expect(p.monthlyNetCents).toBe(14900);expect(p.coveredSlugs).toEqual(catalog);expect(p.endsBefore).toBe("2027-12-09");
  });
  it("never renews or credits club/private contracts when a club member adds cities",()=>{
    const old=input({existingBookings:[booking({kind:"club",citySlugs:["bayer04leverkusen"]}),booking({orderId:"private",kind:"private",citySlugs:["private"]})],existingInvoices:[invoice()]});
    const before=JSON.stringify(old),p=cityExpansionPlan(old);
    expect(p.selectedSlugs).toEqual([catalog[1]]);expect(p.monthlyNetCents).toBe(990);expect(p.credits).toEqual([]);expect(p.sourceRevisions).toEqual([]);
    expect(JSON.stringify(old)).toBe(before);
  });
  it("credits only the unused paid calendar-day share, with exact integer rounding",()=>{
    const p=cityExpansionPlan(input({existingInvoices:[invoice()]}));
    expect(p.credits).toEqual([{orderId:"old",invoiceId:"UN-0000001",from:"2026-12-09",until:"2027-01-01",netCents:735,vatCents:139,grossCents:874}]);
    expect(p.remainingGrossCents+p.creditGrossCents).toBe(p.calendar.grossCents);
    expect(p.requiresCreditNotes).toBe(true);
  });
  it("credits a prepaid future month in full, without rewriting the receipt",()=>{
    const v=input({existingInvoices:[invoice({from:"2027-01-01",until:"2027-02-01"})]});
    const before=JSON.stringify(v),p=cityExpansionPlan(v);
    expect(p.creditGrossCents).toBe(1178);expect(p.creditNetCents).toBe(990);expect(JSON.stringify(v)).toBe(before);
  });
  it("ignores already consumed invoice periods",()=>{
    expect(cityExpansionPlan(input({existingInvoices:[invoice({from:"2026-11-01",until:"2026-12-01",status:"open"})]})).credits).toEqual([]);
  });
  it.each(["processing","open","review"] as const)("blocks ambiguous overlapping %s payments instead of charging twice",status=>{
    expect(()=>cityExpansionPlan(input({existingInvoices:[invoice({status})]}))).toThrow(/abgleichen/);
  });
  it("does not silently reuse the same invoice twice",()=>{
    expect(()=>cityExpansionPlan(input({existingInvoices:[invoice(),invoice()]}))).toThrow(/doppelt/);
  });
  it("rejects overlapping receipts even when their invoice IDs are different",()=>{
    expect(()=>cityExpansionPlan(input({existingInvoices:[invoice(),invoice({invoiceId:"other"})]}))).toThrow(/überschneiden/);
  });
  it("never silently drops an unavailable city from an active contract",()=>{
    expect(()=>cityExpansionPlan(input({existingBookings:[booking({citySlugs:["unavailable"]})]}))).toThrow(/verfügbare/);
  });
  it("rejects inconsistent invoice totals, unsafe amounts and periods outside the contract",()=>{
    for(const i of [invoice({grossCents:1179}),invoice({netCents:NaN}),invoice({vatCents:-1}),invoice({from:"2025-01-01"})])
      expect(()=>cityExpansionPlan(input({existingInvoices:[i]}))).toThrow();
  });
  it.each([[],null,"all",[catalog[1],catalog[1]],[catalog[0]],["bayer04leverkusen"],["private"],[null]])("rejects an invalid or already booked selection %j",selection=>{
    expect(()=>cityExpansionPlan(input({additionalCitySlugs:selection}))).toThrow();
  });
  it("does not bypass an explicit block through checkout or a nationwide package",()=>{
    expect(()=>cityExpansionPlan(input({blockedCitySlugs:[catalog[1]]}))).toThrow(/Zugangssperre/);
    const p=cityExpansionPlan(input({additionalCitySlugs:catalog.slice(1,10),blockedCitySlugs:[catalog[70]]}));
    expect(p.nationwide).toBe(true);expect(p.blockedSlugs).toEqual([catalog[70]]);
  });
  it("refuses an unnecessary expansion of an existing nationwide membership",()=>{
    expect(()=>cityExpansionPlan(input({existingBookings:[booking({nationwide:true})]}))).toThrow(/bereits alle/);
  });
  it("does not renew expired bookings or disturb previously scheduled future contracts",()=>{
    const p=cityExpansionPlan(input({existingBookings:[booking({until:"2026-12-09"})]}));
    expect(p.selectedSlugs).toEqual([catalog[1]]);expect(p.sourceRevisions).toEqual([]);
    expect(()=>cityExpansionPlan(input({existingBookings:[booking({from:"2027-01-01"})]}))).toThrow(/zukünftige/);
  });
  it("invalidates an offer when its account, date, old contract or paid invoice changes",()=>{
    const base=cityExpansionPlan(input()).quoteHash;
    for(const change of [{accountId:"other"},{startsOn:"2026-12-10"},{existingBookings:[booking({revision:"changed"})]},{existingInvoices:[invoice()]}])
      expect(cityExpansionPlan(input(change)).quoteHash).not.toBe(base);
  });
  it("is deterministic for reordered, identical source data",()=>{
    const a=booking(),b=booking({orderId:"other",citySlugs:[catalog[2]]});
    expect(cityExpansionPlan(input({existingBookings:[a,b]})).quoteHash).toBe(cityExpansionPlan(input({existingBookings:[b,a],activeCitySlugs:[...catalog].reverse()})).quoteHash);
  });
  it("handles leap days and daylight saving as calendar days",()=>{
    const p=cityExpansionPlan(input({startsOn:"2028-02-29",existingBookings:[]}));
    expect(p.endsBefore).toBe("2029-02-28");expect(p.calendar.periods[0]).toMatchObject({days:1,calendarDays:29});
  });
  it("never silently cuts off a longer prepaid legacy contract",()=>{
    expect(()=>cityExpansionPlan(input({existingBookings:[booking({until:"2028-01-01"})]}))).toThrow(/verbleibenden Ansprüche/);
  });
  it("exposes a surplus as a refund for review, never a negative debit",()=>{
    const p=cityExpansionPlan(input({existingInvoices:[invoice({from:"2026-06-01",until:"2027-06-01",netCents:100000,vatCents:19000,grossCents:119000})]}));
    expect(p.remainingGrossCents).toBe(0);expect(p.refundGrossCents).toBeGreaterThan(0);
  });
});
