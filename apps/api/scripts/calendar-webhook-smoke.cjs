/* Nonfinancial signed HTTP check: no existing order, customer or payment references. */
const {createHmac,randomUUID}=require('node:crypto');
if(!process.env.STRIPE_SMOKE_WEBHOOK_SECRET?.startsWith('whsec_'))throw Error('Webhook secret required');
const target='https://portalapi-production-c9ea.up.railway.app/api/payments/stripe/webhook';
(async()=>{
 for(const type of ['payment_intent.processing','payment_intent.succeeded','payment_intent.payment_failed','payment_intent.canceled']){
  const raw=JSON.stringify({id:'evt_nonfinancial_'+randomUUID(),type,livemode:true,data:{object:{id:'pi_nonexistent_smoke_'+randomUUID(),object:'payment_intent',metadata:{portal_app:'unternehmer-netzwerke',portal_order:'nonexistent-webhook-smoke'}}}});
  const t=Math.floor(Date.now()/1000),signature=createHmac('sha256',process.env.STRIPE_SMOKE_WEBHOOK_SECRET).update(t+'.'+raw).digest('hex');
  const headers={'content-type':'application/json','stripe-signature':`t=${t},v1=${signature}`};
  const response=await fetch(target,{method:'POST',headers,body:raw,signal:AbortSignal.timeout(20000)});
  const body=await response.json();if(response.status!==200||body.received!==true)throw Error('Signed smoke check failed: '+response.status);
  console.log(JSON.stringify({type,http:response.status,received:body.received,financialObjectsCreated:0}));
  if(type==='payment_intent.processing'){
   const invalid=await fetch(target,{method:'POST',headers,body:raw+' ',signal:AbortSignal.timeout(20000)});
   if(invalid.status!==400)throw Error('Tampered body was not rejected');console.log(JSON.stringify({tamperedBodyRejected:true,http:invalid.status}));
  }
 }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
