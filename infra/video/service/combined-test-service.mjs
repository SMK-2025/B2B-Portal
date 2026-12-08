// Synthetic integration only: SSH tunnel transports callbacks to a local test API.
import {readFileSync} from 'node:fs';
import {createVideoService} from './service.mjs';
import {createPresenceOutbox} from './presence-outbox.mjs';
const directory='/run/unternehmer-video-combined';
const outbox=await createPresenceOutbox({directory:directory+'/outbox',url:'https://synthetic.example.invalid/api/networks/video/presence',secret:readFileSync(directory+'/presence-secret','utf8'),request:(_url,options)=>fetch('http://127.0.0.1:13102/api/networks/video/presence',options)});
const service=await createVideoService({publicKey:readFileSync(directory+'/public.pem','utf8'),allowedOrigins:['http://localhost:3102'],port:8098,workerCount:1,mediaIp:'0.0.0.0',announcedAddress:'85.215.236.53',maxPerRoom:20,maxTotal:40,maxRooms:3,presence:event=>outbox.enqueue(event)});
console.log('Synthetic integration video service ready');
let closed=false;async function close(){if(closed)return;closed=true;await service.close();await outbox.close();process.exit(0);}for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>void close());setTimeout(()=>void close(),30*60000).unref();
