import { Controller, Get, Headers, HttpCode, Inject, Param, Post, Req } from "@nestjs/common";
import { SepaService } from "./sepa.service";
import {CalendarBillingService} from "./calendar-billing.service";

@Controller("payments")
export class PaymentsController {
  constructor(@Inject(SepaService) private readonly sepa: SepaService,@Inject(CalendarBillingService) private readonly calendar:CalendarBillingService) {}
  @Get("orders/:id/calendar-invoices")
  invoices(@Headers("authorization") auth:string|undefined,@Param("id") id:string){return this.calendar.list(auth,id);}
  @Get("orders/:id/calendar-invoices/:invoice")
  document(@Headers("authorization") auth:string|undefined,@Param("id") id:string,@Param("invoice") invoice:string){return this.calendar.document(auth,id,invoice);}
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
