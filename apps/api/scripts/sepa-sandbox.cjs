/* Real Stripe sandbox + real HTTP/webhook integration. Never run with live credentials. */
const assert=require('node:assert/strict');
const http=require('node:http');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
if(!/^(rk|sk)_test_/.test(process.env.STRIPE_SECRET_KEY||''))throw Error('Sandbox key required');
if(process.env.DATABASE_URL||process.env.SENDGRID_API_KEY||process.env.STRIPE_ALLOW_SANDBOX_MUTATIONS!=='yes')throw Error('Isolated sandbox opt-in required; no production DB or mail credentials');
process.env.NODE_ENV='test';process.env.STRIPE_API_KEY=process.env.STRIPE_SECRET_KEY;
process.env.STRIPE_SEPA_ENABLED='true';process.env.STRIPE_TEST_RETURN_ORIGIN='http://127.0.0.1:8118';
process.env.WEB_ORIGINS='http://127.0.0.1:8118,http://127.0.0.1:3109';
const {Logger}=require('@nestjs/common');Logger.overrideLogger(false);
const {createPortalApp}=require('../dist/bootstrap');
const {PortalStore}=require('../dist/core/portal.store');
const {AuthService}=require('../dist/auth/auth.service');
const {EmailService}=require('../dist/auth/email.service');
const {NetworksService}=require('../dist/networks/networks.service');
const {SepaService}=require('../dist/payments/sepa.service');
const {annualOrder}=require('../dist/networks/annual-membership');
const {SEPA_TERMS}=require('../dist/payments/sepa-policy');
const {STRIPE_VERSION}=require('../dist/payments/stripe-client');
const cli=process.env.STRIPE_CLI_PATH;if(!cli||!fs.existsSync(cli))throw Error('Official Stripe CLI required');
const token=crypto.randomBytes(18).toString('hex'),run=crypto.randomUUID();
const cases=[],audit=[],checks=[];let app,listener,control,store,sepa,network,owner,auth,mail,networkService,legacy,legacySnapshot;
let lastInvite='',lastVerification='';
const events=['checkout.session.completed','setup_intent.succeeded','invoice.paid','invoice.payment_failed','invoice.finalization_failed','invoice.voided','invoice.marked_uncollectible','charge.refunded','charge.dispute.created','mandate.updated','customer.subscription.updated','customer.subscription.deleted'];
const safe=s=>String(s).replace(/(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+/g,'[redacted]');
function log(value){console.log(JSON.stringify(value));}
async function waitFor(fn,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,500));}throw Error('Timed out waiting for sandbox state');}
async function stripe(resource,fields){
  const response=await fetch('https://api.stripe.com/v1'+resource,{method:fields?'POST':'GET',headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,'Stripe-Version':STRIPE_VERSION,...(fields?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(fields?{body:new URLSearchParams(fields).toString()}:{}),signal:AbortSignal.timeout(20000)});
  const value=await response.json();
  if(!response.ok)throw Error(`Stripe sandbox HTTP ${response.status}: ${value.error?.code||value.error?.type||'error'} param=${value.error?.param||'none'} request=${response.headers.get('request-id')||'none'}`);
  if(value.livemode===true)throw Error('Unexpected live object');return value;
}
async function api(resource,body,bearer){
  const response=await fetch('http://127.0.0.1:8117/api'+resource,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(bearer?{Authorization:bearer}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const value=await response.json();if(!response.ok)throw Error(`Portal HTTP ${response.status}: ${value.message}`);return value;
}
function state(){
  assert.deepEqual(store.networkOrders.get(legacy.id),legacySnapshot,'Legacy booking changed');
  return {run,listenerRunning:!!listener&&!listener.killed,legacyUnchanged:true,checks,audit:audit.map(x=>({type:x.type,status:x.status})),cases:cases.map(c=>({name:c.name,orderId:c.order.id,checkout:c.checkout,clock:c.clock?.id,status:c.order.sepa.status,paymentStatus:c.order.paymentStatus,subscription:c.order.sepa.subscriptionId,schedule:c.order.sepa.scheduleId,invoices:c.order.sepa.invoices.map(i=>({id:i.id,status:i.status,amount:i.amount})),error:c.order.sepa.error,syncError:c.order.sepa.lastSyncError}))};
}
async function createCase(name,withClock=false,net=990){
  const email=`sepa-${cases.length}-${run}@example.test`;
  await networkService.inviteMember(owner,network.id,{email,role:'member'});const invite=lastInvite;
  const password='Sandbox-'+crypto.randomUUID()+'!';
  await api('/auth/register',{firstName:'SEPA',lastName:'Sandbox',email,password,networkInviteToken:invite});
  await api('/auth/verify-email',{token:lastVerification});
  const login=await api('/auth/login',{email,password}),bearer='Bearer '+login.token;
  network.settings.memberMonthlyNetCents=net;
  const quote=await api('/networks/invitations/quote',{invite});
  assert.equal(quote.monthlySepa.available,true);
  const input={legalName:'SEPA Sandbox '+name+' GmbH',invoiceContact:'Test Kontakt',invoiceEmail:email,invoiceStreet:'Testweg 1',invoicePostalCode:'51371',invoiceCity:'Leverkusen',invoiceCountry:'Deutschland',acceptedMonthlyNetCents:net,authorityConfirmed:true,termsAccepted:true,paymentObligationAccepted:true,pdfInvoiceAccepted:true,paymentPlan:'sepa_monthly',acceptedSepaVersion:SEPA_TERMS,acceptedSepaMonthlyGrossCents:net+Math.round(net*.19),monthlyPaymentAccepted:true,networkSlug:network.slug,networkInviteToken:invite};
  if(quote.billing)input.acceptedBillingVersion=quote.billing.version;
  input.displayName=input.legalName;input.role='network';
  const organization=await api('/organizations',input,bearer);
  const reference=await api('/payments/organizations/'+organization.id+'/sepa',undefined,bearer);
  const order=store.networkOrders.get(reference.orderId);assert(order);assert.equal(order.paymentStatus,'open');
  let clock;
  if(withClock){clock=await stripe('/test_helpers/test_clocks',{frozen_time:String(Math.floor(Date.now()/1000)),name:'UN SEPA '+run});const customer=await stripe('/customers',{name:input.legalName,email,test_clock:clock.id,'address[line1]':'Testweg 1','address[postal_code]':'51371','address[city]':'Leverkusen','address[country]':'DE','metadata[portal_order]':order.id});order.sepa.customerId=customer.id;}
  const checkout=await api('/payments/orders/'+order.id+'/sepa-checkout',{},bearer);
  const same=await api('/payments/orders/'+order.id+'/sepa-checkout',{},bearer);assert.equal(checkout.url,same.url,'Duplicate checkout created');
  const unrelated=await fetch('http://127.0.0.1:8117/api/payments/orders/'+order.id+'/sepa-checkout',{method:'POST',headers:{Authorization:owner,'Content-Type':'application/json'},body:'{}'});assert.equal(unrelated.status,404);
  const c={name,order,clock,bearer,checkout:checkout.url};cases.push(c);checks.push(name+': real registration, quote, booking, checkout reuse and ownership passed');return c;
}
async function finalize(c){
  assert(c.order.sepa.subscriptionId,'Mandate not yet confirmed');
  const list=await stripe('/invoices?subscription='+c.order.sepa.subscriptionId+'&limit=100');
  for(let invoice of list.data){if(invoice.status==='draft')invoice=await stripe('/invoices/'+invoice.id+'/finalize',{});if(invoice.status==='open'&&!invoice.attempted)await stripe('/invoices/'+invoice.id+'/pay',{});}
  await sepa.reconcile();return state();
}
async function advance(c,months=1){
  assert(c.clock,'Test clock required');const before=await stripe('/test_helpers/test_clocks/'+c.clock.id);
  const next=new Date(before.frozen_time*1000);next.setUTCMonth(next.getUTCMonth()+months);next.setUTCDate(Math.min(next.getUTCDate(),25));
  await stripe('/test_helpers/test_clocks/'+c.clock.id+'/advance',{frozen_time:String(Math.floor(next.getTime()/1000))});
  await waitFor(async()=>{const clock=await stripe('/test_helpers/test_clocks/'+c.clock.id);return clock.status==='ready'&&clock;},90000);
  return finalize(c);
}
async function main(){
  const args=['listen','--events',events.join(','),'--forward-to','http://127.0.0.1:8117/api/payments/stripe/webhook','--skip-update'];
  let output='';
  listener=spawn(cli,args,{env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  for(const stream of [listener.stdout,listener.stderr])stream.on('data',data=>{output=(output+data.toString()).slice(-8000);const secret=output.match(/whsec_[A-Za-z0-9]+/);if(secret)process.env.STRIPE_WEBHOOK_SECRET=secret[0];});
  listener.on('error',()=>log({listenerError:true}));
  await waitFor(()=>process.env.STRIPE_WEBHOOK_SECRET,30000).catch(()=>{throw Error('Stripe CLI did not authenticate: '+safe(output).slice(-600));});
  app=await createPortalApp();store=app.get(PortalStore);auth=app.get(AuthService);mail=app.get(EmailService);networkService=app.get(NetworksService);sepa=app.get(SepaService);
  mail.sendVerification=async input=>{lastVerification=input.token;};mail.sendNetworkInvitation=async input=>{lastInvite=input.inviteToken;};
  const password='Owner-'+crypto.randomUUID()+'!';await auth.ensurePlatformAdmin({email:'sepa-owner@example.test',password,firstName:'Sandbox',lastName:'Owner'});
  owner='Bearer '+(await auth.login({email:'sepa-owner@example.test',password})).token;
  network=networkService.create(owner,{name:'SEPA Integrationstest',slug:'sepa-integrationstest'});networkService.setAccess(owner,network.id,{status:'active'});network.settings.memberMonthlyNetCents=990;
  legacy=annualOrder(network,'legacy-user',{legalName:'Bestehende Testbuchung GmbH',invoiceContact:'Legacy Kontakt',invoiceEmail:'legacy@example.test',invoiceStreet:'Altweg 1',invoicePostalCode:'51371',invoiceCity:'Leverkusen',invoiceCountry:'Deutschland',acceptedMonthlyNetCents:990,authorityConfirmed:true,termsAccepted:true,paymentObligationAccepted:true});store.networkOrders.set(legacy.id,legacy);legacySnapshot=structuredClone(legacy);
  app.use((req,res,next)=>{if(req.url?.split('?')[0]==='/api/payments/stripe/webhook'){const item={type:req.body?.type,status:0,raw:req.rawBody,signature:req.headers['stripe-signature']};audit.push(item);res.on('finish',()=>{item.status=res.statusCode;});}next();});
  await app.listen(8117,'127.0.0.1');
  control=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
    if(req.url?.startsWith('/portal/netzwerk/')){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<h1>Mandat eingereicht</h1><p>Sandbox: Das ist noch keine Bestätigung einer bezahlten Monatsrate.</p>');return;}
    const url=new URL(req.url,'http://127.0.0.1:8118');if(!url.pathname.startsWith('/'+token+'/')){res.writeHead(404);res.end('{}');return;}
    try{
      const action=url.pathname.split('/').pop(),c=cases[Number(url.searchParams.get('case')||0)];
      if(action==='status'){res.end(JSON.stringify(state()));return;}
      if(req.method!=='POST'){res.writeHead(405);res.end('{}');return;}
      if(action==='create'){await createCase(url.searchParams.get('name')||'success',url.searchParams.get('clock')==='yes',Number(url.searchParams.get('net')||990));}
      else if(action==='finalize')await finalize(c);
      else if(action==='advance')await advance(c,Number(url.searchParams.get('months')||1));
      else if(action==='reconcile')await sepa.reconcile();
      else if(action==='duplicate'){
        // Stripe can rotate a hosted invoice URL on retrieval; compare financial state, not the ephemeral link.
        const financial=()=>JSON.stringify(c.order.sepa.invoices.map(({url,...entry})=>entry));
        const item=audit.findLast(x=>x.type==='invoice.paid'&&x.status===200);assert(item,'No paid webhook yet');const before=financial();
        const r=await fetch('http://127.0.0.1:8117/api/payments/stripe/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':item.signature},body:item.raw});assert.equal(r.status,200);assert.equal(financial(),before);checks.push('Duplicate real signed webhook is idempotent');
      }else if(action==='forgery'){
        const before=JSON.stringify(c.order);const r=await fetch('http://127.0.0.1:8117/api/payments/stripe/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':'t=1,v1=0000'},body:JSON.stringify({type:'invoice.paid'})});assert.equal(r.status,400);assert.equal(JSON.stringify(c.order),before);checks.push('Forged webhook rejected over HTTP');
      }else if(action==='roundtrip'){
        const restored=new PortalStore();restored.hydrate(JSON.parse(store.snapshot()));for(const item of cases)assert.deepEqual(restored.networkOrders.get(item.order.id),JSON.parse(JSON.stringify(item.order)));checks.push('Monthly booking state survives persistence serialization');
      }else{throw Error('Unknown test action');}
      res.end(JSON.stringify(state()));
    }catch(error){res.statusCode=500;res.end(JSON.stringify({error:safe(error.message)}));}
  });
  await new Promise(resolve=>control.listen(8118,'127.0.0.1',resolve));
  const c=await createCase('success',false);
  log({ready:true,control:'http://127.0.0.1:8118/'+token+'/',checkout:c.checkout,run});
  const shutdown=async()=>{listener?.kill();await app?.close();control.close();process.exit(0);};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}
main().catch(async error=>{log({sandboxTestStartupFailed:safe(error.message)});listener?.kill();await app?.close();control?.close();process.exitCode=1;});
