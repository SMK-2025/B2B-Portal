/* Genuine Stripe sandbox probe. No production DB, mail or live keys accepted.
   This validates provider setup/collection and portal reconciliation, NOT PDF/A validation or hosted UI. */
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
if(!/^(rk|sk)_test_/.test(process.env.STRIPE_SECRET_KEY||'')||process.env.DATABASE_URL||process.env.SENDGRID_API_KEY||process.env.STRIPE_ALLOW_SANDBOX_MUTATIONS!=='yes')throw Error('Isolated Stripe sandbox opt-in required');
process.env.NODE_ENV='test';process.env.STRIPE_SEPA_ENABLED='true';process.env.STRIPE_SEPA_CALENDAR_ENABLED='true';process.env.STRIPE_SEPA_COLLECTIONS_ENABLED='true';
process.env.STRIPE_SEPA_CREDITOR_ID='BE39ZZZCITD000000037';process.env.STRIPE_WEBHOOK_SECRET='whsec_isolated_calendar_probe';
const {Logger}=require('@nestjs/common');Logger.overrideLogger(false);
const {PGlite}=require('@electric-sql/pglite');
const {PortalStore}=require('../dist/core/portal.store');
const {annualOrder}=require('../dist/networks/annual-membership');
const {calendarSepaPlan,berlinCalendarDate}=require('../dist/payments/calendar-months');
const {CalendarLedger}=require('../dist/payments/calendar-ledger');
const {CalendarBillingService}=require('../dist/payments/calendar-billing.service');
const {SepaService}=require('../dist/payments/sepa.service');
const {stripeRequest,STRIPE_PORTAL_APP}=require('../dist/payments/stripe-client');
const validatePdf=process.env.CALENDAR_PROBE_VALIDATE_PDF==='yes';
// Without the explicit validator flag this is a provider probe, not PDF/A validation.
const pdf=require('../dist/networks/zugferd-invoice');const {invoicePdf}=require('../dist/networks/invoice-document');
if(!validatePdf)pdf.zugferdInvoice=async data=>{pdf.invoiceXml(data);return invoicePdf(data);};
const run=crypto.randomUUID(),results=[];
async function request(path,fields,key){
 const response=await fetch('https://api.stripe.com/v1'+path,{method:fields?'POST':'GET',headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,'Stripe-Version':'2025-06-30.basil',...(fields?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...(key?{'Idempotency-Key':'calendar-probe-'+run+'-'+key}:{})},...(fields?{body:new URLSearchParams(fields).toString()}:{}),signal:AbortSignal.timeout(20000)});
 const v=await response.json();if(!response.ok)throw Error(`Sandbox HTTP ${response.status}: ${v.error?.code||v.error?.type||'error'} param=${v.error?.param||'none'} request=${response.headers.get('request-id')||'none'}`);
 if(v.livemode===true)throw Error('Live object rejected');return v;
}
async function testCase(name,token){
 const db=new PGlite(),ledger=new CalendarLedger(),store=new PortalStore();
 const adapter=d=>({unsafe:async(q,p=[])=>q.includes('pg_advisory_xact_lock')?[]:q.startsWith('CREATE')?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction(tx=>work(adapter(tx)))});
 try{
  await ledger.initialize(adapter(db));store.persist=async()=>{};store.homepageReadsSafe=()=>true;
  const plan=calendarSepaPlan(berlinCalendarDate(new Date()),990),network={id:'sandbox-network',name:'Isolated Calendar Test',slug:'calendar-sandbox',status:'active',settings:{memberMonthlyNetCents:990}};
  const order=annualOrder(network,'test-owner',{legalName:'Calendar Sandbox GmbH',invoiceContact:'Synthetic Contact',invoiceEmail:`calendar-${run}@example.test`,invoiceStreet:'Testweg 1',invoicePostalCode:'51371',invoiceCity:'Leverkusen',invoiceCountry:'Deutschland',acceptedMonthlyNetCents:990,authorityConfirmed:true,termsAccepted:true,paymentObligationAccepted:true,pdfInvoiceAccepted:true,paymentPlan:'sepa_monthly',acceptedSepaVersion:plan.version,acceptedSepaMonthlyGrossCents:1178,monthlyPaymentAccepted:true,acceptedSepaCalendarStart:plan.startsOn,acceptedSepaGrossCents:plan.grossCents});
  order.membershipId='sandbox-member';store.networkOrders.set(order.id,order);store.networks.set(network.id,network);store.networkMemberships.push({id:'sandbox-member',networkId:network.id,userId:'test-owner',status:'active'});
  const emails=[],auth={authenticate:()=>({id:'test-owner'})},mail={sendInvoice:async(...args)=>emails.push({number:args[1],method:args[4]})};
  const calendar=new CalendarBillingService(store,auth,mail,ledger),sepa=new SepaService(store,auth,undefined,calendar);
  const customer=await request('/customers',{name:'Calendar Sandbox '+name,email:order.invoiceEmail,'metadata[portal_app]':STRIPE_PORTAL_APP,'metadata[test_run]':run,'metadata[portal_order]':order.id},name+'-customer');order.sepa.customerId=customer.id;
  const checkout=await sepa.checkout('test-owner',order.id),repeatedCheckout=await sepa.checkout('test-owner',order.id);
  assert(checkout.url.startsWith('https://checkout.stripe.com/'));assert.equal(checkout.url,repeatedCheckout.url);
  const setup=await request('/setup_intents',{customer:customer.id,'payment_method_types[0]':'sepa_debit',payment_method:token,confirm:'true',usage:'off_session','mandate_data[customer_acceptance][type]':'offline','metadata[portal_app]':STRIPE_PORTAL_APP,'metadata[portal_order]':order.id,'metadata[test_run]':run},name+'-setup');
  assert.equal(setup.status,'succeeded');await sepa.startSchedule(order,setup.id);assert.equal(order.sepa.status,'active');assert(!order.sepa.scheduleId);
  await calendar.tick(new Date(plan.startsOn+'T12:00:00Z'));assert.equal(emails.length,plan.collections[0].periodKeys.length);
  await calendar.tick(new Date(plan.collections[0].collectOn+'T12:00:00Z'));
  const collections=await ledger.collections(order.id),first=collections[0];assert(first.intent_id,'Expected an assigned sandbox PaymentIntent');
  const intent=await stripeRequest('/payment_intents/'+first.intent_id);assert.equal(intent.amount,plan.collections[0].grossCents);
  // Repeat canonical reconciliation; do not generate additional test debits.
  await calendar.syncIntent(first.intent_id,first.id);await calendar.syncIntent(first.intent_id,first.id);
  assert.equal((await ledger.collections(order.id)).length,1);assert.equal((await ledger.invoices(order.id)).length,emails.length);
  const until=Date.now()+45000;let current=intent;
  while(current.status==='processing'&&Date.now()<until){await new Promise(r=>setTimeout(r,2000));current=await stripeRequest('/payment_intents/'+first.intent_id);}
  await calendar.syncIntent(first.intent_id,first.id);
  results.push({case:name,orderId:order.id,customerId:customer.id,intentId:first.intent_id,amount:intent.amount,providerStatus:current.status,portalStatus:order.sepa.status,invoices:emails.length,emailsCaptured:true,pdfAValidated:validatePdf,checkoutReused:true});
  console.log(JSON.stringify({run,results}));
 }finally{await db.close();}
}
(async()=>{await testCase('success','pm_sepaDebit_success_de');await testCase('failure','pm_sepaDebit_failed_de');console.log(JSON.stringify({run,complete:true,results,livePayments:0}));})().catch(e=>{console.error(String(e.message).replace(/(?:sk|rk)_(?:test|live)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+/g,'[redacted]'));process.exitCode=1;});
