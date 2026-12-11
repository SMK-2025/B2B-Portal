import type {PortalStore} from '../core/portal.store';
import type {CampaignVisit} from './campaign-ledger';

export function campaignOverview(visits:CampaignVisit[],spend:Array<{campaign:string;cents:number}>,store:PortalStore,calendarPaid:string[]|null){
 const orders=[...store.networkOrders.values()].filter(o=>o.kind==='member_annual'&&!o.cityExpansion);
 const groups=[...new Set([...visits.map(v=>v.campaign),...spend.map(s=>s.campaign)])].map(campaign=>{
  const items=visits.filter(v=>v.campaign===campaign),users=new Set(items.map(v=>v.user_id).filter(id=>id&&store.users.get(id)?.accountRole==='user'));
  const relevant=orders.filter(o=>{const v=items.find(v=>v.user_id===o.orderedByUserId);return users.has(o.orderedByUserId)&&v&&Date.parse(o.submittedAt)>=Date.parse(v.created_at)&&Date.parse(o.submittedAt)<=Date.parse(v.created_at)+30*86400000;});
  const booked=new Set(relevant.map(o=>o.orderedByUserId));
  const mandate=new Set(relevant.filter(o=>o.sepa?.mandateId&&o.sepa.paymentMethodId&&['collecting','active','completed','payment_failed'].includes(o.sepa.status)).map(o=>o.orderedByUserId));
  const paymentKnown=calendarPaid!==null||!relevant.some(o=>o.sepa?.calendarPlan);
  const paid=new Set(relevant.filter(o=>{
   if(o.sepa){if(o.sepa.status==='review')return false;
    return o.sepa.calendarPlan?calendarPaid?.includes(o.id):o.sepa.invoices.some(i=>i.status==='paid'&&i.amount>0);}
   return o.paymentStatus==='paid'&&!!o.paidAt&&(o.grossCents||0)>0;
  }).map(o=>o.orderedByUserId));
  const entries=spend.filter(s=>s.campaign===campaign),cents=entries.reduce((sum,s)=>sum+Number(s.cents),0);
  return {campaign,visits:items.length,registrationStarted:items.filter(v=>v.registration_started_at).length,registered:users.size,verified:[...users].filter(id=>store.users.get(id!)?.emailVerifiedAt).length,booked:booked.size,mandate:mandate.size,paid:paymentKnown?paid.size:null,spendCents:entries.length?cents:null,costPerPaidCents:entries.length&&paymentKnown&&paid.size?Math.round(cents/paid.size):null,spendDays:entries.length};
 });
 return {groups,paymentReadReady:calendarPaid!==null,unassignedRegistrations:[...store.users.values()].filter(u=>u.accountRole==='user'&&Date.parse(u.createdAt)>=Date.now()-30*86400000&&!visits.some(v=>v.user_id===u.id)).length};
}
