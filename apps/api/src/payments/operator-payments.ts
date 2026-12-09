import type {NetworkOrderRecord} from '../core/domain';
export const PAYMENT_LABELS={review:'Klärung erforderlich',cancelled:'Beendet / ersetzt',booking_started:'Buchung begonnen',mandate_open:'SEPA-Mandat offen',processing:'Zahlung in Bearbeitung',failed:'Zahlung fehlgeschlagen',overdue:'Zahlung überfällig',paid:'Vollständig bezahlt',current:'Bisher fällige Beiträge bezahlt',scheduled:'SEPA aktiv · nächste Zahlung geplant',open:'Zahlung offen'} as const;
export type PaymentState=keyof typeof PAYMENT_LABELS;
type Collection={status:string;payload:{grossCents:number;collectOn:string};order_id:string;collection_key?:string};
export function operatorPaymentSummary(o:NetworkOrderRecord,collections:Collection[],review=false,now=new Date()){
 const cents=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:0;
 const s=o.sepa,calendar=s?.calendarPlan;
 const total=calendar?calendar.periods.reduce((n,p)=>n+cents(p.grossCents),0):cents(o.grossCents);
 const credit=calendar?Math.min(total,cents(o.cityExpansion?.creditGrossCents)):0;
 const payable=Math.max(0,total-credit);
 const received=s?(calendar?collections.filter(c=>c.status==='paid').reduce((n,c)=>n+cents(c.payload.grossCents),0):s.invoices.filter(i=>i.status==='paid').reduce((n,i)=>n+cents(i.amount),0)):(o.paymentStatus==='paid'?payable:0);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const uncreatedDue=calendar?.collections.filter(g=>g.collectOn<=today&&!collections.some(c=>c.collection_key===g.key||c.payload.collectOn===g.collectOn)).reduce((n,g)=>n+cents(g.grossCents),0)||0;
 const due=uncreatedDue+collections.filter(c=>c.status!=='paid'&&c.payload.collectOn<=today).reduce((n,c)=>n+cents(c.payload.grossCents),0);
 const next=collections.filter(c=>!['paid','failed','review'].includes(c.status)).map(c=>c.payload.collectOn).sort()[0]||calendar?.collections.find(c=>c.collectOn>today)?.collectOn||null;
 let state:PaymentState='open';
 if(review||s?.lastSyncError||s?.error||s?.status==='review'||o.cityExpansion?.state==='review'||collections.some(c=>c.status==='review'))state='review';
 else if(o.cityReplacedBy||['cancelled','rejected'].includes(o.status)||o.cityExpansion?.state==='expired'||s?.status==='cancelled')state='cancelled';
 else if(s?.status==='mandate_pending'||s&&!s.mandateId)state='mandate_open';
 else if(o.status==='submitted')state='booking_started';
 else if(s?.status==='payment_failed'||collections.some(c=>c.status==='failed'))state='failed';
 else if(collections.some(c=>['processing','creating'].includes(c.status)))state='processing';
 else if(s&&received>=payable&&(payable>0||credit===total)&&(!calendar||calendar.periods.length>0))state='paid';
 else if(!s&&o.paymentStatus==='paid')state='paid';
 else if(!s&&(o.paymentStatus==='overdue'||o.paymentDueAt&&Date.parse(o.paymentDueAt)<now.getTime()))state='overdue';
 else if(s&&due>0)state='open';
 else if(s)state=received>0?'current':'scheduled';
 return {state,label:PAYMENT_LABELS[state],plan:s?'sepa_monthly':'invoice',totalGrossCents:total,creditGrossCents:credit,paidGrossCents:received,remainingGrossCents:Math.max(0,payable-received),dueGrossCents:s?due:state==='paid'?0:payable,nextCollectionOn:next,mandate:s?(s.mandateId?'erteilt':'offen'):'nicht erforderlich',lastSyncedAt:s?.lastSyncedAt||null};
}
