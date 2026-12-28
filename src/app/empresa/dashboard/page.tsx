"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Briefcase,
  Users,
  Shield,
  ShieldCheck,
  Radar,
  Plus,
  FileText,
  ChevronRight,
  ArrowRight,
  MapPin,
  Award,
  AlertCircle,
  Zap,
  EyeOff,
  MessageSquare,
  History,
  X,
  Layers,
  Inbox,
  Check,
} from "lucide-react";
import { CompanyCreditTransaction, ProfileSegment } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import { inferProfileSegment } from "@/lib/utils/roleNormalizer";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";

type StudyFilterKey = "todos" | "en_proceso" | "favorable" | "riesgo";

interface DashboardVacancyItem {
  id: string;
  title: string;
  role_required: string | null;
  profile_segment: ProfileSegment;
  city: string;
  zone: string;
  applicants_count: number;
  is_active: boolean;
  created_at: string;
}

interface DashboardStudyItem {
  id: string;
  candidate_name: string;
  national_id: string;
  is_external: boolean;
  modality_short: string;
  modality_full: string;
  status: string;
  scheduled_date: string | null;
  report_url: string | null;
  created_date: string;
}

interface DashboardRecentApplicationItem {
  id: string;
  job_id: string;
  job_title: string;
  candidate_name: string;
  viewed_at: string | null;
  status: string;
  created_date: string;
}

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

function resolveStudyModality(study: {
  study_type?: string | null;
  include_polygraph?: boolean | null;
  include_home_visit?: boolean | null;
  include_background_check?: boolean | null;
  include_background_study?: boolean | null;
}): { shortLabel: string; fullLabel: string } {
  if (study.study_type === "combo_integral_poligrafo_visita") {
    return {
      shortLabel: "Combo Integral",
      fullLabel: "Combo Integral (Polígrafo + Visita + Antecedentes)",
    };
  }
  if (study.study_type === "poligrafia_preempleo") {
    return {
      shortLabel: "Poligrafía Pre-empleo",
      fullLabel: "Poligrafía Pre-empleo",
    };
  }
  if (study.study_type === "visita_domiciliaria") {
    return {
      shortLabel: "Visita Domiciliaria",
      fullLabel: "Visita Domiciliaria con Fotos",
    };
  }
  if (study.study_type === "verificacion_antecedentes") {
    return {
      shortLabel: "Antecedentes",
      fullLabel: "Verificación de Antecedentes y Credencial",
    };
  }
  if (study.include_polygraph && study.include_home_visit) {
    return {
      shortLabel: "Combo Integral",
      fullLabel: "Combo Integral (Polígrafo + Visita + Antecedentes)",
    };
  }
  if (study.include_polygraph) {
    return {
      shortLabel: "Poligrafía Pre-empleo",
      fullLabel: "Poligrafía Pre-empleo",
    };
  }
  if (study.include_home_visit) {
    return {
      shortLabel: "Visita Domiciliaria",
      fullLabel: "Visita Domiciliaria con Fotos",
    };
  }
  if (study.include_background_check ?? study.include_background_study) {
    return {
      shortLabel: "Antecedentes",
      fullLabel: "Verificación de Antecedentes y Credencial",
    };
  }
  return {
    shortLabel: "Estudio de Confiabilidad",
    fullLabel: "Estudio de Confiabilidad",
  };
}

function getStudyStatusMeta(status?: string | null): {
  label: string;
  badgeClass: string;
} {
  if (status === "aprobado") {
    return {
      label: "Favorable",
      badgeClass:
        "bg-emerald-50 text-emerald-800 border border-emerald-200/70",
    };
  }
  if (status === "rechazado_riesgo") {
    return {
      label: "Riesgo",
      badgeClass: "bg-rose-50 text-rose-800 border border-rose-200/70",
    };
  }
  if (status === "agendado") {
    return {
      label: "Agendado",
      badgeClass: "bg-blue-50 text-[#005DA4] border border-blue-200/70",
    };
  }
  return {
    label: "En Proceso",
    badgeClass: "bg-amber-50 text-amber-800 border border-amber-200/70",
  };
}

function formatShortDate(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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
  const [salesNumber, setSalesNumber] = useState<string>(
    DEFAULT_WHATSAPP_SALES_NUMBER
  );

  const [isTransactionsOpen, setIsTransactionsOpen] = useState(false);
  const [transactions, setTransactions] = useState<CompanyCreditTransaction[]>(
    []
  );
  const [loadingTransactions, setLoadingTransactions] = useState(false);

  const [isVerifiedCompany, setIsVerifiedCompany] = useState<boolean | null>(
    null
  );
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(true);
  const [studyFilter, setStudyFilter] = useState<StudyFilterKey>("todos");

  const [vacancies, setVacancies] = useState<DashboardVacancyItem[]>([]);
  const [recentStudies, setRecentStudies] = useState<DashboardStudyItem[]>([]);
  const [recentApplications, setRecentApplications] = useState<
    DashboardRecentApplicationItem[]
  >([]);
  const [activeVacanciesCount, setActiveVacanciesCount] = useState(0);
  const [activeOperativeCount, setActiveOperativeCount] = useState(0);
  const [activeAdminCount, setActiveAdminCount] = useState(0);
  const [totalApplicantsCount, setTotalApplicantsCount] = useState(0);
  const [pendingApplicantsCount, setPendingApplicantsCount] = useState(0);
  const [totalStudiesCount, setTotalStudiesCount] = useState(0);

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

  const refreshCompanyCredits = useCallback(async () => {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data: comp } = await supabase
        .from("companies")
        .select(
          "plan_name, plan_expires_at, credits_security_studies, credits_job_posts, credits_featured, credits_urgent, credits_flash, credits_confidential"
        )
        .eq("owner_id", user.id)
        .maybeSingle();

      if (comp) {
        setPlanName(comp.plan_name || "basico");
        setPlanExpiresAt(comp.plan_expires_at ?? null);
        setCredits(Number(comp.credits_security_studies ?? 0));
        setCreditsJobPosts(Number(comp.credits_job_posts ?? 0));
        setCreditsFeatured(Number(comp.credits_featured ?? 0));
        setCreditsUrgent(Number(comp.credits_urgent ?? 0));
        setCreditsFlash(Number(comp.credits_flash ?? 0));
        setCreditsConfidential(Number(comp.credits_confidential ?? 0));
      }
    } catch {}
  }, []);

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
      setIsLoadingDashboard(true);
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
                contact_person:
                  user.user_metadata?.full_name || "Contacto Empresa",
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

      if (!currentCompanyId) {
        setVacancies([]);
        setRecentStudies([]);
        setRecentApplications([]);
        setActiveVacanciesCount(0);
        setActiveOperativeCount(0);
        setActiveAdminCount(0);
        setTotalApplicantsCount(0);
        setPendingApplicantsCount(0);
        setTotalStudiesCount(0);
        setIsLoadingDashboard(false);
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

        // Vacantes de la empresa para conteo de postulados y desglose Oper./Admin.
        let compJobsList: Array<{
          id: string;
          is_active?: boolean | null;
          profile_segment?: string | null;
          role_required?: string | null;
          title?: string | null;
        }> = [];

        const { data: compJobs, error: compJobsErr } = await supabase
          .from("job_posts")
          .select("id, is_active, profile_segment, role_required, title")
          .eq("company_id", currentCompanyId);

        if (!compJobsErr && Array.isArray(compJobs)) {
          compJobsList = compJobs;
        } else {
          const { data: fallbackJobs } = await supabase
            .from("job_posts")
            .select("id, is_active, role_required, title")
            .eq("company_id", currentCompanyId);
          compJobsList = Array.isArray(fallbackJobs) ? fallbackJobs : [];
        }

        let operCount = 0;
        let admCount = 0;
        for (const job of compJobsList) {
          if (!job.is_active) continue;
          const seg: ProfileSegment =
            job.profile_segment === "administrativo" ||
            job.profile_segment === "operativo"
              ? job.profile_segment
              : inferProfileSegment(job.role_required || job.title);
          if (seg === "administrativo") {
            admCount += 1;
          } else {
            operCount += 1;
          }
        }
        setActiveOperativeCount(operCount);
        setActiveAdminCount(admCount);

        const jobIds = compJobsList.map((j) => j.id);
        const jobTitleMap = new Map(
          compJobsList.map((j) => [j.id, j.title || "Vacante"])
        );
        if (jobIds.length > 0) {
          const [
            { count: aCount },
            { count: unreadCount, error: unreadErr },
            recentAppsRes,
          ] = await Promise.all([
            supabase
              .from("applications")
              .select("*", { count: "exact", head: true })
              .in("job_id", jobIds),
            supabase
              .from("applications")
              .select("*", { count: "exact", head: true })
              .in("job_id", jobIds)
              .is("viewed_at", null)
              .neq("status", "descartado"),
            supabase
              .from("applications")
              .select("id, job_id, candidate_id, status, viewed_at, created_at")
              .in("job_id", jobIds)
              .neq("status", "descartado")
              .order("created_at", { ascending: false })
              .limit(5),
          ]);

          setTotalApplicantsCount(aCount ?? 0);

          if (!unreadErr && typeof unreadCount === "number") {
            setPendingApplicantsCount(unreadCount);
          } else {
            const { count: fallbackPending, error: fallbackErr } =
              await supabase
                .from("applications")
                .select("*", { count: "exact", head: true })
                .in("job_id", jobIds)
                .eq("status", "postulado");
            setPendingApplicantsCount(
              !fallbackErr && typeof fallbackPending === "number"
                ? fallbackPending
                : aCount ?? 0
            );
          }

          let rawRecentApps: any[] = [];
          if (!recentAppsRes.error && Array.isArray(recentAppsRes.data)) {
            rawRecentApps = recentAppsRes.data;
          } else {
            const { data: fallbackRecent } = await supabase
              .from("applications")
              .select("id, job_id, candidate_id, status, created_at")
              .in("job_id", jobIds)
              .neq("status", "descartado")
              .order("created_at", { ascending: false })
              .limit(5);
            if (Array.isArray(fallbackRecent)) {
              rawRecentApps = fallbackRecent;
            }
          }

          if (rawRecentApps.length > 0) {
            const recentCandIds = Array.from(
              new Set(
                rawRecentApps
                  .map((a: any) => a.candidate_id)
                  .filter(Boolean)
              )
            );
            const { data: recentProfs } =
              recentCandIds.length > 0
                ? await supabase
                    .from("profiles")
                    .select("id, full_name")
                    .in("id", recentCandIds)
                : { data: [] as any[] };
            const recentProfMap = new Map(
              (recentProfs || []).map((p: any) => [p.id, p.full_name])
            );

            setRecentApplications(
              rawRecentApps.map((a: any) => ({
                id: a.id,
                job_id: a.job_id,
                job_title: jobTitleMap.get(a.job_id) || "Vacante",
                candidate_name:
                  recentProfMap.get(a.candidate_id) || "Aspirante",
                viewed_at:
                  typeof a.viewed_at === "string" ? a.viewed_at : null,
                status: a.status || "postulado",
                created_date:
                  formatShortDate(a.created_at) ||
                  new Date(a.created_at).toLocaleDateString("es-CO"),
              }))
            );
          } else {
            setRecentApplications([]);
          }
        } else {
          setTotalApplicantsCount(0);
          setPendingApplicantsCount(0);
          setRecentApplications([]);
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
              const resolvedSegment: ProfileSegment =
                j.profile_segment === "administrativo" ||
                j.profile_segment === "operativo"
                  ? j.profile_segment
                  : inferProfileSegment(j.role_required || j.title);

              return {
                id: j.id,
                title: j.title,
                role_required: j.role_required ?? null,
                profile_segment: resolvedSegment,
                city: j.city || j.zone_neighborhood || "Colombia",
                zone: j.zone_neighborhood || j.city || "Colombia",
                applicants_count: appCount,
                is_active: Boolean(j.is_active),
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

      // 3. Cargar las órdenes recientes de la empresa
      try {
        const { data: studiesData, error: studiesError } = await supabase
          .from("security_study_orders")
          .select("*")
          .eq("company_id", currentCompanyId)
          .order("created_at", { ascending: false })
          .limit(10);

        const rawStudies =
          !studiesError && Array.isArray(studiesData) ? studiesData : [];

        if (rawStudies.length > 0) {
          const candIds = rawStudies
            .map((s: any) => s.candidate_id)
            .filter(Boolean);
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
          const profMap = new Map(
            (profs || []).map((p: any) => [p.id, p.full_name])
          );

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

              if (
                (!candName || !candNatId) &&
                typeof s.final_concept === "string"
              ) {
                if (!candName) {
                  const nameMatch = s.final_concept.match(
                    /para\s+([^(\n]+?)\s*\(/i
                  );
                  if (nameMatch?.[1]) candName = nameMatch[1].trim();
                }
                if (!candNatId) {
                  const idMatch = s.final_concept.match(/C\.C\.\s*([^,\n)]+)/i);
                  if (idMatch?.[1]) candNatId = idMatch[1].trim();
                }
              }

              if (!candName) candName = "Evaluado";
              if (!candNatId) candNatId = "Por confirmar";

              const modality = resolveStudyModality(s);

              return {
                id: s.id,
                candidate_name: candName,
                national_id: candNatId,
                is_external: Boolean(s.is_external_candidate || !s.candidate_id),
                modality_short: modality.shortLabel,
                modality_full: modality.fullLabel,
                status: s.status || "en_proceso",
                scheduled_date: formatShortDate(s.scheduled_date),
                report_url: s.report_pdf_url || null,
                created_date:
                  formatShortDate(s.created_at) ||
                  new Date(s.created_at).toLocaleDateString("es-CO"),
              };
            })
          );
        } else {
          setRecentStudies([]);
        }
      } catch {
        setRecentStudies([]);
      } finally {
        setIsLoadingDashboard(false);
      }
    }

    loadDashboardData();

    const handleCreditsUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{
        credits_job_posts?: number;
        credits_security_studies?: number;
      } | null>;
      if (customEvent?.detail) {
        if (typeof customEvent.detail.credits_job_posts === "number") {
          setCreditsJobPosts(customEvent.detail.credits_job_posts);
        }
        if (typeof customEvent.detail.credits_security_studies === "number") {
          setCredits(customEvent.detail.credits_security_studies);
        }
      }
      refreshCompanyCredits();
    };

    window.addEventListener("fv:company-credits-updated", handleCreditsUpdated);
    return () => {
      window.removeEventListener(
        "fv:company-credits-updated",
        handleCreditsUpdated
      );
    };
  }, [refreshCompanyCredits]);

  const filteredStudies = useMemo(() => {
    if (studyFilter === "todos") return recentStudies;
    if (studyFilter === "favorable") {
      return recentStudies.filter((s) => s.status === "aprobado");
    }
    if (studyFilter === "riesgo") {
      return recentStudies.filter((s) => s.status === "rechazado_riesgo");
    }
    return recentStudies.filter(
      (s) => s.status !== "aprobado" && s.status !== "rechazado_riesgo"
    );
  }, [recentStudies, studyFilter]);

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    nit: companyNit,
    packageType:
      "Recarga de Unidades B2B (Vacantes, Potenciadores y Estudios)",
  });

  const formattedPlanLabel = formatCompanyPlanLabel(planName);
  const planExpiryDate = planExpiresAt ? new Date(planExpiresAt) : null;
  const isPlanExpired = Boolean(
    planExpiryDate &&
      !Number.isNaN(planExpiryDate.getTime()) &&
      planExpiryDate.getTime() < Date.now()
  );

  const formattedPlanExpiry = planExpiresAt
    ? `${isPlanExpired ? "Venció el" : "Vigente hasta"} ${
        formatShortDate(planExpiresAt) || ""
      }`
    : `${formattedPlanLabel} sin vencimiento`;

  const totalBoosters =
    creditsFeatured + creditsUrgent + creditsFlash + creditsConfidential;

  const balanceRows = [
    {
      label: "Créditos de Estudios",
      value: credits,
      icon: ShieldCheck,
      accent: "text-emerald-600",
    },
    {
      label: "Cupos de Vacantes",
      value: creditsJobPosts,
      icon: Briefcase,
      accent: "text-[#005DA4]",
    },
    {
      label: "Vacantes Destacadas",
      value: creditsFeatured,
      icon: Award,
      accent: "text-amber-600",
    },
    {
      label: "Publicación Urgente",
      value: creditsUrgent,
      icon: AlertCircle,
      accent: "text-rose-600",
    },
    {
      label: "Publicación Flash",
      value: creditsFlash,
      icon: Zap,
      accent: "text-[#005DA4]",
    },
    {
      label: "Vacante Confidencial",
      value: creditsConfidential,
      icon: EyeOff,
      accent: "text-slate-600",
    },
  ];

  const studyFilters: Array<{ key: StudyFilterKey; label: string }> = [
    { key: "todos", label: "Todos" },
    { key: "en_proceso", label: "En Proceso" },
    { key: "favorable", label: "Favorable" },
    { key: "riesgo", label: "Riesgo" },
  ];

  return (
    <div className="w-full flex flex-col gap-6">
      {/* 1. Encabezado del Dashboard */}
        <header className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {companyName}
              </h1>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                  isPlanExpired
                    ? "bg-rose-50 text-rose-800 border border-rose-200/70"
                    : "bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                }`}
              >
                {formattedPlanLabel} · {isPlanExpired ? "Vencido" : "Activo"}
              </span>
              {isVerifiedCompany === true && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>Empresa Verificada</span>
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600">
              Control de vacantes operativas y administrativas, estudios de
              confiabilidad en curso y cobertura de relevos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/empresa/vacantes/nueva"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Nueva Vacante</span>
            </Link>
            <Link
              href="/empresa/estudios"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#005DA4] bg-[#EFF6FF] text-[#005DA4] hover:bg-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              <span>Solicitar Estudio</span>
            </Link>
            <Link
              href="/empresa/relevos"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Radar className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
              <span>Radar de Relevos</span>
            </Link>
          </div>
        </header>

        {/* Banner informativo si la empresa aún no está verificada */}
        {isVerifiedCompany === false && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200/70 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                <Shield
                  className="w-4 h-4 text-amber-700"
                  strokeWidth={1.75}
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-amber-900">
                    Cuenta en proceso de verificación por FuerzaVerificada
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200/70 font-mono">
                    VALIDACIÓN NIT
                  </span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Puedes configurar tus vacantes y solicitar estudios de
                  poligrafía o visita domiciliaria. Tus ofertas serán visibles
                  al público en cuanto validemos tu personería jurídica ante la
                  SuperVigilancia.
                </p>
              </div>
            </div>

            <Link
              href="/precios-empresas"
              className="rounded-lg text-xs h-8 px-3 shrink-0 font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100/60 transition-colors inline-flex items-center whitespace-nowrap"
            >
              Planes Corporativos
            </Link>
          </div>
        )}

        {/* 2. Fila de 4 KPIs */}
        <section
          aria-label="Indicadores principales"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          {/* KPI 1: Vacantes Activas */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Vacantes Activas
              </span>
              <Briefcase
                className="w-4 h-4 text-[#005DA4] shrink-0"
                strokeWidth={1.75}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {activeVacanciesCount}
              </span>
              <span className="text-xs text-slate-500 tabular-nums text-right">
                {activeVacanciesCount > 0
                  ? `${activeOperativeCount} Oper. · ${activeAdminCount} Admin.`
                  : "Sin activas"}
              </span>
            </div>
          </div>

          {/* KPI 2: Postulados por Revisar */}
          <Link
            href="/empresa/postulaciones"
            className="bg-white border border-slate-200 hover:border-[#005DA4]/50 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 group-hover:text-[#005DA4] transition-colors">
                Postulados por Revisar
              </span>
              <Users
                className="w-4 h-4 text-[#005DA4] shrink-0"
                strokeWidth={1.75}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {pendingApplicantsCount}
              </span>
              <span className="text-xs text-slate-500 tabular-nums text-right">
                Sin leer · {totalApplicantsCount} en total
              </span>
            </div>
          </Link>

          {/* KPI 3: Créditos de Estudios */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Créditos de Estudios
              </span>
              <ShieldCheck
                className="w-4 h-4 text-emerald-600 shrink-0"
                strokeWidth={1.75}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {credits}
              </span>
              <span className="text-xs text-slate-500 tabular-nums text-right">
                Poligrafía y Visitas
              </span>
            </div>
          </div>

          {/* KPI 4: Saldos de Publicación */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Saldos de Publicación
              </span>
              <Layers
                className="w-4 h-4 text-[#005DA4] shrink-0"
                strokeWidth={1.75}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {creditsJobPosts}
              </span>
              <span className="text-xs text-slate-500 tabular-nums text-right">
                {totalBoosters > 0
                  ? `${totalBoosters} potenciadores`
                  : "Cupos vacantes"}
              </span>
            </div>
          </div>
        </section>

        {/* 3. Cuerpo Principal en 2 Columnas Asimétricas */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna Izquierda (8/12): Estudios de Confiabilidad Recientes + Últimas Postulaciones */}
          <div className="lg:col-span-8 flex flex-col gap-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                  Estudios de Confiabilidad Recientes
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dictámenes de poligrafía, visitas domiciliarias y verificación
                  de antecedentes.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Filtrar estudios por estado"
                className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 overflow-x-auto max-w-full shrink-0"
              >
                {studyFilters.map((tab) => {
                  const isActive = studyFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setStudyFilter(tab.key)}
                      className={`px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? "bg-white text-slate-900 font-semibold shadow-sm"
                          : "text-slate-600 hover:text-slate-900 font-medium"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isLoadingDashboard ? (
              <div className="px-5 py-12 text-center space-y-2">
                <div className="w-6 h-6 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500">
                  Cargando estudios de confiabilidad...
                </p>
              </div>
            ) : recentStudies.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto">
                  <ShieldCheck
                    className="w-5 h-5 text-slate-400"
                    strokeWidth={1.75}
                  />
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  Aún no has solicitado estudios de confiabilidad
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Solicita validaciones de antecedentes, visitas domiciliarias o
                  pruebas de poligrafía para tus candidatos o evaluados
                  externos.
                </p>
                <div className="pt-1.5">
                  <Link
                    href="/empresa/estudios"
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                    <span>Solicitar primer estudio</span>
                  </Link>
                </div>
              </div>
            ) : filteredStudies.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  No hay estudios en esta categoría
                </p>
                <p className="text-xs text-slate-500">
                  Prueba cambiando el filtro para ver las demás evaluaciones
                  recientes.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setStudyFilter("todos")}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                  >
                    Mostrar todos
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3">Evaluado</th>
                      <th className="px-4 py-3">Modalidad</th>
                      <th className="px-4 py-3">Fecha de Cita</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-5 py-3 text-right">Informe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredStudies.map((study) => {
                      const statusMeta = getStudyStatusMeta(study.status);
                      return (
                        <tr
                          key={study.id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="px-5 py-3.5 align-middle">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-slate-900">
                                {study.candidate_name}
                              </span>
                              {study.is_external && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                                  Externo
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                              C.C. {study.national_id}
                            </div>
                          </td>
                          <td
                            className="px-4 py-3.5 align-middle text-slate-700 font-medium"
                            title={study.modality_full}
                          >
                            {study.modality_short}
                          </td>
                          <td className="px-4 py-3.5 align-middle tabular-nums whitespace-nowrap">
                            {study.scheduled_date ? (
                              <div className="text-slate-800 font-medium">
                                {study.scheduled_date}
                              </div>
                            ) : (
                              <div className="text-slate-500">Por agendar</div>
                            )}
                            <div className="text-[11px] text-slate-400">
                              Rad. {study.created_date}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 align-middle text-right">
                            {study.report_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openSecureDocument(study.report_url!)
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <FileText
                                  className="w-3.5 h-3.5 text-[#005DA4]"
                                  strokeWidth={1.75}
                                />
                                <span>Ver Informe PDF</span>
                              </button>
                            ) : (
                              <Link
                                href="/empresa/estudios"
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#005DA4] transition-colors whitespace-nowrap"
                              >
                                <span>Ver Avance</span>
                                <ChevronRight
                                  className="w-3.5 h-3.5"
                                  strokeWidth={1.75}
                                />
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 tabular-nums">
                Mostrando {filteredStudies.length} de {totalStudiesCount}{" "}
                {totalStudiesCount === 1 ? "estudio" : "estudios"}
              </span>
              <Link
                href="/empresa/estudios"
                className="inline-flex items-center gap-1 font-semibold text-[#005DA4] hover:text-[#004882] transition-colors whitespace-nowrap"
              >
                <span>Ver historial completo</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          </section>

          {/* Tarjeta Compacta: Últimas Postulaciones Recibidas */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                  Últimas Postulaciones Recibidas
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Seguimiento rápido de nuevos aspirantes en tus vacantes
                  activas.
                </p>
              </div>
              <Link
                href="/empresa/postulaciones"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#005DA4] hover:text-[#004882] transition-colors shrink-0 whitespace-nowrap"
              >
                <span>Abrir bandeja</span>
                <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Link>
            </div>

            {isLoadingDashboard ? (
              <div className="px-5 py-8 text-center space-y-2">
                <div className="w-5 h-5 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500">
                  Cargando postulaciones recientes...
                </p>
              </div>
            ) : recentApplications.length === 0 ? (
              <div className="px-5 py-8 text-center space-y-2">
                <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto">
                  <Inbox
                    className="w-4 h-4 text-slate-400"
                    strokeWidth={1.75}
                  />
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  Sin postulaciones recientes
                </p>
                <p className="text-xs text-slate-500">
                  Cuando los candidatos se postulen a tus ofertas aparecerán
                  aquí para revisión rápida.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {recentApplications.map((app) => {
                  const isUnread = !app.viewed_at;
                  return (
                    <div
                      key={app.id}
                      className="px-5 py-3 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {isUnread && (
                            <span
                              className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={`truncate ${
                              isUnread
                                ? "font-semibold text-slate-900"
                                : "font-medium text-slate-700"
                            }`}
                          >
                            {app.candidate_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          <span className="truncate">{app.job_title}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="shrink-0">{app.created_date}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        {isUnread ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70 whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#005DA4]" />
                            <span>Sin leer</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                            <Check
                              className="w-3 h-3 text-emerald-600"
                              strokeWidth={1.75}
                            />
                            <span>Visto</span>
                          </span>
                        )}

                        <Link
                          href="/empresa/postulaciones"
                          className="inline-flex items-center gap-1 font-semibold text-[#005DA4] hover:text-[#004882] transition-colors whitespace-nowrap"
                        >
                          <span>Revisar</span>
                          <ArrowRight
                            className="w-3.5 h-3.5"
                            strokeWidth={1.75}
                          />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </div>

          {/* Columna Derecha (4/12): Vacantes Recientes + Saldo del Plan */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* Tarjeta 1: Vacantes Recientes */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                  Vacantes Recientes
                </h2>
                <Link
                  href="/empresa/vacantes"
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#005DA4] hover:text-[#004882] transition-colors whitespace-nowrap"
                >
                  <span>Ver todas</span>
                  <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </Link>
              </div>

              {isLoadingDashboard ? (
                <div className="px-5 py-8 text-center space-y-2">
                  <div className="w-5 h-5 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs text-slate-500">Cargando vacantes...</p>
                </div>
              ) : vacancies.length === 0 ? (
                <div className="px-5 py-8 text-center space-y-2.5">
                  <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto">
                    <Briefcase
                      className="w-4 h-4 text-slate-400"
                      strokeWidth={1.75}
                    />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Sin vacantes publicadas
                  </p>
                  <p className="text-xs text-slate-500">
                    Publica tu primera oferta para recibir aspirantes
                    verificados.
                  </p>
                  <div className="pt-1">
                    <Link
                      href="/empresa/vacantes/nueva"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFF6FF] text-[#005DA4] hover:bg-blue-100/70 text-xs font-semibold transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Publicar primera vacante</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {vacancies.map((vac) => {
                    const isAdmin = vac.profile_segment === "administrativo";
                    return (
                      <div
                        key={vac.id}
                        className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 leading-snug line-clamp-1">
                            {vac.title}
                          </p>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${
                              isAdmin
                                ? "bg-slate-100 text-slate-700 border border-slate-200/80"
                                : "bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70"
                            }`}
                          >
                            {isAdmin ? "Administrativo" : "Operativo"}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 text-slate-500 min-w-0 tabular-nums">
                            <MapPin
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span className="truncate">{vac.city}</span>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-medium text-slate-700 shrink-0">
                              {vac.applicants_count}{" "}
                              {vac.applicants_count === 1
                                ? "postulado"
                                : "postulados"}
                            </span>
                          </div>
                          <Link
                            href={`/empresa/vacantes/${vac.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-[#005DA4] hover:text-[#004882] transition-colors shrink-0 whitespace-nowrap"
                          >
                            <span>Abrir ATS</span>
                            <ArrowRight
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                            />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Tarjeta 2: Saldo del Plan */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-slate-200">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                    Saldo del Plan
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {formattedPlanExpiry}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                    isPlanExpired
                      ? "bg-rose-50 text-rose-800 border border-rose-200/70"
                      : "bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                  }`}
                >
                  {isPlanExpired ? "Vencido" : "Vigente"}
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {balanceRows.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="flex items-center gap-2 text-slate-600 font-medium min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${item.accent}`}
                          strokeWidth={1.75}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-baseline gap-1 shrink-0 tabular-nums">
                        <strong className="text-sm font-bold text-slate-900">
                          {item.value}
                        </strong>
                        <span className="text-[11px] text-slate-500">disp.</span>
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <a
                  href={whatsappRechargeLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold transition-colors"
                >
                  <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
                  <span>Recargar por WhatsApp Corporativo</span>
                </a>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleOpenTransactions}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#005DA4] transition-colors cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Últimos movimientos</span>
                  </button>
                  <Link
                    href="/precios-empresas"
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#005DA4] hover:text-[#004882] transition-colors whitespace-nowrap"
                  >
                    <span>Ver planes</span>
                    <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </Link>
                </div>
              </div>
            </section>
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
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-lg p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h3
                    id="b2b-transactions-modal-title"
                    className="text-sm font-semibold text-slate-900 tracking-tight"
                  >
                    Últimos movimientos de unidades B2B
                  </h3>
                  <p className="text-xs text-slate-500">
                    Historial reciente de consumos, recargas y asignaciones de
                    plan (últimos 10).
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
                <div className="w-6 h-6 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500 font-medium">
                  Consultando movimientos recientes...
                </p>
              </div>
            ) : transactions.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 space-y-1.5 px-4">
                <History
                  className="w-7 h-7 text-slate-300 mx-auto"
                  strokeWidth={1.75}
                />
                <p className="text-xs font-semibold text-slate-700">
                  Aún no hay movimientos registrados
                </p>
                <p className="text-[11px] text-slate-500">
                  Cuando publiques vacantes o recargues unidades B2B, los
                  movimientos aparecerán aquí.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {transactions.map((tx) => {
                  const deltaBadges = [
                    { label: "Vacantes", delta: Number(tx.delta_job_posts || 0) },
                    {
                      label: "Estudios",
                      delta: Number(tx.delta_security_studies || 0),
                    },
                    {
                      label: "Destacada",
                      delta: Number(tx.delta_featured || 0),
                    },
                    { label: "Urgente", delta: Number(tx.delta_urgent || 0) },
                    { label: "Flash", delta: Number(tx.delta_flash || 0) },
                    {
                      label: "Confidencial",
                      delta: Number(tx.delta_confidential || 0),
                    },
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
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200/70"
                                  : "bg-white text-slate-700 border-slate-200"
                              }`}
                            >
                              <span>{item.label}:</span>
                              <span>
                                {item.delta > 0 ? `+${item.delta}` : item.delta}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 flex justify-end">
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
