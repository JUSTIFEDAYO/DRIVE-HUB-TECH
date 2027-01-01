"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createAuthBrowserClient, isMissingAuthSessionError } from "@/app/(auth)/login/auth-client";
import { InactivityLogout } from "@/components/InactivityLogout";
import { BroadcastFeed } from "@/components/BroadcastFeed";
import { DonutStatusChart, KpiMetricCard } from "@/components/dashboard/DashboardWidgets";
import type {
  DisputeMessageRow,
  DisputeRow,
  BroadcastMessageRow,
  FleetPartnerRow,
  PartnerBookingNotificationRow,
  PartnerWalletRow,
  ProfileRow,
  VehicleCategory,
  VehicleRow,
  VehicleBlackoutDateRow,
  WithdrawalRow,
} from "@/types/database";
import type { CityZone } from "@/types/pricing";

type DashboardPayload = {
  profile: ProfileRow;
  fleetPartner: FleetPartnerRow | null;
  vehicles: VehicleRow[];
  wallet: PartnerWalletRow;
  withdrawals: WithdrawalRow[];
  disputes: DisputeRow[];
  disputeMessages: DisputeMessageRow[];
  blackoutDates: VehicleBlackoutDateRow[];
  activeBookings: Array<{
    id: string;
    booking_reference: string;
    customer_name: string;
    vehicle_id: string;
    start_date: string;
    end_date: string;
    total_kobo: number;
    status: string;
    payment_status: string;
    created_at: string;
  }>;
  bookingNotifications: PartnerBookingNotificationRow[];
  broadcasts: BroadcastMessageRow[];
};

type PartnerSupportMessage = {
  id: string;
  partner_id: string;
  sender_id: string;
  sender_role: "partner" | "admin";
  message: string;
  attachment_name: string | null;
  attachmentUrl: string | null;
  created_at: string;
};

type BankOption = {
  name: string;
  code: string;
};

type TabKey = "overview" | "bookings" | "fleet" | "wallet" | "disputes" | "support";

const CATEGORY_OPTIONS: Array<{ value: VehicleCategory; label: string }> = [
  { value: "standard_sedan", label: "Standard Sedan" },
  { value: "executive_sedan", label: "Executive Sedan" },
  { value: "suv", label: "SUV" },
  { value: "luxury_suv", label: "Luxury SUV" },
  { value: "escort_hilux", label: "Escort Hilux" },
];

const ZONE_OPTIONS: Array<{ value: CityZone; label: string }> = [
  { value: "akure_alagbaka", label: "Akure — Alagbaka" },
  { value: "akure_ijapo", label: "Akure — Ijapo" },
  { value: "akure_oba_adesida", label: "Akure — Oba Adesida" },
  { value: "akure_airport", label: "Akure — Airport" },
  { value: "ondo_city_yaba", label: "Ondo City — Yaba" },
  { value: "ondo_city_oka", label: "Ondo City — Oka" },
  { value: "ondo_city_unimed", label: "Ondo City — UNIMED" },
];

function formatNgn(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(amount);
}

function VerificationBadge({ status }: { status: ProfileRow["verification_status"] }) {
  const styles: Record<ProfileRow["verification_status"], string> = {
    unverified: "bg-slate-100 text-slate-700 border-slate-300",
    pending: "bg-amber-50 text-amber-800 border-amber-300",
    verified: "bg-emerald-50 text-emerald-700 border-emerald-300",
    rejected: "bg-red-50 text-red-700 border-red-300",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export default function PartnerDashboardPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAuthBrowserClient(), []);

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionRetry, setSessionRetry] = useState(0);

  const [activeTab, setActiveTab] = useState<TabKey>("fleet");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [supportMessages, setSupportMessages] = useState<PartnerSupportMessage[]>([]);
  const [supportMessage, setSupportMessage] = useState("");
  const [supportAttachment, setSupportAttachment] = useState<File | null>(null);
  const [supportSending, setSupportSending] = useState(false);
  const [supportRefresh, setSupportRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [markingBookingNotificationId, setMarkingBookingNotificationId] = useState<string | null>(null);
  const unreadBookingAlertCount = data?.bookingNotifications.filter((notification) => !notification.is_read).length ?? 0;

  // Onboarding / KYC state
  const [businessName, setBusinessName] = useState("");
  const [partnerCity, setPartnerCity] = useState<"Akure" | "Ondo City">("Akure");
  const [partnerPhone, setPartnerPhone] = useState("");
  const [kycFile, setKycFile] = useState<File | null>(null);
  const [kycSubmitting, setKycSubmitting] = useState(false);

  // Vehicle upload state
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("2022");
  const [category, setCategory] = useState<VehicleCategory>("executive_sedan");
  const [transmission, setTransmission] = useState("Automatic");
  const [location, setLocation] = useState("Alagbaka, Akure");
  const [plateNumber, setPlateNumber] = useState("");
  const [homeZone, setHomeZone] = useState<CityZone>("akure_alagbaka");
  const [dailyRateNgn, setDailyRateNgn] = useState("45000");
  const [cautionDeposit, setCautionDeposit] = useState("50000");
  const [chauffeurDailyRate, setChauffeurDailyRate] = useState("15000");
  const [vehicleDescription, setVehicleDescription] = useState("");
  const [vehicleFiles, setVehicleFiles] = useState<File[]>([]);
  const [vehicleSubmitting, setVehicleSubmitting] = useState(false);

  // Vehicle inline edit state
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [editDailyRateNgn, setEditDailyRateNgn] = useState("");
  const [editCautionDeposit, setEditCautionDeposit] = useState("");
  const [editChauffeurRate, setEditChauffeurRate] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [blackoutStartByVehicle, setBlackoutStartByVehicle] = useState<Record<string, string>>({});
  const [blackoutEndByVehicle, setBlackoutEndByVehicle] = useState<Record<string, string>>({});
  const [blackoutReasonByVehicle, setBlackoutReasonByVehicle] = useState<Record<string, string>>({});

  // Bank resolution & withdrawal state
  const [banks, setBanks] = useState<BankOption[]>([]);
  const [selectedBankCode, setSelectedBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [resolvedAccountName, setResolvedAccountName] = useState("");
  const [resolvingBank, setResolvingBank] = useState(false);
  const [savingBank, setSavingBank] = useState(false);

  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);

  // Dispute reply state
  const [replyTextByDispute, setReplyTextByDispute] = useState<Record<string, string>>({});
  const [replyFileByDispute, setReplyFileByDispute] = useState<Record<string, File | null>>({});
  const [replyingDisputeId, setReplyingDisputeId] = useState<string | null>(null);

  const fetchDashboard = useCallback(async (token: string) => {
    setLoading(true);
    setBannerError(null);
    try {
      const response = await fetch("/api/partner/dashboard", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      const payload = (await response.json()) as DashboardPayload & { error?: string };
      if (!response.ok) {
        if (response.status === 401) {
          setAccessToken(null);
          router.replace("/partner/login");
        } else if (response.status === 403) {
          setAccessToken(null);
          setAuthError(payload.error ?? "This account does not have partner access.");
        } else {
          setBannerError(payload.error ?? "Failed to load partner dashboard.");
        }
        setData(null);
        return;
      }
      setData(payload);
      setBusinessName(payload.profile.business_name ?? payload.fleetPartner?.company_name ?? "");
      setPartnerCity(payload.fleetPartner?.city === "Ondo City" ? "Ondo City" : "Akure");
      setPartnerPhone(payload.fleetPartner?.phone ?? "");
      if (payload.wallet.bank_code) setSelectedBankCode(payload.wallet.bank_code);
      if (payload.wallet.account_number) setAccountNumber(payload.wallet.account_number);
      if (payload.wallet.account_name) setResolvedAccountName(payload.wallet.account_name);
    } catch (error) {
      setBannerError(error instanceof Error ? error.message : "Network error while loading partner dashboard.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  async function markBookingNotificationRead(notificationId: string) {
    if (!accessToken) return;
    setMarkingBookingNotificationId(notificationId);
    setBannerError(null);
    try {
      const response = await fetch("/api/partner/dashboard", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: "mark_booking_notification_read", notificationId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not mark booking alert as read.");
      await fetchDashboard(accessToken);
    } catch (error) {
      setBannerError(error instanceof Error ? error.message : "Could not mark booking alert as read.");
    } finally {
      setMarkingBookingNotificationId(null);
    }
  }

  useEffect(() => {
    let mounted = true;
    let timedOut = false;
    setAuthError(null);
    const timeout = window.setTimeout(() => {
      timedOut = true;
      setAuthError("Checking your session took too long. Please retry.");
      setAuthChecked(true);
    }, 10_000);
    void (async () => {
      try {
        const { data: sessionData, error } = await supabase.auth.getSession();
        window.clearTimeout(timeout);
        if (error) throw error;
        if (!mounted || timedOut) return;
        const token = sessionData.session?.access_token ?? null;
        setAccessToken(token);
        if (!token) {
          setAuthChecked(true);
          router.replace("/partner/login");
          return;
        }
        setAuthChecked(true);
        await fetchDashboard(token);
        if (mounted && !timedOut) setAuthChecked(true);
      } catch (error) {
        if (mounted && !timedOut) {
          if (isMissingAuthSessionError(error)) {
            setAccessToken(null);
            setAuthError(null);
            router.replace("/partner/login");
          } else {
            setAuthError(error instanceof Error ? error.message : "Could not check your session.");
          }
          setAuthChecked(true);
        }
      }
    })();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const token = session?.access_token ?? null;
      setAccessToken(token);
      if (token) {
        void fetchDashboard(token);
      } else {
        setData(null);
      }
    });

    return () => {
      mounted = false;
      window.clearTimeout(timeout);
      listener.subscription.unsubscribe();
    };
  }, [fetchDashboard, router, sessionRetry, supabase]);

  useEffect(() => {
    if (authChecked && !accessToken && !authError) router.replace("/partner/login");
  }, [accessToken, authChecked, authError, router]);

  useEffect(() => {
    if (!accessToken) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void fetchDashboard(accessToken);
    };
    const interval = window.setInterval(refreshWhenVisible, 20_000);
    window.addEventListener("focus", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [accessToken, fetchDashboard]);

  useEffect(() => {
    if (!accessToken || activeTab !== "support") return;
    let active = true;
    async function loadMessages() {
      try {
        const response = await fetch("/api/partner/support", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const payload = (await response.json()) as {
          messages?: PartnerSupportMessage[];
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error ?? "Could not load support messages.");
        if (active) setSupportMessages(payload.messages ?? []);
      } catch (error) {
        if (active) setBannerError(error instanceof Error ? error.message : "Could not load support messages.");
      }
    }
    void loadMessages();
    const interval = window.setInterval(() => void loadMessages(), 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [accessToken, activeTab, supportRefresh]);

  useEffect(() => {
    fetch("/api/paystack/resolve-bank?action=banks")
      .then((res) => res.json())
      .then((payload: { banks?: BankOption[] }) => {
        if (payload.banks) setBanks(payload.banks);
      })
      .catch(() => {
        // Non-blocking
      });
  }, []);

  async function handleSupportMessage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || !supportMessage.trim()) return;
    setSupportSending(true);
    setBannerError(null);
    const form = new FormData();
    form.set("message", supportMessage.trim());
    if (supportAttachment) form.set("attachment", supportAttachment);
    try {
      const response = await fetch("/api/partner/support", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not send support message.");
      setSupportMessage("");
      setSupportAttachment(null);
      setBannerSuccess("Your message was sent to Admin.");
      setSupportRefresh((value) => value + 1);
    } catch (error) {
      setBannerError(error instanceof Error ? error.message : "Could not send support message.");
    } finally {
      setSupportSending(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setData(null);
    setAccessToken(null);
  }

  async function handleKycSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !data) return;
    if (!businessName.trim()) {
      setBannerError("Please enter your business name.");
      return;
    }

    setKycSubmitting(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      let kycDocUrl = data.profile.kyc_doc_url ?? "";
      if (kycFile) {
        const ext = kycFile.name.split(".").pop() ?? "pdf";
        const path = `${data.profile.id}/kyc-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("kyc-docs")
          .upload(path, kycFile, { upsert: true });
        if (uploadError) {
          throw new Error(`KYC upload failed: ${uploadError.message}`);
        }
        kycDocUrl = path;
      }

      if (!kycDocUrl) {
        throw new Error("Please upload your CAC certificate or government ID.");
      }

      const response = await fetch("/api/partner/dashboard", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "submit_kyc",
          businessName: businessName.trim(),
          city: partnerCity,
          phone: partnerPhone.trim(),
          kycDocUrl,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to submit KYC.");
      }

      setBannerSuccess("KYC & business profile submitted for admin verification.");
      setKycFile(null);
      await fetchDashboard(accessToken);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "KYC submission failed.");
    } finally {
      setKycSubmitting(false);
    }
  }

  async function handleVehicleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !data) return;

    setVehicleSubmitting(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const uploadedUrls: string[] = [];
      if (vehicleFiles && vehicleFiles.length > 0) {
        for (const file of Array.from(vehicleFiles)) {
          const ext = file.name.split(".").pop() ?? "jpg";
          const path = `${data.profile.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from("vehicle-images")
            .upload(path, file, { upsert: false });
          if (uploadError) {
          throw new Error(`Vehicle media upload failed: ${uploadError.message}`);
          }
          const { data: publicUrlData } = supabase.storage.from("vehicle-images").getPublicUrl(path);
          uploadedUrls.push(publicUrlData.publicUrl);
        }
      }

      const response = await fetch("/api/partner/vehicles", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          make,
          model,
          year,
          category,
          transmission,
          location,
          plateNumber,
          homeZone,
          dailyRateNgn: Number(dailyRateNgn),
          cautionDeposit: Number(cautionDeposit),
          chauffeurDailyRate: Number(chauffeurDailyRate),
          description: vehicleDescription,
          images: uploadedUrls,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to upload vehicle.");
      }

      setBannerSuccess("Vehicle uploaded with Pending Admin Verification status.");
      setMake("");
      setModel("");
      setPlateNumber("");
      setVehicleDescription("");
      setVehicleFiles([]);
      await fetchDashboard(accessToken);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Vehicle upload failed.");
    } finally {
      setVehicleSubmitting(false);
    }
  }

  async function handleToggleAvailability(vehicle: VehicleRow) {
    if (!accessToken) return;
    setBannerError(null);
    const response = await fetch("/api/partner/vehicles", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        isAvailable: !vehicle.is_available,
      }),
    });
    if (response.ok) {
      await fetchDashboard(accessToken);
    } else {
      const payload = (await response.json()) as { error?: string };
      setBannerError(payload.error ?? "Could not update availability.");
    }
  }

  function startEditVehicle(vehicle: VehicleRow) {
    setEditingVehicleId(vehicle.id);
    setEditDailyRateNgn(String(Math.round(vehicle.daily_rate_kobo / 100)));
    setEditCautionDeposit(String(vehicle.caution_deposit ?? 0));
    setEditChauffeurRate(String(vehicle.chauffeur_daily_rate ?? 0));
    setEditLocation(vehicle.location ?? "");
  }

  async function handleSaveVehicleEdit(vehicleId: string) {
    if (!accessToken) return;
    setBannerError(null);
    const response = await fetch("/api/partner/vehicles", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        vehicleId,
        dailyRateNgn: Number(editDailyRateNgn),
        cautionDeposit: Number(editCautionDeposit),
        chauffeurDailyRate: Number(editChauffeurRate),
        location: editLocation,
      }),
    });
    if (response.ok) {
      setEditingVehicleId(null);
      setBannerSuccess("Vehicle pricing and details updated.");
      await fetchDashboard(accessToken);
    } else {
      const payload = (await response.json()) as { error?: string };
      setBannerError(payload.error ?? "Could not update vehicle.");
    }
  }

  async function handleChauffeurToggle(vehicle: VehicleRow) {
    if (!accessToken) return;
    setBannerError(null);
    const response = await fetch("/api/partner/vehicles", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        chauffeurAvailable: !vehicle.chauffeur_available,
        chauffeurDailyRate: Number(vehicle.chauffeur_daily_fee ?? vehicle.chauffeur_daily_rate ?? 0),
      }),
    });
    if (response.ok) {
      setBannerSuccess("Chauffeur availability updated.");
      await fetchDashboard(accessToken);
    } else {
      const payload = (await response.json()) as { error?: string };
      setBannerError(payload.error ?? "Could not update chauffeur availability.");
    }
  }

  async function handleAddBlackout(vehicleId: string) {
    if (!accessToken) return;
    const startDate = blackoutStartByVehicle[vehicleId] ?? "";
    const endDate = blackoutEndByVehicle[vehicleId] ?? "";
    if (!startDate || !endDate) {
      setBannerError("Select both blackout start and end dates.");
      return;
    }
    setBannerError(null);
    const response = await fetch("/api/partner/vehicles", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: "add_blackout",
        vehicleId,
        startDate,
        endDate,
        reason: blackoutReasonByVehicle[vehicleId] ?? "",
      }),
    });
    if (response.ok) {
      setBannerSuccess("Vehicle blackout dates added.");
      setBlackoutStartByVehicle((current) => ({ ...current, [vehicleId]: "" }));
      setBlackoutEndByVehicle((current) => ({ ...current, [vehicleId]: "" }));
      setBlackoutReasonByVehicle((current) => ({ ...current, [vehicleId]: "" }));
      await fetchDashboard(accessToken);
    } else {
      const payload = (await response.json()) as { error?: string };
      setBannerError(payload.error ?? "Could not add blackout dates.");
    }
  }

  async function handleRemoveBlackout(vehicleId: string, blackoutId: string) {
    if (!accessToken) return;
    setBannerError(null);
    const response = await fetch("/api/partner/vehicles", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ action: "remove_blackout", vehicleId, blackoutId }),
    });
    if (response.ok) {
      setBannerSuccess("Blackout dates removed.");
      await fetchDashboard(accessToken);
    } else {
      const payload = (await response.json()) as { error?: string };
      setBannerError(payload.error ?? "Could not remove blackout dates.");
    }
  }

  async function handleResolveBank() {
    setResolvingBank(true);
    setBannerError(null);
    setResolvedAccountName("");
    try {
      const res = await fetch(
        `/api/paystack/resolve-bank?account_number=${encodeURIComponent(
          accountNumber.trim(),
        )}&bank_code=${encodeURIComponent(selectedBankCode)}`,
      );
      const payload = (await res.json()) as { account_name?: string; error?: string };
      if (!res.ok || !payload.account_name) {
        throw new Error(payload.error ?? "Could not resolve bank account.");
      }
      setResolvedAccountName(payload.account_name);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Bank resolution failed.");
    } finally {
      setResolvingBank(false);
    }
  }

  async function handleSaveBankAccount() {
    if (!accessToken || !resolvedAccountName) return;
    setSavingBank(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/partner/dashboard", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "save_bank",
          bankCode: selectedBankCode,
          accountNumber: accountNumber.trim(),
          accountName: resolvedAccountName,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to save bank account.");
      }
      setBannerSuccess("Payout bank account verified and saved.");
      await fetchDashboard(accessToken);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to save bank account.");
    } finally {
      setSavingBank(false);
    }
  }

  async function handleRequestWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !data) return;

    const amount = Number(withdrawAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number(data.wallet.available_balance)) {
      setBannerError("Enter a valid amount up to your available balance.");
      return;
    }

    setWithdrawing(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/partner/withdrawals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ amount }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Withdrawal request failed.");
      }
      setBannerSuccess("Withdrawal request submitted.");
      setWithdrawAmount("");
      setWithdrawModalOpen(false);
      await fetchDashboard(accessToken);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Withdrawal request failed.");
    } finally {
      setWithdrawing(false);
    }
  }

  async function handleDisputeReply(disputeId: string, uploadTimestamp: number) {
    if (!accessToken || !data) return;
    const message = (replyTextByDispute[disputeId] ?? "").trim();
    if (!message) {
      setBannerError("Please enter a reply message.");
      return;
    }

    setReplyingDisputeId(disputeId);
    setBannerError(null);

    try {
      let evidenceUrl: string | null = null;
      const file = replyFileByDispute[disputeId];
      if (file) {
        const ext = file.name.split(".").pop() ?? "jpg";
        const path = `${data.profile.id}/dispute-${disputeId}-${uploadTimestamp}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("vehicle-images")
          .upload(path, file, { upsert: false });
        if (uploadError) {
          throw new Error(`Evidence upload failed: ${uploadError.message}`);
        }
        const { data: publicUrlData } = supabase.storage.from("vehicle-images").getPublicUrl(path);
        evidenceUrl = publicUrlData.publicUrl;
      }

      const res = await fetch("/api/partner/disputes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ disputeId, message, evidenceUrl }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to send reply.");
      }

      setReplyTextByDispute((prev) => ({ ...prev, [disputeId]: "" }));
      setReplyFileByDispute((prev) => ({ ...prev, [disputeId]: null }));
      setBannerSuccess("Dispute reply posted.");
      await fetchDashboard(accessToken);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to post reply.");
    } finally {
      setReplyingDisputeId(null);
    }
  }

  if (!authChecked) {
    return (
      <main className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Checking partner session...</p>
      </main>
    );
  }

  if (authError) {
    return (
      <main className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-amber-200 bg-white p-6 text-center shadow-sm">
          <p role="alert" className="text-sm text-amber-900">{authError}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button type="button" onClick={() => { setAccessToken(null); setAuthChecked(false); setSessionRetry((value) => value + 1); }} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Retry</button>
            <button type="button" onClick={() => router.replace("/partner/login")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Partner sign in</button>
          </div>
        </div>
      </main>
    );
  }

  if (!accessToken) {
    return (
      <main className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Redirecting to partner sign in...</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <InactivityLogout loginPath="/partner/login" />
      <header className="bg-[#0F172A] text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F59E0B]">
              DriveHub Mobility Ltd.
            </p>
            <h1 className="text-xl font-bold sm:text-2xl">Partner Portal</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {data && <VerificationBadge status={data.profile.verification_status} />}
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Sign Out
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3 sm:px-6">
          {(
            [
              { key: "overview", label: "Overview" },
              { key: "bookings", label: "Bookings" },
              { key: "fleet", label: `Fleet (${data?.vehicles.length ?? 0})` },
              { key: "wallet", label: "Wallet & Payouts" },
              { key: "disputes", label: `Disputes (${data?.disputes.length ?? 0})` },
              { key: "support", label: "Admin Support" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === tab.key
                  ? "bg-[#F59E0B] text-[#0F172A]"
                  : "bg-slate-800/70 text-slate-200 hover:bg-slate-800"
              }`}
            >
              {tab.label}
              {tab.key === "bookings" && (
                <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-black ${unreadBookingAlertCount > 0 ? "bg-rose-500 text-white" : "bg-slate-600 text-slate-100"}`}>
                  {unreadBookingAlertCount}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {bannerError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {bannerError}
            {!data && accessToken && (
              <button type="button" onClick={() => void fetchDashboard(accessToken)} className="ml-3 font-bold underline">
                Retry loading workspace
              </button>
            )}
          </div>
        )}
        {bannerSuccess && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {bannerSuccess}
          </div>
        )}

        {data && <BroadcastFeed broadcasts={data.broadcasts} />}

        {loading && !data ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Loading partner workspace...
          </div>
        ) : null}

        {data && activeTab === "overview" && (
          <section className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Partner Onboarding & KYC Verification</h2>
                <VerificationBadge status={data.profile.verification_status} />
              </div>

              {data.profile.verification_status === "rejected" && data.profile.rejection_reason && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <strong>Rejection Reason:</strong> {data.profile.rejection_reason}
                </div>
              )}

              {data.profile.verification_status === "verified" ? (
                <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
                  Your partner account is verified and active.
                </div>
              ) : (
              <form onSubmit={handleKycSubmit} className="mt-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      Business / Fleet Name
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      placeholder="e.g. Sunshine Executive Motors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      Operating City
                    </label>
                    <select
                      value={partnerCity}
                      onChange={(e) => setPartnerCity(e.target.value as "Akure" | "Ondo City")}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="Akure">Akure</option>
                      <option value="Ondo City">Ondo City</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      Contact Phone
                    </label>
                    <input
                      type="tel"
                      value={partnerPhone}
                      onChange={(e) => setPartnerPhone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      placeholder="+234 800 000 0000"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      CAC / Government ID (kyc-docs)
                    </label>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => setKycFile(e.target.files?.[0] ?? null)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    {data.profile.kyc_doc_url && (
                      <p className="mt-1 text-xs text-emerald-700">
                        Uploaded: {data.profile.kyc_doc_url}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={kycSubmitting}
                  className="rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {kycSubmitting ? "Submitting..." : "Submit for Verification"}
                </button>
              </form>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Account Summary
              </h3>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Available Balance</dt>
                  <dd className="font-bold text-emerald-700">
                    {formatNgn(Number(data.wallet.available_balance))}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Pending Balance</dt>
                  <dd className="font-semibold text-amber-700">
                    {formatNgn(Number(data.wallet.pending_balance))}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Fleet Vehicles</dt>
                  <dd className="font-semibold">{data.vehicles.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Open Disputes</dt>
                  <dd className="font-semibold">
                    {data.disputes.filter((d) => d.status === "open" || d.status === "under_review").length}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        )}

        {data && activeTab === "bookings" && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black text-slate-900">Bookings and alerts</h2>
                <p className="mt-1 text-sm text-slate-600">New customer requests appear here with the vehicle, dates, and booking total.</p>
              </div>
              <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-800 ring-1 ring-rose-200">
                {unreadBookingAlertCount} unread alert{unreadBookingAlertCount === 1 ? "" : "s"}
              </span>
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900">Recent booking alerts</h3>
              {data.bookingNotifications.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">No booking alerts yet.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {data.bookingNotifications.map((notification) => (
                    <article key={notification.id} className={`rounded-xl border p-4 ${notification.is_read ? "border-slate-200 bg-slate-50" : "border-amber-300 bg-amber-50"}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-slate-900">{notification.customer_name} booked {notification.vehicle_name}</p>
                          <p className="mt-1 text-sm text-slate-700">{notification.pickup_date} to {notification.dropoff_date}</p>
                          <p className="mt-1 text-sm font-black text-slate-900">{formatNgn(Number(notification.total_ngn))}</p>
                          <p className="mt-1 text-xs text-slate-500">{new Date(notification.created_at).toLocaleString()}</p>
                        </div>
                        {!notification.is_read && (
                          <button
                            type="button"
                            disabled={markingBookingNotificationId === notification.id}
                            onClick={() => void markBookingNotificationRead(notification.id)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 disabled:opacity-50"
                          >
                            {markingBookingNotificationId === notification.id ? "Saving..." : "Mark read"}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900">Active bookings</h3>
                <span className="text-xs text-slate-500">{data.activeBookings.length} request{data.activeBookings.length === 1 ? "" : "s"}</span>
              </div>
              {data.activeBookings.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">No active bookings for your vehicles.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {data.activeBookings.map((booking) => {
                    const vehicle = data.vehicles.find((item) => item.id === booking.vehicle_id);
                    return (
                      <article key={booking.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-bold text-slate-900">{vehicle?.name ?? "Vehicle"} · {booking.booking_reference}</p>
                            <p className="mt-1 text-sm text-slate-700">{booking.customer_name} · {booking.start_date} to {booking.end_date}</p>
                            <p className="mt-1 text-sm font-black text-slate-900">{formatNgn(Number(booking.total_kobo) / 100)}</p>
                          </div>
                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize text-slate-700">{booking.status.replaceAll("_", " ")} · {booking.payment_status}</span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </section>
        )}

        {data && activeTab === "fleet" && (
          <section className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { label: "Fleet vehicles", value: data.vehicles.length },
                { label: "Available vehicles", value: data.vehicles.filter((vehicle) => vehicle.is_available && !vehicle.is_suspended).length },
                { label: "Available earnings", value: formatNgn(Number(data.wallet.available_balance)) },
                { label: "Pending payout", value: formatNgn(Number(data.wallet.pending_balance)) },
              ].map((item) => (
                <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">{item.label}</p>
                  <p className="mt-2 text-xl font-extrabold text-slate-900">{item.value}</p>
                </article>
              ))}
            </div>
            {data.profile.verification_status !== "verified" ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
                <h2 className="text-lg font-bold text-amber-900">Document Verification Required</h2>
                <p className="mt-1 text-sm text-amber-800">
                  Your partner account is currently <strong>{data.profile.verification_status}</strong>.
                  You can view your portal, but uploading or publishing vehicles is locked until an admin verifies your KYC documents.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("overview")}
                  className="mt-3 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Go to Onboarding & KYC
                </button>
              </div>
            ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">Upload New Vehicle</h2>
              <p className="mt-1 text-xs text-slate-500">
                New vehicles are saved with Pending Admin Verification until approved.
              </p>

              <form onSubmit={handleVehicleUpload} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Make</label>
                  <input
                    required
                    value={make}
                    onChange={(e) => setMake(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Toyota"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Model</label>
                  <input
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Camry"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Year</label>
                  <input
                    required
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="2022"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as VehicleCategory)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Transmission</label>
                  <select
                    value={transmission}
                    onChange={(e) => setTransmission(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Automatic">Automatic</option>
                    <option value="Manual">Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Plate Number</label>
                  <input
                    required
                    value={plateNumber}
                    onChange={(e) => setPlateNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                    placeholder="AKR-901-XYZ"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Home Zone</label>
                  <select
                    value={homeZone}
                    onChange={(e) => setHomeZone(e.target.value as CityZone)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {ZONE_OPTIONS.map((z) => (
                      <option key={z.value} value={z.value}>
                        {z.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Location</label>
                  <input
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Daily Rate (NGN)</label>
                  <input
                    type="number"
                    min={1000}
                    required
                    value={dailyRateNgn}
                    onChange={(e) => setDailyRateNgn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Caution Deposit (NGN)</label>
                  <input
                    type="number"
                    min={0}
                    value={cautionDeposit}
                    onChange={(e) => setCautionDeposit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Chauffeur Daily Rate (NGN)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={chauffeurDailyRate}
                    onChange={(e) => setChauffeurDailyRate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Photos and videos (vehicle-images)
                  </label>
                  <input
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    onChange={(e) => setVehicleFiles((prev) => [...prev, ...Array.from(e.target.files ?? [])])}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600">Description</label>
                  <textarea
                    rows={2}
                    value={vehicleDescription}
                    onChange={(e) => setVehicleDescription(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Key features, AC, leather interior, etc."
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <button
                    type="submit"
                    disabled={vehicleSubmitting}
                    className="rounded-lg bg-[#F59E0B] px-5 py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-amber-400 disabled:opacity-60"
                  >
                    {vehicleSubmitting ? "Uploading..." : "Upload Vehicle"}
                  </button>
                </div>
              </form>
            </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.vehicles.map((vehicle) => (
                <div
                  key={vehicle.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-[#0F172A]">{vehicle.name}</h3>
                        <p className="text-xs text-slate-500">
                          {vehicle.plate_number} · {vehicle.category.replace("_", " ")}
                        </p>
                      </div>
                      {vehicle.is_verified ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Verified
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          Pending Admin Verification
                        </span>
                      )}
                    </div>

                    <div className="mt-3 space-y-1 text-xs text-slate-600">
                      <p>Daily Rate: {formatNgn(vehicle.daily_rate_kobo / 100)}</p>
                      <p>Caution Deposit: {formatNgn(Number(vehicle.caution_deposit ?? 0))}</p>
                      <p>Chauffeur Rate: {formatNgn(Number(vehicle.chauffeur_daily_rate ?? 0))}</p>
                      <p>Location: {vehicle.location ?? vehicle.home_zone}</p>
                    </div>

                    {editingVehicleId === vehicle.id && (
                      <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
                        <input
                          type="number"
                          value={editDailyRateNgn}
                          onChange={(e) => setEditDailyRateNgn(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Daily Rate (NGN)"
                        />
                        <input
                          type="number"
                          value={editCautionDeposit}
                          onChange={(e) => setEditCautionDeposit(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Caution Deposit (NGN)"
                        />
                        <input
                          type="number"
                          value={editChauffeurRate}
                          onChange={(e) => setEditChauffeurRate(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Chauffeur Rate (NGN)"
                        />
                        <input
                          type="text"
                          value={editLocation}
                          onChange={(e) => setEditLocation(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Location"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSaveVehicleEdit(vehicle.id)}
                            className="rounded bg-[#0F172A] px-3 py-1 text-xs font-semibold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingVehicleId(null)}
                            className="rounded border border-slate-300 px-3 py-1 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-3 rounded-xl border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-slate-700">Chauffeur service</span>
                        <button
                          type="button"
                          onClick={() => void handleChauffeurToggle(vehicle)}
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            vehicle.chauffeur_available
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {vehicle.chauffeur_available ? "Enabled" : "Disabled"}
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <label className="text-[11px] font-semibold text-slate-600">
                          Start
                          <input
                            type="date"
                            value={blackoutStartByVehicle[vehicle.id] ?? ""}
                            onChange={(event) =>
                              setBlackoutStartByVehicle((current) => ({ ...current, [vehicle.id]: event.target.value }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-slate-600">
                          End
                          <input
                            type="date"
                            min={blackoutStartByVehicle[vehicle.id] ?? undefined}
                            value={blackoutEndByVehicle[vehicle.id] ?? ""}
                            onChange={(event) =>
                              setBlackoutEndByVehicle((current) => ({ ...current, [vehicle.id]: event.target.value }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        </label>
                      </div>
                      <input
                        type="text"
                        value={blackoutReasonByVehicle[vehicle.id] ?? ""}
                        onChange={(event) =>
                          setBlackoutReasonByVehicle((current) => ({ ...current, [vehicle.id]: event.target.value }))
                        }
                        className="mt-2 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        placeholder="Reason (optional)"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddBlackout(vehicle.id)}
                        className="mt-2 w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Add blackout period
                      </button>

                      <div className="mt-3 space-y-2">
                        {data.blackoutDates
                          .filter((blackout) => blackout.vehicle_id === vehicle.id)
                          .map((blackout) => (
                            <div key={blackout.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px]">
                              <span className="min-w-0 break-words text-slate-600">
                                {blackout.start_date} to {blackout.end_date}
                                {blackout.reason ? ` · ${blackout.reason}` : ""}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveBlackout(vehicle.id, blackout.id)}
                                className="shrink-0 font-bold text-rose-700"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleAvailability(vehicle)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        vehicle.is_available
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {vehicle.is_available ? "Available" : "Unavailable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditVehicle(vehicle)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Edit Pricing
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {data && activeTab === "wallet" && (
          <section className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase text-slate-500">Available Balance</p>
                <p className="mt-2 text-2xl font-bold text-[#10B981]">
                  {formatNgn(Number(data.wallet.available_balance))}
                </p>
                <button
                  type="button"
                  onClick={() => setWithdrawModalOpen(true)}
                  className="mt-4 rounded-lg bg-[#F59E0B] px-4 py-2 text-sm font-semibold text-[#0F172A] hover:bg-amber-400"
                >
                  Request Withdrawal
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase text-slate-500">Pending Balance</p>
                <p className="mt-2 text-2xl font-bold text-[#0F172A]">
                  {formatNgn(Number(data.wallet.pending_balance))}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Funds held in escrow or pending withdrawal settlement.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">Payout Bank Account (Paystack NUBAN)</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Bank</label>
                  <select
                    value={selectedBankCode}
                    onChange={(e) => {
                      setSelectedBankCode(e.target.value);
                      setResolvedAccountName("");
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">Select bank...</option>
                    {banks.map((b, index) => (
                      <option key={`${b.code}-${b.name}-${index}`} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    10-Digit Account Number
                  </label>
                  <input
                    maxLength={10}
                    value={accountNumber}
                    onChange={(e) => {
                      setAccountNumber(e.target.value.replace(/\D/g, ""));
                      setResolvedAccountName("");
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="0123456789"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    disabled={resolvingBank || !selectedBankCode || accountNumber.length !== 10}
                    onClick={handleResolveBank}
                    className="rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {resolvingBank ? "Verifying..." : "Verify Account"}
                  </button>
                </div>
              </div>

              {resolvedAccountName && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-sm font-semibold text-emerald-800">
                    Verified Account Name: {resolvedAccountName}
                  </p>
                  <button
                    type="button"
                    disabled={savingBank}
                    onClick={handleSaveBankAccount}
                    className="rounded-lg bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    {savingBank ? "Saving..." : "Save Bank Account"}
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">Withdrawal History</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Amount</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.withdrawals.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 text-center text-slate-500">
                          No withdrawals requested yet.
                        </td>
                      </tr>
                    ) : (
                      data.withdrawals.map((w) => (
                        <tr key={w.id} className="border-b border-slate-100">
                          <td className="py-2.5 pr-4 text-xs text-slate-600">
                            {new Date(w.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pr-4 font-semibold">{formatNgn(Number(w.amount))}</td>
                          <td className="py-2.5 pr-4">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold uppercase">
                              {w.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-xs text-slate-500">{w.admin_note ?? "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {withdrawModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
                  <h3 className="text-lg font-bold">Request Withdrawal</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Available: {formatNgn(Number(data.wallet.available_balance))}
                  </p>
                  <form onSubmit={handleRequestWithdrawal} className="mt-4 space-y-4">
                    <input
                      type="number"
                      min={100}
                      max={Number(data.wallet.available_balance)}
                      required
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      placeholder="Amount in NGN"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setWithdrawModalOpen(false)}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={withdrawing}
                        className="rounded-lg bg-[#F59E0B] px-4 py-2 text-sm font-semibold text-[#0F172A]"
                      >
                        {withdrawing ? "Submitting..." : "Submit Request"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </section>
        )}

        {data && activeTab === "disputes" && (
          <section className="space-y-4">
            {data.disputes.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No disputes found for your fleet.
              </div>
            ) : (
              data.disputes.map((dispute) => {
                const thread = data.disputeMessages.filter((m) => m.dispute_id === dispute.id);
                return (
                  <div
                    key={dispute.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-[#0F172A]">Dispute #{dispute.id.slice(0, 8)}</h3>
                        <p className="text-sm text-slate-600">{dispute.reason}</p>
                      </div>
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold uppercase text-amber-800">
                        {dispute.status.replace("_", " ")}
                      </span>
                    </div>

                    <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3">
                      {thread.length === 0 ? (
                        <p className="text-xs text-slate-500">No messages yet.</p>
                      ) : (
                        thread.map((msg) => (
                          <div key={msg.id} className="rounded-lg bg-white p-2.5 text-sm shadow-xs">
                            <p className="text-slate-800">{msg.message}</p>
                            {msg.evidence_url && (
                              <a
                                href={msg.evidence_url}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 inline-block text-xs font-semibold text-[#F59E0B] underline"
                              >
                                Download / View Attachment
                              </a>
                            )}

                          </div>
                        ))
                      )}
                    </div>

                    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={replyTextByDispute[dispute.id] ?? ""}
                        onChange={(e) =>
                          setReplyTextByDispute((prev) => ({
                            ...prev,
                            [dispute.id]: e.target.value,
                          }))
                        }
                        placeholder="Write your response..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        type="file"
                        accept="image/*,application/pdf,.doc,.docx,video/*"
                        onChange={(e) =>
                          setReplyFileByDispute((prev) => ({
                            ...prev,
                            [dispute.id]: e.target.files?.[0] ?? null,
                          }))
                        }
                        className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={replyingDisputeId === dispute.id}
                        onClick={() => void handleDisputeReply(dispute.id, Date.now())}
                        className="rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {replyingDisputeId === dispute.id ? "Sending..." : "Send Reply"}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        {data && activeTab === "support" && (
          <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Direct messages with Admin</h2>
                <p className="mt-1 text-sm text-slate-700">Send a private support request and follow replies here.</p>
              </div>
              {supportMessages.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">No messages yet. Send a message to start the conversation.</p>
              ) : supportMessages.map((message) => (
                <article key={message.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <strong className={message.sender_role === "admin" ? "text-emerald-800" : "text-slate-900"}>
                      {message.sender_role === "admin" ? "Admin" : "You"}
                    </strong>
                    <time className="text-xs text-slate-600">{new Date(message.created_at).toLocaleString()}</time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{message.message}</p>
                  {message.attachmentUrl && (
                    <a href={message.attachmentUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-semibold text-amber-800 underline">
                      View {message.attachment_name ?? "attachment"}
                    </a>
                  )}
                </article>
              ))}
            </div>
            <form onSubmit={handleSupportMessage} className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="font-bold text-slate-900">Message Admin</h3>
              <label className="block text-sm font-semibold text-slate-800">
                Message
                <textarea value={supportMessage} onChange={(event) => setSupportMessage(event.target.value)} rows={5} maxLength={2000} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
              </label>
              <label className="block text-sm font-semibold text-slate-800">
                Attachment (PDF or image, up to 10 MB)
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setSupportAttachment(event.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs" />
              </label>
              <button type="submit" disabled={supportSending || !supportMessage.trim()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                {supportSending ? "Sending…" : "Send to Admin"}
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
