import { describe, expect, it, vi } from "vitest";
import { AuthService } from "../auth/auth.service";
import { EmailService } from "../auth/email.service";
import { hashPassword } from "../auth/password";
import { PortalStore } from "../core/portal.store";
import { NetworksService } from "./networks.service";
import type { NetworkOrderRecord } from "../core/domain";
import { CalendarLedger } from "../payments/calendar-ledger";

describe("operator network activity overview", () => {
  it("isolates networks, keeps pending requests visible, excludes private conversations and enforces owner-only access", async () => {
    const store = new PortalStore(),
      auth = new AuthService(store),
      service = new NetworksService(store, auth, new EmailService());
    const password = "Sehr-Sicher-2026!",
      date = new Date(Date.now() - 10000).toISOString();
    for (const [id, role] of [
      ["owner", "platform_admin"],
      ["member", "user"],
    ] as const) {
      store.users.set(id, {
        id,
        email: `${id}@example.de`,
        passwordHash: await hashPassword(password),
        firstName: id,
        lastName: "Test",
        accountRole: role,
        emailVerifiedAt: date,
        createdAt: date,
      });
      store.userByEmail.set(`${id}@example.de`, id);
    }
    const owner = `Bearer ${(await auth.login({ email: "owner@example.de", password })).token}`;
    const member = `Bearer ${(await auth.login({ email: "member@example.de", password })).token}`;
    const a = service.create(owner, { name: "Alpha", slug: "alpha" });
    const b = service.create(owner, { name: "Beta", slug: "beta" });
    const content = {
      networkId: a.id,
      type: "event" as const,
      title: "Frühstück",
      description: "",
      status: "published" as const,
      createdByUserId: "member",
      assignedToUserId: null,
      startsAt: null,
      endsAt: null,
      visibility: "members" as const,
      data: {},
      createdAt: date,
      updatedAt: date,
    };
    store.networkContents.set("event", { ...content, id: "event" });
    store.networkContents.set("private", {
      ...content,
      id: "private",
      type: "conversation",
      title: "PRIVATE MESSAGE",
    });
    store.networkContents.set("private-video", {
      ...content,
      id: "private-video",
      title: "PRIVATE VIDEO MEETING",
      data: {kind:"member_chat_video",chatThreadId:"private",participantUserIds:["member","other"]},
    });
    store.networkContents.set("other", {
      ...content,
      id: "other",
      networkId: b.id,
      title: "OTHER NETWORK",
    });
    store.networkContents.set("request", {
      ...content,
      id: "request",
      type: "announcement",
      data: {
        admissionStatus: "pending",
        company: "Neue GmbH",
        kind: "network_invitation",
        inviteTokenHash: "SECRET",
      },
    });
    expect(() => service.operatorNetworkActivity(member, a.id)).toThrow();
    expect(() =>
      service.markOperatorNetworkActivitySeen(member, a.id, { asOf: date }),
    ).toThrow();
    const first = service.operatorNetworkActivity(owner, a.id);
    expect(first.items).toHaveLength(2);
    expect(first.pendingCount).toBe(1);
    expect(first.unreadCount).toBe(2);
    expect(JSON.stringify(first)).not.toMatch(
      /PRIVATE MESSAGE|PRIVATE VIDEO MEETING|OTHER NETWORK|SECRET/,
    );
    const seen = service.markOperatorNetworkActivitySeen(owner, a.id, {
      asOf: first.asOf,
    });
    expect(seen.unreadCount).toBe(0);
    expect(seen.pendingCount).toBe(1);
    expect(service.operatorNetworkActivity(owner, b.id).unreadCount).toBe(1);
    expect(() =>
      service.markOperatorNetworkActivitySeen(owner, a.id, {
        asOf: new Date(Date.now() + 86400000).toISOString(),
      }),
    ).toThrow();
    expect(JSON.stringify(JSON.parse(store.snapshot()))).toContain(
      "operatorNetworkSeenAt",
    );
    expect(
      service.adminList(owner).find((n) => n.id === a.id)?.activitySummary
        .pendingCount,
    ).toBe(1);
    store.networkContents.get("request")!.data.admissionStatus = "approved";
    expect(service.operatorNetworkActivity(owner, a.id).unreadCount).toBe(0);
    expect(() => service.operatorActivity(member)).toThrow();
    expect(() => service.operatorActivity(undefined)).toThrow();
    expect(() => service.markOperatorActivitySeen(member, {asOf:date})).toThrow();

    const paidAt = new Date(Date.now() - 5000).toISOString();
    const order = { id: "portal-order", networkId: a.id, kind: "member_annual",
      orderedByUserId: "member", status: "accepted", submittedAt: date,
      invoiceCompany: "Test GmbH", paymentStatus: "paid", paidAt,
      sepa: { invoices: [
        {id:"invoice-1",status:"paid",amount:1178,paidAt,created:Math.floor(Date.parse(date)/1000)},
        {id:"invoice-2",status:"failed",amount:1178,created:Math.floor(Date.parse(date)/1000)},
        {id:"invoice-3",status:"paid",amount:0,created:Math.floor(Date.parse(date)/1000)},
      ] },
    } as NetworkOrderRecord;
    store.networkOrders.set(order.id, order);
    // Unknown/non-membership records from other integrations must never leak in.
    store.networkOrders.set("other-portal", {...order,id:"other-portal",kind:undefined,invoiceCompany:"RECHTSFALL-CHECK"});
    const overview = service.operatorActivity(owner);
    const serialized = JSON.stringify(overview);
    expect(serialized).not.toMatch(/PRIVATE MESSAGE|PRIVATE VIDEO|SECRET|RECHTSFALL-CHECK|invoice-2|invoice-3/);
    expect(overview.items.filter(item => item.kind === "payment")).toHaveLength(1);
    expect(overview.items.find(item => item.kind === "payment")).toMatchObject({networkId:a.id,networkName:"Alpha"});
    expect(overview.items.find(item => item.kind === "payment")?.title).toContain("11,78");
    expect(overview.items.filter(item => item.kind === "registration")).toHaveLength(1);
    const recordsBefore = JSON.stringify([...store.networkOrders]);
    const membershipsBefore = JSON.stringify(store.networkMemberships);
    // A later event must survive a stale 'mark all read' request.
    const later = new Date(Date.parse(overview.asOf) + 1000).toISOString();
    store.networkContents.set("late",{...content,id:"late",createdAt:later,updatedAt:later});
    const after = service.markOperatorActivitySeen(owner,{asOf:overview.asOf});
    expect(after.unreadCount).toBe(1);
    expect(after.items.find(item=>item.id==="content:late")?.unread).toBe(true);
    expect(JSON.stringify([...store.networkOrders])).toBe(recordsBefore);
    expect(JSON.stringify(store.networkMemberships)).toBe(membershipsBefore);
    service.markOperatorActivitySeen(owner,{asOf:date,networkId:a.id});
    expect(store.users.get("owner")?.operatorNetworkSeenAt?.[a.id]).toBe(overview.asOf);
    expect(() => service.markOperatorActivitySeen(owner,{asOf:later})).toThrow();
    expect(() => service.markOperatorActivitySeen(owner,{asOf:"not a date"})).toThrow();
    expect(() => service.markOperatorActivitySeen(owner,{asOf:date,networkId:"missing"})).toThrow();
    order.sepa!.calendarPlan = {version:"test"} as NonNullable<NetworkOrderRecord["sepa"]>["calendarPlan"];
    const ledger = new CalendarLedger();
    Object.defineProperty(ledger,"ready",{get:()=>true});
    const query = vi.spyOn(ledger,"internalQuery").mockResolvedValue([
      {id:"collection-paid",order_id:order.id,payload:{grossCents:1178},updated_at:paidAt},
      {id:"foreign",order_id:"foreign-order",payload:{grossCents:999999},updated_at:paidAt},
    ]);
    const calendarService = new NetworksService(store,auth,new EmailService(),ledger);
    const calendarActivity = await calendarService.operatorActivityWithPayments(owner);
    expect(calendarActivity.paymentNotice).toBeNull();
    expect(calendarActivity.items.filter(i=>i.kind==="payment").map(i=>i.id)).toEqual(["collection:collection-paid"]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("status='paid'"),[[order.id]]);
    await expect(calendarService.operatorActivityWithPayments(member)).rejects.toThrow();
    query.mockRejectedValue(new Error("unavailable"));
    const unavailable = await calendarService.operatorActivityWithPayments(owner);
    expect(unavailable.paymentNotice).toContain("nicht vollständig");
    expect(unavailable.items.some(i=>i.kind==="post"||i.kind==="event")).toBe(true);
    expect(JSON.stringify([...store.networkOrders])).not.toContain("foreign-order");
  });
});
