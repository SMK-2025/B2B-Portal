import {describe,it,expect} from "vitest";
import {PortalStore} from "../core/portal.store";
import {AuthService} from "../auth/auth.service";
import {EmailService} from "../auth/email.service";
import {NetworksService} from "./networks.service";

describe("login network availability isolation",()=>{
  it("keeps existing-password login and password reset usable when another network is blocked",async()=>{
    const store=new PortalStore(),auth=new AuthService(store),service=new NetworksService(store,auth,new EmailService());
    const registration=await auth.register({email:"existing@example.test",password:"Existing-Safe-2026!",firstName:"Existing",lastName:"Member"});
    auth.verifyEmail(registration.verificationToken);
    const userId=registration.user.id,now=new Date().toISOString();
    store.organizations.set("company",{id:"company",legalName:"Company",displayName:"Company",role:"both",reviewStatus:"draft",createdAt:now} as any);
    for(const [id,status,trialEndsAt] of [["active","active",null],["blocked","suspended",null],["draft","draft",null],["expired","trial","2020-01-01T00:00:00Z"],["trial","trial","2099-01-01T00:00:00Z"]]){
      store.networks.set(id!,{id,slug:id,name:id,status,trialEndsAt,enabledModules:[],settings:{},createdAt:now} as any);
      store.networkBySlug.set(id!,id!);
      store.networkMemberships.push({id:"member-"+id,networkId:id,userId,organizationId:"company",role:"partner",status:"active",createdAt:now,updatedAt:now} as any);
    }
    store.networkMemberships.push({id:"orphan",networkId:"removed",userId,organizationId:"company",role:"partner",status:"active"} as any);
    store.networks.set("foreign",{id:"foreign",slug:"foreign",name:"Foreign",status:"active",enabledModules:[],settings:{}} as any);
    store.networkMemberships.push({id:"foreign",networkId:"foreign",userId:"other-user",organizationId:"company",role:"partner",status:"active"} as any);
    const login=await auth.login({email:"existing@example.test",password:"Existing-Safe-2026!"});
    const bearer="Bearer "+login.token;
    expect(service.mine(bearer).map(n=>n.network.id)).toEqual(["active","trial"]);
    expect(()=>service.publicBySlug(bearer,"blocked")).toThrow(/nicht freigeschaltet/);
    const reset=await auth.requestPasswordReset({email:"existing@example.test"});
    await auth.resetPassword({token:reset.resetToken,password:"New-Safe-2026!"});
    expect(()=>auth.authenticate(bearer)).toThrow();
    const after=await auth.login({email:"existing@example.test",password:"New-Safe-2026!"});
    expect(service.mine("Bearer "+after.token).map(n=>n.network.id)).toEqual(["active","trial"]);
    expect(store.networkMemberships).toHaveLength(7);
  });
});
