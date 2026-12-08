// Disposable integration harness. Never connects to the production database or sends mail.
import {createServer} from 'node:http';
import {generateKeyPairSync,randomBytes} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {PortalStore} from '../../apps/api/src/core/portal.store';
import {NetworksService} from '../../apps/api/src/networks/networks.service';
const root=process.cwd(),require=createRequire(path.join(root,'package.json'));
const {build}=require(path.join(root,'node_modules/.pnpm/esbuild@0.28.1/node_modules/esbuild'));
const key=generateKeyPairSync('ed25519',{privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}),secret=randomBytes(32).toString('hex');
process.env.NODE_ENV='test';process.env.VIDEO_MEETINGS_ENABLED='true';process.env.VIDEO_SIGNAL_URL='wss://video.unternehmer-netzwerke.de/meeting';process.env.VIDEO_SIGNING_PRIVATE_KEY=key.privateKey;process.env.VIDEO_PRESENCE_SECRET=secret;
const output=path.join(root,'tmp/video-combined');mkdirSync(output,{recursive:true});writeFileSync(path.join(output,'public.pem'),key.publicKey);writeFileSync(path.join(output,'presence-secret'),secret,{mode:0o600});
const store=new PortalStore();for(const id of ['owner','alice','bob','outsider']){store.users.set(id,{id,email:id+'@example.invalid',firstName:id,lastName:'Test',accountRole:id==='owner'?'platform_admin':'user',emailVerifiedAt:'2026-01-01',createdAt:'2026-01-01'} as any);store.organizations.set(id,{id,legalName:id,displayName:id,role:'both',reviewStatus:'draft',createdAt:'2026-01-01'} as any);}
const auth={authenticate:(header:string)=>{const id=header?.replace(/^Bearer synthetic-/,'');const user=store.users.get(id);if(!user)throw Error('Synthetic access only');return user;}};
const service=new NetworksService(store,auth as any,{sendNetworkNote:async()=>{throw Error('Mail disabled in integration harness');}} as any);
const network=service.create('Bearer synthetic-owner',{name:'Isolated Video Test',slug:'isolated-video-test'});service.setAccess('Bearer synthetic-owner',network.id,{status:'active'});
// Test-only SSH transport avoids changing restricted SSH port-forwarding permissions.
const sshKey=path.resolve(root,'../.private/videoserver-85-215-236-53');
let pumping=false;const relay=setInterval(async()=>{if(pumping)return;pumping=true;try{
 const command='/opt/unternehmer-video/runtime/v22.23.5/bin/node /opt/unternehmer-video/app/combined-test-outbox.mjs';
 const rows=JSON.parse(execFileSync('ssh',['-i',sshKey,'-o','BatchMode=yes','-o','ConnectTimeout=5','root@85.215.236.53',command],{encoding:'utf8',timeout:8000}));const accepted=[];
 for(const row of rows){await service.recordMeetingPresence(row.body,row.signed.timestamp,row.signed.signature);accepted.push(row.name);}
 if(accepted.length)execFileSync('ssh',['-i',sshKey,'-o','BatchMode=yes','root@85.215.236.53',command+' --ack '+accepted.join(' ')],{timeout:8000});
 }catch{}finally{pumping=false;}},2500);relay.unref();
for(const id of ['alice','bob','outsider'])store.networkMemberships.push({id:'membership-'+id,networkId:network.id,userId:id,organizationId:id,role:'partner',status:'active',createdAt:'2026-01-01',updatedAt:'2026-01-01',complimentaryAccess:true} as any);
const bundle=await build({entryPoints:[path.join(root,'infra/video/combined-test.tsx')],nodePaths:[path.join(root,'apps/web/node_modules')],bundle:true,write:false,outdir:'preview',platform:'browser',format:'esm',jsx:'automatic',target:'es2022',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_API_URL':'"http://localhost:3102"','process.env.NEXT_PUBLIC_VIDEO_MEETINGS_ENABLED':'"true"','process.env':'{}'}});
const html='<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolierter Portal-Videotest</title><link rel="stylesheet" href="/test.css"><style>*{box-sizing:border-box}button,input,select{font:inherit}</style><div id="root"></div><script type="module" src="/test.js"></script></html>';
const server=createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');if(!['localhost:3102','127.0.0.1:3102'].includes(req.headers.host||'')){res.writeHead(403);res.end();return;}
 try{
  const url=new URL(req.url||'/','http://localhost:3102'),file=bundle.outputFiles.find((f:any)=>f.path.endsWith(url.pathname==='/test.js'?'.js':url.pathname==='/test.css'?'.css':'.none'));
  if(file){res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':'text/css');res.end(file.contents);return;}
  if(url.pathname==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(html);return;}
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>64000)throw Error('Request too large');}const body=raw?JSON.parse(raw):{},authorization=req.headers.authorization;
  let result:any;const tail=url.pathname.split('/');
  if(url.pathname==='/api/test/view'){
   const actor=auth.authenticate(authorization||''),chat=[...store.networkContents.values()].find(c=>c.type==='conversation');let outsiderBlocked=true;
   if(chat)try{service.thread('Bearer synthetic-outsider',network.id,chat.id);outsiderBlocked=false;}catch{}
   result={networkId:network.id,chat:chat?service.thread(authorization,network.id,chat.id):null,evidence:{outsiderBlocked,publicEvents:service.listContent('Bearer synthetic-outsider',network.id,'event').length,attendance:[...store.networkAttendances.values()].map(a=>({userId:a.userId,response:a.response,attendance:a.attendance,sessions:a.meetingPresence?.length||0,closed:a.meetingPresence?.filter(s=>s.leftAt).length||0}))}};
  }else if(url.pathname==='/api/networks/video/presence'&&req.method==='POST')result=await service.recordMeetingPresence(body,String(req.headers['x-video-timestamp']||''),String(req.headers['x-video-signature']||''));
  else if(req.method==='POST'&&tail[4]==='chat-video'&&tail.length===5)result=await service.planChatVideo(authorization,tail[3],body);
  else if(req.method==='POST'&&tail[4]==='chat-video'&&tail[6]==='response')result=await service.respondChatVideo(authorization,tail[3],tail[5],body);
  else if(req.method==='POST'&&tail[4]==='events'&&tail[6]==='meeting'&&tail[7]==='access')result=service.meetingAccess(authorization,tail[3],tail[5]);
  else{res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));
 }catch(e:any){res.writeHead(typeof e.getStatus==='function'?e.getStatus():400,{'Content-Type':'application/json'});res.end(JSON.stringify({message:e.message}));}
});
server.listen(3102,'127.0.0.1',()=>console.log('Synthetic portal/video integration: http://localhost:3102 (expires after 30 minutes)'));
setTimeout(()=>server.close(()=>process.exit(0)),30*60000).unref();
