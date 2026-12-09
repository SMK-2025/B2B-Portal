import { describe, it, expect, vi, afterEach } from "vitest";
import { AuthService } from "../auth/auth.service";
import { EmailService } from "../auth/email.service";
import { PortalStore } from "../core/portal.store";
import { OrganizationsService } from "../organizations/organizations.service";
import { NetworksService } from "./networks.service";
import { annualOrder, pricing } from "./annual-membership";
describe("personal annual membership billing", () => {
  it('stores, preserves, removes and tenant-isolates a personal photo in member cards and company detail',async()=>{
    const f=await fixture(),org=f.orgs.create(f.member,f.input,true),photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=';
    const saved=f.networks.updateOwnProfile(f.member,f.network.id,{publish:false,contactPhotoUrl:photo,logoUrl:'https://example.org/logo.png'});
    expect(saved.contactPhotoUrl).toBe(photo);const {contactPhotoUrl:_,...legacy}=saved;
    expect(f.networks.participants(f.owner,f.network.id).find(p=>p.userId===f.store.networkMemberships[0].userId)?.contactPhotoUrl).toBeNull();
    expect(f.networks.updateOwnProfile(f.member,f.network.id,{...legacy,publish:false}).contactPhotoUrl).toBe(photo);
    org.networkProfile!.status='published';const membership=f.store.networkMemberships[0];
    expect(f.networks.participants(f.member,f.network.id).find(p=>p.userId===membership.userId)).toMatchObject({contactPhotoUrl:photo,logoUrl:'https://example.org/logo.png'});
    expect(()=>f.networks.participants(f.member,'other-network')).toThrow();
    expect(f.networks.memberPage(f.member,f.network.id,{}).items[0].organization?.networkProfile?.contactPhotoUrl).toBe(photo);
    expect(f.networks.memberDetail(f.member,f.network.id,membership.id).organization?.networkProfile?.contactPhotoUrl).toBe(photo);
    expect(()=>f.networks.updateOwnProfile(f.owner,f.network.id,{contactPhotoUrl:null})).toThrow();
    expect(()=>f.networks.memberDetail(f.member,'other-network',membership.id)).toThrow();
    const copy=new PortalStore();(copy as unknown as {hydrate:(v:unknown)=>void}).hydrate(JSON.parse(f.store.snapshot()));expect(copy.organizations.get(org.id)?.networkProfile?.contactPhotoUrl).toBe(photo);
    const removed=f.networks.updateOwnProfile(f.member,f.network.id,{...org.networkProfile,publish:false,contactPhotoUrl:null});expect(removed.contactPhotoUrl).toBeNull();expect(removed.logoUrl).toBe('https://example.org/logo.png');
    expect(f.networks.participants(f.member,f.network.id).find(p=>p.userId===membership.userId)?.contactPhotoUrl).toBeNull();
  });
  it('hides unpublished companies from members in directory, detail and hero but keeps manager access',async()=>{
    const f=await fixture();const org=f.orgs.create(f.member,f.input,true);const membership=f.store.networkMemberships[0];
    org.networkProfile={status:'draft',companyName:'Private draft',tagline:'Draft',heroImageUrl:'private-image'} as any;
    expect(f.networks.memberPage(f.member,f.network.id,{}).total).toBe(0);
    expect(()=>f.networks.memberDetail(f.member,f.network.id,membership.id)).toThrow(/nicht veröffentlicht/);
    expect(()=>f.networks.memberHero(f.member,f.network.id,membership.id)).toThrow();
    expect(f.networks.memberPage(f.owner,f.network.id,{}).total).toBe(1);
    expect(f.networks.memberDetail(f.owner,f.network.id,membership.id).organization?.networkProfile?.status).toBe('draft');
    org.networkProfile!.status='published';
    expect(f.networks.memberPage(f.member,f.network.id,{}).total).toBe(1);
    expect(f.networks.memberHero(f.member,f.network.id,membership.id).heroImageUrl).toBe('private-image');
  });
  it('limits own company pages, requires ownership and prevents duplicate homepage variants',async()=>{
    const f=await fixture();f.orgs.create(f.member,f.input,true);
    expect(()=>f.networks.createCompanyPage(f.member,f.network.id,{companyName:'Brand',websiteUrl:'https://brand.test'})).toThrow(/bestätigen/);
    expect(()=>f.networks.createCompanyPage(f.member,f.network.id,{companyName:'Brand',websiteUrl:'https://www.example.de/path',ownershipConfirmed:true})).toThrow(/bereits eingebunden/);
    for(let i=1;i<=4;i++)f.networks.createCompanyPage(f.member,f.network.id,{companyName:'Brand '+i,websiteUrl:`https://brand${i}.test`,ownershipConfirmed:true});
    expect(f.networks.companyPages(f.member,f.network.id).pages).toHaveLength(4);
    expect(()=>f.networks.createCompanyPage(f.member,f.network.id,{companyName:'Brand 5',websiteUrl:'https://brand5.test',ownershipConfirmed:true})).toThrow(/maximal fünf/);
    expect(f.store.networkOrders.size).toBe(1);expect(f.store.networkMemberships).toHaveLength(1);
    expect(()=>f.networks.companyPages(f.owner,f.network.id)).toThrow();
  });
  it('keeps additional pages private until operator approval and isolates editing, directory detail and media',async()=>{
    const f=await fixture();f.orgs.create(f.member,f.input,true);
    const page=f.networks.createCompanyPage(f.member,f.network.id,{companyName:'Other Brand',websiteUrl:'https://other-brand.test',ownershipConfirmed:true});
    const profile={companyName:'Other Brand',websiteUrl:'https://other-brand.test',tagline:'Eigene digitale Marke',description:'Eine eigenständige Marke für unsere digitalen Leistungen und Produkte.',services:'Software und Beratung',street:'Teststraße 12',postalCode:'12345',city:'Teststadt',country:'Deutschland',contactName:'Mara Partner',contactPosition:'Inhaberin',contactEmail:'partner@example.de',contactPhone:'0123456789',heroImageUrl:'data:image/webp;base64,'+'A'.repeat(1024),publish:true};
    const saved=f.networks.saveCompanyPage(f.member,f.network.id,page.id,profile);expect(saved.status).toBe('draft');expect(page.reviewStatus).toBe('pending');
    const membership=f.store.networkMemberships[0],directoryId=membership.id+'~'+page.id;
    expect(f.networks.memberPage(f.member,f.network.id,{}).total).toBe(0);
    expect(()=>f.networks.memberDetail(f.member,f.network.id,directoryId)).toThrow();
    expect(()=>f.networks.memberHero(f.member,f.network.id,directoryId)).toThrow();
    expect(()=>f.networks.decideCompanyPage(f.member,f.network.id,membership.userId,page.id,{decision:'approved'})).toThrow();
    const other=f.networks.create(f.owner,{name:'Other Network',slug:'other-company-network'});f.networks.setAccess(f.owner,other.id,{status:'active'});
    expect(()=>f.networks.ownCompanyPage(f.member,other.id,page.id)).toThrow();
    expect(()=>f.networks.reviewCompanyPages(f.owner,other.id,membership.userId)).toThrow();
    f.networks.decideCompanyPage(f.owner,f.network.id,membership.userId,page.id,{decision:'approved'});
    const result=f.networks.memberPage(f.member,f.network.id,{q:'Other Brand'});expect(result.total).toBe(1);expect(result.items[0].id).toBe(directoryId);expect(JSON.stringify(result)).not.toContain('data:image/webp');
    expect(f.networks.memberDetail(f.member,f.network.id,directoryId).id).toBe(membership.id);
    expect(f.networks.memberHero(f.member,f.network.id,directoryId).heroImageUrl).toBe(profile.heroImageUrl);
    expect(f.networks.memberDetail(f.member,f.network.id,directoryId).organization?.networkProfile?.companyName).toBe('Other Brand');
    expect(()=>f.networks.memberDetail(f.owner,other.id,directoryId)).toThrow();
    expect(()=>f.networks.memberHero(f.owner,other.id,directoryId)).toThrow();
    f.networks.saveCompanyPage(f.member,f.network.id,page.id,{...profile,tagline:'Geänderter Auftritt'});expect(page.reviewStatus).toBe('pending');expect(page.profile?.status).toBe('draft');
    expect(f.networks.memberPage(f.member,f.network.id,{}).total).toBe(0);
    const source=f.store.users.get(membership.userId)!;
    f.store.users.set('other-owner',{...source,id:'other-owner',email:'other-owner@example.de'});f.store.userByEmail.set('other-owner@example.de','other-owner');
    const org=f.store.organizations.get(membership.organizationId)!;f.store.organizations.set('other-org',{...org,id:'other-org',additionalCompanyPages:[]});
    f.store.networkMemberships.push({...membership,id:'other-membership',userId:'other-owner',organizationId:'other-org',complimentaryAccess:true});f.store.memberships.push({userId:'other-owner',organizationId:'other-org',role:'admin'});
    const intruder='Bearer '+(await f.auth.login({email:'other-owner@example.de',password:'Sicher-Portal-2026!'})).token;
    expect(()=>f.networks.ownCompanyPage(intruder,f.network.id,page.id)).toThrow(/nicht gefunden/);
    expect(()=>f.networks.saveCompanyPage(intruder,f.network.id,page.id,profile)).toThrow();
    expect(()=>f.networks.decideCompanyPage(intruder,f.network.id,membership.userId,page.id,{decision:'approved'})).toThrow();
  });
  it('bounds directory pages, loads large media only on detail and isolates every network',async()=>{
    const f=await fixture();const org=f.orgs.create(f.member,f.input,true);
    org.networkProfile={status:'published',companyName:'Partner GmbH',tagline:'Beratung',services:'Software',logoUrl:null,heroImageUrl:'data:image/webp;base64,'+'A'.repeat(4096),sections:[{title:'Detail',body:'Nur im Profil'}],documents:[]} as any;
    for(let i=0;i<30;i++){
      const uid='page-user-'+i,oid='page-org-'+i;
      f.store.users.set(uid,{id:uid,firstName:'Page',lastName:String(i),email:uid+'@example.test',accountRole:'member'} as any);
      f.store.organizations.set(oid,{id:oid,displayName:'Company '+i,legalName:'Company '+i,networkProfile:{...org.networkProfile,status:i===0?'draft':'published',services:i===0?'PRIVATE_SEARCH':'Service '+i}} as any);
      f.store.networkMemberships.push({id:'page-'+i,networkId:f.network.id,userId:uid,organizationId:oid,role:'member',status:'active'} as any);
    }
    const page=f.networks.memberPage(f.member,f.network.id,{page:2,pageSize:12});
    expect(page.items).toHaveLength(12);expect(page.total).toBe(30);
    expect(JSON.stringify(page.items)).not.toContain('data:image/webp');expect(JSON.stringify(page.items)).not.toContain('Nur im Profil');
    expect(f.networks.memberDetail(f.member,f.network.id,page.items[0].id).organization?.networkProfile).toHaveProperty('heroImageUrl');
    expect(f.networks.memberHero(f.member,f.network.id,page.items[0].id).heroImageUrl).toBe(org.networkProfile!.heroImageUrl);
    expect(()=>f.networks.memberHero(undefined,f.network.id,page.items[0].id)).toThrow();
    expect(f.networks.memberPage(f.member,f.network.id,{q:'PRIVATE_SEARCH'}).items).toHaveLength(0);
    const other=f.networks.create(f.owner,{name:'Other network',slug:'other-network'});f.networks.setAccess(f.owner,other.id,{status:'active'});
    expect(()=>f.networks.memberDetail(f.owner,other.id,page.items[0].id)).toThrow(/nicht verfügbar/);
    expect(()=>f.networks.memberPage(f.member,other.id,{})).toThrow();
  });
  it("rejects reusing a company's mutable profile across networks", async () => {
    const f=await fixture();const org=f.orgs.create(f.member,f.input,true);
    const user=f.store.userByEmail.get("partner@example.de")!;
    const other=f.networks.create(f.owner,{name:"Isolated target",slug:"isolated-target"});
    f.networks.setAccess(f.owner,other.id,{status:"active"});
    const before=f.store.networkMemberships.length;
    expect(()=>f.networks.addMember(f.owner,other.id,{organizationId:org.id,userId:user,role:"member"})).toThrow(/unabhängige Kopie/);
    expect(f.store.networkMemberships).toHaveLength(before);
    expect(()=>f.networks.listMembers(f.member,other.id)).toThrow();
  });
  it("validates private partner PDF documents, preserves omitted uploads and rejects forged or excessive files", async () => {
    const f=await fixture(); f.orgs.create(f.member,f.input,true);
    const bytes=Buffer.from("%PDF-1.7\nTest document");
    const pdf={name:"Präsentation.pdf",mimeType:"application/pdf",size:bytes.length,dataUrl:"data:application/pdf;base64,"+bytes.toString("base64")};
    const saved=f.networks.updateOwnProfile(f.member,f.network.id,{publish:false,documents:[pdf]});
    expect(saved.documents).toHaveLength(1);
    const id=saved.documents![0].id;
    expect(f.networks.updateOwnProfile(f.member,f.network.id,{publish:false}).documents![0].id).toBe(id);
    expect(f.networks.updateOwnProfile(f.member,f.network.id,{publish:false,documents:[pdf]}).documents![0].id).toBe(id);
    for(const documents of [[{...pdf,mimeType:"text/html"}],[{...pdf,size:1}],Array(6).fill(pdf),[{...pdf,dataUrl:"data:application/pdf;base64,YWJj",size:3}]])
      expect(()=>f.networks.updateOwnProfile(f.member,f.network.id,{publish:false,documents})).toThrow();
    expect(f.networks.ownProfile(f.member,f.network.id).profile!.documents![0].id).toBe(id);
    expect(()=>f.networks.updateOwnProfile(f.owner,f.network.id,{documents:[]})).toThrow();
    expect(f.networks.updateOwnProfile(f.member,f.network.id,{publish:false,documents:[]}).documents).toEqual([]);
  });
  it("announces published company offers once per change only inside their network with a partner-page target and logo", async () => {
    const f=await fixture(); f.orgs.create(f.member,f.input,true);
    const profile={publish:true,companyName:"Angebot GmbH",tagline:"Hallo Netzwerk",description:"Wir helfen Unternehmen vor Ort.",services:"Persönliche Beratung",
      street:"Beispielweg 1",postalCode:"51371",city:"Leverkusen",country:"Deutschland",contactName:"Anna Beispiel",contactPosition:"Inhaberin",contactPhone:"02140000",contactEmail:"angebot@example.test",
      logoUrl:"https://example.test/logo.png",offers:"Beratung zum Kennenlernen"};
    f.networks.updateOwnProfile(f.member,f.network.id,{...profile,publish:false});
    expect([...f.store.networkContents.values()].some(i=>i.data.partnerMembershipId)).toBe(false);
    f.networks.updateOwnProfile(f.member,f.network.id,profile);
    f.networks.updateOwnProfile(f.member,f.network.id,profile);
    let posts=f.networks.listContent(f.member,f.network.id,"noticeboard").filter(i=>i.data.partnerMembershipId);
    expect(posts).toHaveLength(1); expect(posts[0]).toMatchObject({networkId:f.network.id,visibility:"members",data:{profileArea:"offers",boardImageUrl:profile.logoUrl,boardImageIsLogo:true}});
    const key=posts[0].id;
    f.networks.updateOwnProfile(f.member,f.network.id,{...profile,offers:"Neues Angebot"});
    posts=f.networks.listContent(f.member,f.network.id,"noticeboard").filter(i=>i.data.partnerMembershipId);
    expect(posts).toHaveLength(1); expect(posts[0].id).toBe(key); expect(posts[0].description).toBe("Neues Angebot");
    expect(f.store.notifications.filter(n=>n.type==="network.member.offer").every(n=>n.data.networkId===f.network.id&&!n.data.welcomeMail)).toBe(true);
    f.networks.updateOwnProfile(f.member,f.network.id,{...profile,offers:""});
    expect(f.networks.listContent(f.member,f.network.id,"noticeboard").some(i=>i.id===key)).toBe(false);
  });
  it("does not create a personal invoice for centrally funded service members",async()=>{
    const f=await fixture();f.network.settings.memberPaymentModel="network";
    const input={firstName:"Test",lastName:"Zentral",legalName:"Zentrale GmbH",email:"central-test@example.test",reference:"Auftragsmail vom 01.11.",confirmed:true,central:true};
    expect(()=>f.networks.createServiceMember(f.member,f.network.id,input)).toThrow();
    const {userId}=f.networks.createServiceMember(f.owner,f.network.id,input);
    expect(f.store.users.get(userId)?.serviceSetup?.orderId).toBe(null);
    expect(f.store.networkOrders.size).toBe(0);
    expect(()=>f.networks.serviceInvoice(f.owner,f.network.id,userId)).toThrow();
  });
  it("keeps commissioned setup silent and private until handover; only the operator can release billing", async () => {
    const f = await fixture(),
      networkId = f.network.id,
      email = "prepared@example.test";
    const input = {
      ...f.input,
      email,
      firstName: "Anna",
      lastName: "Partner",
      reference: "Auftrag A-17",
      confirmed: true,
      central: false,
    };
    const mail = vi.spyOn(f.email, "sendServiceHandover").mockResolvedValue();
    const reset = vi.spyOn(f.email, "sendPasswordReset").mockResolvedValue();
    const { userId } = f.networks.createServiceMember(
      f.owner,
      networkId,
      input,
    );
    expect(() =>
      f.networks.createServiceMember(f.owner, networkId, input),
    ).toThrow();
    expect(f.store.networkMemberships.some((m) => m.userId === userId)).toBe(
      false,
    );
    expect(() =>
      f.networks.serviceInvoice(f.owner, networkId, userId),
    ).toThrow();
    expect(() =>
      f.networks.serviceProfile(f.member, networkId, userId),
    ).toThrow();
    expect(() => f.networks.serviceProfile(f.owner, "other", userId)).toThrow();
    await f.auth.requestPasswordReset({ email });
    expect(reset).not.toHaveBeenCalled();
    await expect(
      f.networks.handoverService(f.owner, networkId, userId),
    ).rejects.toThrow();
    expect(mail).not.toHaveBeenCalled();
    const profile = f.networks.serviceProfile(f.owner, networkId, userId, {
      companyName: "Testfirma",
      tagline: "Unser Motto",
      description: "Wir bieten Geschäftspartnern Beratung vor Ort.",
      services: "Beratungsleistungen",
      contactName: "Anna Partner",
      contactEmail: email,
      contactPosition: "Inhaberin",
      contactPhone: "01234567",
      street: "Musterstraße 8",
      postalCode: "51371",
      city: "Leverkusen",
      country: "Deutschland",
      publish: true,
    });
    expect(profile).toMatchObject({ status: "draft" });
    mail.mockRejectedValueOnce(new Error("Mailfehler"));
    await expect(
      f.networks.handoverService(f.owner, networkId, userId),
    ).rejects.toThrow("Mailfehler");
    expect(() =>
      f.networks.serviceInvoice(f.owner, networkId, userId),
    ).toThrow();
    await f.networks.handoverService(f.owner, networkId, userId);
    const old = mail.mock.lastCall![3];
    expect(f.networks.serviceInvoice(f.owner, networkId, userId)).toMatchObject(
      {
        manualServiceInvoice: true,
        orderedByUserId: userId,
        termsAccepted: false,
      },
    );
    expect(() =>
      f.networks.serviceInvoice(f.member, networkId, userId),
    ).toThrow();
    await f.networks.handoverService(f.owner, networkId, userId);
    const token = mail.mock.lastCall![3],
      password = "Sicher-Testen-2026!",
      claim = {
        network: f.network.slug,
        password,
        confirmation: password,
        token,
      };
    await expect(
      f.networks.claimService({ ...claim, token: old }),
    ).rejects.toThrow();
    await expect(
      f.networks.claimService({ ...claim, confirmation: "anders" }),
    ).rejects.toThrow();
    for (const invalid of ["BeispielKunde2026", "Password-Test-2026!", "Abcdef!!!!!!2026"]) {
      await expect(f.networks.claimService({ ...claim, password: invalid, confirmation: invalid })).rejects.toMatchObject({ status: 400 });
    }
    // Invalid passwords must not consume the link; a valid retry still succeeds.
    await f.networks.claimService(claim);
    await expect(f.networks.claimService(claim)).rejects.toThrow();
    expect(
      f.networks.mine(
        "Bearer " + (await f.auth.login({ email, password })).token,
      )[0].reviewPrepared,
    ).toBe(true);
  });
  it.each([false, true])("hands over an individually free partner without charging anyone (central=%s)", async (central) => {
    const f = await fixture(), id = f.network.id, email = "gratis@example.test";
    if (central) f.network.settings.memberPaymentModel = "network";
    const input = { email, firstName: "Anna", lastName: "Partner", legalName: "Gratisfirma",
      reference: "Auftrag A-18", confirmed: true, central, complimentaryAccess: true };
    expect(() => f.networks.createServiceMember(f.member, id, input)).toThrow();
    const { userId } = f.networks.createServiceMember(f.owner, id, input);
    expect(f.networks.adminUsers(f.owner, id).users.find(u => u.userId === userId))
      .toMatchObject({ complimentaryAccess: true, centrallyFunded: false });
    f.networks.serviceProfile(f.owner, id, userId, {companyName:"Gratisfirma", tagline:"Unser Motto",
      description:"Wir beraten Geschäftspartner vor Ort.", services:"Beratung", contactName:"Anna Partner",
      contactEmail:email, contactPosition:"Inhaberin", contactPhone:"01234567", street:"Weg 8",
      postalCode:"51371",city:"Leverkusen",country:"Deutschland"});
    const mail = vi.spyOn(f.email, "sendServiceHandover").mockResolvedValue();
    await f.networks.handoverService(f.owner,id,userId);
    const password = "Sicher-Testen-2026!";
    await f.networks.claimService({token:mail.mock.lastCall![3],network:f.network.slug,password,confirmation:password});
    const auth = "Bearer " + (await f.auth.login({email,password})).token;
    expect(f.networks.billingOffer(auth,id).complimentaryAccess).toBe(true);
    expect(f.networks.myBilling(auth,id)).toHaveLength(0);
    expect(f.store.networkMemberships.find(m => m.userId === userId)).toMatchObject({
      role:"organization_admin", status:"active", complimentaryAccess:true, centrallyFunded:false });
    expect(() => f.networks.serviceInvoice(f.owner,id,userId)).toThrow();
  });
  it("attributes a confirmed booking once and announces only the published partner page", async () => {
    const f=await fixture(), id=f.network.id; f.orgs.create(f.member,f.input);
    const {path}=await f.networks.referral(f.member,id,{});
    const personal=f.networks.resolveSharedInvitation({invite:new URL(path,"https://test.invalid").searchParams.get("invite"),email:"referred@example.test"});
    const reg=await f.auth.register({email:"referred@example.test",password:"Pass-Test-2027!",firstName:"Eva",lastName:"Gast",networkInviteToken:personal.invite},true);
    expect(f.store.notifications.some(n=>n.type==="network.referral.success")).toBe(false);
    f.auth.verifyEmail(reg.verificationToken);
    const token="Bearer "+(await f.auth.login({email:"referred@example.test",password:"Pass-Test-2027!"})).token;
    f.orgs.create(token,{...f.input,legalName:"Neue Firma",networkInviteToken:personal.invite});
    expect(f.store.notifications.filter(n=>n.type==="network.referral.success")).toMatchObject([{userId:f.registered.user.id,data:{networkId:id,creditMonths:1}}]);
    expect(f.store.notifications.some(n=>n.type==="network.member.welcome")).toBe(false);
    const profile={publish:true,companyName:"Neue Firma",tagline:"Hallo Netzwerk",description:"Wir helfen Unternehmen vor Ort.",services:"Persönliche Beratung",
      street:"Beispielweg 1",postalCode:"51371",city:"Leverkusen",country:"Deutschland",contactName:"Eva Gast",contactPosition:"Inhaberin",contactPhone:"02140000",contactEmail:"referred@example.test"};
    f.networks.updateOwnProfile(token,id,profile);
    f.networks.updateOwnProfile(token,id,profile);
    expect(f.store.notifications.filter(n=>n.type==="network.member.welcome")).toMatchObject([{userId:f.registered.user.id,data:{networkId:id}}]);
    const feed=f.networks.listContent(f.member,id,"noticeboard");
    expect(feed.some(item=>item.title==="Neu im Netzwerk: Neue Firma")).toBe(true);
    const welcome = feed.find(item=>item.title==="Neu im Netzwerk: Neue Firma")!;
    expect(welcome.data.boardImageUrl).toBeTruthy();
    const company = [...f.store.organizations.values()].find(o=>o.networkProfile?.contactEmail==="referred@example.test")!;
    company.networkProfile!.logoUrl = "https://example.test/firmenlogo.png";
    expect(f.networks.listContent(f.member,id,"noticeboard").find(i=>i.id===welcome.id)?.data).toMatchObject({boardImageUrl:company.networkProfile!.logoUrl,boardImageIsLogo:true});
    expect(f.networks.dashboard(f.member,id).announcements.find(i=>i.id===welcome.id)?.data.boardImageUrl).toBe(company.networkProfile!.logoUrl);
    expect(feed.every(item=>item.networkId===id && item.data.kind!=="network_invitation")).toBe(true);
  });
  it("waives a commissioned order only before invoice issuance", async () => {
    const f=await fixture(), id=f.network.id, {userId}=f.networks.createServiceMember(f.owner,id,{...f.input,firstName:"Eva",lastName:"Gast",email:"free@example.test",reference:"Auftrag 1",central:false,confirmed:true});
    await expect(f.networks.waiveService(f.member,id,userId,async()=>{})).rejects.toThrow();
    await expect(f.networks.waiveService(f.owner,id,userId,async()=>{throw Error("Beleg vorhanden");})).rejects.toThrow();
    expect(f.store.users.get(userId)?.serviceSetup?.orderId).toBeTruthy();
    await f.networks.waiveService(f.owner,id,userId,async()=>{});
    expect(f.store.users.get(userId)?.serviceSetup).toMatchObject({orderId:null,complimentaryAccess:true});
  });
  it.each(["unternehmernetzwerkleverkusen", "unternehmernetzwerkkoeln"])("keeps legacy %s requests locked until owner approval and normal booking", async (slug) => {
    const f = await fixture();
    f.store.networkBySlug.delete(f.network.slug);
    f.network.slug = slug;
    f.store.networkBySlug.set(f.network.slug, f.network.id);
    const request = {
      network: f.network.slug,
      email: "request@example.de",
      password: "Sicher-Portal-2026!",
      firstName: "Robin",
      lastName: "Anfrage",
      company: "Anfrage GmbH",
      affiliation: slug === "unternehmerfreunde" ? "Interesse an einer Mitgliedschaft" : slug === "bayer04leverkusen" ? "Hospitality-/VIP-Gast" : slug === "unternehmernetzwerkkoeln" ? "Unternehmenssitz in Köln" : "Unternehmenssitz in Leverkusen",
      accurate: true,
      offerVersion: f.networks.participationQuote(f.network.slug).version,
      costsAccepted: true,
      termsAccepted: true,
      privacyAcknowledged: true,
    };
    for (const change of [
      { costsAccepted: false },
      { termsAccepted: false },
      { privacyAcknowledged: false },
      { offerVersion: "stale" },
    ])
      await expect(
        f.networks.requestParticipation({ ...request, ...change }),
      ).rejects.toThrow();
    expect(f.store.userByEmail.has("request@example.de")).toBe(false);
    await f.networks.requestParticipation(request);
    const stored = [...f.store.networkContents.values()].find(
      (i) => i.data.email === "request@example.de",
    )!;
    // A request saved before direct city registration remains approval-gated.
    stored.data.admissionStatus="pending";
    delete stored.data.admissionOnboardingToken;
    delete stored.data.directCityRegistration;
    expect(stored.data.participationConsent).toMatchObject({
      costsAccepted: true,
      termsAccepted: true,
      privacyAcknowledged: true,
      offer: { version: request.offerVersion },
    });
    const mail = vi.mocked(f.email.sendVerification).mock.calls.at(-1)![0];
    f.auth.verifyEmail(mail.token);
    const session = `Bearer ${(await f.auth.login({ email: "request@example.de", password: "Sicher-Portal-2026!" })).token}`;
    expect(
      f.networks.participationStatus(session, f.network.slug),
    ).toMatchObject({
      status: "pending",
      preview: { slug: f.network.slug, name: f.network.name },
    });
    expect(f.networks.mine(session)).toEqual([]);
    expect(f.networks.claimInitiatorInvitation(session).claimed).toBe(false);
    expect(() => f.networks.publicBySlug(session, f.network.slug)).toThrow();
    expect(() =>
      f.networks.invitationQuote({ invite: mail.networkInviteToken }),
    ).toThrow();
    expect(() =>
      f.orgs.create(
        session,
        { ...f.input, networkInviteToken: mail.networkInviteToken },
        true,
      ),
    ).toThrow();
    await expect(
      f.networks.adminUserAction(session, f.network.id, {
        email: "request@example.de",
        action: "approveRequest",
      }),
    ).rejects.toThrow();
    expect(f.store.networkOrders.size).toBe(0);
    await f.networks.adminUserAction(f.owner, f.network.id, {
      email: "request@example.de",
      action: "approveRequest",
    });
    expect(f.networks.participationNetworks(session)).toEqual([
      { slug: f.network.slug, name: f.network.name },
    ]);
    const approved = f.networks.participationStatus(session, f.network.slug);
    expect(approved.status).toBe("approved");
    expect(f.networks.mine(session)).toEqual([]);
    f.orgs.create(
      session,
      { ...f.input, networkInviteToken: approved.invite },
      true,
    );
    expect(f.networks.mine(session)).toHaveLength(1);
    expect(f.networks.mine(session)[0].needsPartnerSetup).toBe(true);
    const org = f.store.organizations.get(
      f.networks.mine(session)[0].membership.organizationId,
    )!;
    org.networkProfile = { status: "draft" } as NonNullable<
      typeof org.networkProfile
    >;
    expect(f.networks.mine(session)[0].needsPartnerSetup).toBe(false);
    expect(f.store.networkOrders.size).toBe(1);
    const uid = f.store.userByEmail.get(request.email)!;
    const erase = {
      action: "deleteUser",
      email: request.email,
      confirmUserId: uid,
      confirmEmail: request.email,
      confirmNetwork: f.network.id,
    };
    await expect(
      f.networks.adminUserAction(session, f.network.id, erase),
    ).rejects.toThrow();
    await expect(
      f.networks.adminUserAction(f.owner, f.network.id, {
        ...erase,
        confirmUserId: "wrong",
      }),
    ).rejects.toThrow();
    expect(f.networks.myBilling(session, f.network.id)).toHaveLength(1);
    expect(f.networks.myBilling(session, "different-network")).toHaveLength(0);
    await f.networks.adminUserAction(f.owner, f.network.id, erase);
    expect(() => f.auth.authenticate(session)).toThrow();
    expect(f.store.userByEmail.has(request.email)).toBe(false);
    expect(f.store.networkOrders.size).toBe(0);
    expect(
      f.networks
        .adminUsers(f.owner, f.network.id)
        .users.some((x) => x.email === request.email),
    ).toBe(false);
  });
  it("quotes six months from January without changing other networks", async () => {
    const f = await fixture();
    f.networks.memberPricing(f.owner, f.network.id, {
      monthlyNetCents: 6900,
      billing: {
        months: 6,
        freeUntil: "2026-12-31",
        paidFrom: "2027-01-01",
        paidThrough: "2027-06-30",
        autoRenew: true,
        renewalMonths: 12,
        automaticInvoices: true,
      },
    });
    expect(pricing(f.network)).toMatchObject({
      months: 6,
      annualNetCents: 41400,
      grossCents: 49266,
    });
  });
  it("snapshots a five-month season only after explicit consent and supports timely renewal opt-out", async () => {
    const f = await fixture();
    f.networks.memberPricing(f.owner, f.network.id, {
      monthlyNetCents: 6900,
      billing: {
        months: 5,
        freeUntil: "2027-01-31",
        paidFrom: "2027-02-01",
        paidThrough: "2027-06-30",
        autoRenew: true,
        renewalMonths: 12,
        automaticInvoices: true,
      },
    });
    const version = f.network.settings.memberBilling!.version;
    expect(pricing(f.network)).toMatchObject({
      months: 5,
      annualNetCents: 34500,
      grossCents: 41055,
    });
    expect(() => f.orgs.create(f.member, f.input, true)).toThrow();
    f.orgs.create(
      f.member,
      {
        ...f.input,
        acceptedBillingVersion: version,
        renewalAccepted: true,
        pdfInvoiceAccepted: true,
      },
      true,
    );
    const order = [...f.store.networkOrders.values()][0];
    expect(order.minimumTermMonths).toBe(5);
    expect(order.billingPolicy).toMatchObject({
      version,
      invoiceDate: "2027-01-16",
      paymentDueDate: "2027-01-30",
      renewalDeadline: null,
      renewalInvoiceDate: null,
      autoRenew: false,
    });
    expect(order.serviceEndsAt).toBe("2027-06-30T22:00:00.000Z");
    f.networks.changeRenewal(f.member, f.network.id, order.id, {
      enabled: false,
    });
    expect(order.billingPolicy?.renewalDisabledAt).toBeTruthy();
    expect(() =>
      f.networks.changeRenewal(f.owner, f.network.id, order.id, {
        enabled: true,
      }),
    ).toThrow();
    f.networks.memberPricing(f.owner, f.network.id, { monthlyNetCents: 8000 });
    expect(order.monthlyNetCents).toBe(6900);
    expect(order.grossCents).toBe(41055);
  });
  afterEach(() => vi.unstubAllEnvs());
  it("publishes or withdraws an event in the same save without partial writes or member escalation", async () => {
    vi.stubEnv("PUBLIC_HOMEPAGE_MEDIA_ORIGIN", "https://api.example.test");
    const f = await fixture();
    f.orgs.create(f.member, f.input, true);
    f.store.networkBySlug.delete(f.network.slug);
    f.network.slug = "unternehmerfreunde";
    f.store.networkBySlug.set(f.network.slug, f.network.id);
    const input = {
      type: "event",
      title: "Gemeinsames Frühstück",
      description: "Wir lernen uns kennen.",
      status: "published",
      visibility: "members",
      startsAt: "2026-10-10T08:00:00Z",
      endsAt: "2026-10-10T10:00:00Z",
      homepagePublish: true,
      data: {
        category: "Netzwerkveranstaltung",
        timezone: "Europe/Berlin",
        publicLocation: "Wiehl",
        organizer: "Unternehmerfreunde",
        participationTerms: "Anmeldung erforderlich",
        cost: "Kostenfrei",
        eventStatus: "scheduled",
        imageUrl:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=",
      },
    };
    const before = f.store.networkContents.size;
    expect(() =>
      f.networks.createContent(f.member, f.network.id, input),
    ).toThrow();
    expect(f.store.networkContents.size).toBe(before);
    expect(() =>
      f.networks.createContent(f.owner, f.network.id, {
        ...input,
        startsAt: null,
      }),
    ).toThrow();
    expect(f.store.networkContents.size).toBe(before);
    const event = f.networks.createContent(f.owner, f.network.id, input);
    expect(event.homepageGrants?.events?.enabled).toBe(true);
    expect(() =>
      f.networks.updateContent(f.owner, f.network.id, event.id, {
        title: "Nicht gespeichert",
        homepagePublish: true,
        startsAt: null,
      }),
    ).toThrow();
    expect(f.store.networkContents.get(event.id)?.title).toBe(input.title);
    const revoked = f.networks.updateContent(f.owner, f.network.id, event.id, {
      homepagePublish: false,
    });
    expect(revoked.homepageGrants?.events?.enabled).toBe(false);
    expect(revoked.homepageGrants?.recaps).toBeUndefined();
    f.networks.updateContent(f.owner, f.network.id, event.id, {
      visibility: "administrators",
    });
    const published = f.networks.updateContent(
      f.owner,
      f.network.id,
      event.id,
      {
        visibility: "members",
        homepagePublish: true,
        data: { publicLocation: "Wiehl, Restaurant" },
      },
    );
    expect(published.visibility).toBe("members");
    expect(published.homepageGrants?.events?.enabled).toBe(true);
    expect(published.data.imageUrl).toBe(input.data.imageUrl);
    expect(published.data.organizer).toBe(input.data.organizer);
    expect(published.data.cost).toBe(input.data.cost);
    const minimal = f.networks.createContent(f.owner, f.network.id, {
      ...input,
      data: { category: "Netzwerkveranstaltung" },
    });
    expect(minimal.homepageGrants?.events?.enabled).toBe(true);
  });
  it("registers centrally funded members without personal billing and keeps individual networks unchanged", async () => {
    const f = await fixture();
    const central = f.networks.create(f.owner, {
      name: "Zentrales Netzwerk",
      slug: "zentrales-netzwerk",
      memberPaymentModel: "network",
    });
    expect(central.status).toBe("draft");
    f.networks.setAccess(f.owner, central.id, { status: "active" });
    const link = f.networks.sharedInvitation(f.owner, central.id, {
      confirmName: central.name,
      confirmAgain: central.name,
    });
    const personal = f.networks.resolveSharedInvitation({
      invite: new URL(link.path, "https://example.de").searchParams.get(
        "invite",
      )!,
      email: "partner@example.de",
    });
    const quote = f.networks.invitationQuote({ invite: personal.invite });
    expect(quote.memberPaymentModel).toBe("network");
    expect(quote).not.toHaveProperty("grossCents");
    const input = {
      networkInviteToken: personal.invite,
      legalName: "Zentral GmbH",
      displayName: "Zentral GmbH",
      termsAccepted: true,
    };
    expect(() =>
      f.orgs.create(f.member, { ...input, termsAccepted: false }, true),
    ).toThrow();
    f.orgs.create(f.member, input, true);
    expect(f.store.networkOrders.size).toBe(0);
    expect(
      f.store.networkMemberships.find((m) => m.networkId === central.id)
        ?.centrallyFunded,
    ).toBe(true);
    expect(
      f.networks.publicBySlug(f.member, central.slug).enabledModules,
    ).toContain("documents");
    expect(
      f.networks.adminList(f.owner).find((n) => n.id === central.id)
        ?.centrallyFundedMembers,
    ).toBe(1);
    expect(
      f.networks.adminUsers(f.owner, central.id).users[0].centrallyFunded,
    ).toBe(true);
    expect(() =>
      f.orgs.create(f.member, { ...input, networkInviteToken: f.invite }, true),
    ).toThrow();
    expect(
      f.networks.invitationQuote({ invite: f.invite }).monthlyNetCents,
    ).toBe(6900);
  });
  it("reuses a verified account for another invitation only with its correct password", async () => {
    const f = await fixture();
    const count = f.store.users.size;
    await expect(
      f.auth.register(
        {
          email: "partner@example.de",
          password: "wrong-password",
          networkInviteToken: f.invite,
        },
        true,
      ),
    ).rejects.toThrow();
    const result = await f.auth.register(
      {
        email: "partner@example.de",
        password: "Sicher-Portal-2026!",
        networkInviteToken: f.invite,
      },
      true,
    );
    expect(result.verificationRequired).toBe(false);
    expect("token" in result && result.token).toBeTruthy();
    expect(f.store.users.size).toBe(count);
    f.orgs.create(f.member, f.input, true);
    const second = f.networks.create(f.owner, {
      name: "Zweites Netzwerk",
      slug: "zweites-netzwerk",
    });
    f.networks.setAccess(f.owner, second.id, { status: "active" });
    const link = f.networks.sharedInvitation(f.owner, second.id, {
      confirmName: second.name,
      confirmAgain: second.name,
    });
    const shared = new URL(link.path, "https://example.de").searchParams.get(
      "invite",
    )!;
    const personal = f.networks.resolveSharedInvitation({
      invite: shared,
      email: "partner@example.de",
    });
    const secondLogin = await f.auth.register(
      {
        email: "partner@example.de",
        password: "Sicher-Portal-2026!",
        networkInviteToken: personal.invite,
      },
      true,
    );
    f.orgs.create(
      `Bearer ${"token" in secondLogin ? secondLogin.token : ""}`,
      { ...f.input, networkInviteToken: personal.invite },
      true,
    );
    expect(f.networks.mine(f.member)).toHaveLength(2);
    expect(
      new Set(
        f.store.networkMemberships
          .filter((m) => m.userId === f.registered.user.id)
          .map((m) => m.organizationId),
      ).size,
    ).toBe(2);
    expect(f.store.users.size).toBe(count);
    await expect(
      f.auth.register(
        {
          email: "partner@example.de",
          password: "Sicher-Portal-2026!",
          networkInviteToken: f.invite,
        },
        true,
      ),
    ).rejects.toThrow();
  });
  it("saves editable onepager sections and hero as a draft without publishing or changing other networks", async () => {
    const f = await fixture();
    f.orgs.create(f.member, f.input, true);
    const sections = [
      { title: "Zusammenarbeit", body: "So unterstützen wir unsere Partner." },
      { title: "Unser Vorgehen", body: "Persönlich und transparent." },
    ];
    const result = f.networks.updateOwnProfile(f.member, f.network.id, {
      sections,
      heroImageUrl: "data:image/png;base64,YWJj",
      publish: false,
    });
    expect(result.sections).toEqual(sections);
    expect(result.status).toBe("draft");
    expect(result.heroImageUrl).toContain("data:image/png");
    expect(() =>
      f.networks.updateOwnProfile(f.member, f.network.id, {
        sections: [{ title: "", body: "Text" }],
        publish: false,
      }),
    ).toThrow();
    expect(() =>
      f.networks.updateOwnProfile(f.member, f.network.id, {
        heroImageUrl: "javascript:alert(1)",
        publish: false,
      }),
    ).toThrow();
    expect(
      f.networks.ownProfile(f.member, f.network.id).profile?.sections,
    ).toEqual(sections);
  });
  it("provides a network-bound reusable partner link and exchanges it for an email-bound invitation", async () => {
    const f = await fixture();
    expect(() =>
      f.networks.sharedInvitation(f.member, f.network.id, {
        confirmName: f.network.name,
        confirmAgain: f.network.name,
      }),
    ).toThrow();
    expect(() =>
      f.networks.sharedInvitation(f.owner, f.network.id, {
        confirmName: f.network.name,
        confirmAgain: "wrong",
      }),
    ).toThrow();
    const link = f.networks.sharedInvitation(f.owner, f.network.id, {
      confirmName: f.network.name,
      confirmAgain: f.network.name,
    });
    const token = new URL(link.path, "https://example.de").searchParams.get(
      "invite",
    )!;
    const personal = f.networks.resolveSharedInvitation({
      invite: token,
      email: "newpartner@example.de",
    });
    expect(personal.invite).not.toBe(token);
    await expect(
      f.auth.register(
        {
          email: "other@example.de",
          password: "Sicher-Portal-2026!",
          firstName: "Test",
          lastName: "Partner",
          networkInviteToken: personal.invite,
        },
        true,
      ),
    ).rejects.toThrow();
    const registered = await f.auth.register(
      {
        email: "newpartner@example.de",
        password: "Sicher-Portal-2026!",
        firstName: "Neuer",
        lastName: "Partner",
        networkInviteToken: personal.invite,
      },
      true,
    );
    expect(registered.user.email).toBe("newpartner@example.de");
    expect(
      f.networks.invitationQuote({ invite: personal.invite }).networkSlug,
    ).toBe(f.network.slug);
    expect(
      f.networks.resolveSharedInvitation({
        invite: token,
        email: "second@example.de",
      }).invite,
    ).not.toBe(personal.invite);
  });
  it("supports multiple free admins without partner pages and scopes suspension and payment actions", async () => {
    const f = await fixture();
    f.orgs.create(f.member, f.input, true);
    const order = [...f.store.networkOrders.values()][0];
    await expect(
      f.networks.adminUserAction(f.member, f.network.id, {
        email: "partner@example.de",
        action: "suspend",
      }),
    ).rejects.toThrow();
    await f.networks.adminUserAction(f.owner, f.network.id, {
      email: "partner@example.de",
      action: "role",
      role: "network_admin",
    });
    expect(f.networks.ownProfile(f.member, f.network.id).canEdit).toBe(true);
    expect(f.networks.listMembers(f.owner, f.network.id)).toHaveLength(1);
    await f.auth.register({
      email: "admin2@example.de",
      password: "Sicher-Portal-2026!",
      firstName: "Zweiter",
      lastName: "Admin",
    });
    await f.networks.appointAdministrator(f.owner, f.network.id, {
      email: "admin2@example.de",
    });
    expect(
      f.store.networkMemberships.filter(
        (m) => m.networkId === f.network.id && m.role === "network_admin",
      ),
    ).toHaveLength(2);
    await f.networks.adminUserAction(f.owner, f.network.id, {
      email: "partner@example.de",
      action: "paid",
      orderId: order.id,
    });
    expect(order.paymentStatus).toBe("paid");
    await f.networks.adminUserAction(f.owner, f.network.id, {
      email: "partner@example.de",
      action: "suspend",
    });
    expect(() => f.networks.publicBySlug(f.member, f.network.slug)).toThrow();
    expect(f.store.networkOrders.get(order.id)).toBe(order);
  });
  it("lists unfinished invited registrations and billed members only for the owner and selected network", async () => {
    const f = await fixture();
    const before = f.networks.adminUsers(f.owner, f.network.id).users;
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({
      email: "partner@example.de",
      status: "Registriert – Buchung offen",
      profile: "Nicht angelegt",
      startsAt: null,
    });
    expect(() => f.networks.adminUsers(f.member, f.network.id)).toThrow();
    f.orgs.create(f.member, f.input, true);
    const after = f.networks.adminUsers(f.owner, f.network.id).users;
    expect(after).toHaveLength(1);
    expect(after[0].startsAt).toBeTruthy();
    expect(after[0].status).toBe("active");
    const other = f.networks.create(f.owner, {
      name: "Anderes Netzwerk",
      slug: "nutzer-anders",
    });
    expect(f.networks.adminUsers(f.owner, other.id).users).toEqual([]);
  });
  it("stores home texts per network and forbids changes by ordinary members", async () => {
    const f = await fixture();
    const texts = {
      welcomeTitle: "Gemeinsam erfolgreich",
      welcomeIntro: "Unser Partnerkreis",
      bannerTitle: "Willkommen",
      bannerDescription: "Kontakte und Chancen",
      bannerImageUrl: "data:image/png;base64,aGVsbG8=",
    };
    f.networks.updateSettings(f.owner, f.network.id, texts);
    expect(
      f.networks.publicBySlug(f.owner, f.network.slug).settings,
    ).toMatchObject(texts);
    expect(() =>
      f.networks.updateSettings(f.member, f.network.id, {
        welcomeTitle: "Fremder Text",
      }),
    ).toThrow();
    const other = f.networks.create(f.owner, {
      name: "Anderes Netzwerk",
      slug: "anderes-textnetzwerk",
    });
    expect(other.settings.welcomeTitle).toBeUndefined();
    expect(other.settings.bannerImageUrl).toBeUndefined();
    expect(() =>
      f.networks.updateSettings(f.member, f.network.id, {
        bannerImageUrl: null,
      }),
    ).toThrow();
    expect(() =>
      f.networks.updateSettings(f.owner, f.network.id, {
        bannerImageUrl: "javascript:alert(1)",
      }),
    ).toThrow();
    f.networks.updateSettings(f.owner, f.network.id, { bannerImageUrl: null });
    expect(f.network.settings.bannerImageUrl).toBeNull();
    f.networks.updateSettings(f.owner, f.network.id, { welcomeTitle: "  " });
    expect(f.network.settings.welcomeTitle).toBeNull();
    expect(() =>
      f.networks.updateSettings(f.owner, f.network.id, {
        bannerTitle: "x".repeat(161),
      }),
    ).toThrow();
  });
  it("shows successful portal logins only to the platform owner", async () => {
    const f = await fixture();
    const first = f.networks.adminUsers(f.owner, f.network.id).users[0];
    expect(first.loginCount).toBe(1);
    expect(first.lastLoginAt).toBeTruthy();
    await expect(
      f.auth.login({ email: "partner@example.de", password: "incorrect" }),
    ).rejects.toThrow();
    expect(
      f.networks.adminUsers(f.owner, f.network.id).users[0].loginCount,
    ).toBe(1);
    await f.auth.login({
      email: "partner@example.de",
      password: "Sicher-Portal-2026!",
    });
    const next = f.networks.adminUsers(f.owner, f.network.id).users[0];
    expect(next.loginCount).toBe(2);
    expect(next.loginTrackingStartedAt).toBe(first.loginTrackingStartedAt);
    expect(next.lastLoginAt! >= first.lastLoginAt!).toBe(true);
    expect(() => f.networks.adminUsers(f.member, f.network.id)).toThrow();
    const snapshot = JSON.parse(f.store.snapshot());
    expect(JSON.stringify(snapshot)).toContain('"loginCount":2');
  });
  it("creates a network-scoped read-only visitor without an organization or charge", async () => {
    const f = await fixture();
    const account = await f.networks.createVisitor(f.owner, f.network.id, {
      email: "b04-besucher@b2b-matching.de",
    });
    const login = await f.auth.login({
      email: account.email,
      password: account.password,
    });
    const authorization = `Bearer ${login.token}`;
    expect(
      f.networks.publicBySlug(authorization, f.network.slug).enabledModules,
    ).toContain("profiles");
    expect(
      f.networks
        .adminUsers(f.owner, f.network.id)
        .users.find((u) => u.email === account.email),
    ).toMatchObject({ role: "visitor", loginCount: 1, startsAt: null });
    expect(f.store.memberships.some((m) => m.userId === login.user.id)).toBe(
      false,
    );
    expect(
      f.networks
        .listMembers(authorization, f.network.id)
        .some((m) => m.userId === login.user.id),
    ).toBe(false);
    expect(() =>
      f.networks.updateSettings(authorization, f.network.id, {
        name: "Changed",
      }),
    ).toThrow();
    const other = f.networks.create(f.owner, {
      name: "Other",
      slug: "visitor-other",
    });
    expect(() => f.networks.publicBySlug(authorization, other.slug)).toThrow();
    await expect(
      f.networks.createVisitor(f.owner, f.network.id, { email: account.email }),
    ).rejects.toThrow();
    await expect(
      f.networks.createVisitor(f.member, f.network.id, {
        email: "forbidden@example.de",
      }),
    ).rejects.toThrow();
  });
  it("keeps connection requests private, deduplicated and separate from chat", async () => {
    const f = await fixture();
    const first = [...f.store.users.values()].find(
      (u) => u.email === "partner@example.de",
    )!;
    const second = {
      ...first,
      id: "second-partner",
      email: "second@example.de",
      firstName: "Robin",
    };
    f.store.users.set(second.id, second);
    f.store.userByEmail.set(second.email, second.id);
    const membership = f.store.networkMemberships.find(
      (m) => m.userId === first.id,
    );
    // Fixture's member starts at the billing step; grant active test access only.
    if (membership) membership.status = "active";
    else
      f.store.networkMemberships.push({
        id: "first-test",
        userId: first.id,
        organizationId: "",
        networkId: f.network.id,
        role: "member",
        status: "active",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        invitedByUserId: null,
        reviewedByUserId: null,
        reviewedAt: null,
      });
    f.store.networkMemberships.push({
      ...f.store.networkMemberships.find((m) => m.userId === first.id)!,
      id: "second-test",
      userId: second.id,
    });
    const peer = `Bearer ${(await f.auth.login({ email: second.email, password: "Sicher-Portal-2026!" })).token}`;
    const request = f.networks.requestConnection(f.member, f.network.id, {
      recipientId: second.id,
    });
    expect(
      f.networks.requestConnection(peer, f.network.id, {
        recipientId: first.id,
      }).id,
    ).toBe(request.id);
    expect(f.networks.connections(f.owner, f.network.id)).toEqual([]);
    expect(
      f.networks
        .networkNotifications(peer, f.network.id)
        .some((n) => n.data.connectionId === request.id),
    ).toBe(true);
    expect(() =>
      f.networks.decideConnection(f.member, f.network.id, request.id, {
        status: "accepted",
      }),
    ).toThrow();
    expect(
      f.networks.decideConnection(peer, f.network.id, request.id, {
        status: "accepted",
      }).status,
    ).toBe("accepted");
    expect(f.store.networkConnections.size).toBe(1);
    expect(f.store.conversations.size).toBe(0);
    expect(() =>
      f.networks.requestConnection(f.member, f.network.id, {
        recipientId: first.id,
      }),
    ).toThrow();
    expect(f.store.snapshot()).toContain('"networkConnections"');
  });
  it("copies a published partner to another network with free independent access", async () => {
    const f = await fixture();
    f.orgs.create(f.member, f.input, true);
    const user = [...f.store.users.values()].find(
      (u) => u.email === "partner@example.de",
    )!;
    const source = f.store.networkMemberships.find(
      (m) => m.userId === user.id,
    )!;
    const organization = f.store.organizations.get(source.organizationId)!;
    organization.networkProfile = {
      companyName: "Original",
      status: "published",
      heroImageUrl: "data:image/png;base64,aA==",
    } as any;
    const target = f.networks.create(f.owner, {
      name: "Giants test",
      slug: "giants-copy-test",
    });
    f.networks.setAccess(f.owner, target.id, { status: "active" });
    expect(() =>
      f.networks.copyPartner(f.member, target.id, {
        email: user.email,
        sourceSlug: f.network.slug,
      }),
    ).toThrow();
    f.networks.copyPartner(f.owner, target.id, {
      email: user.email,
      sourceSlug: f.network.slug,
    });
    const copied = f.store.networkMemberships.find(
      (m) => m.userId === user.id && m.networkId === target.id,
    )!;
    expect(copied).toMatchObject({
      role: "member",
      status: "active",
      complimentaryAccess: true,
    });
    expect(copied.organizationId).not.toBe(source.organizationId);
    expect(
      f.networks.publicBySlug(f.member, target.slug).enabledModules,
    ).toContain("profiles");
    const profile = f.store.organizations.get(
      copied.organizationId,
    )!.networkProfile!;
    expect(profile).toEqual(organization.networkProfile);
    expect(copied.homepageGrants).toBeUndefined();
    const central = f.networks.create(f.owner, {
      name: "Central copy",
      slug: "central-copy",
      memberPaymentModel: "network",
    });
    f.networks.setAccess(f.owner, central.id, { status: "active" });
    f.networks.copyPartner(f.owner, central.id, {
      email: user.email,
      sourceSlug: f.network.slug,
    });
    const centralCopy = f.store.networkMemberships.find(
      (m) => m.networkId === central.id && m.userId === user.id,
    )!;
    expect(centralCopy.centrallyFunded).toBe(true);
    expect(centralCopy.homepageGrants).toBeUndefined();
    profile.companyName = "Independent";
    expect(organization.networkProfile!.companyName).toBe("Original");
    expect(() =>
      f.networks.copyPartner(f.owner, target.id, {
        email: user.email,
        sourceSlug: f.network.slug,
      }),
    ).toThrow();
    expect(
      [...f.store.networkOrders.values()].filter(
        (o) => o.networkId === target.id,
      ),
    ).toHaveLength(0);
  });
  it("provisions 80 isolated city networks once, copies only Cologne conditions and preserves existing access", async () => {
    const f = await fixture();
    const source = f.networks.create(f.owner, {name:"Unternehmernetzwerk Köln",slug:"unternehmernetzwerkkoeln",memberMonthlyNetCents:2900,billing:{months:12,automaticInvoices:true},launchPromotion:{enabled:true,limit:100,freeMonths:6}});
    f.networks.setAccess(f.owner,source.id,{status:"active"});
    const original = JSON.stringify(source), users=f.store.users.size, memberships=f.store.networkMemberships.length, orders=f.store.networkOrders.size;
    await expect(f.networks.provisionCityNetworks(f.member)).rejects.toThrow();
    const result=await f.networks.provisionCityNetworks(f.owner);
    expect(result.created).toHaveLength(79);
    expect(result.existing).toEqual([source.slug]);
    expect(f.networks.publicCityNetworks()).toHaveLength(80);
    const berlin = [...f.store.networks.values()].find(n=>n.slug==="unternehmernetzwerkberlin")!;
    expect(berlin.settings).toMatchObject({closedNetwork:true,selfRegistration:false,crossNetworkMatching:false,memberMonthlyNetCents:990,memberBilling:{months:12,automaticInvoices:true},memberContribution:{enabled:true,minimumMonthlyNetCents:990}});
    expect(berlin.settings.memberBilling).not.toBe(source.settings.memberBilling);
    expect(berlin.settings.launchPromotion?.id).not.toBe(source.settings.launchPromotion?.id);
    expect(f.networks.participationQuote(berlin.slug).monthlyNetCents).toBe(990);
    expect(()=>f.networks.publicBySlug(f.member,berlin.slug)).toThrow();
    expect(f.store.users.size).toBe(users);
    expect(f.store.networkMemberships).toHaveLength(memberships);
    expect(f.store.networkOrders.size).toBe(orders);
    expect(JSON.stringify(source)).toBe(original);
    expect((await f.networks.provisionCityNetworks(f.owner)).created).toHaveLength(0);
    expect(f.networks.publicCityNetworks()).toHaveLength(80);
    expect(f.auth.authenticate(f.member)).toBeTruthy();
  });

  it("adds exactly the missing 30 cities without rewriting the existing 50 networks or member data", async () => {
    const f = await fixture();
    const source = f.networks.create(f.owner, {name:"Unternehmernetzwerk Köln",slug:"unternehmernetzwerkkoeln",memberMonthlyNetCents:990,billing:{months:12,automaticInvoices:true}});
    f.networks.setAccess(f.owner,source.id,{status:"active"});
    await f.networks.provisionCityNetworks(f.owner);
    const catalog = (await import("./city-networks.json")).default;
    const newSlugs = new Set(catalog.slice(50).map(c=>`unternehmernetzwerk${c.key.replace(/-/g,"")}`));
    for (const [id, network] of f.store.networks) if (newSlugs.has(network.slug)) { f.store.networks.delete(id); f.store.networkBySlug.delete(network.slug); }
    const before = {
      networks: [...f.store.networks].map(([id,n])=>[id,JSON.stringify(n)]),
      users: JSON.stringify([...f.store.users]),
      memberships: JSON.stringify(f.store.networkMemberships),
      orders: JSON.stringify([...f.store.networkOrders]),
      organizations: JSON.stringify([...f.store.organizations]),
    };
    const result = await f.networks.provisionCityNetworks(f.owner);
    expect(result.created).toHaveLength(30);
    expect(new Set(result.created)).toEqual(newSlugs);
    expect(result.existing).toHaveLength(50);
    expect(result.total).toBe(80);
    for (const [id,json] of before.networks) expect(JSON.stringify(f.store.networks.get(id))).toBe(json);
    expect(JSON.stringify([...f.store.users])).toBe(before.users);
    expect(JSON.stringify(f.store.networkMemberships)).toBe(before.memberships);
    expect(JSON.stringify([...f.store.networkOrders])).toBe(before.orders);
    expect(JSON.stringify([...f.store.organizations])).toBe(before.organizations);
    expect((await f.networks.provisionCityNetworks(f.owner)).created).toHaveLength(0);
    expect(f.auth.authenticate(f.member)).toBeTruthy();
    expect(()=>f.networks.publicBySlug(f.member,"unternehmernetzwerksolingen")).toThrow();
  });

  async function fixture() {
    const store = new PortalStore(),
      email = new EmailService();
    vi.spyOn(email, "sendVerification").mockResolvedValue();
    const inviteMail = vi
      .spyOn(email, "sendNetworkInvitation")
      .mockResolvedValue();
    const auth = new AuthService(store, email),
      networks = new NetworksService(store, auth, email),
      orgs = new OrganizationsService(store, auth, email),
      password = "Sicher-Portal-2026!";
    await auth.ensurePlatformAdmin({
      email: "owner@example.de",
      password,
      firstName: "Portal",
      lastName: "Owner",
    });
    const owner =
      "Bearer " +
      (await auth.login({ email: "owner@example.de", password })).token;
    const network = networks.create(owner, {
      name: "Partnernetzwerk",
      slug: "partnernetzwerk",
    });
    networks.setAccess(owner, network.id, { status: "active" });
    await networks.inviteMember(owner, network.id, {
      email: "partner@example.de",
      role: "member",
    });
    const invite = inviteMail.mock.calls[0][0].inviteToken;
    const registered = await auth.register(
      {
        email: "partner@example.de",
        password,
        firstName: "Mara",
        lastName: "Partner",
        networkInviteToken: invite,
      },
      true,
    );
    auth.verifyEmail(registered.verificationToken);
    const member =
      "Bearer " +
      (await auth.login({ email: "partner@example.de", password })).token;
    const input = {
      networkInviteToken: invite,
      legalName: "Partner GmbH",
      displayName: "Partner GmbH",
      role: "network",
      websiteUrl: "https://example.de",
      invoiceContact: "Mara Partner",
      invoiceEmail: "rechnung@example.de",
      invoiceStreet: "Beispielstraße 12",
      invoicePostalCode: "12345",
      invoiceCity: "Beispielstadt",
      invoiceCountry: "Deutschland",
      invoiceVatId: "DE123456789",
      acceptedMonthlyNetCents: 6900,
      authorityConfirmed: true,
      termsAccepted: true,
      paymentObligationAccepted: true,
    };
    return {
      store,
      auth,
      email,
      networks,
      orgs,
      owner,
      network,
      member,
      input,
      invite,
      registered,
    };
  }
  it("activates city contributions only for cities and protects existing bookings and pending promises", async()=>{
    const f=await fixture();
    f.orgs.create(f.member,f.input,true);
    const existing=structuredClone([...f.store.networkOrders.values()][0]);
    const city=f.networks.create(f.owner,{name:"Unternehmernetzwerk Köln",slug:"unternehmernetzwerkkoeln"});
    f.networks.setAccess(f.owner,city.id,{status:"active"});
    // Simulate an existing, pre-default network being migrated.
    delete city.settings.memberContribution;
    f.networks.memberPricing(f.owner,city.id,{monthlyNetCents:2900,billing:{months:12,automaticInvoices:true},launchPromotion:{enabled:true,limit:100,freeMonths:6}});
    await f.networks.provisionCityNetworks(f.owner);
    const promise=structuredClone([...f.store.networkContents.values()].find(i=>i.data.kind==="network_invitation")!);
    promise.id="old-promise";promise.networkId=city.id;promise.data.usedAt=null;promise.data.participationConsent={acceptedAt:"2026-11-01"};
    f.store.networkContents.set(promise.id,promise);
    await expect(f.networks.activateCityContributions(f.member)).rejects.toThrow();
    expect(await f.networks.activateCityContributions(f.owner)).toMatchObject({updated:1,protectedRequests:1,freeMonths:0});
    expect([...f.store.networkOrders.values()][0]).toEqual(existing);
    expect(f.network.settings.memberContribution).toBeUndefined();
    const cities=[...f.store.networks.values()].filter(n=>n.settings.memberContribution);
    expect(cities).toHaveLength(80);
    for(const n of cities) {
      expect(pricing(n)).toMatchObject({monthlyNetCents:990,months:12,annualNetCents:11880,vatCents:2257,grossCents:14137});
      expect(n.settings.launchPromotion).toMatchObject({enabled:false,freeMonths:0});
    }
    expect(promise.data.priorBillingSettings).toMatchObject({memberMonthlyNetCents:2900,launchPromotion:{freeMonths:6,enabled:true}});
    // Later manual promotion changes must not be reset by another rollout click.
    f.networks.memberPricing(f.owner,city.id,{monthlyNetCents:990,launchPromotion:{enabled:true,limit:100,freeMonths:3}});
    expect((await f.networks.activateCityContributions(f.owner)).updated).toBe(0);
    expect(city.settings.launchPromotion?.freeMonths).toBe(3);
  });
  it("preserves Bayer 04 settings, existing login and booking while denying access to every new city network",async()=>{
    const f=await fixture();
    f.network.slug="bayer04leverkusen";
    f.store.networkBySlug.set(f.network.slug,f.network.id);
    f.network.primaryColor="#c8102e";
    f.network.settings.welcomeTitle="Bestehender Bayer-04-Auftritt";
    f.orgs.create(f.member,f.input,true);
    const independent=[f.network,...["bayer-giants","unternehmerfreunde"].map(slug=>{
      const n=f.networks.create(f.owner,{name:slug,slug});
      f.networks.setAccess(f.owner,n.id,{status:"active"});return n;
    })];
    const snapshots=independent.map(n=>structuredClone(n));
    const orders=structuredClone([...f.store.networkOrders.values()]);
    const passwordHash=f.store.users.get(f.registered.user.id)!.passwordHash;
    const source=f.networks.create(f.owner,{name:"Unternehmernetzwerk Köln",slug:"unternehmernetzwerkkoeln",memberMonthlyNetCents:2900,billing:{months:12}});
    f.networks.setAccess(f.owner,source.id,{status:"active"});
    await f.networks.provisionCityNetworks(f.owner);
    await f.networks.activateCityContributions(f.owner);
    independent.forEach((n,index)=>expect(n).toEqual(snapshots[index]));
    expect([...f.store.networkOrders.values()]).toEqual(orders);
    expect(f.store.users.get(f.registered.user.id)!.passwordHash).toBe(passwordHash);
    expect(f.auth.authenticate(f.member).id).toBe(f.registered.user.id);
    const loggedIn=`Bearer ${(await f.auth.login({email:"partner@example.de",password:"Sicher-Portal-2026!"})).token}`;
    expect(f.networks.publicBySlug(loggedIn,f.network.slug).slug).toBe(f.network.slug);
    expect(f.networks.dashboard(loggedIn,f.network.id)).toBeTruthy();
    const cities=[...f.store.networks.values()].filter(n=>n.settings.memberContribution);
    expect(cities).toHaveLength(80);
    for(const city of cities){
      expect(()=>f.networks.publicBySlug(loggedIn,city.slug)).toThrow();
      expect(()=>f.networks.dashboard(loggedIn,city.id)).toThrow();
      expect(()=>f.networks.listMembers(loggedIn,city.id)).toThrow();
      expect(()=>f.networks.ownProfile(loggedIn,city.id)).toThrow();
    }
  });
  it("books the fixed city price and rejects higher, lower or stale amounts", async()=>{
    const f=await fixture();
    f.network.slug="unternehmernetzwerkkoeln";
    // This test exercises a new invitation issued under the new model.
    const invitation=[...f.store.networkContents.values()].find(i=>i.data.kind==="network_invitation")!;
    invitation.endsAt=new Date(Date.now()-1).toISOString();
    await f.networks.activateCityContributions(f.owner);
    invitation.endsAt=new Date(Date.now()+86400000).toISOString();
    const q=pricing(f.network);
    const input={...f.input,acceptedBillingVersion:q.billing!.version,acceptedContributionVersion:q.contribution!.version,acceptedMonthlyNetCents:990};
    for(const amount of [0,989,991,2500,-1,1000.5,NaN,Infinity,"2500",100_000_001])
      expect(()=>annualOrder(f.network,"member",{...input,acceptedMonthlyNetCents:amount})).toThrow();
    expect(()=>annualOrder(f.network,"member",{...input,acceptedContributionVersion:"stale"})).toThrow(/geändert/);
    f.orgs.create(f.member,input,true);
    const order=[...f.store.networkOrders.values()][0];
    expect(order).toMatchObject({monthlyNetCents:990,annualNetCents:11880,vatCents:2257,grossCents:14137,minimumTermMonths:12});
    expect(order.voluntaryContribution).toBeUndefined();
    const saved=structuredClone(order);
    f.networks.memberPricing(f.owner,f.network.id,{monthlyNetCents:990,launchPromotion:{enabled:false,limit:100,freeMonths:0}});
    expect(order).toEqual(saved);
    expect(()=>f.networks.memberPricing(f.owner,f.network.id,{monthlyNetCents:990,billing:{months:5}})).toThrow(/zwölf/);
  });
  it("rejects an old cached voluntary price and books only the fixed price", async()=>{
    const f=await fixture();
    f.network.slug="unternehmernetzwerkkoeln";
    f.store.networkBySlug.set(f.network.slug,f.network.id);
    const request={network:f.network.slug,email:"selected-price@example.de",password:"Sicher-Portal-2026!",firstName:"Robin",lastName:"Beitrag",company:"Beitrag GmbH",affiliation:"Unternehmenssitz in Köln",accurate:true,costsAccepted:true,termsAccepted:true,privacyAcknowledged:true,selectedMonthlyNetCents:2500,offerVersion:f.networks.participationQuote(f.network.slug).version};
    await expect(f.networks.requestParticipation(request)).rejects.toThrow(/nicht aktiviert/);
    expect(f.store.userByEmail.has(request.email)).toBe(false);
    await f.networks.activateCityContributions(f.owner);
    request.offerVersion=f.networks.participationQuote(f.network.slug).version;
    await expect(f.networks.requestParticipation(request)).rejects.toThrow(/feste/);
    request.selectedMonthlyNetCents=990;
    await f.networks.requestParticipation(request);
    const stored=[...f.store.networkContents.values()].find(i=>i.data.email===request.email)!;
    expect(stored.data.participationConsent).toMatchObject({offer:{monthlyNetCents:990,contribution:{selectedMonthlyNetCents:990}}});
    const mail=vi.mocked(f.email.sendVerification).mock.calls.at(-1)![0];
    f.auth.verifyEmail(mail.token);
    const session=`Bearer ${(await f.auth.login({email:request.email,password:request.password})).token}`;
    const approved=f.networks.participationStatus(session,f.network.slug);
    const quote=f.networks.invitationQuote({invite:approved.invite});
    expect(quote).toMatchObject({monthlyNetCents:990,annualNetCents:11880,grossCents:14137});
    f.orgs.create(session,{...f.input,networkInviteToken:approved.invite,acceptedMonthlyNetCents:990,acceptedContributionVersion:quote.contribution!.version,acceptedBillingVersion:quote.billing!.version},true);
    expect([...f.store.networkOrders.values()][0]).toMatchObject({monthlyNetCents:990,annualNetCents:11880,grossCents:14137});
  });
  it.each([[5,4950,5],[9,8910,9],[10,14900,80],[50,14900,80],[80,14900,80]])("books %i selected cities with %i cents and %i isolated memberships",async(count,amount,accessCount)=>{
    const f=await fixture();f.network.slug="unternehmernetzwerkkoeln";f.store.networkBySlug.set(f.network.slug,f.network.id);
    await f.networks.activateCityContributions(f.owner);await f.networks.provisionCityNetworks(f.owner);
    const catalog=f.networks.participationQuote(f.network.slug).cityNetworks!;
    const slugs=[f.network.slug,...catalog.filter(n=>n.slug!==f.network.slug).slice(0,count-1).map(n=>n.slug)];
    const quote=f.networks.participationQuote(f.network.slug,slugs);
    const request={network:f.network.slug,email:`bundle${amount}@example.de`,password:"Sicher-Portal-2026!",firstName:"Robin",lastName:"Städte",company:"Städte GmbH",affiliation:"Unternehmenssitz in Köln",accurate:true,costsAccepted:true,termsAccepted:true,privacyAcknowledged:true,selectedMonthlyNetCents:amount,cityNetworkSlugs:slugs,offerVersion:quote.version};
    const before=f.store.networkOrders.size;
    await expect(f.networks.requestParticipation({...request,selectedMonthlyNetCents:amount-1})).rejects.toThrow();
    await expect(f.networks.requestParticipation({...request,cityNetworkSlugs:[...slugs,"bayer04leverkusen"]})).rejects.toThrow();
    await f.networks.requestParticipation(request);
    expect(f.store.networkOrders.size).toBe(before);
    const mail=vi.mocked(f.email.sendVerification).mock.calls.at(-1)![0];
    const uid=f.store.userByEmail.get(request.email)!;
    expect(f.store.networkMemberships.filter(m=>m.userId===uid)).toHaveLength(0);
    f.auth.verifyEmail(mail.token);
    const session=`Bearer ${(await f.auth.login({email:request.email,password:request.password})).token}`;
    const ready=f.networks.participationStatus(session,f.network.slug);expect(ready.status).toBe("approved");
    expect(f.networks.mine(session)).toHaveLength(0);
    const offer=f.networks.invitationQuote({invite:ready.invite});
    expect(offer.monthlyNetCents).toBe(amount);
    const input={...f.input,networkInviteToken:ready.invite,acceptedMonthlyNetCents:amount,acceptedContributionVersion:offer.contribution!.version,acceptedBillingVersion:offer.billing!.version,cityNetworkSlugs:slugs,pdfInvoiceAccepted:true};
    expect(()=>f.orgs.create(session,{...input,acceptedMonthlyNetCents:989},true)).toThrow();
    expect(f.networks.mine(session)).toHaveLength(0);
    await f.orgs.createNetwork(session,input);
    const memberships=f.networks.mine(session);expect(memberships).toHaveLength(accessCount);
    expect(f.store.networkOrders.size).toBe(before+1);
    const orders=f.networks.myBilling(session,f.network.id);expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({monthlyNetCents:amount,annualNetCents:amount*12,termsVersion:"agb-2026-12-07-festpreis",cityPackage:{selectedSlugs:[...slugs].sort(),nationwide:count>=10,minimumMonthlyNetCents:count>=10?14900:count*990}});
    expect(memberships.every(m=>m.network.slug.startsWith("unternehmernetzwerk"))).toBe(true);
    const outside=catalog.find(c=>!slugs.includes(c.slug));
    if(count<10&&outside){const network=[...f.store.networks.values()].find(n=>n.slug===outside.slug)!;expect(()=>f.networks.dashboard(session,network.id)).toThrow();}
    expect(()=>f.networks.dashboard(session,"bayer04leverkusen")).toThrow();
    await expect(f.orgs.createNetwork(session,input)).rejects.toThrow();
    expect(f.store.networkOrders.size).toBe(before+1);
  });
  it.each(["bayer04leverkusen","unternehmerfreunde"])("requires invitations rather than public registration in %s",async(slug)=>{
    const f=await fixture();f.network.slug=slug;
    expect(()=>f.networks.participationQuote(slug)).toThrow();
    await expect(f.networks.requestParticipation({network:slug})).rejects.toThrow();
    // Existing personal invitations remain usable, with no city-package escalation.
    expect(f.networks.invitationQuote({invite:f.invite})).toBeTruthy();
    expect(()=>f.networks.invitationQuote({invite:f.invite,cityNetworkSlugs:[slug,"unternehmernetzwerkkoeln"]})).toThrow();
  });
  it("honors an already sent invitation including its free months after the rollout",async()=>{
    const f=await fixture();f.network.slug="unternehmernetzwerkkoeln";
    f.networks.memberPricing(f.owner,f.network.id,{monthlyNetCents:2900,billing:{months:12,automaticInvoices:true},launchPromotion:{enabled:true,limit:100,freeMonths:6}});
    await f.networks.activateCityContributions(f.owner);
    const quote=f.networks.invitationQuote({invite:f.invite});
    expect(quote).toMatchObject({monthlyNetCents:2900,launchPromotion:{freeMonths:6}});
    expect(quote).not.toHaveProperty("contribution");
    await f.orgs.createNetwork(f.member,{...f.input,acceptedMonthlyNetCents:2900,acceptedBillingVersion:quote.billing!.version,launchPromotionAccepted:quote.launchPromotion!.version});
    expect([...f.store.networkOrders.values()][0]).toMatchObject({minimumTermMonths:6,grossCents:0,launchPromotion:{slot:1}});
    expect(f.network.settings.launchPromotion?.freeMonths).toBe(0);
  });
  it("serves the platform brand for existing red city records without changing independent brands",async()=>{
    const f=await fixture();
    f.network.slug="unternehmernetzwerkkoeln";f.network.primaryColor="#ff0000";f.network.secondaryColor="#110000";
    f.store.networkBySlug.set(f.network.slug,f.network.id);
    expect(f.networks.branding(f.network.slug)).toMatchObject({primaryColor:"#536bdb",secondaryColor:"#30264f",logoUrl:"/images/unternehmer-netzwerke-logo.png"});
    expect(f.networks.publicBySlug(f.owner,f.network.slug)).toMatchObject({primaryColor:"#536bdb",colors:{primary:"#536bdb"}});
    f.network.slug="bayer04leverkusen";f.store.networkBySlug.set(f.network.slug,f.network.id);
    expect(f.networks.branding(f.network.slug).primaryColor).toBe("#ff0000");
  });
  it("allows rolling business terms without a season and preserves fixed sports renewals", async()=>{
    const f=await fixture(), billing={months:6,autoRenew:true,renewalMonths:12,automaticInvoices:true};
    for(const slug of ["bayer04leverkusen","bayer-giants"])
      expect(f.networks.create(f.owner,{name:slug,slug,billing}).settings.memberBilling!.autoRenew).toBe(false);
    const n=f.networks.create(f.owner,{name:"Unternehmernetzwerk Leverkusen",slug:"unternehmernetzwerkleverkusen",billing});
    f.networks.setAccess(f.owner,n.id,{status:"active"});
    f.networks.memberPricing(f.owner,n.id,{monthlyNetCents:6900,billing,memberContributionEnabled:false});
    const order=annualOrder(n,f.registered.user.id,{...f.input,acceptedBillingVersion:n.settings.memberBilling!.version,pdfInvoiceAccepted:true,renewalAccepted:true});
    expect(order.minimumTermMonths).toBe(6);
    expect(order.billingPolicy!.autoRenew).toBe(false);
    expect(order.billingPolicy!.renewalDeadline).toBeNull();
    expect(order.billingPolicy!.renewalInvoiceDate).toBeNull();
  });
  it("books a limited free start with explicit renewal consent, without changing another network", async () => {
    const f=await fixture();
    const other=f.networks.create(f.owner,{name:"Andere Stadt",slug:"andere-stadt"});const before=structuredClone(other);
    const config={monthlyNetCents:1900,memberPaymentModel:"individual",billing:{months:12,autoRenew:true,automaticInvoices:true,renewalMonths:12},launchPromotion:{enabled:true,limit:100,freeMonths:6}};
    expect(()=>f.networks.memberPricing(f.member,f.network.id,config)).toThrow();
    f.networks.memberPricing(f.owner,f.network.id,config);
    const quote=f.networks.invitationQuote({invite:f.invite});
    const input={...f.input,acceptedMonthlyNetCents:1900,acceptedBillingVersion:quote.billing!.version,pdfInvoiceAccepted:true,renewalAccepted:true,launchPromotionAccepted:quote.launchPromotion!.version};
    await expect(f.orgs.createNetwork(f.member,{...input,termsAccepted:false})).rejects.toThrow();
    expect(f.store.launchUsed(f.network.id)).toBe(0);
    await f.orgs.createNetwork(f.member,{...input,renewalAccepted:false,pdfInvoiceAccepted:false,paymentObligationAccepted:false,invoiceStreet:"",invoiceEmail:""});
    expect(f.store.launchUsed(f.network.id)).toBe(1);
    const order=[...f.store.networkOrders.values()][0];
    expect(order).toMatchObject({grossCents:0,minimumTermMonths:6,monthlyNetCents:1900,launchPromotion:{slot:1}});
    expect(other).toEqual(before);
    f.networks.changeRenewal(f.member,f.network.id,order.id,{enabled:false});
    expect(order.billingPolicy!.renewalDisabledAt).toBeTruthy();
    expect(f.networks.adminBilling(f.owner,f.network.id).launchCounter).toEqual({used:1});
    await expect(f.orgs.createNetwork(f.member,input)).rejects.toThrow();
    expect(f.store.launchUsed(f.network.id)).toBe(1);
    order.serviceEndsAt="2020-01-01T00:00:00Z";
    expect(()=>f.networks.publicBySlug(f.member,f.network.slug)).toThrow(/abgelaufen/);
    expect(f.networks.myBilling(f.member,f.network.id)).toHaveLength(1);
    expect(f.store.users.has(f.registered.user.id)).toBe(true);
  });
  it("combines fixed dates with a variable free start and preserves regular paid bookings", async () => {
    const f=await fixture();
    const billing={months:5,freeUntil:"2027-01-31",paidFrom:"2027-02-01",paidThrough:"2027-06-30",automaticInvoices:true};
    f.networks.memberPricing(f.owner,f.network.id,{monthlyNetCents:6900,memberPaymentModel:"individual",billing,launchPromotion:{enabled:true,limit:20,freeMonths:7}});
    const quote=f.networks.invitationQuote({invite:f.invite});
    const input={...f.input,acceptedMonthlyNetCents:6900,acceptedBillingVersion:quote.billing!.version,pdfInvoiceAccepted:true,launchPromotionAccepted:quote.launchPromotion!.version};
    const regular=annualOrder(f.network,f.registered.user.id,input);
    expect(regular).toMatchObject({minimumTermMonths:5,annualNetCents:34500,grossCents:41055});
    expect(regular.serviceStartsAt).toContain("2027-01-31T23:00");
    expect(regular.serviceEndsAt).toContain("2027-06-30T22:00");
    await f.orgs.createNetwork(f.member,{...input,pdfInvoiceAccepted:false,paymentObligationAccepted:false});
    const free=[...f.store.networkOrders.values()][0];
    expect(free).toMatchObject({grossCents:0,minimumTermMonths:7,launchPromotion:{slot:1},billingPolicy:{autoRenew:false,automaticInvoices:false}});
    expect(f.network.settings.memberBilling?.paidThrough).toBe("2027-06-30");
  });
  it("requires new acceptance if the promotion changes and never silently charges an exhausted free offer",async()=>{
    const f=await fixture();
    f.networks.memberPricing(f.owner,f.network.id,{monthlyNetCents:1900,memberPaymentModel:"individual",billing:{months:12,autoRenew:true,automaticInvoices:true,renewalMonths:12},launchPromotion:{enabled:true,limit:1,freeMonths:6}});
    const q=f.networks.invitationQuote({invite:f.invite});
    const input={...f.input,acceptedMonthlyNetCents:1900,acceptedBillingVersion:q.billing!.version,pdfInvoiceAccepted:true,renewalAccepted:true,launchPromotionAccepted:q.launchPromotion!.version};
    await f.store.claimLaunchPlace(f.network.id,"another","Andere GmbH");
    await expect(f.orgs.createNetwork(f.member,input)).rejects.toThrow(/vergeben/);
    expect(f.store.organizations.size).toBe(0);expect(f.store.networkOrders.size).toBe(0);
    f.network.settings.launchPromotion!.freeMonths=3;
    await expect(f.orgs.createNetwork(f.member,input)).rejects.toThrow(/geändert/);
  });
  it("shows default 69 euro, records the invoice snapshot and immediately unlocks every function despite open payment", async () => {
    const f = await fixture();
    expect(f.networks.invitationQuote({ invite: f.invite })).toMatchObject({
      monthlyNetCents: 6900,
      annualNetCents: 82800,
      vatCents: 15732,
      grossCents: 98532,
    });
    const company = f.orgs.create(f.member, f.input, true);
    const order = [...f.store.networkOrders.values()][0];
    expect(order).toMatchObject({
      kind: "member_annual",
      organizationId: company.id,
      status: "accepted",
      paymentStatus: "open",
      participantCount: 1,
      setupNetCents: 0,
      grossCents: 98532,
      invoiceEmail: "rechnung@example.de",
      minimumTermMonths: 12,
    });
    expect(
      Date.parse(order.serviceEndsAt!) - Date.parse(order.serviceStartsAt!),
    ).toBeGreaterThan(364 * 86400000);
    expect(
      f.networks.publicBySlug(f.member, f.network.slug).enabledModules,
    ).toEqual(
      expect.arrayContaining([
        "profiles",
        "events",
        "communication",
        "documents",
        "tasks",
        "community",
      ]),
    );
    expect(f.networks.ownProfile(f.member, f.network.id).canEdit).toBe(true);
    expect(() => f.orgs.create(f.member, f.input, true)).toThrow();
    expect(f.store.networkOrders.size).toBe(1);
  });
  it("continues a verified invite through billing without granting premature access", async () => {
    const f = await fixture();
    expect(f.networks.claimInitiatorInvitation(f.member).claimed).toBe(false);
    expect(f.networks.mine(f.member)).toEqual([]);
    expect(f.networks.invitationQuote({ invite: f.invite }).initiator).toBe(
      false,
    );
    expect(() =>
      f.orgs.create(f.member, { ...f.input, invoiceStreet: "" }, true),
    ).toThrow();
    expect(f.networks.mine(f.member)).toEqual([]);
    expect(f.store.networkOrders.size).toBe(0);
    f.orgs.create(f.member, f.input, true);
    expect(f.networks.mine(f.member)).toHaveLength(1);
    expect(f.networks.memberRegistrations(f.owner)).toHaveLength(1);
  });
  it("rejects missing billing data, absent consent and stale/forged prices without consuming the invitation", async () => {
    const f = await fixture();
    for (const change of [
      { invoiceStreet: "" },
      { paymentObligationAccepted: false },
      { acceptedMonthlyNetCents: 1 },
      { termsAccepted: false },
    ])
      expect(() =>
        f.orgs.create(f.member, { ...f.input, ...change }, true),
      ).toThrow();
    expect(f.store.networkOrders.size).toBe(0);
    expect(f.store.organizations.size).toBe(0);
    expect(
      f.networks.invitationQuote({ invite: f.invite }).monthlyNetCents,
    ).toBe(6900);
  });
  it("uses the Giants special price and protects signed prices and administrator-only invoice data", async () => {
    const f = await fixture();
    const legacy = {
      ...f.network,
      slug: "bayer-giants",
      settings: { ...f.network.settings },
    };
    delete legacy.settings.memberMonthlyNetCents;
    expect(pricing(legacy)).toMatchObject({
      monthlyNetCents: 4400,
      annualNetCents: 52800,
      vatCents: 10032,
      grossCents: 62832,
    });
    f.networks.memberPricing(f.owner, f.network.id, { monthlyNetCents: 4400 });
    expect(() => f.orgs.create(f.member, f.input, true)).toThrow(/Preis/);
    f.orgs.create(
      f.member,
      { ...f.input, acceptedMonthlyNetCents: 4400 },
      true,
    );
    const order = [...f.store.networkOrders.values()][0];
    f.networks.memberPricing(f.owner, f.network.id, { monthlyNetCents: 8000 });
    expect(order.monthlyNetCents).toBe(4400);
    expect(() =>
      f.networks.memberPricing(f.member, f.network.id, { monthlyNetCents: 1 }),
    ).toThrow();
    expect(() => f.networks.memberRegistrations(f.member)).toThrow();
    expect(() =>
      f.networks.updateMemberInvoice(f.member, order.id, { paid: true }),
    ).toThrow();
    f.networks.updateMemberInvoice(f.owner, order.id, {
      invoiceSent: true,
      invoiceReference: "2026-001",
      paid: true,
    });
    expect(order.paymentStatus).toBe("paid");
    expect(order.invoiceReference).toBe("2026-001");
    order.serviceEndsAt = new Date(Date.now() + 41 * 86400000).toISOString();
    expect(f.networks.memberRegistrations(f.owner)[0].endingSoon).toBe(true);
    expect(
      f.networks.publicBySlug(f.member, f.network.slug).membershipYear
        ?.endingSoon,
    ).toBe(true);
    order.serviceEndsAt = new Date(Date.now() - 1000).toISOString();
    expect(() => f.networks.publicBySlug(f.member, f.network.slug)).toThrow(/abgelaufen/);
    expect(f.networks.myBilling(f.member,f.network.id)[0].invoiceReference).toBe("2026-001");
  });
  it("does not allow the legacy module checkout for a new network", async () => {
    const f = await fixture();
    expect(() => f.networks.order(f.owner, f.network.id, {})).toThrow(
      /separate Modulbuchung/,
    );
    expect(f.store.networkOrders.size).toBe(0);
    expect(annualOrder(f.network, "user", f.input).annualNetCents).toBe(82800);
  });
});
