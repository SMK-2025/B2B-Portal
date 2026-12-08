// Run as root on the dedicated video host. Read credentials from stdin, never argv/logs.
import {readFile,mkdir,writeFile,chmod,chown,copyFile,access} from 'node:fs/promises';
const raw=await readFile('/dev/stdin','utf8'),input=JSON.parse(raw);
if(!/^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+-----END PUBLIC KEY-----\n?$/.test(input.publicKey||'')||![input.presenceSecret,input.turnSecret].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))throw Error('Invalid dedicated video configuration');
const env='/etc/unternehmer-video.env';try{await access(env);await copyFile(env,env+'.before-20261208');await chmod(env+'.before-20261208',0o600);}catch{}
await writeFile('/etc/unternehmer-video-signing-public.pem',input.publicKey,{mode:0o644});
const config=['VIDEO_SERVICE_ENABLED='+String(input.enable===true),'VIDEO_PRESENCE_REQUIRED=true','VIDEO_PUBLIC_MEDIA_ENABLED=true','VIDEO_PUBLIC_KEY_FILE=/etc/unternehmer-video-signing-public.pem','VIDEO_ALLOWED_ORIGINS=https://unternehmer-netzwerke.de,https://www.unternehmer-netzwerke.de','VIDEO_LOCAL_PORT=8098','VIDEO_WORKERS=1','VIDEO_ANNOUNCED_ADDRESS=85.215.236.53','VIDEO_PRESENCE_URL=https://portalapi-production-c9ea.up.railway.app/api/networks/video/presence','VIDEO_PRESENCE_SECRET='+input.presenceSecret].join('\n')+'\n';
await writeFile(env,config,{mode:0o600});await chmod(env,0o600);
await mkdir('/etc/unternehmer-video-turn',{recursive:true,mode:0o750});await chown('/etc/unternehmer-video-turn',0,112);await chmod('/etc/unternehmer-video-turn',0o750);
for(const name of ['fullchain.pem','privkey.pem']){await copyFile('/etc/letsencrypt/live/video.unternehmer-netzwerke.de/'+name,'/etc/unternehmer-video-turn/'+name);await chown('/etc/unternehmer-video-turn/'+name,0,112);await chmod('/etc/unternehmer-video-turn/'+name,0o640);}
const turn=(await readFile('/opt/unternehmer-video/app/coturn.conf.example','utf8')).replace('REPLACE_WITH_DEDICATED_RANDOM_SECRET',input.turnSecret);
await writeFile('/etc/turnserver.conf',turn,{mode:0o640});await chown('/etc/turnserver.conf',0,112);await chmod('/etc/turnserver.conf',0o640);
console.log('Dedicated video and TURN configuration installed; no credentials printed.');
