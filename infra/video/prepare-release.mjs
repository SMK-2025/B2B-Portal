// Construct a dedicated index/tree on the live baseline. Never touches HEAD or
// the user's normal index; unrelated payment and website drafts stay local.
import {execFileSync} from "node:child_process";
import {mkdirSync,readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../.."),index=path.join(root,"tmp/video-release.index");mkdirSync(path.dirname(index),{recursive:true});
const env={...process.env,GIT_INDEX_FILE:index};
const git=(args,input)=>execFileSync("git",args,{cwd:root,env,input,encoding:"utf8",maxBuffer:10*1024*1024}).trim();
const selected=["apps/api/package.json","apps/web/package.json","pnpm-lock.yaml","pnpm-workspace.yaml","apps/web/next.config.ts",
 "apps/api/src/networks/networks.service.ts","apps/api/src/networks/networks.controller.ts","apps/api/src/networks/networks.module.ts","apps/api/src/networks/network-functional-audit.spec.ts",
 "apps/web/src/app/components/network-module-workspace.tsx","apps/web/src/app/components/event-attendance-management.tsx","apps/web/src/app/components/event-attendance.css",
 "apps/web/src/app/components/network-video-meeting.tsx","apps/web/src/app/components/network-video-meeting.css","apps/web/src/app/lib/network-video-client.ts","apps/web/tests/network-video.test.mjs","apps/web/tests/event-automation.test.mjs",
 "apps/web/src/app/components/partner-chat-workspace.tsx","apps/web/src/app/components/member-chat-video.tsx","apps/web/src/app/components/member-chat-video.css","apps/web/tests/member-chat-video.test.mjs",
 "apps/web/src/app/components/legal-privacy.tsx","apps/web/src/app/datenschutz/unternehmen/page.tsx",
 "apps/api/src/networks/member-chat-video.ts","apps/api/src/networks/member-chat-video.spec.ts"];
for(const name of ["event-automation.service","event-automation.spec","event-reminder-ledger","event-reminders","event-reminders.spec","event-series","event-series.spec","meeting-access.spec","meeting-presence","meeting-presence.spec","meeting-session","meeting-session.spec","meeting-ticket","meeting-ticket.spec","meeting-turn","meeting-turn.spec"])selected.push(`apps/api/src/networks/${name}.ts`);
function files(directory){for(const item of readdirSync(path.join(root,directory),{withFileTypes:true})){const relative=directory+"/"+item.name;if(item.isDirectory())files(relative);else{if(!/\.(?:mjs|mts|ts|tsx|css|html|md|json|sh|conf|service|example)$/.test(relative)||/\.(?:pem|key|env)$/.test(relative))throw Error("Unexpected infra release asset: "+relative);selected.push(relative);}}}
files("infra/video");
const base=git(["rev-parse","origin/main"]);if(base!=="91ba22bf521461bc19e1572d220404ec3319b498")throw Error("Live baseline changed: inspect before release");
git(["read-tree",base]);git(["add","--",...selected]);
let domain=git(["show",base+":apps/api/src/core/domain.ts"])+"\n";
const anchor="export interface NetworkAttendanceRecord {";if(!domain.includes(anchor)||domain.includes("meetingPresence?"))throw Error("Unexpected attendance schema baseline");
domain=domain.replace(anchor,anchor+'\n  meetingPresence?:Array<{id:string;joinedAt:string|null;lastSeenAt:string;leftAt:string|null}>;');
const hash=git(["hash-object","-w","--stdin","--path=apps/api/src/core/domain.ts"],domain);git(["update-index","--cacheinfo","100644",hash,"apps/api/src/core/domain.ts"]);
const changed=git(["diff","--cached","--name-only",base]).split(/\r?\n/);const allowed=new Set([...selected,"apps/api/src/core/domain.ts"]);
for(const file of changed)if(!allowed.has(file)||/apps\/api\/src\/payments|annual-membership|registrieren|\/agb\//.test(file))throw Error("Unrelated change in release: "+file);
const tree=git(["write-tree"]);git(["archive","--format=zip","--output=tmp/video-release.zip",tree]);
console.log(JSON.stringify({base,tree,index,changed},null,2));
