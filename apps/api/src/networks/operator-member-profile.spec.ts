import { describe, it, expect, vi } from "vitest";
import { AuthService } from "../auth/auth.service";
import { EmailService } from "../auth/email.service";
import { PortalStore } from "../core/portal.store";
import { NetworksService } from "./networks.service";
import { registeredCompanyShowcase } from "./company-showcase";

describe("operator company editing", () => {
  async function fixture() {
    const store = new PortalStore(), email = new EmailService();
    vi.spyOn(email, "sendVerification").mockResolvedValue();
    const auth = new AuthService(store, email), networks = new NetworksService(store, auth, email);
    const password = "Sicher-Portal-2026!";
    await auth.ensurePlatformAdmin({ email: "operator@example.de", password, firstName: "Portal", lastName: "Owner" });
    const owner = "Bearer " + (await auth.login({ email: "operator@example.de", password })).token;
    const network = networks.create(owner, { name: "Company Network", slug: "company-network" });
    networks.setAccess(owner, network.id, { status: "active" });
    const registered = await auth.register({ email: "company@example.de", password, firstName: "Company", lastName: "Member" }, false);
    auth.verifyEmail(registered.verificationToken);
    const login = await auth.login({ email: "company@example.de", password });
    const userId = store.userByEmail.get("company@example.de")!;
    store.organizations.set("company", { id: "company", displayName: "Company GmbH", legalName: "Company GmbH", websiteUrl: "https://example.de" } as any);
    store.networkMemberships.push({ id: "member", networkId: network.id, userId, organizationId: "company", role: "member", status: "active" } as any);
    return { store, networks, auth, owner, member: "Bearer " + login.token, userId, network, password };
  }
  it("edits a legacy member without service setup; preserves login, booking, visibility and exposes the new logo in the showcase", async () => {
    const f = await fixture(), before = JSON.stringify({ users: [...f.store.users], memberships: f.store.networkMemberships, orders: [...f.store.networkOrders] });
    const logoUrl = "data:image/png;base64,abc";
    expect((await f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId)).profile).toBeNull();
    const saved = await f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId, { expectedUpdatedAt: null, logoUrl, publish: true });
    expect(saved).toMatchObject({ status: "draft", companyName: "Company GmbH", websiteUrl: "https://example.de/", logoUrl });
    expect(JSON.stringify({ users: [...f.store.users], memberships: f.store.networkMemberships, orders: [...f.store.networkOrders] })).toBe(before);
    expect(registeredCompanyShowcase(f.store).find(c => c.name === "Company GmbH")?.logoSource).toBe(logoUrl);
    await expect(f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId, { expectedUpdatedAt: null, logoUrl: null })).rejects.toThrow(/zwischenzeitlich/);
    expect(f.store.organizations.get("company")!.networkProfile?.logoUrl).toBe(logoUrl);
    expect((await f.auth.login({ email: "company@example.de", password: f.password })).token).toBeTruthy();
  });
  it("rejects members, wrong networks, visitors and centrally synchronized city copies", async () => {
    const f = await fixture();
    await expect(f.networks.operatorMemberProfile(f.member, f.network.id, f.userId)).rejects.toThrow();
    const other = f.networks.create(f.owner, { name: "Other Network", slug: "other-network" });
    await expect(f.networks.operatorMemberProfile(f.owner, other.id, f.userId)).rejects.toThrow(/nicht gefunden/);
    f.store.networkMemberships[0].role = "visitor";
    await expect(f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId)).rejects.toThrow(/nicht gefunden/);
    f.store.networkMemberships[0].role = "member";
    f.store.organizations.get("company")!.cityProfileSourceId = "source";
    await expect(f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId, { expectedUpdatedAt: null, logoUrl: null })).rejects.toThrow(/ursprüngliche/);
  });
  it("does not unpublish an existing company when the request asks for a draft", async () => {
    const f = await fixture();
    await f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId, { expectedUpdatedAt: null });
    const profile = f.store.organizations.get("company")!.networkProfile!;
    Object.assign(profile, { status: "published", publishedAt: "2026-01-01T00:00:00.000Z", tagline: "Gute Kontakte", description: "Eine ausführliche Unternehmensbeschreibung mit allen Informationen.", services: "Beratung und Software", street: "Beispielstraße 12", postalCode: "12345", city: "Berlin", country: "Deutschland", contactName: "Company Member", contactPosition: "Geschäftsführer", contactEmail: "company@example.de", contactPhone: "+49301234567" });
    const result = await f.networks.operatorMemberProfile(f.owner, f.network.id, f.userId, { expectedUpdatedAt: profile.updatedAt, publish: false, tagline: "Neue Kontakte" });
    expect(result).toMatchObject({ status: "published", publishedAt: "2026-01-01T00:00:00.000Z", tagline: "Neue Kontakte" });
  });
});
