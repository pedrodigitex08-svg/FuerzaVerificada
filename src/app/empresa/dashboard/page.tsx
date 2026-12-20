"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Briefcase,
  Users,
  Shield,
  ShieldCheck,
  Zap,
  ArrowRight,
  PlusCircle,
  FileCheck,
  CheckCircle2,
  Clock,
  MapPin,
  ChevronRight,
  ExternalLink,
  Search,
  Layers,
  Award,
  AlertCircle,
  EyeOff,
  MessageCircle,
  History,
  X,
  Calendar,
} from "lucide-react";
import {
  CompanyCreditTransaction,
} from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";

function formatCompanyPlanLabel(rawPlan?: string | null): string {
  if (!rawPlan || !rawPlan.trim()) return "Plan Básico";
  const normalized = rawPlan.trim().toLowerCase().replace(/_/g, " ");
  if (
    normalized === "basico" ||
    normalized === "básico" ||
    normalized === "plan basico" ||
    normalized === "plan básico"
  ) {
    return "Plan Básico";
  }
  if (normalized === "profesional" || normalized === "plan profesional") {
    return "Plan Profesional";
  }
  if (normalized === "corporativo" || normalized === "plan corporativo") {
    return "Plan Corporativo";
  }
  if (normalized === "empresarial" || normalized === "plan empresarial") {
    return "Plan Empresarial";
  }
  const titleCased = normalized.replace(/\b\w/g, (ch) => ch.toUpperCase());
  return titleCased.toLowerCase().startsWith("plan ")
    ? titleCased
    : `Plan ${titleCased}`;
}

function formatTransactionTypeLabel(type?: string | null): string {
  if (!type) return "Movimiento de unidades";
  const key = type.trim().toLowerCase();
  const map: Record<string, string> = {
    job_publication: "Publicación de vacante",
    job_publish: "Publicación de vacante",
    plan_activation: "Activación de plan B2B",
    plan_purchase: "Compra de plan B2B",
    plan_grant: "Asignación de plan B2B",
    admin_grant: "Recarga administrativa",
    manual_adjustment: "Ajuste de unidades",
    credit_recharge: "Recarga de unidades",
    security_study: "Estudio de seguridad",
    security_study_order: "Solicitud de estudio de confiabilidad",
    security_study_consumption: "Consumo de estudio de confiabilidad",
    consume_security_study: "Consumo de estudio de confiabilidad",
    study_order: "Solicitud de estudio",
  };
  if (map[key]) return map[key];
  const readable = key.replace(/_/g, " ");
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

export default function EmpresaDashboardPage() {
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("Empresa de Seguridad");
  const [companyNit, setCompanyNit] = useState<string | undefined>(undefined);
  const [planName, setPlanName] = useState<string>("basico");
  const [planExpiresAt, setPlanExpiresAt] = useState<string | null>(null);
  const [credits, setCredits] = useState(0);
  const [creditsJobPosts, setCreditsJobPosts] = useState(0);
  const [creditsFeatured, setCreditsFeatured] = useState(0);
  const [creditsUrgent, setCreditsUrgent] = useState(0);
  const [creditsFlash, setCreditsFlash] = useState(0);
  const [creditsConfidential, setCreditsConfidential] = useState(0);
  const [salesNumber, setSalesNumber] = useState<string>(DEFAULT_WHATSAPP_SALES_NUMBER);

  const [isTransactionsOpen, setIsTransactionsOpen] = useState(false);
  const [transactions, setTransactions] = useState<CompanyCreditTransaction[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);

  const [isVerifiedCompany, setIsVerifiedCompany] = useState<boolean>(true);
  const [vacancies, setVacancies] = useState<any[]>([]);
  const [recentStudies, setRecentStudies] = useState<any[]>([]);
  const [activeVacanciesCount, setActiveVacanciesCount] = useState(0);
  const [totalApplicantsCount, setTotalApplicantsCount] = useState(0);
  const [totalStudiesCount, setTotalStudiesCount] = useState(0);
  const [reliefCount, setReliefCount] = useState(0);

  useEffect(() => {
    if (!isTransactionsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsTransactionsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTransactionsOpen]);

  const handleOpenTransactions = async () => {
    setIsTransactionsOpen(true);
    if (!companyId) return;
    setLoadingTransactions(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("company_credit_transactions")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(10);

      if (!error && Array.isArray(data)) {
        setTransactions(data as CompanyCreditTransaction[]);
      } else {
        setTransactions([]);
      }
    } catch {
      setTransactions([]);
    } finally {
      setLoadingTransactions(false);
    }
  };

  useEffect(() => {
    const supabase = createClient();

    if (typeof window !== "undefined") {
      const savedCredits = localStorage.getItem("fv_company_credits");
      if (savedCredits !== null) setCredits(parseInt(savedCredits, 10) || 0);

      const savedVerified = localStorage.getItem("fv_company_verified");
      if (savedVerified !== null) {
        setIsVerifiedCompany(savedVerified === "true");
      }
    }

    async function loadDashboardData() {
      let currentCompanyId: string | null = null;

      fetchOfficialWhatsAppSalesNumber(supabase)
        .then((num) => {
          if (num) setSalesNumber(num);
        })
        .catch(() => {});

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          let { data: comp } = await supabase
            .from("companies")
            .select(
              "id, company_name, nit, is_verified_company, plan_name, plan_expires_at, credits_security_studies, credits_job_posts, credits_featured, credits_urgent, credits_flash, credits_confidential"
            )
            .eq("owner_id", user.id)
            .maybeSingle();

          if (!comp) {
            const compName =
              user.user_metadata?.company_name ||
              user.user_metadata?.full_name ||
              "Empresa de Seguridad";

            const { data: createdComp } = await supabase
              .from("companies")
              .insert({
                owner_id: user.id,
                company_name: compName,
                nit: user.user_metadata?.nit || `NIT-${user.id.slice(0, 8)}`,
                contact_person: user.user_metadata?.full_name || "Contacto Empresa",
                contact_phone: user.user_metadata?.phone || "3000000000",
                city: "Bogotá D.C.",
                is_verified_company: false,
                plan_name: "basico",
                credits_security_studies: 0,
              })
              .select(
                "id, company_name, nit, is_verified_company, plan_name, plan_expires_at, credits_security_studies, credits_job_posts, credits_featured, credits_urgent, credits_flash, credits_confidential"
              )
              .maybeSingle();

            if (createdComp) comp = createdComp;
          }

          if (comp) {
            currentCompanyId = comp.id;
            setCompanyId(comp.id);
            setCompanyName(comp.company_name?.trim() || "Empresa de Seguridad");
            if (comp.nit && !comp.nit.startsWith("NIT-")) {
              setCompanyNit(comp.nit.trim());
            }
            setPlanName(comp.plan_name || "basico");
            setPlanExpiresAt(comp.plan_expires_at ?? null);
            setCredits(Number(comp.credits_security_studies ?? 0));
            setCreditsJobPosts(Number(comp.credits_job_posts ?? 0));
            setCreditsFeatured(Number(comp.credits_featured ?? 0));
            setCreditsUrgent(Number(comp.credits_urgent ?? 0));
            setCreditsFlash(Number(comp.credits_flash ?? 0));
            setCreditsConfidential(Number(comp.credits_confidential ?? 0));
            setIsVerifiedCompany(Boolean(comp.is_verified_company));
          }
        }
      } catch {}

      // 0. Count available relief candidates (Operativos con disponibilidad inmediata)
      try {
        const { count: rCount } = await supabase
          .from("candidate_profiles")
          .select("*", { count: "exact", head: true })
          .eq("available_immediately", true);
        if (rCount !== null && rCount !== undefined) {
          setReliefCount(rCount);
        }
      } catch {}

      if (!currentCompanyId) {
        setVacancies([]);
        setRecentStudies([]);
        setActiveVacanciesCount(0);
        setTotalApplicantsCount(0);
        setTotalStudiesCount(0);
        return;
      }

      // 1. Métricas exactas en Supabase para la empresa autenticada
      try {
        // Vacantes Activas
        const { count: vCount } = await supabase
          .from("job_posts")
          .select("*", { count: "exact", head: true })
          .eq("company_id", currentCompanyId)
          .eq("is_active", true);
        setActiveVacanciesCount(vCount ?? 0);

        // Candidatos postulados a las vacantes de esta empresa
        const { data: compJobs } = await supabase
          .from("job_posts")
          .select("id")
          .eq("company_id", currentCompanyId);

        const jobIds = (compJobs || []).map((j: any) => j.id);
        if (jobIds.length > 0) {
          const { count: aCount } = await supabase
            .from("applications")
            .select("*", { count: "exact", head: true })
            .in("job_id", jobIds);
          setTotalApplicantsCount(aCount ?? 0);
        } else {
          setTotalApplicantsCount(0);
        }

        // Estudios de Seguridad solicitados por esta empresa
        const { count: sCount } = await supabase
          .from("security_study_orders")
          .select("*", { count: "exact", head: true })
          .eq("company_id", currentCompanyId);
        setTotalStudiesCount(sCount ?? 0);
      } catch {}

      // 2. Cargar las 5 vacantes más recientes de la empresa
      try {
        const { data: jobsData, error: jobsError } = await supabase
          .from("job_posts")
          .select("*, applications(count)")
          .eq("company_id", currentCompanyId)
          .order("created_at", { ascending: false })
          .limit(5);

        if (!jobsError && jobsData && jobsData.length > 0) {
          setVacancies(
            jobsData.map((j: any) => {
              const appCount = j.applications?.[0]?.count ?? 0;
              return {
                id: j.id,
                title: j.title,
                role_required: j.role_required,
                shift: j.shift,
                salary: j.salary_monthly,
                zone: j.zone_neighborhood || j.city,
                applicants_count: appCount,
                avg_match: null as number | null,
                is_urgent: j.is_urgent_relief,
                created_at: new Date(j.created_at).toLocaleDateString("es-CO"),
              };
            })
          );
        } else {
          setVacancies([]);
        }
      } catch {
        setVacancies([]);
      }

      // 3. Cargar las 5 órdenes más recientes de la empresa
      try {
        const { data: studiesData, error: studiesError } = await supabase
          .from("security_study_orders")
          .select("*")
          .eq("company_id", currentCompanyId)
          .order("created_at", { ascending: false })
          .limit(5);

        const rawStudies = !studiesError && Array.isArray(studiesData) ? studiesData : [];

        if (rawStudies.length > 0) {
          const candIds = rawStudies.map((s: any) => s.candidate_id).filter(Boolean);
          const [{ data: candProfs }, { data: profs }] = await Promise.all([
            candIds.length > 0
              ? supabase
                  .from("candidate_profiles")
                  .select("user_id, national_id")
                  .in("user_id", candIds)
              : Promise.resolve({ data: [] as any[] }),
            candIds.length > 0
              ? supabase
                  .from("profiles")
                  .select("id, full_name")
                  .in("id", candIds)
              : Promise.resolve({ data: [] as any[] }),
          ]);

          const natMap = new Map(
            (candProfs || []).map((cp: any) => [cp.user_id, cp.national_id])
          );
          const profMap = new Map((profs || []).map((p: any) => [p.id, p.full_name]));

          setRecentStudies(
            rawStudies.map((s: any) => {
              let candName =
                typeof s.evaluated_name === "string" && s.evaluated_name.trim()
                  ? s.evaluated_name.trim()
                  : "";
              let candNatId =
                typeof s.evaluated_national_id === "string" &&
                s.evaluated_national_id.trim()
                  ? s.evaluated_national_id.trim()
                  : "";

              if (!candName && s.candidate_id) {
                candName = profMap.get(s.candidate_id) || "";
              }
              if (!candNatId && s.candidate_id) {
                candNatId = natMap.get(s.candidate_id) || "";
              }

              if ((!candName || !candNatId) && typeof s.final_concept === "string") {
                if (!candName) {
                  const nameMatch = s.final_concept.match(/para\s+([^(\n]+?)\s*\(/i);
                  if (nameMatch?.[1]) candName = nameMatch[1].trim();
                }
                if (!candNatId) {
                  const idMatch = s.final_concept.match(/C\.C\.\s*([^,\n)]+)/i);
                  if (idMatch?.[1]) candNatId = idMatch[1].trim();
                }
              }

              if (!candName) candName = "Evaluado";
              if (!candNatId) candNatId = "Por confirmar";

              let serviceTitle = "Estudio de Confiabilidad";
              if (s.study_type === "combo_integral_poligrafo_visita") {
                serviceTitle = "Combo Integral (Polígrafo + Visita + Antecedentes)";
              } else if (s.study_type === "poligrafia_preempleo") {
                serviceTitle = "Poligrafía Pre-empleo";
              } else if (s.study_type === "visita_domiciliaria") {
                serviceTitle = "Visita Domiciliaria con Fotos";
              } else if (s.study_type === "verificacion_antecedentes") {
                serviceTitle = "Verificación de Antecedentes y Credencial";
              } else if (s.include_polygraph && s.include_home_visit) {
                serviceTitle = "Combo Integral (Polígrafo + Visita + Antecedentes)";
              } else if (s.include_polygraph) {
                serviceTitle = "Poligrafía Pre-empleo";
              } else if (s.include_home_visit) {
                serviceTitle = "Visita Domiciliaria con Fotos";
              } else if (s.include_background_check ?? s.include_background_study) {
                serviceTitle = "Verificación de Antecedentes y Credencial";
              }

              return {
                id: s.id,
                candidate_name: candName,
                national_id: candNatId,
                is_external: Boolean(s.is_external_candidate || !s.candidate_id),
                job_title: serviceTitle,
                status: s.status,
                concept:
                  (typeof s.final_concept === "string" && s.final_concept.trim()) ||
                  (typeof s.notes === "string" && s.notes.trim()) ||
                  "En proceso de validación pericial",
                report_url: s.report_pdf_url,
                date: new Date(s.created_at).toLocaleDateString("es-CO"),
              };
            })
          );
        } else {
          setRecentStudies([]);
        }
      } catch {
        setRecentStudies([]);
      }
    }

    loadDashboardData();
  }, []);

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    nit: companyNit,
    packageType: "Recarga de Unidades B2B (Vacantes, Potenciadores y Estudios)",
  });

  const formattedPlanExpiry = planExpiresAt
    ? `Vigente hasta ${new Date(planExpiresAt).toLocaleDateString("es-CO", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })}`
    : "Sin vencimiento";

  const quotaItems = [
    {
      label: "Vacantes",
      value: creditsJobPosts,
      icon: Briefcase,
      accent: "text-[#005DA4]",
    },
    {
      label: "Estudios",
      value: credits,
      icon: Shield,
      accent: "text-emerald-600",
    },
    {
      label: "Destacada",
      value: creditsFeatured,
      icon: Award,
      accent: "text-amber-600",
    },
    {
      label: "Urgente",
      value: creditsUrgent,
      icon: AlertCircle,
      accent: "text-rose-600",
    },
    {
      label: "Flash",
      value: creditsFlash,
      icon: Zap,
      accent: "text-[#005DA4]",
    },
    {
      label: "Confidencial",
      value: creditsConfidential,
      icon: EyeOff,
      accent: "text-slate-700",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Actions Estilo Computrabajo Empresas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Panel de Control B2B & Reclutamiento
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] px-2.5 py-0.5 rounded-full border border-[#D5E6F5]">
              <Shield className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              SuperVigilancia
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Gestión integral de vacantes, aspirantes calificados por compatibilidad y estudios de confiabilidad.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/empresa/estudios"
            className="rounded-full bg-white hover:bg-slate-50 text-[#0B3B70] border border-slate-300 hover:border-[#005DA4] text-xs h-10 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <ShieldCheck className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
            <span>Solicitar Estudio</span>
          </Link>
          <Link
            href="/empresa/relevos"
            className="rounded-full bg-[#EAF3FA] hover:bg-[#D5E6F5] text-[#0B3B70] border border-[#D5E6F5] text-xs h-10 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <Zap className="w-4 h-4 text-amber-500 fill-amber-500" strokeWidth={1.75} />
            <span>Radar de Relevos</span>
          </Link>
          <Link
            href="/empresa/vacantes/nueva"
            className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-10 px-5 font-semibold inline-flex items-center gap-2 transition-colors shadow-sm"
          >
            <PlusCircle className="w-4 h-4 text-white" strokeWidth={1.75} />
            <span>Nueva Vacante</span>
          </Link>
        </div>
      </div>

      {/* BANNER INFORMATIVO SI LA EMPRESA NO ESTÁ VERIFICADA */}
      {!isVerifiedCompany && (
        <div className="p-5 rounded-2xl bg-amber-50/90 border border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
              <Shield className="w-5 h-5 text-amber-700" strokeWidth={1.75} />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-900 uppercase tracking-wide">
                  Cuenta en proceso de verificación por FuerzaVerificada
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 font-mono">
                  VALIDACIÓN NIT
                </span>
              </div>
              <p className="text-xs text-amber-800 leading-relaxed font-medium">
                Puedes configurar tus vacantes y solicitar estudios de poligrafía/visita domiciliaria. Tus ofertas serán visibles al público en cuanto validemos tu personería jurídica ante la SuperVigilancia.
              </p>
            </div>
          </div>

          <Link
            href="/precios-empresas"
            className="rounded-full text-xs h-9 px-4 shrink-0 font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 transition-colors shadow-sm inline-flex items-center"
          >
            Planes Corporativos
          </Link>
        </div>
      )}

      {/* 1. BENTO GRID: 4 OPERATIONAL KPIS ESTILO COMPUTRABAJO */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Vacantes Activas */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between hover:border-[#005DA4] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Vacantes Activas
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#EAF3FA] border border-[#D5E6F5] flex items-center justify-center text-[#0B3B70]">
              <Briefcase className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {activeVacanciesCount}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block">
              {activeVacanciesCount > 0
                ? `${activeVacanciesCount} ofertas activas en portal`
                : "Sin vacantes publicadas"}
            </span>
          </div>
        </div>

        {/* KPI 2: Candidatos Postulados */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between hover:border-[#005DA4] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Aspirantes en ATS
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <Users className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {totalApplicantsCount}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block">
              Postulaciones recibidas en total
            </span>
          </div>
        </div>

        {/* KPI 3: Estudios & Polígrafos */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between hover:border-[#005DA4] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Estudios & Polígrafo
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
              <Shield className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {totalStudiesCount}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block tabular-nums">
              {totalStudiesCount > 0
                ? `${totalStudiesCount} órdenes (${credits} créditos disp.)`
                : `0 órdenes (${credits} créditos disp.)`}
            </span>
          </div>
        </div>

        {/* KPI 4: Guardas Disponibles Relevo */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between hover:border-[#005DA4] transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Disponibles para Relevo
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <Zap className="w-4 h-4 fill-amber-500 text-amber-600" strokeWidth={1.75} />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {reliefCount}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block">
              Personal activo en radar hoy
            </span>
          </div>
        </div>
      </div>

      {/* 1.5 MI PLAN Y UNIDADES B2B */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
              </div>
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                Mi Plan y Unidades B2B
              </h2>
              <span className="text-[11px] font-semibold text-[#0B3B70] bg-[#EAF3FA] border border-[#D5E6F5] px-2.5 py-0.5 rounded-md">
                {formatCompanyPlanLabel(planName)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pl-0 sm:pl-10">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>{formattedPlanExpiry}</span>
              </span>
              <button
                type="button"
                onClick={handleOpenTransactions}
                className="inline-flex items-center gap-1 text-[#005DA4] hover:text-[#0B3B70] font-semibold transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ver últimos movimientos</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/precios-empresas"
              className="rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs h-9 px-3.5 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <span>Ver Planes</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
            </Link>
            <a
              href={whatsappRechargeLink}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 px-3.5 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Recargar Unidades</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {quotaItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 truncate">
                    {item.label}
                  </span>
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${item.accent}`} strokeWidth={1.75} />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                    {item.value}
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium">disp.</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. RECENT VACANCIES TABLE */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold tracking-tight text-slate-900">
              Vacantes Publicadas & Filtro de Postulados
            </h3>
            <p className="text-xs text-slate-500">
              Accede a la bandeja de postulados con compatibilidad calculada (% Match).
            </p>
          </div>
          <Link
            href="/empresa/vacantes"
            className="text-xs text-[#005DA4] hover:text-[#0B3B70] font-semibold flex items-center gap-1 shrink-0 self-start sm:self-auto"
          >
            Ver todas las vacantes
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider font-bold">
                <th className="pb-3.5 font-bold">Puesto / Vacante</th>
                <th className="pb-3.5 font-bold">Turno</th>
                <th className="pb-3.5 font-bold">Salario Base</th>
                <th className="pb-3.5 font-bold">Postulados</th>
                <th className="pb-3.5 font-bold">Promedio Match</th>
                <th className="pb-3.5 text-right font-bold">Gestión ATS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vacancies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    <Briefcase className="w-8 h-8 mx-auto mb-2 text-slate-300" strokeWidth={1.5} />
                    <p className="text-sm font-bold text-slate-800">Aún no tienes vacantes publicadas</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Crea tu primera oferta laboral para recibir aspirantes verificados.
                    </p>
                    <div className="mt-3.5">
                      <Link href="/empresa/vacantes/nueva" className="rounded-full bg-[#0B3B70] text-white text-xs font-semibold h-8 px-4 inline-flex items-center gap-1.5 shadow-sm">
                        <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
                        <span>Publicar Vacante</span>
                      </Link>
                    </div>
                  </td>
                </tr>
              ) : (
                vacancies.map((vac) => (
                  <tr key={vac.id} className="hover:bg-[#EAF3FA]/30 transition-colors">
                    <td className="py-3.5 pr-4">
                      <div className="font-bold text-slate-900">{vac.title}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 tabular-nums">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {vac.zone} • {vac.created_at}
                      </div>
                    </td>
                    <td className="py-3.5 text-slate-700 font-mono text-xs tabular-nums font-medium">
                      {vac.shift}
                    </td>
                    <td className="py-3.5 text-slate-900 font-mono font-bold tabular-nums">
                      ${vac.salary ? vac.salary.toLocaleString("es-CO") : "0"} COP
                    </td>
                    <td className="py-3.5">
                      <span className="text-xs font-semibold text-[#0B3B70] bg-[#EAF3FA] border border-[#D5E6F5] px-2.5 py-1 rounded-full tabular-nums">
                        {vac.applicants_count} aspirantes
                      </span>
                    </td>
                    <td className="py-3.5">
                      {typeof vac.avg_match === "number" ? (
                        <span className="text-[11px] font-bold font-mono tabular-nums text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          {vac.avg_match}% Match
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-500 bg-slate-50 border border-slate-200 px-2.5 py-0.5 rounded-full">
                          Sin cálculo
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 text-right">
                      <Link
                        href={`/empresa/vacantes/${vac.id}`}
                        className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold h-8 px-3.5 inline-flex items-center gap-1.5 tabular-nums shadow-sm transition-colors"
                      >
                        <span>Ver ATS ({vac.applicants_count})</span>
                        <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. RECENT SECURITY STUDY ORDERS WIDGET */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold tracking-tight text-slate-900">
              Evaluaciones Recientes de Confiabilidad & Poligrafía
            </h3>
            <p className="text-xs text-slate-500">
              Dictámenes de antecedentes, visitas domiciliarias y pruebas de polígrafo autorizadas.
            </p>
          </div>
          <Link
            href="/empresa/estudios"
            className="text-xs text-[#005DA4] hover:text-[#0B3B70] font-semibold flex items-center gap-1 shrink-0 self-start sm:self-auto"
          >
            Ver historial completo
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="space-y-3">
          {recentStudies.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50">
              <Shield className="w-8 h-8 mx-auto mb-2 text-slate-300" strokeWidth={1.5} />
              <p className="text-sm font-bold text-slate-800">No has solicitado estudios de confiabilidad todavía</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Solicita validaciones de antecedentes, visitas domiciliarias o dictámenes de poligrafía para tus aspirantes.
              </p>
              <div className="mt-3.5">
                <Link href="/empresa/estudios" className="rounded-full bg-[#EAF3FA] hover:bg-[#D5E6F5] text-[#0B3B70] border border-[#D5E6F5] text-xs font-semibold h-8 px-4 inline-flex items-center gap-1.5 transition-colors">
                  Solicitar mi primer estudio
                </Link>
              </div>
            </div>
          ) : (
            recentStudies.map((study) => (
              <div
                key={study.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-slate-900 font-bold text-sm">
                      {study.candidate_name}
                    </strong>
                    <span className="text-slate-500 font-mono text-xs tabular-nums">C.C. {study.national_id}</span>
                    {study.is_external && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        Externo
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        study.status === "aprobado"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : study.status === "rechazado_riesgo"
                          ? "bg-rose-50 text-rose-800 border-rose-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {study.status === "aprobado"
                        ? "Aprobado Sin Riesgo"
                        : study.status === "rechazado_riesgo"
                        ? "Riesgo Detectado"
                        : study.status === "agendado"
                        ? "Agendado"
                        : "En Proceso"}
                    </span>
                  </div>
                  <p className="text-slate-600 text-xs font-medium">{study.concept}</p>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    Servicio: {study.job_title} · Radicado el {study.date}
                  </div>
                </div>

                <div>
                  {study.report_url ? (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(study.report_url)}
                      className="rounded-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs h-8 px-3.5 font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      <FileCheck className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                      <span>Descargar Dictamen (PDF)</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 italic">
                      Informe en elaboración
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MODAL ÚLTIMOS MOVIMIENTOS DE UNIDADES B2B */}
      {isTransactionsOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="b2b-transactions-modal-title"
          onClick={() => setIsTransactionsOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-sm p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center shrink-0">
                  <History className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <div>
                  <h3
                    id="b2b-transactions-modal-title"
                    className="text-sm font-bold text-slate-900 tracking-tight"
                  >
                    Últimos movimientos de unidades B2B
                  </h3>
                  <p className="text-xs text-slate-500">
                    Historial reciente de consumos, recargas y asignaciones de plan (últimos 10).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTransactionsOpen(false)}
                aria-label="Cerrar historial de movimientos"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {loadingTransactions ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-6 h-6 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500 font-medium">
                  Consultando movimientos recientes...
                </p>
              </div>
            ) : transactions.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 space-y-1.5 px-4">
                <History className="w-7 h-7 text-slate-300 mx-auto" strokeWidth={1.75} />
                <p className="text-xs font-semibold text-slate-700">
                  Aún no hay movimientos registrados
                </p>
                <p className="text-[11px] text-slate-500">
                  Cuando publiques vacantes o recargues unidades B2B, los movimientos aparecerán aquí.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {transactions.map((tx) => {
                  const deltaBadges = [
                    { label: "Vacantes", delta: Number(tx.delta_job_posts || 0) },
                    { label: "Estudios", delta: Number(tx.delta_security_studies || 0) },
                    { label: "Destacada", delta: Number(tx.delta_featured || 0) },
                    { label: "Urgente", delta: Number(tx.delta_urgent || 0) },
                    { label: "Flash", delta: Number(tx.delta_flash || 0) },
                    { label: "Confidencial", delta: Number(tx.delta_confidential || 0) },
                  ].filter((d) => d.delta !== 0);

                  return (
                    <div
                      key={tx.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-slate-900 font-semibold">
                          {formatTransactionTypeLabel(tx.transaction_type)}
                        </strong>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {new Date(tx.created_at).toLocaleString("es-CO", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>

                      {tx.notes && (
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {tx.notes}
                        </p>
                      )}

                      {deltaBadges.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {deltaBadges.map((item) => (
                            <span
                              key={item.label}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold font-mono tabular-nums border ${
                                item.delta > 0
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-white text-slate-700 border-slate-200"
                              }`}
                            >
                              <span>{item.label}:</span>
                              <span>{item.delta > 0 ? `+${item.delta}` : item.delta}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setIsTransactionsOpen(false)}
                className="rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold h-9 px-4 transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
