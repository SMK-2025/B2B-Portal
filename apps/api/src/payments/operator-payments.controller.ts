import {Controller,Get,Headers,Param,ForbiddenException,NotFoundException} from '@nestjs/common';
import {AuthService} from '../auth/auth.service';
import {PortalStore} from '../core/portal.store';
import {CalendarLedger} from './calendar-ledger';
import {operatorPaymentSummary} from './operator-payments';
@Controller('payments/operator/networks')
export class OperatorPaymentsController {
 constructor(private readonly auth:AuthService,private readonly store:PortalStore,private readonly ledger:CalendarLedger){}
 @Get(':id') async overview(@Headers('authorization') token:string|undefined,@Param('id') networkId:string){
  if(this.auth.authenticate(token).accountRole!=='platform_admin')throw new ForbiddenException('Nur der Betreiber darf die Zahlungsübersicht öffnen.');
  if(!this.store.networks.has(networkId))throw new NotFoundException('Netzwerk nicht gefunden.');
  const orders=[...this.store.networkOrders.values()].filter(o=>o.kind==='member_annual'&&(o.networkId===networkId||o.cityPackage?.networkIds.includes(networkId)||o.cityExpansion&&this.store.networkMemberships.some(m=>m.id===o.cityExpansion!.sourceMembershipId&&m.networkId===networkId)));
  const ids=orders.map(o=>o.id);
  const collections=ids.length?await this.ledger.internalQuery('SELECT order_id,collection_key,status,payload FROM b2b_calendar_collections WHERE order_id=ANY($1::text[])',[ids]):[];
  const review=ids.length?await this.ledger.internalQuery("SELECT order_id FROM b2b_calendar_invoices WHERE order_id=ANY($1::text[]) AND status='review' UNION SELECT id AS order_id FROM b2b_city_expansions WHERE id=ANY($1::text[]) AND status='review' UNION SELECT expansion_id AS order_id FROM b2b_city_credit_documents WHERE expansion_id=ANY($1::text[]) AND status='review' UNION SELECT order_id FROM b2b_invoices WHERE order_id=ANY($1::text[]) AND status='review'",[ids]):[];
  return {checkedAt:new Date().toISOString(),payments:orders.map(o=>{
   const u=this.store.users.get(o.orderedByUserId);
   return {id:o.id,userId:o.orderedByUserId,name:u?[u.firstName,u.lastName].join(' '):'Zugang nicht mehr vorhanden',email:u?.email||o.invoiceEmail,company:o.invoiceCompany,network:this.store.networks.get(o.networkId)?.name||'',scope:o.cityPackage?.nationwide?'Alle Stadtnetzwerke':o.cityPackage?`${o.cityPackage.networkIds.length} Stadtnetzwerke`:this.store.networks.get(o.networkId)?.name||'',monthlyNetCents:o.monthlyNetCents,submittedAt:o.submittedAt,startsAt:o.serviceStartsAt,endsAt:o.serviceEndsAt,...operatorPaymentSummary(o,collections.filter(c=>c.order_id===o.id),review.some(r=>r.order_id===o.id))};
  }).sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt))};
 }
}
