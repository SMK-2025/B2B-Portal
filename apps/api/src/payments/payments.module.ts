import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { SepaService } from "./sepa.service";
import { PaymentsController } from "./payments.controller";
import {CalendarLedger} from "./calendar-ledger";
import {CalendarBillingService} from "./calendar-billing.service";
import {CityExpansionService} from "./city-expansion.service";
import {CityExpansionController} from "./city-expansion.controller";
import {CityExpansionLedger} from "./city-expansion-ledger";
import {OperatorPaymentsController} from './operator-payments.controller';

@Module({imports:[AuthModule],providers:[SepaService,CalendarLedger,CalendarBillingService,CityExpansionService,CityExpansionLedger],controllers:[PaymentsController,CityExpansionController,OperatorPaymentsController],exports:[CalendarLedger]})
export class PaymentsModule {}
