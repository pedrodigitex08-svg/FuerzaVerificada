"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Inbox,
  Search,
  Check,
  CheckCircle2,
  Clock,
  Archive,
  XCircle,
  Shield,
  ShieldCheck,
  BadgeCheck,
  MapPin,
  Briefcase,
  Folder,
  FolderOpen,
  Star,
  Save,
  Lock,
  MessageCircle,
  Mail,
  Phone,
  ExternalLink,
  RotateCcw,
  Trash2,
  AlertCircle,
  X,
  FileText,
  Download,
  User,
  Pencil,
  SlidersHorizontal,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";
import {
  ApplicationStatus,
  ProfileSegment,
  SecurityStudyOrderSelection,
  SecurityStudyType,
} from "@/types/database";
import {
  formatSecurityRoleLabel,
  inferProfileSegment,
} from "@/lib/utils/roleNormalizer";
import {
  formatColombiaPhone,
  generateInterviewCitationLink,
} from "@/lib/utils/whatsappTemplates";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import {
  OrderSecurityStudyModal,
  OrderSecurityStudyServiceScope,
} from "@/components/empresa/OrderSecurityStudyModal";
import {
  PartialReliabilityResult,
  PartialReliabilityResultModal,
} from "@/components/empresa/PartialReliabilityResultModal";
import {
  ArchiveToTalentPoolModal,
  DEFAULT_TALENT_POOL_FOLDERS,
} from "@/components/empresa/ArchiveToTalentPoolModal";

type InboxTabKey =
  | "activas"
  | "sin_leer"
  | "en_proceso"
  | "finalistas"
  | "archivados"
  | "descartados";

type SegmentFilterKey = "todos" | ProfileSegment;

interface CompanyVacancyOption {
  id: string;
  title: string;
  city: string;
  shift: string;
  interview_address: string;
  profile_segment: ProfileSegment;
  is_active: boolean;
  closed_at: string | null;
}

interface InboxApplicationItem {
  id: string;
  job_id: string;
  job_title: string;
  job_city: string;
  job_shift: string;
  job_interview_address: string;
  job_is_active: boolean;
  profile_segment: ProfileSegment;
  candidate_id: string;
  full_name: string;
  email: string;
  phone_whatsapp: string;
  national_id: string;
  city: string;
  primary_role: string;
  years_experience: number;
  education_level: string;
  has_simetric_course: boolean;
  is_verified: boolean;
  resume_pdf_url: string;
  status: ApplicationStatus | string;
  viewed_at: string | null;
  viewed_by: string | null;
  archived_at: string | null;
  discard_reason: string | null;
  recruiter_notes: string | null;
  recruiter_rating: number | null;
  created_at: string;
}

interface TalentPoolRecord {
  id: string;
  company_id: string;
  candidate_id: string;
  source_application_id: string | null;
  source_job_id: string | null;
  source_job_title: string | null;
  source_job_active: boolean;
  folder_name: string;
  notes: string | null;
  saved_by: string | null;
  created_at: string;
  updated_at: string;
  full_name: string;
  email: string;
  phone_whatsapp: string;
  national_id: string;
  city: string;
  primary_role: string;
  profile_segment: ProfileSegment;
  years_experience: number;
  education_level: string;
  has_simetric_course: boolean;
  is_verified: boolean;
  resume_pdf_url: string;
}

const APPLICATION_STATUS_OPTIONS: Array<{
  value: ApplicationStatus;
  label: string;
}> = [
  { value: "postulado", label: "Postulado (Sin revisar)" },
  { value: "preseleccionado", label: "En Revisión / Preseleccionado" },
  { value: "citado_entrevista", label: "Citado a Entrevista" },
  { value: "en_estudio_seguridad", label: "En Estudio & Polígrafo" },
  { value: "examenes_medicos", label: "Exámenes Médicos" },
  { value: "contratado", label: "Contratado" },
  { value: "descartado", label: "Descartado" },
];

const QUICK_DISCARD_REASONS = [
  "Sin curso SuperVigilancia vigente",
  "Fuera de ubicación",
  "No cumple perfil",
  "No respondió contacto",
] as const;

function normalizeText(value?: string | null): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function isDiscardedStatus(status?: string | null): boolean {
  const st = (status || "").toLowerCase().trim();
  return st === "descartado" || st === "rejected";
}

function isInProcessStatus(status?: string | null): boolean {
  const st = (status || "").toLowerCase().trim();
  return [
    "preseleccionado",
    "citado_entrevista",
    "en_estudio_seguridad",
    "examenes_medicos",
  ].includes(st);
}

function isFinalistOrHiredStatus(status?: string | null): boolean {
  const st = (status || "").toLowerCase().trim();
  return st === "examenes_medicos" || st === "contratado";
}

function getStatusBadgeMeta(status?: string | null): {
  label: string;
  className: string;
} {
  const st = (status || "").toLowerCase().trim();
  switch (st) {
    case "preseleccionado":
      return {
        label: "En Revisión",
        className: "bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70",
      };
    case "citado_entrevista":
      return {
        label: "Entrevista",
        className: "bg-amber-50 text-amber-800 border border-amber-200/70",
      };
    case "en_estudio_seguridad":
      return {
        label: "Estudio & Polígrafo",
        className: "bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70",
      };
    case "examenes_medicos":
      return {
        label: "Exámenes Médicos",
        className: "bg-amber-50 text-amber-900 border border-amber-300/70",
      };
    case "contratado":
      return {
        label: "Contratado",
        className: "bg-emerald-50 text-emerald-800 border border-emerald-200/70",
      };
    case "descartado":
      return {
        label: "Descartado",
        className: "bg-rose-50 text-rose-800 border border-rose-200/70",
      };
    default:
      return {
        label: "Postulado",
        className: "bg-slate-100 text-slate-700 border border-slate-200",
      };
  }
}

function formatShortDate(isoDate?: string | null): string {
  if (!isoDate) return "Reciente";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Reciente";
  return parsed.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(isoDate?: string | null): string {
  if (!isoDate) return "Sin registrar";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Sin registrar";
  return parsed.toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function EmpresaPostulacionesPage() {
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string>("Empresa de Seguridad");
  const [credits, setCredits] = useState<number>(0);

  const [vacancies, setVacancies] = useState<CompanyVacancyOption[]>([]);
  const [applications, setApplications] = useState<InboxApplicationItem[]>([]);
  const [talentPool, setTalentPool] = useState<TalentPoolRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Pestañas y filtros
  const [activeTab, setActiveTab] = useState<InboxTabKey>("activas");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedVacancyId, setSelectedVacancyId] = useState<string>("todas");
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilterKey>("todos");
  const [selectedFolderFilter, setSelectedFolderFilter] =
    useState<string>("todas");

  // Selección maestro-detalle
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Notas privadas y calificación 1-5
  const [notesDraft, setNotesDraft] = useState("");
  const [ratingDraft, setRatingDraft] = useState<number | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesFeedback, setNotesFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Estado de actualización de acciones
  const [updatingAppId, setUpdatingAppId] = useState<string | null>(null);
  const [removingPoolId, setRemovingPoolId] = useState<string | null>(null);

  // Modal de Descartar con motivo
  const [discardTargetApp, setDiscardTargetApp] =
    useState<InboxApplicationItem | null>(null);
  const [discardReasonSelection, setDiscardReasonSelection] = useState<string>(
    QUICK_DISCARD_REASONS[0]
  );
  const [discardCustomReason, setDiscardCustomReason] = useState("");
  const [submittingDiscard, setSubmittingDiscard] = useState(false);

  // Modal de Archivar / Editar en Banco de Talento
  const [archiveModalState, setArchiveModalState] = useState<{
    isOpen: boolean;
    mode: "archive" | "edit";
    candidateId: string;
    candidateName: string;
    candidateNationalId?: string;
    candidateRole?: string;
    sourceApplicationId?: string | null;
    initialFolder?: string | null;
    initialNotes?: string | null;
  } | null>(null);

  // Modal de Estudio de Confiabilidad / Poligrafía & Visitas
  const [studyTarget, setStudyTarget] = useState<{
    candidateId: string;
    candidateName: string;
    candidateNationalId: string;
    candidateRole: string;
    candidateCity: string;
    candidatePhone: string;
    applicationId: string | null;
    jobTitle: string;
    isDiscarded: boolean;
    studyScope: OrderSecurityStudyServiceScope;
  } | null>(null);

  const [partialResultModalData, setPartialResultModalData] = useState<{
    candidateName: string;
    candidateNationalId: string;
    result: PartialReliabilityResult;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const loadInboxData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: userErr,
      } = await supabase.auth.getUser();

      if (userErr) {
        throw new Error(`Error al verificar sesión: ${userErr.message}`);
      }
      if (!user) {
        throw new Error("Debes iniciar sesión como empresa para acceder a esta bandeja.");
      }

      setCurrentUserId(user.id);

      const {
        context,
        isDisabled,
        error: compErr,
      } = await resolveMyCompanyContext<{
        id: string;
        company_name?: string | null;
        credits_security_studies?: number | null;
      }>(supabase, {
        existingUser: user,
        select: "id, company_name, credits_security_studies",
      });

      if (isDisabled) {
        throw new Error(
          "Tu cuenta empresarial ha sido desactivada por el administrador."
        );
      }
      if (compErr) {
        throw new Error(`Error al consultar la empresa: ${compErr}`);
      }
      const comp = context?.company ?? null;
      if (!comp || !context) {
        setCompanyId(null);
        setVacancies([]);
        setApplications([]);
        setTalentPool([]);
        setIsLoading(false);
        return;
      }

      setCompanyId(context.companyId);
      if (comp.company_name?.trim()) {
        setCompanyName(comp.company_name.trim());
      }
      setCredits(Number(comp.credits_security_studies ?? 0));

      // 1. Vacantes de la empresa
      const { data: jobsData, error: jobsErr } = await supabase
        .from("job_posts")
        .select(
          "id, title, role_required, profile_segment, city, zone_neighborhood, shift, interview_address, is_active, closed_at, created_at"
        )
        .eq("company_id", comp.id)
        .order("created_at", { ascending: false });

      if (jobsErr) {
        throw new Error(`Error al cargar vacantes de la empresa: ${jobsErr.message}`);
      }

      const mappedVacancies: CompanyVacancyOption[] = (jobsData || []).map(
        (j: any) => {
          const seg: ProfileSegment =
            j.profile_segment === "administrativo" ||
            j.profile_segment === "operativo"
              ? j.profile_segment
              : inferProfileSegment(j.role_required || j.title);
          return {
            id: j.id,
            title: j.title || "Vacante sin título",
            city: j.city || j.zone_neighborhood || "Colombia",
            shift: j.shift || "Turno rotativo",
            interview_address:
              j.interview_address || j.zone_neighborhood || j.city || "Colombia",
            profile_segment: seg,
            is_active: Boolean(j.is_active) && !j.closed_at,
            closed_at: j.closed_at || null,
          };
        }
      );

      setVacancies(mappedVacancies);
      const vacancyMap = new Map(mappedVacancies.map((v) => [v.id, v]));
      const jobIds = mappedVacancies.map((v) => v.id);

      // 2. Postulaciones + Banco de Talento en paralelo
      const [appsResponse, poolResponse] = await Promise.all([
        jobIds.length > 0
          ? supabase
              .from("applications")
              .select("*")
              .in("job_id", jobIds)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] as any[], error: null }),
        supabase
          .from("company_talent_pool")
          .select("*")
          .eq("company_id", comp.id)
          .order("created_at", { ascending: false }),
      ]);

      if (appsResponse.error) {
        throw new Error(
          `Error al cargar postulaciones: ${appsResponse.error.message}`
        );
      }

      let poolWarning: string | null = null;
      const rawPool: any[] = [];
      if (poolResponse.error) {
        poolWarning = `No se pudo consultar el Banco de Talento (${poolResponse.error.message}). Verifica haber ejecutado la migración SQL de postulaciones y Banco de Talento.`;
      } else if (Array.isArray(poolResponse.data)) {
        rawPool.push(...poolResponse.data);
      }

      const rawApps: any[] = Array.isArray(appsResponse.data)
        ? appsResponse.data
        : [];

      // 3. Resolver perfiles y candidate_profiles para todos los candidate_id involucrados
      const candidateIdSet = new Set<string>();
      for (const a of rawApps) {
        if (a.candidate_id) candidateIdSet.add(a.candidate_id);
      }
      for (const p of rawPool) {
        if (p.candidate_id) candidateIdSet.add(p.candidate_id);
      }
      const allCandidateIds = Array.from(candidateIdSet);

      const [profilesRes, candProfilesRes] = await Promise.all([
        allCandidateIds.length > 0
          ? supabase
              .from("profiles")
              .select("id, full_name, phone_whatsapp, email")
              .in("id", allCandidateIds)
          : Promise.resolve({ data: [] as any[], error: null }),
        allCandidateIds.length > 0
          ? supabase
              .from("candidate_profiles")
              .select("*")
              .in("user_id", allCandidateIds)
          : Promise.resolve({ data: [] as any[], error: null }),
      ]);

      if (profilesRes.error) {
        throw new Error(
          `Error al cargar datos básicos de candidatos: ${profilesRes.error.message}`
        );
      }
      if (candProfilesRes.error) {
        throw new Error(
          `Error al cargar perfiles operativos de candidatos: ${candProfilesRes.error.message}`
        );
      }

      const profMap = new Map(
        (profilesRes.data || []).map((p: any) => [p.id, p])
      );
      const candProfMap = new Map(
        (candProfilesRes.data || []).map((cp: any) => [cp.user_id, cp])
      );

      const appByIdMap = new Map<string, any>();
      for (const a of rawApps) {
        appByIdMap.set(a.id, a);
      }

      const mappedApps: InboxApplicationItem[] = rawApps.map((a: any) => {
        const job = vacancyMap.get(a.job_id);
        const prof = profMap.get(a.candidate_id) || {};
        const cp = candProfMap.get(a.candidate_id) || {};

        const securityCourses = Array.isArray(cp.security_courses)
          ? cp.security_courses
          : [];
        const hasSimetric = Boolean(
          cp.has_simetric_course === true ||
            securityCourses.some(
              (sc: any) => sc?.has_simetric || sc?.simetric_course_number
            ) ||
            securityCourses.length > 0
        );

        const resolvedSeg: ProfileSegment =
          job?.profile_segment ||
          (cp.profile_segment === "administrativo" ||
          cp.profile_segment === "operativo"
            ? cp.profile_segment
            : inferProfileSegment(cp.primary_role));

        return {
          id: a.id,
          job_id: a.job_id,
          job_title: job?.title || "Vacante",
          job_city: job?.city || "Colombia",
          job_shift: job?.shift || "Turno rotativo",
          job_interview_address: job?.interview_address || "Colombia",
          job_is_active: job ? job.is_active : false,
          profile_segment: resolvedSeg,
          candidate_id: a.candidate_id,
          full_name: prof.full_name || cp.full_name || "Aspirante",
          email: prof.email || cp.email || "",
          phone_whatsapp: prof.phone_whatsapp || cp.phone || "",
          national_id: cp.national_id || "Sin documento",
          city: cp.city || job?.city || "Colombia",
          primary_role: formatSecurityRoleLabel(
            cp.primary_role || "vigilante_fijo"
          ),
          years_experience: Number(cp.years_experience ?? 0),
          education_level: cp.education_level || "No especificado",
          has_simetric_course: hasSimetric,
          is_verified: Boolean(
            cp.is_verified === true && cp.verification_status === "aprobado"
          ),
          resume_pdf_url: cp.document_cv_url || cp.resume_pdf_url || "",
          status: (a.status as ApplicationStatus) || "postulado",
          viewed_at: typeof a.viewed_at === "string" ? a.viewed_at : null,
          viewed_by: typeof a.viewed_by === "string" ? a.viewed_by : null,
          archived_at: typeof a.archived_at === "string" ? a.archived_at : null,
          discard_reason:
            typeof a.discard_reason === "string" ? a.discard_reason : null,
          recruiter_notes:
            typeof a.recruiter_notes === "string" ? a.recruiter_notes : null,
          recruiter_rating:
            typeof a.recruiter_rating === "number" ? a.recruiter_rating : null,
          created_at: a.created_at,
        };
      });

      const mappedPool: TalentPoolRecord[] = rawPool.map((row: any) => {
        const prof = profMap.get(row.candidate_id) || {};
        const cp = candProfMap.get(row.candidate_id) || {};
        const linkedApp = row.source_application_id
          ? appByIdMap.get(row.source_application_id)
          : null;
        const linkedJob = linkedApp ? vacancyMap.get(linkedApp.job_id) : null;

        const securityCourses = Array.isArray(cp.security_courses)
          ? cp.security_courses
          : [];
        const hasSimetric = Boolean(
          cp.has_simetric_course === true ||
            securityCourses.some(
              (sc: any) => sc?.has_simetric || sc?.simetric_course_number
            ) ||
            securityCourses.length > 0
        );

        const resolvedSeg: ProfileSegment =
          cp.profile_segment === "administrativo" ||
          cp.profile_segment === "operativo"
            ? cp.profile_segment
            : linkedJob?.profile_segment ||
              inferProfileSegment(cp.primary_role);

        return {
          id: row.id,
          company_id: row.company_id,
          candidate_id: row.candidate_id,
          source_application_id: row.source_application_id || null,
          source_job_id: linkedJob?.id || linkedApp?.job_id || null,
          source_job_title: linkedJob?.title || null,
          source_job_active: linkedJob ? linkedJob.is_active : false,
          folder_name: row.folder_name || "Reserva General",
          notes: typeof row.notes === "string" ? row.notes : null,
          saved_by: row.saved_by || null,
          created_at: row.created_at,
          updated_at: row.updated_at,
          full_name: prof.full_name || cp.full_name || "Candidato en Reserva",
          email: prof.email || cp.email || "",
          phone_whatsapp: prof.phone_whatsapp || cp.phone || "",
          national_id: cp.national_id || "Sin documento",
          city: cp.city || "Colombia",
          primary_role: formatSecurityRoleLabel(
            cp.primary_role || "vigilante_fijo"
          ),
          profile_segment: resolvedSeg,
          years_experience: Number(cp.years_experience ?? 0),
          education_level: cp.education_level || "No especificado",
          has_simetric_course: hasSimetric,
          is_verified: Boolean(
            cp.is_verified === true && cp.verification_status === "aprobado"
          ),
          resume_pdf_url: cp.document_cv_url || cp.resume_pdf_url || "",
        };
      });

      setApplications(mappedApps);
      setTalentPool(mappedPool);
      if (poolWarning) {
        setActionError(poolWarning);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "No fue posible cargar la bandeja de postulaciones.";
      setLoadError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInboxData();
  }, [loadInboxData]);

  // Cerrar modales con Escape
  useEffect(() => {
    if (!discardTargetApp && !mobileDetailOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (discardTargetApp && !submittingDiscard) {
          setDiscardTargetApp(null);
        } else if (mobileDetailOpen) {
          setMobileDetailOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [discardTargetApp, submittingDiscard, mobileDetailOpen]);

  // Mapa rápido de candidatos en Banco de Talento por candidate_id
  const talentPoolByCandidateId = useMemo(() => {
    const map = new Map<string, TalentPoolRecord>();
    for (const item of talentPool) {
      map.set(item.candidate_id, item);
    }
    return map;
  }, [talentPool]);

  // Carpetas disponibles dinámicas
  const availableFolders = useMemo(() => {
    const set = new Set<string>(DEFAULT_TALENT_POOL_FOLDERS);
    for (const item of talentPool) {
      if (item.folder_name?.trim()) set.add(item.folder_name.trim());
    }
    return Array.from(set);
  }, [talentPool]);

  // KPIs reales y contadores de pestañas
  const metrics = useMemo(() => {
    const activeApps = applications.filter((a) => !isDiscardedStatus(a.status));
    const unreadApps = activeApps.filter((a) => !a.viewed_at);
    const viewedActiveApps = activeApps.filter((a) => Boolean(a.viewed_at));
    const inProcessApps = activeApps.filter((a) => isInProcessStatus(a.status));
    const finalistApps = activeApps.filter((a) =>
      isFinalistOrHiredStatus(a.status)
    );
    const discardedApps = applications.filter((a) =>
      isDiscardedStatus(a.status)
    );

    return {
      activas: activeApps.length,
      sinLeer: unreadApps.length,
      vistosActivos: viewedActiveApps.length,
      enProcesoKpi: inProcessApps.length,
      finalistas: finalistApps.length,
      archivados: talentPool.length,
      descartados: discardedApps.length,
    };
  }, [applications, talentPool]);

  // Postulaciones filtradas para pestañas de aplicaciones
  const filteredApplications = useMemo(() => {
    if (activeTab === "archivados") return [];
    const q = normalizeText(searchTerm);

    return applications.filter((app) => {
      const discarded = isDiscardedStatus(app.status);

      if (activeTab === "activas" && discarded) return false;
      if (activeTab === "sin_leer" && (discarded || Boolean(app.viewed_at))) {
        return false;
      }
      if (activeTab === "en_proceso" && (discarded || !app.viewed_at)) {
        return false;
      }
      if (
        activeTab === "finalistas" &&
        (discarded || !isFinalistOrHiredStatus(app.status))
      ) {
        return false;
      }
      if (activeTab === "descartados" && !discarded) return false;

      if (selectedVacancyId !== "todas" && app.job_id !== selectedVacancyId) {
        return false;
      }

      if (segmentFilter !== "todos" && app.profile_segment !== segmentFilter) {
        return false;
      }

      if (q) {
        const haystack = normalizeText(
          `${app.full_name} ${app.national_id} ${app.primary_role} ${app.job_title} ${app.city} ${app.discard_reason || ""}`
        );
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    applications,
    activeTab,
    searchTerm,
    selectedVacancyId,
    segmentFilter,
  ]);

  // Registros filtrados del Banco de Talento
  const filteredTalentPool = useMemo(() => {
    if (activeTab !== "archivados") return [];
    const q = normalizeText(searchTerm);

    return talentPool.filter((entry) => {
      if (
        selectedFolderFilter !== "todas" &&
        entry.folder_name !== selectedFolderFilter
      ) {
        return false;
      }

      if (segmentFilter !== "todos" && entry.profile_segment !== segmentFilter) {
        return false;
      }

      if (q) {
        const haystack = normalizeText(
          `${entry.full_name} ${entry.national_id} ${entry.primary_role} ${entry.folder_name} ${entry.notes || ""} ${entry.source_job_title || ""} ${entry.city}`
        );
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    talentPool,
    activeTab,
    selectedFolderFilter,
    segmentFilter,
    searchTerm,
  ]);

  const selectedApplication = useMemo(
    () => applications.find((a) => a.id === selectedAppId) || null,
    [applications, selectedAppId]
  );

  const selectedPoolEntry = useMemo(
    () => talentPool.find((p) => p.id === selectedPoolId) || null,
    [talentPool, selectedPoolId]
  );

  // Sincronizar borrador de notas y rating cuando cambia la postulación seleccionada
  useEffect(() => {
    if (selectedApplication) {
      setNotesDraft(selectedApplication.recruiter_notes || "");
      setRatingDraft(selectedApplication.recruiter_rating ?? null);
      setNotesFeedback(null);
    }
  }, [selectedApplication]);

  // Marcar automáticamente como vista (`viewed_at` + `viewed_by`) al seleccionar una postulación no vista
  const markApplicationAsViewed = useCallback(
    async (app: InboxApplicationItem) => {
      if (app.viewed_at) return;

      const nowIso = new Date().toISOString();
      setApplications((prev) =>
        prev.map((item) =>
          item.id === app.id
            ? { ...item, viewed_at: nowIso, viewed_by: currentUserId }
            : item
        )
      );

      try {
        const supabase = createClient();
        let activeUserId = currentUserId;
        if (!activeUserId) {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          activeUserId = user?.id ?? null;
          if (activeUserId) setCurrentUserId(activeUserId);
        }

        let { error } = await supabase
          .from("applications")
          .update({
            viewed_at: nowIso,
            viewed_by: activeUserId,
            is_read: true,
            updated_at: nowIso,
          })
          .eq("id", app.id);

        if (error && /is_read/i.test(error.message)) {
          const retry = await supabase
            .from("applications")
            .update({
              viewed_at: nowIso,
              viewed_by: activeUserId,
              updated_at: nowIso,
            })
            .eq("id", app.id);
          error = retry.error;
        }

        if (error) {
          setActionError(
            `No se pudo registrar la lectura en Supabase: ${error.message}`
          );
          return;
        }

        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("fv:company-applications-updated")
          );
        }
      } catch (err: unknown) {
        setActionError(
          err instanceof Error
            ? `Error al marcar como visto: ${err.message}`
            : "Error inesperado al marcar la postulación como vista."
        );
      }
    },
    [currentUserId]
  );

  const handleSelectApplication = (app: InboxApplicationItem) => {
    setSelectedAppId(app.id);
    setSelectedPoolId(null);
    setActionError(null);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setMobileDetailOpen(true);
    }
    if (!app.viewed_at) {
      void markApplicationAsViewed(app);
    }
  };

  const handleSelectPoolEntry = (entry: TalentPoolRecord) => {
    setSelectedPoolId(entry.id);
    setSelectedAppId(null);
    setActionError(null);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setMobileDetailOpen(true);
    }
  };

  // Cambiar fase del embudo (valores reales del esquema)
  const handleStatusChange = async (
    app: InboxApplicationItem,
    nextStatus: ApplicationStatus
  ) => {
    if (nextStatus === "descartado") {
      setDiscardTargetApp(app);
      setDiscardReasonSelection(
        app.discard_reason &&
          QUICK_DISCARD_REASONS.includes(
            app.discard_reason as (typeof QUICK_DISCARD_REASONS)[number]
          )
          ? app.discard_reason
          : QUICK_DISCARD_REASONS[0]
      );
      setDiscardCustomReason(
        app.discard_reason &&
          !QUICK_DISCARD_REASONS.includes(
            app.discard_reason as (typeof QUICK_DISCARD_REASONS)[number]
          )
          ? app.discard_reason
          : ""
      );
      return;
    }

    setUpdatingAppId(app.id);
    setActionError(null);

    try {
      const supabase = createClient();
      const nowIso = new Date().toISOString();
      const nextViewedAt = app.viewed_at || nowIso;
      const nextViewedBy = app.viewed_by || currentUserId;

      const updatePayload: Record<string, unknown> = {
        status: nextStatus,
        viewed_at: nextViewedAt,
        viewed_by: nextViewedBy,
        updated_at: nowIso,
      };
      if (isDiscardedStatus(app.status)) {
        updatePayload.discard_reason = null;
      }

      const { error } = await supabase
        .from("applications")
        .update(updatePayload)
        .eq("id", app.id);

      if (error) {
        throw new Error(error.message);
      }

      setApplications((prev) =>
        prev.map((item) =>
          item.id === app.id
            ? {
                ...item,
                status: nextStatus,
                viewed_at: nextViewedAt,
                viewed_by: nextViewedBy,
                discard_reason: isDiscardedStatus(app.status)
                  ? null
                  : item.discard_reason,
              }
            : item
        )
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fv:company-applications-updated"));
      }

      const statusMeta = getStatusBadgeMeta(nextStatus);
      showToast(
        `${app.full_name} actualizado a "${statusMeta.label}".`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? `No se pudo actualizar el estado: ${err.message}`
          : "No se pudo actualizar el estado de la postulación."
      );
    } finally {
      setUpdatingAppId(null);
    }
  };

  // Confirmar descarte con motivo
  const handleConfirmDiscard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discardTargetApp || submittingDiscard) return;

    const finalReason =
      discardReasonSelection === "otro"
        ? discardCustomReason.trim()
        : discardReasonSelection.trim();

    setSubmittingDiscard(true);
    setActionError(null);

    try {
      const supabase = createClient();
      const nowIso = new Date().toISOString();
      const nextViewedAt = discardTargetApp.viewed_at || nowIso;
      const nextViewedBy = discardTargetApp.viewed_by || currentUserId;

      const { error } = await supabase
        .from("applications")
        .update({
          status: "descartado",
          discard_reason: finalReason || null,
          viewed_at: nextViewedAt,
          viewed_by: nextViewedBy,
          updated_at: nowIso,
        })
        .eq("id", discardTargetApp.id);

      if (error) {
        throw new Error(error.message);
      }

      setApplications((prev) =>
        prev.map((item) =>
          item.id === discardTargetApp.id
            ? {
                ...item,
                status: "descartado",
                discard_reason: finalReason || null,
                viewed_at: nextViewedAt,
                viewed_by: nextViewedBy,
              }
            : item
        )
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fv:company-applications-updated"));
      }

      showToast(
        `${discardTargetApp.full_name} movido a Descartados. Puedes reactivarlo en cualquier momento.`
      );
      setDiscardTargetApp(null);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? `No se pudo descartar la postulación: ${err.message}`
          : "Error inesperado al descartar la postulación."
      );
    } finally {
      setSubmittingDiscard(false);
    }
  };

  // Reactivar postulación (desde Descartados o Archivados)
  const handleReactivateApplication = async (app: InboxApplicationItem) => {
    setUpdatingAppId(app.id);
    setActionError(null);

    try {
      const supabase = createClient();
      const nowIso = new Date().toISOString();
      const nextStatus: ApplicationStatus = isDiscardedStatus(app.status)
        ? "postulado"
        : (app.status as ApplicationStatus);

      const { error } = await supabase
        .from("applications")
        .update({
          status: nextStatus,
          archived_at: null,
          discard_reason: null,
          updated_at: nowIso,
        })
        .eq("id", app.id);

      if (error) {
        throw new Error(error.message);
      }

      setApplications((prev) =>
        prev.map((item) =>
          item.id === app.id
            ? {
                ...item,
                status: nextStatus,
                archived_at: null,
                discard_reason: null,
              }
            : item
        )
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fv:company-applications-updated"));
      }

      showToast(`Postulación de ${app.full_name} reactivada correctamente.`);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? `No se pudo reactivar la postulación: ${err.message}`
          : "Error inesperado al reactivar la postulación."
      );
    } finally {
      setUpdatingAppId(null);
    }
  };

  // Guardar notas privadas + calificación 1-5
  const handleSaveNotesAndRating = async () => {
    if (!selectedApplication || savingNotes) return;

    setSavingNotes(true);
    setNotesFeedback(null);
    setActionError(null);

    try {
      const supabase = createClient();
      const cleanNotes = notesDraft.trim() || null;
      const nowIso = new Date().toISOString();

      const { error } = await supabase
        .from("applications")
        .update({
          recruiter_notes: cleanNotes,
          recruiter_rating: ratingDraft,
          updated_at: nowIso,
        })
        .eq("id", selectedApplication.id);

      if (error) {
        throw new Error(error.message);
      }

      setApplications((prev) =>
        prev.map((item) =>
          item.id === selectedApplication.id
            ? {
                ...item,
                recruiter_notes: cleanNotes,
                recruiter_rating: ratingDraft,
              }
            : item
        )
      );

      setNotesFeedback({
        type: "success",
        text: "Notas y calificación guardadas",
      });
    } catch (err: unknown) {
      setNotesFeedback({
        type: "error",
        text:
          err instanceof Error
            ? `Error al guardar: ${err.message}`
            : "No se pudieron guardar las notas.",
      });
    } finally {
      setSavingNotes(false);
    }
  };

  // Quitar perfil del Banco de Talento
  const handleRemoveFromTalentPool = async (entry: TalentPoolRecord) => {
    setRemovingPoolId(entry.id);
    setActionError(null);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("company_talent_pool")
        .delete()
        .eq("id", entry.id);

      if (error) {
        throw new Error(error.message);
      }

      if (entry.source_application_id) {
        const { error: clearErr } = await supabase
          .from("applications")
          .update({
            archived_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", entry.source_application_id);

        if (clearErr) {
          setActionError(
            `Se retiró de reserva, pero no se pudo limpiar archived_at: ${clearErr.message}`
          );
        }
      }

      setTalentPool((prev) => prev.filter((item) => item.id !== entry.id));
      if (entry.source_application_id) {
        setApplications((prev) =>
          prev.map((app) =>
            app.id === entry.source_application_id
              ? { ...app, archived_at: null }
              : app
          )
        );
      }
      if (selectedPoolId === entry.id) {
        setSelectedPoolId(null);
        setMobileDetailOpen(false);
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fv:company-applications-updated"));
      }

      showToast(`${entry.full_name} retirado del Banco de Talento.`);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? `No se pudo retirar del Banco de Talento: ${err.message}`
          : "Error al retirar el perfil del Banco de Talento."
      );
    } finally {
      setRemovingPoolId(null);
    }
  };

  // Confirmar orden de estudio tradicional (Poligrafía / Visita / Combo)
  const handleConfirmTraditionalStudyOrder = async (
    orderPayload: SecurityStudyOrderSelection
  ) => {
    if (!studyTarget || !companyId) {
      throw new Error(
        "No se pudo identificar la empresa o el candidato para radicar el estudio."
      );
    }

    const supabase = createClient();
    const studyType: SecurityStudyType =
      orderPayload?.study_type || "combo_integral_poligrafo_visita";

    const { data: rpcRawData, error: rpcError } = await supabase.rpc(
      "create_security_study_order",
      {
        p_company_id: companyId,
        p_study_type: studyType,
        p_candidate_id: studyTarget.candidateId,
        p_application_id: studyTarget.applicationId,
        p_is_external: false,
        p_evaluated_name: studyTarget.candidateName || null,
        p_evaluated_national_id:
          studyTarget.candidateNationalId &&
          studyTarget.candidateNationalId !== "Sin documento"
            ? studyTarget.candidateNationalId
            : null,
        p_evaluated_phone: studyTarget.candidatePhone || null,
        p_evaluated_city: studyTarget.candidateCity || null,
        p_notes:
          orderPayload?.notes?.trim() ||
          `Radicado desde Bandeja de Postulaciones (${studyTarget.jobTitle})`,
      }
    );

    const rpcResult = Array.isArray(rpcRawData) ? rpcRawData[0] : rpcRawData;
    const rpcFailed =
      Boolean(rpcError) ||
      (rpcResult &&
        typeof rpcResult === "object" &&
        "ok" in rpcResult &&
        rpcResult.ok === false);

    if (rpcFailed) {
      const rawErrMsg =
        (rpcResult && typeof rpcResult === "object" && "error" in rpcResult
          ? String(rpcResult.error || "")
          : "") ||
        rpcError?.message ||
        "No fue posible radicar la orden de estudio.";
      throw new Error(rawErrMsg);
    }

    let nextCredits = Math.max(credits - 1, 0);
    if (rpcResult && typeof rpcResult === "object") {
      const candidates = [
        rpcResult.credits_security_studies,
        rpcResult.remaining_credits,
        rpcResult.credits_remaining,
        rpcResult.new_balance,
      ];
      for (const val of candidates) {
        if (typeof val === "number" && Number.isFinite(val)) {
          nextCredits = val;
          break;
        }
      }
    }

    setCredits(nextCredits);
    if (typeof window !== "undefined") {
      localStorage.setItem("fv_company_credits", String(nextCredits));
      window.dispatchEvent(
        new CustomEvent("fv:company-credits-updated", {
          detail: { credits_security_studies: nextCredits },
        })
      );
    }

    if (studyTarget.applicationId) {
      const targetApp = applications.find(
        (a) => a.id === studyTarget.applicationId
      );
      if (targetApp) {
        await handleStatusChange(targetApp, "en_estudio_seguridad");
      }
    }

    showToast(
      `Orden radicada para ${studyTarget.candidateName}. Créditos restantes: ${nextCredits}.`
    );
  };

  const tabs: Array<{
    key: InboxTabKey;
    label: string;
    count: number;
  }> = [
    { key: "activas", label: "Todas Activas", count: metrics.activas },
    { key: "sin_leer", label: "Sin leer", count: metrics.sinLeer },
    {
      key: "en_proceso",
      label: "Vistos / En proceso",
      count: metrics.vistosActivos,
    },
    {
      key: "finalistas",
      label: "Finalistas / Contratados",
      count: metrics.finalistas,
    },
    {
      key: "archivados",
      label: "Archivados (Banco de Talento)",
      count: metrics.archivados,
    },
    { key: "descartados", label: "Descartados", count: metrics.descartados },
  ];

  // Panel de detalle reutilizable (columna derecha en xl+ y modal en < xl)
  const renderApplicationDetail = (app: InboxApplicationItem) => {
    const statusMeta = getStatusBadgeMeta(app.status);
    const discarded = isDiscardedStatus(app.status);
    const poolRecord = talentPoolByCandidateId.get(app.candidate_id) || null;
    const isBusy = updatingAppId === app.id;
    const formattedPhone = formatColombiaPhone(app.phone_whatsapp || "");
    const hasValidPhone =
      Boolean(app.phone_whatsapp) &&
      app.phone_whatsapp !== "3000000000" &&
      formattedPhone.length >= 10;
    const validEmail =
      app.email && app.email.trim().includes("@") ? app.email.trim() : null;

    return (
      <div className="space-y-5">
        {/* Cabecera del candidato */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-blue-200/80 text-[#005DA4] flex items-center justify-center font-bold text-base shrink-0">
              {app.full_name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 tracking-tight truncate">
                  {app.full_name}
                </h2>
                {app.is_verified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
                    <BadgeCheck
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span>Verificado</span>
                  </span>
                )}
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusMeta.className}`}
                >
                  {statusMeta.label}
                </span>
              </div>

              <p className="text-xs font-semibold text-slate-700">
                {app.primary_role} · {app.years_experience}{" "}
                {app.years_experience === 1 ? "año" : "años"} exp.
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span className="font-mono">C.C. {app.national_id}</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                  {app.city}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                  Postulado {formatShortDate(app.created_at)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                  <Briefcase className="w-3 h-3 text-slate-500" strokeWidth={1.75} />
                  <span className="truncate max-w-[220px]">{app.job_title}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200 whitespace-nowrap tabular-nums">
                  <Check className="w-3 h-3 text-emerald-600" strokeWidth={1.75} />
                  <span>
                    {app.viewed_at
                      ? `Visto ${formatDateTime(app.viewed_at)}`
                      : "Marcando como visto..."}
                  </span>
                </span>
                {poolRecord && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-300/80 whitespace-nowrap">
                    <Folder className="w-3 h-3 text-slate-600" strokeWidth={1.75} />
                    <span>Reserva: {poolRecord.folder_name}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Selector de fase del embudo */}
          <div className="shrink-0 space-y-1">
            <label
              htmlFor={`status-select-${app.id}`}
              className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Fase del Embudo
            </label>
            <select
              id={`status-select-${app.id}`}
              disabled={isBusy}
              value={
                APPLICATION_STATUS_OPTIONS.some((o) => o.value === app.status)
                  ? app.status
                  : "postulado"
              }
              onChange={(e) =>
                handleStatusChange(app, e.target.value as ApplicationStatus)
              }
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 cursor-pointer disabled:opacity-60"
            >
              {APPLICATION_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Motivo de descarte si aplica */}
        {discarded && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-rose-900">
              <XCircle
                className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <div>
                <p className="font-semibold">Postulación descartada</p>
                <p className="text-rose-800 mt-0.5">
                  Motivo:{" "}
                  <span className="font-medium">
                    {app.discard_reason || "No especificado"}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleReactivateApplication(app)}
              className="h-8 px-3 rounded-lg bg-white hover:bg-rose-100/60 text-rose-900 border border-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Reactivar Postulación</span>
            </button>
          </div>
        )}

        {/* Acciones rápidas del reclutador */}
        <div className="space-y-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
            Acciones Rápidas
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {/* 1. Filtro pre-entrevista: Estudio de Confiabilidad */}
            <button
              type="button"
              onClick={() =>
                setStudyTarget({
                  candidateId: app.candidate_id,
                  candidateName: app.full_name,
                  candidateNationalId: app.national_id,
                  candidateRole: app.primary_role,
                  candidateCity: app.city,
                  candidatePhone: app.phone_whatsapp,
                  applicationId: app.id,
                  jobTitle: app.job_title,
                  isDiscarded: discarded,
                  studyScope: "reliability",
                })
              }
              className="h-9 px-3.5 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-[#005DA4] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>Estudio de Confiabilidad</span>
            </button>

            {/* 2. Fase final post-entrevista: Poligrafía / Visita */}
            <button
              type="button"
              onClick={() =>
                setStudyTarget({
                  candidateId: app.candidate_id,
                  candidateName: app.full_name,
                  candidateNationalId: app.national_id,
                  candidateRole: app.primary_role,
                  candidateCity: app.city,
                  candidatePhone: app.phone_whatsapp,
                  applicationId: app.id,
                  jobTitle: app.job_title,
                  isDiscarded: discarded,
                  studyScope: "polygraph_visit",
                })
              }
              className="h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Shield
                className="w-4 h-4 text-[#005DA4] shrink-0"
                strokeWidth={1.75}
              />
              <span>Poligrafía / Visita</span>
            </button>

            {/* Archivar en Banco de Talento */}
            <button
              type="button"
              onClick={() =>
                setArchiveModalState({
                  isOpen: true,
                  mode: poolRecord ? "edit" : "archive",
                  candidateId: app.candidate_id,
                  candidateName: app.full_name,
                  candidateNationalId: app.national_id,
                  candidateRole: app.primary_role,
                  sourceApplicationId: app.id,
                  initialFolder: poolRecord?.folder_name || "Reserva General",
                  initialNotes: poolRecord?.notes || app.recruiter_notes || "",
                })
              }
              className="h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Archive className="w-4 h-4 text-slate-600 shrink-0" strokeWidth={1.75} />
              <span>
                {poolRecord
                  ? "Editar en Banco de Talento"
                  : "Archivar en Banco de Talento"}
              </span>
            </button>

            {/* Descartar o Reactivar */}
            {!discarded ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleStatusChange(app, "descartado")}
                className="h-9 px-3.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
              >
                <XCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Descartar</span>
              </button>
            ) : null}

            {app.archived_at && !discarded && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleReactivateApplication(app)}
                className="h-9 px-3.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Reactivar Postulación</span>
              </button>
            )}

            <Link
              href={`/empresa/vacantes/${app.job_id}`}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <span>Ver en ATS de Vacante</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            </Link>
          </div>
        </div>

        {/* Contacto directo y Hoja de Vida */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-500 block">
                Curso SIMETRIC
              </span>
              <strong className="text-slate-900 font-semibold">
                {app.has_simetric_course ? "Acreditado" : "Sin registro"}
              </strong>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">
                Nivel de Estudios
              </span>
              <strong className="text-slate-900 font-semibold">
                {app.education_level}
              </strong>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Segmento</span>
              <strong className="text-slate-900 font-semibold">
                {app.profile_segment === "administrativo"
                  ? "Administrativo"
                  : "Operativo"}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
            {hasValidPhone && (
              <>
                <a
                  href={generateInterviewCitationLink({
                    phone: app.phone_whatsapp,
                    candidateName: app.full_name,
                    companyName,
                    jobTitle: app.job_title,
                    shift: app.job_shift,
                    interviewAddress: app.job_interview_address,
                    interviewDateText: "Por coordinar",
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`tel:+${formattedPhone}`}
                  className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Phone className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                  <span className="tabular-nums">{app.phone_whatsapp}</span>
                </a>
              </>
            )}

            {validEmail && (
              <a
                href={`mailto:${validEmail}`}
                className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                <span>Correo</span>
              </a>
            )}

            {app.resume_pdf_url && (
              <button
                type="button"
                onClick={() => openSecureDocument(app.resume_pdf_url)}
                className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-[#005DA4] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Hoja de Vida PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Notas Privadas del Reclutador + Calificación 1-5 */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              <span className="text-xs font-semibold text-slate-900">
                Notas Privadas del Reclutador
              </span>
              <span className="text-[11px] text-slate-500">
                (Solo visibles para tu empresa)
              </span>
            </div>

            {/* Calificación 1-5 estrellas */}
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Calificación interna del candidato"
            >
              {[1, 2, 3, 4, 5].map((starValue) => {
                const active = (ratingDraft ?? 0) >= starValue;
                return (
                  <button
                    key={starValue}
                    type="button"
                    onClick={() => {
                      setRatingDraft((curr) =>
                        curr === starValue ? null : starValue
                      );
                      setNotesFeedback(null);
                    }}
                    title={`Calificar ${starValue} de 5`}
                    aria-label={`Calificar ${starValue} de 5 estrellas`}
                    className="p-0.5 rounded hover:bg-amber-50 transition-colors cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        active
                          ? "text-amber-500 fill-amber-400"
                          : "text-slate-300"
                      }`}
                      strokeWidth={1.75}
                    />
                  </button>
                );
              })}
              {ratingDraft && (
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums ml-1">
                  {ratingDraft}/5
                </span>
              )}
            </div>
          </div>

          <textarea
            rows={3}
            value={notesDraft}
            onChange={(e) => {
              setNotesDraft(e.target.value);
              if (notesFeedback) setNotesFeedback(null);
            }}
            placeholder="Registra observaciones privadas sobre entrevista, disponibilidad, turno preferido o validación de referencias..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 focus:bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {notesFeedback && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    notesFeedback.type === "success"
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }`}
                >
                  {notesFeedback.type === "success" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{notesFeedback.text}</span>
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={savingNotes}
              onClick={handleSaveNotesAndRating}
              className="h-8 px-3.5 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{savingNotes ? "Guardando..." : "Guardar nota"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Panel de detalle para Banco de Talento
  const renderTalentPoolDetail = (entry: TalentPoolRecord) => {
    const formattedPhone = formatColombiaPhone(entry.phone_whatsapp || "");
    const hasValidPhone =
      Boolean(entry.phone_whatsapp) &&
      entry.phone_whatsapp !== "3000000000" &&
      formattedPhone.length >= 10;
    const validEmail =
      entry.email && entry.email.trim().includes("@")
        ? entry.email.trim()
        : null;

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-300/80 text-slate-700 flex items-center justify-center font-bold text-base shrink-0">
              {entry.full_name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 tracking-tight truncate">
                  {entry.full_name}
                </h2>
                {entry.is_verified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
                    <BadgeCheck
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span>Verificado</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-800 border border-slate-300/80 whitespace-nowrap">
                  <Folder className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span>{entry.folder_name}</span>
                </span>
              </div>

              <p className="text-xs font-semibold text-slate-700">
                {entry.primary_role} · {entry.years_experience}{" "}
                {entry.years_experience === 1 ? "año" : "años"} exp.
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span className="font-mono">C.C. {entry.national_id}</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                  {entry.city}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                  Guardado {formatShortDate(entry.created_at)}
                </span>
              </div>

              {entry.source_job_title && (
                <div className="pt-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                    <Briefcase className="w-3 h-3 text-slate-500" strokeWidth={1.75} />
                    <span>Vacante origen: {entry.source_job_title}</span>
                    {!entry.source_job_active && (
                      <span className="text-[10px] font-semibold text-slate-500">
                        (Cerrada / Pausada)
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Acciones de Banco de Talento */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setStudyTarget({
                candidateId: entry.candidate_id,
                candidateName: entry.full_name,
                candidateNationalId: entry.national_id,
                candidateRole: entry.primary_role,
                candidateCity: entry.city,
                candidatePhone: entry.phone_whatsapp,
                applicationId: entry.source_application_id,
                jobTitle: entry.source_job_title || "Banco de Talento",
                isDiscarded: false,
                studyScope: "reliability",
              })
            }
            className="h-9 px-3.5 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-[#005DA4] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Estudio de Confiabilidad</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStudyTarget({
                candidateId: entry.candidate_id,
                candidateName: entry.full_name,
                candidateNationalId: entry.national_id,
                candidateRole: entry.primary_role,
                candidateCity: entry.city,
                candidatePhone: entry.phone_whatsapp,
                applicationId: entry.source_application_id,
                jobTitle: entry.source_job_title || "Banco de Talento",
                isDiscarded: false,
                studyScope: "polygraph_visit",
              })
            }
            className="h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Shield
              className="w-4 h-4 text-[#005DA4] shrink-0"
              strokeWidth={1.75}
            />
            <span>Poligrafía / Visita</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setArchiveModalState({
                isOpen: true,
                mode: "edit",
                candidateId: entry.candidate_id,
                candidateName: entry.full_name,
                candidateNationalId: entry.national_id,
                candidateRole: entry.primary_role,
                sourceApplicationId: entry.source_application_id,
                initialFolder: entry.folder_name,
                initialNotes: entry.notes || "",
              })
            }
            className="h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
            <span>Editar carpeta / nota</span>
          </button>

          {entry.source_job_id && (
            <Link
              href={`/empresa/vacantes/${entry.source_job_id}`}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <span>Ver en ATS de Vacante</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            </Link>
          )}

          <button
            type="button"
            disabled={removingPoolId === entry.id}
            onClick={() => handleRemoveFromTalentPool(entry)}
            className="h-9 px-3.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>
              {removingPoolId === entry.id
                ? "Quitando..."
                : "Quitar de reserva"}
            </span>
          </button>
        </div>

        {/* Nota de reserva */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              <span>Nota interna de reserva</span>
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              Actualizada {formatShortDate(entry.updated_at)}
            </span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
            {entry.notes || "Sin notas registradas para este perfil en reserva."}
          </p>
        </div>

        {/* Resumen + contacto */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-500 block">
                Curso SIMETRIC
              </span>
              <strong className="text-slate-900 font-semibold">
                {entry.has_simetric_course ? "Acreditado" : "Sin registro"}
              </strong>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">
                Nivel de Estudios
              </span>
              <strong className="text-slate-900 font-semibold">
                {entry.education_level}
              </strong>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Segmento</span>
              <strong className="text-slate-900 font-semibold">
                {entry.profile_segment === "administrativo"
                  ? "Administrativo"
                  : "Operativo"}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
            {hasValidPhone && (
              <>
                <a
                  href={`https://wa.me/${formattedPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`tel:+${formattedPhone}`}
                  className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Phone className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                  <span className="tabular-nums">{entry.phone_whatsapp}</span>
                </a>
              </>
            )}

            {validEmail && (
              <a
                href={`mailto:${validEmail}`}
                className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                <span>Correo</span>
              </a>
            )}

            {entry.resume_pdf_url && (
              <button
                type="button"
                onClick={() => openSecureDocument(entry.resume_pdf_url)}
                className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-[#005DA4] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Hoja de Vida PDF</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
              <Inbox className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Postulaciones y Banco de Talento
            </h1>
          </div>
          <p className="text-sm text-slate-600">
            Bandeja consolidada de todas tus vacantes con control de lectura,
            carpetas de reserva y gestión de descartados recuperables.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 flex items-center gap-2 text-xs">
            <ShieldCheck
              className="w-4 h-4 text-emerald-600 shrink-0"
              strokeWidth={1.75}
            />
            <span className="text-slate-600">Estudios:</span>
            <strong className="font-bold text-slate-900 tabular-nums">
              {credits}
            </strong>
          </div>
          <Link
            href="/empresa/vacantes"
            className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Briefcase className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
            <span>Mis Vacantes</span>
          </Link>
        </div>
      </header>

      {/* Alertas de error o confirmación */}
      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <div>
              <p className="font-semibold">Error al cargar la bandeja</p>
              <p className="mt-0.5">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadInboxData()}
            className="h-8 px-3 rounded-lg bg-white border border-rose-300 text-rose-800 font-semibold hover:bg-rose-100/60 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Cerrar alerta de error"
            className="p-1 rounded text-rose-500 hover:text-rose-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2
              className="w-4 h-4 text-emerald-400 shrink-0"
              strokeWidth={1.75}
            />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Cerrar notificación"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* 4 KPIs Reales */}
      <section
        aria-label="Indicadores de postulaciones"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <button
          type="button"
          onClick={() => setActiveTab("sin_leer")}
          className="text-left bg-white border border-slate-200 hover:border-[#005DA4]/50 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Sin Leer
            </span>
            <span className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#005DA4] flex items-center justify-center shrink-0">
              <Inbox className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold tracking-tight text-[#005DA4] tabular-nums">
              {metrics.sinLeer}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              de {metrics.activas} activas
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("en_proceso")}
          className="text-left bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              En Proceso
            </span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold tracking-tight text-amber-700 tabular-nums">
              {metrics.enProcesoKpi}
            </span>
            <span className="text-xs text-slate-500">
              Revisión, entrevista y exámenes
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("archivados")}
          className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Archivados (Reserva)
            </span>
            <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Archive className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold tracking-tight text-slate-800 tabular-nums">
              {metrics.archivados}
            </span>
            <span className="text-xs text-slate-500">Banco de Talento</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("descartados")}
          className="text-left bg-white border border-slate-200 hover:border-rose-300 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Descartados
            </span>
            <span className="w-7 h-7 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <XCircle className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold tracking-tight text-rose-700 tabular-nums">
              {metrics.descartados}
            </span>
            <span className="text-xs text-slate-500">
              Recuperables en 1 clic
            </span>
          </div>
        </button>
      </section>

      {/* Barra de Pestañas + Filtros Compactos */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Pestañas */}
        <div
          role="tablist"
          aria-label="Categorías de postulaciones"
          className="px-4 sm:px-5 pt-2 border-b border-slate-200 flex items-center gap-4 sm:gap-6 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tab.key);
                  setMobileDetailOpen(false);
                }}
                className={`pb-3 pt-1.5 text-xs font-semibold inline-flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? "border-[#005DA4] text-[#005DA4]"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums ${
                    isActive
                      ? "bg-[#EFF6FF] text-[#005DA4]"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Filtros compactos */}
        <div className="p-4 bg-slate-50/70 flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Nombre, cédula o cargo..."
              className="w-full h-9 rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {activeTab === "archivados" ? (
            <div className="flex items-center gap-2 shrink-0">
              <FolderOpen
                className="w-4 h-4 text-slate-600 shrink-0"
                strokeWidth={1.75}
              />
              <select
                aria-label="Filtrar por carpeta de Banco de Talento"
                value={selectedFolderFilter}
                onChange={(e) => setSelectedFolderFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#005DA4] cursor-pointer"
              >
                <option value="todas">Todas las carpetas</option>
                {availableFolders.map((folder) => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <SlidersHorizontal
                className="w-4 h-4 text-slate-400 shrink-0"
                strokeWidth={1.75}
              />
              <select
                aria-label="Filtrar por vacante"
                value={selectedVacancyId}
                onChange={(e) => setSelectedVacancyId(e.target.value)}
                className="h-9 max-w-[240px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#005DA4] cursor-pointer"
              >
                <option value="todas">Todas las vacantes</option>
                {vacancies.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Filtro de segmento */}
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200 shrink-0"
            role="group"
            aria-label="Filtrar por segmento"
          >
            {(
              [
                { key: "todos", label: "Todos" },
                { key: "operativo", label: "Operativo" },
                { key: "administrativo", label: "Administrativo" },
              ] as const
            ).map((seg) => (
              <button
                key={seg.key}
                type="button"
                onClick={() => setSegmentFilter(seg.key)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  segmentFilter === seg.key
                    ? "bg-[#EFF6FF] text-[#005DA4]"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {seg.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Consola Maestro-Detalle */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Lista Izquierda (5/12) */}
        <section
          aria-label="Listado de candidatos"
          className="xl:col-span-5 space-y-2.5 min-w-0"
        >
          {isLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2.5">
              <div className="w-6 h-6 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-slate-600 font-medium">
                Cargando postulaciones y Banco de Talento...
              </p>
            </div>
          ) : activeTab === "archivados" ? (
            filteredTalentPool.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
                <Archive
                  className="w-8 h-8 text-slate-300 mx-auto"
                  strokeWidth={1.75}
                />
                <p className="text-sm font-semibold text-slate-900">
                  Sin perfiles en esta carpeta de reserva
                </p>
                <p className="text-xs text-slate-500">
                  Archiva candidatos prometedores desde cualquier postulación
                  para tenerlos disponibles para futuras vacantes.
                </p>
              </div>
            ) : (
              filteredTalentPool.map((entry) => {
                const isSelected = selectedPoolId === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleSelectPoolEntry(entry)}
                    className={`w-full text-left rounded-xl p-4 border transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? "bg-white border-[#005DA4] ring-1 ring-[#005DA4]/20"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {entry.full_name}
                          </span>
                          {entry.is_verified && (
                            <BadgeCheck
                              className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                              strokeWidth={1.75}
                            />
                          )}
                        </div>
                        <p className="text-xs text-slate-600 truncate mt-0.5">
                          {entry.primary_role} · {entry.city}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-800 border border-slate-300/80 shrink-0 whitespace-nowrap">
                        <Folder className="w-3 h-3" strokeWidth={1.75} />
                        <span>{entry.folder_name}</span>
                      </span>
                    </div>

                    {entry.notes && (
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {entry.notes}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-1.5 border-t border-slate-100 tabular-nums">
                      <span className="truncate">
                        {entry.source_job_title
                          ? `Origen: ${entry.source_job_title}`
                          : "Guardado en reserva"}
                      </span>
                      <span className="shrink-0">
                        {formatShortDate(entry.created_at)}
                      </span>
                    </div>
                  </button>
                );
              })
            )
          ) : filteredApplications.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
              <Inbox
                className="w-8 h-8 text-slate-300 mx-auto"
                strokeWidth={1.75}
              />
              <p className="text-sm font-semibold text-slate-900">
                No hay postulaciones en esta vista
              </p>
              <p className="text-xs text-slate-500">
                Ajusta los filtros o cambia de pestaña para revisar otros
                candidatos.
              </p>
            </div>
          ) : (
            filteredApplications.map((app) => {
              const isSelected = selectedAppId === app.id;
              const isUnread = !app.viewed_at;
              const statusMeta = getStatusBadgeMeta(app.status);
              const inPool = talentPoolByCandidateId.has(app.candidate_id);

              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => handleSelectApplication(app)}
                  className={`w-full text-left rounded-xl p-4 border transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? "bg-white border-[#005DA4] ring-1 ring-[#005DA4]/20"
                      : isUnread
                      ? "bg-white border-slate-200 hover:border-[#005DA4]/60"
                      : "bg-slate-50/60 border-slate-200 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {isUnread && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`text-sm truncate ${
                            isUnread
                              ? "font-semibold text-slate-950"
                              : "font-medium text-slate-800"
                          }`}
                        >
                          {app.full_name}
                        </span>
                        {app.is_verified && (
                          <BadgeCheck
                            className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                            strokeWidth={1.75}
                          />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {app.job_title}
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 whitespace-nowrap ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{app.primary_role}</span>
                    <span className="text-slate-300">·</span>
                    <span>{app.city}</span>
                    {inPool && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <Archive className="w-3 h-3" strokeWidth={1.75} />
                          Reserva
                        </span>
                      </>
                    )}
                    {app.recruiter_rating && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-700 font-semibold tabular-nums">
                          <Star
                            className="w-3 h-3 fill-amber-400 text-amber-500"
                            strokeWidth={1.75}
                          />
                          {app.recruiter_rating}
                        </span>
                      </>
                    )}
                  </div>

                  {isDiscardedStatus(app.status) && app.discard_reason && (
                    <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200/70 rounded-md px-2 py-1 truncate">
                      Motivo: {app.discard_reason}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px] tabular-nums">
                    <span className="text-slate-500">
                      {formatShortDate(app.created_at)}
                    </span>
                    {isUnread ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#005DA4] whitespace-nowrap">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#005DA4]" />
                        <span>Sin leer</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500 whitespace-nowrap">
                        <Check
                          className="w-3.5 h-3.5 text-emerald-600"
                          strokeWidth={1.75}
                        />
                        <span>Visto</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* Panel Detalle Derecho en Desktop (xl+) */}
        <section
          aria-label="Detalle del candidato seleccionado"
          className="hidden xl:block xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto"
        >
          {activeTab === "archivados" ? (
            selectedPoolEntry ? (
              renderTalentPoolDetail(selectedPoolEntry)
            ) : (
              <div className="py-16 text-center space-y-2">
                <Archive
                  className="w-9 h-9 text-slate-300 mx-auto"
                  strokeWidth={1.75}
                />
                <h2 className="text-sm font-semibold text-slate-900">
                  Selecciona un perfil del Banco de Talento
                </h2>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Consulta sus notas internas, edita su carpeta de reserva o
                  solicita un Estudio de Confiabilidad Parcial.
                </p>
              </div>
            )
          ) : selectedApplication ? (
            renderApplicationDetail(selectedApplication)
          ) : (
            <div className="py-16 text-center space-y-2">
              <User
                className="w-9 h-9 text-slate-300 mx-auto"
                strokeWidth={1.75}
              />
              <h2 className="text-sm font-semibold text-slate-900">
                Selecciona una postulación
              </h2>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Al abrir un candidato se registrará automáticamente como Visto y
                podrás gestionar su estado, notas privadas, reserva o estudio de
                confiabilidad.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Modal de Detalle Accesible en < xl */}
      {mobileDetailOpen &&
        ((activeTab === "archivados" && selectedPoolEntry) ||
          (activeTab !== "archivados" && selectedApplication)) && (
          <div
            className="xl:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Detalle de postulación"
            onClick={() => setMobileDetailOpen(false)}
          >
            <div
              className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Detalle del Candidato
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  aria-label="Cerrar detalle"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {activeTab === "archivados" && selectedPoolEntry
                ? renderTalentPoolDetail(selectedPoolEntry)
                : selectedApplication
                ? renderApplicationDetail(selectedApplication)
                : null}
            </div>
          </div>
        )}

      {/* Modal de Motivo de Descarte */}
      {discardTargetApp && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-reason-modal-title"
          onClick={() => {
            if (!submittingDiscard) setDiscardTargetApp(null);
          }}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-lg p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                  <XCircle className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h3
                    id="discard-reason-modal-title"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Descartar Postulación
                  </h3>
                  <p className="text-xs text-slate-500">
                    {discardTargetApp.full_name} · {discardTargetApp.job_title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingDiscard}
                onClick={() => setDiscardTargetApp(null)}
                aria-label="Cerrar modal de descarte"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleConfirmDiscard} className="space-y-4">
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-700 block">
                  Selecciona el motivo de descarte
                </span>
                <div className="space-y-1.5">
                  {QUICK_DISCARD_REASONS.map((reason) => (
                    <label
                      key={reason}
                      className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        discardReasonSelection === reason
                          ? "border-rose-300 bg-rose-50/70 text-rose-900 font-semibold"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="discard_reason"
                        value={reason}
                        checked={discardReasonSelection === reason}
                        onChange={() => setDiscardReasonSelection(reason)}
                        className="text-rose-600 focus:ring-rose-500"
                      />
                      <span>{reason}</span>
                    </label>
                  ))}

                  <label
                    className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      discardReasonSelection === "otro"
                        ? "border-rose-300 bg-rose-50/70 text-rose-900 font-semibold"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="discard_reason"
                      value="otro"
                      checked={discardReasonSelection === "otro"}
                      onChange={() => setDiscardReasonSelection("otro")}
                      className="text-rose-600 focus:ring-rose-500"
                    />
                    <span>Otro motivo personalizado</span>
                  </label>
                </div>

                {discardReasonSelection === "otro" && (
                  <textarea
                    rows={2}
                    value={discardCustomReason}
                    onChange={(e) => setDiscardCustomReason(e.target.value)}
                    placeholder="Especifica el motivo interno del descarte..."
                    className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-400"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={submittingDiscard}
                  onClick={() => setDiscardTargetApp(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingDiscard}
                  className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    {submittingDiscard
                      ? "Descartando..."
                      : "Confirmar Descarte"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal reutilizable: Archivar / Editar en Banco de Talento */}
      <ArchiveToTalentPoolModal
        isOpen={Boolean(archiveModalState?.isOpen)}
        onClose={() => setArchiveModalState(null)}
        companyId={companyId}
        candidateId={archiveModalState?.candidateId || null}
        candidateName={archiveModalState?.candidateName || ""}
        candidateNationalId={archiveModalState?.candidateNationalId}
        candidateRole={archiveModalState?.candidateRole}
        sourceApplicationId={archiveModalState?.sourceApplicationId || null}
        initialFolder={archiveModalState?.initialFolder}
        initialNotes={archiveModalState?.initialNotes}
        existingFolders={availableFolders}
        mode={archiveModalState?.mode || "archive"}
        onSaved={(result) => {
          showToast(
            `${archiveModalState?.candidateName || "Candidato"} guardado en "${result.folderName}".`
          );
          void loadInboxData();
        }}
      />

      {/* Modal reutilizado: Estudio de Confiabilidad Parcial / Integral */}
      <OrderSecurityStudyModal
        isOpen={Boolean(studyTarget)}
        onClose={() => setStudyTarget(null)}
        candidateName={studyTarget?.candidateName || ""}
        candidateNationalId={studyTarget?.candidateNationalId || ""}
        candidateRole={studyTarget?.candidateRole || ""}
        availableCredits={credits}
        contextBadge="Bandeja Postulaciones"
        companyId={companyId}
        candidateId={studyTarget?.candidateId || null}
        applicationId={studyTarget?.applicationId || null}
        serviceScope={studyTarget?.studyScope || "reliability"}
        defaultStudyType={
          studyTarget?.studyScope === "polygraph_visit"
            ? "combo_integral_poligrafo_visita"
            : "verificacion_antecedentes"
        }
        isDiscardedCandidate={Boolean(studyTarget?.isDiscarded)}
        onPartialReliabilitySuccess={(result) => {
          const target = studyTarget;
          if (
            typeof result.remaining_credits === "number" &&
            Number.isFinite(result.remaining_credits)
          ) {
            setCredits(result.remaining_credits);
          }
          setPartialResultModalData({
            candidateName: target?.candidateName || "Candidato",
            candidateNationalId: target?.candidateNationalId || "",
            result,
          });
        }}
        onConfirmOrder={handleConfirmTraditionalStudyOrder}
      />

      {/* Modal reutilizado: Resultado de Estudio de Confiabilidad Parcial */}
      <PartialReliabilityResultModal
        isOpen={Boolean(partialResultModalData)}
        onClose={() => setPartialResultModalData(null)}
        candidateName={partialResultModalData?.candidateName || ""}
        candidateNationalId={partialResultModalData?.candidateNationalId}
        result={partialResultModalData?.result || null}
      />
    </div>
  );
}
