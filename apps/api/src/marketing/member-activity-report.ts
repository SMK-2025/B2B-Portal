import type {PortalStore} from '../core/portal.store';
import type {LoginReport} from './member-login-ledger';
export const MEMBER_STATES={email_open:'E-Mail offen',booking_open:'Buchung offen',sepa_open:'SEPA-Mandat offen',active:'Mitgliedschaft aktiv',payment_pending:'Zahlung in Bearbeitung',payment_failed:'Zahlung klären',setup:'Vom Betreiber eingerichtet',blocked:'Zugang gesperrt / beendet',visitor:'Besucherzugang',approval_pending:'Freigabe offen'};
type Payment={state:string;label:string};
export function memberActivityReport(store:PortalStore,logins:LoginReport,payments:Map<string,Payment>,query:Record<string,string>,now=Date.now()){
 const days=[1,7,30].includes(Number(query.days))?Number(query.days):30,from=now-days*86400000;
 const recent=(at?:string|null)=>Boolean(at&&Date.parse(at)>=from&&Date.parse(at)<=now);
 const normalize=(s:string)=>s.toLocaleLowerCase('de-DE');
 const search=normalize(String(query.search||'').trim().slice(0,120)),network=query.network||'',state=query.status||'',view=['new','logins'].includes(query.view)?query.view:'all';
 const allOrders=[...store.networkOrders.values()].filter(o=>o.kind==='member_annual').sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt));
 const invitations=[...store.networkContents.values()].filter(c=>c.data.kind==='network_invitation');
 const rows=[...store.users.values()].filter(u=>u.accountRole==='user').map(u=>{
  const memberships=store.networkMemberships.filter(m=>m.userId===u.id),orders=allOrders.filter(o=>o.orderedByUserId===u.id),invites=invitations.filter(i=>String(i.data.email||'').toLowerCase()===u.email.toLowerCase());
  const orgIds=new Set([...memberships.map(m=>m.organizationId),...store.memberships.filter(m=>m.userId===u.id).map(m=>m.organizationId),u.serviceSetup?.organizationId].filter(Boolean));
  const companies=[...new Set([...orgIds].map(id=>{const o=store.organizations.get(id!);return o?.networkProfile?.companyName||o?.displayName||o?.legalName||'';}).concat(orders.map(o=>o.invoiceCompany),invites.map(i=>String(i.data.company||'')))).values()].filter(Boolean);
  const networkIds=new Set(memberships.map(m=>m.networkId));
  for(const o of orders){networkIds.add(o.networkId);for(const id of o.cityPackage?.networkIds||[])networkIds.add(id);}
  for(const i of invites){networkIds.add(i.networkId);if(Array.isArray(i.data.cityNetworkSlugs))for(const slug of i.data.cityNetworkSlugs){const n=[...store.networks.values()].find(n=>n.slug===slug);if(n)networkIds.add(n.id);}}
  if(u.serviceSetup)networkIds.add(u.serviceSetup.networkId);if(u.visitorNetworkId)networkIds.add(u.visitorNetworkId);
  const networks=[...networkIds].flatMap(id=>{
   const n=store.networks.get(id);if(!n)return [];const m=memberships.find(m=>m.networkId===id);
   const status=m?({active:'Mitgliedschaft aktiv',pending:'Freigabe offen',suspended:'Gesperrt',rejected:'Abgelehnt',left:'Beendet'}[m.status]):'Ausgewählt / eingeladen';
   return [{id:n.id,name:n.name,slug:n.slug,status,active:m?.status==='active'&&['active','trial'].includes(n.status),networkBlocked:!['active','trial'].includes(n.status)}];
  }).sort((a,b)=>a.name.localeCompare(b.name,'de'));
  const latest=orders.find(o=>!o.cityReplacedBy&&!['cancelled','rejected'].includes(o.status)),payment=latest?payments.get(latest.id):undefined;
  const active=networks.some(n=>n.active),setup=Boolean(u.serviceSetup&&!u.serviceSetup.claimedAt),visitor=Boolean(u.visitorNetworkId||memberships.some(m=>m.role==='visitor'));
  let status:keyof typeof MEMBER_STATES='booking_open';
  if(setup)status='setup';else if(!u.emailVerifiedAt)status='email_open';else if(visitor)status='visitor';else if(latest?.sepa&&(latest.sepa.status==='mandate_pending'||!latest.sepa.mandateId))status='sepa_open';
  else if(payment&&['failed','review','overdue'].includes(payment.state))status='payment_failed';else if(payment?.state==='processing')status='payment_pending';else if(active)status='active';
  else if(invites.some(i=>i.data.admissionStatus==='pending')||memberships.some(m=>m.status==='pending'))status='approval_pending';else if(memberships.length&&memberships.every(m=>['suspended','left','rejected'].includes(m.status)))status='blocked';
  const count=logins.counts.find(c=>c.user_id===u.id)?.count||0;
  const periodCount=logins.ready&&(count>0||!recent(u.lastLoginAt))?count:null;
  return {id:u.id,name:[u.firstName,u.lastName].filter(Boolean).join(' ')||'Ohne Namensangabe',companies,createdAt:u.createdAt,registrationAt:setup?null:u.serviceSetup?.claimedAt||u.createdAt,setup,status,statusLabel:MEMBER_STATES[status],networks,lastLoginAt:u.lastLoginAt||null,loginCountTotal:u.loginCount??null,periodLoginCount:periodCount,paymentLabel:latest?(payment?.label||'Zahlungsstatus nicht verfügbar'):'Noch keine Buchung',newRegistration:!setup&&recent(u.serviceSetup?.claimedAt||u.createdAt),loggedIn:recent(u.lastLoginAt),_search:normalize([u.firstName,u.lastName,u.email,...companies].join(' '))};
 });
 const scoped=rows.filter(r=>(!network||r.networks.some(n=>n.id===network))&&(!state||r.status===state)&&(!search||r._search.includes(search)));
 const selected=scoped.filter(r=>view==='new'?r.newRegistration:view==='logins'?r.loggedIn:true).sort((a,b)=>view==='logins'?(b.lastLoginAt||'').localeCompare(a.lastLoginAt||''):(b.registrationAt||b.createdAt).localeCompare(a.registrationAt||a.createdAt));
 const pages=Math.max(1,Math.ceil(selected.length/20)),page=Math.min(pages,Math.max(1,Math.floor(Number(query.page)||1)));
 return {checkedAt:new Date(now).toISOString(),days,loginHistoryReady:logins.ready,loginHistoryStartedAt:logins.startedAt,summary:{accounts:scoped.length,newRegistrations:scoped.filter(r=>r.newRegistration).length,loggedInMembers:scoped.filter(r=>r.loggedIn).length,activeMembers:scoped.filter(r=>r.networks.some(n=>n.active)).length},networks:[...store.networks.values()].map(n=>({id:n.id,name:n.name})).sort((a,b)=>a.name.localeCompare(b.name,'de')),states:MEMBER_STATES,page,pages,total:selected.length,rows:selected.slice((page-1)*20,page*20).map(({_search,...r})=>r)};
}
