"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Shield,
  Briefcase,
  MapPin,
  Clock,
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Zap,
  Bike,
  Search,
  Filter,
  Check,
  Building2,
  Calendar,
  FileCheck,
  ChevronRight,
  X,
  ArrowRight,
  Bookmark,
  EyeOff,
  ExternalLink,
  ChevronDown,
  Building,
  BadgeCheck,
  Banknote,
  Star,
  GraduationCap,
  Users,
  HelpCircle,
  Lock,
  SlidersHorizontal,
} from "lucide-react";
import { ShareJobButton } from "@/components/public/ShareJobButton";
import { calculateMatchScore } from "@/lib/utils/matchCalculator";
import { parseWorkExperienceJson } from "@/lib/utils/workExperienceJson";
import {
  normalizeSecurityRole,
  formatSecurityRoleLabel,
  inferProfileSegment,
} from "@/lib/utils/roleNormalizer";
import {
  formatShiftLabel,
  SHIFT_OPTIONS,
  OFFICIAL_SECURITY_PROFILES,
  matchesOfficialSecurityProfile,
} from "@/lib/utils/shiftNormalizer";
import {
  JobPost,
  CourseSemaphore,
  ProfileSegment,
  ScreeningQuestionItem,
} from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/lib/supabase/useAuth";

export type JobPostWithCompany = JobPost & {
  company_name: string;
  is_verified_company: boolean;
  companies?: {
    company_name?: string | null;
    is_verified_company?: boolean | null;
  } | null;
};

function resolveJobSegment(job: JobPostWithCompany): ProfileSegment {
  if (
    job.profile_segment === "operativo" ||
    job.profile_segment === "administrativo"
  ) {
    return job.profile_segment;
  }
  return inferProfileSegment(job.role_required);
}

function jobRequiresSecurityCourse(job: JobPostWithCompany): boolean {
  if (resolveJobSegment(job) === "administrativo") {
    return false;
  }
  return job.requires_active_course === true;
}

const INITIAL_JOBS: JobPostWithCompany[] = [];

function formatRelativeDate(dateString?: string): string {
  if (!dateString) return "Publicada recientemente";
  const now = new Date();
  const date = new Date(dateString);
  const diffMs = now.getTime() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffHours < 1) {
    return "Hace unos minutos";
  } else if (diffHours < 24) {
    return `Hace ${diffHours} horas`;
  } else if (diffDays === 1) {
    return "Hace 1 día";
  } else if (diffDays < 7) {
    return `Hace ${diffDays} días`;
  } else if (diffDays < 14) {
    return "Hace 1 semana";
  } else if (diffDays < 30) {
    return `Hace ${Math.floor(diffDays / 7)} semanas`;
  } else {
    const months = Math.floor(diffDays / 30);
    return `Hace ${months} mes${months > 1 ? "es" : ""}`;
  }
}

function normalizeFilterStr(str?: string | null): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function getDisplayCompanyName(job: JobPostWithCompany): string {
  if (job.hide_company_name === true) {
    return (
      job.custom_company_alias?.trim() ||
      "Empresa confidencial del sector seguridad"
    );
  }
  return job.company_name;
}

function getJobScreeningQuestions(job: JobPostWithCompany): ScreeningQuestionItem[] {
  if (!Array.isArray(job.screening_questions)) return [];
  return job.screening_questions.filter(
    (q): q is ScreeningQuestionItem =>
      Boolean(q && typeof q.question === "string" && q.question.trim().length > 0)
  );
}

function VacantesContent() {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, role, isAuthenticated } = useAuth();

  const [jobs, setJobs] = useState<JobPostWithCompany[]>(INITIAL_JOBS);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [appliedJobIds, setAppliedJobIds] = useState<Record<string, boolean>>({});
  const [savedJobIds, setSavedJobIds] = useState<Record<string, boolean>>({});
  const [onlySavedFilter, setOnlySavedFilter] = useState<boolean>(false);
  const [hiddenJobIds, setHiddenJobIds] = useState<Record<string, boolean>>({});
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const deepLinkedJobRef = useRef<string | null>(null);

  const savedJobsStorageKey = `fv_saved_jobs_${user?.id || "guest"}`;

  // Hydrate persistent favorites from localStorage whenever user/key resolves
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(savedJobsStorageKey);
      if (!raw) {
        setSavedJobIds({});
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const sanitized: Record<string, boolean> = {};
        Object.entries(parsed).forEach(([id, val]) => {
          if (typeof id === "string" && id.trim() && val === true) {
            sanitized[id] = true;
          }
        });
        setSavedJobIds(sanitized);
      } else {
        setSavedJobIds({});
      }
    } catch {
      setSavedJobIds({});
    }
  }, [savedJobsStorageKey]);

  // Computrabajo-style search inputs
  const [searchTerm, setSearchTerm] = useState("");
  const [locationFilter, setLocationFilter] = useState("");

  // Dropdown filter states (Computrabajo style)
  const [segmentFilter, setSegmentFilter] = useState<"todos" | ProfileSegment>("todos");
  const [sortBy, setSortBy] = useState<"recientes" | "salario">("recientes");
  const [dateFilter, setDateFilter] = useState<string>("todas");
  const [categoryFilter, setCategoryFilter] = useState<string>("todas");
  const [experienceFilter, setExperienceFilter] = useState<string>("todos");
  const [salaryFilter, setSalaryFilter] = useState<string>("todos");
  const [shiftFilter, setShiftFilter] = useState<string>("todos");
  const [contractFilter, setContractFilter] = useState<string>("todos");
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);

  // Close dropdown on outside click / touch or Escape key
  useEffect(() => {
    function handleOutsideInteraction(e: MouseEvent | TouchEvent) {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest(".filter-dropdown-container")) {
        setOpenDropdown(null);
      }
    }
    function handleEscapeKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenDropdown(null);
        setMobileFiltersOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideInteraction);
    document.addEventListener("touchstart", handleOutsideInteraction, { passive: true });
    document.addEventListener("keydown", handleEscapeKey);
    return () => {
      document.removeEventListener("mousedown", handleOutsideInteraction);
      document.removeEventListener("touchstart", handleOutsideInteraction);
      document.removeEventListener("keydown", handleEscapeKey);
    };
  }, []);

  // Read URL search params on mount & on searchParams change
  useEffect(() => {
    const locParam =
      searchParams.get("ciudad") ||
      searchParams.get("location") ||
      searchParams.get("city") ||
      "";
    setLocationFilter(locParam);

    const roleParam =
      searchParams.get("q") ||
      searchParams.get("search") ||
      searchParams.get("role") ||
      "";
    setSearchTerm(roleParam);

    const catParam =
      searchParams.get("categoria") ||
      searchParams.get("category") ||
      "";
    if (catParam.trim()) {
      setCategoryFilter(normalizeSecurityRole(catParam));
    }

    const segParam = (searchParams.get("segmento") || "").toLowerCase().trim();
    if (segParam === "operativo" || segParam === "administrativo") {
      setSegmentFilter(segParam);
    }

    const deepLinkJobId =
      searchParams.get("jobId") || searchParams.get("apply");
    if (deepLinkJobId) {
      setSelectedJobId(deepLinkJobId);
    }
  }, [searchParams]);

  // Load real vacancies from Supabase
  useEffect(() => {
    async function fetchRealJobs() {
      try {
        // 1. SELECT primario sobre public.job_posts filtrando estrictamente por is_active = true
        let { data, error } = await supabase
          .from("job_posts")
          .select("*, companies(company_name, is_verified_company)")
          .eq("is_active", true)
          .order("created_at", { ascending: false });

        // Respaldo resiliente: si el JOIN con companies falla en PostgREST (ej. sin relación en cache),
        // hacer SELECT plano directo sobre job_posts para asegurar que NUNCA se descarten las vacantes
        if (error || !data) {
          const direct = await supabase
            .from("job_posts")
            .select("*")
            .eq("is_active", true)
            .order("created_at", { ascending: false });

          if (!direct.error && direct.data) {
            data = direct.data;
            error = null;
          }
        }

        // Respaldo de compatibilidad histórica si la tabla de vacantes es 'jobs'
        if (error || !data || data.length === 0) {
          const fallback = await supabase
            .from("jobs")
            .select("*, companies(company_name, is_verified_company)")
            .eq("is_active", true)
            .order("created_at", { ascending: false });

          if (!fallback.error && fallback.data && fallback.data.length > 0) {
            data = fallback.data;
            error = null;
          } else {
            const fallbackDirect = await supabase
              .from("jobs")
              .select("*")
              .eq("is_active", true)
              .order("created_at", { ascending: false });
            if (!fallbackDirect.error && fallbackDirect.data) {
              data = fallbackDirect.data;
              error = null;
            }
          }
        }

        if (!error && data && data.length > 0) {
          // Resolver nombres de empresa de forma segura si no vinieron por join relacional
          const missingCompanyIds = Array.from(
            new Set(
              data
                .filter((j: any) => !j.companies?.company_name && j.company_id)
                .map((j: any) => j.company_id)
            )
          );

          let companyMap: Record<string, { company_name: string; is_verified_company: boolean }> = {};
          if (missingCompanyIds.length > 0) {
            try {
              const { data: compData } = await supabase
                .from("companies")
                .select("id, company_name, is_verified_company")
                .in("id", missingCompanyIds);

              if (compData) {
                compData.forEach((c: any) => {
                  companyMap[c.id] = {
                    company_name: c.company_name,
                    is_verified_company: c.is_verified_company === true,
                  };
                });
              }
            } catch {}
          }

          const mapped: JobPostWithCompany[] = data.map((j: any) => {
            const resolvedVerified =
              j.companies?.is_verified_company === true ||
              companyMap[j.company_id]?.is_verified_company === true;
            const resolvedCompanyName =
              j.companies?.company_name ||
              companyMap[j.company_id]?.company_name ||
              "Empresa de Seguridad";

            return {
              ...j,
              profile_segment:
                j.profile_segment === "operativo" ||
                j.profile_segment === "administrativo"
                  ? j.profile_segment
                  : inferProfileSegment(j.role_required),
              is_flash: j.is_flash === true,
              requires_active_course: j.requires_active_course === true,
              company_name: resolvedCompanyName,
              is_verified_company: resolvedVerified,
              companies: {
                company_name: resolvedCompanyName,
                is_verified_company: resolvedVerified,
              },
            };
          });

          setJobs(mapped);
          if (mapped.length > 0) {
            setSelectedJobId((prev) => prev || mapped[0].id);
          }
          return;
        } else {
          setJobs([]);
        }
      } catch {
        setJobs([]);
      }
    }

    fetchRealJobs();
  }, [supabase]);

  // Candidate Profile State - Populated from Supabase
  const [candidateProfile, setCandidateProfile] = useState<{
    city: string;
    department: string;
    primary_role: string;
    profile_segment: ProfileSegment | null;
    selected_roles: string[];
    years_experience: number;
    work_experiences: Array<Record<string, any>>;
    education_level: string;
    has_simetric_course: boolean;
    security_courses: unknown[];
    has_military_booklet: boolean;
    has_own_motorcycle: boolean;
    has_own_vehicle: boolean;
    vehicle_type: string;
    motorcycle_cc: number;
    has_driving_license: boolean;
    driver_license_class: string;
    license_category: string;
    available_immediately: boolean;
    course_semaphore: CourseSemaphore;
    daysRemaining: number;
  }>({
    city: "",
    department: "",
    primary_role: "",
    profile_segment: null,
    selected_roles: [],
    years_experience: 0,
    work_experiences: [],
    education_level: "",
    has_simetric_course: false,
    security_courses: [],
    has_military_booklet: false,
    has_own_motorcycle: false,
    has_own_vehicle: false,
    vehicle_type: "",
    motorcycle_cc: 0,
    has_driving_license: false,
    driver_license_class: "",
    license_category: "",
    available_immediately: false,
    course_semaphore: "SIN_CURSO" as CourseSemaphore,
    daysRemaining: 0,
  });

  // Mobile detail drawer toggle
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Modal de Preguntas de Filtrado (Fase 4)
  const [screeningModalJob, setScreeningModalJob] =
    useState<JobPostWithCompany | null>(null);
  const [screeningAnswersDraft, setScreeningAnswersDraft] = useState<
    Record<string, string>
  >({});
  const [screeningError, setScreeningError] = useState<string | null>(null);
  const [isSubmittingApplication, setIsSubmittingApplication] = useState(false);

  // Estado de Verificación de Antecedentes del Candidato (Fase B)
  const [verificationLoaded, setVerificationLoaded] = useState(false);
  const [candidateVerification, setCandidateVerification] = useState<{
    is_verified: boolean;
    verification_status: string | null;
    verification_notes: string | null;
  }>({
    is_verified: false,
    verification_status: null,
    verification_notes: null,
  });
  const [verificationLockNotice, setVerificationLockNotice] = useState<
    string | null
  >(null);

  const isCandidateApproved =
    candidateVerification.is_verified === true &&
    candidateVerification.verification_status === "aprobado";
  const isCandidateRejected =
    candidateVerification.verification_status === "rechazado";
  const isApplyLockedByVerification =
    isAuthenticated &&
    role !== "company" &&
    role !== "admin" &&
    verificationLoaded &&
    !isCandidateApproved;

  useEffect(() => {
    async function loadCandidateState() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        // 1. Load candidate_profiles
        const { data: candProf } = await supabase
          .from("candidate_profiles")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

        const cpAny = candProf as any;
        setCandidateVerification({
          is_verified: cpAny?.is_verified === true,
          verification_status: cpAny?.verification_status ?? null,
          verification_notes: cpAny?.verification_notes ?? null,
        });
        setVerificationLoaded(true);

        // 2. Load candidate_courses
        const { data: course } = await supabase
          .from("candidate_courses")
          .select("*")
          .eq("candidate_id", user.id)
          .order("completion_date", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (candProf || course) {
          let semaphore: CourseSemaphore = "SIN_CURSO";
          let daysRem = 0;

          if (course?.completion_date) {
            const expDate = new Date(course.completion_date);
            expDate.setFullYear(expDate.getFullYear() + 1);
            const diffDays = Math.ceil(
              (expDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
            );
            daysRem = diffDays;
            if (diffDays > 30) semaphore = "VIGENTE";
            else if (diffDays >= 0) semaphore = "PROXIMO_A_VENCER";
            else semaphore = "VENCIDO";
          }

          setCandidateProfile((prev) => ({
            ...prev,
            city: candProf?.city || prev.city,
            department: cpAny?.department || prev.department,
            primary_role: candProf?.primary_role || prev.primary_role,
            profile_segment:
              cpAny?.profile_segment === "operativo" ||
              cpAny?.profile_segment === "administrativo"
                ? cpAny.profile_segment
                : prev.profile_segment,
            selected_roles: Array.isArray(cpAny?.selected_roles)
              ? cpAny.selected_roles
              : prev.selected_roles,
            years_experience:
              candProf?.years_experience !== undefined
                ? candProf.years_experience
                : prev.years_experience,
            work_experiences: (() => {
              if (
                Array.isArray(cpAny?.work_experiences) &&
                cpAny.work_experiences.length > 0
              ) {
                return cpAny.work_experiences;
              }
              const parsedExperiences = parseWorkExperienceJson(
                candProf?.work_experience_json
              ).experiences;
              return parsedExperiences.length > 0
                ? parsedExperiences
                : prev.work_experiences;
            })(),
            education_level: cpAny?.education_level || prev.education_level,
            has_simetric_course: Boolean(
              cpAny?.has_simetric_course ||
                (Array.isArray(cpAny?.security_courses) &&
                  cpAny.security_courses.length > 0) ||
                semaphore === "VIGENTE" ||
                semaphore === "PROXIMO_A_VENCER"
            ),
            security_courses: Array.isArray(cpAny?.security_courses)
              ? cpAny.security_courses
              : prev.security_courses,
            has_military_booklet:
              candProf?.has_military_booklet ?? prev.has_military_booklet,
            has_own_motorcycle:
              candProf?.has_own_motorcycle ?? prev.has_own_motorcycle,
            has_own_vehicle: Boolean(
              cpAny?.has_own_vehicle || candProf?.has_own_motorcycle
            ),
            vehicle_type: cpAny?.vehicle_type || prev.vehicle_type,
            motorcycle_cc: candProf?.motorcycle_cc || prev.motorcycle_cc,
            has_driving_license: Boolean(
              candProf?.has_driving_license ||
                cpAny?.driver_license_class ||
                candProf?.license_category
            ),
            driver_license_class:
              cpAny?.driver_license_class ||
              candProf?.license_category ||
              prev.driver_license_class,
            license_category:
              candProf?.license_category || prev.license_category,
            available_immediately:
              candProf?.available_immediately ?? prev.available_immediately,
            course_semaphore: course ? semaphore : prev.course_semaphore,
            daysRemaining: course ? daysRem : prev.daysRemaining,
          }));
        }

        // 3. Load existing applications to prevent duplicate submissions
        const candidateIds = Array.from(
          new Set(
            [user.id, (candProf as any)?.id, (candProf as any)?.user_id].filter(
              Boolean
            ) as string[]
          )
        );
        const { data: apps } = await supabase
          .from("applications")
          .select("*")
          .in("candidate_id", candidateIds);

        if (apps && apps.length > 0) {
          const map: Record<string, boolean> = {};
          apps.forEach((a: any) => {
            const jId = a.job_id || a.job_post_id;
            if (jId) map[jId] = true;
          });
          setAppliedJobIds((prev) => ({ ...prev, ...map }));
        }
      } catch {}
    }

    loadCandidateState();
  }, [supabase]);

  const executeApplicationInsert = async (
    job: JobPostWithCompany,
    screeningAnswers: Array<{
      question_id: string;
      question: string;
      answer: string;
    }> = []
  ): Promise<boolean> => {
    const match = calculateMatchScore(job, candidateProfile);
    setIsSubmittingApplication(true);

    try {
      const { data: userData, error: authErr } = await supabase.auth.getUser();
      const user = userData?.user;
      if (authErr || !user) {
        router.push(`/login?redirect=${encodeURIComponent("/guarda/vacantes")}`);
        return false;
      }

      // 1. Asegurar que exista fila en public.candidate_profiles antes de insertar en public.applications
      let { data: candProfRow } = await supabase
        .from("candidate_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      // Upsert silencioso requerido si la llave foránea exige fila en public.candidate_profiles
      const { data: silentUpsert, error: silentUpsertErr } = await supabase
        .from("candidate_profiles")
        .upsert({ user_id: user.id } as any, { onConflict: "user_id" })
        .select("*")
        .maybeSingle();

      if (!silentUpsertErr && silentUpsert) {
        candProfRow = silentUpsert;
      } else if (!candProfRow) {
        // Respaldo con campos NOT NULL por defecto si el usuario aún no tenía fila en candidate_profiles
        const { data: fallbackUpsert, error: fallbackUpsertErr } = await supabase
          .from("candidate_profiles")
          .upsert(
            {
              user_id: user.id,
              national_id: `CC-${user.id.slice(0, 8)}`,
              city: candidateProfile.city || "Bogotá D.C.",
              primary_role:
                candidateProfile.primary_role || "Guarda de seguridad",
              years_experience: candidateProfile.years_experience || 0,
              available_immediately: true,
            } as any,
            { onConflict: "user_id" }
          )
          .select("*")
          .maybeSingle();

        if (!fallbackUpsertErr && fallbackUpsert) {
          candProfRow = fallbackUpsert;
        } else {
          const { data: legacyUpsert } = await supabase
            .from("candidate_profiles")
            .upsert(
              {
                user_id: user.id,
                national_id: `CC-${user.id.slice(0, 8)}`,
                city: candidateProfile.city || "Bogotá D.C.",
                primary_role: "vigilante_fijo",
                years_experience: candidateProfile.years_experience || 0,
                available_immediately: true,
              } as any,
              { onConflict: "user_id" }
            )
            .select("*")
            .maybeSingle();
          if (legacyUpsert) candProfRow = legacyUpsert;
        }
      }

      const candidateProfileId = (candProfRow as any)?.id as string | undefined;
      const candidateIdsToTry = Array.from(
        new Set([user.id, candidateProfileId].filter(Boolean) as string[])
      );

      // 2. Verificar si ya existe la postulación en Supabase
      const { data: existingApp } = await supabase
        .from("applications")
        .select("id")
        .eq("job_id", job.id)
        .in("candidate_id", candidateIdsToTry)
        .maybeSingle();

      if (existingApp) {
        setAppliedJobIds((prev) => ({ ...prev, [job.id]: true }));
        setSuccessToast(`¡Postulación registrada para: ${job.title}!`);
        setTimeout(() => setSuccessToast(null), 4000);
        return true;
      }

      // 3. Insertar en public.applications enviando el ID correcto (user.id o candidateProfile.id)
      // probando status: "aplicado" y respaldo a "postulado" si existe enum application_status en DB
      let insertError: any = null;
      let insertedOk = false;
      const statusesToTry = ["aplicado", "postulado"];
      const extraMeta = {
        is_read: false,
        ...(screeningAnswers.length > 0
          ? { screening_answers: screeningAnswers }
          : {}),
      };

      for (const candId of candidateIdsToTry) {
        if (insertedOk) break;
        for (const st of statusesToTry) {
          const { error } = await supabase.from("applications").insert({
            job_id: job.id,
            candidate_id: candId,
            match_score: match.score,
            status: st as any,
            ...extraMeta,
          } as any);

          if (!error || error.code === "23505") {
            insertedOk = true;
            insertError = null;
            break;
          }
          insertError = error;

          // Respaldo si alguna columna opcional (match_score, is_read, screening_answers) no existiera
          if (
            error.message?.includes("match_score") ||
            error.message?.includes("is_read") ||
            error.message?.includes("screening_answers") ||
            error.code === "42703" ||
            error.code === "PGRST204"
          ) {
            const { error: minErr } = await supabase
              .from("applications")
              .insert({
                job_id: job.id,
                candidate_id: candId,
                status: st as any,
              });
            if (!minErr || minErr.code === "23505") {
              insertedOk = true;
              insertError = null;
              break;
            }
            insertError = minErr;
          }
        }
      }

      // Intento adicional permitiendo el DEFAULT de la columna status en PostgreSQL
      if (!insertedOk) {
        for (const candId of candidateIdsToTry) {
          const { error: defErr } = await supabase
            .from("applications")
            .insert({
              job_id: job.id,
              candidate_id: candId,
              match_score: match.score,
              ...extraMeta,
            } as any);
          if (!defErr || defErr.code === "23505") {
            insertedOk = true;
            insertError = null;
            break;
          }
          insertError = defErr;
        }
      }

      if (!insertedOk) {
        console.error(
          "Error al insertar postulación en public.applications:",
          insertError
        );
        alert(
          `No se pudo guardar tu postulación en Supabase: ${
            insertError?.message || "Verifica tu sesión o permisos de candidato."
          }`
        );
        return false;
      }

      setAppliedJobIds((prev) => ({ ...prev, [job.id]: true }));
      setSuccessToast(`¡Postulación enviada exitosamente para: ${job.title}!`);
      setTimeout(() => setSuccessToast(null), 4000);
      return true;
    } catch (err: any) {
      console.error("Excepción al registrar postulación:", err);
      alert(
        `Error al procesar la postulación: ${
          err?.message || "Intenta nuevamente."
        }`
      );
      return false;
    } finally {
      setIsSubmittingApplication(false);
    }
  };

  const handleApply = async (job: JobPostWithCompany) => {
    if (isSubmittingApplication) return;
    if (!isAuthenticated) {
      router.push(`/login?redirect=${encodeURIComponent("/vacantes")}`);
      return;
    }

    if (role === "company") {
      alert(
        "Tu cuenta actual es de Empresa de Seguridad. Las postulaciones a vacantes son exclusivas para el Personal Operativo."
      );
      return;
    }

    // Candado de verificación de antecedentes (Fase B)
    if (role !== "admin" && !isCandidateApproved) {
      const msg = isCandidateRejected
        ? `Tu perfil requiere corrección antes de postularte${
            candidateVerification.verification_notes
              ? `: "${candidateVerification.verification_notes}"`
              : "."
          } Actualiza tus soportes en Mi Hoja de Vida y Soportes.`
        : "Tu perfil aún está en verificación de antecedentes por el equipo de FuerzaVerificada. Una vez aprobado, podrás postularte a todas las vacantes.";
      setVerificationLockNotice(msg);
      setTimeout(() => setVerificationLockNotice(null), 6500);
      return;
    }

    const questions = getJobScreeningQuestions(job);
    if (questions.length > 0) {
      setScreeningModalJob(job);
      setScreeningAnswersDraft({});
      setScreeningError(null);
      return;
    }

    await executeApplicationInsert(job, []);
  };

  const handleConfirmScreeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screeningModalJob) return;

    const questions = getJobScreeningQuestions(screeningModalJob);
    const missing = questions.find(
      (q) => !(screeningAnswersDraft[q.id] || "").trim()
    );
    if (missing) {
      setScreeningError(
        "Por favor responde todas las preguntas de filtrado antes de enviar tu postulación."
      );
      return;
    }

    setScreeningError(null);
    const formattedAnswers = questions.map((q) => ({
      question_id: q.id,
      question: q.question,
      answer: (screeningAnswersDraft[q.id] || "").trim(),
    }));

    const ok = await executeApplicationInsert(
      screeningModalJob,
      formattedAnswers
    );
    if (ok) {
      setScreeningModalJob(null);
      setScreeningAnswersDraft({});
      setMobileDetailOpen(false);
    }
  };

  // Open detail drawer on mobile when arriving via ?jobId= (or ?apply=)
  useEffect(() => {
    const urlJobId = searchParams.get("jobId") || searchParams.get("apply");
    if (!urlJobId || jobs.length === 0) return;
    const found = jobs.find((item) => item.id === urlJobId);
    if (!found) return;
    setSelectedJobId(found.id);
    if (
      typeof window !== "undefined" &&
      window.innerWidth < 1024 &&
      deepLinkedJobRef.current !== found.id
    ) {
      deepLinkedJobRef.current = found.id;
      setMobileDetailOpen(true);
    }
  }, [jobs, searchParams]);

  const handleToggleSave = (jobId: string) => {
    setSavedJobIds((prev) => {
      const nextState = !prev[jobId];
      const nextMap: Record<string, boolean> = { ...prev };
      if (nextState) {
        nextMap[jobId] = true;
      } else {
        delete nextMap[jobId];
      }
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            savedJobsStorageKey,
            JSON.stringify(nextMap)
          );
        } catch {}
      }
      setSuccessToast(
        nextState
          ? "Vacante guardada en tus favoritas"
          : "Vacante removida de tus guardadas"
      );
      setTimeout(() => setSuccessToast(null), 3000);
      return nextMap;
    });
  };

  const handleHideJob = (jobId: string) => {
    setHiddenJobIds((prev) => ({ ...prev, [jobId]: true }));
    setSuccessToast("Oferta ocultada de tus resultados");
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const handleShare = (job: JobPostWithCompany) => {
    if (typeof window !== "undefined") {
      const publicUrl = `${window.location.origin}/vacantes/${job.id}`;
      navigator.clipboard?.writeText(publicUrl);
      setSuccessToast("Enlace público de la vacante copiado al portapapeles");
      setTimeout(() => setSuccessToast(null), 3000);
    }
  };

  const savedJobsCount = jobs.filter(
    (j) => !hiddenJobIds[j.id] && !!savedJobIds[j.id]
  ).length;

  // Computrabajo-style filtering
  const filteredJobs = jobs
    .filter((j) => {
      if (hiddenJobIds[j.id]) return false;
      if (onlySavedFilter && !savedJobIds[j.id]) return false;

      const q = normalizeFilterStr(searchTerm);
      const displayComp = getDisplayCompanyName(j);
      const matchesSearch =
        !q ||
        normalizeFilterStr(j.title).includes(q) ||
        normalizeFilterStr(j.title_complement).includes(q) ||
        normalizeFilterStr(displayComp).includes(q) ||
        normalizeFilterStr(j.role_required).includes(q) ||
        normalizeFilterStr(j.zone_neighborhood).includes(q) ||
        normalizeFilterStr(j.postal_code_zone).includes(q) ||
        normalizeFilterStr(j.description).includes(q);

      const loc = normalizeFilterStr(locationFilter);
      const matchesLocation =
        !loc ||
        loc === "todo el pais" ||
        loc === "todas" ||
        normalizeFilterStr(j.city).includes(loc) ||
        normalizeFilterStr(j.department).includes(loc) ||
        normalizeFilterStr(j.zone_neighborhood).includes(loc) ||
        normalizeFilterStr(j.postal_code_zone).includes(loc);

      let matchesCategory = true;
      if (categoryFilter !== "todas") {
        matchesCategory = matchesOfficialSecurityProfile(
          categoryFilter,
          j.role_required,
          j.title
        );
      }

      let matchesDate = true;
      if (dateFilter !== "todas" && j.created_at) {
        const createdMs = new Date(j.created_at).getTime();
        const diffHours = (Date.now() - createdMs) / (1000 * 60 * 60);
        if (dateFilter === "hoy") matchesDate = diffHours <= 24;
        else if (dateFilter === "3dias") matchesDate = diffHours <= 72;
        else if (dateFilter === "semana") matchesDate = diffHours <= 168;
      }

      let matchesExp = true;
      if (experienceFilter !== "todos") {
        const exp = j.min_experience_years || 0;
        if (experienceFilter === "0") matchesExp = exp === 0;
        else if (experienceFilter === "1") matchesExp = exp <= 1;
        else if (experienceFilter === "2") matchesExp = exp >= 2;
      }

      let matchesSalary = true;
      if (salaryFilter !== "todos") {
        const sal = j.salary_monthly || 0;
        if (salaryFilter === "1600") matchesSalary = sal >= 1600000;
        else if (salaryFilter === "2000") matchesSalary = sal >= 2000000;
        else if (salaryFilter === "2500") matchesSalary = sal >= 2500000;
      }

      let matchesShift = true;
      if (shiftFilter !== "todos") {
        const s = normalizeFilterStr(j.shift);
        matchesShift = s.includes(normalizeFilterStr(shiftFilter));
      }

      let matchesContract = true;
      if (contractFilter !== "todos") {
        const contractRaw = normalizeFilterStr(j.contract_type);
        if (contractRaw) {
          // Fuente principal nativa: job.contract_type
          if (contractFilter === "fijo") {
            matchesContract =
              contractRaw.includes("termino fijo") ||
              (contractRaw.includes("fijo") && !contractRaw.includes("indefinido"));
          } else if (contractFilter === "indefinido") {
            matchesContract = contractRaw.includes("indefinido");
          } else if (contractFilter === "obra") {
            matchesContract =
              contractRaw.includes("obra") ||
              contractRaw.includes("labor") ||
              contractRaw.includes("prestacion");
          } else {
            matchesContract = contractRaw.includes(
              normalizeFilterStr(contractFilter)
            );
          }
        } else {
          // Respaldo retrocompatible para vacantes antiguas donde contract_type es null
          const titleNorm = normalizeFilterStr(j.title);
          const descNorm = normalizeFilterStr(j.description);
          const haystack = `${titleNorm} ${descNorm}`;

          if (contractFilter === "fijo") {
            matchesContract =
              haystack.includes("termino fijo") ||
              haystack.includes("contrato fijo") ||
              haystack.includes("fijo") ||
              haystack.includes("fija");
          } else if (contractFilter === "indefinido") {
            matchesContract =
              haystack.includes("termino indefinido") ||
              haystack.includes("contrato indefinido") ||
              haystack.includes("indefinido") ||
              haystack.includes("indefinida");
          } else if (contractFilter === "obra") {
            matchesContract =
              haystack.includes("obra o labor") ||
              haystack.includes("obra") ||
              haystack.includes("labor") ||
              haystack.includes("prestacion");
          } else {
            matchesContract = haystack.includes(
              normalizeFilterStr(contractFilter)
            );
          }
        }
      }

      let matchesSegment = true;
      if (segmentFilter !== "todos") {
        matchesSegment = resolveJobSegment(j) === segmentFilter;
      }

      return (
        matchesSegment &&
        matchesSearch &&
        matchesLocation &&
        matchesCategory &&
        matchesDate &&
        matchesExp &&
        matchesSalary &&
        matchesShift &&
        matchesContract
      );
    })
    .sort((a, b) => {
      if (sortBy === "salario") {
        return (b.salary_monthly || 0) - (a.salary_monthly || 0);
      }
      // Ranking real de potenciadores pagos activos: Flash > Urgente > Destacada > Fecha
      const flashDiff = (b.is_flash === true ? 1 : 0) - (a.is_flash === true ? 1 : 0);
      if (flashDiff !== 0) return flashDiff;

      const urgentDiff =
        (b.is_urgent === true || b.is_urgent_relief === true ? 1 : 0) -
        (a.is_urgent === true || a.is_urgent_relief === true ? 1 : 0);
      if (urgentDiff !== 0) return urgentDiff;

      const featuredDiff =
        (b.is_featured === true ? 1 : 0) - (a.is_featured === true ? 1 : 0);
      if (featuredDiff !== 0) return featuredDiff;

      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      return timeB - timeA;
    });

  const selectedJob =
    jobs.find((j) => j.id === selectedJobId) || filteredJobs[0] || jobs[0];
  const selectedMatch = selectedJob
    ? calculateMatchScore(selectedJob, candidateProfile)
    : null;
  const isSelectedApplied = selectedJob ? !!appliedJobIds[selectedJob.id] : false;
  const isSelectedSaved = selectedJob ? !!savedJobIds[selectedJob.id] : false;

  const hasActiveFilters = Boolean(
    onlySavedFilter ||
    segmentFilter !== "todos" ||
    searchTerm ||
    locationFilter ||
    categoryFilter !== "todas" ||
    dateFilter !== "todas" ||
    experienceFilter !== "todos" ||
    salaryFilter !== "todos" ||
    shiftFilter !== "todos" ||
    contractFilter !== "todos" ||
    sortBy !== "recientes"
  );

  const activeSecondaryFiltersCount = [
    onlySavedFilter,
    segmentFilter !== "todos",
    sortBy !== "recientes",
    dateFilter !== "todas",
    categoryFilter !== "todas",
    Boolean(locationFilter && locationFilter !== "Todo el país"),
    experienceFilter !== "todos",
    salaryFilter !== "todos",
    shiftFilter !== "todos",
    contractFilter !== "todos",
  ].filter(Boolean).length;

  const resetAllFilters = () => {
    setOnlySavedFilter(false);
    setSegmentFilter("todos");
    setSearchTerm("");
    setLocationFilter("");
    setCategoryFilter("todas");
    setDateFilter("todas");
    setExperienceFilter("todos");
    setSalaryFilter("todos");
    setShiftFilter("todos");
    setContractFilter("todos");
    setSortBy("recientes");
    setOpenDropdown(null);
    setMobileFiltersOpen(false);
    router.push("/guarda/vacantes");
  };

  return (
    <div className="min-h-screen bg-[#F2F5F8] text-[#313944]">
      {/* 1. FILA SUPERIOR DE FILTROS DESPLEGABLES CON FLECHA (⌄) SOBRE FONDO #F2F5F8 */}
      <div className="w-full bg-[#F2F5F8] border-b border-slate-200/80 md:sticky md:top-16 z-20 md:backdrop-blur-md bg-[#F2F5F8]/95 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 md:py-3 space-y-2 md:space-y-2.5">
          {/* Barra de búsqueda móvil (visible en pantallas móviles < md donde NavbarSearchPill no está activa) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const p = new URLSearchParams();
              if (searchTerm.trim()) {
                p.set("q", searchTerm.trim());
                p.set("search", searchTerm.trim());
              }
              if (locationFilter.trim()) {
                p.set("ciudad", locationFilter.trim());
                p.set("location", locationFilter.trim());
              }
              const qs = p.toString();
              router.push(qs ? `/guarda/vacantes?${qs}` : "/guarda/vacantes");
            }}
            className="md:hidden flex items-center gap-1.5 bg-white border border-slate-300 rounded-full p-1 shadow-sm"
          >
            <div className="flex items-center flex-1 min-w-0 px-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cargo (ej. Vigilante)"
                className="w-full bg-transparent border-none text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none px-1.5"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="text-slate-400 p-0.5 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <span className="h-4 w-px bg-slate-200 shrink-0" />
            <div className="flex items-center flex-1 min-w-0 px-2">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                placeholder="Lugar o Ciudad"
                className="w-full bg-transparent border-none text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none px-1.5"
              />
              {locationFilter && (
                <button
                  type="button"
                  onClick={() => setLocationFilter("")}
                  className="text-slate-400 p-0.5 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="w-7 h-7 rounded-full bg-[#0B3B70] text-white flex items-center justify-center shrink-0 shadow-sm cursor-pointer hover:bg-[#082B54]"
              title="Buscar empleos"
            >
              <Search className="w-3 h-3" strokeWidth={2.5} />
            </button>
          </form>

          {/* Barra compacta de acceso a filtros en móvil (< md) */}
          <div className="md:hidden flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                className={`border rounded-full px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer ${
                  activeSecondaryFiltersCount > 0
                    ? "border-[#005DA4] text-[#0B3B70] bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                <span>Filtros</span>
                {activeSecondaryFiltersCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[1.125rem] h-[1.125rem] px-1 rounded-full bg-[#0B3B70] text-white text-[10px] font-bold tabular-nums">
                    {activeSecondaryFiltersCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setOnlySavedFilter((prev) => !prev)}
                aria-pressed={onlySavedFilter}
                className={`border rounded-full px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer ${
                  onlySavedFilter
                    ? "border-[#0B3B70] bg-[#0B3B70] text-white"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <Bookmark
                  className={`w-3.5 h-3.5 ${
                    onlySavedFilter
                      ? "fill-white text-white"
                      : "text-[#005DA4]"
                  }`}
                  strokeWidth={1.75}
                />
                <span className="tabular-nums">Guardadas ({savedJobsCount})</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-full px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Limpiar</span>
                </button>
              )}
              <span className="text-[11px] font-medium text-slate-500 tabular-nums hidden xs:inline">
                {sortBy === "salario" ? "Mayor salario" : "Más recientes"}
              </span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 flex-wrap pb-0.5">
            {/* 0. Filtro rápido de Segmento (Todos / Operativo / Administrativo) */}
            <div
              className="inline-flex items-center bg-white border border-slate-200/90 rounded-full p-0.5 shadow-sm shrink-0"
              role="group"
              aria-label="Filtrar por segmento de perfil"
            >
              {(
                [
                  { id: "todos", label: "Todos" },
                  { id: "operativo", label: "Operativo" },
                  { id: "administrativo", label: "Administrativo" },
                ] as const
              ).map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setSegmentFilter(seg.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    segmentFilter === seg.id
                      ? "bg-[#0B3B70] text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {seg.label}
                </button>
              ))}
            </div>

            {/* 1. Filtro Ordenar */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "sort" ? null : "sort")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  sortBy === "salario"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>{sortBy === "salario" ? "Mayor salario" : "Más recientes"}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "sort" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy("recientes");
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      sortBy === "recientes"
                        ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                        : "hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    Más recientes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy("salario");
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      sortBy === "salario"
                        ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                        : "hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    Mayor salario
                  </button>
                </div>
              )}
            </div>

            {/* 2. Filtro Fecha */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "date" ? null : "date")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  dateFilter !== "todas"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>
                  {dateFilter === "hoy"
                    ? "Fecha: Hoy"
                    : dateFilter === "3dias"
                    ? "Fecha: Últimos 3 días"
                    : dateFilter === "semana"
                    ? "Fecha: Última semana"
                    : "Fecha"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "date" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-52 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "todas", label: "Cualquier fecha" },
                    { id: "hoy", label: "Publicadas hoy (24h)" },
                    { id: "3dias", label: "Últimos 3 días" },
                    { id: "semana", label: "Última semana" },
                  ].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setDateFilter(d.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        dateFilter === d.id
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Filtro Categoría / Cargo */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "cat" ? null : "cat")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  categoryFilter !== "todas"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>
                  {categoryFilter !== "todas"
                    ? normalizeSecurityRole(categoryFilter)
                    : "Categoría / Cargo"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "cat" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-64 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "todas", label: "Todas las categorías" },
                    ...OFFICIAL_SECURITY_PROFILES.map((p) => ({
                      id: p.label,
                      label: p.label,
                    })),
                  ].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(c.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        categoryFilter === c.id ||
                        (categoryFilter !== "todas" &&
                          c.id !== "todas" &&
                          normalizeSecurityRole(categoryFilter) === c.id)
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Filtro Lugar de trabajo */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "loc" ? null : "loc")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  locationFilter && locationFilter !== "Todo el país"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>{locationFilter || "Lugar de trabajo"}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "loc" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-52 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "", label: "Todo el país (Colombia)" },
                    { id: "Bogotá", label: "Bogotá D.C." },
                    { id: "Medellín", label: "Medellín (Antioquia)" },
                    { id: "Cali", label: "Cali (Valle del Cauca)" },
                    { id: "Barranquilla", label: "Barranquilla (Atlántico)" },
                    { id: "Bucaramanga", label: "Bucaramanga (Santander)" },
                  ].map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        setLocationFilter(l.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        locationFilter === l.id || (!locationFilter && !l.id)
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 5. Filtro Experiencia */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "exp" ? null : "exp")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  experienceFilter !== "todos"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>
                  {experienceFilter === "0"
                    ? "Sin experiencia"
                    : experienceFilter === "1"
                    ? "Hasta 1 año"
                    : experienceFilter === "2"
                    ? "2+ años"
                    : "Experiencia"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "exp" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "todos", label: "Cualquier experiencia" },
                    { id: "0", label: "Sin experiencia" },
                    { id: "1", label: "Hasta 1 año" },
                    { id: "2", label: "2 años o más" },
                  ].map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => {
                        setExperienceFilter(e.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        experienceFilter === e.id
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {e.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 6. Filtro Salario */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "sal" ? null : "sal")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  salaryFilter !== "todos"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>
                  {salaryFilter === "1600"
                    ? "Desde $1.6M"
                    : salaryFilter === "2000"
                    ? "Desde $2.0M"
                    : salaryFilter === "2500"
                    ? "Desde $2.5M"
                    : "Salario"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "sal" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "todos", label: "Cualquier salario" },
                    { id: "1600", label: "Desde $1.600.000" },
                    { id: "2000", label: "Desde $2.000.000" },
                    { id: "2500", label: "Desde $2.500.000" },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSalaryFilter(s.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        salaryFilter === s.id
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 7. Filtro Jornada / Turno */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "shift" ? null : "shift")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  shiftFilter !== "todos"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>
                  {shiftFilter !== "todos" ? `Turno: ${shiftFilter}` : "Jornada / Turno"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "shift" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "todos", label: "Todos los turnos" },
                    ...SHIFT_OPTIONS.map((o) => ({ id: o.value, label: `Turno ${o.shortLabel}` })),
                  ].map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => {
                        setShiftFilter(sh.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        shiftFilter === sh.id
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 8. Filtro Contrato */}
            <div className="relative filter-dropdown-container shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === "contract" ? null : "contract")}
                className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer ${
                  contractFilter !== "todos"
                    ? "border-[#005DA4] text-[#005DA4] font-bold bg-[#EAF3FA]"
                    : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4]"
                }`}
              >
                <span>
                  {contractFilter === "fijo"
                    ? "Contrato: Término fijo"
                    : contractFilter === "indefinido"
                    ? "Contrato: Indefinido"
                    : contractFilter === "obra"
                    ? "Contrato: Obra o labor"
                    : "Contrato"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {openDropdown === "contract" && (
                <div className="fixed inset-x-4 top-24 max-h-[70vh] overflow-y-auto z-50 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-2 sm:max-h-80 sm:w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {[
                    { id: "todos", label: "Todos los contratos" },
                    { id: "fijo", label: "Término fijo" },
                    { id: "indefinido", label: "Término indefinido" },
                    { id: "obra", label: "Obra o labor" },
                  ].map((ct) => (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => {
                        setContractFilter(ct.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        contractFilter === ct.id
                          ? "bg-[#EAF3FA] text-[#0B3B70] font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      {ct.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 9. Toggle de Vacantes Guardadas */}
            <button
              type="button"
              onClick={() => setOnlySavedFilter((prev) => !prev)}
              aria-pressed={onlySavedFilter}
              className={`border rounded-full px-4 py-1.5 text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlySavedFilter
                  ? "border-[#0B3B70] bg-[#0B3B70] text-white font-semibold"
                  : "border-slate-200/90 text-slate-700 bg-white hover:border-[#005DA4] font-medium"
              }`}
            >
              <Bookmark
                className={`w-3.5 h-3.5 shrink-0 ${
                  onlySavedFilter
                    ? "fill-white text-white"
                    : "text-[#005DA4]"
                }`}
                strokeWidth={1.75}
              />
              <span className="tabular-nums">Guardadas ({savedJobsCount})</span>
            </button>

            {/* Botón Limpiar filtros cuando hay alguno activo */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-full px-3.5 py-1.5 text-xs font-semibold flex items-center gap-1 shadow-sm whitespace-nowrap transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BANNER SUPERIOR DE ESTADO DE VERIFICACIÓN DE ANTECEDENTES (FASE B) */}
      {isApplyLockedByVerification && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          {isCandidateRejected ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-xs">
                  <strong className="text-sm font-bold text-rose-950 block">
                    Validación con novedad / corrección requerida
                  </strong>
                  <p className="text-rose-800 leading-relaxed">
                    {candidateVerification.verification_notes ||
                      "Nuestro equipo encontró una novedad en tu cédula o soportes documentales. Por favor actualiza tu documentación para habilitar las postulaciones."}
                  </p>
                </div>
              </div>
              <Link
                href="/guarda/documentos"
                className="rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-5 py-2.5 inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors shrink-0"
              >
                <span>Corregir mi Hoja de Vida y Soportes</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-xs">
                  <strong className="text-sm font-bold text-amber-950 block">
                    Perfil en verificación de antecedentes
                  </strong>
                  <p className="text-amber-900 leading-relaxed">
                    El equipo de FuerzaVerificada está validando tu cédula y soportes. Una vez aprobado, podrás postularte a todas las vacantes.
                  </p>
                </div>
              </div>
              <Link
                href="/guarda/documentos"
                className="rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-5 py-2.5 inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors shrink-0"
              >
                <span>Verificar mis soportes</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* AVISO AL INTENTAR POSTULARSE SIN VERIFICACIÓN */}
      {verificationLockNotice && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-3">
          <div className="p-3.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold flex items-center justify-between gap-3 shadow-md border border-slate-700">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#FFE066] shrink-0" />
              <span>{verificationLockNotice}</span>
            </div>
            <Link
              href="/guarda/documentos"
              className="text-[#FFE066] hover:underline font-bold shrink-0"
            >
              Ir a Soportes →
            </Link>
          </div>
        </div>
      )}

      {/* FEEDBACK TOAST */}
      {successToast && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="p-3.5 rounded-2xl bg-[#0B3B70] text-white text-xs font-semibold flex items-center justify-between shadow-lg border border-slate-700">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" strokeWidth={2} />
              <span>{successToast}</span>
            </div>
            <Link
              href="/guarda/postulaciones"
              className="text-[#FFE066] hover:underline font-bold"
            >
              Ver en Mis Postulaciones →
            </Link>
          </div>
        </div>
      )}

      {/* 2. LAYOUT MASTER-DETAIL DE 2 COLUMNAS (lg:grid-cols-12) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4 sm:mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* COLUMNA IZQUIERDA: CONTADOR + LISTA DE OFERTAS (lg:col-span-5) */}
          <div className="lg:col-span-5 space-y-3">
            {/* CAJA SUPERIOR DE CONTEO ESTILO COMPUTRABAJO */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                {filteredJobs.length} Ofertas de empleo en {locationFilter || "Colombia"}
              </h1>
              <span className="text-xs text-slate-400 font-medium shrink-0">Página 1 de 1</span>
            </div>

            {/* Listado de Ofertas */}
            {filteredJobs.length === 0 ? (
              <div className="p-10 text-center bg-white border border-slate-200 rounded-2xl space-y-3 shadow-sm">
                <Briefcase className="w-10 h-10 text-slate-300 mx-auto" strokeWidth={1.5} />
                <h3 className="text-sm font-bold text-slate-800">
                  No se encontraron ofertas con estos filtros
                </h3>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Prueba restableciendo los filtros o buscando por otra ciudad de Colombia.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="rounded-full bg-[#0B3B70] text-white text-xs font-semibold px-4 py-2 cursor-pointer hover:bg-[#082B54] transition-colors"
                >
                  Ver todas las ofertas
                </button>
              </div>
            ) : (
              filteredJobs.map((job) => {
                const isSelected = selectedJob?.id === job.id;
                const isApplied = !!appliedJobIds[job.id];
                const isSaved = !!savedJobIds[job.id];
                const relativeDate = formatRelativeDate(job.created_at);
                const displayCompany = getDisplayCompanyName(job);
                const isUrgentJob = job.is_urgent === true || job.is_urgent_relief === true;
                const isFlashJob = job.is_flash === true;
                const isVerifiedJob =
                  job.companies?.is_verified_company === true ||
                  job.is_verified_company === true;
                const isAdminJob = resolveJobSegment(job) === "administrativo";

                return (
                  <div
                    key={job.id}
                    onClick={() => {
                      setSelectedJobId(job.id);
                      setMobileDetailOpen(true);
                    }}
                    className={`bg-white rounded-2xl p-5 relative cursor-pointer transition-all ${
                      isSelected
                        ? "border-[1.5px] border-[#005DA4] shadow-sm ring-1 ring-[#005DA4]/20"
                        : isFlashJob
                        ? "border border-[#005DA4]/50 hover:border-[#005DA4] shadow-sm"
                        : job.is_featured
                        ? "border border-amber-300/90 hover:border-amber-400 shadow-sm"
                        : "border border-slate-200 hover:border-slate-300 shadow-sm"
                    }`}
                  >
                    {/* Botón Guardar vacante (favoritos persistentes) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSave(job.id);
                      }}
                      aria-label={isSaved ? "Quitar de guardadas" : "Guardar vacante"}
                      aria-pressed={isSaved}
                      title={isSaved ? "Quitar de guardadas" : "Guardar vacante"}
                      className={`absolute right-4 top-4 w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                        isSaved
                          ? "bg-[#EAF3FA] border-[#005DA4]/40 text-[#0B3B70]"
                          : "bg-white border-slate-200 text-slate-400 hover:text-[#0B3B70] hover:border-slate-300"
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${
                          isSaved ? "fill-[#0B3B70] text-[#0B3B70]" : ""
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>

                    {/* Insignias de visibilidad: Flash / Urgente / Destacada / Perfil Administrativo */}
                    {(isFlashJob || job.is_featured || isUrgentJob || isAdminJob) && (
                      <div className="flex flex-wrap items-center gap-1.5 mb-2 pr-6">
                        {isFlashJob && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[#EAF3FA] text-[#005DA4] border border-[#D5E6F5] px-2.5 py-0.5 rounded-full">
                            <Zap className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                            <span>Publicación Flash</span>
                          </span>
                        )}
                        {isUrgentJob && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-0.5 rounded-full">
                            <AlertCircle className="w-3.5 h-3.5 text-orange-600 shrink-0" strokeWidth={1.75} />
                            <span>Urgente</span>
                          </span>
                        )}
                        {job.is_featured && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
                            <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                            <span>Destacada</span>
                          </span>
                        )}
                        {isAdminJob && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full">
                            <Briefcase className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                            <span>Perfil Administrativo</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Título en negrita */}
                    <h2 className="text-lg font-bold text-slate-900 leading-snug pr-6 hover:text-[#005DA4] transition-colors">
                      {job.title}
                    </h2>
                    {job.title_complement && (
                      <p className="text-xs font-medium text-slate-500 mt-0.5 pr-6">
                        {job.title_complement}
                      </p>
                    )}

                    {/* Fila Empresa + Sello real de verificación */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium mt-1.5 flex-wrap">
                      {isVerifiedJob && !job.hide_company_name && (
                        <BadgeCheck className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                      )}
                      <span className="text-[#005DA4] font-semibold">{displayCompany}</span>
                      {isVerifiedJob && !job.hide_company_name && (
                        <span className="text-[10px] font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2 py-0.5 rounded-full">
                          Empresa verificada
                        </span>
                      )}
                    </div>

                    {/* Ciudad / Departamento */}
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {job.city}
                        {job.department && job.department !== job.city
                          ? `, ${job.department}`
                          : ""}
                        {job.postal_code_zone || job.zone_neighborhood
                          ? ` • ${job.postal_code_zone || job.zone_neighborhood}`
                          : ""}
                      </span>
                    </div>

                    {/* Modalidad y Salario */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-600 font-medium flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {job.work_modality || "Presencial"} · {formatShiftLabel(job.shift).split(" ")[0]}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-slate-900 font-bold font-mono tabular-nums">
                        ${job.salary_monthly.toLocaleString("es-CO")} (Mensual)
                      </span>
                    </div>

                    {/* Pie de tarjeta: Hace X días a la izquierda + estado Postulado */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                      <span className="flex items-center gap-1 font-normal">
                        <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                        <span>{relativeDate}</span>
                      </span>

                      {isApplied && (
                        <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-full px-3 py-0.5 text-xs font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                          <span>Postulado</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 3. COLUMNA DERECHA: PANEL DE DETALLE DE LA OFERTA SELECCIONADA (lg:col-span-7) */}
          {selectedJob ? (
            <div className="hidden lg:block lg:col-span-7 lg:sticky lg:top-32 lg:max-h-[calc(100vh-9rem)] overflow-y-auto">
              <div className="bg-white rounded-2xl border border-slate-200 p-7 shadow-sm space-y-6">
                
                {/* CABECERA DEL DETALLE ESTILO COMPUTRABAJO */}
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    {(selectedJob.is_flash ||
                      selectedJob.is_featured ||
                      selectedJob.is_urgent ||
                      selectedJob.is_urgent_relief ||
                      resolveJobSegment(selectedJob) === "administrativo") && (
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                        {selectedJob.is_flash && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-[#EAF3FA] text-[#005DA4] border border-[#D5E6F5] px-2.5 py-0.5 rounded-full">
                            <Zap className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                            <span>Publicación Flash</span>
                          </span>
                        )}
                        {(selectedJob.is_urgent || selectedJob.is_urgent_relief) && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-0.5 rounded-full">
                            <AlertCircle className="w-3.5 h-3.5 text-orange-600 shrink-0" strokeWidth={1.75} />
                            <span>Urgente</span>
                          </span>
                        )}
                        {selectedJob.is_featured && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
                            <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                            <span>Destacada</span>
                          </span>
                        )}
                        {resolveJobSegment(selectedJob) === "administrativo" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full">
                            <Briefcase className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
                            <span>Perfil Administrativo</span>
                          </span>
                        )}
                      </div>
                    )}

                    <h2 className="text-2xl font-bold text-slate-900 leading-tight">
                      {selectedJob.title}
                    </h2>
                    {selectedJob.title_complement && (
                      <p className="text-sm font-medium text-slate-500">
                        {selectedJob.title_complement}
                      </p>
                    )}
                    <div className="text-sm font-semibold text-slate-700">
                      {selectedJob.city}
                      {selectedJob.department && selectedJob.department !== selectedJob.city
                        ? `, ${selectedJob.department}`
                        : ""}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-600 pt-1 flex-wrap">
                      <span className="text-[#005DA4] font-semibold text-sm hover:underline cursor-pointer">
                        {getDisplayCompanyName(selectedJob)}
                      </span>
                      <span>•</span>
                      <span className="text-slate-500">
                        {selectedJob.postal_code_zone || selectedJob.zone_neighborhood || selectedJob.city}
                      </span>
                    </div>

                    {/* Sello real de verificación + vacantes */}
                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      {(selectedJob.companies?.is_verified_company === true ||
                        selectedJob.is_verified_company === true) &&
                        !selectedJob.hide_company_name && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005DA4] bg-[#EAF3FA] px-3 py-1 rounded-full border border-[#D5E6F5]">
                            <BadgeCheck className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
                            <span>Empresa verificada</span>
                          </span>
                        )}
                      {selectedJob.hide_company_name && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
                          <EyeOff className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                          <span>Oferta confidencial</span>
                        </span>
                      )}
                      {selectedJob.vacancies_count && selectedJob.vacancies_count > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
                          <Users className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                          <span>
                            {selectedJob.vacancies_count}{" "}
                            {selectedJob.vacancies_count === 1 ? "vacante" : "vacantes"}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Logo o insignia corporativa a la derecha superior */}
                  <div className="w-14 h-14 rounded-2xl bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center font-extrabold text-lg shrink-0 shadow-sm">
                    {selectedJob.hide_company_name
                      ? "EC"
                      : (getDisplayCompanyName(selectedJob) || "ES").slice(0, 2).toUpperCase()}
                  </div>
                </div>

                {/* BARRA DE ACCIÓN PRINCIPAL: BOTÓN APLICAR + GUARDAR + COMPARTIR ENLACE REAL */}
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* Botón Aplicar */}
                    <button
                      type="button"
                      disabled={isSelectedApplied || isSubmittingApplication}
                      aria-disabled={
                        isSelectedApplied ||
                        isSubmittingApplication ||
                        isApplyLockedByVerification
                      }
                      onClick={() => handleApply(selectedJob)}
                      className={`font-semibold rounded-full px-8 py-2.5 text-sm inline-flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-60 ${
                        isSelectedApplied
                          ? "bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5] cursor-default font-bold"
                          : isApplyLockedByVerification
                          ? isCandidateRejected
                            ? "bg-rose-100 text-rose-700 border border-rose-200 cursor-not-allowed font-bold"
                            : "bg-amber-100 text-amber-800 border border-amber-200 cursor-not-allowed font-bold"
                          : "bg-[#0B3B70] hover:bg-[#082B54] text-white cursor-pointer"
                      }`}
                    >
                      {isSelectedApplied ? (
                        "Ya estás postulado"
                      ) : isSubmittingApplication ? (
                        "Enviando..."
                      ) : isApplyLockedByVerification ? (
                        <>
                          <Lock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                          <span>{isCandidateRejected ? "Requiere Corrección" : "En Verificación"}</span>
                        </>
                      ) : (
                        "Aplicar"
                      )}
                    </button>

                    {/* Botón Guardar vacante */}
                    <button
                      type="button"
                      onClick={() => handleToggleSave(selectedJob.id)}
                      aria-label={isSelectedSaved ? "Quitar de guardadas" : "Guardar vacante"}
                      aria-pressed={isSelectedSaved}
                      title={isSelectedSaved ? "Quitar de guardadas" : "Guardar vacante"}
                      className={`min-h-[36px] px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer ${
                        isSelectedSaved
                          ? "bg-[#EAF3FA] border-[#005DA4]/40 text-[#0B3B70]"
                          : "bg-white border-slate-200 text-slate-700 hover:border-[#005DA4] hover:text-[#0B3B70]"
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${
                          isSelectedSaved ? "fill-[#0B3B70] text-[#0B3B70]" : "text-[#005DA4]"
                        }`}
                        strokeWidth={1.75}
                      />
                      <span>{isSelectedSaved ? "Guardada" : "Guardar"}</span>
                    </button>

                    {/* Botón Ocultar */}
                    <button
                      type="button"
                      onClick={() => handleHideJob(selectedJob.id)}
                      aria-label="Ocultar vacante de mis resultados"
                      title="Ocultar vacante"
                      className="min-h-[36px] w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:border-slate-300 flex items-center justify-center transition-colors shadow-sm cursor-pointer"
                    >
                      <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>

                  {/* Compartir enlace público real + acceso directo a /vacantes/[id] */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <ShareJobButton
                      jobId={selectedJob.id}
                      jobTitle={selectedJob.title}
                      city={selectedJob.city}
                      variant="compact"
                    />
                    <Link
                      href={`/vacantes/${selectedJob.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#005DA4] hover:text-[#0B3B70] hover:bg-[#EAF3FA]/60 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Ver enlace público</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    </Link>
                  </div>
                </div>

                {/* Línea divisoria */}
                <div className="border-t border-slate-200 my-6" />

                {/* SECCIÓN RESUMEN CON ICONOS */}
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-slate-900">Resumen</h3>
                  <div className="space-y-2.5 text-xs sm:text-sm text-slate-700">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                        <Briefcase className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">Tipo de contrato: </span>
                        <span>
                          {selectedJob.contract_type ||
                            "Contrato a término fijo / Obra o labor con todas las prestaciones"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">Jornada / Turno: </span>
                        <span className="font-mono tabular-nums">{formatShiftLabel(selectedJob.shift)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">Modalidad / Lugar de trabajo: </span>
                        <span>
                          {selectedJob.work_modality ||
                            "Presencial - Puesto operativo de seguridad privada"}
                        </span>
                      </div>
                    </div>

                    {selectedJob.department && (
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                          <MapPin className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900">Ubicación: </span>
                          <span>
                            {selectedJob.city}
                            {selectedJob.department !== selectedJob.city
                              ? `, ${selectedJob.department}`
                              : ""}
                            {selectedJob.postal_code_zone
                              ? ` (${selectedJob.postal_code_zone})`
                              : ""}
                          </span>
                        </div>
                      </div>
                    )}

                    {selectedJob.vacancies_count && selectedJob.vacancies_count > 0 && (
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                          <Users className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900">Cantidad de vacantes: </span>
                          <span className="font-mono font-bold text-slate-900">
                            {selectedJob.vacancies_count}{" "}
                            {selectedJob.vacancies_count === 1 ? "plaza disponible" : "plazas disponibles"}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                        <Banknote className="w-4 h-4 text-slate-600" />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">Salario mensual: </span>
                        <span className="font-mono font-bold text-[#0B3B70] tabular-nums">
                          ${selectedJob.salary_monthly.toLocaleString("es-CO")} COP
                        </span>
                        {selectedJob.includes_surcharges && (
                          <span className="text-xs text-emerald-700 font-medium block">
                            + Recargos nocturnos, festivos y prestaciones de ley
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECCIÓN DESCRIPCIÓN DE LA OFERTA Y REQUERIMIENTOS */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Descripción de la oferta
                  </h3>
                  <p className="text-xs sm:text-sm text-[#4B5968] leading-relaxed whitespace-pre-line">
                    {selectedJob.description}
                  </p>
                </div>

                {/* Requisitos y Evaluación Técnica */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Requerimientos del puesto
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {jobRequiresSecurityCourse(selectedJob) ? (
                      <div className="p-3 rounded-xl bg-[#F2F5F8] border border-slate-200/80 flex items-center justify-between gap-2">
                        <span className="text-slate-600">Curso de Seguridad:</span>
                        <strong className="text-slate-900 font-bold text-right">
                          Vigente SuperVigilancia
                        </strong>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-[#F2F5F8] border border-slate-200/80 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          {resolveJobSegment(selectedJob) === "administrativo"
                            ? "Perfil Administrativo:"
                            : "Curso de Seguridad:"}
                        </span>
                        <strong className="text-[#0B3B70] font-bold text-right">
                          No requiere curso SuperVigilancia
                        </strong>
                      </div>
                    )}

                    <div className="p-3 rounded-xl bg-[#F2F5F8] border border-slate-200/80 flex items-center justify-between">
                      <span className="text-slate-600">Experiencia Mínima:</span>
                      <strong className="text-slate-900 font-bold">
                        {selectedJob.min_experience_years === 0
                          ? "Sin experiencia"
                          : `${selectedJob.min_experience_years || 1} año(s)`}
                      </strong>
                    </div>

                    {selectedJob.min_education_level && (
                      <div className="p-3 rounded-xl bg-[#F2F5F8] border border-slate-200/80 flex items-center justify-between gap-2 sm:col-span-2">
                        <span className="text-slate-600 flex items-center gap-1.5 shrink-0">
                          <GraduationCap className="w-3.5 h-3.5 text-[#005DA4]" />
                          Estudios mínimos:
                        </span>
                        <strong className="text-slate-900 font-bold text-right">
                          {selectedJob.min_education_level}
                        </strong>
                      </div>
                    )}

                    <div className="p-3 rounded-xl bg-[#F2F5F8] border border-slate-200/80 flex items-center justify-between">
                      <span className="text-slate-600">Libreta Militar:</span>
                      <strong className="text-slate-900 font-bold">
                        {selectedJob.requires_military_booklet ? "Requerida" : "Opcional"}
                      </strong>
                    </div>

                    <div className="p-3 rounded-xl bg-[#F2F5F8] border border-slate-200/80 flex items-center justify-between">
                      <span className="text-slate-600">Moto Propia:</span>
                      <strong className="text-slate-900 font-bold">
                        {selectedJob.requires_motorcycle ? `Sí (≥${selectedJob.min_motorcycle_cc || 150}cc)` : "No requerida"}
                      </strong>
                    </div>
                  </div>

                  {/* Píldoras de destrezas requeridas si existen */}
                  {Array.isArray(selectedJob.required_skills) &&
                    selectedJob.required_skills.length > 0 && (
                      <div className="pt-2 space-y-2">
                        <span className="text-xs font-semibold text-slate-700 block">
                          Destrezas y conocimientos solicitados:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedJob.required_skills.map((skill) => (
                            <span
                              key={skill}
                              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5]"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                </div>

                {/* Sede para entrevistas si aplica */}
                {selectedJob.interview_address && (
                  <div className="p-3.5 rounded-xl bg-[#EAF3FA] border border-[#D5E6F5] text-xs text-slate-700 flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={2} />
                    <div>
                      <strong className="block text-[#0B3B70] font-bold">Sede para entrevistas presenciales:</strong>
                      <p className="text-slate-600 mt-0.5">{selectedJob.interview_address}</p>
                    </div>
                  </div>
                )}

                {/* Sello de Garantía Cero Cobros */}
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold">
                    <Shield className="w-4 h-4 text-emerald-600" strokeWidth={2} />
                    Garantía Cero Cobros: Ninguna empresa de seguridad puede cobrarte por exámenes ni vinculación.
                  </span>
                  <span className="text-[11px] text-emerald-700 font-bold">Ley 1581</span>
                </div>

                {/* Botón inferior Aplicar repetido */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={isSelectedApplied || isSubmittingApplication}
                    aria-disabled={
                      isSelectedApplied ||
                      isSubmittingApplication ||
                      isApplyLockedByVerification
                    }
                    onClick={() => handleApply(selectedJob)}
                    className={`w-full rounded-full py-3 text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-60 ${
                      isSelectedApplied
                        ? "bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5] cursor-default"
                        : isApplyLockedByVerification
                        ? isCandidateRejected
                          ? "bg-rose-100 text-rose-700 border border-rose-200 cursor-not-allowed"
                          : "bg-amber-100 text-amber-800 border border-amber-200 cursor-not-allowed"
                        : "bg-[#0B3B70] hover:bg-[#082B54] text-white cursor-pointer"
                    }`}
                  >
                    {isSelectedApplied ? (
                      "Ya estás postulado a esta vacante"
                    ) : isSubmittingApplication ? (
                      "Enviando postulación..."
                    ) : isApplyLockedByVerification ? (
                      <>
                        <Lock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                        <span>{isCandidateRejected ? "Requiere Corrección" : "En Verificación"}</span>
                      </>
                    ) : (
                      "Aplicar ahora a esta oferta"
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="hidden lg:flex lg:col-span-7 flex-col items-center justify-center p-12 bg-white border border-slate-200 rounded-2xl text-center text-slate-400 min-h-[360px]">
              <Briefcase className="w-10 h-10 text-slate-300 mx-auto mb-2" strokeWidth={1.5} />
              <p className="text-sm font-semibold text-slate-600">
                Selecciona una oferta de la lista para ver su detalle completo.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 4. MODAL / DRAWER EN MÓVIL CON BARRA FIJA (STICKY BOTTOM CTA) */}
      {mobileDetailOpen && selectedJob && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/70 backdrop-blur-sm flex flex-col justify-end">
          <div className="bg-white rounded-t-3xl p-5 max-h-[85vh] overflow-y-auto space-y-4 pb-24">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-bold text-[#005DA4] truncate">
                  {getDisplayCompanyName(selectedJob)}
                </span>
                {(selectedJob.companies?.is_verified_company === true ||
                  selectedJob.is_verified_company === true) &&
                  !selectedJob.hide_company_name && (
                    <BadgeCheck
                      className="w-3.5 h-3.5 text-[#005DA4] shrink-0"
                      strokeWidth={1.75}
                    />
                  )}
              </div>
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100"
                aria-label="Cerrar detalle"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(selectedJob.is_flash ||
              selectedJob.is_featured ||
              selectedJob.is_urgent ||
              selectedJob.is_urgent_relief ||
              resolveJobSegment(selectedJob) === "administrativo") && (
              <div className="flex flex-wrap gap-1.5">
                {selectedJob.is_flash && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[#EAF3FA] text-[#005DA4] border border-[#D5E6F5] px-2.5 py-0.5 rounded-full">
                    <Zap className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                    <span>Publicación Flash</span>
                  </span>
                )}
                {(selectedJob.is_urgent || selectedJob.is_urgent_relief) && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-0.5 rounded-full">
                    <AlertCircle className="w-3.5 h-3.5 text-orange-600 shrink-0" strokeWidth={1.75} />
                    <span>Urgente</span>
                  </span>
                )}
                {selectedJob.is_featured && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
                    <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                    <span>Destacada</span>
                  </span>
                )}
                {resolveJobSegment(selectedJob) === "administrativo" && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full">
                    <Briefcase className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                    <span>Perfil Administrativo</span>
                  </span>
                )}
              </div>
            )}

            <div>
              <h3 className="text-lg font-bold text-slate-900 tracking-tight leading-snug">
                {selectedJob.title}
              </h3>
              {selectedJob.title_complement && (
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  {selectedJob.title_complement}
                </p>
              )}
            </div>

            <div className="p-3.5 bg-[#EAF3FA] text-[#0B3B70] rounded-2xl flex items-center justify-between border border-[#D5E6F5]">
              <div>
                <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">Salario mensual</span>
                <div className="text-lg font-bold font-mono tabular-nums">
                  ${selectedJob.salary_monthly.toLocaleString("es-CO")} COP
                </div>
              </div>
              <span className="text-xs text-[#005DA4] font-mono font-bold tabular-nums">
                {formatShiftLabel(selectedJob.shift)}
              </span>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  {selectedJob.city}
                  {selectedJob.department && selectedJob.department !== selectedJob.city
                    ? `, ${selectedJob.department}`
                    : ""}
                  {selectedJob.postal_code_zone || selectedJob.zone_neighborhood
                    ? ` • ${selectedJob.postal_code_zone || selectedJob.zone_neighborhood}`
                    : ""}
                </span>
              </div>
              {selectedJob.contract_type && (
                <div className="flex items-center gap-2">
                  <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{selectedJob.contract_type}</span>
                </div>
              )}
              {selectedJob.work_modality && (
                <div className="flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{selectedJob.work_modality}</span>
                </div>
              )}
              {selectedJob.min_education_level && (
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                  <span>{selectedJob.min_education_level}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                <span>
                  {jobRequiresSecurityCourse(selectedJob)
                    ? "Curso de Seguridad: Vigente SuperVigilancia"
                    : "No requiere curso SuperVigilancia"}
                </span>
              </div>
            </div>

            {Array.isArray(selectedJob.required_skills) &&
              selectedJob.required_skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedJob.required_skills.map((skill) => (
                    <span
                      key={skill}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

            <div className="space-y-1.5">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Descripción de la oferta:
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                {selectedJob.description}
              </p>
            </div>

            {selectedJob.interview_address && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                <strong className="block text-slate-900">Sede para entrevistas:</strong>
                <p className="text-slate-600 mt-0.5">{selectedJob.interview_address}</p>
              </div>
            )}

            {/* Acciones de guardar y compartir enlace público en móvil */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleSave(selectedJob.id)}
                  aria-label={isSelectedSaved ? "Quitar de guardadas" : "Guardar vacante"}
                  aria-pressed={isSelectedSaved}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer ${
                    isSelectedSaved
                      ? "bg-[#EAF3FA] border-[#005DA4]/40 text-[#0B3B70]"
                      : "bg-white border-slate-200 text-slate-700"
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      isSelectedSaved ? "fill-[#0B3B70] text-[#0B3B70]" : "text-[#005DA4]"
                    }`}
                    strokeWidth={1.75}
                  />
                  <span>{isSelectedSaved ? "Guardada" : "Guardar vacante"}</span>
                </button>

                <Link
                  href={`/vacantes/${selectedJob.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#005DA4] inline-flex items-center gap-1"
                >
                  <span>Ver enlace público</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                </Link>
              </div>

              <ShareJobButton
                jobId={selectedJob.id}
                jobTitle={selectedJob.title}
                city={selectedJob.city}
                variant="compact"
              />
            </div>
          </div>

          {/* BARRA FIJA EN MÓVIL (STICKY BOTTOM CTA) */}
          <div className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 p-3 z-40 shadow-xl flex items-center justify-between gap-3">
            <div className="truncate">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block truncate">
                {getDisplayCompanyName(selectedJob)}
              </span>
              <span className="text-xs font-bold text-[#0B3B70] font-mono tabular-nums">
                ${selectedJob.salary_monthly.toLocaleString("es-CO")} COP
              </span>
            </div>

            <button
              type="button"
              disabled={isSelectedApplied || isSubmittingApplication}
              aria-disabled={
                isSelectedApplied ||
                isSubmittingApplication ||
                isApplyLockedByVerification
              }
              onClick={() => {
                handleApply(selectedJob);
                if (
                  !isApplyLockedByVerification &&
                  getJobScreeningQuestions(selectedJob).length === 0
                ) {
                  setMobileDetailOpen(false);
                }
              }}
              className={`rounded-full px-6 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all shadow-md disabled:opacity-60 ${
                isSelectedApplied
                  ? "bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5]"
                  : isApplyLockedByVerification
                  ? isCandidateRejected
                    ? "bg-rose-100 text-rose-700 border border-rose-200 cursor-not-allowed"
                    : "bg-amber-100 text-amber-800 border border-amber-200 cursor-not-allowed"
                  : "bg-[#0B3B70] text-white hover:bg-[#082B54]"
              }`}
            >
              {isSelectedApplied ? (
                "Ya postulado"
              ) : isSubmittingApplication ? (
                "Enviando..."
              ) : isApplyLockedByVerification ? (
                <>
                  <Lock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{isCandidateRejected ? "Requiere Corrección" : "En Verificación"}</span>
                </>
              ) : (
                "Aplicar"
              )}
            </button>
          </div>
        </div>
      )}

      {/* 4B. DRAWER DE FILTROS SECUNDARIOS EN MÓVIL (< md) */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-slate-900/40 backdrop-blur-sm flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Filtros de búsqueda"
        >
          <div
            className="fixed inset-0"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="relative z-10 bg-white rounded-t-3xl max-h-[85vh] flex flex-col shadow-2xl border-t border-slate-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
                <span className="text-sm font-bold text-slate-900">
                  Filtros de búsqueda
                </span>
                {activeSecondaryFiltersCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5] text-[11px] font-bold tabular-nums">
                    {activeSecondaryFiltersCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100"
                aria-label="Cerrar filtros"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Guardadas */}
              <div>
                <button
                  type="button"
                  onClick={() => setOnlySavedFilter((prev) => !prev)}
                  aria-pressed={onlySavedFilter}
                  className={`w-full h-10 rounded-xl border px-3.5 text-xs font-semibold flex items-center justify-between transition-colors ${
                    onlySavedFilter
                      ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                      : "bg-white text-slate-700 border-slate-200"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Bookmark
                      className={`w-4 h-4 ${
                        onlySavedFilter ? "fill-white text-white" : "text-[#005DA4]"
                      }`}
                      strokeWidth={1.75}
                    />
                    <span>Ver solo vacantes guardadas</span>
                  </span>
                  <span className="font-mono tabular-nums">({savedJobsCount})</span>
                </button>
              </div>

              {/* 0. Segmento de perfil */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tipo de perfil
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "todos", label: "Todos" },
                      { id: "operativo", label: "Operativo" },
                      { id: "administrativo", label: "Administrativo" },
                    ] as const
                  ).map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => setSegmentFilter(seg.id)}
                      className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                        segmentFilter === seg.id
                          ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                          : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      {seg.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 1. Ordenar */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Ordenar por
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "recientes" as const, label: "Más recientes" },
                    { id: "salario" as const, label: "Mayor salario" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortBy(opt.id)}
                      className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                        sortBy === opt.id
                          ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                          : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Fecha */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Fecha de publicación
                </label>
                <select
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="todas">Cualquier fecha</option>
                  <option value="hoy">Publicadas hoy (24h)</option>
                  <option value="3dias">Últimos 3 días</option>
                  <option value="semana">Última semana</option>
                </select>
              </div>

              {/* 3. Categoría / Cargo */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Categoría / Cargo
                </label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="todas">Todas las categorías</option>
                  {OFFICIAL_SECURITY_PROFILES.map((p) => (
                    <option key={p.id} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Lugar de trabajo */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Lugar de trabajo
                </label>
                <select
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="">Todo el país (Colombia)</option>
                  <option value="Bogotá">Bogotá D.C.</option>
                  <option value="Medellín">Medellín (Antioquia)</option>
                  <option value="Cali">Cali (Valle del Cauca)</option>
                  <option value="Barranquilla">Barranquilla (Atlántico)</option>
                  <option value="Bucaramanga">Bucaramanga (Santander)</option>
                </select>
              </div>

              {/* 5. Experiencia */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Experiencia
                </label>
                <select
                  value={experienceFilter}
                  onChange={(e) => setExperienceFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="todos">Cualquier experiencia</option>
                  <option value="0">Sin experiencia</option>
                  <option value="1">Hasta 1 año</option>
                  <option value="2">2 años o más</option>
                </select>
              </div>

              {/* 6. Salario */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Salario mensual
                </label>
                <select
                  value={salaryFilter}
                  onChange={(e) => setSalaryFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="todos">Cualquier salario</option>
                  <option value="1600">Desde $1.600.000</option>
                  <option value="2000">Desde $2.000.000</option>
                  <option value="2500">Desde $2.500.000</option>
                </select>
              </div>

              {/* 7. Jornada / Turno */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Jornada / Turno
                </label>
                <select
                  value={shiftFilter}
                  onChange={(e) => setShiftFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="todos">Todos los turnos</option>
                  {SHIFT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      Turno {o.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              {/* 8. Contrato */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tipo de contrato
                </label>
                <select
                  value={contractFilter}
                  onChange={(e) => setContractFilter(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                >
                  <option value="todos">Todos los contratos</option>
                  <option value="fijo">Término fijo</option>
                  <option value="indefinido">Término indefinido</option>
                  <option value="obra">Obra o labor</option>
                </select>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-white flex items-center gap-2.5">
              <button
                type="button"
                onClick={resetAllFilters}
                className="flex-1 h-10 rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors"
              >
                Limpiar todo
              </button>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex-[1.4] h-10 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-bold shadow-sm transition-colors"
              >
                Ver {filteredJobs.length} oferta{filteredJobs.length !== 1 ? "s" : ""}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. MODAL DE PREGUNTAS DE FILTRADO AL POSTULARSE (FASE 4) */}
      {screeningModalJob && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Preguntas de filtrado de la oferta"
        >
          <div
            className="fixed inset-0"
            onClick={() => !isSubmittingApplication && setScreeningModalJob(null)}
          />
          <form
            onSubmit={handleConfirmScreeningSubmit}
            className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2.5 py-0.5 rounded-full mb-1.5">
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Preguntas de filtrado de la empresa</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  {screeningModalJob.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {getDisplayCompanyName(screeningModalJob)} • Responde estas preguntas rápidas para completar tu postulación.
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmittingApplication}
                onClick={() => setScreeningModalJob(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {screeningError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{screeningError}</span>
              </div>
            )}

            <div className="space-y-4">
              {getJobScreeningQuestions(screeningModalJob).map((q, idx) => {
                const currentVal = screeningAnswersDraft[q.id] || "";
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                  >
                    <label className="block text-xs font-bold text-slate-900 leading-snug">
                      {idx + 1}. {q.question} <span className="text-rose-500">*</span>
                    </label>

                    {q.type === "cerrada" ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        {(["Sí", "No"] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setScreeningAnswersDraft((prev) => ({
                                ...prev,
                                [q.id]: opt,
                              }));
                              setScreeningError(null);
                            }}
                            className={`h-10 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                              currentVal === opt
                                ? "bg-[#0B3B70] text-white border-[#0B3B70] shadow-sm"
                                : "bg-white text-slate-700 border-slate-200 hover:border-[#005DA4]"
                            }`}
                          >
                            {currentVal === opt && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                            <span>{opt}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        maxLength={300}
                        value={currentVal}
                        onChange={(e) => {
                          setScreeningAnswersDraft((prev) => ({
                            ...prev,
                            [q.id]: e.target.value,
                          }));
                          setScreeningError(null);
                        }}
                        placeholder="Escribe tu respuesta breve aquí..."
                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmittingApplication}
                onClick={() => setScreeningModalJob(null)}
                className="h-10 px-5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmittingApplication}
                className="h-10 px-6 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isSubmittingApplication ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Enviando postulación...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Enviar respuestas y postularme</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function VacantesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <div className="w-4 h-4 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin" />
          <span>Cargando ofertas de seguridad...</span>
        </div>
      }
    >
      <VacantesContent />
    </Suspense>
  );
}
