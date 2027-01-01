"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createAuthBrowserClient } from "@/app/(auth)/login/auth-client";
import { DonutStatusChart, KpiMetricCard } from "@/components/dashboard/DashboardWidgets";
import type {
  DisputeMessageRow,
  DisputeRow,
  FleetPartnerRow,
  ProfileRole,
  PromoCodeRow,
  VehicleRow,
  WithdrawalRow,
} from "@/types/database";

type Tab = "overview" | "fleet-inventory" | "vehicles" | "bookings" | "deposits" | "users" | "customer-kyc" | "partner-accounts" | "partners" | "promo-codes" | "disputes" | "partner-support" | "withdrawals" | "settings";
type Section = "overview" | "fleet" | "bookings" | "deposits" | "customers" | "partners" | "promo-codes" | "disputes-support" | "withdrawals" | "settings";
type AdminOverviewData = {
  metrics: {
    grossBookingValueKobo: number;
    platformCommissionEarned: number;
    pendingPartnerPayouts: number;
    completedBookings: number;
    activeVehicles: number;
  };
  financialSummary?: {
    paidGrossBookingValueKobo: number;
    platformCommissionEarned: number;
    partnerNetAmount: number;
    pendingPartnerPayouts: number;
    refundedBookingValueKobo: number;
  };
  bookingStatusCounts?: {
    pending: number;
    confirmed: number;
    inProgress: number;
    completed: number;
    cancelled: number;
  };
  monthlyFinancials?: Array<{
    month: string;
    paidGrossKobo: number;
    platformCommission: number;
  }>;
  recentBookings?: Array<{
    id: string;
    bookingReference: string;
    customerName: string;
    totalKobo: number;
    status: string;
    paymentStatus: string;
    createdAt: string;
  }>;
  pendingCounts: {
    partners: number;
    customerKyc: number;
    vehicles: number;
    disputes: number;
    withdrawals: number;
  };
  accountCounts: { customers: number; partners: number };
  vehicleCounts?: { total: number; verified: number; pending: number; rejected: number };
  totalVehicles?: number;
  vehicles?: Array<{ id: string; name: string; category: string; plate_number: string; daily_rate_kobo: number; is_verified: boolean; is_available: boolean; is_suspended: boolean; partner: { id: string; company_name: string; email: string } | null }>;
  promoCodes: PromoCodeRow[];
  partialErrors?: string[];
};
type DepositCandidate = {
  id: string;
  booking_reference: string;
  customer_name: string;
  total_kobo: number;
  end_date: string;
  vehicle: { name: string; plate_number: string; caution_deposit: number } | null;
};
type AutomatedKycResult = {
  verified: boolean;
  mode: "dojah" | "prembly" | "manual_review";
  status: "verified" | "pending_manual_review" | "failed";
  message: string;
};
type PartnerApplication = {
  profile: {
    id: string;
    email: string | null;
    role: ProfileRole;
    verification_status: string;
    kyc_doc_url: string | null;
    business_name: string | null;
    rejection_reason: string | null;
    created_at: string;
  } | null;
  fleetPartner: FleetPartnerRow | null;
  kycSignedUrl: string | null;
};
type VehicleQueueItem = VehicleRow & { imageUrls: string[] };
type DirectoryProfile = {
  id: string;
  email: string | null;
  role: ProfileRole;
  verification_status: string;
  business_name: string | null;
  is_suspended: boolean;
  rejection_reason: string | null;
  created_at: string;
};
type CustomerKycApplicant = {
  profile: {
    id: string;
    email: string | null;
    role: "user";
    verification_status: string;
    kyc_doc_url: string | null;
    rejection_reason: string | null;
    created_at: string;
  };
  documentUrl: string | null;
};
type DisputeMessageView = DisputeMessageRow & { evidenceSignedUrl: string | null };
type DisputeQueueItem = DisputeRow & {
  booking: {
    id: string;
    booking_reference: string;
    customer_name: string;
    customer_email: string;
    total_kobo: number;
    payment_status: string;
    commission_amount: number;
    partner_net_amount: number;
  } | null;
  openedBy: { id: string; email: string | null; role: ProfileRole; business_name: string | null } | null;
  againstUser: { id: string; email: string | null; role: ProfileRole; business_name: string | null } | null;
  messages: DisputeMessageView[];
};
type WithdrawalQueueItem = WithdrawalRow & {
  partner: { id: string; email: string | null; business_name: string | null; role: ProfileRole } | null;
};
type PartnerSupportMessage = {
  id: string;
  partner_id: string;
  sender_role: "partner" | "admin";
  message: string;
  attachment_name: string | null;
  attachmentUrl: string | null;
  created_at: string;
  partner: { id: string; email: string | null; business_name: string | null } | null;
};
type AdminBroadcast = {
  id: string;
  audience: "customers" | "partners" | "both" | "all";
  subject: string;
  body: string;
  recipient_count: number;
  created_at: string;
  expires_at: string | null;
};

const SECTIONS: { id: Section; label: string; defaultTab: Tab; tabs: { id: Tab; label: string }[] }[] = [
  { id: "overview", label: "Overview & Financials", defaultTab: "overview", tabs: [] },
  { id: "fleet", label: "Fleet", defaultTab: "fleet-inventory", tabs: [{ id: "fleet-inventory", label: "Inventory" }, { id: "vehicles", label: "Vehicle verification" }] },
  { id: "bookings", label: "Bookings", defaultTab: "bookings", tabs: [] },
  { id: "deposits", label: "Caution Deposit Releases", defaultTab: "deposits", tabs: [] },
  { id: "customers", label: "Customers", defaultTab: "users", tabs: [{ id: "users", label: "Customer accounts" }, { id: "customer-kyc", label: "Driver license KYC" }] },
  { id: "partners", label: "Partners", defaultTab: "partner-accounts", tabs: [{ id: "partner-accounts", label: "Partner accounts" }, { id: "partners", label: "Partner verification" }] },
  { id: "promo-codes", label: "Promo Codes", defaultTab: "promo-codes", tabs: [] },
  { id: "disputes-support", label: "Disputes & Support", defaultTab: "disputes", tabs: [{ id: "disputes", label: "Disputes" }, { id: "partner-support", label: "Partner support" }] },
  { id: "withdrawals", label: "Withdrawals", defaultTab: "withdrawals", tabs: [] },
  { id: "settings", label: "Settings", defaultTab: "settings", tabs: [] },
];

const TAB_LABELS: Record<Tab, string> = {
  overview: "Overview & Financials",
  "fleet-inventory": "Fleet inventory",
  vehicles: "Vehicle verification",
  bookings: "Bookings",
  deposits: "Caution Deposit Releases",
  users: "Customer accounts",
  "customer-kyc": "Driver license KYC",
  "partner-accounts": "Partner accounts",
  partners: "Partner verification",
  "promo-codes": "Promo Codes",
  disputes: "Disputes",
  "partner-support": "Partner support",
  withdrawals: "Withdrawals",
  settings: "Settings",
};

function sectionForTab(tab: Tab): Section {
  return SECTIONS.find((section) =>
    section.defaultTab === tab || section.tabs.some((item) => item.id === tab),
  )?.id ?? "overview";
}

function apiPathForTab(tab: Tab): string | null {
  if (["overview", "fleet-inventory", "bookings", "promo-codes"].includes(tab)) return null;
  if (tab === "deposits") return "/api/admin/deposits";
  if (tab === "settings") return "/api/admin/broadcast";
  if (tab === "partner-accounts") return "/api/admin/users?role=partner";
  if (tab === "users") return "/api/admin/users?role=user";
  return `/api/admin/${tab}`;
}

function formatKobo(amount: number) {
  return `₦${(amount / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

function statusClass(status: string) {
  if (["verified", "paid", "resolved_release", "resolved_refund", "approved"].includes(status)) {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800";
  }
  if (["rejected", "failed", "suspended"].includes(status)) {
    return "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-800";
  }
  return "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800";
}

export default function AdminDashboardClient() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [payload, setPayload] = useState<Record<string, unknown>>({});
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [depositCandidates, setDepositCandidates] = useState<DepositCandidate[]>([]);
  const [automatedKycResults, setAutomatedKycResults] = useState<Record<string, AutomatedKycResult>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const apiRequest = useCallback(async (path: string, init?: RequestInit) => {
    const supabase = createAuthBrowserClient();
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError) throw new Error(sessionError.message);
    if (!session?.access_token) {
      router.replace("/admin/login?next=%2Fadmin%2Fdashboard");
      throw new Error("Please sign in with an administrator account.");
    }

    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${session.access_token}`);
    if (init?.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers, cache: "no-store" });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
          ? body.error
          : `Request failed (${response.status}).`;
      throw new Error(message);
    }
    return body as Record<string, unknown>;
  }, [router]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const datasetPath = apiPathForTab(activeTab);
        const result = await apiRequest(datasetPath ?? "/api/admin/overview");
        if (active) {
          if (datasetPath) {
            setPayload(result);
            if (activeTab === "deposits") {
              setDepositCandidates((result.deposits as DepositCandidate[] | undefined) ?? []);
            }
          }
          else setOverview(result as unknown as AdminOverviewData);
          setLastUpdated(new Date());
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load admin data.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [activeTab, apiRequest, refresh]);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      const overviewRequest = apiRequest("/api/admin/overview");
      const datasetPath = apiPathForTab(activeTab);
      const datasetRequest = datasetPath ? apiRequest(datasetPath) : Promise.resolve(null);
      const depositsRequest = activeTab === "deposits"
        ? apiRequest("/api/admin/deposits")
        : Promise.resolve(null);
      const [overviewResult, datasetResult, depositsResult] = await Promise.allSettled([
        overviewRequest,
        datasetRequest,
        depositsRequest,
      ]);

      const refreshErrors: string[] = [];
      if (overviewResult.status === "fulfilled") {
        setOverview(overviewResult.value as unknown as AdminOverviewData);
      } else if (!datasetPath) {
        refreshErrors.push(overviewResult.reason instanceof Error ? overviewResult.reason.message : "Could not load admin overview.");
      }
      if (datasetResult.status === "fulfilled" && datasetResult.value) {
        setPayload(datasetResult.value as Record<string, unknown>);
      } else if (datasetResult.status === "rejected") {
        refreshErrors.push(datasetResult.reason instanceof Error ? datasetResult.reason.message : "Could not refresh the active section.");
      }
      if (depositsResult.status === "fulfilled" && depositsResult.value) {
        setDepositCandidates((depositsResult.value.deposits as DepositCandidate[] | undefined) ?? []);
      }
      setError(refreshErrors.join(" "));
      setLastUpdated(new Date());
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Could not refresh admin data.");
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, apiRequest]);

  useEffect(() => {
    let active = true;
    async function refreshLiveData() {
      try {
        const [overviewResult, depositResult] = await Promise.all([
          apiRequest("/api/admin/overview"),
          apiRequest("/api/admin/deposits"),
        ]);
        if (active) {
          setOverview(overviewResult as unknown as AdminOverviewData);
          setDepositCandidates((depositResult.deposits as DepositCandidate[] | undefined) ?? []);
          setLastUpdated(new Date());
        }
      } catch {
        // The active tab already displays request errors; polling errors are retried on the next interval.
      }
    }
    void refreshLiveData();
    const interval = window.setInterval(() => void refreshLiveData(), 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [apiRequest, refresh]);

  const runAction = useCallback(async (
    path: string,
    body: Record<string, unknown>,
    message: string,
    method: "PATCH" | "POST" | "DELETE" = "PATCH",
  ) => {
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest(path, { method, body: JSON.stringify(body) });
      setNotice(
        path === "/api/admin/vehicles" && method === "DELETE" && result.archived === true
          ? "Vehicle archived and removed from the active fleet. Booking history was kept."
          : message,
      );
      setRefresh((value) => value + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "The action could not be completed.");
    } finally {
      setActionBusy(false);
    }
  }, [apiRequest]);

  const runAutomatedKycCheck = useCallback(async (body: Record<string, unknown>) => {
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest("/api/admin/customer-kyc/verify", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const result = response.result as AutomatedKycResult;
      const profileId = String(body.profileId ?? "");
      setAutomatedKycResults((current) => ({ ...current, [profileId]: result }));
      setNotice(result.message);
      setRefresh((value) => value + 1);
    } catch (checkError) {
      setError(checkError instanceof Error ? checkError.message : "Automated KYC check failed.");
    } finally {
      setActionBusy(false);
    }
  }, [apiRequest]);

  const profiles = useMemo(
    () => (payload.profiles as DirectoryProfile[] | undefined) ?? [],
    [payload.profiles],
  );
  const customerProfiles = useMemo(() => profiles.filter((profile) => profile.role === "user"), [profiles]);
  const partnerProfiles = useMemo(() => profiles.filter((profile) => profile.role === "partner"), [profiles]);
  const filterProfiles = useCallback((rows: DirectoryProfile[]) => {
    const normalized = search.trim().toLowerCase();
    return rows.filter((profile) => {
      const haystack = `${profile.email ?? ""} ${profile.business_name ?? ""} ${profile.id}`.toLowerCase();
      const matchesSearch = !normalized || haystack.includes(normalized);
      const matchesStatus = statusFilter === "all"
        || profile.verification_status === statusFilter
        || (statusFilter === "suspended" && profile.is_suspended);
      return matchesSearch && matchesStatus;
    });
  }, [search, statusFilter]);
  const filteredCustomers = useMemo(() => filterProfiles(customerProfiles), [customerProfiles, filterProfiles]);
  const filteredPartners = useMemo(() => filterProfiles(partnerProfiles), [partnerProfiles, filterProfiles]);
  const selectedSection = sectionForTab(activeTab);
  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    setError("");
    setNotice("");
    setSearch("");
    setStatusFilter("all");
    setMobileNavOpen(false);
  };
  const applications = (payload.applications as PartnerApplication[] | undefined) ?? [];
  const filteredApplications = applications.filter((application) => {
    const normalized = search.trim().toLowerCase();
    const haystack = `${application.profile?.email ?? ""} ${application.profile?.business_name ?? ""} ${application.fleetPartner?.company_name ?? ""}`.toLowerCase();
    const status = application.profile?.verification_status ?? "unlinked";
    return (!normalized || haystack.includes(normalized))
      && (statusFilter === "all" || status === statusFilter);
  });
  const vehicleQueue = (payload.vehicles as VehicleQueueItem[] | undefined) ?? [];
  const filteredVehicleQueue = vehicleQueue.filter((vehicle) =>
    `${vehicle.name} ${vehicle.plate_number} ${vehicle.category}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const applicants = (payload.applicants as CustomerKycApplicant[] | undefined) ?? [];
  const filteredApplicants = applicants.filter(({ profile }) => {
    const haystack = `${profile.email ?? ""} ${profile.id}`.toLowerCase();
    return (!search.trim() || haystack.includes(search.trim().toLowerCase()))
      && (statusFilter === "all" || profile.verification_status === statusFilter);
  });
  const bookings = overview?.recentBookings ?? [];
  const filteredBookings = bookings.filter((booking) => {
    const normalized = search.trim().toLowerCase();
    const haystack = `${booking.bookingReference} ${booking.customerName}`.toLowerCase();
    return (!normalized || haystack.includes(normalized))
      && (statusFilter === "all" || booking.status === statusFilter || booking.paymentStatus === statusFilter);
  });
  const withdrawals = (payload.withdrawals as WithdrawalQueueItem[] | undefined) ?? [];
  const filteredWithdrawals = withdrawals.filter((withdrawal) => {
    const normalized = search.trim().toLowerCase();
    const haystack = `${withdrawal.partner?.business_name ?? ""} ${withdrawal.partner?.email ?? ""} ${withdrawal.id}`.toLowerCase();
    return (!normalized || haystack.includes(normalized))
      && (statusFilter === "all" || withdrawal.status === statusFilter);
  });

  return (
    <main className="admin-shell min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
        {mobileNavOpen && (
          <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden" />
        )}
        <aside className={`fixed inset-y-0 left-0 z-40 flex w-[min(84vw,280px)] flex-col border-r border-slate-200 bg-white px-4 py-5 transition-transform dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-0 lg:h-screen lg:w-auto lg:translate-x-0 ${mobileNavOpen ? "translate-x-0" : "-translate-x-full"}`}>
          <a href="/admin/dashboard" className="flex items-center gap-3 px-2">
            <span className="grid size-10 place-items-center rounded-xl bg-amber-400 text-lg font-black text-slate-950">D</span>
            <span><strong className="block text-sm font-extrabold tracking-wide">DriveHub</strong><span className="text-xs text-slate-500 dark:text-slate-400">Admin workspace</span></span>
          </a>
          <nav aria-label="Admin sections" className="mt-8 flex-1 space-y-1 overflow-y-auto">
            {SECTIONS.map((section) => {
              const active = selectedSection === section.id;
              const count = section.id === "fleet" ? overview?.pendingCounts.vehicles
                : section.id === "customers" ? overview?.pendingCounts.customerKyc
                  : section.id === "partners" ? overview?.pendingCounts.partners
                    : section.id === "disputes-support" ? overview?.pendingCounts.disputes
                      : section.id === "withdrawals" ? overview?.pendingCounts.withdrawals
                        : section.id === "deposits" ? depositCandidates.length : null;
              return (
                <div key={section.id}>
                  <button
                    type="button"
                    onClick={() => selectTab(section.defaultTab)}
                    aria-current={active && activeTab === section.defaultTab ? "page" : undefined}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition ${active ? "bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950" : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}
                  >
                    <SectionIcon section={section.id} />
                    <span className="min-w-0 flex-1">{section.label}</span>
                    {count !== null && count !== undefined && <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-[11px] ${active ? "bg-white/15" : "bg-amber-100 text-amber-900 dark:bg-slate-700 dark:text-amber-300"}`}>{count}</span>}
                  </button>
                  {active && section.tabs.length > 0 && (
                    <div className="ml-9 mt-1 space-y-1 border-l border-slate-200 pl-3 dark:border-slate-700">
                      {section.tabs.map((item) => (
                        <button key={item.id} type="button" onClick={() => selectTab(item.id)} aria-current={activeTab === item.id ? "page" : undefined} className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold ${activeTab === item.id ? "bg-amber-50 text-amber-900 dark:bg-amber-400/15 dark:text-amber-300" : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}>
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="mt-5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <strong className="block text-slate-800 dark:text-slate-100">Operations desk</strong>
            <span className="mt-1 block">Fleet, bookings, and account activity</span>
          </div>
        </aside>
        <div className="min-w-0">
          <header className="sticky top-0 z-20 flex min-h-[72px] items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-3">
              <button type="button" aria-label="Open navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              </button>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{TAB_LABELS[activeTab]}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : "Waiting for latest data"}</p>
              </div>
            </div>
            <button type="button" onClick={() => void refreshDashboard()} disabled={refreshing || loading} aria-busy={refreshing} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
              <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-4 ${refreshing ? "animate-spin" : ""}`} fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3" /></svg>
              {refreshing ? "Refreshing" : "Refresh"}
            </button>
          </header>
          <div className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
            {error && <div role="alert" className="break-words rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}
            {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</div>}
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">Loading {TAB_LABELS[activeTab].toLowerCase()}…</div>
            ) : (
              <div className="space-y-5">
                {activeTab === "overview" && overview && (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      <KpiMetricCard
                        label="Total Customers"
                        value={overview.accountCounts?.customers ?? 0}
                        subtext="Registered customer accounts"
                        accentColor="#10B981"
                        sparklineValues={[1, 2, 2, Math.max(1, overview.accountCounts?.customers ?? 0)]}
                      />
                      <KpiMetricCard
                        label="Total Partners"
                        value={overview.accountCounts?.partners ?? 0}
                        subtext={`${overview.pendingCounts?.partners ?? 0} pending review`}
                        badge={overview.pendingCounts?.partners ? `${overview.pendingCounts.partners} pending` : "Up to date"}
                        accentColor="#F59E0B"
                        sparklineValues={[1, 1, 2, Math.max(1, overview.accountCounts?.partners ?? 0)]}
                      />
                      <KpiMetricCard
                        label="Active Vehicles"
                        value={overview.metrics?.activeVehicles ?? overview.vehicleCounts?.verified ?? 0}
                        subtext={`${overview.vehicleCounts?.total ?? 0} total onboarded`}
                        accentColor="#10B981"
                        sparklineValues={[1, Math.max(1, overview.vehicleCounts?.pending ?? 0), Math.max(1, overview.vehicleCounts?.verified ?? 0)]}
                      />
                      <KpiMetricCard
                        label="Total Revenue"
                        value={formatKobo(overview.metrics?.grossBookingValueKobo ?? 0)}
                        subtext={`${overview.metrics?.completedBookings ?? 0} completed bookings`}
                        accentColor="#F59E0B"
                        sparklineValues={[0, Math.max(1, overview.metrics?.completedBookings ?? 0), Math.max(1, Math.round((overview.metrics?.grossBookingValueKobo ?? 0) / 100000))]}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#0F172A]">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Fleet Verification Status</h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Live distribution across all onboarded vehicles</p>
                        <div className="mt-4">
                          <DonutStatusChart
                            centerLabel="Total"
                            centerValue={overview.vehicleCounts?.total ?? 0}
                            segments={[
                              { label: "Verified", value: overview.vehicleCounts?.verified ?? 0, color: "#10B981" },
                              { label: "Pending", value: overview.vehicleCounts?.pending ?? 0, color: "#F59E0B" },
                              { label: "Rejected", value: overview.vehicleCounts?.rejected ?? 0, color: "#64748B" },
                            ]}
                          />
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#0F172A]">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Pending Actions</h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Jump straight to items awaiting admin review</p>
                        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {(
                            [
                              ["partners", "Partner Verifications", overview.pendingCounts?.partners ?? 0],
                              ["customer-kyc", "Customer KYC", overview.pendingCounts?.customerKyc ?? 0],
                              ["vehicles", "Vehicle Approvals", overview.pendingCounts?.vehicles ?? 0],
                              ["disputes", "Open Disputes", overview.pendingCounts?.disputes ?? 0],
                              ["withdrawals", "Pending Withdrawals", overview.pendingCounts?.withdrawals ?? 0],
                              ["deposits", "Deposit Releases", depositCandidates.length],
                            ] as const
                          ).map(([tabId, label, count]) => (
                            <button
                              key={tabId}
                              type="button"
                              onClick={() => selectTab(tabId)}
                              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs font-bold text-slate-800 transition hover:border-[#F59E0B] hover:bg-amber-50/40 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:border-[#F59E0B]"
                            >
                              <span>{label}</span>
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${count > 0 ? "bg-[#F59E0B] text-[#0F172A]" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}`}>
                                {count}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <OverviewFinancials
                      overview={overview}
                      onOpenBookings={(reference) => { setSearch(reference); selectTab("bookings"); setSearch(reference); }}
                    />
                  </>
                )}
                {activeTab === "fleet-inventory" && overview && (
                  <VehicleInventory vehicles={overview.vehicles ?? []} counts={overview.vehicleCounts} busy={actionBusy} search={search} onSearch={setSearch} statusFilter={statusFilter} onStatus={setStatusFilter} onAction={(body, method, label) => runAction("/api/admin/vehicles", body, label, method)} />
                )}
                {activeTab === "vehicles" && (
                  <>
                    <FilterBar search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter} placeholder="Vehicle, plate, or category" options={[["all", "All statuses"], ["pending", "Pending verification"]]} />
                    <VehicleQueue vehicles={filteredVehicleQueue} busy={actionBusy} onAction={(body) => runAction("/api/admin/vehicles", body, "Vehicle verification updated.")} />
                  </>
                )}
                {activeTab === "bookings" && (
                  <>
                    <FilterBar search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter} placeholder="Booking reference or customer" options={[["all", "All statuses"], ["pending", "Pending"], ["confirmed", "Confirmed"], ["in_progress", "In progress"], ["completed", "Completed"], ["cancelled", "Cancelled"], ["paid", "Paid"], ["refunded", "Refunded"], ["failed", "Failed"]]} />
                    <BookingsDirectory bookings={filteredBookings} />
                  </>
                )}
                {activeTab === "deposits" && (
                  <DepositReleaseQueue
                    deposits={depositCandidates}
                    busy={actionBusy}
                    onRelease={(body) => runAction("/api/admin/deposits", body, "Caution deposit released.")}
                  />
                )}
                {(activeTab === "users" || activeTab === "partner-accounts") && (
                  <>
                    <FilterBar search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter} placeholder="Email, business name, or profile ID" options={[["all", "All statuses"], ["pending", "Pending"], ["verified", "Verified"], ["unverified", "Unverified"], ["rejected", "Rejected"], ["suspended", "Suspended"]]} />
                    <UserDirectory profiles={activeTab === "users" ? filteredCustomers : filteredPartners} busy={actionBusy} onAction={(body) => runAction("/api/admin/users", body, "Account suspension updated.")} />
                  </>
                )}
                {activeTab === "customer-kyc" && (
                  <>
                    <FilterBar search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter} placeholder="Customer email or profile ID" options={[["all", "All statuses"], ["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"]]} />
                    <CustomerKycQueue applicants={filteredApplicants} busy={actionBusy} onAction={(body) => runAction("/api/admin/customer-kyc", body, "Customer license review updated.")} onVerify={runAutomatedKycCheck} verificationResults={automatedKycResults} />
                  </>
                )}
                {activeTab === "partners" && (
                  <>
                    <FilterBar search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter} placeholder="Partner name or email" options={[["all", "All statuses"], ["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"], ["unlinked", "Unlinked"]]} />
                    <PartnerQueue applications={filteredApplications} busy={actionBusy} onAction={(body) => runAction("/api/admin/partners", body, "Partner application updated.")} />
                  </>
                )}
                {activeTab === "promo-codes" && overview && (
                  <PromoCodeManagement promoCodes={overview.promoCodes ?? []} busy={actionBusy} onCreate={(body) => runAction("/api/admin/promo-codes", body, "Promo code created and activated.", "POST")} onToggle={(body) => runAction("/api/admin/promo-codes", body, "Promo code status updated.")} onDelete={(body) => runAction("/api/admin/promo-codes", body, "Promo code deleted.", "DELETE")} />
                )}
                {activeTab === "disputes" && (
                  <DisputeQueue
                    disputes={(payload.disputes as DisputeQueueItem[] | undefined) ?? []}
                    busy={actionBusy}
                    onAction={(body) => runAction("/api/admin/disputes", body, "Dispute resolved.")}
                    onReply={async (disputeId, message) => {
                      const form = new FormData();
                      form.set("body", message);
                      await apiRequest(`/api/disputes/${disputeId}/messages`, { method: "POST", body: form });
                      setRefresh((value) => value + 1);
                    }}
                  />
                )}
                {activeTab === "partner-support" && (
                  <PartnerSupportInbox
                    messages={(payload.messages as PartnerSupportMessage[] | undefined) ?? []}
                    onReply={async (partnerId, message, attachment) => {
                      const form = new FormData();
                      form.set("partnerId", partnerId);
                      form.set("message", message);
                      if (attachment) form.set("attachment", attachment);
                      await apiRequest("/api/admin/partner-support", { method: "POST", body: form });
                      setRefresh((value) => value + 1);
                    }}
                  />
                )}
                {activeTab === "withdrawals" && (
                  <>
                    <FilterBar search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter} placeholder="Partner, email, or withdrawal ID" options={[["all", "All statuses"], ["pending", "Pending"], ["approved", "Approved"], ["paid", "Paid"], ["rejected", "Rejected"]]} />
                    <WithdrawalQueue withdrawals={filteredWithdrawals} busy={actionBusy} onAction={(body) => runAction("/api/admin/withdrawals", body, "Withdrawal status updated.")} />
                  </>
                )}
                {activeTab === "settings" && (
                  <SettingsPanel
                    broadcasts={(payload.broadcasts as AdminBroadcast[] | undefined) ?? []}
                    busy={actionBusy}
                    onSend={async (body) => {
                      setActionBusy(true);
                      setError("");
                      setNotice("");
                      try {
                        const saved = await apiRequest("/api/admin/broadcast", { method: "POST", body: JSON.stringify(body) });
                        const broadcast = saved.broadcast as AdminBroadcast | undefined;
                        if (broadcast) {
                          setPayload((current) => ({
                            ...current,
                            broadcasts: [
                              broadcast,
                              ...((current.broadcasts as AdminBroadcast[] | undefined) ?? []).filter((item) => item.id !== broadcast.id),
                            ].slice(0, 50),
                          }));
                        }
                        setNotice("Broadcast sent and saved.");
                        setRefresh((value) => value + 1);
                        return true;
                      } catch (sendError) {
                        setError(sendError instanceof Error ? sendError.message : "Could not send broadcast.");
                        return false;
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    onOpenPromoCodes={() => selectTab("promo-codes")}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function SectionIcon({ section }: { section: Section }) {
  const paths: Record<Section, string> = {
    overview: "M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z",
    fleet: "M3 13l2-6h14l2 6v6h-2v-2H5v2H3zM7 7l1-3h8l1 3M6 13h.01M18 13h.01",
    bookings: "M5 4h14v17H5zM8 2v4M16 2v4M8 10h8M8 14h8",
    deposits: "M12 2v20M17 7H9.5a3.5 3.5 0 0 0 0 7H14a3.5 3.5 0 0 1 0 7H6",
    customers: "M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M17 11h6",
    partners: "M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 9h.01M15 9h.01",
    "promo-codes": "M20 13l-7 7-10-10V3h7zM7 7h.01",
    "disputes-support": "M4 5h16v11H8l-4 4zM8 9h8M8 12h5",
    withdrawals: "M12 3v12M7 10l5 5 5-5M4 20h16",
    settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.6 2.8-.2-.1a1.7 1.7 0 0 0-1.9.3l-.1.1h-3.2l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2.1H8l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2.1-1.6-2.8.1-.2a1.7 1.7 0 0 0 0-2l-.1-.1 1.6-2.8.2.1a1.7 1.7 0 0 0 1.9-.3l.1-.1h3.2l.1.2a1.7 1.7 0 0 0 1.5 1l.2-.1h3.2l.1.2a1.7 1.7 0 0 0 1.5 1l.2-.1 1.6 2.8-.1.2a1.7 1.7 0 0 0-.3 1.9",
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[section]} /></svg>;
}

function FilterBar({
  search,
  onSearch,
  status,
  onStatus,
  placeholder,
  options,
}: {
  search: string;
  onSearch: (value: string) => void;
  status: string;
  onStatus: (value: string) => void;
  placeholder: string;
  options: [string, string][];
}) {
  return (
    <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[minmax(0,1fr)_220px] dark:border-slate-800 dark:bg-slate-900">
      <label className="min-w-0 text-xs font-semibold text-slate-600 dark:text-slate-300">
        Search
        <input value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
      </label>
      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
        Status
        <select value={status} onChange={(event) => onStatus(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
          {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
  );
}

function EmptyState({ children }: { children: string }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">{children}</div>;
}

function OverviewFinancials({
  overview,
  onOpenBookings,
}: {
  overview: AdminOverviewData;
  onOpenBookings: (reference: string) => void;
}) {
  const metrics = overview.metrics;
  const summary = overview.financialSummary;
  const bookingStatuses = overview.bookingStatusCounts;
  const bookingTotal = bookingStatuses
    ? Object.values(bookingStatuses).reduce((total, value) => total + value, 0)
    : metrics.completedBookings;
  const cards = [
    { label: "Paid booking value", value: formatKobo(summary?.paidGrossBookingValueKobo ?? metrics.grossBookingValueKobo), accent: "text-slate-950 dark:text-white" },
    { label: "Platform commission", value: formatNaira(summary?.platformCommissionEarned ?? metrics.platformCommissionEarned), accent: "text-emerald-700 dark:text-emerald-300" },
    { label: "Pending partner payouts", value: formatNaira(summary?.pendingPartnerPayouts ?? metrics.pendingPartnerPayouts), accent: "text-amber-700 dark:text-amber-300" },
    { label: "Customers", value: (overview.accountCounts?.customers ?? 0).toLocaleString("en-NG"), accent: "text-slate-950 dark:text-white" },
    { label: "Partners", value: (overview.accountCounts?.partners ?? 0).toLocaleString("en-NG"), accent: "text-slate-950 dark:text-white" },
    { label: "Completed bookings", value: metrics.completedBookings.toLocaleString("en-NG"), accent: "text-slate-950 dark:text-white" },
    { label: "Active vehicles", value: metrics.activeVehicles.toLocaleString("en-NG"), accent: "text-slate-950 dark:text-white" },
    { label: "Refunded booking value", value: formatKobo(summary?.refundedBookingValueKobo ?? 0), accent: "text-rose-700 dark:text-rose-300" },
  ];

  return (
    <div className="space-y-5">
      <section aria-label="Financial and account summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className={`mt-3 break-words text-2xl font-extrabold tracking-tight ${card.accent}`}>{card.value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <FinancialTrendChart months={overview.monthlyFinancials ?? []} />
        <div className="grid gap-5 sm:grid-cols-2">
          <StatusBreakdown
            title="Fleet status"
            rows={[
              ["Verified", overview.vehicleCounts?.verified ?? 0, "bg-emerald-500"],
              ["Pending review", overview.vehicleCounts?.pending ?? 0, "bg-amber-500"],
              ["Rejected", overview.vehicleCounts?.rejected ?? 0, "bg-rose-500"],
            ]}
            total={overview.vehicleCounts?.total ?? overview.totalVehicles ?? 0}
          />
          <StatusBreakdown
            title="Booking status"
            rows={[
              ["Pending", overview.bookingStatusCounts?.pending ?? 0, "bg-amber-500"],
              ["Confirmed", overview.bookingStatusCounts?.confirmed ?? 0, "bg-sky-500"],
              ["In progress", overview.bookingStatusCounts?.inProgress ?? 0, "bg-violet-500"],
              ["Completed", overview.bookingStatusCounts?.completed ?? metrics.completedBookings, "bg-emerald-500"],
              ["Cancelled", overview.bookingStatusCounts?.cancelled ?? 0, "bg-rose-500"],
            ]}
            total={bookingTotal}
          />
        </div>
      </section>

      <FinancialSnapshot summary={summary} metrics={metrics} />
      <RecentActivityTable bookings={overview.recentBookings ?? []} onOpenBooking={onOpenBookings} />

    </div>
  );
}

type MonthlyFinancial = NonNullable<AdminOverviewData["monthlyFinancials"]>[number];
type RecentBooking = NonNullable<AdminOverviewData["recentBookings"]>[number];

function FinancialTrendChart({ months }: { months: MonthlyFinancial[] }) {
  const maxGross = Math.max(0, ...months.map((item) => item.paidGrossKobo));
  const maxCommission = Math.max(0, ...months.map((item) => item.platformCommission));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-bold text-slate-900 dark:text-slate-100">Financial trend</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Paid bookings and commission by booking month</p></div>
        <div className="flex gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-amber-500" />Paid GMV</span><span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-emerald-500" />Commission</span></div>
      </div>
      {months.length === 0 ? (
        <div className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">No monthly booking data available.</div>
      ) : (
        <div role="list" aria-label="Monthly paid booking value and platform commission trends" className="mt-5 space-y-3">
          {months.map((item) => {
            const monthLabel = new Date(`${item.month}-01T00:00:00`).toLocaleDateString("en-NG", { month: "short" });
            const grossWidth = maxGross ? Math.max(item.paidGrossKobo > 0 ? 2 : 0, item.paidGrossKobo / maxGross * 100) : 0;
            const commissionWidth = maxCommission ? Math.max(item.platformCommission > 0 ? 2 : 0, item.platformCommission / maxCommission * 100) : 0;
            return (
              <div key={item.month} role="listitem" className="grid grid-cols-[34px_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
                <span className="row-span-2 text-xs font-semibold text-slate-500 dark:text-slate-400">{monthLabel}</span>
                <span className="sr-only">{monthLabel}: paid booking value {formatKobo(item.paidGrossKobo)}; platform commission {formatNaira(item.platformCommission)}.</span>
                <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-amber-500" style={{ width: `${grossWidth}%` }} /></div>
                <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${commissionWidth}%` }} /></div>
              </div>
            );
          })}
          <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">Each series is scaled independently. Refund totals are shown in the recorded snapshot below.</p>
        </div>
      )}
    </section>
  );
}

function StatusBreakdown({
  title,
  rows,
  total,
}: {
  title: string;
  rows: [string, number, string][];
  total: number;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-slate-900 dark:text-slate-100">{title}</h2><span className="text-xs text-slate-500 dark:text-slate-400">{total.toLocaleString("en-NG")} total</span></div>
      <ul aria-label={`${title} breakdown`} className="mt-5 space-y-3">
        {rows.map(([label, value, color]) => (
          <li key={label}>
            <div className="mb-1 flex justify-between gap-2 text-xs"><span className="text-slate-600 dark:text-slate-300">{label}</span><strong className="text-slate-900 dark:text-slate-100">{value.toLocaleString("en-NG")}</strong></div>
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${color}`} style={{ width: `${total ? value / total * 100 : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FinancialSnapshot({
  summary,
  metrics,
}: {
  summary: AdminOverviewData["financialSummary"];
  metrics: AdminOverviewData["metrics"];
}) {
  const values = [
    ["Paid booking value", summary?.paidGrossBookingValueKobo ?? metrics.grossBookingValueKobo, "bg-amber-500"],
    ["Platform commission", Math.round((summary?.platformCommissionEarned ?? metrics.platformCommissionEarned) * 100), "bg-emerald-500"],
    ["Partner net", Math.round((summary?.partnerNetAmount ?? 0) * 100), "bg-sky-500"],
    ["Pending payouts", Math.round((summary?.pendingPartnerPayouts ?? metrics.pendingPartnerPayouts) * 100), "bg-violet-500"],
    ["Refunded booking value", summary?.refundedBookingValueKobo ?? 0, "bg-rose-500"],
  ] as const;
  const maxValue = Math.max(0, ...values.map(([, value]) => value));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="font-bold text-slate-900 dark:text-slate-100">Recorded financial snapshot</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Values reflect available booking and wallet records; no expense estimate is included.</p></div><span className="text-[11px] text-slate-500 dark:text-slate-400">NGN equivalent</span></div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {values.map(([label, value, color]) => (
          <div key={label} className="min-w-0">
            <div className="flex justify-between gap-2 text-[11px]"><span className="truncate text-slate-600 dark:text-slate-300">{label}</span><strong className="shrink-0 text-slate-900 dark:text-slate-100">{formatKobo(value)}</strong></div>
            <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${color}`} style={{ width: `${maxValue ? value / maxValue * 100 : 0}%` }} /></div>
          </div>
        ))}
      </div>
    </section>
  );
}

function RecentActivityTable({
  bookings,
  onOpenBooking,
}: {
  bookings: RecentBooking[];
  onOpenBooking: (reference: string) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 py-4">
        <div><h2 className="font-bold text-slate-900 dark:text-slate-100">Recent activity</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Latest booking transactions</p></div>
        <span className="text-xs text-slate-500 dark:text-slate-400">{bookings.length} recent records</span>
      </div>
      {bookings.length === 0 ? <div className="px-5 pb-5"><EmptyState>No recent booking activity is available.</EmptyState></div> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400"><tr><th className="px-5 py-3">Booking</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Date</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Payment</th><th className="px-5 py-3"> </th></tr></thead>
            <tbody>{bookings.slice(0, 8).map((booking) => (
              <tr key={booking.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{booking.bookingReference}</td>
                <td className="px-5 py-3 text-slate-700 dark:text-slate-300">{booking.customerName}</td>
                <td className="px-5 py-3 text-slate-600 dark:text-slate-400">{new Date(booking.createdAt).toLocaleDateString()}</td>
                <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{formatKobo(booking.totalKobo)}</td>
                <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${statusClass(booking.status)}`}>{booking.status.replaceAll("_", " ")}</span></td>
                <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${statusClass(booking.paymentStatus)}`}>{booking.paymentStatus}</span></td>
                <td className="px-5 py-3"><button type="button" onClick={() => onOpenBooking(booking.bookingReference)} className="text-xs font-bold text-amber-700 hover:underline dark:text-amber-300">View</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function BookingsDirectory({ bookings }: { bookings: RecentBooking[] }) {
  if (!bookings.length) return <EmptyState>No bookings match this filter.</EmptyState>;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="px-5 py-4"><h2 className="font-bold text-slate-900 dark:text-slate-100">Recent bookings</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Latest {bookings.length} records returned by the admin overview.</p></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400"><tr><th className="px-5 py-3">Booking</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Created</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Booking status</th><th className="px-5 py-3">Payment status</th></tr></thead>
          <tbody>{bookings.map((booking) => (
            <tr key={booking.id} className="border-t border-slate-100 dark:border-slate-800">
              <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{booking.bookingReference}</td>
              <td className="px-5 py-3 text-slate-700 dark:text-slate-300">{booking.customerName}</td>
              <td className="px-5 py-3 text-slate-600 dark:text-slate-400">{new Date(booking.createdAt).toLocaleString()}</td>
              <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{formatKobo(booking.totalKobo)}</td>
              <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${statusClass(booking.status)}`}>{booking.status.replaceAll("_", " ")}</span></td>
              <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${statusClass(booking.paymentStatus)}`}>{booking.paymentStatus}</span></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function VehicleInventory({
  vehicles,
  counts,
  busy,
  search,
  onSearch,
  statusFilter,
  onStatus,
  onAction,
}: {
  vehicles: NonNullable<AdminOverviewData["vehicles"]>;
  counts: AdminOverviewData["vehicleCounts"];
  busy: boolean;
  search: string;
  onSearch: (value: string) => void;
  statusFilter: string;
  onStatus: (value: string) => void;
  onAction: (body: Record<string, unknown>, method: "PATCH" | "DELETE", message: string) => Promise<void>;
}) {
  const filteredVehicles = vehicles.filter((vehicle) => {
    const matchesSearch = `${vehicle.name} ${vehicle.plate_number} ${vehicle.category} ${vehicle.partner?.company_name ?? ""} ${vehicle.partner?.email ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
    const status = vehicle.is_suspended ? "suspended" : vehicle.is_available ? "available" : "unavailable";
    const matchesStatus = statusFilter === "all"
      || status === statusFilter
      || (statusFilter === "pending" && !vehicle.is_verified);
    return matchesSearch && matchesStatus;
  });
  return (
    <>
    <FilterBar search={search} onSearch={onSearch} status={statusFilter} onStatus={onStatus} placeholder="Vehicle, plate, partner, or category" options={[["all", "All statuses"], ["available", "Available"], ["unavailable", "Unavailable"], ["suspended", "Suspended"], ["pending", "Pending verification"]]} />
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Fleet inventory</h2>
          <p className="mt-1 text-sm text-slate-700">
            {counts?.total ?? vehicles.length} total · {counts?.verified ?? 0} verified · {counts?.pending ?? 0} pending · {counts?.rejected ?? 0} rejected
          </p>
        </div>
      </div>
      {filteredVehicles.length === 0 ? (
        <EmptyState>No vehicles are currently listed.</EmptyState>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-700">
                <th className="p-3">Vehicle</th>
                <th className="p-3">Partner</th>
                <th className="p-3">Daily rate</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredVehicles.map((vehicle) => (
                <tr key={vehicle.id} className="border-b border-slate-100 align-top">
                  <td className="p-3">
                    <strong className="block text-slate-900">{vehicle.name}</strong>
                    <span className="text-xs text-slate-700">{vehicle.plate_number} · {vehicle.category.replaceAll("_", " ")}</span>
                  </td>
                  <td className="p-3 text-slate-800">{vehicle.partner?.company_name ?? vehicle.partner?.email ?? "Unlinked partner"}</td>
                  <td className="p-3 text-slate-900">{formatKobo(vehicle.daily_rate_kobo)}</td>
                  <td className="p-3 text-slate-800">
                    {vehicle.is_suspended ? "Suspended" : vehicle.is_available ? "Available" : "Unavailable"}
                    {!vehicle.is_verified && <span className="block text-xs text-amber-800">Unverified</span>}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAction(
                          { vehicleId: vehicle.id, action: vehicle.is_suspended ? "unsuspend" : "suspend" },
                          "PATCH",
                          vehicle.is_suspended ? "Vehicle unsuspended." : "Vehicle suspended.",
                        )}
                        className="rounded-lg border border-amber-300 px-2.5 py-1.5 text-xs font-bold text-amber-900 disabled:opacity-50"
                      >
                        {vehicle.is_suspended ? "Unsuspend" : "Suspend"}
                      </button>
                      <button
                        type="button"
                        disabled={busy || vehicle.is_suspended || !vehicle.is_verified}
                        onClick={() => void onAction(
                          { vehicleId: vehicle.id, action: vehicle.is_available ? "mark_unavailable" : "mark_available" },
                          "PATCH",
                          vehicle.is_available ? "Vehicle marked unavailable." : "Vehicle marked available.",
                        )}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-800 disabled:opacity-50"
                      >
                        {vehicle.is_available ? "Mark unavailable" : "Mark available"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Remove ${vehicle.name} from the active fleet? Vehicles with booking history will be archived so past bookings remain intact; vehicles without booking history will be permanently deleted.`)) {
                            void onAction({ vehicleId: vehicle.id }, "DELETE", "Vehicle permanently deleted.");
                          }
                        }}
                        className="rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-bold text-rose-800 disabled:opacity-50"
                      >
                        Remove from fleet
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-700 dark:text-slate-400">Showing {filteredVehicles.length} of {counts?.total ?? vehicles.length} vehicles.</p>
        </div>
      )}
    </section>
    </>
  );
}

function PartnerSupportInbox({
  messages,
  onReply,
}: {
  messages: PartnerSupportMessage[];
  onReply: (partnerId: string, message: string, attachment: File | null) => Promise<void>;
}) {
  const [partnerId, setPartnerId] = useState("");
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const threads = useMemo(() => {
    const grouped = new Map<string, PartnerSupportMessage[]>();
    for (const item of messages) {
      grouped.set(item.partner_id, [...(grouped.get(item.partner_id) ?? []), item]);
    }
    return [...grouped.entries()];
  }, [messages]);
  const selectedThread = threads.find(([id]) => id === partnerId);
  const activePartnerId = selectedThread?.[0] ?? threads[0]?.[0] ?? "";
  const activeMessages = selectedThread?.[1] ?? threads[0]?.[1] ?? [];
  const activePartner = activeMessages[0]?.partner;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activePartnerId || !message.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onReply(activePartnerId, message.trim(), attachment);
      setMessage("");
      setAttachment(null);
    } catch (replyError) {
      setError(replyError instanceof Error ? replyError.message : "Could not send reply.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-bold text-slate-900">Partner conversations</h2>
        <div className="mt-3 space-y-2">
          {threads.length === 0 ? <EmptyState>No partner support messages.</EmptyState> : threads.map(([id, thread]) => (
            <button key={id} type="button" onClick={() => setPartnerId(id)} className={`w-full rounded-xl border p-3 text-left ${activePartnerId === id ? "border-slate-900 bg-slate-50" : "border-slate-200"}`}>
              <strong className="block text-sm text-slate-900">{thread[0].partner?.business_name ?? thread[0].partner?.email ?? "Partner"}</strong>
              <span className="mt-1 block truncate text-xs text-slate-700">{thread[thread.length - 1].message}</span>
            </button>
          ))}
        </div>
      </aside>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-bold text-slate-900">{activePartner?.business_name ?? activePartner?.email ?? "Support inbox"}</h2>
        {activeMessages.map((item) => (
          <article key={item.id} className="mt-3 rounded-xl bg-slate-50 p-4">
            <div className="flex justify-between gap-3 text-xs">
              <strong className="text-slate-900">{item.sender_role === "admin" ? "Admin" : "Partner"}</strong>
              <time className="text-slate-700">{new Date(item.created_at).toLocaleString()}</time>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{item.message}</p>
            {item.attachmentUrl && <a className="mt-2 inline-flex text-sm font-bold text-amber-800 underline" href={item.attachmentUrl} target="_blank" rel="noreferrer">View {item.attachment_name ?? "attachment"}</a>}
          </article>
        ))}
        {activePartnerId ? (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <textarea required value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} rows={4} className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900" placeholder="Reply to this partner…" />
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} className="block w-full text-xs text-slate-800" />
            {error && <p role="alert" className="text-sm font-semibold text-rose-800">{error}</p>}
            <button type="submit" disabled={busy || !message.trim()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Sending…" : "Send reply"}</button>
          </form>
        ) : <p className="mt-4 text-sm text-slate-700">Partner messages will appear here.</p>}
      </div>
    </section>
  );
}

function PromoCodeManagement({
  promoCodes,
  busy,
  onCreate,
  onToggle,
  onDelete,
}: {
  promoCodes: PromoCodeRow[];
  busy: boolean;
  onCreate: (body: Record<string, unknown>) => Promise<void>;
  onToggle: (body: Record<string, unknown>) => Promise<void>;
  onDelete: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed_ngn">("percentage");
  const [discountValue, setDiscountValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Promo Codes</h2>
        <p className="mt-1 text-sm text-slate-600">Create discount codes and activate or deactivate existing offers.</p>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-xs font-semibold text-slate-700">
          Code
          <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={32} placeholder="WELCOME10" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Discount type
          <select value={discountType} onChange={(event) => setDiscountType(event.target.value as "percentage" | "fixed_ngn")} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
            <option value="percentage">Percentage</option>
            <option value="fixed_ngn">Fixed amount (₦)</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Discount value {discountType === "percentage" ? "(%)" : "(₦)"}
          <input type="number" min="0.01" max={discountType === "percentage" ? 100 : undefined} step="0.01" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Maximum uses
          <input type="number" min="1" step="1" value={maxUses} onChange={(event) => setMaxUses(event.target.value)} placeholder="Unlimited" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Expires on
          <input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
      </div>
      <button
        disabled={busy || !code.trim() || Number(discountValue) <= 0 || (maxUses !== "" && Number(maxUses) < 1)}
        onClick={() => void onCreate({
          code: code.trim(),
          discountType,
          discountValue: Number(discountValue),
          maxUses: maxUses === "" ? null : Number(maxUses),
          expiresAt: expiresAt || null,
        })}
        className="mt-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
      >
        Create promo code
      </button>

      <div className="mt-5 space-y-2">
        {promoCodes.length === 0 ? <EmptyState>No promo codes have been created.</EmptyState> : promoCodes.map((promo) => (
          <div key={promo.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
            <div className="min-w-0">
              <p className="break-all font-bold text-slate-900">{promo.code}</p>
              <p className="mt-1 text-xs text-slate-600">
                {promo.discount_type === "percentage" ? `${promo.discount_value}% off` : `${formatNaira(promo.discount_value)} off`}
                {promo.max_uses !== null ? ` · ${promo.used_count}/${promo.max_uses} uses` : " · Unlimited uses"}
                {promo.expires_at ? ` · Expires ${new Date(promo.expires_at).toLocaleDateString()}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${promo.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                {promo.is_active ? "Active" : "Inactive"}
              </span>
              <button
                disabled={busy}
                onClick={() => void onToggle({ promoCodeId: promo.id, isActive: !promo.is_active })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 disabled:opacity-50"
              >
                {promo.is_active ? "Deactivate" : "Activate"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDelete({ promoCodeId: promo.id })}
                className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SettingsPanel({
  broadcasts,
  busy,
  onSend,
  onOpenPromoCodes,
}: {
  broadcasts: AdminBroadcast[];
  busy: boolean;
  onSend: (body: Record<string, unknown>) => Promise<boolean>;
  onOpenPromoCodes: () => void;
}) {
  const [audience, setAudience] = useState<"customers" | "partners" | "all">("all");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    const sent = await onSend({
      audience,
      subject: subject.trim(),
      message: message.trim(),
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    });
    if (sent) {
      setSubject("");
      setMessage("");
      setExpiresAt("");
    }
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.8fr)]">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Admin controls</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Send an operational update to active customer and partner accounts.</p>
        </div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Audience
            <select value={audience} onChange={(event) => setAudience(event.target.value as typeof audience)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
              <option value="all">All customers and partners</option>
              <option value="customers">Customers</option>
              <option value="partners">Partners</option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Expires (optional)
            <input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          </label>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Subject
            <input required value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={180} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          </label>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Message
            <textarea required value={message} onChange={(event) => setMessage(event.target.value)} maxLength={5000} rows={5} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          </label>
          <button type="submit" disabled={busy || !subject.trim() || !message.trim()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950">
            {busy ? "Sending…" : "Send and save broadcast"}
          </button>
        </form>
      </section>
      <div className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="font-bold text-slate-900 dark:text-slate-100">Promo codes</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Create offers and manage their active status.</p></div>
            <button type="button" onClick={onOpenPromoCodes} className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:text-slate-100">Manage</button>
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-bold text-slate-900 dark:text-slate-100">Platform configuration</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">Vehicle categories and operational limits are defined by the current platform configuration. No settings write endpoint is available, so this panel does not expose unsaved or non-persistent controls.</p>
        </section>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">Broadcast history</h2>
        {broadcasts.length === 0 ? <div className="mt-4"><EmptyState>No broadcasts have been sent.</EmptyState></div> : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400"><tr><th className="px-4 py-3">Subject</th><th className="px-4 py-3">Audience</th><th className="px-4 py-3">Recipients</th><th className="px-4 py-3">Sent</th><th className="px-4 py-3">Expires</th></tr></thead>
              <tbody>{broadcasts.map((broadcast) => (
                <tr key={broadcast.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{broadcast.subject}</td>
                  <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-300">{broadcast.audience}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{broadcast.recipient_count.toLocaleString("en-NG")}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{new Date(broadcast.created_at).toLocaleString()}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{broadcast.expires_at ? new Date(broadcast.expires_at).toLocaleString() : "Never"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function DepositReleaseQueue({
  deposits,
  busy,
  onRelease,
}: {
  deposits: DepositCandidate[];
  busy: boolean;
  onRelease: (body: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Caution Deposit Releases</h2>
        <p className="mt-1 text-sm text-slate-600">Completed bookings with held deposits and no open disputes.</p>
      </div>
      <div className="mt-4 space-y-2">
        {deposits.length === 0 ? <EmptyState>No completed booking deposits are ready to release.</EmptyState> : deposits.map((booking) => (
          <article key={booking.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
            <div className="min-w-0">
              <p className="break-all font-bold text-slate-900">{booking.booking_reference} · {booking.customer_name}</p>
              <p className="mt-1 text-xs text-slate-600">
                {booking.vehicle ? `${booking.vehicle.name} (${booking.vehicle.plate_number}) · ` : ""}
                Deposit: {formatNaira(Number(booking.vehicle?.caution_deposit ?? 0))} · Completed through {new Date(booking.end_date).toLocaleDateString()}
              </p>
            </div>
            <button
              disabled={busy}
              onClick={() => void onRelease({ bookingId: booking.id })}
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              Release Caution Deposit
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

function PartnerQueue({
  applications,
  busy,
  onAction,
}: {
  applications: PartnerApplication[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  if (!applications.length) return <EmptyState>No pending partner applications.</EmptyState>;
  return applications.map((application) => (
    <PartnerApplicationCard key={application.profile?.id ?? application.fleetPartner?.id} application={application} busy={busy} onAction={onAction} />
  ));
}

function CustomerKycQueue({
  applicants,
  busy,
  onAction,
  onVerify,
  verificationResults,
}: {
  applicants: CustomerKycApplicant[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
  onVerify: (body: Record<string, unknown>) => Promise<void>;
  verificationResults: Record<string, AutomatedKycResult>;
}) {
  if (!applicants.length) return <EmptyState>No customer driver&apos;s licenses are waiting for review.</EmptyState>;

  return applicants.map(({ profile, documentUrl }) => (
    <CustomerKycCard
      key={profile.id}
      profile={profile}
      documentUrl={documentUrl}
      busy={busy}
      onAction={onAction}
      onVerify={onVerify}
      verificationResult={verificationResults[profile.id]}
    />
  ));
}

function CustomerKycCard({
  profile,
  documentUrl,
  busy,
  onAction,
  onVerify,
  verificationResult,
}: {
  profile: CustomerKycApplicant["profile"];
  documentUrl: string | null;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
  onVerify: (body: Record<string, unknown>) => Promise<void>;
  verificationResult?: AutomatedKycResult;
}) {
  const [reason, setReason] = useState("");
  const [documentType, setDocumentType] = useState<"nin" | "drivers_license">("drivers_license");
  const [documentNumber, setDocumentNumber] = useState("");

  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-all text-lg font-bold text-slate-900">{profile.email ?? "Customer account"}</h2>
          <p className="mt-1 break-all font-mono text-xs text-slate-500">{profile.id}</p>
          <p className="mt-2 text-sm text-slate-600">
            Uploaded {new Date(profile.created_at).toLocaleDateString()} · account role remains <strong>user</strong>
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass(profile.verification_status)}`}>
          {profile.verification_status}
        </span>
      </div>

      {documentUrl ? (
        <a href={documentUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex break-all font-semibold text-amber-700 underline">
          View driver&apos;s license
        </a>
      ) : (
        <p className="mt-4 text-sm text-rose-700">The document is recorded, but a secure preview could not be generated.</p>
      )}

      {profile.rejection_reason && <p className="mt-3 text-sm text-rose-700">Previous review: {profile.rejection_reason}</p>}

      <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h3 className="text-sm font-bold text-slate-900">Automated identity check</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">Enter the number shown on the uploaded document. It is sent to the configured provider for this check and is not stored by DriveHub.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[190px_1fr_auto] sm:items-end">
          <label className="text-xs font-semibold text-slate-700">
            Document type
            <select value={documentType} onChange={(event) => setDocumentType(event.target.value as "nin" | "drivers_license")} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
              <option value="drivers_license">Driver&apos;s license</option>
              <option value="nin">NIN</option>
            </select>
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-700">
            Document number
            <input value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} autoComplete="off" maxLength={80} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" />
          </label>
          <button
            disabled={busy || documentNumber.trim().length < 4}
            onClick={() => {
              void onVerify({ profileId: profile.id, documentType, documentNumber: documentNumber.trim() });
              setDocumentNumber("");
            }}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
          >
            Run Automated NIN/License Check
          </button>
        </div>
        {verificationResult && (
          <p className={`mt-3 text-sm ${verificationResult.verified ? "text-emerald-700" : "text-amber-800"}`} role="status">
            {verificationResult.message} ({verificationResult.mode.replaceAll("_", " ")})
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <button
          disabled={busy}
          onClick={() => void onAction({ profileId: profile.id, action: "approve" })}
          className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
        >
          Approve license
        </button>
        <label className="min-w-[220px] flex-1 text-xs font-semibold text-slate-700">
          Rejection reason
          <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
        <button
          disabled={busy || reason.trim().length < 5}
          onClick={() => void onAction({ profileId: profile.id, action: "reject", rejectionReason: reason })}
          className="rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50"
        >
          Reject
        </button>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">This review only updates the customer&apos;s verification status; it never grants partner access.</p>
    </article>
  );
}

function PartnerApplicationCard({
  application,
  busy,
  onAction,
}: {
  application: PartnerApplication;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [companyName, setCompanyName] = useState(application.fleetPartner?.company_name ?? application.profile?.business_name ?? "");
  const [contactName, setContactName] = useState(application.fleetPartner?.contact_name ?? "");
  const [phone, setPhone] = useState(application.fleetPartner?.phone ?? "");
  const [city, setCity] = useState(application.fleetPartner?.city ?? "Akure");
  const profileId = application.profile?.id;
  const submittedAt = application.fleetPartner?.created_at ?? application.profile?.created_at;

  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-lg font-bold text-slate-900">{application.fleetPartner?.company_name ?? application.profile?.business_name ?? "Partner application"}</h2>
          <p className="mt-1 break-all text-sm text-slate-600">{application.profile?.email ?? application.fleetPartner?.email ?? "No matching account email"}</p>
          <p className="mt-1 text-xs text-slate-500">Submitted {submittedAt ? new Date(submittedAt).toLocaleDateString() : "date unavailable"}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass(application.profile?.verification_status ?? "pending")}`}>
          {application.profile?.verification_status ?? "unlinked"}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Info label="Contact" value={application.fleetPartner?.contact_name ?? "Not provided"} />
        <Info label="Phone" value={application.fleetPartner?.phone ?? "Not provided"} />
        <Info label="Operating city" value={application.fleetPartner?.city ?? "Not provided"} />
      </div>
      {application.profile?.rejection_reason && <p className="mt-3 text-sm text-rose-700">Previous note: {application.profile.rejection_reason}</p>}
      {application.kycSignedUrl ? (
        <a href={application.kycSignedUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex break-all font-semibold text-amber-700 underline">Open KYC document</a>
      ) : application.profile?.kyc_doc_url ? (
        <p className="mt-4 text-sm text-amber-800">KYC document is recorded, but a signed preview could not be generated.</p>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No KYC document on file.</p>
      )}

      {profileId ? (
        <>
          {!application.fleetPartner && (
            <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Company name<input value={companyName} onChange={(event) => setCompanyName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
              <label className="text-xs font-semibold text-slate-700">Contact name<input value={contactName} onChange={(event) => setContactName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
              <label className="text-xs font-semibold text-slate-700">Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
              <label className="text-xs font-semibold text-slate-700">City<select value={city} onChange={(event) => setCity(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"><option>Akure</option><option>Ondo City</option></select></label>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-end gap-3">
            <button
              disabled={busy}
              onClick={() => void onAction({ action: "approve", profileId, companyName, contactName, phone, city })}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              Approve partner
            </button>
            <label className="min-w-[220px] flex-1 text-xs font-semibold text-slate-700">
              Required rejection reason
              <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
            </label>
            <button
              disabled={busy || reason.trim().length < 5}
              onClick={() => void onAction({ action: "reject", profileId, rejectionReason: reason })}
              className="rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </>
      ) : (
        <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">This application has no matching user profile. Link a profile before approving it.</p>
      )}
    </article>
  );
}

function VehicleQueue({
  vehicles,
  busy,
  onAction,
}: {
  vehicles: VehicleQueueItem[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  if (!vehicles.length) return <EmptyState>No vehicles are waiting for verification.</EmptyState>;
  return vehicles.map((vehicle) => (
    <VehicleCard key={vehicle.id} vehicle={vehicle} busy={busy} onAction={onAction} />
  ));
}

function VehicleCard({
  vehicle,
  busy,
  onAction,
}: {
  vehicle: VehicleQueueItem;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-bold text-slate-900">{vehicle.name}</h2><p className="mt-1 break-all text-sm text-slate-600">{vehicle.plate_number}</p></div>
        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">Pending verification</span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Category" value={vehicle.category.replaceAll("_", " ")} />
        <Info label="Transmission" value={vehicle.transmission ?? "Not specified"} />
        <Info label="Location" value={vehicle.location ?? vehicle.home_zone.replaceAll("_", " ")} />
        <Info label="Partner ID" value={vehicle.partner_id} />
        <Info label="Daily rate" value={formatKobo(vehicle.daily_rate_kobo)} />
        <Info label="Chauffeur rate" value={formatNaira(vehicle.chauffeur_daily_rate)} />
        <Info label="Caution deposit" value={formatNaira(vehicle.caution_deposit)} />
        <Info label="Allowed services" value={vehicle.allowed_tiers.map((tier) => tier.replaceAll("_", " ")).join(", ")} />
      </div>
      {vehicle.rejection_reason && <p className="mt-3 text-sm text-rose-700">Previous rejection: {vehicle.rejection_reason}</p>}
      {vehicle.imageUrls.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-3">
          {vehicle.imageUrls.map((url, index) => (
            <a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" aria-label={`Open vehicle photo ${index + 1}`} className="flex h-24 w-32 items-end rounded-xl bg-slate-200 bg-cover bg-center p-2 text-xs font-bold text-white shadow-inner" style={{ backgroundImage: `linear-gradient(0deg,rgba(15,23,42,.65),transparent 60%),url("${url}")` }}>
              Photo {index + 1}
            </a>
          ))}
        </div>
      ) : <p className="mt-4 text-sm text-slate-500">No photos provided.</p>}
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <button disabled={busy} onClick={() => void onAction({ action: "approve", vehicleId: vehicle.id })} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Approve vehicle</button>
        <label className="min-w-[220px] flex-1 text-xs font-semibold text-slate-700">Required rejection reason<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
        <button disabled={busy || reason.trim().length < 5} onClick={() => void onAction({ action: "reject", vehicleId: vehicle.id, rejectionReason: reason })} className="rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50">Reject</button>
      </div>
    </article>
  );
}

function UserDirectory({
  profiles,
  busy,
  onAction,
}: {
  profiles: DirectoryProfile[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  if (!profiles.length) return <EmptyState>No matching accounts.</EmptyState>;
  return profiles.map((profile) => (
    <article key={profile.id} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="break-all font-bold text-slate-900">{profile.email ?? "No email address"}</p>
        <p className="mt-1 break-all font-mono text-xs text-slate-500">{profile.id}</p>
        {profile.business_name && <p className="mt-1 text-sm text-slate-700">{profile.business_name}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass(profile.role)}`}>{profile.role}</span>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass(profile.verification_status)}`}>{profile.verification_status}</span>
          {profile.is_suspended && <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass("suspended")}`}>Suspended</span>}
        </div>
      </div>
      <button disabled={busy || profile.role === "admin"} onClick={() => void onAction({ profileId: profile.id, isSuspended: !profile.is_suspended })} className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 ${profile.is_suspended ? "border border-emerald-300 text-emerald-700" : "border border-rose-300 text-rose-700"}`}>
        {profile.role === "admin" ? "Admin account" : profile.is_suspended ? "Restore account" : "Suspend account"}
      </button>
    </article>
  ));
}

function DisputeQueue({
  disputes,
  busy,
  onAction,
  onReply,
}: {
  disputes: DisputeQueueItem[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
  onReply: (disputeId: string, message: string) => Promise<void>;
}) {
  if (!disputes.length) return <EmptyState>No disputes have been opened.</EmptyState>;
  return disputes.map((dispute) => (
    <DisputeCard key={dispute.id} dispute={dispute} busy={busy} onAction={onAction} onReply={onReply} />
  ));
}

function DisputeCard({
  dispute,
  busy,
  onAction,
  onReply,
}: {
  dispute: DisputeQueueItem;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
  onReply: (disputeId: string, message: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [reply, setReply] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState("");
  const isResolved = dispute.status === "resolved_refund" || dispute.status === "resolved_release";

  async function submitReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = reply.trim();
    if (!message) return;
    setReplyBusy(true);
    setReplyError("");
    try {
      await onReply(dispute.id, message);
      setReply("");
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : "Could not send the admin reply.");
    } finally {
      setReplyBusy(false);
    }
  }
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900">{dispute.booking?.booking_reference ?? "Booking details unavailable"}</h2>
          <p className="mt-1 break-all text-xs text-slate-500">Dispute ID: {dispute.id}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass(dispute.status)}`}>{dispute.status.replaceAll("_", " ")}</span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Info label="Customer" value={`${dispute.booking?.customer_name ?? "Unknown"} · ${dispute.booking?.customer_email ?? "—"}`} />
        <Info label="Opened by" value={dispute.openedBy?.email ?? dispute.opened_by} />
        <Info label="Other party" value={dispute.againstUser?.email ?? dispute.against_user_id} />
        <Info label="Booking total" value={dispute.booking ? formatKobo(dispute.booking.total_kobo) : "—"} />
        <Info label="Platform commission" value={dispute.booking ? formatNaira(dispute.booking.commission_amount) : "—"} />
        <Info label="Partner net" value={dispute.booking ? formatNaira(dispute.booking.partner_net_amount) : "—"} />
        <Info label="Payment status" value={dispute.booking?.payment_status ?? "—"} />
        <Info label="Opened" value={new Date(dispute.created_at).toLocaleString()} />
      </div>
      <div className="mt-4 rounded-xl bg-slate-50 p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Customer issue</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{dispute.reason}</p>
      </div>
      <div className="mt-4 space-y-3">
        <h3 className="font-bold text-slate-900">Conversation ({dispute.messages.length})</h3>
        {dispute.messages.map((message) => (
          <div key={message.id} className="rounded-xl border border-slate-100 p-3">
            <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{message.message}</p>
            {message.evidenceSignedUrl && <a href={message.evidenceSignedUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-semibold text-amber-700 underline">View evidence</a>}
            <p className="mt-2 break-all text-xs text-slate-500">{message.sender_role === "admin" ? "Admin" : message.sender_role === "partner" ? "Partner" : "Customer"} ? {new Date(message.created_at).toLocaleString()}</p>
          </div>
        ))}
      </div>
      <form onSubmit={(event) => void submitReply(event)} className="mt-4 space-y-2 rounded-xl border border-slate-200 p-4">
        <label className="block text-sm font-semibold text-slate-800">
          Reply to customer
          <textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={3} maxLength={2000} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="Write a direct reply about this booking or dispute" />
        </label>
        {replyError && <p role="alert" className="text-sm font-semibold text-rose-700">{replyError}</p>}
        <button type="submit" disabled={busy || replyBusy || !reply.trim()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
          {replyBusy ? "Sending…" : "Send admin reply"}
        </button>
      </form>
      {dispute.resolution_note && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Resolution: {dispute.resolution_note}</p>}
      {!isResolved && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <label className="block text-sm font-semibold text-slate-800">
            Resolution note
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={1000} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-amber-500" placeholder="Document the decision and supporting details" />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={busy || note.trim().length < 5} onClick={() => void onAction({ disputeId: dispute.id, resolution: "resolved_refund", resolutionNote: note })} className="rounded-xl border border-amber-300 px-4 py-2.5 text-sm font-bold text-amber-800 disabled:opacity-50">Refund user</button>
            <button disabled={busy || note.trim().length < 5} onClick={() => void onAction({ disputeId: dispute.id, resolution: "resolved_release", resolutionNote: note })} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Release funds to partner</button>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">Refund requests are sent to Paystack. Partner releases move the booking&apos;s net amount after platform commission from pending to available wallet balance.</p>
        </div>
      )}
    </article>
  );
}

function WithdrawalQueue({
  withdrawals,
  busy,
  onAction,
}: {
  withdrawals: WithdrawalQueueItem[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  if (!withdrawals.length) return <EmptyState>No withdrawal requests have been submitted.</EmptyState>;
  return withdrawals.map((withdrawal) => (
    <WithdrawalCard key={withdrawal.id} withdrawal={withdrawal} busy={busy} onAction={onAction} />
  ));
}

function WithdrawalCard({
  withdrawal,
  busy,
  onAction,
}: {
  withdrawal: WithdrawalQueueItem;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [note, setNote] = useState(withdrawal.admin_note ?? "");
  const [transferReference, setTransferReference] = useState(withdrawal.paystack_transfer_ref ?? "");
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">{formatNaira(withdrawal.amount)}</h2>
          <p className="mt-1 break-all text-sm text-slate-600">{withdrawal.partner?.business_name ?? withdrawal.partner?.email ?? withdrawal.partner_id}</p>
          <p className="mt-1 break-all text-xs text-slate-500">Request {withdrawal.id} · {new Date(withdrawal.created_at).toLocaleString()}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${statusClass(withdrawal.status)}`}>{withdrawal.status}</span>
      </div>
      {withdrawal.admin_note && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Admin note: {withdrawal.admin_note}</p>}
      {withdrawal.paystack_transfer_ref && <p className="break-all text-sm text-slate-600">Transfer reference: {withdrawal.paystack_transfer_ref}</p>}
      {(withdrawal.status === "pending" || withdrawal.status === "approved") && (
        <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">Admin note / rejection reason<input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" /></label>
          {withdrawal.status === "approved" && <label className="text-xs font-semibold text-slate-700">Transfer reference<input value={transferReference} onChange={(event) => setTransferReference(event.target.value)} maxLength={150} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" /></label>}
          <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
            {withdrawal.status === "pending" && <button disabled={busy} onClick={() => void onAction({ withdrawalId: withdrawal.id, status: "approved", adminNote: note })} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Approve</button>}
            {withdrawal.status === "approved" && <button disabled={busy} onClick={() => void onAction({ withdrawalId: withdrawal.id, status: "paid", transferReference, adminNote: note })} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Mark paid</button>}
            <button disabled={busy || note.trim().length < 5} onClick={() => void onAction({ withdrawalId: withdrawal.id, status: "rejected", adminNote: note })} className="rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50">Reject</button>
          </div>
        </div>
      )}
    </article>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 break-words text-sm font-medium text-slate-800">{value}</p></div>;
}
