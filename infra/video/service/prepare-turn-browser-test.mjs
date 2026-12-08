// Disposable credentials and certificate copies for a 15-minute isolated test.
import {mkdir,readFile,writeFile,chown,chmod} from "node:fs/promises";
import {randomBytes} from "node:crypto";
import path from "node:path";
const directory="/run/unternehmer-video-turn-test",secret=randomBytes(32).toString("hex");
await mkdir(directory,{recursive:true,mode:0o700});await chown(directory,109,112);await chmod(directory,0o700);
const cert=await readFile("/etc/letsencrypt/live/video.unternehmer-netzwerke.de/fullchain.pem"),key=await readFile("/etc/letsencrypt/live/video.unternehmer-netzwerke.de/privkey.pem"),template=await readFile(new URL("./coturn.conf.example",import.meta.url),"utf8");
const config=template.replace("REPLACE_WITH_DEDICATED_RANDOM_SECRET",secret).replaceAll("/etc/unternehmer-video-turn/",directory+"/")+`\nuserdb=${directory}/test.db\n`;
for(const [name,value]of [["fullchain.pem",cert],["privkey.pem",key],["secret",secret],["turn.conf",config]]){const filename=path.join(directory,name);await writeFile(filename,value,{mode:0o600});await chown(filename,109,112);await chmod(filename,0o600);}
console.log("Disposable TURN test configuration prepared; no secrets printed.");
