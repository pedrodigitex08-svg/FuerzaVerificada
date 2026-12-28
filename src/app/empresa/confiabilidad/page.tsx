"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  Download,
  Search,
  PlusCircle,
  X,
  UserCheck,
  Users,
  MapPin,
  Lock,
  ArrowRight,
  MessageCircle,
  AlertCircle,
  CheckCircle2,
  Briefcase,
  FileCheck2,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { SecurityStudyStatus } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import { formatSecurityRoleLabel } from "@/lib/utils/roleNormalizer";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";
import {
  PartialReliabilityResult,
  PartialReliabilityResultModal,
} from "@/components/empresa/PartialReliabilityResultModal";

interface ReliabilityOrderItem {
  id: string;
  candidate_id: string | null;
  evaluated_name: string;
  evaluated_national_id: string;
  evaluated_city: string | null;
  is_external: boolean;
  status: SecurityStudyStatus;
  verdict_bucket: "favorable" | "no_favorable" | "en_validacion";
  executive_summary: string;
  notes: string | null;
  report_pdf_url: string | null;
  created_at_iso: string;
  created_at_display: string;
}

interface CompanyApplicantOption {
  candidate_id: string;
  application_id: string;
  full_name: string;
  national_id: string;
  city: string;
  primary_role: string;
  job_title: string;
}

type StatusFilterKey = "todos" | "en_validacion" | "favorable" | "no_favorable";
type OriginFilterKey = "todos" | "postulante" | "externo";
type ModalTabKey = "externo" | "postulante";

function isReliabilityStudyOrder(raw: {
  study_type?: string | null;
  include_background_check?: boolean | null;
  include_background_study?: boolean | null;
  include_polygraph?: boolean | null;
  include_home_visit?: boolean | null;
}): boolean {
  if (raw.study_type === "verificacion_antecedentes") return true;
  const hasBg = Boolean(
    raw.include_background_check ?? raw.include_background_study
  );
  const hasPoly = Boolean(raw.include_polygraph);
  const hasVisit = Boolean(raw.include_home_visit);
  return hasBg && !hasPoly && !hasVisit;
}

function normalizeText(value?: string | null): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export default function EmpresaConfiabilidadPage() {
  const [orders, setOrders] = useState<ReliabilityOrderItem[]>([]);
  const [applicants, setApplicants] = useState<CompanyApplicantOption[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("Empresa de Seguridad");
  const [credits, setCredits] = useState(0);
  const [salesNumber, setSalesNumber] = useState<string>(
    DEFAULT_WHATSAPP_SALES_NUMBER
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>("todos");
  const [originFilter, setOriginFilter] = useState<OriginFilterKey>("todos");

  // Request Modal State
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState<ModalTabKey>("externo");

  // External Person Form State
  const [extName, setExtName] = useState("");
  const [extNationalId, setExtNationalId] = useState("");
  const [extCity, setExtCity] = useState("");
  const [extPhone, setExtPhone] = useState("");
  const [extNotes, setExtNotes] = useState("");

  // Applicant Tab Form State
  const [applicantSearch, setApplicantSearch] = useState("");
  const [selectedApplicantId, setSelectedApplicantId] = useState<string | null>(
    null
  );
  const [applicantNotes, setApplicantNotes] = useState("");

  // Submission & Feedback State
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [insufficientCredits, setInsufficientCredits] = useState(false);

  // Result Modal State
  const [resultModalData, setResultModalData] = useState<{
    candidateName: string;
    candidateNationalId: string;
    result: PartialReliabilityResult;
  } | null>(null);

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    const supabase = createClient();

    fetchOfficialWhatsAppSalesNumber(supabase)
      .then((officialPhone) => {
        if (officialPhone) setSalesNumber(officialPhone);
      })
      .catch(() => {});

    try {
      const { context, isDisabled } = await resolveMyCompanyContext<{
        id: string;
        company_name?: string | null;
        credits_security_studies?: number | null;
      }>(supabase, {
        select: "id, company_name, credits_security_studies",
      });

      const comp = !isDisabled ? context?.company : null;

      if (!comp?.id || !context) {
        setCompanyId(null);
        setOrders([]);
        setApplicants([]);
        return;
      }

      setCompanyId(context.companyId);
      if (comp.company_name?.trim()) {
        setCompanyName(comp.company_name.trim());
      }
      const resolvedCredits = Number(comp.credits_security_studies ?? 0);
      setCredits(resolvedCredits);
      if (typeof window !== "undefined") {
        localStorage.setItem("fv_company_credits", String(resolvedCredits));
      }

      // Parallel fetch: security_study_orders & company's job_posts (for applicant selector)
      const [ordersRes, jobsRes] = await Promise.all([
        supabase
          .from("security_study_orders")
          .select("*")
          .eq("company_id", comp.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("job_posts")
          .select("id, title")
          .eq("company_id", comp.id)
          .order("created_at", { ascending: false }),
      ]);

      const rawOrders =
        !ordersRes.error && Array.isArray(ordersRes.data)
          ? ordersRes.data.filter((row: any) => isReliabilityStudyOrder(row))
          : [];

      const companyJobs =
        !jobsRes.error && Array.isArray(jobsRes.data) ? jobsRes.data : [];
      const jobMap = new Map<string, string>(
        companyJobs.map((j: any) => [j.id, j.title || "Vacante"])
      );
      const jobIds = companyJobs.map((j: any) => j.id);

      const appsRes =
        jobIds.length > 0
          ? await supabase
              .from("applications")
              .select("id, job_id, candidate_id, created_at")
              .in("job_id", jobIds)
              .order("created_at", { ascending: false })
          : { data: [] as any[], error: null };

      const rawApps =
        !appsRes.error && Array.isArray(appsRes.data) ? appsRes.data : [];

      // Collect all candidate IDs across orders and applications
      const candIdSet = new Set<string>();
      for (const o of rawOrders) {
        if (o.candidate_id) candIdSet.add(o.candidate_id);
      }
      for (const a of rawApps) {
        if (a.candidate_id) candIdSet.add(a.candidate_id);
      }
      const allCandIds = Array.from(candIdSet);

      const [candProfsRes, profsRes] = await Promise.all([
        allCandIds.length > 0
          ? supabase
              .from("candidate_profiles")
              .select("user_id, national_id, city, primary_role")
              .in("user_id", allCandIds)
          : Promise.resolve({ data: [] as any[] }),
        allCandIds.length > 0
          ? supabase
              .from("profiles")
              .select("id, full_name")
              .in("id", allCandIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const candMap = new Map(
        (candProfsRes.data || []).map((cp: any) => [cp.user_id, cp])
      );
      const profMap = new Map(
        (profsRes.data || []).map((p: any) => [p.id, p])
      );

      // Map reliability orders
      const mappedOrders: ReliabilityOrderItem[] = rawOrders.map((s: any) => {
        const cp = s.candidate_id ? candMap.get(s.candidate_id) : null;
        const p = s.candidate_id ? profMap.get(s.candidate_id) : null;

        const name =
          (typeof s.evaluated_name === "string" && s.evaluated_name.trim()) ||
          p?.full_name ||
          "Evaluado en proceso";

        const natId =
          (typeof s.evaluated_national_id === "string" &&
            s.evaluated_national_id.trim()) ||
          cp?.national_id ||
          "Por confirmar";

        const city =
          (typeof s.evaluated_city === "string" && s.evaluated_city.trim()) ||
          cp?.city ||
          null;

        const status = (s.status as SecurityStudyStatus) || "solicitado";
        const verdictBucket: ReliabilityOrderItem["verdict_bucket"] =
          status === "aprobado"
            ? "favorable"
            : status === "rechazado_riesgo"
            ? "no_favorable"
            : "en_validacion";

        const defaultConcept =
          verdictBucket === "favorable"
            ? "Concepto favorable tras consulta en plataformas públicas y privadas."
            : verdictBucket === "no_favorable"
            ? "Concepto no favorable según hallazgos en plataformas públicas y privadas."
            : "Solicitud en validación en plataformas públicas y privadas.";

        return {
          id: s.id,
          candidate_id: s.candidate_id || null,
          evaluated_name: name,
          evaluated_national_id: natId,
          evaluated_city: city,
          is_external: Boolean(s.is_external_candidate || !s.candidate_id),
          status,
          verdict_bucket: verdictBucket,
          executive_summary:
            (typeof s.final_concept === "string" && s.final_concept.trim()) ||
            defaultConcept,
          notes:
            typeof s.notes === "string" && s.notes.trim()
              ? s.notes.trim()
              : null,
          report_pdf_url: s.report_pdf_url || null,
          created_at_iso: s.created_at,
          created_at_display: new Date(s.created_at).toLocaleDateString(
            "es-CO",
            {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }
          ),
        };
      });

      setOrders(mappedOrders);

      // Deduplicate applicants by candidate_id (latest application first)
      const seenCandIds = new Set<string>();
      const mappedApplicants: CompanyApplicantOption[] = [];
      for (const a of rawApps) {
        if (!a.candidate_id || seenCandIds.has(a.candidate_id)) continue;
        seenCandIds.add(a.candidate_id);
        const cp = candMap.get(a.candidate_id);
        const p = profMap.get(a.candidate_id);
        mappedApplicants.push({
          candidate_id: a.candidate_id,
          application_id: a.id,
          full_name: p?.full_name || "Aspirante registrado",
          national_id: cp?.national_id || "Sin documento",
          city: cp?.city || "Colombia",
          primary_role: formatSecurityRoleLabel(
            cp?.primary_role || "vigilante_fijo"
          ),
          job_title: jobMap.get(a.job_id) || "Vacante de la empresa",
        });
      }
      setApplicants(mappedApplicants);
    } catch (err) {
      console.error("Error loading reliability studies:", err);
      setOrders([]);
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  // Escape key closes request modal
  useEffect(() => {
    if (!isRequestModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        setIsRequestModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRequestModalOpen, submitting]);

  const openRequestModal = (initialTab: ModalTabKey = "externo") => {
    setActiveModalTab(initialTab);
    setModalError(null);
    setInsufficientCredits(false);
    setExtName("");
    setExtNationalId("");
    setExtCity("");
    setExtPhone("");
    setExtNotes("");
    setApplicantSearch("");
    setSelectedApplicantId(null);
    setApplicantNotes("");
    setIsRequestModalOpen(true);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadData(false);
    setIsRefreshing(false);
  };

  const notifyCreditsUpdated = (
    remainingCredits: number,
    alreadyPurchased: boolean
  ) => {
    setCredits(remainingCredits);
    if (typeof window !== "undefined") {
      localStorage.setItem("fv_company_credits", String(remainingCredits));
      if (!alreadyPurchased) {
        window.dispatchEvent(
          new CustomEvent("fv:company-credits-updated", {
            detail: { credits_security_studies: remainingCredits },
          })
        );
      }
    }
  };

  const handleSubmitExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanName = extName.trim();
    const cleanDoc = extNationalId.trim();
    if (!cleanName || !cleanDoc) {
      setModalError(
        "El nombre completo y el número de documento son obligatorios."
      );
      return;
    }

    if (!companyId) {
      setModalError(
        "No se pudo identificar tu empresa autenticada para radicar la solicitud."
      );
      return;
    }

    setSubmitting(true);
    setModalError(null);
    setInsufficientCredits(false);

    try {
      const supabase = createClient();
      const { data: rpcRawData, error: rpcError } = await (supabase as any).rpc(
        "request_external_partial_reliability_study",
        {
          p_company_id: companyId,
          p_evaluated_name: cleanName,
          p_evaluated_national_id: cleanDoc,
          p_evaluated_phone: extPhone.trim() || null,
          p_evaluated_city: extCity.trim() || null,
          p_notes: extNotes.trim() || null,
        }
      );

      if (rpcError) {
        const rawMsg = rpcError.message || "";
        if (/INSUFFICIENT_CREDITS|insuficien|cr[eé]dito|saldo/i.test(rawMsg)) {
          setInsufficientCredits(true);
          setModalError(
            "Saldo insuficiente de créditos para solicitar este estudio. Recarga tus créditos para continuar."
          );
          return;
        }
        throw new Error(
          rawMsg ||
            "No fue posible procesar el Estudio de Confiabilidad externo."
        );
      }

      const parsed = (
        Array.isArray(rpcRawData) ? rpcRawData[0] : rpcRawData
      ) as PartialReliabilityResult | null;

      if (!parsed || typeof parsed !== "object" || !parsed.order_id) {
        throw new Error(
          "Respuesta inválida del servidor al procesar el Estudio de Confiabilidad."
        );
      }

      const nextCredits =
        typeof parsed.remaining_credits === "number" &&
        Number.isFinite(parsed.remaining_credits)
          ? parsed.remaining_credits
          : credits;

      notifyCreditsUpdated(nextCredits, Boolean(parsed.already_purchased));

      setIsRequestModalOpen(false);
      setResultModalData({
        candidateName: cleanName,
        candidateNationalId: cleanDoc,
        result: parsed,
      });

      await loadData(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Ocurrió un error al solicitar el Estudio de Confiabilidad.";
      if (/INSUFFICIENT_CREDITS|insuficien|cr[eé]dito|saldo/i.test(msg)) {
        setInsufficientCredits(true);
      }
      setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitApplicant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const chosen = applicants.find(
      (a) => a.candidate_id === selectedApplicantId
    );
    if (!chosen) {
      setModalError("Selecciona un candidato de tus vacantes para continuar.");
      return;
    }

    if (!companyId) {
      setModalError(
        "No se pudo identificar tu empresa autenticada para radicar la solicitud."
      );
      return;
    }

    setSubmitting(true);
    setModalError(null);
    setInsufficientCredits(false);

    try {
      const supabase = createClient();
      const { data: rpcRawData, error: rpcError } = await (supabase as any).rpc(
        "request_partial_reliability_study",
        {
          p_company_id: companyId,
          p_candidate_id: chosen.candidate_id,
          p_application_id: chosen.application_id || null,
          p_notes: applicantNotes.trim() || null,
        }
      );

      if (rpcError) {
        const rawMsg = rpcError.message || "";
        if (/INSUFFICIENT_CREDITS|insuficien|cr[eé]dito|saldo/i.test(rawMsg)) {
          setInsufficientCredits(true);
          setModalError(
            "Saldo insuficiente de créditos para solicitar este estudio. Recarga tus créditos para continuar."
          );
          return;
        }
        throw new Error(
          rawMsg || "No fue posible procesar el Estudio de Confiabilidad."
        );
      }

      const parsed = (
        Array.isArray(rpcRawData) ? rpcRawData[0] : rpcRawData
      ) as PartialReliabilityResult | null;

      if (!parsed || typeof parsed !== "object" || !parsed.order_id) {
        throw new Error(
          "Respuesta inválida del servidor al procesar el Estudio de Confiabilidad."
        );
      }

      const nextCredits =
        typeof parsed.remaining_credits === "number" &&
        Number.isFinite(parsed.remaining_credits)
          ? parsed.remaining_credits
          : credits;

      notifyCreditsUpdated(nextCredits, Boolean(parsed.already_purchased));

      setIsRequestModalOpen(false);
      setResultModalData({
        candidateName: chosen.full_name,
        candidateNationalId: chosen.national_id,
        result: parsed,
      });

      await loadData(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Ocurrió un error al solicitar el Estudio de Confiabilidad.";
      if (/INSUFFICIENT_CREDITS|insuficien|cr[eé]dito|saldo/i.test(msg)) {
        setInsufficientCredits(true);
      }
      setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // KPI metrics
  const kpis = useMemo(() => {
    const total = orders.length;
    const favorables = orders.filter(
      (o) => o.verdict_bucket === "favorable"
    ).length;
    const noFavorables = orders.filter(
      (o) => o.verdict_bucket === "no_favorable"
    ).length;
    const enValidacion = orders.filter(
      (o) => o.verdict_bucket === "en_validacion"
    ).length;
    return { total, favorables, noFavorables, enValidacion };
  }, [orders]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    const q = normalizeText(searchTerm);
    return orders.filter((order) => {
      if (statusFilter !== "todos" && order.verdict_bucket !== statusFilter) {
        return false;
      }
      if (originFilter === "externo" && !order.is_external) return false;
      if (originFilter === "postulante" && order.is_external) return false;
      if (q) {
        const haystack = normalizeText(
          `${order.evaluated_name} ${order.evaluated_national_id} ${order.evaluated_city || ""} ${order.executive_summary}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, originFilter, searchTerm]);

  // Filtered applicants in modal selector
  const filteredApplicants = useMemo(() => {
    const q = normalizeText(applicantSearch);
    if (!q) return applicants;
    return applicants.filter((a) => {
      const hay = normalizeText(
        `${a.full_name} ${a.national_id} ${a.primary_role} ${a.job_title} ${a.city}`
      );
      return hay.includes(q);
    });
  }, [applicants, applicantSearch]);

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    packageType: "Estudios de Confiabilidad (Plataformas Públicas y Privadas)",
  });

  return (
    <div className="space-y-6">
      {/* Corporate Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-blue-200/80 text-[#005DA4] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Estudios de Confiabilidad
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EFF6FF] px-2.5 py-0.5 rounded-full border border-blue-200/70 whitespace-nowrap">
              Filtro Previo a Entrevista
            </span>
          </div>
          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            Consulta en plataformas públicas y privadas para candidatos postulados a tus vacantes o personas externas evaluadas directamente por cédula.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => openRequestModal("externo")}
            className="h-10 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Solicitar Estudio de Confiabilidad</span>
          </button>

          <Link
            href="/precios-empresas"
            className="h-10 px-3.5 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-blue-200/70 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums transition-colors"
          >
            <FileCheck2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Créditos: {credits}</span>
          </Link>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="Actualizar bandeja"
            aria-label="Actualizar estudios de confiabilidad"
            className="h-10 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-slate-500 ${
                isRefreshing ? "animate-spin" : ""
              }`}
              strokeWidth={1.75}
            />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {/* 4 Real KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Total Solicitados
            </span>
            <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
            {kpis.total}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Consultas en plataformas públicas y privadas
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Favorables
            </span>
            <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-emerald-700 tracking-tight tabular-nums">
            {kpis.favorables}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Aptos para continuar a entrevista
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              No Favorables
            </span>
            <span className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200/70 text-rose-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-rose-700 tracking-tight tabular-nums">
            {kpis.noFavorables}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Con hallazgos de riesgo reportados
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              En Validación
            </span>
            <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-amber-700 tracking-tight tabular-nums">
            {kpis.enValidacion}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            En cola prioritaria de verificación
          </p>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search input */}
          <div className="relative w-full md:w-80">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              placeholder="Buscar por nombre o cédula..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Buscar estudios por nombre o cédula"
              className="w-full h-10 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg pl-10 pr-3.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 transition-colors"
            />
          </div>

          {/* Origin Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Origen:
            </span>
            {(
              [
                { key: "todos", label: "Todos" },
                { key: "postulante", label: "Postulante" },
                { key: "externo", label: "Externo" },
              ] as Array<{ key: OriginFilterKey; label: string }>
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setOriginFilter(opt.key)}
                className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                  originFilter === opt.key
                    ? "bg-[#EFF6FF] text-[#005DA4] border-blue-200 font-semibold"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Status Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "todos", label: "Todos", count: kpis.total },
                {
                  key: "en_validacion",
                  label: "En validación",
                  count: kpis.enValidacion,
                },
                {
                  key: "favorable",
                  label: "Favorable",
                  count: kpis.favorables,
                },
                {
                  key: "no_favorable",
                  label: "No Favorable",
                  count: kpis.noFavorables,
                },
              ] as Array<{
                key: StatusFilterKey;
                label: string;
                count: number;
              }>
            ).map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`h-8 px-3 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap border transition-colors cursor-pointer ${
                    active
                      ? "bg-[#005DA4] text-white border-[#005DA4] font-semibold"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900 font-medium"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <Link
            href="/empresa/estudios"
            className="text-xs font-medium text-slate-600 hover:text-[#005DA4] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <span>¿Buscas Poligrafía o Visita Domiciliaria? Ir a Poligrafía & Visitas</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          </Link>
        </div>
      </div>

      {/* Results List */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="w-8 h-8 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-slate-600">
            Cargando Estudios de Confiabilidad...
          </p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              {searchTerm ||
              statusFilter !== "todos" ||
              originFilter !== "todos"
                ? "No se encontraron estudios con estos filtros"
                : "Aún no tienes Estudios de Confiabilidad registrados"}
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              {searchTerm ||
              statusFilter !== "todos" ||
              originFilter !== "todos"
                ? "Prueba limpiando el buscador o cambiando los filtros de estado y origen."
                : "Consulta antecedentes en plataformas públicas y privadas antes de entrevistar, tanto para postulantes de tus vacantes como para personas externas por cédula."}
            </p>
          </div>
          {!searchTerm &&
            statusFilter === "todos" &&
            originFilter === "todos" && (
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openRequestModal("externo")}
                  className="h-9 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>Consultar Persona Externa por Cédula</span>
                </button>
                <button
                  type="button"
                  onClick={() => openRequestModal("postulante")}
                  className="h-9 px-4 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Users className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                  <span>Seleccionar Postulante de mis Vacantes</span>
                </button>
              </div>
            )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const isFavorable = order.verdict_bucket === "favorable";
            const isNoFavorable = order.verdict_bucket === "no_favorable";

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 hover:border-[#005DA4]/50 rounded-xl p-5 space-y-3.5 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                        {order.evaluated_name}
                      </h3>

                      <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 tabular-nums whitespace-nowrap">
                        C.C. {order.evaluated_national_id}
                      </span>

                      {order.is_external ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                          <UserCheck
                            className="w-3 h-3 text-slate-500 shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Externo</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70 whitespace-nowrap">
                          <Users
                            className="w-3 h-3 text-[#005DA4] shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Postulante</span>
                        </span>
                      )}

                      {isFavorable ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span>Favorable</span>
                        </span>
                      ) : isNoFavorable ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 whitespace-nowrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                          <span>No Favorable</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                          <span>En validación</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                      <span>Fecha: {order.created_at_display}</span>
                      {order.evaluated_city && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin
                            className="w-3.5 h-3.5 text-slate-400 shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>{order.evaluated_city}</span>
                        </span>
                      )}
                      <span>Plataformas públicas y privadas</span>
                    </div>
                  </div>

                  {order.report_pdf_url ? (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(order.report_pdf_url)}
                      className="h-9 px-3.5 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap self-start shrink-0 transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span>Descargar Informe PDF</span>
                      <ExternalLink
                        className="w-3 h-3 text-blue-200 shrink-0"
                        strokeWidth={1.75}
                      />
                    </button>
                  ) : (
                    <span className="h-9 px-3 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap self-start shrink-0">
                      <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Informe en preparación</span>
                    </span>
                  )}
                </div>

                {/* Executive Summary */}
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1 text-xs">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                    Resumen Ejecutivo
                  </span>
                  <p className="text-slate-700 leading-relaxed">
                    {order.executive_summary}
                  </p>
                  {order.notes && (
                    <p className="text-[11px] text-slate-500 pt-1.5 mt-1.5 border-t border-slate-200/70">
                      <strong className="font-semibold text-slate-600">
                        Notas de solicitud:
                      </strong>{" "}
                      {order.notes}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* REQUEST MODAL (2 TABS: PERSONA EXTERNA vs CANDIDATO DE MIS VACANTES) */}
      {isRequestModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Solicitar Estudio de Confiabilidad"
          onClick={() => {
            if (!submitting) setIsRequestModalOpen(false);
          }}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-blue-200/80 text-[#005DA4] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                    Solicitar Estudio de Confiabilidad
                  </h2>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Consulta en plataformas públicas y privadas · 1 crédito por consulta nueva
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setIsRequestModalOpen(false)}
                aria-label="Cerrar modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 disabled:opacity-50"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Two-tab selector */}
            <div
              className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 border border-slate-200/80"
              role="tablist"
              aria-label="Tipo de evaluado"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeModalTab === "externo"}
                disabled={submitting}
                onClick={() => {
                  setActiveModalTab("externo");
                  setModalError(null);
                  setInsufficientCredits(false);
                }}
                className={`h-9 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeModalTab === "externo"
                    ? "bg-white text-[#005DA4] shadow-sm border border-slate-200/80"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Persona Externa (por cédula)</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeModalTab === "postulante"}
                disabled={submitting}
                onClick={() => {
                  setActiveModalTab("postulante");
                  setModalError(null);
                  setInsufficientCredits(false);
                }}
                className={`h-9 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeModalTab === "postulante"
                    ? "bg-white text-[#005DA4] shadow-sm border border-slate-200/80"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Candidato de mis Vacantes</span>
              </button>
            </div>

            {/* Balance bar */}
            <div className="p-3 rounded-lg bg-slate-900 text-white flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                  Saldo de Estudios
                </span>
                <span className="text-slate-200">
                  Disponibles:{" "}
                  <strong className="text-emerald-400 font-mono text-sm tabular-nums">
                    {credits}
                  </strong>
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">
                  Costo (nueva consulta)
                </span>
                <span className="font-semibold font-mono text-emerald-400 text-sm tabular-nums">
                  -1 Crédito
                </span>
              </div>
            </div>

            {/* TAB 1: PERSONA EXTERNA */}
            {activeModalTab === "externo" ? (
              <form onSubmit={handleSubmitExternal} className="space-y-3.5">
                <div className="p-3 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[11px] text-slate-700 leading-relaxed">
                  Si la cédula ingresada ya cuenta con pre-informe verificado en FuerzaVerificada, recibirás el dictamen y el informe PDF al instante. Si ya la consultaste antes, no se descontará crédito adicional.
                </div>

                <div>
                  <label
                    htmlFor="ext-full-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nombre completo *
                  </label>
                  <input
                    id="ext-full-name"
                    type="text"
                    required
                    disabled={submitting}
                    placeholder="Ej. Carlos Andrés Gómez"
                    value={extName}
                    onChange={(e) => setExtName(e.target.value)}
                    className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ext-national-id"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Número de documento / cédula *
                    </label>
                    <input
                      id="ext-national-id"
                      type="text"
                      required
                      disabled={submitting}
                      placeholder="Ej. 1020304050"
                      value={extNationalId}
                      onChange={(e) => setExtNationalId(e.target.value)}
                      className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-mono font-semibold tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ext-city"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Ciudad
                    </label>
                    <input
                      id="ext-city"
                      type="text"
                      disabled={submitting}
                      placeholder="Ej. Bogotá D.C."
                      value={extCity}
                      onChange={(e) => setExtCity(e.target.value)}
                      className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ext-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Teléfono / WhatsApp
                  </label>
                  <input
                    id="ext-phone"
                    type="tel"
                    disabled={submitting}
                    placeholder="Ej. 3101234567"
                    value={extPhone}
                    onChange={(e) => setExtPhone(e.target.value)}
                    className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ext-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Notas (opcional)
                  </label>
                  <textarea
                    id="ext-notes"
                    rows={2}
                    disabled={submitting}
                    placeholder="Ej. Candidato referido para cargo de guarda motorizado, filtro previo a entrevista."
                    value={extNotes}
                    onChange={(e) => setExtNotes(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>

                {modalError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                    <AlertCircle
                      className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                    <span>{modalError}</span>
                  </div>
                )}

                {(credits <= 0 || insufficientCredits) && (
                  <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <div className="flex items-start gap-2">
                      <Lock
                        className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                        strokeWidth={1.75}
                      />
                      <p className="leading-relaxed">
                        {insufficientCredits
                          ? "No tienes créditos suficientes para una consulta nueva. Recarga tus créditos para continuar."
                          : "Tu saldo es 0. Si ya consultaste antes esta cédula podrás ver el resultado sin costo; para nuevas consultas recarga créditos."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href="/precios-empresas"
                        className="h-8 px-3 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>Comprar / Recargar Créditos</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </Link>
                      <a
                        href={whatsappRechargeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setIsRequestModalOpen(false)}
                    className="h-10 px-4 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 px-5 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>
                      {submitting
                        ? "Consultando confiabilidad..."
                        : "Consultar / Solicitar Estudio"}
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              /* TAB 2: CANDIDATO DE MIS VACANTES */
              <form onSubmit={handleSubmitApplicant} className="space-y-3.5">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    disabled={submitting}
                    placeholder="Buscar postulante por nombre, cédula o vacante..."
                    value={applicantSearch}
                    onChange={(e) => setApplicantSearch(e.target.value)}
                    className="w-full h-10 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>

                {applicants.length === 0 ? (
                  <div className="p-6 rounded-lg bg-slate-50 border border-slate-200 text-center space-y-1.5">
                    <Users
                      className="w-7 h-7 text-slate-400 mx-auto"
                      strokeWidth={1.75}
                    />
                    <p className="text-xs font-semibold text-slate-800">
                      Aún no tienes postulantes registrados en tus vacantes
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Puedes usar la pestaña &quot;Persona Externa (por cédula)&quot; para evaluar cualquier candidato por documento.
                    </p>
                  </div>
                ) : filteredApplicants.length === 0 ? (
                  <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
                    No se encontraron postulantes con ese criterio de búsqueda.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {filteredApplicants.map((cand) => {
                      const isSelected =
                        selectedApplicantId === cand.candidate_id;
                      return (
                        <button
                          key={cand.candidate_id}
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setSelectedApplicantId(cand.candidate_id);
                            setModalError(null);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#EFF6FF]"
                              : "bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {cand.full_name}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                              C.C. {cand.national_id} · {cand.primary_role}
                            </p>
                            <p className="text-[11px] text-slate-500 inline-flex items-center gap-1 truncate max-w-full mt-0.5">
                              <Briefcase
                                className="w-3 h-3 text-slate-400 shrink-0"
                                strokeWidth={1.75}
                              />
                              <span className="truncate">{cand.job_title}</span>
                            </p>
                          </div>
                          {isSelected ? (
                            <CheckCircle2
                              className="w-4 h-4 text-[#005DA4] shrink-0"
                              strokeWidth={1.75}
                            />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-slate-300 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="app-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Observaciones (opcional)
                  </label>
                  <textarea
                    id="app-notes"
                    rows={2}
                    disabled={submitting}
                    placeholder="Ej. Filtro previo a entrevista técnica."
                    value={applicantNotes}
                    onChange={(e) => setApplicantNotes(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>

                {modalError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                    <AlertCircle
                      className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                    <span>{modalError}</span>
                  </div>
                )}

                {(credits <= 0 || insufficientCredits) && (
                  <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <div className="flex items-start gap-2">
                      <Lock
                        className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                        strokeWidth={1.75}
                      />
                      <p className="leading-relaxed">
                        {insufficientCredits
                          ? "No tienes créditos suficientes para una consulta nueva. Recarga tus créditos para continuar."
                          : "Tu saldo es 0. Si ya consultaste antes a este candidato podrás ver el resultado sin costo; para nuevas consultas recarga créditos."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href="/precios-empresas"
                        className="h-8 px-3 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>Comprar / Recargar Créditos</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </Link>
                      <a
                        href={whatsappRechargeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setIsRequestModalOpen(false)}
                    className="h-10 px-4 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !selectedApplicantId}
                    className="h-10 px-5 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>
                      {submitting
                        ? "Consultando confiabilidad..."
                        : "Consultar / Solicitar Estudio"}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* RESULT MODAL */}
      <PartialReliabilityResultModal
        isOpen={Boolean(resultModalData)}
        onClose={() => setResultModalData(null)}
        candidateName={resultModalData?.candidateName || ""}
        candidateNationalId={resultModalData?.candidateNationalId}
        result={resultModalData?.result || null}
      />
    </div>
  );
}
