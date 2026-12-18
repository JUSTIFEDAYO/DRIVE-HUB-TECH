"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createAuthBrowserClient } from "@/app/(auth)/login/auth-client";
import type {
  DisputeMessageRow,
  DisputeRow,
  FleetPartnerRow,
  ProfileRole,
  PromoCodeRow,
  VehicleRow,
  WithdrawalRow,
} from "@/types/database";

type Tab = "overview" | "partners" | "customer-kyc" | "vehicles" | "users" | "partner-accounts" | "disputes" | "withdrawals" | "partner-support";
type AdminOverviewData = {
  metrics: {
    grossBookingValueKobo: number;
    platformCommissionEarned: number;
    pendingPartnerPayouts: number;
    completedBookings: number;
    activeVehicles: number;
  };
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

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview & Financials" },
  { id: "partners", label: "Partner verification" },
  { id: "customer-kyc", label: "Driver license KYC" },
  { id: "vehicles", label: "Vehicle verification" },
  { id: "users", label: "Customers" },
  { id: "partner-accounts", label: "Partners" },
  { id: "disputes", label: "Disputes" },
  { id: "withdrawals", label: "Withdrawals" },
  { id: "partner-support", label: "Partner support" },
];

function formatKobo(amount: number) {
  return `₦${(amount / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
}

function tabCount(tab: Tab, overview: AdminOverviewData | null): number | null {
  if (!overview) return null;
  if (tab === "users") return overview.accountCounts.customers;
  if (tab === "partner-accounts") return overview.accountCounts.partners;
  if (tab === "customer-kyc") return overview.pendingCounts.customerKyc;
  if (tab === "partners" || tab === "vehicles" || tab === "disputes" || tab === "withdrawals") {
    return overview.pendingCounts[tab];
  }
  return null;
}

function statusClass(status: string) {
  if (["verified", "paid", "resolved_release", "resolved_refund", "approved"].includes(status)) {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  }
  if (["rejected", "failed", "suspended"].includes(status)) {
    return "bg-rose-50 text-rose-700 ring-rose-200";
  }
  return "bg-amber-50 text-amber-800 ring-amber-200";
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
  const [roleFilter, setRoleFilter] = useState("all");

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
        const result = await apiRequest(activeTab === "overview" ? "/api/admin/overview" : (activeTab === "partner-accounts" ? "/api/admin/users" : `/api/admin/${activeTab}`));
        if (active) {
          setPayload(result);
          if (activeTab === "overview") setOverview(result as unknown as AdminOverviewData);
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
      const datasetPath = activeTab === "overview"
        ? null
        : activeTab === "partner-accounts"
          ? "/api/admin/users"
          : `/api/admin/${activeTab}`;
      const datasetRequest = datasetPath ? apiRequest(datasetPath) : Promise.resolve(null);
      const depositsRequest = activeTab === "overview"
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
      } else if (activeTab === "overview") {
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
      await apiRequest(path, { method, body: JSON.stringify(body) });
      setNotice(message);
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
  const filteredProfiles = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return profiles.filter((profile) => {
      const matchesRole = roleFilter === "all" || profile.role === roleFilter;
      const haystack = `${profile.email ?? ""} ${profile.business_name ?? ""} ${profile.id}`.toLowerCase();
      return matchesRole && (!normalized || haystack.includes(normalized));
    });
  }, [profiles, roleFilter, search]);

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50 px-3 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-amber-600">DriveHub operations</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Admin control center</h1>
            <p className="mt-2 text-sm text-slate-600">Review partner and customer verification separately, manage accounts, arbitrate disputes, and process withdrawals.</p>
          </div>
          <div className="flex items-center gap-3">
            {lastUpdated && (
              <span className="text-xs text-slate-500">
                Last updated {lastUpdated.toLocaleTimeString()}
              </span>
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
            <button
              type="button"
              onClick={() => void refreshDashboard()}
              disabled={refreshing || loading}
              aria-busy={refreshing}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </header>
        <nav aria-label="Admin sections" className="-mx-3 mb-6 flex gap-2 overflow-x-auto px-3 pb-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => { setActiveTab(tab.id); setError(""); setNotice(""); }}
              aria-current={activeTab === tab.id ? "page" : undefined}
              className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === tab.id
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-slate-400"
              }`}
            >
              {tab.label}
              {tab.id !== "overview" && tab.id !== "partner-support" && (
                <span
                  aria-label={`${tabCount(tab.id, overview) ?? 0} accounts or pending`}
                  className={`ml-2 inline-flex min-w-5 justify-center rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                    activeTab === tab.id ? "bg-white/15 text-white" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {tabCount(tab.id, overview) ?? 0}
                </span>
              )}
            </button>
          ))}
        </nav>

        {error && <div role="alert" className="mb-4 break-words rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
        {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-600">Loading {TABS.find((tab) => tab.id === activeTab)?.label.toLowerCase()}…</div>
        ) : (
          <div className="space-y-4">
            {activeTab === "overview" && overview && (
              <OverviewFinancials
                overview={overview}
                deposits={depositCandidates}
                busy={actionBusy}
                onVehicleAction={(body, method, label) => runAction("/api/admin/vehicles", body, label, method)}
                onCreatePromo={(body) => runAction("/api/admin/promo-codes", body, "Promo code created and activated.", "POST")}
                onTogglePromo={(body) => runAction("/api/admin/promo-codes", body, "Promo code status updated.")}
                onReleaseDeposit={(body) => runAction("/api/admin/deposits", body, "Caution deposit released.")}
              />
            )}
            {activeTab === "partners" && (
              <PartnerQueue
                applications={(payload.applications as PartnerApplication[] | undefined) ?? []}
                busy={actionBusy}
                onAction={(body) => runAction("/api/admin/partners", body, "Partner application updated.")}
              />
            )}
            {activeTab === "customer-kyc" && (
              <CustomerKycQueue
                applicants={(payload.applicants as CustomerKycApplicant[] | undefined) ?? []}
                busy={actionBusy}
                onAction={(body) => runAction("/api/admin/customer-kyc", body, "Customer license review updated.")}
                onVerify={runAutomatedKycCheck}
                verificationResults={automatedKycResults}
              />
            )}
            {activeTab === "vehicles" && (
              <VehicleQueue
                vehicles={(payload.vehicles as VehicleQueueItem[] | undefined) ?? []}
                busy={actionBusy}
                onAction={(body) => runAction("/api/admin/vehicles", body, "Vehicle verification updated.")}
              />
            )}
            {(activeTab === "users" || activeTab === "partner-accounts") && (
              <>
                <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_auto]">
                  <label className="text-sm font-semibold text-slate-700">
                    Search accounts
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Email, business name, or profile ID" className="mt-1 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-amber-500" />
                  </label>
                  <label className="text-sm font-semibold text-slate-700">
                    Role
                    <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-normal">
                      <option value="all">All roles</option>
                      <option value="user">Customer</option>
                      <option value="partner">Partner</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                </div>
                <UserDirectory
                  profiles={filteredProfiles}
                  busy={actionBusy}
                  onAction={(body) => runAction("/api/admin/users", body, "Account suspension updated.")}
                />
              </>
            )}
            {activeTab === "disputes" && (
              <DisputeQueue
                disputes={(payload.disputes as DisputeQueueItem[] | undefined) ?? []}
                busy={actionBusy}
                onAction={(body) => runAction("/api/admin/disputes", body, "Dispute resolved.")}
              />
            )}
            {activeTab === "withdrawals" && (
              <WithdrawalQueue
                withdrawals={(payload.withdrawals as WithdrawalQueueItem[] | undefined) ?? []}
                busy={actionBusy}
                onAction={(body) => runAction("/api/admin/withdrawals", body, "Withdrawal status updated.")}
              />
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function EmptyState({ children }: { children: string }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">{children}</div>;
}

function OverviewFinancials({
  overview,
  deposits,
  busy,
  onVehicleAction,
  onCreatePromo,
  onTogglePromo,
  onReleaseDeposit,
}: {
  overview: AdminOverviewData;
  deposits: DepositCandidate[];
  busy: boolean;
  onVehicleAction: (body: Record<string, unknown>, method: "PATCH" | "DELETE", message: string) => Promise<void>;
  onCreatePromo: (body: Record<string, unknown>) => Promise<void>;
  onTogglePromo: (body: Record<string, unknown>) => Promise<void>;
  onReleaseDeposit: (body: Record<string, unknown>) => Promise<void>;
}) {
  const metrics = overview.metrics;
  const cards = [
    { label: "Gross Booking Value (GMV)", value: formatKobo(metrics.grossBookingValueKobo) },
    { label: "Platform Commission Earned", value: formatNaira(metrics.platformCommissionEarned) },
    { label: "Pending Partner Payouts", value: formatNaira(metrics.pendingPartnerPayouts) },
    { label: "Completed Bookings", value: metrics.completedBookings.toLocaleString("en-NG") },
    { label: "Active Vehicles", value: metrics.activeVehicles.toLocaleString("en-NG") },
    { label: "Total Fleet", value: (overview.vehicleCounts?.total ?? overview.totalVehicles ?? 0).toLocaleString("en-NG") },
    { label: "Verified Vehicles", value: (overview.vehicleCounts?.verified ?? 0).toLocaleString("en-NG") },
  ];

  return (
    <div className="space-y-5">
      <section aria-label="Financial and fleet summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{card.label}</p>
            <p className="mt-3 break-words text-2xl font-extrabold tracking-tight text-slate-900">{card.value}</p>
          </article>
        ))}
      </section>

      <VehicleInventory
        vehicles={overview.vehicles ?? []}
        counts={overview.vehicleCounts}
        busy={busy}
        onAction={onVehicleAction}
      />

      <PromoCodeManagement
        promoCodes={overview.promoCodes}
        busy={busy}
        onCreate={onCreatePromo}
        onToggle={onTogglePromo}
      />

      <DepositReleaseQueue deposits={deposits} busy={busy} onRelease={onReleaseDeposit} />
    </div>
  );
}

function VehicleInventory({
  vehicles,
  counts,
  busy,
  onAction,
}: {
  vehicles: NonNullable<AdminOverviewData["vehicles"]>;
  counts: AdminOverviewData["vehicleCounts"];
  busy: boolean;
  onAction: (body: Record<string, unknown>, method: "PATCH" | "DELETE", message: string) => Promise<void>;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Fleet inventory</h2>
          <p className="mt-1 text-sm text-slate-700">
            {counts?.total ?? vehicles.length} total · {counts?.verified ?? 0} verified · {counts?.pending ?? 0} pending · {counts?.rejected ?? 0} rejected
          </p>
        </div>
      </div>
      {vehicles.length === 0 ? (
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
              {vehicles.map((vehicle) => (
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
                          if (window.confirm(`Permanently delete ${vehicle.name}? This cannot be undone.`)) {
                            void onAction({ vehicleId: vehicle.id }, "DELETE", "Vehicle deleted.");
                          }
                        }}
                        className="rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-bold text-rose-800 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {counts && counts.total > vehicles.length && (
            <p className="mt-3 text-xs text-slate-700">Showing {vehicles.length} of {counts.total} vehicles.</p>
          )}
        </div>
      )}
    </section>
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
}: {
  promoCodes: PromoCodeRow[];
  busy: boolean;
  onCreate: (body: Record<string, unknown>) => Promise<void>;
  onToggle: (body: Record<string, unknown>) => Promise<void>;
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
            <div className="flex items-center gap-3">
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
            </div>
          </div>
        ))}
      </div>
    </section>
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
}: {
  disputes: DisputeQueueItem[];
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  if (!disputes.length) return <EmptyState>No disputes have been opened.</EmptyState>;
  return disputes.map((dispute) => (
    <DisputeCard key={dispute.id} dispute={dispute} busy={busy} onAction={onAction} />
  ));
}

function DisputeCard({
  dispute,
  busy,
  onAction,
}: {
  dispute: DisputeQueueItem;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const isResolved = dispute.status === "resolved_refund" || dispute.status === "resolved_release";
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
            <p className="mt-2 break-all text-xs text-slate-500">{message.sender_id} · {new Date(message.created_at).toLocaleString()}</p>
          </div>
        ))}
      </div>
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
