import { Controller, Get, Headers, HttpCode, Inject, Param, Post, Req } from "@nestjs/common";
import { SepaService } from "./sepa.service";

@Controller("payments")
export class PaymentsController {
  constructor(@Inject(SepaService) private readonly sepa: SepaService) {}
  @Post("orders/:id/sepa-checkout")
  checkout(@Headers("authorization") auth:string|undefined,@Param("id") id:string) {
    return this.sepa.checkout(auth,id);
  }
  @Get("organizations/:id/sepa")
  organization(@Headers("authorization") auth:string|undefined,@Param("id") id:string) {
    return this.sepa.forOrganization(auth,id);
  }
  @Post("stripe/webhook")
  @HttpCode(200)
  webhook(@Req() req:{rawBody?:Buffer},@Headers("stripe-signature") signature:string|undefined) {
    return this.sepa.webhook(req.rawBody,signature);
  }
}
