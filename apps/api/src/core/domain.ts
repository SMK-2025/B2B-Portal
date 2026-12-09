export type AccountRole = "user" | "platform_admin" | "reviewer";
export type OrganizationRole = "buyer" | "provider" | "both" | "network";
export type MembershipRole =
  "admin" | "needs_manager" | "communication" | "viewer";
export type NetworkRole =
  "network_admin" | "moderator" | "organization_admin" | "member" | "visitor";
export type NetworkMembershipStatus =
  "pending" | "active" | "rejected" | "suspended" | "left";
export type NetworkModule =
  | "members"
  | "profiles"
  | "services"
  | "matching"
  | "communication"
  | "events"
  | "community"
  | "tasks"
  | "documents"
  | "analytics"
  | "notifications"
  | "revenue"
  | "branding";
export type ReviewStatus =
  | "draft"
  | "submitted"
  | "changes_requested"
  | "approved"
  | "rejected"
  | "suspended";

export interface UserRecord {
  cityPremium?: { enabled: boolean; sourceMembershipId: string; updatedAt: string; updatedBy: string };
  operatorNetworkSeenAt?: Record<string, string>;
  serviceSetup?: {
    networkId: string;
    organizationId: string;
    orderId: string | null;
    complimentaryAccess?: true;
    reference: string;
    createdBy: string;
    createdAt: string;
    sentAt: string | null;
    claimedAt: string | null;
    tokenHash?: string;
    expiresAt?: number;
  };
  id: string;
  visitorNetworkId?: string;
  welcomeMailOptInAt?: string;
  loginCount?: number;
  emailMfa?: boolean;
  lastLoginAt?: string | null;
  loginTrackingStartedAt?: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  accountRole: AccountRole;
  emailVerifiedAt: string | null;
  bootstrapAdminKey?: string;
  pendingEmailChange?: {
    email: string;
    tokenHash: string;
    expiresAt: string;
    requestedAt: string;
    passwordFingerprint: string;
  };
  createdAt: string;
}
export interface NetworkConnectionRecord {
  id: string;
  networkId: string;
  senderId: string;
  recipientId: string;
  status: "pending" | "accepted" | "declined";
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationRecord {
  cityProfileSourceId?: string;
  cityProfileSourceVersion?: string;
  id: string;
  legalName: string;
  displayName: string;
  role: OrganizationRole;
  websiteUrl: string | null;
  emailDomain: string | null;
  reviewStatus: ReviewStatus;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  profileData?: Record<string, string | boolean>;
  profileUpdatedAt?: string | null;
  profileRequiredTotal?: number;
  profileRequiredCompleted?: number;
  profileRequiredSections?: boolean[];
  networkProfile?: NetworkPartnerProfile;
  additionalCompanyPages?: Array<{
    id: string;
    networkId: string;
    ownerUserId: string;
    websiteUrl: string;
    companyName: string;
    ownershipConfirmedAt: string;
    reviewStatus: "draft" | "pending" | "approved" | "rejected";
    profile: NetworkPartnerProfile | null;
    createdAt: string;
    reviewedAt?: string;
    reviewedBy?: string;
  }>;
}

export interface NetworkPartnerProfile {
  contactPhotoUrl?: string | null;
  documents?: Array<{ id: string; name: string; mimeType: string; size: number; dataUrl: string }>;
  heroImageUrl?: string | null;
  sections?: Array<{ title: string; body: string; area?: string }>;
  personalMessage?: string;
  offers?: string;
  lookingFor?: string;
  meetingUrl?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  status: "draft" | "published";
  logoUrl: string | null;
  companyName: string;
  tagline: string;
  description: string;
  services: string;
  industries: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  websiteUrl: string | null;
  contactName: string;
  contactPosition: string;
  contactEmail: string;
  contactPhone: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface MembershipRecord {
  userId: string;
  organizationId: string;
  role: MembershipRole;
}
export interface TeamInvitationRecord {
  id: string;
  organizationId: string;
  email: string;
  role: MembershipRole;
  tokenHash: string;
  invitedByUserId: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}
export interface FavoriteRecord {
  id: string;
  userId: string;
  providerOrganizationId: string;
  matchId: string;
  list: "later" | "priority" | "contacted";
  note: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface UserPreferenceRecord {
  userId: string;
  notifyMatches: boolean;
  notifyMessages: boolean;
  notifyNeedStatus: boolean;
  notifyProduct: boolean;
  defaultAnonymous: boolean;
  updatedAt: string;
}

export interface NetworkRecord {
  id: string;
  slug: string;
  name: string;
  legalName: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  status: "draft" | "trial" | "active" | "suspended";
  trialEndsAt: string | null;
  enabledModules: NetworkModule[];
  settings: {
    networkKind?: "club" | "private";
    features?: Partial<Record<import("../networks/network-features").NetworkFeature, boolean>>;
    featureRevision?: number;
    sportSelection?: "bayer04leverkusen" | "bayer-giants";
    closedNetwork: boolean;
    selfRegistration: boolean;
    crossNetworkMatching: boolean;
    admissionRules: string | null;
    welcomeTitle?: string | null;
    textOverrides?: Record<string, string>;
    textRevision?: number;
    welcomeIntro?: string | null;
    bannerTitle?: string | null;
    bannerDescription?: string | null;
    bannerImageUrl?: string | null;
    setupCompletedAt?: string | null;
    billingMode?: "standard" | "cooperation_free";
    memberPaymentModel?: "individual" | "network";
    memberMonthlyNetCents?: number;
    memberContribution?: { enabled: boolean; minimumMonthlyNetCents: number; version: string; activatedAt: string };
    launchPromotion?: { id: string; enabled: boolean; limit: number; freeMonths: number };
    memberBilling?: {
      months: number;
      freeUntil: string | null;
      paidFrom: string | null;
      paidThrough: string | null;
      autoRenew: boolean;
      renewalMonths: number;
      automaticInvoices: boolean;
      version: string;
    };
  };
  createdAt: string;
  updatedAt: string;
}

export interface NetworkMembershipRecord {
  cityAccess?: { sourceMembershipId: string; reason: "premium" | "club_city" | "package"; sourceOrderId?: string; managedInactive?: boolean };
  homepageHidden?: boolean;
  homepageGrants?: Partial<
    Record<
      "members" | "events" | "recaps",
      {
        enabled: boolean;
        fields: string[];
        rightsConfirmed: boolean;
        updatedAt: string;
        approvedBy: string;
        consentUserId?: string;
        consentMembershipId?: string;
      }
    >
  >;
  id: string;
  complimentaryAccess?: boolean;
  centrallyFunded?: boolean;
  networkId: string;
  organizationId: string;
  userId: string;
  role: NetworkRole;
  status: NetworkMembershipStatus;
  invitedByUserId: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkSystemMessageRecord {
  id: string;
  networkId: string;
  title: string;
  message: string;
  severity: "info" | "warning";
  createdAt: string;
  createdByUserId: string;
  archivedAt: string | null;
}
export interface OperatorMailRecord {
  id: string;
  subject: string;
  text: string;
  createdAt: string;
  sentAt: string | null;
  attempts: number;
  nextAttemptAt: string;
  lastError: string | null;
}
export interface MaintenanceReceipt {
  state: "removed" | "absent" | "blocked" | "applied";
  completedAt: string;
}

export type NetworkContentType =
  | "event"
  | "topic"
  | "announcement"
  | "poll"
  | "task"
  | "document"
  | "conversation"
  | "need"
  | "service";
export interface NetworkContentRecord {
  homepageGrants?: Partial<
    Record<
      "members" | "events" | "recaps",
      {
        enabled: boolean;
        fields: string[];
        rightsConfirmed: boolean;
        updatedAt: string;
        approvedBy: string;
        consentUserId?: string;
        consentMembershipId?: string;
      }
    >
  >;
  id: string;
  networkId: string;
  type: NetworkContentType;
  title: string;
  description: string;
  status: "draft" | "published" | "active" | "completed" | "archived";
  createdByUserId: string;
  assignedToUserId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  visibility: "members" | "administrators";
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkAttendanceRecord {
  meetingPresence?:Array<{id:string;joinedAt:string|null;lastSeenAt:string;leftAt:string|null}>;
  id: string;
  networkId: string;
  eventId: string;
  membershipId: string;
  userId: string;
  response: "registered" | "declined" | "pending";
  attendance: "pending" | "present" | "absent";
  guestNames: string[];
  companionCount: number;
  note: string | null;
  updatedByUserId: string;
  createdAt: string;
  updatedAt: string;
  history?: Array<{
    at: string; actorUserId: string;
    before: {response: string; attendance: string; guestNames: string[]; companionCount: number; note: string | null} | null;
    after: {response: string; attendance: string; guestNames: string[]; companionCount: number; note: string | null};
  }>;
}

export interface NetworkRevenueRecord {
  id: string;
  networkId: string;
  referringMembershipId: string;
  beneficiaryMembershipId: string;
  amountNetCents: number;
  periodFrom: string;
  periodTo: string;
  status: "recorded" | "confirmed" | "paid" | "cancelled";
  note: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkOrderRecord {
  cityReplacedBy?:string;
  cityExpansion?:{sourceMembershipId:string;sourceCompanyId:string;requestKey:string;requestHash:string;state:"awaiting_mandate"|"accepted"|"review"|"expired";creditGrossCents:number;allocations:Array<{periodKey:string;grossCents:number}>;acceptedQuoteHash:string};
  paymentPlan?: "sepa_monthly";
  sepa?: {
    calendarPlan?: ReturnType<typeof import("../payments/calendar-months").calendarSepaPlan>;
    version: string; acceptedAt: string;
    status: "mandate_pending" | "collecting" | "active" | "payment_failed" | "cancelled" | "completed" | "review";
    monthlyVatCents: number; monthlyGrossCents: number;
    customerId?: string; checkoutId?: string; checkoutAttempt?: number;
    setupIntentId?: string; paymentMethodId?: string; mandateId?: string;
    mandateReference?:string; creditorId?:string; bankLast4?:string;
    scheduleId?: string; subscriptionId?: string; scheduleAttemptedAt?: string;
    error?: string;
    lastSyncedAt?: string; lastSyncError?: string;
    invoices: { id: string; status: "paid" | "failed" | "review"; amount: number; created: number; paidAt?: string; periodStart?: number; periodEnd?: number; url?: string; paidEmailSentAt?: string; failedEmailSentAt?: string }[];
  };
  cityPackage?: import("../networks/city-package").CityPackage;
  manualServiceInvoice?: boolean;
  kind?: "member_annual";
  membershipId?: string;
  organizationId?: string;
  invoiceVatId?: string;
  annualNetCents?: number;
  vatCents?: number;
  grossCents?: number;
  invoiceSentAt?: string | null;
  invoiceReference?: string | null;
  id: string;
  networkId: string;
  orderedByUserId: string;
  invoiceCompany: string;
  invoiceContact: string;
  invoiceEmail: string;
  invoiceStreet: string;
  invoicePostalCode: string;
  invoiceCity: string;
  invoiceCountry: string;
  billingCycle: "annual";
  purchaseOrderReference: string | null;
  participantCount: number;
  selectedModules: NetworkModule[];
  pricingMode: "individual" | "complete";
  moduleUnitPrices: Partial<Record<NetworkModule, number>>;
  monthlyNetCents: number;
  setupNetCents: number;
  minimumTermMonths: number;
  launchPromotion?: { id: string; slot: number; limit?: number; paidFrom: string };
  billingPolicy?: {
    version: string;
    acceptedAt: string;
    pdfConsentAt?: string;
    freeUntil: string | null;
    invoiceDate: string;
    paymentDueDate: string;
    autoRenew: boolean;
    renewalMonths: number;
    renewalDeadline: string | null;
    renewalInvoiceDate: string | null;
    automaticInvoices: boolean;
    renewalDisabledAt?: string | null;
    sourceOrderId?: string;
  };
  termsVersion: string;
  pricingVersion: string;
  voluntaryContribution?: { networkId: string; minimumMonthlyNetCents: number; selectedMonthlyNetCents: number; version: string };
  authorityConfirmed: boolean;
  termsAccepted: boolean;
  paymentObligationAccepted: boolean;
  status: "submitted" | "accepted" | "rejected" | "cancelled";
  submittedAt: string;
  decidedAt: string | null;
  decidedByUserId: string | null;
  paymentStatus?: "open" | "paid" | "overdue";
  paymentDueAt?: string | null;
  paidAt?: string | null;
  serviceStartsAt?: string | null;
  serviceEndsAt?: string | null;
}

export interface ReviewDecisionRecord {
  id: string;
  organizationId: string;
  reviewerId: string;
  decision: "approved" | "changes_requested" | "rejected";
  reason: string;
  createdAt: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
}
export interface VerificationRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  usedAt: string | null;
}
export interface PasswordResetRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  usedAt: string | null;
}

export interface CategoryRecord {
  id: string;
  name: string;
  parentId: string | null;
  slug: string;
  active: boolean;
}
export interface ServicePageRecord {
  id: string;
  organizationId: string;
  title: string;
  summary: string;
  description: string;
  categoryId: string;
  skills: string[];
  targetIndustries: string[];
  serviceRegions: string[];
  deliveryModes: ("online" | "onsite" | "hybrid")[];
  reviewStatus: ReviewStatus;
  publicVisibility: boolean;
  matchingEligible: boolean;
  version: number;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
}
export interface NeedRecord {
  id: string;
  organizationId: string;
  networkId: string | null;
  title: string;
  description: string;
  categoryId: string;
  requiredSkills: string[];
  preferredIndustries: string[];
  region: string | null;
  deliveryModes: ("online" | "onsite" | "hybrid")[];
  status:
    | "draft"
    | "submitted"
    | "active"
    | "changes_requested"
    | "rejected"
    | "paused"
    | "closed";
  createdAt: string;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewReason?: string | null;
  details?: Array<{ label: string; value: string }>;
}
export interface MatchRecord {
  id: string;
  needId: string;
  servicePageId: string;
  buyerOrganizationId: string;
  providerOrganizationId: string;
  score: number;
  components: Record<string, number | null>;
  explanation: string[];
  status:
    | "buyer_review"
    | "deferred"
    | "rejected_by_buyer"
    | "released_anonymously"
    | "rejected_by_provider"
    | "provider_interested"
    | "mutual_match"
    | "closed";
  buyerDecisionAt: string | null;
  providerDecisionAt: string | null;
  identityReleasedAt: string | null;
  createdAt: string;
}
export interface ConversationRecord {
  id: string;
  matchId: string;
  createdAt: string;
}
export interface MessageRecord {
  id: string;
  conversationId: string;
  senderUserId: string;
  body: string;
  createdAt: string;
}
export interface MeetingRecord {
  id: string;
  matchId: string;
  createdByUserId: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
  mode: "online" | "onsite";
  location: string | null;
  status: "proposed" | "confirmed" | "cancelled";
  createdAt: string;
}
export interface ActivityRecord {
  id: string;
  matchId: string | null;
  organizationId: string | null;
  actorUserId: string | null;
  type: string;
  visibility:
    "shared" | "buyer_internal" | "provider_internal" | "platform_internal";
  data: Record<string, unknown>;
  createdAt: string;
}
export interface NotificationRecord {
  id: string;
  userId: string;
  type: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}
