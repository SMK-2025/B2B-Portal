// Only the disposable test queue; never reads or deletes the production outbox.
import {readdir,readFile,unlink} from 'node:fs/promises';
import {signPresence} from './auth/meeting-presence.js';
const root='/run/unternehmer-video-combined/outbox',valid=name=>/^[0-9]+-[a-f0-9-]+\.json$/.test(name);
if(process.argv[2]==='--ack'){for(const name of process.argv.slice(3).filter(valid).slice(0,100))await unlink(root+'/'+name).catch(()=>{});}
else{const secret=await readFile('/run/unternehmer-video-combined/presence-secret','utf8');const rows=[];for(const name of (await readdir(root)).filter(valid).sort().slice(0,100)){const body=JSON.parse(await readFile(root+'/'+name,'utf8'));rows.push({name,body,signed:signPresence(body,secret)});}console.log(JSON.stringify(rows));}
