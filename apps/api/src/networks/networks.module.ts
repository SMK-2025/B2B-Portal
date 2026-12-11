import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PaymentsModule } from "../payments/payments.module";
import { NetworksController } from "./networks.controller";
import { NetworksService } from "./networks.service";
import { HomepagePublicationController } from "./homepage-publication.controller";
import { AutomaticBillingService } from "./automatic-billing.service";
import {EventReminderLedger} from "./event-reminder-ledger";
import {EventAutomationService} from "./event-automation.service";
import {CompanyShowcaseController} from './company-showcase.controller';

@Module({
  imports: [AuthModule, PaymentsModule],
  controllers: [HomepagePublicationController, NetworksController,CompanyShowcaseController],
  providers: [NetworksService, AutomaticBillingService, EventReminderLedger, EventAutomationService],
  exports: [NetworksService, AutomaticBillingService],
})
export class NetworksModule {}
