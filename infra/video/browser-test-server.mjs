// Local, disposable test harness. No connection to the portal database or accounts.
import {createServer} from "node:http";
import {generateKeyPairSync,randomUUID,sign,createHmac,createHash} from "node:crypto";
import {writeFileSync,readFileSync,mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {createRequire} from "node:module";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const require=createRequire(import.meta.url);
const {build}=require(path.join(root,"node_modules/.pnpm/esbuild@0.28.1/node_modules/esbuild"));
const keys=generateKeyPairSync("ed25519",{privateKeyEncoding:{format:"pem",type:"pkcs8"},publicKeyEncoding:{format:"pem",type:"spki"}});
const output=path.join(root,"tmp/video-browser");mkdirSync(output,{recursive:true});
writeFileSync(path.join(output,"test-public.pem"),keys.publicKey);
const bundle=await build({entryPoints:[path.join(root,"infra/video/browser-test.ts")],bundle:true,write:false,platform:"browser",format:"esm",target:"es2022"});
const html=readFileSync(path.join(root,"infra/video/browser-test.html"));
const turnSecret=process.env.VIDEO_TEST_TURN_SECRET_FILE?readFileSync(process.env.VIDEO_TEST_TURN_SECRET_FILE,"utf8").trim():null;
const server=createServer((req,res)=>{
 res.setHeader("Cache-Control","no-store");res.setHeader("X-Robots-Tag","noindex, nofollow");
 res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");
 if(req.headers.host!=="localhost:3100"){res.writeHead(403);res.end();return;}
 const url=new URL(req.url,"http://localhost:3100");
 if(req.method==="GET"&&url.pathname==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(html);return;}
 if(req.method==="GET"&&url.pathname==="/test.js"){res.setHeader("Content-Type","text/javascript");res.end(bundle.outputFiles[0].contents);return;}
 if(req.method==="POST"&&url.pathname==="/grant"&&req.headers.origin==="http://localhost:3100"){
  const member=url.searchParams.get("member");if(!["a","b","foreign"].includes(member)){res.writeHead(403);res.end();return;}
  const issuedAt=Math.floor(Date.now()/1000),role=member==="a"?"host":"participant";
  const identity={networkId:member==="foreign"?"browser-foreign":"browser-test",eventId:"test-only",userId:`test-${member}`,membershipId:`test-m-${member}`,role};
  const payload=Buffer.from(JSON.stringify({...identity,version:1,audience:"unternehmer-video",issuedAt,expiresAt:issuedAt+90,nonce:randomUUID()})).toString("base64url");
  const username=`${issuedAt+900}:${createHash("sha256").update("synthetic-"+member).digest("hex").slice(0,32)}`;
  const iceServers=turnSecret?[{urls:["turns:video.unternehmer-netzwerke.de:5349?transport=tcp"],username,credential:createHmac("sha1",turnSecret).update(username).digest("base64")}]:[];
  res.setHeader("Content-Type","application/json");res.end(JSON.stringify({token:payload+"."+sign(null,Buffer.from(payload),keys.privateKey).toString("base64url"),signalUrl:"wss://video.unternehmer-netzwerke.de/meeting",role,iceServers}));return;
 }
 res.writeHead(404);res.end();
});
server.listen(3100,"127.0.0.1",()=>console.log("Isolated browser test: http://localhost:3100 — expires in 15 minutes"));
const timeout=setTimeout(()=>server.close(()=>process.exit(0)),15*60*1000);timeout.unref();
