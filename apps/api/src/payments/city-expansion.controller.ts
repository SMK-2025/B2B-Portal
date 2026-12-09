import {Body,Controller,Get,Headers,Post,Query,Param} from "@nestjs/common";
import {CityExpansionService} from "./city-expansion.service";

@Controller("payments/city-membership")
export class CityExpansionController {
  constructor(private readonly expansion:CityExpansionService){}
  @Get("sources") sources(@Headers("authorization") auth:string|undefined){return this.expansion.sources(auth);}
  @Get("options") options(@Headers("authorization") auth:string|undefined,@Query("sourceMembershipId") source?:string){return this.expansion.options(auth,source);}
  @Post("quote") quote(@Headers("authorization") auth:string|undefined,@Body() body:Record<string,unknown>){return this.expansion.quote(auth,body);}
  @Post("book") book(@Headers("authorization") auth:string|undefined,@Body() body:Record<string,unknown>){return this.expansion.book(auth,body);}
  @Get("bookings") bookings(@Headers("authorization") auth:string|undefined){return this.expansion.bookings(auth);}
  @Get("bookings/:id/credits/:doc") credit(@Headers("authorization") auth:string|undefined,@Param("id") id:string,@Param("doc") doc:string){return this.expansion.creditDownload(auth,id,doc);}
}
