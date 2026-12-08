import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {NetworkVideoMeeting} from "../../apps/web/src/app/components/network-video-meeting";
import {EventAttendanceManagement,type EventAttendanceRow} from "../../apps/web/src/app/components/event-attendance-management";
const rows:EventAttendanceRow[]=[{id:"test-row",membershipId:"test-member",memberName:"Alexandra-Maria Beispiel mit einem sehr langen Nachnamen",organizationName:"Beispielunternehmen für überregionale Unternehmenslösungen GmbH & Co. KG",response:"registered",attendance:"present",guestNames:[],companionCount:0,note:null,onlineMinutes:12,meetingPresence:[{id:"test",joinedAt:"2026-12-08T10:00:00Z",lastSeenAt:"2026-12-08T10:12:00Z",leftAt:"2026-12-08T10:12:00Z"}]}];
function Preview(){const [video,setVideo]=useState(true);return <main className="networkPortal" style={{fontFamily:"system-ui",color:"#17233c",maxWidth:1000,margin:"0 auto",background:"#f4f6fa","--network-primary":"#5667dc","--network-primary-contrast":"#fff"} as React.CSSProperties}>
 <button onClick={()=>setVideo(true)} style={{minHeight:44}}>Videodialog öffnen</button>
 <EventAttendanceManagement rows={rows} onSave={async()=>{}} onExport={async()=>{}}/>
 {video&&<NetworkVideoMeeting networkId="test-only" eventId="test-only" title="Wöchentliches Unternehmermeeting mit Präsentation und gemeinsamem Austausch" people={[]} onClose={()=>setVideo(false)}/>}
 </main>;}
createRoot(document.getElementById("root")!).render(<Preview/>);
