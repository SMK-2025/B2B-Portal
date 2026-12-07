/* Read-only real Sandbox recovery probe. Never accepts live credentials. */
const assert=require('node:assert/strict');
if(!/^(rk|sk)_test_/.test(process.env.STRIPE_SECRET_KEY||''))throw Error('Sandbox key required');
if(process.env.DATABASE_URL||process.env.SENDGRID_API_KEY)throw Error('Isolated process required');
process.env.NODE_ENV='test';process.env.STRIPE_SEPA_ENABLED='true';process.env.STRIPE_WEBHOOK_SECRET='whsec_isolated_probe';
const {PortalStore}=require('../dist/core/portal.store');
const {SepaService}=require('../dist/payments/sepa.service');
const {annualOrder}=require('../dist/networks/annual-membership');
const {SEPA_TERMS}=require('../dist/payments/sepa-policy');
const {stripeRequest}=require('../dist/payments/stripe-client');
async function main(){
  const control=process.env.SEPA_SANDBOX_CONTROL;
  assert(control?.startsWith('http://127.0.0.1:8118/'));
  const state=await (await fetch(control+'status')).json();
  const source=state.cases.find(c=>c.name==='success');assert(source?.subscription);
  const sub=await stripeRequest('/subscriptions/'+source.subscription);
  const store=new PortalStore();store.persist=async()=>{};store.homepageReadsSafe=()=>true;
  const net={id:'isolated-probe',name:'Probe',slug:'probe',status:'active',settings:{memberMonthlyNetCents:990}};
  const order=annualOrder(net,'test-user',{legalName:'Sandbox GmbH',invoiceContact:'Test',invoiceEmail:'probe@example.test',invoiceStreet:'Testweg 1',invoicePostalCode:'51371',invoiceCity:'Leverkusen',invoiceCountry:'Deutschland',acceptedMonthlyNetCents:990,authorityConfirmed:true,termsAccepted:true,paymentObligationAccepted:true,paymentPlan:'sepa_monthly',acceptedSepaVersion:SEPA_TERMS,acceptedSepaMonthlyGrossCents:1178,monthlyPaymentAccepted:true});
  Object.assign(order.sepa,{customerId:typeof sub.customer==='string'?sub.customer:sub.customer.id,subscriptionId:source.subscription,scheduleId:source.schedule,status:'active',invoices:source.invoices.map(i=>({...i,status:'paid'}))});
  store.networkOrders.set(order.id,order);
  process.env.STRIPE_SEPA_ENABLED='false';
  await new SepaService(store,{}).reconcile();
  assert.equal(order.sepa.status,'review');assert.equal(order.sepa.invoices[0].status,'review');assert.equal(order.paymentStatus,'open');assert.equal(order.sepa.lastSyncError,undefined);
  const restored=new PortalStore();restored.hydrate(JSON.parse(store.snapshot()));
  assert.deepEqual(restored.networkOrders.get(order.id),JSON.parse(JSON.stringify(order)));
  const {execFileSync}=require('node:child_process'),{createHmac}=require('node:crypto');
  assert(process.env.STRIPE_CLI_PATH);
  const secret=execFileSync(process.env.STRIPE_CLI_PATH,['listen','--print-secret','--skip-update'],{env:{...process.env,STRIPE_API_KEY:process.env.STRIPE_SECRET_KEY},windowsHide:true,timeout:30000,encoding:'utf8'}).match(/whsec_[A-Za-z0-9]+/)?.[0];
  assert(secret,'Sandbox listener signing secret required');
  const clock=state.cases.find(c=>c.name==='clock');assert.equal(clock.invoices.length,12);
  const invoice=await stripeRequest('/invoices/'+clock.invoices[0].id);
  const raw=JSON.stringify({id:'evt_isolated_duplicate_probe',type:'invoice.paid',livemode:false,data:{object:invoice}}),t=Math.floor(Date.now()/1000);
  const signature=`t=${t},v1=${createHmac('sha256',secret).update(t+'.'+raw).digest('hex')}`;
  for(let i=0;i<2;i++){
    const result=await fetch('http://127.0.0.1:8117/api/payments/stripe/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':signature},body:raw});assert.equal(result.status,200);
  }
  const after=await (await fetch(control+'status')).json(),afterClock=after.cases.find(c=>c.name==='clock');
  assert.deepEqual(afterClock.invoices,clock.invoices);assert.equal(afterClock.paymentStatus,'paid');assert.equal(afterClock.status,'completed');assert(after.legacyUnchanged);
  console.log(JSON.stringify({missedRealRefundRecovered:true,recoveryWorksWithNewBookingsDisabled:true,persistenceRoundtrip:true,duplicateSignedRealInvoiceIdempotent:true,productionTouched:false}));
}
main().catch(e=>{console.error(String(e.message).replace(/(?:sk|rk)_(?:test|live)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+/g,'[redacted]'));process.exitCode=1;});
