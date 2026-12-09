import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {PortalStore} from "../core/portal.store";
import {AuthService} from "../auth/auth.service";
import {CalendarLedger} from "./calendar-ledger";
import {CityExpansionService} from "./city-expansion.service";
import {CITY_NETWORKS} from "../networks/city-networks";
import {defaultCityContributionSettings} from "../networks/member-contribution";
import type {NetworkRecord,NetworkOrderRecord,NetworkMembershipRecord} from "../core/domain";
import {berlinMidnight} from "../networks/invoice-schedule";

beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
function fixture(){
  const store=new PortalStore();store.users.clear();store.networks.clear();store.networkOrders.clear();store.organizations.clear();store.networkMemberships.splice(0);
  const user={id:"own",email:"own@example.test",passwordHash:"unchanged",firstName:"Own",lastName:"Member",accountRole:"user",emailVerifiedAt:new Date().toISOString(),createdAt:new Date().toISOString()} as const;
  store.users.set(user.id,{...user});store.users.set("foreign",{...user,id:"foreign",email:"foreign@example.test"});
  const auth={authenticate:(h:string|undefined)=>{if(!h||!store.users.has(h))throw Error("unauthorized");return store.users.get(h)!;}} as unknown as AuthService;
  const now=new Date().toISOString();
  const cities=CITY_NETWORKS.map(v=>{const n={id:v.key,slug:v.slug,name:v.city,status:"active",settings:{},createdAt:now,updatedAt:now} as NetworkRecord;n.settings=defaultCityContributionSettings(n);store.networks.set(n.id,n);return n;});
  store.networks.set("club",{id:"club",slug:"bayer04leverkusen",name:"Bayer 04",status:"active",settings:{}} as NetworkRecord);
  function company(id:string,source?:string){store.organizations.set(id,{id,legalName:id+" GmbH",displayName:id,role:"both",websiteUrl:null,emailDomain:null,reviewStatus:"approved",approvedAt:now,submittedAt:null,createdAt:now,...(source?{cityProfileSourceId:source}:{})});}
  company("company");company("foreign-company");
  function member(id:string,userId="own",networkId="club",organizationId="company",patch:Partial<NetworkMembershipRecord>={}){
    const m={id,userId,networkId,organizationId,role:"member",status:"active",invitedByUserId:null,reviewedByUserId:null,reviewedAt:now,createdAt:now,updatedAt:now,...patch} as NetworkMembershipRecord;store.networkMemberships.push(m);return m;
  }
  member("source");member("foreign-source","foreign","club","foreign-company");
  const ledger={ready:true,invoices:vi.fn().mockResolvedValue([]),collections:vi.fn().mockResolvedValue([]),annualInvoicesForExpansion:vi.fn().mockResolvedValue([]),replacementOrder:vi.fn().mockResolvedValue(undefined),billingFingerprint:vi.fn().mockResolvedValue("a".repeat(64))};
  const service=new CityExpansionService(store,auth,ledger as unknown as CalendarLedger);
  const persist=vi.spyOn(store,"persist").mockResolvedValue();
  function order(patch:Partial<NetworkOrderRecord>={}){
    const o={id:"old-order",kind:"member_annual",status:"accepted",networkId:cities[0].id,orderedByUserId:"own",organizationId:"company",membershipId:"city-source",monthlyNetCents:990,grossCents:14136,serviceStartsAt:berlinMidnight("2026-06-01"),serviceEndsAt:berlinMidnight("2027-06-01"),paymentPlan:"sepa_monthly",paymentStatus:"open",sepa:{status:"active",calendarPlan:{},invoices:[]},...patch} as NetworkOrderRecord;
    store.networkOrders.set(o.id,o);return o;
  }
  const quote=(patch:Record<string,unknown>={})=>service.quote("own",{sourceMembershipId:"source",additionalCitySlugs:[cities[1].slug],...patch});
  return {store,user,service,ledger,persist,cities,company,member,order,quote};
}
describe("account-bound city expansion proposals",()=>{
  it("offers only active cities and never exposes another member's identity or records",async()=>{
    const f=fixture(),sources=f.service.sources("own");
    expect(sources).toEqual([{membershipId:"source",networkId:"club",company:"company",network:"Bayer 04"}]);
    const before=f.store.snapshot(),p=await f.quote();
    expect(p.selectedSlugs).toEqual([f.cities[1].slug]);expect(p.monthlyNetCents).toBe(990);expect(p.bookingEnabled).toBe(false);
    expect(p.endsBefore).toBe("2027-12-09");expect(f.store.snapshot()).toBe(before);expect(f.persist).not.toHaveBeenCalled();
    expect(f.ledger.invoices).not.toHaveBeenCalled();expect(f.ledger.annualInvoicesForExpansion).not.toHaveBeenCalled();
  });
  it("rejects a foreign membership before reading billing data",async()=>{
    const f=fixture();await expect(f.quote({sourceMembershipId:"foreign-source"})).rejects.toThrow(/eigenen/);
    expect(f.ledger.invoices).not.toHaveBeenCalled();
  });
  it.each(["visitor","unverified","operator","suspended"])("blocks %s access",async mode=>{
    const f=fixture(),u=f.store.users.get("own")!;
    if(mode==="visitor")u.visitorNetworkId="club";
    if(mode==="unverified")u.emailVerifiedAt=null;
    if(mode==="operator")u.accountRole="platform_admin";
    if(mode==="suspended")f.store.networkMemberships.find(m=>m.id==="source")!.status="suspended";
    await expect(f.quote()).rejects.toThrow();expect(f.persist).not.toHaveBeenCalled();
  });
  it("keeps complimentary city access separate and never sells it again",async()=>{
    const f=fixture();f.company("city-company","company");f.member("included","own",f.cities[0].id,"city-company",{complimentaryAccess:true,cityAccess:{sourceMembershipId:"source",reason:"club_city"}});
    const options=f.service.options("own","included");
    expect(options.sourceMembershipId).toBe("source");expect(options.cities.find(n=>n.slug===f.cities[0].slug)!.status).toBe("included");
    await expect(f.quote({additionalCitySlugs:[f.cities[0].slug]})).rejects.toThrow(/bereits ohne/);
    expect((await f.quote()).monthlyNetCents).toBe(990);
  });
  it("honors local blocks even when the blocked city belongs to another company",async()=>{
    const f=fixture();f.member("blocked","own",f.cities[1].id,"foreign-company",{status:"suspended"});
    expect(f.service.options("own","source").cities.find(n=>n.slug===f.cities[1].slug)!.status).toBe("blocked");
    await expect(f.quote()).rejects.toThrow(/Zugangssperre/);
  });
  it("does not mix two companies on the same personal account",async()=>{
    const f=fixture();f.member("second-company","own",f.cities[0].id,"foreign-company");f.order({organizationId:"foreign-company"});
    const p=await f.quote();expect(p.monthlyNetCents).toBe(990);expect(p.sourceRevisions).toEqual([]);expect(f.ledger.invoices).not.toHaveBeenCalled();
  });
  it("combines the current paid city selection with the additions",async()=>{
    const f=fixture();f.order();const p=await f.quote();expect(p.monthlyNetCents).toBe(1980);expect(p.sourceRevisions).toHaveLength(1);
    expect(p.selectedSlugs).toEqual([f.cities[0].slug,f.cities[1].slug].sort());
  });
  it("does not mistake an expired paid membership or a stale package grant for free access",async()=>{
    const f=fixture();f.member("expired-city","own",f.cities[0].id);f.order({serviceEndsAt:berlinMidnight("2026-12-01")});
    f.company("stale-package-company","company");f.member("stale-package","own",f.cities[2].id,"stale-package-company",{complimentaryAccess:true,cityAccess:{sourceMembershipId:"expired-city",reason:"package",sourceOrderId:"old-order"}});
    const options=f.service.options("own","source");
    expect(options.cities.find(n=>n.slug===f.cities[0].slug)!.status).toBe("available");
    expect(options.cities.find(n=>n.slug===f.cities[2].slug)!.status).toBe("available");
    expect((await f.quote({additionalCitySlugs:[f.cities[0].slug]})).monthlyNetCents).toBe(990);
  });
  it("uses canonical paid receipt values and counts a joined receipt only once",async()=>{
    const f=fixture(),o=f.order();
    const payload={order:{id:o.id,orderedByUserId:"own",annualNetCents:990,vatCents:188,grossCents:1178},calendar:{from:"2026-12-01",until:"2027-01-01"}};
    f.ledger.invoices.mockResolvedValue([{id:"receipt",period_key:"2026-12",payload,status:"sent"}]);
    f.ledger.collections.mockResolvedValue([{status:"paid",payload:{periodKeys:["2026-12","2027-01"]}}]);
    const p=await f.quote();expect(p.creditGrossCents).toBe(874);expect(p.requiresCreditNotes).toBe(true);
    expect(f.persist).not.toHaveBeenCalled();
  });
  it.each(["creating","processing","failed","review"])("stops at a %s collection without touching Stripe",async status=>{
    const f=fixture();f.order();f.ledger.collections.mockResolvedValue([{status,payload:{periodKeys:[]}}]);
    await expect(f.quote()).rejects.toThrow(/Abgleich/);expect(f.persist).not.toHaveBeenCalled();
  });
  it("does not trust an invoice with a foreign owner even under an owned order ID",async()=>{
    const f=fixture();f.order();f.ledger.invoices.mockResolvedValue([{id:"wrong",payload:{calendar:{from:"2026-12-01",until:"2027-01-01"},order:{id:"old-order",orderedByUserId:"foreign"}}}]);
    await expect(f.quote()).rejects.toThrow(/zugeordnet/);
  });
  it("reads historical JSON-string annual receipts but never rewrites them",async()=>{
    const f=fixture(),o=f.order({paymentPlan:undefined,sepa:undefined,paymentStatus:"paid"});
    const row={id:"annual",status:"sent",payload:JSON.stringify({order:{...o,annualNetCents:11880,vatCents:2257,grossCents:14137}})};
    f.ledger.annualInvoicesForExpansion.mockResolvedValue([row]);const before=JSON.stringify(row),p=await f.quote();
    expect(p.creditGrossCents).toBeGreaterThan(0);expect(p.credits[0].invoiceId).toBe("annual");expect(JSON.stringify(row)).toBe(before);
  });
  it("refuses an unpaid or malformed historical annual receipt",async()=>{
    const f=fixture();f.order({paymentPlan:undefined,sepa:undefined,paymentStatus:"open"});
    await expect(f.quote()).rejects.toThrow(/Jahresbuchung/);
    f.store.networkOrders.get("old-order")!.paymentStatus="paid";f.ledger.annualInvoicesForExpansion.mockResolvedValue([{id:"bad",status:"sent",payload:"{"}]);
    await expect(f.quote()).rejects.toThrow(/gelesen/);
  });
  it("does not silently override changed city prices or promotional conditions",async()=>{
    const f=fixture();f.cities[1].settings.memberContribution!.minimumMonthlyNetCents=3900;
    await expect(f.quote()).rejects.toThrow(/abweichende Konditionen/);
  });
  it("binds proposals to the exact source membership and current policy",async()=>{
    const f=fixture(),a=await f.quote();f.cities[1].settings.memberBilling!.automaticInvoices=true;
    expect((await f.quote()).quoteHash).not.toBe(a.quoteHash);
  });
  it("does not read billing storage until it is ready",async()=>{
    const f=fixture();f.ledger.ready=false;await expect(f.quote()).rejects.toThrow(/derzeit/);expect(f.ledger.invoices).not.toHaveBeenCalled();
  });
  it("rejects malformed or duplicate selections before querying receipts",async()=>{
    const f=fixture();f.order();
    await expect(f.service.quote("own",null as any)).rejects.toThrow(/gültige/);
    await expect(f.quote({additionalCitySlugs:[f.cities[1].slug,f.cities[1].slug]})).rejects.toThrow(/eindeutige/);
    await expect(f.quote({additionalCitySlugs:["bayer04leverkusen"]})).rejects.toThrow(/aktive Stadtnetzwerke/);
    expect(f.ledger.invoices).not.toHaveBeenCalled();expect(f.ledger.replacementOrder).not.toHaveBeenCalled();
  });
});
