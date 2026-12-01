import {describe,it,expect,vi} from 'vitest';
import {PortalStore} from '../core/portal.store';
import {NetworksService} from './networks.service';
import {fullPortalModules} from './annual-membership';

function fixture(){
  const store=new PortalStore();
  store.networks.clear();store.users.clear();store.networkMemberships.splice(0);store.notifications.splice(0);store.networkConnections.clear();store.networkContents.clear();
  const now=new Date().toISOString();
  for(const id of ['n','other'])store.networks.set(id,{id,slug:id,name:id,status:'active',settings:{closedNetwork:true},enabledModules:fullPortalModules(),createdAt:now,updatedAt:now} as never);
  for(const id of ['a','b','c']){
    store.users.set(id,{id,firstName:id.toUpperCase(),lastName:'Test',email:`${id}@example.invalid`,accountRole:'user',emailVerifiedAt:now} as never);
    store.organizations.set(`o${id}`,{id:`o${id}`,displayName:`Firma ${id}`,networkProfile:{status:'published',logoUrl:null}} as never);
    store.networkMemberships.push({id:`m${id}`,userId:id,networkId:'n',organizationId:`o${id}`,role:'member',status:'active',complimentaryAccess:true,createdAt:now,updatedAt:now} as never);
  }
  store.networkMemberships.push({...store.networkMemberships[0],id:'a-other',networkId:'other'});
  const auth={authenticate:(id:string)=>{const u=store.users.get(id);if(!u)throw Error('auth');return u;}};
  const service=new NetworksService(store,auth as never,{} as never);
  vi.spyOn(store,'persist').mockResolvedValue();
  return {store,service,now};
}
describe('actionable network notifications',()=>{
  it('saves individual read state, is idempotent and never changes other users/networks',async()=>{
    const f=fixture();
    for(const [id,userId,networkId] of [['one','a','n'],['two','a','n'],['peer','b','n'],['foreign','a','other']])f.store.notifications.push({id,userId,type:'network.info',data:{networkId,title:id},readAt:null,createdAt:f.now});
    await f.service.readNetworkNotifications('a','n',{ids:['one']});
    const first=f.store.notifications[0].readAt;
    await f.service.readNetworkNotifications('a','n',{ids:['one']});
    expect(f.store.notifications.map(n=>n.readAt)).toEqual([first,null,null,null]);
    await expect(f.service.readNetworkNotifications('a','n',{ids:['peer']})).rejects.toThrow();
    await expect(f.service.readNetworkNotifications('a','n',{ids:['foreign']})).rejects.toThrow();
    await expect(f.service.readNetworkNotifications('b','other',{ids:['foreign']})).rejects.toThrow();
    expect(f.store.persist).toHaveBeenCalled();
  });
  it('bulk acknowledgement uses an explicit snapshot and leaves newly arrived notices unread',async()=>{
    const f=fixture();
    for(const id of ['one','two'])f.store.notifications.push({id,userId:'a',type:'network.info',data:{networkId:'n',title:id},readAt:null,createdAt:f.now});
    const ids=f.service.accountNetworkInbox('a').map(n=>n.id);
    f.store.notifications.push({id:'new',userId:'a',type:'network.info',data:{networkId:'n',title:'new'},readAt:null,createdAt:f.now});
    await f.service.readNetworkNotifications('a','n',{ids});
    expect(f.store.notifications.filter(n=>!n.readAt).map(n=>n.id)).toEqual(['new']);
    await expect(f.service.readNetworkNotifications('a','n',{ids:'all'})).rejects.toThrow();
  });
  it('accepts only as recipient, returns exact peer/profile/chat links and publishes one network-local pulse',async()=>{
    const f=fixture(),request=f.service.requestConnection('a','n',{recipientId:'b'});
    const incoming=f.service.accountNetworkInbox('b')[0] as any;
    expect(incoming.data.connection).toMatchObject({peerId:'a',membershipId:'ma',canRespond:true,canChat:false});
    expect(f.service.pulse('c','n')).toEqual([]);
    expect(()=>f.service.decideConnection('c','n',request.id,{status:'accepted'})).toThrow();
    f.service.decideConnection('b','n',request.id,{status:'accepted'});
    f.service.decideConnection('b','n',request.id,{status:'accepted'});
    const sender=f.service.accountNetworkInbox('a')[0] as any;
    expect(sender.destination).toBe('/portal/netzwerk/n/kommunikation?partner=b');
    expect(sender.data.connection).toMatchObject({peerId:'b',status:'accepted',canChat:true,canRespond:false});
    expect(f.service.accountNetworkInbox('b').filter(n=>n.data.connectionId===request.id)).toHaveLength(1);
    expect(f.service.pulse('c','n')).toMatchObject([{stage:'connection',partners:[{name:'A Test'},{name:'B Test'}]}]);
    expect(f.service.pulse('a','other')).toEqual([]);
    expect(f.store.networkContents.size).toBe(0);
    expect(f.store.notifications.filter(n=>n.userId==='a'&&n.type==='network.connection.accepted')).toHaveLength(1);
  });
  it('never publishes declined or stale connections and honors feature switches',()=>{
    const f=fixture(),request=f.service.requestConnection('a','n',{recipientId:'b'});
    f.service.decideConnection('b','n',request.id,{status:'declined'});
    expect(f.service.pulse('a','n')).toEqual([]);
    f.store.networkConnections.set('old',{...request,id:'old',status:'accepted',updatedAt:'2020-01-01T00:00:00Z'});
    expect(f.service.pulse('a','n')).toEqual([]);
    const network=f.store.networks.get('n')!;network.settings.features={connections:false};
    expect(f.service.accountNetworkInbox('a')).toEqual([]);
    expect(f.service.pulse('a','n')).toEqual([]);
  });
  it('routes welcome/offer profiles to their own network, including cross-network membership IDs',()=>{
    const f=fixture();
    f.store.notifications.push({id:'profile',userId:'a',type:'network.member.offer',data:{networkId:'other',title:'Angebot',partnerMembershipId:'local-membership'},readAt:null,createdAt:f.now});
    expect(f.service.accountNetworkInbox('a')[0].destination).toBe('/portal/netzwerk/other/mitglieder?profil=local-membership&rubrik=offers');
  });
});
