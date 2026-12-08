// Disposable loopback-only TURN/TLS test. Does not start or enable coturn.service.
import {mkdtemp,readFile,writeFile,chown,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {spawn} from "node:child_process";
import {createSocket} from "node:dgram";
import {connect} from "node:net";
const directory=await mkdtemp(path.join(tmpdir(),"un-turn-test-")),secret=randomBytes(32).toString("hex"),echo=createSocket("udp4");let server;
try{
 const cert=await readFile("/etc/letsencrypt/live/video.unternehmer-netzwerke.de/fullchain.pem"),key=await readFile("/etc/letsencrypt/live/video.unternehmer-netzwerke.de/privkey.pem");
 await chown(directory,109,112);for(const [name,value]of [["fullchain.pem",cert],["privkey.pem",key]]){await writeFile(path.join(directory,name),value,{mode:0o600});await chown(path.join(directory,name),109,112);}
 const source=await readFile(new URL("./coturn.conf.example",import.meta.url),"utf8");
 const config=source.replace("listening-ip=85.215.236.53","listening-ip=127.0.0.1").replace("REPLACE_WITH_DEDICATED_RANDOM_SECRET",secret).replaceAll("/etc/unternehmer-video-turn/",directory+"/")+`\nuserdb=${directory}/test.db\n`;
 const filename=path.join(directory,"test.conf");await writeFile(filename,config,{mode:0o600});await chown(filename,109,112);
 echo.on("message",(message,peer)=>echo.send(message,peer.port,peer.address));await new Promise((resolve,reject)=>{echo.once("error",reject);echo.bind(40010,"85.215.236.53",resolve);});
 server=spawn("/usr/bin/turnserver",["-c",filename,"--pidfile="],{uid:109,gid:112,stdio:["ignore","pipe","pipe"]});let errors="";server.stderr.on("data",data=>errors+=data);server.stdout.resume();
 async function listening(){return new Promise(resolve=>{const s=connect({host:"127.0.0.1",port:5349});s.on("connect",()=>{s.destroy();resolve(true);});s.on("error",()=>resolve(false));});}
 for(let i=0;i<50&&!await listening();i++)await new Promise(resolve=>setTimeout(resolve,100));
 if(!await listening())throw Error("TURN/TLS listener did not start: "+errors.replaceAll(secret,"[redacted]"));
 const result=await new Promise((resolve,reject)=>{const client=spawn("/usr/bin/turnutils_uclient",["-t","-S","-E","/etc/ssl/certs/ca-certificates.crt","-p","5349","-m","1","-n","10","-c","-e","85.215.236.53","-r","40010","-u","synthetic-test","-W",secret,"127.0.0.1"],{stdio:["ignore","pipe","pipe"]});let output="";client.stdout.on("data",data=>output+=data);client.stderr.on("data",data=>output+=data);const timer=setTimeout(()=>{client.kill("SIGKILL");reject(Error("TURN test timeout"));},20000);client.on("error",reject);client.on("exit",code=>{clearTimeout(timer);resolve({code,output:output.replaceAll(secret,"[redacted]")});});});
 if(result.code!==0||!result.output.includes("tot_send_msgs=10, tot_recv_msgs=10"))throw Error("TURN client failed: "+result.output);console.log(result.output);console.log("TURN_LOCAL_TEST_EXIT_OK");
}finally{echo.close();if(server){server.kill("SIGTERM");await new Promise(resolve=>server.once("exit",resolve));}await rm(directory,{recursive:true,force:true});}
