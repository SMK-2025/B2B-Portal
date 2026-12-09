export type SpeakerState={peerId:string;changedAt:number};
/** Local volume only, with hysteresis so short noises do not constantly move the stage. */
export function nextSpeaker(state:SpeakerState,levels:Array<{peerId:string;level:number}>,now:number):SpeakerState{
 const loudest=[...levels].sort((a,b)=>b.level-a.level)[0];
 if(!loudest||loudest.level<0.035||loudest.peerId===state.peerId)return state;
 const current=levels.find(p=>p.peerId===state.peerId)?.level||0;
 if(state.peerId&&now-state.changedAt<1800)return state;
 if(current>=0.025&&loudest.level<current*1.6)return state;
 return {peerId:loudest.peerId,changedAt:now};
}
