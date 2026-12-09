import {
  CallHandler,
  ExecutionContext,
  Injectable,
  ForbiddenException,
  NestInterceptor,
} from "@nestjs/common";
import { Observable, mergeMap } from "rxjs";
import { PortalStore } from "./portal.store";
import { tokenHash } from "../auth/password";
import { reconcileCityMembers } from "../networks/city-member-access";

@Injectable()
export class PersistenceInterceptor implements NestInterceptor {
  constructor(private readonly store: PortalStore) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const request = _context.switchToHttp().getRequest();
    const authorization = request.headers?.authorization;
    let synchronizationUserId: string | undefined;
    let synchronizationAll = false;
    if (
      typeof authorization === "string" &&
      authorization.startsWith("Bearer ")
    ) {
      const session = this.store.sessions.get(
        tokenHash(authorization.slice(7)),
      );
      const user =
        session && Date.parse(session.expiresAt) > Date.now()
          ? this.store.users.get(session.userId)
          : undefined;
      synchronizationUserId=user?.id;
      synchronizationAll=user?.accountRole==="platform_admin";
      if (user?.visitorNetworkId) {
        const path = String(request.path || request.url).split("?")[0];
        const securityRead = /\/auth\/(session\/check|account(?:\/mfa)?)$/.test(
          path,
        );
        if (
          !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
          !securityRead
        )
          throw new ForbiddenException(
            "Besucherzugang: Nur ansehen. Änderungen, Buchungen, Nachrichten und Kommentare sind nicht erlaubt.",
          );
        if (
          request.params?.networkId &&
          request.params.networkId !== user.visitorNetworkId
        )
          throw new ForbiddenException(
            "Dieser Besucherzugang gilt nur für das zugewiesene Netzwerk.",
          );
      }
    }
    const path = String(request.path || request.url).split("?")[0];
    // These handlers are deliberately read-only and never modify PortalStore.
    // Health probes and public branding must not serialize all member files.
    if (
      (["GET", "HEAD"].includes(request.method) &&
        (path === "/health" || /^\/api\/networks\/branding\/[^/]+(?:\/texts)?$/.test(path))) ||
      path.startsWith('/api/operations') ||
      (request.method === "POST" && /^\/api\/networks\/[^/]+\/profile\/import$/.test(path))
    ) return next.handle();
    const before = this.store.fingerprint();
    if(synchronizationUserId) reconcileCityMembers(this.store,synchronizationAll?undefined:synchronizationUserId);
    return next.handle().pipe(
      mergeMap(async (value) => {
        if(synchronizationUserId) reconcileCityMembers(this.store,synchronizationAll?undefined:synchronizationUserId);
        if (before !== this.store.fingerprint()) await this.store.persist();
        return value;
      }),
    );
  }
}
