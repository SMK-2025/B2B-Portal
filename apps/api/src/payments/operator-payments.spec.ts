import {describe,it,expect,vi} from 'vitest';
import {operatorPaymentSummary} from './operator-payments';
import {OperatorPaymentsController} from './operator-payments.controller';
import {calendarSepaPlan} from './calendar-months';
const now=new Date('2026-12-09T12:00:00Z');
const plan=calendarSepaPlan('2026-12-01',990);
const order=()=>({id:'o',kind:'member_annual',status:'accepted',grossCents:plan.grossCents,monthlyNetCents:990,paymentPlan:'sepa_monthly',sepa:{status:'active',mandateId:'m',calendarPlan:plan,invoices:[]}} as any);
describe('operator payment truth',()=>{
 it('does not present a paid cancelled or reviewed invoice as an outstanding balance',()=>{
  const o={...order(),sepa:undefined,paymentStatus:'paid',status:'cancelled'};
  expect(operatorPaymentSummary(o,[],false,now)).toMatchObject({state:'cancelled',dueGrossCents:0,remainingGrossCents:0});
  expect(operatorPaymentSummary({...o,status:'accepted'},[],true,now)).toMatchObject({state:'review',dueGrossCents:0,remainingGrossCents:0});
 });
 it('does not count zero-euro start promotions or unknown historical amounts as money paid',()=>{
  const o={...order(),sepa:undefined,grossCents:0,launchPromotion:{id:'promo'},paymentStatus:'paid'};
  expect(operatorPaymentSummary(o,[],false,now)).toMatchObject({state:'free',paidGrossCents:0,remainingGrossCents:0});
  expect(operatorPaymentSummary({...o,grossCents:undefined,launchPromotion:undefined},[],false,now).state).toBe('review');
 });
 it('does not equate mandate or a paid first month with fully paid annual membership',()=>{
  const o=order(),first={order_id:'o',collection_key:plan.collections[0].key,status:'paid',payload:{grossCents:plan.collections[0].grossCents,collectOn:plan.collections[0].collectOn}};
  expect(operatorPaymentSummary(o,[],false,now).state).toBe('open');
  expect(operatorPaymentSummary(o,[first],false,now)).toMatchObject({state:'current',paidGrossCents:first.payload.grossCents});
  expect(operatorPaymentSummary(o,[first],false,now).remainingGrossCents).toBeGreaterThan(0);
 });
 it('marks full payment only from confirmed collections, preserves partial credit and handles reversals',()=>{
  const o=order();o.cityExpansion={creditGrossCents:100};
  const all={order_id:'o',status:'paid',payload:{grossCents:plan.grossCents-100,collectOn:'2026-12-01'}};
  expect(operatorPaymentSummary(o,[all],false,now)).toMatchObject({state:'paid',remainingGrossCents:0,creditGrossCents:100});
  expect(operatorPaymentSummary(o,[{...all,status:'review'}],false,now).state).toBe('review');
 });
 it('separates unfinished mandate, booking, processing, failures and replaced contracts',()=>{
  const o=order();o.sepa.mandateId=undefined;o.sepa.status='mandate_pending';
  expect(operatorPaymentSummary(o,[],false,now).state).toBe('mandate_open');
  expect(operatorPaymentSummary({...o,sepa:undefined,status:'submitted'},[],false,now).state).toBe('booking_started');
  o.sepa.mandateId='m';o.sepa.status='active';
  for(const [status,state] of [['processing','processing'],['failed','failed'],['review','review']])expect(operatorPaymentSummary(o,[{order_id:'o',status,payload:{grossCents:1,collectOn:'2026-12-01'}}],false,now).state).toBe(state);
  expect(operatorPaymentSummary({...o,cityReplacedBy:'new'},[],false,now).state).toBe('cancelled');
 });
 it('rejects ordinary members before querying any payment ledger',async()=>{
  const ledger={internalQuery:vi.fn()};const c=new OperatorPaymentsController({authenticate:()=>({accountRole:'user'})} as any,{} as any,ledger as any);
  await expect(c.overview('member','n')).rejects.toThrow();expect(ledger.internalQuery).not.toHaveBeenCalled();
 });
});
