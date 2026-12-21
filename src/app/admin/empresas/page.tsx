"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  Plus,
  Coins,
  Search,
  AlertCircle,
  X,
  History,
  Calendar,
  FileText,
  Mail,
  Layers,
  CreditCard,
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
import { NotificationBell } from "@/components/public/NotificationBell";

const CUSTOM_RECHARGE_VALUE = "__custom__";

type CompanyTabKey = "todas" | "verificadas" | "sin_verificar" | "plan_activo";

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

function hasActiveCorporatePlan(comp: Company): boolean {
  return Boolean(comp.plan_expires_at && !isExpiredDate(comp.plan_expires_at));
}

function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

function getEffectiveBaseDate(currentExpiresAt?: string | null): Date {
  const now = new Date();
  if (currentExpiresAt) {
    const parsed = new Date(currentExpiresAt);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now.getTime()) {
      return parsed;
    }
  }
  return now;
}

function addDaysToInputDate(
  currentExpiresAt: string | null | undefined,
  days: number
): string {
  if (days <= 0) {
    if (currentExpiresAt && !isExpiredDate(currentExpiresAt)) {
      const parsed = new Date(currentExpiresAt);
      if (!Number.isNaN(parsed.getTime())) {
        return toDateInputValue(parsed);
      }
    }
    return "";
  }
  const base = getEffectiveBaseDate(currentExpiresAt);
  const next = new Date(base.getTime() + days * 86400000);
  return toDateInputValue(next);
}

function computeDurationDaysFromDateInput(
  dateStr: string,
  currentExpiresAt?: string | null
): number {
  if (!dateStr) return 0;
  const parts = dateStr.split("-").map((v) => parseInt(v, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59);
  const base = getEffectiveBaseDate(currentExpiresAt);
  const diffMs = target.getTime() - base.getTime();
  if (diffMs <= 0) return 0;
  return Math.max(1, Math.ceil(diffMs / 86400000));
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
    security_study_order: "Consumo por estudio",
    study_consume: "Consumo por estudio",
    boost_consume: "Consumo de potenciador",
  };
  if (labels[normalized]) return labels[normalized];
  return type.replace(/_/g, " ");
}

function getBoostersTotal(comp: Company): number {
  return (
    (comp.credits_featured ?? 0) +
    (comp.credits_urgent ?? 0) +
    (comp.credits_flash ?? 0) +
    (comp.credits_confidential ?? 0)
  );
}

export default function AdminEmpresasPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [ownerEmailById, setOwnerEmailById] = useState<Record<string, string>>(
    {}
  );
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [isLoading, setIsLoading] = useState(true);
  const [adminUserId, setAdminUserId] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<CompanyTabKey>("todas");
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    null
  );
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [isAddCompanyOpen, setIsAddCompanyOpen] = useState(false);

  const [notification, setNotification] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [createCompanyError, setCreateCompanyError] = useState<string | null>(
    null
  );
  const [isCreatingCompany, setIsCreatingCompany] = useState(false);
  const [togglingCompanyId, setTogglingCompanyId] = useState<string | null>(
    null
  );

  // Recharge Panel State
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    CUSTOM_RECHARGE_VALUE
  );
  const [deltaSecurityStudies, setDeltaSecurityStudies] = useState<number>(0);
  const [deltaJobPosts, setDeltaJobPosts] = useState<number>(0);
  const [deltaFeatured, setDeltaFeatured] = useState<number>(0);
  const [deltaUrgent, setDeltaUrgent] = useState<number>(0);
  const [deltaFlash, setDeltaFlash] = useState<number>(0);
  const [deltaConfidential, setDeltaConfidential] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(0);
  const [expiryDateInput, setExpiryDateInput] = useState<string>("");
  const [rechargeNotes, setRechargeNotes] = useState<string>("");
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Ledger State (company_credit_transactions)
  const [historyRows, setHistoryRows] = useState<CompanyCreditTransaction[]>(
    []
  );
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

  const activePlans = useMemo(
    () => plans.filter((p) => p.is_active !== false),
    [plans]
  );

  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      setIsLoading(true);
      try {
        const supabase = createClient();

        const [sessionRes, companiesRes, profilesRes, loadedPlans] =
          await Promise.all([
            supabase.auth.getSession(),
            supabase
              .from("companies")
              .select("*")
              .order("created_at", { ascending: false }),
            supabase.from("profiles").select("*").eq("role", "company"),
            fetchSubscriptionPlans(supabase),
          ]);

        if (!isMounted) return;

        if (sessionRes.data?.session?.user?.id) {
          setAdminUserId(sessionRes.data.session.user.id);
        }

        if (loadedPlans && loadedPlans.length > 0) {
          setPlans(loadedPlans);
        }

        const companyProfiles = profilesRes.data;
        if (Array.isArray(companyProfiles)) {
          const emailMap: Record<string, string> = {};
          companyProfiles.forEach((p: any) => {
            if (p?.id && p?.email) {
              emailMap[p.id] = p.email;
            }
          });
          setOwnerEmailById(emailMap);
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
        const currentCompanies: Company[] = Array.isArray(data)
          ? [...(data as Company[])]
          : [];

        if (companyProfiles && companyProfiles.length > 0) {
          for (const prof of companyProfiles) {
            const alreadyInCompanies = currentCompanies.some(
              (c) => c.owner_id === prof.id
            );
            if (!alreadyInCompanies) {
              const { data: insertedComp, error: autoInsertErr } =
                await supabase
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

        if (isMounted) {
          setCompanies(currentCompanies);
        }
      } catch (err: any) {
        console.error("Error inesperado cargando empresas:", err);
        if (isMounted) {
          setPageError(
            `Error al cargar las empresas registradas: ${
              err?.message || "Intenta recargar la página."
            }`
          );
          setCompanies([]);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Escape handler for modals
  useEffect(() => {
    if (!mobilePanelOpen && !isAddCompanyOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (mobilePanelOpen && !isProcessing) {
          setMobilePanelOpen(false);
        }
        if (isAddCompanyOpen && !isCreatingCompany) {
          setIsAddCompanyOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobilePanelOpen, isAddCompanyOpen, isProcessing, isCreatingCompany]);

  const syncCompanies = (updated: Company[]) => {
    setCompanies(updated);
  };

  const resolvePlanDisplayName = useCallback(
    (planKey: string): string => {
      const matched = plans.find(
        (p) =>
          p.id === planKey ||
          p.name.toLowerCase() === (planKey || "").toLowerCase()
      );
      if (matched) return matched.name;
      return (planKey || "Sin plan").replace(/_/g, " ");
    },
    [plans]
  );

  // KPIs B2B reales
  const kpis = useMemo(() => {
    const total = companies.length;
    const verified = companies.filter((c) => c.is_verified_company).length;
    const verifiedPct = total > 0 ? Math.round((verified / total) * 100) : 0;
    const activeStudyCredits = companies.reduce(
      (acc, c) => acc + Math.max(0, Number(c.credits_security_studies ?? 0)),
      0
    );
    const activeCorporatePlans = companies.filter((c) =>
      hasActiveCorporatePlan(c)
    ).length;

    return {
      total,
      verified,
      verifiedPct,
      activeStudyCredits,
      activeCorporatePlans,
    };
  }, [companies]);

  // Empresas filtradas por buscador (para conteo de pestañas)
  const searchFilteredCompanies = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return companies;
    return companies.filter(
      (c) =>
        c.company_name.toLowerCase().includes(term) ||
        c.nit.toLowerCase().includes(term) ||
        c.city.toLowerCase().includes(term)
    );
  }, [companies, searchTerm]);

  const tabCounts = useMemo(
    () => ({
      todas: searchFilteredCompanies.length,
      verificadas: searchFilteredCompanies.filter((c) => c.is_verified_company)
        .length,
      sin_verificar: searchFilteredCompanies.filter(
        (c) => !c.is_verified_company
      ).length,
      plan_activo: searchFilteredCompanies.filter((c) =>
        hasActiveCorporatePlan(c)
      ).length,
    }),
    [searchFilteredCompanies]
  );

  const filteredCompanies = useMemo(() => {
    return searchFilteredCompanies.filter((c) => {
      if (activeTab === "verificadas") return c.is_verified_company;
      if (activeTab === "sin_verificar") return !c.is_verified_company;
      if (activeTab === "plan_activo") return hasActiveCorporatePlan(c);
      return true;
    });
  }, [searchFilteredCompanies, activeTab]);

  // Empresa activa (preselecciona la primera visible en escritorio xl:)
  const activeCompany = useMemo(() => {
    if (filteredCompanies.length === 0) return null;
    if (selectedCompanyId) {
      const found = filteredCompanies.find((c) => c.id === selectedCompanyId);
      if (found) return found;
    }
    return filteredCompanies[0];
  }, [filteredCompanies, selectedCompanyId]);

  // Inicializar formulario de recarga limpio al cambiar de empresa
  const resetRechargeFormForCompany = useCallback((comp: Company | null) => {
    setSelectedPlanId(CUSTOM_RECHARGE_VALUE);
    setDeltaSecurityStudies(0);
    setDeltaJobPosts(0);
    setDeltaFeatured(0);
    setDeltaUrgent(0);
    setDeltaFlash(0);
    setDeltaConfidential(0);
    setDurationDays(0);
    setExpiryDateInput(
      comp?.plan_expires_at && !isExpiredDate(comp.plan_expires_at)
        ? toDateInputValue(new Date(comp.plan_expires_at))
        : ""
    );
    setRechargeNotes("");
    setRechargeError(null);
  }, []);

  // Cargar historial real del ledger para una empresa
  const loadCompanyHistory = useCallback(async (companyId: string) => {
    setHistoryRows([]);
    setHistoryError(null);
    setLoadingHistory(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("company_credit_transactions")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) {
        setHistoryError(
          `No se pudo cargar el historial financiero: ${error.message}`
        );
      } else {
        setHistoryRows(
          Array.isArray(data) ? (data as CompanyCreditTransaction[]) : []
        );
      }
    } catch (err: any) {
      setHistoryError(
        `Error de red al consultar movimientos: ${
          err?.message || "Intenta nuevamente."
        }`
      );
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // Sincronizar formulario + ledger cuando cambia la empresa seleccionada
  useEffect(() => {
    if (!activeCompany) {
      setHistoryRows([]);
      setHistoryError(null);
      setLoadingHistory(false);
      return;
    }

    resetRechargeFormForCompany(activeCompany);

    let cancelled = false;
    async function fetchLedger() {
      if (!activeCompany) return;
      setHistoryRows([]);
      setHistoryError(null);
      setLoadingHistory(true);

      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("company_credit_transactions")
          .select("*")
          .eq("company_id", activeCompany.id)
          .order("created_at", { ascending: false })
          .limit(20);

        if (cancelled) return;
        if (error) {
          setHistoryError(
            `No se pudo cargar el historial financiero: ${error.message}`
          );
        } else {
          setHistoryRows(
            Array.isArray(data) ? (data as CompanyCreditTransaction[]) : []
          );
        }
      } catch (err: any) {
        if (cancelled) return;
        setHistoryError(
          `Error de red al consultar movimientos: ${
            err?.message || "Intenta nuevamente."
          }`
        );
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    }

    fetchLedger();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompany?.id, resetRechargeFormForCompany]);

  const applyPlanSelection = (planIdValue: string, comp: Company | null) => {
    setSelectedPlanId(planIdValue);
    setRechargeError(null);

    if (planIdValue === CUSTOM_RECHARGE_VALUE) {
      setDurationDays(0);
      setExpiryDateInput(
        comp?.plan_expires_at && !isExpiredDate(comp.plan_expires_at)
          ? toDateInputValue(new Date(comp.plan_expires_at))
          : ""
      );
      return;
    }

    const plan = activePlans.find((p) => p.id === planIdValue);
    if (plan) {
      const days = plan.duration_days ?? 30;
      setDeltaSecurityStudies(plan.credits ?? 0);
      setDeltaJobPosts(plan.job_posts_credits ?? 0);
      setDeltaFeatured(plan.featured_credits ?? 0);
      setDeltaUrgent(plan.urgent_credits ?? 0);
      setDeltaFlash(plan.flash_credits ?? 0);
      setDeltaConfidential(plan.confidential_credits ?? 0);
      setDurationDays(days);
      setExpiryDateInput(addDaysToInputDate(comp?.plan_expires_at, days));
    }
  };

  const handleExpiryDateChange = (rawDate: string, comp: Company | null) => {
    setExpiryDateInput(rawDate);
    setRechargeError(null);
    if (!rawDate) {
      setDurationDays(0);
      return;
    }
    const calculatedDays = computeDurationDaysFromDateInput(
      rawDate,
      comp?.plan_expires_at
    );
    setDurationDays(calculatedDays);
  };

  const handleSelectCompany = (comp: Company, openMobileModal: boolean) => {
    setSelectedCompanyId(comp.id);
    if (openMobileModal) {
      setMobilePanelOpen(true);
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
    if (!target || togglingCompanyId === companyId) return;

    const nextStatusForDb = !target.is_verified_company;
    setPageError(null);
    setTogglingCompanyId(companyId);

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
    } finally {
      setTogglingCompanyId(null);
    }
  };

  // Handle Atomic RPC Recharge Confirmation
  const handleConfirmRecharge = async () => {
    if (!activeCompany) return;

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
        "Ingresa al menos una cuota mayor a 0, selecciona un plan comercial o define una nueva fecha de vigencia."
      );
      return;
    }

    setIsProcessing(true);
    setRechargeError(null);

    const targetCompany = activeCompany;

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
      let updatedTarget: Company = targetCompany;
      const updated = companies.map((c) => {
        if (c.id === targetCompany.id) {
          updatedTarget = {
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
          return updatedTarget;
        }
        return c;
      });

      syncCompanies(updated);
      resetRechargeFormForCompany(updatedTarget);
      await loadCompanyHistory(targetCompany.id);

      const appliedLabel = selectedPlanObj
        ? `plan "${selectedPlanObj.name}"`
        : "recarga personalizada";
      setNotification(
        `Operación aplicada con éxito para "${targetCompany.company_name}" (${appliedLabel}). Saldos actualizados en base de datos.`
      );
      setMobilePanelOpen(false);
      setTimeout(() => setNotification(null), 4500);
    } catch (err: any) {
      setRechargeError(
        `Error de conexión al ejecutar la recarga: ${
          err?.message || "Intenta nuevamente."
        }`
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
      setSelectedCompanyId(finalCompany.id);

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

  // Render reusable management & ledger panel (used inline on xl: and inside modal on < xl)
  const renderManagementPanel = (isModal: boolean) => {
    if (!activeCompany) {
      return (
        <div className="p-10 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
            <Coins className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h2 className="text-sm font-semibold text-slate-900">
            Selecciona una empresa para gestionar
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Haz clic en cualquier empresa de la tabla para asignar un plan
            corporativo, recargar créditos y auditar el ledger.
          </p>
        </div>
      );
    }

    const contactEmail = ownerEmailById[activeCompany.owner_id] || null;
    const boostersTotal = getBoostersTotal(activeCompany);
    const idPrefix = isModal ? "modal-emp" : "inline-emp";
    const isToggling = togglingCompanyId === activeCompany.id;

    return (
      <>
        {/* CABECERA DEL PANEL */}
        <div className="p-5 border-b border-slate-200 space-y-3 bg-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#005DA4] block">
                Gestionar Créditos y Plan
              </span>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight truncate mt-0.5">
                {activeCompany.company_name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 mt-1">
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  NIT {activeCompany.nit}
                </span>
                <span className="text-slate-300">·</span>
                <span>{activeCompany.city}</span>
              </div>
            </div>

            {isModal && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setMobilePanelOpen(false)}
                aria-label="Cerrar panel de gestión"
                className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Mail
                className="w-3.5 h-3.5 text-slate-400 shrink-0"
                strokeWidth={1.75}
              />
              <span className="truncate">
                {contactEmail || activeCompany.contact_person || "Sin correo registrado"}
              </span>
            </span>
            {activeCompany.contact_phone && (
              <span className="font-mono tabular-nums text-slate-500">
                {activeCompany.contact_phone}
              </span>
            )}
          </div>

          {/* Toggle real de Verificación NIT */}
          <label
            htmlFor={`${idPrefix}-verified-toggle`}
            className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
              activeCompany.is_verified_company
                ? "bg-emerald-50 border-emerald-200/70"
                : "bg-slate-50 border-slate-200 hover:bg-slate-100/70"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  activeCompany.is_verified_company
                    ? "text-emerald-700"
                    : "text-slate-400"
                }`}
                strokeWidth={1.75}
              />
              <span className="text-xs font-semibold text-slate-900 truncate">
                Empresa Verificada (NIT)
              </span>
            </div>
            <input
              id={`${idPrefix}-verified-toggle`}
              type="checkbox"
              checked={Boolean(activeCompany.is_verified_company)}
              disabled={isToggling}
              onChange={() => handleToggleVerification(activeCompany.id)}
              className="w-4 h-4 rounded border-slate-300 text-[#005DA4] focus:ring-[#005DA4] cursor-pointer disabled:opacity-50"
            />
          </label>
        </div>

        {/* CUERPO DEL PANEL */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {rechargeError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200/70 text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle
                className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span>{rechargeError}</span>
            </div>
          )}

          {/* MINI-GRID DE 3 COLUMNAS: SALDOS ACTUALES REALES */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Saldos Actuales
              </span>
              <span className="text-[11px] font-medium text-slate-600">
                Plan: {resolvePlanDisplayName(activeCompany.plan_name)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">
                  Vacantes
                </span>
                <strong className="mt-1 text-lg font-bold text-slate-900 font-mono tabular-nums block leading-none">
                  {activeCompany.credits_job_posts ?? 0}
                </strong>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">
                  Estudios
                </span>
                <strong className="mt-1 text-lg font-bold text-[#005DA4] font-mono tabular-nums block leading-none">
                  {activeCompany.credits_security_studies ?? 0}
                </strong>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">
                  Potenciadores
                </span>
                <strong className="mt-1 text-lg font-bold text-slate-900 font-mono tabular-nums block leading-none">
                  {boostersTotal}
                </strong>
                <span className="mt-1 text-[10px] font-mono tabular-nums text-slate-500 block">
                  D:{activeCompany.credits_featured ?? 0} U:
                  {activeCompany.credits_urgent ?? 0} F:
                  {activeCompany.credits_flash ?? 0} C:
                  {activeCompany.credits_confidential ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* FORMULARIO DE RECARGA AUDITABLE */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            {/* Selector de Plan Corporativo */}
            <div className="space-y-1.5">
              <label
                htmlFor={`${idPrefix}-plan-select`}
                className="text-xs font-semibold text-slate-900 block"
              >
                Plan Corporativo
              </label>
              <select
                id={`${idPrefix}-plan-select`}
                value={selectedPlanId}
                onChange={(e) =>
                  applyPlanSelection(e.target.value, activeCompany)
                }
                className="w-full h-9 text-xs px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] font-medium"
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
            </div>

            {/* Fecha de vencimiento */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`${idPrefix}-expiry-date`}
                  className="text-xs font-semibold text-slate-900"
                >
                  Fecha de Vencimiento del Plan
                </label>
                {durationDays > 0 && (
                  <span className="text-[11px] font-mono tabular-nums font-medium text-[#005DA4] bg-[#EFF6FF] border border-blue-200/70 px-2 py-0.5 rounded-md whitespace-nowrap">
                    +{durationDays} días
                  </span>
                )}
              </div>
              <input
                id={`${idPrefix}-expiry-date`}
                type="date"
                value={expiryDateInput}
                onChange={(e) =>
                  handleExpiryDateChange(e.target.value, activeCompany)
                }
                className="w-full h-9 text-xs font-mono tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
              />
            </div>

            {/* Grid de 2 columnas para sumar las 6 bolsas */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-900 block">
                Sumar Créditos por Bolsa (Deltas)
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${idPrefix}-delta-jobs`}
                    className="text-[11px] font-medium text-slate-600 block mb-1"
                  >
                    Vacantes
                  </label>
                  <input
                    id={`${idPrefix}-delta-jobs`}
                    type="number"
                    min={0}
                    max={5000}
                    value={deltaJobPosts}
                    onChange={(e) =>
                      setDeltaJobPosts(parseIntSafe(e.target.value))
                    }
                    className="w-full h-9 text-xs font-mono font-semibold tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-delta-studies`}
                    className="text-[11px] font-medium text-slate-600 block mb-1"
                  >
                    Estudios de Confiabilidad
                  </label>
                  <input
                    id={`${idPrefix}-delta-studies`}
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaSecurityStudies}
                    onChange={(e) =>
                      setDeltaSecurityStudies(parseIntSafe(e.target.value))
                    }
                    className="w-full h-9 text-xs font-mono font-semibold tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-delta-featured`}
                    className="text-[11px] font-medium text-slate-600 block mb-1"
                  >
                    Destacadas
                  </label>
                  <input
                    id={`${idPrefix}-delta-featured`}
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaFeatured}
                    onChange={(e) =>
                      setDeltaFeatured(parseIntSafe(e.target.value))
                    }
                    className="w-full h-9 text-xs font-mono font-semibold tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-delta-urgent`}
                    className="text-[11px] font-medium text-slate-600 block mb-1"
                  >
                    Urgentes
                  </label>
                  <input
                    id={`${idPrefix}-delta-urgent`}
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaUrgent}
                    onChange={(e) =>
                      setDeltaUrgent(parseIntSafe(e.target.value))
                    }
                    className="w-full h-9 text-xs font-mono font-semibold tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-delta-flash`}
                    className="text-[11px] font-medium text-slate-600 block mb-1"
                  >
                    Flash
                  </label>
                  <input
                    id={`${idPrefix}-delta-flash`}
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaFlash}
                    onChange={(e) =>
                      setDeltaFlash(parseIntSafe(e.target.value))
                    }
                    className="w-full h-9 text-xs font-mono font-semibold tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-delta-confidential`}
                    className="text-[11px] font-medium text-slate-600 block mb-1"
                  >
                    Confidenciales
                  </label>
                  <input
                    id={`${idPrefix}-delta-confidential`}
                    type="number"
                    min={0}
                    max={1000}
                    value={deltaConfidential}
                    onChange={(e) =>
                      setDeltaConfidential(parseIntSafe(e.target.value))
                    }
                    className="w-full h-9 text-xs font-mono font-semibold tabular-nums px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                  />
                </div>
              </div>
            </div>

            {/* Referencia de pago / Nota contable */}
            <div className="space-y-1.5">
              <label
                htmlFor={`${idPrefix}-notes`}
                className="text-xs font-semibold text-slate-900 block"
              >
                Referencia de pago / Nota contable
              </label>
              <input
                id={`${idPrefix}-notes`}
                type="text"
                value={rechargeNotes}
                onChange={(e) => setRechargeNotes(e.target.value)}
                placeholder="Ej: Factura #1042 / Transferencia Bancolombia"
                className="w-full h-9 text-xs px-3 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
              />
            </div>
          </div>

          {/* BLOQUE COMPACTO: ÚLTIMOS MOVIMIENTOS (LEDGER) */}
          <div className="space-y-2.5 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <History
                  className="w-3.5 h-3.5 text-slate-500"
                  strokeWidth={1.75}
                />
                <h3 className="text-xs font-semibold text-slate-900">
                  Últimos Movimientos (Ledger)
                </h3>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {historyRows.length} reg.
              </span>
            </div>

            {loadingHistory ? (
              <div className="py-5 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200/80">
                Consultando movimientos en Supabase...
              </div>
            ) : historyError ? (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200/70 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle
                  className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span>{historyError}</span>
              </div>
            ) : historyRows.length === 0 ? (
              <div className="py-5 px-4 text-center space-y-1 bg-slate-50 rounded-lg border border-slate-200/80">
                <FileText
                  className="w-5 h-5 text-slate-400 mx-auto"
                  strokeWidth={1.75}
                />
                <p className="text-xs text-slate-500">
                  Esta empresa aún no registra movimientos en el ledger.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
                {historyRows.map((tx) => {
                  const deltas = [
                    { label: "Vac.", value: tx.delta_job_posts },
                    { label: "Est.", value: tx.delta_security_studies },
                    { label: "Dest.", value: tx.delta_featured },
                    { label: "Urg.", value: tx.delta_urgent },
                    { label: "Flash", value: tx.delta_flash },
                    { label: "Conf.", value: tx.delta_confidential },
                  ].filter((d) => Number(d.value || 0) !== 0);

                  return (
                    <div
                      key={tx.id}
                      className="p-3 bg-white space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">
                          {formatTransactionType(tx.transaction_type)}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                          {formatDateTime(tx.created_at)}
                        </span>
                      </div>

                      {deltas.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {deltas.map((d) => {
                            const isPositive = d.value > 0;
                            return (
                              <span
                                key={d.label}
                                className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold tabular-nums border whitespace-nowrap ${
                                  isPositive
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200/70"
                                    : "bg-rose-50 text-rose-800 border-rose-200/70"
                                }`}
                              >
                                {d.label} {isPositive ? `+${d.value}` : d.value}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {tx.notes && (
                        <p className="text-[11px] text-slate-500 leading-snug">
                          {tx.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* PIE FIJO */}
        <div className="bg-slate-50 border-t border-slate-200 p-5 flex items-center justify-end gap-3 mt-auto shrink-0">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => {
              resetRechargeFormForCompany(activeCompany);
              if (isModal) setMobilePanelOpen(false);
            }}
            className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
          >
            {isModal ? "Cancelar" : "Limpiar"}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirmRecharge}
            className="h-9 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
          >
            <Coins className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>
              {isProcessing ? "Procesando..." : "Aplicar Recarga"}
            </span>
          </button>
        </div>
      </>
    );
  };

  return (
    <div className="min-w-0 flex flex-col">
      {/* HEADER SUPERIOR BLANCO STICKY */}
      <header className="sticky top-0 z-20 min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 leading-tight">
            Empresas y Créditos B2B
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Verificación NIT, control de planes corporativos y recargas auditables
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {/* Buscador compacto */}
          <div className="relative flex-1 sm:flex-initial sm:w-64 min-w-[200px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              placeholder="Razón social o NIT..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Buscar empresas por razón social o NIT"
              className="w-full h-9 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* NotificationBell real en escritorio */}
          {adminUserId && (
            <div className="hidden lg:flex items-center shrink-0">
              <NotificationBell userId={adminUserId} />
            </div>
          )}

          {/* Botón Primario Registrar Empresa */}
          <button
            type="button"
            onClick={() => {
              setCreateCompanyError(null);
              setIsAddCompanyOpen(true);
            }}
            className="h-9 px-3.5 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>Registrar Empresa</span>
          </button>
        </div>
      </header>

      {/* CONTENEDOR INTERNO */}
      <div className="p-4 sm:p-6 flex flex-col gap-6 min-w-0">
        {/* Toast Notification */}
        {notification && (
          <div className="p-3.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-medium flex items-center justify-between gap-3 border border-emerald-200/70">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2
                className="w-4 h-4 text-emerald-600 shrink-0"
                strokeWidth={1.75}
              />
              <span>{notification}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-emerald-700 hover:text-emerald-900 text-xs font-semibold whitespace-nowrap"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Error Banner */}
        {pageError && (
          <div className="p-3.5 rounded-xl bg-rose-50 text-rose-800 text-xs font-medium flex items-center justify-between gap-3 border border-rose-200/70">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle
                className="w-4 h-4 text-rose-600 shrink-0"
                strokeWidth={1.75}
              />
              <span>{pageError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPageError(null)}
              className="text-rose-700 hover:text-rose-900 text-xs font-semibold whitespace-nowrap"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* FILA DE 4 KPIs B2B REALES */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1: Empresas Registradas */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Empresas Registradas
              </span>
              <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.total}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Cuentas corporativas en plataforma
            </p>
          </div>

          {/* KPI 2: Empresas Verificadas (NIT) */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Empresas Verificadas (NIT)
              </span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.verified}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              <span className="text-emerald-700 font-medium">
                {kpis.verifiedPct}%
              </span>{" "}
              del total registrado
            </p>
          </div>

          {/* KPI 3: Créditos de Estudios Activos */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Créditos de Estudios Activos
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.activeStudyCredits}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Saldo consolidado disponible
            </p>
          </div>

          {/* KPI 4: Planes Corporativos Vigentes */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Planes Corporativos Vigentes
              </span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.activeCorporatePlans}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Suscripciones con vigencia activa
            </p>
          </div>
        </div>

        {/* ÁREA PRINCIPAL: TABLA B2B + PANEL LATERAL */}
        <div className="flex flex-col xl:flex-row items-start gap-6 min-w-0">
          {/* IZQUIERDA: PESTAÑAS Y TABLA RESPONSIVA */}
          <section className="w-full xl:flex-1 min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Barra superior de pestañas + contador */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Filtrar empresas"
              >
                {(
                  [
                    { key: "todas", label: "Todas", count: tabCounts.todas },
                    {
                      key: "verificadas",
                      label: "Verificadas",
                      count: tabCounts.verificadas,
                    },
                    {
                      key: "sin_verificar",
                      label: "Sin Verificar",
                      count: tabCounts.sin_verificar,
                    },
                    {
                      key: "plan_activo",
                      label: "Con Plan Activo",
                      count: tabCounts.plan_activo,
                    },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.key)}
                      className={`h-8 px-2.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-colors border ${
                        active
                          ? "bg-[#EFF6FF] text-[#005DA4] border-blue-200/70 font-semibold"
                          : "bg-white text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900 font-medium"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                          active
                            ? "bg-white text-[#005DA4]"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                {filteredCompanies.length}{" "}
                {filteredCompanies.length === 1 ? "empresa" : "empresas"}
              </span>
            </div>

            {/* Tabla Responsiva */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Empresa</th>
                    <th className="py-3 px-4">Verificación</th>
                    <th className="py-3 px-4">Plan y Vigencia</th>
                    <th className="py-3 px-4">Saldos</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-12 px-4 text-center text-slate-500 text-xs"
                      >
                        Cargando empresas registradas desde Supabase...
                      </td>
                    </tr>
                  ) : filteredCompanies.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-12 px-4 text-center text-slate-500 text-xs"
                      >
                        No se encontraron empresas con este filtro o criterio de
                        búsqueda.
                      </td>
                    </tr>
                  ) : (
                    filteredCompanies.map((comp) => {
                      const isRowActive = activeCompany?.id === comp.id;
                      const formattedExpiry = formatShortDate(
                        comp.plan_expires_at
                      );
                      const expired = isExpiredDate(comp.plan_expires_at);
                      const jobPostsBalance = comp.credits_job_posts ?? 0;
                      const studiesBalance = comp.credits_security_studies ?? 0;
                      const boostersTotal = getBoostersTotal(comp);

                      return (
                        <tr
                          key={comp.id}
                          onClick={() => handleSelectCompany(comp, true)}
                          className={`transition-colors cursor-pointer ${
                            isRowActive
                              ? "bg-slate-50"
                              : "bg-white hover:bg-slate-50/70"
                          }`}
                        >
                          {/* Empresa (Razón social, NIT y ciudad) */}
                          <td
                            className={`py-3.5 px-4 border-l-2 ${
                              isRowActive
                                ? "border-l-[#005DA4]"
                                : "border-l-transparent"
                            }`}
                          >
                            <div className="font-semibold text-slate-900">
                              {comp.company_name}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span>NIT {comp.nit}</span>
                              <span className="text-slate-300 font-sans">·</span>
                              <span className="font-sans">{comp.city}</span>
                            </div>
                          </td>

                          {/* Verificación */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {comp.is_verified_company ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                Verificada
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                Pendiente
                              </span>
                            )}
                          </td>

                          {/* Plan y Vigencia */}
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-800 leading-tight">
                              {resolvePlanDisplayName(comp.plan_name)}
                            </div>
                            {formattedExpiry ? (
                              <div
                                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-mono tabular-nums whitespace-nowrap ${
                                  expired ? "text-rose-700" : "text-slate-500"
                                }`}
                              >
                                <Calendar
                                  className="w-3 h-3 shrink-0"
                                  strokeWidth={1.75}
                                />
                                <span>
                                  {expired ? "Vencido" : "Hasta"}{" "}
                                  {formattedExpiry}
                                </span>
                              </div>
                            ) : (
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                Sin vigencia
                              </div>
                            )}
                          </td>

                          {/* Saldos (Vac., Est. y Potenciadores) */}
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-medium whitespace-nowrap">
                                Vac. {jobPostsBalance}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-semibold whitespace-nowrap ${
                                  studiesBalance > 0
                                    ? "bg-[#EFF6FF] text-[#005DA4]"
                                    : "bg-rose-50 text-rose-800"
                                }`}
                              >
                                Est. {studiesBalance}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 whitespace-nowrap">
                                Pot. {boostersTotal}
                              </span>
                            </div>
                          </td>

                          {/* Acciones */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectCompany(comp, true);
                              }}
                              className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                                isRowActive
                                  ? "bg-[#EFF6FF] text-[#005DA4] border-blue-200/70 font-semibold"
                                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                              }`}
                            >
                              Recargar / Gestionar
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* DERECHA: PANEL LATERAL EN ESCRITORIO (xl:) */}
          <aside className="hidden xl:flex w-[440px] shrink-0 bg-white border border-slate-200 rounded-xl overflow-hidden flex-col sticky top-20 max-h-[calc(100vh-6rem)]">
            {renderManagementPanel(false)}
          </aside>
        </div>
      </div>

      {/* DRAWER / MODAL ACCESIBLE EN PANTALLAS < xl */}
      {mobilePanelOpen && activeCompany && (
        <div
          className="xl:hidden fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Gestionar créditos y plan de ${activeCompany.company_name}`}
        >
          <div
            className="fixed inset-0"
            onClick={() => !isProcessing && setMobilePanelOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col">
            {renderManagementPanel(true)}
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR NUEVA EMPRESA */}
      {isAddCompanyOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar nueva empresa de seguridad"
        >
          <div
            className="fixed inset-0"
            onClick={() => !isCreatingCompany && setIsAddCompanyOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleCreateCompany}
            className="relative z-10 bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl flex flex-col"
          >
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                    Registrar Nueva Empresa de Seguridad
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Apertura de cuenta corporativa en FuerzaVerificada
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isCreatingCompany}
                onClick={() => setIsAddCompanyOpen(false)}
                aria-label="Cerrar modal de registro de empresa"
                className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {createCompanyError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200/70 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle
                    className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                  />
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
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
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
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="font-medium text-slate-700 block mb-1">
                    Ciudad Principal
                  </label>
                  <select
                    value={newCompanyCity}
                    onChange={(e) => setNewCompanyCity(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] font-medium"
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
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] tabular-nums"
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
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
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
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] font-mono tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="font-medium text-slate-700 block mb-1">
                    Créditos Iniciales de Estudios de Confiabilidad
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newCompanyInitialCredits}
                    onChange={(e) =>
                      setNewCompanyInitialCredits(
                        parseInt(e.target.value, 10) || 0
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] font-mono font-semibold tabular-nums"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    La empresa se crea con 0 créditos base y cualquier saldo
                    inicial se acredita mediante la RPC auditable del ledger.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 p-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isCreatingCompany}
                onClick={() => setIsAddCompanyOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isCreatingCompany}
                className="h-9 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                {isCreatingCompany
                  ? "Registrando empresa..."
                  : "Crear y Activar Empresa"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
