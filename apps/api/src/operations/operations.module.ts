import {Module,Controller,Get,Post,Headers,Param,Body,Catch,ArgumentsHost,HttpException} from '@nestjs/common';
import {APP_FILTER,BaseExceptionFilter,HttpAdapterHost} from '@nestjs/core';
import {AuthModule} from '../auth/auth.module';import {NetworksModule} from '../networks/networks.module';
import {AuthService} from '../auth/auth.service';
import {OperationsService,type IncidentCode} from './operations.service';
export function operationForPath(path:string):IncidentCode{
 if(/\/auth\/(login|password-reset)/.test(path))return 'access';
 if(/\/auth\/register|\/participation\/request/.test(path))return 'registration';
 if(/\/meeting|\/chat-video/.test(path))return 'video_call';
 if(/\/chat|\/threads/.test(path))return 'chat';
 if(/\/payments/.test(path))return 'payments';
 if(/\/mailings/.test(path))return 'email_delivery';
 return 'server';
}
@Controller('operations')
class OperationsController{
 constructor(private readonly service:OperationsService,private readonly auth:AuthService){}
 @Get() overview(@Headers('authorization')token:string|undefined){return this.service.overview(token);}
 @Post('incidents/:id/correction') correct(@Headers('authorization')token:string|undefined,@Param('id')id:string,@Body()body:any){return this.service.confirm(token,id,body||{});}
 @Post('client-failure') async client(@Headers('authorization')token:string|undefined,@Body()body:any){this.auth.authenticate(token);await this.service.failure(body?.code==='video_call'?'video_call':'frontend');return {received:true};}
}
@Catch()
class OperationsExceptionFilter extends BaseExceptionFilter{
 constructor(private readonly operations:OperationsService,adapter:HttpAdapterHost){super(adapter.httpAdapter);}
 catch(exception:unknown,host:ArgumentsHost){
  const status=exception instanceof HttpException?exception.getStatus():500;
  if(status>=500){const req=host.switchToHttp().getRequest();const path=String(req.route?.path||req.url||'').split('?')[0];if(!path.startsWith('/api/operations'))void this.operations.failure(operationForPath(path)).catch(()=>{});}
  super.catch(exception,host);
 }
}
@Module({imports:[AuthModule,NetworksModule],controllers:[OperationsController],providers:[OperationsService,{provide:APP_FILTER,useClass:OperationsExceptionFilter}]})
export class OperationsModule{}
