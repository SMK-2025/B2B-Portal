import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { NetworksService } from "./networks.service";
import { AutomaticBillingService } from "./automatic-billing.service";

@Controller("networks")
export class NetworksController {
  @Get("operator/activity") operatorOverview(@Headers("authorization") auth: string | undefined) {
    return this.networks.operatorActivityWithPayments(auth);
  }
  @Post("operator/activity/seen") operatorOverviewSeen(
    @Headers("authorization") auth: string | undefined, @Body() body: Record<string, unknown>,
  ) { this.networks.markOperatorActivitySeen(auth, body); return this.networks.operatorActivityWithPayments(auth); }
  @Get('operator/board-posts') operatorBoardPosts(@Headers('authorization') auth:string|undefined){return this.networks.operatorBoardOverview(auth);}
  @Post('operator/board-posts/preview') previewOperatorBoard(@Headers('authorization') auth:string|undefined,@Body() body:Record<string,unknown>){return this.networks.previewOperatorBoard(auth,body);}
  @Post('operator/board-posts') publishOperatorBoard(@Headers('authorization') auth:string|undefined,@Body() body:Record<string,unknown>){return this.networks.publishOperatorBoard(auth,body);}
  @Post("video/presence") videoPresence(
    @Body() body:unknown,
    @Headers("x-video-timestamp") timestamp:string|undefined,
    @Headers("x-video-signature") signature:string|undefined,
  ){return this.networks.recordMeetingPresence(body,timestamp,signature);}
  constructor(
    private readonly networks: NetworksService,
    private readonly billing: AutomaticBillingService,
  ) {}
  @Get(":networkId/features") features(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) { return this.networks.features(auth, id); }
  @Post(":networkId/features") updateFeatures(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) { return this.networks.updateFeatures(auth, id, body); }
  @Get("admin/:id/activity") operatorActivity(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
  ) {
    return this.networks.operatorNetworkActivityWithPayments(authorization, id);
  }
  @Post("admin/:id/activity/seen") operatorActivitySeen(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    this.networks.markOperatorNetworkActivitySeen(
      authorization,
      id,
      body,
    );
    return this.networks.operatorNetworkActivityWithPayments(authorization, id);
  }
  @Get("branding/:slug/texts") publicTexts(@Param("slug") slug: string) {
    return this.networks.interfaceTexts(slug);
  }
  @Get("admin/:id/texts") ownerTexts(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
  ) {
    return this.networks.ownerInterfaceTexts(authorization, id);
  }
  @Post("admin/:id/texts") saveTexts(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.saveInterfaceText(authorization, id, body);
  }
  @Get("admin/:n/members/:u/profile") readMemberProfile(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string, @Param("u") u: string,
  ) { return this.networks.operatorMemberProfile(a, n, u); }
  @Post("admin/:n/members/:u/profile") editMemberProfile(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string, @Param("u") u: string,
    @Body() b: Record<string, unknown>,
  ) { return this.networks.operatorMemberProfile(a, n, u, b); }
  @Post("admin/:n/service-members") createService(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Body() b: Record<string, unknown>,
  ) {
    return this.networks.createServiceMember(a, n, b);
  }
  @Get("admin/:n/service-members/:u/profile") readService(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Param("u") u: string,
  ) {
    return this.networks.serviceProfile(a, n, u);
  }
  @Post("admin/:n/service-members/:u/profile") editService(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Param("u") u: string,
    @Body() b: Record<string, unknown>,
  ) {
    return this.networks.serviceProfile(a, n, u, b);
  }
  @Post("admin/:n/service-members/:u/profile/import") importService(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Param("u") u: string,
    @Body() b: Record<string, unknown>,
  ) {
    return this.networks.serviceImport(a, n, u, b);
  }
  @Post("admin/:n/service-members/:u/handover") handover(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Param("u") u: string,
  ) {
    return this.networks.handoverService(a, n, u);
  }
  @Post("admin/:n/service-members/:u/complimentary") waiveService(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Param("u") u: string,
  ) {
    return this.networks.waiveService(a, n, u, (id) =>
      this.billing.reserveWaiver(id),
    );
  }
  @Post("admin/:n/service-members/:u/invoice") invoiceService(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Param("u") u: string,
    @Body() b: Record<string, unknown>,
  ) {
    return this.billing.dispatchServiceInvoice(
      this.networks.serviceInvoice(a, n, u),
      b.resend === true,
    );
  }
  @Post("service-members/claim") claimService(
    @Body() b: Record<string, unknown>,
  ) {
    return this.networks.claimService(b);
  }
  @Get("admin/invoice-status") async invoiceStatus(
    @Headers("authorization") auth: string | undefined,
  ) {
    this.networks.memberRegistrations(auth);
    return this.billing.status();
  }
  @Get("admin/:networkId/billing") async networkBilling(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    this.networks.adminBilling(auth, id);
    await this.networks.refreshLaunchCounter();
    const result = this.networks.adminBilling(auth, id);
    return {
      ...result,
      invoices: await this.billing.status(result.orders.map((o) => o.id)),
    };
  }
  @Get("admin/invoice-status/:invoiceId/pdf") async invoicePdf(
    @Headers("authorization") auth: string | undefined,
    @Param("invoiceId") id: string,
  ) {
    this.networks.memberRegistrations(auth);
    const result = await this.billing.document(id);
    if (!result)
      throw new BadRequestException("Rechnungs-PDF noch nicht verfügbar.");
    return result;
  }
  @Get("account/billing-history/networks") myBillingNetworks(
    @Headers("authorization") auth: string | undefined,
  ) {
    return this.networks.myBillingNetworks(auth);
  }
  @Get(":networkId/my-billing/:orderId/pdf") async memberPdf(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") networkId: string,
    @Param("orderId") orderId: string,
  ) {
    if (!this.networks.myBilling(auth, networkId).some((o) => o.id === orderId))
      throw new BadRequestException("Rechnung nicht verfügbar.");
    const invoice = (
      (await this.billing.status([orderId])) as {
        id: string;
        downloadable: boolean;
      }[]
    )[0];
    const pdf =
      invoice?.downloadable &&
      (await this.billing.document(String(invoice.id)));
    if (!pdf) throw new BadRequestException("Rechnung nicht verfügbar.");
    return pdf;
  }
  @Get(":networkId/my-billing") async myBilling(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    const orders = this.networks.myBilling(auth, id);
    const invoices = (await this.billing.status(orders.map((o) => o.id))) as {
      order_id: string;
      downloadable: boolean;
    }[];
    return orders.map((o) => ({
      ...o,
      hasPdf: invoices.some((i) => i.order_id === o.id && i.downloadable),
    }));
  }
  @Get(":networkId/billing-offer") billingOffer(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    return this.networks.billingOffer(auth, id);
  }
  @Post(":networkId/my-billing/:orderId/accept-policy") acceptPolicy(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("orderId") orderId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.acceptBillingPolicy(auth, id, orderId, body);
  }
  @Post(":networkId/my-billing/:orderId/renewal") renewal(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("orderId") orderId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.changeRenewal(auth, id, orderId, body);
  }
  @Get("admin/operator-mails") operatorMails(
    @Headers("authorization") auth: string | undefined,
  ) {
    return this.networks.operatorMailStatus(auth);
  }
  @Post(":networkId/operator-access") operatorAccess(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    return this.networks.operatorAccess(auth, id);
  }
  @Get(":networkId/system-messages") systemMessages(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    return this.networks.systemMessages(auth, id);
  }
  @Post(":networkId/system-messages") createSystemMessage(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.createSystemMessage(auth, id, body);
  }
  @Post(":networkId/system-messages/:messageId/archive") archiveSystemMessage(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("messageId") messageId: string,
  ) {
    return this.networks.archiveSystemMessage(auth, id, messageId);
  }
  @Post("invitations/quote") async quote(@Body() body: Record<string, unknown>) {
    await this.networks.refreshLaunchCounter();
    return this.networks.invitationQuote(body);
  }
  @Get("admin/member-registrations") registrations(
    @Headers("authorization") auth: string | undefined,
  ) {
    return this.networks.memberRegistrations(auth);
  }
  @Post("admin/member-registrations/:id") invoice(
    @Headers("authorization") auth: string | undefined,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateMemberInvoice(auth, id, body);
  }
  @Post(":networkId/member-pricing") pricing(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.memberPricing(auth, id, body);
  }
  @Get(":networkId/participants") participants(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    return this.networks.participants(auth, id);
  }
  @Post(":networkId/content/:contentId/vote") vote(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("contentId") contentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.vote(auth, id, contentId, body);
  }
  @Get(":networkId/notifications") notifications(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    return this.networks.networkNotifications(auth, id);
  }
  @Get(":networkId/connections") connections(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
  ) {
    return this.networks.connections(auth, id);
  }
  @Post(':networkId/notifications/read') readNotifications(
    @Headers('authorization') auth:string|undefined,
    @Param('networkId') id:string,
    @Body() body:Record<string,unknown>,
  ) { return this.networks.readNetworkNotifications(auth,id,body); }
  @Post(":networkId/connections") requestConnection(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.requestConnection(auth, id, body);
  }
  @Post(":networkId/connections/:connectionId/decision") decideConnection(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("connectionId") connectionId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.decideConnection(auth, id, connectionId, body);
  }
  @Get(":networkId/content/:contentId/thread") thread(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("contentId") contentId: string,
  ) {
    return this.networks.thread(auth, id, contentId);
  }
  @Get(':networkId/pulse') pulse(
    @Headers('authorization') auth: string | undefined,
    @Param('networkId') id: string,
    @Query('days') days?: string,
  ) { return this.networks.pulse(auth, id, days); }
  @Get(':networkId/recommendations') recommendations(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string){return this.networks.recommendationOverview(auth,id);}
  @Post(':networkId/recommendation-notices/:noticeId/read') readRecommendationNotice(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('noticeId') noticeId:string){return this.networks.readRecommendationNotice(auth,id,noticeId);}
  @Post(':networkId/content/:contentId/recommendations') recommend(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('contentId') contentId:string,@Body() body:Record<string,unknown>){return this.networks.recommend(auth,id,contentId,body);}
  @Post(':networkId/content/:contentId/recommendations/:recommendationId') recommendationResponse(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('contentId') contentId:string,@Param('recommendationId') recommendationId:string,@Body() body:Record<string,unknown>){return this.networks.recommendationResponse(auth,id,contentId,recommendationId,body);}
  @Get(':networkId/pulse/revenue') pulseRevenue(@Headers('authorization') auth: string | undefined, @Param('networkId') id:string) {return this.networks.pulseRevenue(auth,id);}
  @Post(':networkId/content/:contentId/pulse') updateChatPulse(
    @Headers('authorization') auth: string | undefined,
    @Param('networkId') id: string,
    @Param('contentId') contentId: string,
    @Body() body: Record<string, unknown>,
  ) { return this.networks.updateChatPulse(auth, id, contentId, body); }
  @Post(":networkId/content/:contentId/replies") reply(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("contentId") contentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.reply(auth, id, contentId, body);
  }
  @Post(":networkId/content/:contentId/replies/:messageId") respond(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Param("contentId") contentId: string,
    @Param("messageId") messageId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.respond(auth, id, contentId, messageId, body);
  }
  @Get("cities/public") publicCities() { return this.networks.publicCityNetworks(); }
  @Post("admin/city-networks/contributions") cityContributions(@Headers("authorization") authorization:string|undefined) {
    return this.networks.activateCityContributions(authorization);
  }
  @Post("admin/city-networks/provision") provisionCities(
    @Headers("authorization") authorization: string | undefined,
  ) { return this.networks.provisionCityNetworks(authorization); }

  @Post() create(
    @Headers("authorization") authorization: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.create(authorization, body);
  }
  @Get("modules/catalog") moduleCatalog() {
    return this.networks.moduleCatalog();
  }
  @Get("branding/:slug") branding(@Param("slug") slug: string) {
    return this.networks.branding(slug);
  }
  @Get("admin") adminList(
    @Headers("authorization") authorization: string | undefined,
  ) {
    return this.networks.adminListWithPayments(authorization);
  }
  @Post("admin/:networkId/invitations/:invitationId/delete") deleteUnusedInvitation(@Headers("authorization") auth:string|undefined,@Param("networkId") networkId:string,@Param("invitationId") invitationId:string,@Body() body:Record<string,unknown>) {
    return this.networks.deleteUnusedInvitation(auth,networkId,invitationId,body);
  }
  @Get("admin/members/:userId/city-access") cityMemberAccess(@Headers("authorization") auth:string|undefined,@Param("userId") id:string) {
    return this.networks.cityMemberAccess(auth,id);
  }
  @Post("admin/members/:userId/city-access") setCityMemberAccess(@Headers("authorization") auth:string|undefined,@Param("userId") id:string,@Body() body:Record<string,unknown>) {
    return this.networks.setCityMemberAccess(auth,id,body);
  }
  @Post("admin/:networkId/kind") setKind(@Headers("authorization") auth:string|undefined,@Param("networkId") id:string,@Body() body:Record<string,unknown>) {
    return this.networks.setNetworkKind(auth,id,body);
  }
  @Get("account/network-inbox") accountInbox(@Headers("authorization") auth:string|undefined) {
    return this.networks.accountNetworkInbox(auth);
  }
  @Get("admin/:networkId/users") adminUsers(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.adminUsers(authorization, networkId);
  }
  @Post("admin/:networkId/copy-partner") copyPartner(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.copyPartner(auth, id, body);
  }
  @Post("admin/:networkId/visitors") createVisitor(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.createVisitor(auth, id, body);
  }
  @Get("account/referral-balance") balance(
    @Headers("authorization") a: string | undefined,
  ) {
    return this.billing.referralBalance(this.networks.referralAccountId(a));
  }
  @Post(":n/referral") refer(
    @Headers("authorization") a: string | undefined,
    @Param("n") n: string,
    @Body() b: Record<string, unknown>,
  ) {
    return this.networks.referral(a, n, b);
  }
  @Post("admin/:networkId/shared-invitation") sharedInvitation(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.sharedInvitation(auth, id, body);
  }
  @Get("participation/quote/:slug") async participationQuote(
    @Param("slug") slug: string,
  ) {
    await this.networks.refreshLaunchCounter();
    return this.networks.participationQuote(slug);
  }
  @Post("participation/request") requestParticipation(
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.requestParticipation(body);
  }
  @Post("participation/quote") async citySelectionQuote(@Body() body: Record<string,unknown>) {
    await this.networks.refreshLaunchCounter();
    return this.networks.participationQuote(String(body.network||""),body.cityNetworkSlugs);
  }
  @Get("participation/mine") participationNetworks(
    @Headers("authorization") auth: string | undefined,
  ) {
    return this.networks.participationNetworks(auth);
  }
  @Get("participation/status/:slug") participationStatus(
    @Headers("authorization") auth: string | undefined,
    @Param("slug") slug: string,
  ) {
    return this.networks.participationStatus(auth, slug);
  }
  @Post("invitations/shared-resolve") resolveShared(
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.resolveSharedInvitation(body);
  }
  @Post("admin/:networkId/users/action") userAction(
    @Headers("authorization") auth: string | undefined,
    @Param("networkId") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.adminUserAction(auth, id, body);
  }
  @Post(":networkId/access") access(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.setAccess(authorization, networkId, body);
  }
  @Post(":networkId/administrator") administrator(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.appointAdministrator(authorization, networkId, body);
  }
  @Post(":networkId/delete") remove(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.remove(authorization, networkId, body);
  }
  @Get("public/:slug") publicNetwork(
    @Headers("authorization") authorization: string | undefined,
    @Param("slug") slug: string,
  ) {
    return this.networks.publicBySlug(authorization, slug);
  }
  @Get("mine") mine(
    @Headers("authorization") authorization: string | undefined,
  ) {
    return this.networks.mine(authorization);
  }
  @Post("invitations/claim") claimInvitation(
    @Headers("authorization") authorization: string | undefined,
  ) {
    return this.networks.claimInitiatorInvitation(authorization);
  }
  @Post("applications") partnerApplication(
    @Headers("authorization") authorization: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.applyAsPartner(authorization, body);
  }
  @Post(":slug/applications") apply(
    @Headers("authorization") authorization: string | undefined,
    @Param("slug") slug: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.apply(authorization, slug, body);
  }
  @Get(":networkId/memberships/page") memberPage(
    @Headers('authorization') authorization:string|undefined,
    @Param('networkId') networkId:string,
    @Query() query:Record<string,unknown>,
  ){return this.networks.memberPage(authorization,networkId,query);}
  @Get(":networkId/memberships/:membershipId") memberDetail(
    @Headers('authorization') authorization:string|undefined,
    @Param('networkId') networkId:string,
    @Param('membershipId') membershipId:string,
  ){return this.networks.memberDetail(authorization,networkId,membershipId);}
  @Get(":networkId/memberships/:membershipId/hero") memberHero(
    @Headers('authorization') authorization:string|undefined,
    @Param('networkId') networkId:string,
    @Param('membershipId') membershipId:string,
  ){return this.networks.memberHero(authorization,networkId,membershipId);}
  @Get(":networkId/memberships") members(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.listMembers(authorization, networkId);
  }
  @Get(":networkId/profile") profile(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.ownProfile(authorization, networkId);
  }
  @Get(":networkId/company-pages") companyPages(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string){return this.networks.companyPages(auth,id);}
  @Post(":networkId/company-pages") createCompanyPage(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Body() body:Record<string,unknown>){return this.networks.createCompanyPage(auth,id,body);}
  @Get(":networkId/company-pages/:pageId") companyPage(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('pageId') pageId:string){return this.networks.ownCompanyPage(auth,id,pageId);}
  @Post(":networkId/company-pages/:pageId") saveCompanyPage(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('pageId') pageId:string,@Body() body:Record<string,unknown>){return this.networks.saveCompanyPage(auth,id,pageId,body);}
  @Post(":networkId/company-pages/:pageId/import") importCompanyPage(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('pageId') pageId:string,@Body() body:Record<string,unknown>){this.networks.ownCompanyPage(auth,id,pageId);return this.networks.importOwnProfile(auth,id,body);}
  @Get("admin/:networkId/users/:userId/company-pages") reviewCompanyPages(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('userId') userId:string){return this.networks.reviewCompanyPages(auth,id,userId);}
  @Post("admin/:networkId/users/:userId/company-pages/:pageId") decideCompanyPage(@Headers('authorization') auth:string|undefined,@Param('networkId') id:string,@Param('userId') userId:string,@Param('pageId') pageId:string,@Body() body:Record<string,unknown>){return this.networks.decideCompanyPage(auth,id,userId,pageId,body);}
  @Post(":networkId/profile") saveProfile(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateOwnProfile(authorization, networkId, body);
  }
  @Post(":networkId/profile/import") importProfile(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.importOwnProfile(authorization, networkId, body);
  }
  @Post(":networkId/memberships") add(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.addMember(authorization, networkId, body);
  }
  @Post(":networkId/memberships/:membershipId/review") review(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("membershipId") membershipId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.review(authorization, networkId, membershipId, body);
  }
  @Post(":networkId/memberships/invite") invite(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.inviteMember(authorization, networkId, body);
  }
  @Post(":networkId/memberships/:membershipId/status") membershipStatus(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("membershipId") membershipId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.membershipStatus(
      authorization,
      networkId,
      membershipId,
      body,
    );
  }
  @Get(":networkId/content") content(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Query("type") type?: string,
  ) {
    return this.networks.listContent(authorization, networkId, type);
  }
  @Post(":networkId/content") createContent(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.createContent(authorization, networkId, body);
  }
  @Post(":networkId/content/:contentId") updateContent(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("contentId") contentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateContent(
      authorization,
      networkId,
      contentId,
      body,
    );
  }
  @Post(":networkId/content/:contentId/delete") deleteContent(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("contentId") contentId: string,
  ) {
    return this.networks.deleteContent(authorization, networkId, contentId);
  }
  @Get(":networkId/events/:eventId/attendance") attendance(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("eventId") eventId: string,
    @Query("roster") roster?: string,
  ) {
    return this.networks.attendance(authorization, networkId, eventId, roster === "1");
  }
  @Get(":networkId/event-participation") eventParticipation(
    @Headers("authorization") authorization:string|undefined,
    @Param("networkId") networkId:string,
    @Query("from") from?:string,
    @Query("until") until?:string,
  ) {return this.networks.eventParticipation(authorization,networkId,{from,until});}
  @Post(":networkId/events/:eventId/attendance/self") ownAttendance(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("eventId") eventId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateOwnAttendance(
      authorization,
      networkId,
      eventId,
      body,
    );
  }
  @Post(":networkId/events/:eventId/series/stop") stopEventSeries(
    @Headers("authorization") authorization:string|undefined,
    @Param("networkId") networkId:string,
    @Param("eventId") eventId:string,
  ) {return this.networks.stopEventSeries(authorization,networkId,eventId);}
  @Post(":networkId/chat-video") planChatVideo(
    @Headers('authorization') authorization:string|undefined,@Param('networkId') networkId:string,@Body() body:Record<string,unknown>,
  ){return this.networks.planChatVideo(authorization,networkId,body);}
  @Post(":networkId/chat-video/:eventId/response") respondChatVideo(
    @Headers('authorization') authorization:string|undefined,@Param('networkId') networkId:string,@Param('eventId') eventId:string,@Body() body:Record<string,unknown>,
  ){return this.networks.respondChatVideo(authorization,networkId,eventId,body);}
  @Post(":networkId/events/:eventId/meeting/access") meetingAccess(
    @Headers("authorization") authorization:string|undefined,
    @Param("networkId") networkId:string,
    @Param("eventId") eventId:string,
  ) {return this.networks.meetingAccess(authorization,networkId,eventId);}
  @Post(":networkId/events/:eventId/attendance/pdf") attendancePdf(
    @Headers("authorization") authorization:string|undefined,
    @Param("networkId") networkId:string,
    @Param("eventId") eventId:string,
    @Body() body:Record<string,unknown>,
  ){return this.networks.exportAttendancePdf(authorization,networkId,eventId,body);}
  @Post(":networkId/events/:eventId/attendance/:membershipId") memberAttendance(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("eventId") eventId: string,
    @Param("membershipId") membershipId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateMemberAttendance(
      authorization,
      networkId,
      eventId,
      membershipId,
      body,
    );
  }
  @Get([":networkId/prob-schedule", ":networkId/bundesliga-schedule"])
  proBSchedule(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.sportsSchedule(authorization, networkId);
  }
  @Post([
    ":networkId/prob-schedule/:gameId/result",
    ":networkId/bundesliga-schedule/:gameId/result",
  ])
  proBResult(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("gameId") gameId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateProBResult(
      authorization,
      networkId,
      gameId,
      body,
    );
  }
  @Post([
    ":networkId/prob-schedule/:gameId/discussion",
    ":networkId/bundesliga-schedule/:gameId/discussion",
  ])
  proBDiscussion(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("gameId") gameId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateProBDiscussion(
      authorization,
      networkId,
      gameId,
      body,
    );
  }
  @Post([
    ":networkId/prob-schedule/:gameId/comments",
    ":networkId/bundesliga-schedule/:gameId/comments",
  ])
  proBComment(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("gameId") gameId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.addProBComment(authorization, networkId, gameId, body);
  }
  @Get(":networkId/revenues") revenues(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.revenues(authorization, networkId);
  }
  @Post(":networkId/revenues") createRevenue(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.createRevenue(authorization, networkId, body);
  }
  @Post(":networkId/revenues/:revenueId") updateRevenue(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("revenueId") revenueId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateRevenue(
      authorization,
      networkId,
      revenueId,
      body,
    );
  }
  @Get(":networkId/dashboard") dashboard(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.dashboard(authorization, networkId);
  }
  @Get(":networkId/orders") orders(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
  ) {
    return this.networks.orders(authorization, networkId);
  }
  @Post(":networkId/orders") order(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    this.networks.orders(authorization, networkId);
    throw new BadRequestException(
      "Separate Modulbuchungen wurden eingestellt. Partnermitglieder buchen alle Funktionen bei der Registrierung als Jahresmitgliedschaft; die Initiatorverwaltung ist kostenlos.",
    );
  }
  @Post(":networkId/orders/:orderId/decision") orderDecision(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("orderId") orderId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.decideOrder(authorization, networkId, orderId, body);
  }
  @Post(":networkId/orders/:orderId/payment") orderPayment(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Param("orderId") orderId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateOrderPayment(
      authorization,
      networkId,
      orderId,
      body,
    );
  }
  @Post(":networkId/settings") settings(
    @Headers("authorization") authorization: string | undefined,
    @Param("networkId") networkId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.networks.updateSettings(authorization, networkId, body);
  }
}
