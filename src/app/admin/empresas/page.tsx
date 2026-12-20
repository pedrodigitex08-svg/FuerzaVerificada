"use client";

import { useState, useEffect } from "react";
import {
  Building2,
  Shield,
  CheckCircle2,
  Plus,
  Coins,
  Search,
  AlertCircle,
  X,
  History,
  Calendar,
  FileText,
} from "lucide-react";
import {
  Company,
  SubscriptionPlan,
  CompanyCreditTransaction,
} from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_PLANS,
  fetchSubscriptionPlans,
} from "@/lib/utils/subscriptionPlans";

const CUSTOM_RECHARGE_VALUE = "__custom__";

function formatShortDate(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateTime(isoDate?: string | null): string {
  if (!isoDate) return "Sin fecha";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function isExpiredDate(isoDate?: string | null): boolean {
  if (!isoDate) return false;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() < Date.now();
}

function formatTransactionType(type: string): string {
  const normalized = (type || "").toLowerCase();
  const labels: Record<string, string> = {
    admin_recharge: "Recarga administrativa",
    plan_purchase: "Asignación de plan",
    plan_assignment: "Asignación de plan",
    admin_adjustment: "Ajuste administrativo",
    job_post_publish: "Consumo por publicación",
    job_post_consume: "Consumo por publicación",
    security_study_order: "Consumo por estudio de seguridad",
    study_consume: "Consumo por estudio de seguridad",
    boost_consume: "Consumo de potenciador",
  };
  if (labels[normalized]) return labels[normalized];
  return type.replace(/_/g, " ");
}

export default function AdminEmpresasPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCompanyForRecharge, setSelectedCompanyForRecharge] =
    useState<Company | null>(null);
  const [selectedCompanyForHistory, setSelectedCompanyForHistory] =
    useState<Company | null>(null);
  const [isAddCompanyOpen, setIsAddCompanyOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [createCompanyError, setCreateCompanyError] = useState<string | null>(null);
  const [isCreatingCompany, setIsCreatingCompany] = useState(false);

  // Recharge Modal State
  const [selectedPlanId, setSelectedPlanId] = useState<string>(CUSTOM_RECHARGE_VALUE);
  const [deltaSecurityStudies, setDeltaSecurityStudies] = useState<number>(0);
  const [deltaJobPosts, setDeltaJobPosts] = useState<number>(0);
  const [deltaFeatured, setDeltaFeatured] = useState<number>(0);
  const [deltaUrgent, setDeltaUrgent] = useState<number>(0);
  const [deltaFlash, setDeltaFlash] = useState<number>(0);
  const [deltaConfidential, setDeltaConfidential] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(0);
  const [rechargeNotes, setRechargeNotes] = useState<string>("");
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // History Modal State
  const [historyRows, setHistoryRows] = useState<CompanyCreditTransaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // New Company Form State
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyNit, setNewCompanyNit] = useState("");
  const [newCompanyLicense, setNewCompanyLicense] = useState("");
  const [newCompanyCity, setNewCompanyCity] = useState("Bogotá D.C.");
  const [newCompanyContact, setNewCompanyContact] = useState("");
  const [newCompanyPhone, setNewCompanyPhone] = useState("");
  const [newCompanyInitialCredits, setNewCompanyInitialCredits] = useState(5);

  const activePlans = plans.filter((p) => p.is_active !== false);

  useEffect(() => {
    async function loadData() {
      try {
        const supabase = createClient();

        const [companiesRes, profilesRes, loadedPlans] = await Promise.all([
          supabase
            .from("companies")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase.from("profiles").select("*").eq("role", "company"),
          fetchSubscriptionPlans(supabase),
        ]);

        if (loadedPlans && loadedPlans.length > 0) {
          setPlans(loadedPlans);
        }

        if (companiesRes.error) {
          console.error("Error loading companies:", companiesRes.error);
          setPageError(
            `No se pudo cargar el listado de empresas: ${companiesRes.error.message}`
          );
          setCompanies([]);
          return;
        }

        const data = companiesRes.data;
        const companyProfiles = profilesRes.data;
        const currentCompanies: Company[] = Array.isArray(data)
          ? [...(data as Company[])]
          : [];

        if (companyProfiles && companyProfiles.length > 0) {
          for (const prof of companyProfiles) {
            const alreadyInCompanies = currentCompanies.some(
              (c) => c.owner_id === prof.id
            );
            if (!alreadyInCompanies) {
              const { data: insertedComp, error: autoInsertErr } = await supabase
                .from("companies")
                .insert({
                  owner_id: prof.id,
                  company_name: prof.full_name || "Empresa Registrada",
                  nit: `NIT-${prof.id.slice(0, 8)}`,
                  city: "Bogotá D.C.",
                  contact_person: prof.full_name || "Contacto Principal",
                  contact_phone: prof.phone_whatsapp || "3000000000",
                  is_verified_company: false,
                  plan_name: "basico",
                  credits_security_studies: 0,
                })
                .select("*")
                .maybeSingle();

              if (autoInsertErr) {
                console.error(
                  "Error sincronizando registro inicial de empresa:",
                  autoInsertErr
                );
              } else if (insertedComp) {
                currentCompanies.unshift(insertedComp as Company);
              }
            }
          }
        }

        setCompanies(currentCompanies);
      } catch (err: any) {
        console.error("Error inesperado cargando empresas:", err);
        setPageError(
          `Error al cargar las empresas registradas: ${err?.message || "Intenta recargar la página."}`
        );
        setCompanies([]);
      }
    }

    loadData();
  }, []);

  useEffect(() => {
    if (
      !selectedCompanyForRecharge &&
      !selectedCompanyForHistory &&
      !isAddCompanyOpen
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedCompanyForRecharge && !isProcessing) {
          setSelectedCompanyForRecharge(null);
        }
        if (selectedCompanyForHistory) {
          setSelectedCompanyForHistory(null);
        }
        if (isAddCompanyOpen) {
          setIsAddCompanyOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedCompanyForRecharge,
    selectedCompanyForHistory,
    isAddCompanyOpen,
    isProcessing,
  ]);

  const syncCompanies = (updated: Company[]) => {
    setCompanies(updated);
  };

  const resolvePlanDisplayName = (planKey: string): string => {
    const matched = plans.find(
      (p) =>
        p.id === planKey ||
        p.name.toLowerCase() === (planKey || "").toLowerCase()
    );
    if (matched) return matched.name;
    return (planKey || "Sin plan").replace(/_/g, " ");
  };

  const applyPlanSelection = (planIdValue: string) => {
    setSelectedPlanId(planIdValue);
    setRechargeError(null);

    if (planIdValue === CUSTOM_RECHARGE_VALUE) {
      setDurationDays(0);
      return;
    }

    const plan = activePlans.find((p) => p.id === planIdValue);
    if (plan) {
      setDeltaSecurityStudies(plan.credits ?? 0);
      setDeltaJobPosts(plan.job_posts_credits ?? 0);
      setDeltaFeatured(plan.featured_credits ?? 0);
      setDeltaUrgent(plan.urgent_credits ?? 0);
      setDeltaFlash(plan.flash_credits ?? 0);
      setDeltaConfidential(plan.confidential_credits ?? 0);
      setDurationDays(plan.duration_days ?? 30);
    }
  };

  const openRechargeModal = (comp: Company) => {
    setSelectedCompanyForRecharge(comp);
    setRechargeError(null);
    setRechargeNotes("");

    const matchedPlan = activePlans.find(
      (p) =>
        p.id === comp.plan_name ||
        p.name.toLowerCase() === (comp.plan_name || "").toLowerCase()
    );

    if (matchedPlan) {
      setSelectedPlanId(matchedPlan.id);
      setDeltaSecurityStudies(matchedPlan.credits ?? 0);
      setDeltaJobPosts(matchedPlan.job_posts_credits ?? 0);
      setDeltaFeatured(matchedPlan.featured_credits ?? 0);
      setDeltaUrgent(matchedPlan.urgent_credits ?? 0);
      setDeltaFlash(matchedPlan.flash_credits ?? 0);
      setDeltaConfidential(matchedPlan.confidential_credits ?? 0);
      setDurationDays(matchedPlan.duration_days ?? 30);
    } else {
      setSelectedPlanId(CUSTOM_RECHARGE_VALUE);
      setDeltaSecurityStudies(0);
      setDeltaJobPosts(0);
      setDeltaFeatured(0);
      setDeltaUrgent(0);
      setDeltaFlash(0);
      setDeltaConfidential(0);
      setDurationDays(0);
    }
  };

  const openHistoryModal = async (comp: Company) => {
    setSelectedCompanyForHistory(comp);
    setHistoryRows([]);
    setHistoryError(null);
    setLoadingHistory(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("company_credit_transactions")
        .select("*")
        .eq("company_id", comp.id)
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) {
        setHistoryError(
          `No se pudo cargar el historial financiero: ${error.message}`
        );
      } else {
        setHistoryRows(Array.isArray(data) ? (data as CompanyCreditTransaction[]) : []);
      }
    } catch (err: any) {
      setHistoryError(
        `Error de red al consultar movimientos: ${err?.message || "Intenta nuevamente."}`
      );
    } finally {
      setLoadingHistory(false);
    }
  };

  const parseIntSafe = (raw: string): number => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, parsed);
  };

  // Toggle Verification Switch (validación real en BD sin falsos éxitos)
  const handleToggleVerification = async (companyId: string) => {
    const target = companies.find((c) => c.id === companyId);
    if (!target) return;

    const nextStatusForDb = !target.is_verified_company;
    setPageError(null);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("companies")
        .update({ is_verified_company: nextStatusForDb })
        .eq("id", companyId);

      if (error) {
        console.error("Error updating company verification:", error);
        setPageError(
          `No se pudo actualizar la verificación de "${target.company_name}": ${error.message}`
        );
        return;
      }

      const updated = companies.map((c) =>
        c.id === companyId ? { ...c, is_verified_company: nextStatusForDb } : c
      );
      syncCompanies(updated);

      setNotification(
        nextStatusForDb
          ? `Empresa "${target.company_name}" verificada ante SuperVigilancia (Sello Verificado Activo).`
          : `Sello de verificación removido para "${target.company_name}".`
      );
      setTimeout(() => setNotification(null), 3500);
    } catch (err: any) {
      console.error("Exception updating company verification:", err);
      setPageError(
        `Error de conexión al actualizar la verificación de "${target.company_name}": ${
          err?.message || "Intenta nuevamente."
        }`
      );
    }
  };

  // Handle Atomic RPC Recharge Confirmation
  const handleConfirmRecharge = async () => {
    if (!selectedCompanyForRecharge) return;

    const selectedPlanObj =
      selectedPlanId !== CUSTOM_RECHARGE_VALUE
        ? activePlans.find((p) => p.id === selectedPlanId) || null
        : null;

    const totalDelta =
      deltaSecurityStudies +
      deltaJobPosts +
      deltaFeatured +
      deltaUrgent +
      deltaFlash +
      deltaConfidential;

    if (!selectedPlanObj && totalDelta <= 0 && durationDays <= 0) {
      setRechargeError(
        "Ingresa al menos una cuota mayor a 0 o selecciona un plan comercial antes de confirmar."
      );
      return;
    }

    setIsProcessing(true);
    setRechargeError(null);

    const targetCompany = selectedCompanyForRecharge;

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc(
        "admin_recharge_company_credits",
        {
          p_company_id: targetCompany.id,
          p_plan_id: selectedPlanObj ? selectedPlanObj.id : null,
          p_plan_name: selectedPlanObj ? selectedPlanObj.name : null,
          p_delta_security_studies: deltaSecurityStudies,
          p_delta_job_posts: deltaJobPosts,
          p_delta_featured: deltaFeatured,
          p_delta_urgent: deltaUrgent,
          p_delta_flash: deltaFlash,
          p_delta_confidential: deltaConfidential,
          p_duration_days: durationDays > 0 ? durationDays : null,
          p_notes: rechargeNotes.trim() || null,
        }
      );

      const rpcResult = Array.isArray(data) ? data[0] : data;

      if (error || !rpcResult?.ok) {
        setRechargeError(
          error?.message ||
            rpcResult?.error ||
            "No se pudo acreditar el movimiento en Supabase. No se realizaron cambios en los saldos."
        );
        return;
      }

      const returnedCompany = rpcResult.company || {};
      const updated = companies.map((c) => {
        if (c.id === targetCompany.id) {
          return {
            ...c,
            plan_name: returnedCompany.plan_name ?? c.plan_name,
            credits_security_studies:
              returnedCompany.credits_security_studies ??
              c.credits_security_studies,
            credits_job_posts:
              returnedCompany.credits_job_posts ?? c.credits_job_posts,
            credits_featured:
              returnedCompany.credits_featured ?? c.credits_featured,
            credits_urgent: returnedCompany.credits_urgent ?? c.credits_urgent,
            credits_flash: returnedCompany.credits_flash ?? c.credits_flash,
            credits_confidential:
              returnedCompany.credits_confidential ?? c.credits_confidential,
            plan_expires_at:
              returnedCompany.plan_expires_at !== undefined
                ? returnedCompany.plan_expires_at
                : c.plan_expires_at,
          };
        }
        return c;
      });

      syncCompanies(updated);

      const appliedLabel = selectedPlanObj
        ? `plan "${selectedPlanObj.name}"`
        : "recarga personalizada";
      setNotification(
        `Operación aplicada con éxito para "${targetCompany.company_name}" (${appliedLabel}). Saldos actualizados en base de datos.`
      );
      setSelectedCompanyForRecharge(null);
      setTimeout(() => setNotification(null), 4500);
    } catch (err: any) {
      setRechargeError(
        `Error de conexión al ejecutar la recarga: ${err?.message || "Intenta nuevamente."}`
      );
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Create Company (inserta siempre con 0 créditos y acredita inicial vía RPC del ledger)
  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCompanyName.trim();
    const cleanNit = newCompanyNit.trim();
    if (!cleanName || !cleanNit || isCreatingCompany) return;

    setCreateCompanyError(null);
    setPageError(null);
    setIsCreatingCompany(true);

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user?.id) {
        setCreateCompanyError(
          "No se pudo validar tu sesión de administrador. Recarga la página e intenta nuevamente."
        );
        return;
      }

      const { data: inserted, error: insertError } = await supabase
        .from("companies")
        .insert({
          owner_id: user.id,
          company_name: cleanName,
          nit: cleanNit,
          supervigilancia_license:
            newCompanyLicense.trim() || "En proceso de validación",
          city: newCompanyCity,
          contact_person: newCompanyContact.trim() || "Gerencia de Selección",
          contact_phone: newCompanyPhone.trim() || "3000000000",
          is_verified_company: true,
          plan_name: "basico",
          credits_security_studies: 0,
        })
        .select("*")
        .single();

      if (insertError || !inserted) {
        console.error("Error creating company in Supabase:", insertError);
        setCreateCompanyError(
          `No se pudo registrar la empresa en Supabase: ${
            insertError?.message || "Verifica los campos e intenta nuevamente."
          }`
        );
        return;
      }

      let finalCompany: Company = inserted as Company;
      const requestedInitialCredits = Math.max(
        0,
        Math.floor(Number(newCompanyInitialCredits) || 0)
      );
      let rechargeWarning: string | null = null;

      if (requestedInitialCredits > 0) {
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          "admin_recharge_company_credits",
          {
            p_company_id: inserted.id,
            p_plan_id: null,
            p_plan_name: null,
            p_delta_security_studies: requestedInitialCredits,
            p_delta_job_posts: 0,
            p_delta_featured: 0,
            p_delta_urgent: 0,
            p_delta_flash: 0,
            p_delta_confidential: 0,
            p_duration_days: null,
            p_notes:
              "Acreditación inicial trazada al crear empresa desde el panel administrativo.",
          }
        );

        const rpcResult = Array.isArray(rpcData) ? rpcData[0] : rpcData;
        if (rpcError || !rpcResult?.ok) {
          console.error(
            "Error crediting initial security studies via RPC:",
            rpcError || rpcResult
          );
          rechargeWarning = `La empresa "${finalCompany.company_name}" fue creada con 0 créditos porque la recarga inicial no pudo aplicarse (${
            rpcError?.message || rpcResult?.error || "error en ledger"
          }). Recarga los créditos manualmente desde la tabla.`;
        } else if (rpcResult?.company) {
          finalCompany = {
            ...finalCompany,
            plan_name: rpcResult.company.plan_name ?? finalCompany.plan_name,
            credits_security_studies:
              rpcResult.company.credits_security_studies ??
              requestedInitialCredits,
            credits_job_posts:
              rpcResult.company.credits_job_posts ??
              finalCompany.credits_job_posts,
            credits_featured:
              rpcResult.company.credits_featured ??
              finalCompany.credits_featured,
            credits_urgent:
              rpcResult.company.credits_urgent ?? finalCompany.credits_urgent,
            credits_flash:
              rpcResult.company.credits_flash ?? finalCompany.credits_flash,
            credits_confidential:
              rpcResult.company.credits_confidential ??
              finalCompany.credits_confidential,
            plan_expires_at:
              rpcResult.company.plan_expires_at !== undefined
                ? rpcResult.company.plan_expires_at
                : finalCompany.plan_expires_at,
          };
        } else {
          finalCompany = {
            ...finalCompany,
            credits_security_studies: requestedInitialCredits,
          };
        }
      }

      syncCompanies([finalCompany, ...companies]);

      setIsAddCompanyOpen(false);
      setNewCompanyName("");
      setNewCompanyNit("");
      setNewCompanyLicense("");
      setNewCompanyContact("");
      setNewCompanyPhone("");
      setNewCompanyInitialCredits(5);

      if (rechargeWarning) {
        setPageError(rechargeWarning);
      } else {
        setNotification(
          requestedInitialCredits > 0
            ? `Empresa "${finalCompany.company_name}" registrada con éxito y ${requestedInitialCredits} créditos trazados en el historial.`
            : `Empresa "${finalCompany.company_name}" registrada con éxito.`
        );
        setTimeout(() => setNotification(null), 4000);
      }
    } catch (err: any) {
      console.error("Exception creating company:", err);
      setCreateCompanyError(
        `Error de conexión al registrar la empresa: ${
          err?.message || "Intenta nuevamente."
        }`
      );
    } finally {
      setIsCreatingCompany(false);
    }
  };

  const filteredCompanies = companies.filter(
    (c) =>
      c.company_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.nit.includes(searchTerm) ||
      c.city.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {notification && (
        <div className="p-3.5 rounded-lg bg-slate-900 text-white text-xs font-medium flex items-center justify-between border border-slate-800 shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.75} />
            <span>{notification}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-white text-xs ml-4 shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Error Banner */}
      {pageError && (
        <div className="p-3.5 rounded-lg bg-rose-50 text-rose-800 text-xs font-medium flex items-center justify-between border border-rose-200 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
            <span>{pageError}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageError(null)}
            className="text-rose-600 hover:text-rose-800 text-xs ml-4 shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Empresas Clientes & Recarga de Créditos B2B
          </h1>
          <p className="text-xs text-slate-500 font-normal">
            Validación de personería jurídica ante SuperVigilancia, activación del Sello Verificado y asignación de saldos de poligrafía.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateCompanyError(null);
            setIsAddCompanyOpen(true);
          }}
          className="h-9 px-4 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all active:scale-[0.99]"
        >
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          <span>Registrar Empresa Cliente</span>
        </button>
      </div>

      {/* SEARCH AND FILTERS */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative flex-1 w-full max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            strokeWidth={1.75}
          />
          <input
            type="text"
            placeholder="Buscar por Razón Social, NIT o Ciudad..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-10 pl-9 pr-3 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4] transition-colors"
          />
        </div>

        <div className="text-xs text-slate-500 font-medium tabular-nums">
          Mostrando <strong className="text-slate-800 font-semibold">{filteredCompanies.length}</strong> de{" "}
          {companies.length} empresas registradas
        </div>
      </div>

      {/* COMPANIES TABLE */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="bg-slate-50/80 border-b border-slate-200/90 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Empresa / Razón Social</th>
                <th className="py-3 px-4">NIT & Licencia SuperVigilancia</th>
                <th className="py-3 px-4">Ciudad Principal</th>
                <th className="py-3 px-4">Sello Verificado</th>
                <th className="py-3 px-4">Plan y Vigencia</th>
                <th className="py-3 px-4">Saldos Disponibles</th>
                <th className="py-3 px-4 text-right">Acción B2B</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCompanies.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No se encontraron empresas con ese criterio de búsqueda.
                  </td>
                </tr>
              ) : (
                filteredCompanies.map((comp) => {
                  const formattedExpiry = formatShortDate(comp.plan_expires_at);
                  const expired = isExpiredDate(comp.plan_expires_at);
                  const jobPostsBalance = comp.credits_job_posts ?? 0;
                  const featuredBalance = comp.credits_featured ?? 0;
                  const urgentBalance = comp.credits_urgent ?? 0;
                  const flashBalance = comp.credits_flash ?? 0;
                  const confidentialBalance = comp.credits_confidential ?? 0;

                  return (
                    <tr key={comp.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Company Name */}
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>{comp.company_name}</span>
                          {comp.is_verified_company && (
                            <span
                              title="Empresa Verificada SuperVigilancia"
                              className="inline-flex items-center text-emerald-600"
                            >
                              <Shield className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Contacto: {comp.contact_person} ({comp.contact_phone})
                        </div>
                      </td>

                      {/* NIT & License */}
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                          {comp.nit}
                        </div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {comp.supervigilancia_license || "Sin licencia cargada"}
                        </div>
                      </td>

                      {/* City */}
                      <td className="py-3 px-4 text-slate-700 font-medium">
                        {comp.city}
                      </td>

                      {/* Control 1: Verification Switch */}
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleToggleVerification(comp.id)}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors border ${
                            comp.is_verified_company
                              ? "bg-emerald-50/80 text-emerald-700 border-emerald-200/70 hover:bg-emerald-100/80"
                              : "bg-slate-100 text-slate-500 border-slate-200/80 hover:bg-slate-200"
                          }`}
                          title="Clic para cambiar estado de verificación oficial"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              comp.is_verified_company ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          <span>{comp.is_verified_company ? "Verificada" : "Sin Validar"}</span>
                        </button>
                      </td>

                      {/* Plan Name & Expiry */}
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 text-xs leading-tight">
                          {resolvePlanDisplayName(comp.plan_name)}
                        </div>
                        {formattedExpiry ? (
                          <div
                            className={`mt-1 inline-flex items-center gap-1 text-[10px] font-medium tabular-nums ${
                              expired ? "text-rose-600" : "text-slate-500"
                            }`}
                          >
                            <Calendar className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                            <span>
                              {expired ? "Vencido:" : "Vigente hasta:"} {formattedExpiry}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            Sin vigencia definida
                          </div>
                        )}
                      </td>

                      {/* Credits Summary */}
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                            <span
                              className={`font-semibold ${
                                (comp.credits_security_studies ?? 0) > 0
                                  ? "text-emerald-700"
                                  : "text-rose-700"
                              }`}
                            >
                              Estudios: {comp.credits_security_studies ?? 0}
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="font-semibold text-slate-800">
                              Vacantes: {jobPostsBalance}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 font-mono tabular-nums">
                            <span>Dest: {featuredBalance}</span>
                            <span>Urg: {urgentBalance}</span>
                            <span>Flash: {flashBalance}</span>
                            <span>Conf: {confidentialBalance}</span>
                          </div>
                        </div>
                      </td>

                      {/* Control 2: History & Recharge Buttons */}
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHistoryModal(comp)}
                            className="h-8 px-2.5 rounded-md border border-slate-200/90 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                          >
                            <History className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                            <span>Historial</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openRechargeModal(comp)}
                            className="btn-primary text-xs h-8 px-3 inline-flex items-center gap-1.5 font-medium"
                          >
                            <Coins className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Recargar</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* RECHARGE CREDITS MODAL */}
      {selectedCompanyForRecharge && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Recarga de paquete B2B"
        >
          <div className="bg-white border border-slate-200/90 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl p-6 space-y-5">
            {/* Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3FA] border border-[#005DA4]/20 flex items-center justify-center text-[#0B3B70]">
                  <Coins className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                    Recarga de Créditos y Asignación de Plan B2B
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedCompanyForRecharge.company_name} (NIT: {selectedCompanyForRecharge.nit})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setSelectedCompanyForRecharge(null)}
                aria-label="Cerrar modal de recarga"
                className="text-slate-400 hover:text-slate-600 p-1 rounded-md"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {rechargeError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{rechargeError}</span>
              </div>
            )}

            {/* Current Balance */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Saldos actuales
                </span>
                <span className="text-[11px] text-slate-600 font-medium">
                  Plan: {resolvePlanDisplayName(selectedCompanyForRecharge.plan_name)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-md border border-slate-200/70">
                  <span className="text-slate-500 font-sans">Estudios</span>
                  <strong className="text-slate-900">
                    {selectedCompanyForRecharge.credits_security_studies ?? 0}
                  </strong>
                </div>
                <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-md border border-slate-200/70">
                  <span className="text-slate-500 font-sans">Vacantes</span>
                  <strong className="text-slate-900">
                    {selectedCompanyForRecharge.credits_job_posts ?? 0}
                  </strong>
                </div>
                <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-md border border-slate-200/70">
                  <span className="text-slate-500 font-sans">Destacadas</span>
                  <strong className="text-slate-900">
                    {selectedCompanyForRecharge.credits_featured ?? 0}
                  </strong>
                </div>
                <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-md border border-slate-200/70">
                  <span className="text-slate-500 font-sans">Urgentes</span>
                  <strong className="text-slate-900">
                    {selectedCompanyForRecharge.credits_urgent ?? 0}
                  </strong>
                </div>
                <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-md border border-slate-200/70">
                  <span className="text-slate-500 font-sans">Flash</span>
                  <strong className="text-slate-900">
                    {selectedCompanyForRecharge.credits_flash ?? 0}
                  </strong>
                </div>
                <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-md border border-slate-200/70">
                  <span className="text-slate-500 font-sans">Confidenciales</span>
                  <strong className="text-slate-900">
                    {selectedCompanyForRecharge.credits_confidential ?? 0}
                  </strong>
                </div>
              </div>
            </div>

            {/* Plan Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Plan Comercial Facturado
              </label>
              <select
                value={selectedPlanId}
                onChange={(e) => applyPlanSelection(e.target.value)}
                className="w-full h-10 text-xs px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4] font-medium"
              >
                <option value={CUSTOM_RECHARGE_VALUE}>
                  Recarga personalizada (sin cambiar plan)
                </option>
                {activePlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name} (${plan.price.toLocaleString("es-CO")} COP)
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500">
                Al elegir un plan se precargan automáticamente sus cuotas y vigencia. Puedes ajustar cualquier campo antes de confirmar.
              </p>
            </div>

            {/* Deltas Grid */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 block">
                Créditos a Acreditar (Deltas) y Vigencia
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Estudios / Poligrafía
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaSecurityStudies}
                    onChange={(e) => setDeltaSecurityStudies(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Vacantes Estándar
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={deltaJobPosts}
                    onChange={(e) => setDeltaJobPosts(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Ofertas Destacadas
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaFeatured}
                    onChange={(e) => setDeltaFeatured(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Se Precisa Urgente
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaUrgent}
                    onChange={(e) => setDeltaUrgent(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Publicación Flash
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaFlash}
                    onChange={(e) => setDeltaFlash(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Vacantes Confidenciales
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaConfidential}
                    onChange={(e) => setDeltaConfidential(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Vigencia a sumar (días)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    value={durationDays}
                    onChange={(e) => setDurationDays(parseIntSafe(e.target.value))}
                    className="w-full h-9 text-xs font-mono font-semibold px-3 rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
                  />
                </div>
              </div>
            </div>

            {/* Payment Reference / Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Nota o Referencia de Pago (Auditoría Financiera)
              </label>
              <input
                type="text"
                value={rechargeNotes}
                onChange={(e) => setRechargeNotes(e.target.value)}
                placeholder="Ej: Factura #1042 / Transferencia Bancolombia"
                className="w-full h-10 text-xs px-3.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4]"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setSelectedCompanyForRecharge(null)}
                className="w-1/3 h-10 text-xs rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-all active:scale-[0.99]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleConfirmRecharge}
                className="w-2/3 h-10 text-xs font-semibold rounded-full bg-[#0B3B70] hover:bg-[#082B54] disabled:opacity-60 text-white shadow-sm transition-all active:scale-[0.99]"
              >
                {isProcessing ? "Procesando acreditación..." : "Confirmar Recarga Atómica"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FINANCIAL HISTORY MODAL */}
      {selectedCompanyForHistory && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Historial de movimientos de ${selectedCompanyForHistory.company_name}`}
        >
          <div className="bg-white border border-slate-200/90 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
                  <History className="w-5 h-5 text-slate-700" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                    Historial Financiero de Créditos
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedCompanyForHistory.company_name} (Últimos 20 movimientos)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCompanyForHistory(null)}
                aria-label="Cerrar historial de créditos"
                className="text-slate-400 hover:text-slate-600 p-1 rounded-md"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {loadingHistory ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Consultando movimientos en Supabase...
              </div>
            ) : historyError ? (
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{historyError}</span>
              </div>
            ) : historyRows.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" strokeWidth={1.75} />
                <p className="text-xs text-slate-500">
                  Esta empresa aún no registra movimientos de créditos o asignaciones de plan.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {historyRows.map((tx) => {
                  const deltas = [
                    { label: "Estudios", value: tx.delta_security_studies },
                    { label: "Vacantes", value: tx.delta_job_posts },
                    { label: "Destacadas", value: tx.delta_featured },
                    { label: "Urgentes", value: tx.delta_urgent },
                    { label: "Flash", value: tx.delta_flash },
                    { label: "Confidenciales", value: tx.delta_confidential },
                  ].filter((d) => Number(d.value || 0) !== 0);

                  return (
                    <div
                      key={tx.id}
                      className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {formatTransactionType(tx.transaction_type)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {formatDateTime(tx.created_at)}
                        </span>
                      </div>

                      {deltas.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {deltas.map((d) => {
                            const isPositive = d.value > 0;
                            return (
                              <span
                                key={d.label}
                                className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold tabular-nums border ${
                                  isPositive
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                                    : "bg-rose-50 text-rose-700 border-rose-200/70"
                                }`}
                              >
                                {d.label}: {isPositive ? `+${d.value}` : d.value}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {tx.notes && (
                        <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/60">
                          Nota: {tx.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedCompanyForHistory(null)}
                className="h-9 px-4 text-xs rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors"
              >
                Cerrar Historial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD COMPANY MODAL */}
      {isAddCompanyOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar nueva empresa de seguridad"
        >
          <form
            onSubmit={handleCreateCompany}
            className="bg-white border border-slate-200/90 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3FA] border border-[#005DA4]/20 text-[#0B3B70] flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                    Registrar Nueva Empresa de Seguridad
                  </h3>
                  <p className="text-xs text-slate-500">
                    Apertura de cuenta corporativa en FuerzaVerificada
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isCreatingCompany}
                onClick={() => setIsAddCompanyOpen(false)}
                aria-label="Cerrar modal de registro de empresa"
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {createCompanyError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{createCompanyError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-medium text-slate-700 block mb-1">
                  Razón Social / Nombre Comercial *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Seguridad Nacional Proteger Ltda."
                  value={newCompanyName}
                  onChange={(e) => setNewCompanyName(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">
                  NIT (Con dígito de verificación) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="860.123.456-7"
                  value={newCompanyNit}
                  onChange={(e) => setNewCompanyNit(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">
                  Ciudad Principal
                </label>
                <select
                  value={newCompanyCity}
                  onChange={(e) => setNewCompanyCity(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-medium"
                >
                  <option value="Bogotá D.C.">Bogotá D.C.</option>
                  <option value="Medellín">Medellín</option>
                  <option value="Cali">Cali</option>
                  <option value="Barranquilla">Barranquilla</option>
                  <option value="Bucaramanga">Bucaramanga</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="font-medium text-slate-700 block mb-1">
                  Resolución / Licencia SuperVigilancia
                </label>
                <input
                  type="text"
                  placeholder="Ej. Licencia SV-01452 de 2023"
                  value={newCompanyLicense}
                  onChange={(e) => setNewCompanyLicense(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">
                  Persona de Contacto (RRHH / Operaciones)
                </label>
                <input
                  type="text"
                  placeholder="Ej. Dra. Natalia Gómez"
                  value={newCompanyContact}
                  onChange={(e) => setNewCompanyContact(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">
                  Teléfono / WhatsApp Corporativo
                </label>
                <input
                  type="text"
                  placeholder="3150000000"
                  value={newCompanyPhone}
                  onChange={(e) => setNewCompanyPhone(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">
                  Créditos Iniciales de Poligrafía/Visita
                </label>
                <input
                  type="number"
                  min="0"
                  value={newCompanyInitialCredits}
                  onChange={(e) => setNewCompanyInitialCredits(parseInt(e.target.value, 10) || 0)}
                  className="w-full h-10 px-3.5 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                />
              </div>
            </div>

            <div className="flex gap-2.5 pt-3">
              <button
                type="button"
                disabled={isCreatingCompany}
                onClick={() => setIsAddCompanyOpen(false)}
                className="btn-secondary w-1/3 h-10 text-xs disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isCreatingCompany}
                className="btn-primary w-2/3 h-10 text-xs font-medium disabled:opacity-60"
              >
                {isCreatingCompany ? "Registrando empresa..." : "Crear y Activar Empresa"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
