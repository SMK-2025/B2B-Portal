import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { SepaService } from "./sepa.service";
import { PaymentsController } from "./payments.controller";

@Module({imports:[AuthModule],providers:[SepaService],controllers:[PaymentsController]})
export class PaymentsModule {}
