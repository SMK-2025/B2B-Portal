import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { SepaService } from "./sepa.service";
import { PaymentsController } from "./payments.controller";
import {CalendarLedger} from "./calendar-ledger";
import {CalendarBillingService} from "./calendar-billing.service";

@Module({imports:[AuthModule],providers:[SepaService,CalendarLedger,CalendarBillingService],controllers:[PaymentsController]})
export class PaymentsModule {}
