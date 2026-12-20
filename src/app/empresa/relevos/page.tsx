"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Zap,
  Shield,
  ShieldCheck,
  MapPin,
  Phone,
  Bike,
  FileText,
  MessageCircle,
  Search,
  CheckCircle2,
  Filter,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  User,
  Clock,
  ArrowRight,
  Users,
  Lock,
  FileCheck,
  CreditCard,
  Award,
  X,
  Building2,
  AlertTriangle,
} from "lucide-react";
import { ResumeDrawerModal } from "@/components/empresa/ResumeDrawerModal";
import { OrderSecurityStudyModal } from "@/components/empresa/OrderSecurityStudyModal";
import {
  ProfileSegment,
  SecurityRoleType,
  SecurityStudyOrderSelection,
  SecurityStudyType,
} from "@/types/database";
import {
  OFFICIAL_SECURITY_PROFILES,
  normalizeSecurityRole,
  formatSecurityRoleLabel,
  matchesOfficialSecurityProfile,
} from "@/lib/utils/shiftNormalizer";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  formatColombiaPhone,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";
import { createClient } from "@/lib/supabase/client";

export interface AvailableGuard {
  id: string;
  full_name: string;
  national_id: string | null;
  phone_whatsapp: string | null;
  city: string;
  locality: string;
  primary_role: SecurityRoleType;
  profile_segment?: ProfileSegment | null;
  education_level?: string | null;
  years_experience: number;
  has_military_booklet: boolean;
  has_own_motorcycle: boolean;
  has_vehicle?: boolean;
  motorcycle_cc?: number | null;
  days_remaining: number;
  course_name?: string | null;
  avatar_url?: string | null;
  resume_pdf_url: string | null;
  cedula_pdf_url?: string | null;
  diploma_pdf_url?: string | null;
  has_resume_pdf: boolean;
  has_cedula_pdf: boolean;
  has_diploma_pdf: boolean;
  available_immediately: boolean;
  documents?: unknown[];
}

interface CompanyB2BInfo {
  id: string;
  company_name: string;
  credits_security_studies: number;
  plan_name: string;
  plan_expires_at?: string | null;
  is_verified_company: boolean;
}

function evaluateCompanyB2BAccess(
  comp: {
    credits_security_studies?: number | null;
    plan_name?: string | null;
    plan_expires_at?: string | null;
  } | null
): boolean {
  if (!comp) return false;
  if ((comp.credits_security_studies ?? 0) > 0) return true;
  const normalizedPlan = (comp.plan_name || "").toLowerCase().trim();
  if (!normalizedPlan || normalizedPlan === "basico") return false;
  if (comp.plan_expires_at) {
    const expiresAtMs = new Date(comp.plan_expires_at).getTime();
    if (!Number.isNaN(expiresAtMs) && expiresAtMs < Date.now()) {
      return false;
    }
  }
  return true;
}

const CITY_FILTER_OPTIONS = [
  "Todas",
  "Bogotá D.C.",
  "Medellín",
  "Cali",
  "Barranquilla",
  "Santa Marta",
  "Cartagena",
  "Bucaramanga",
];

const ROLE_PILL_OPTIONS: { value: string; label: string }[] = [
  { value: "Todos", label: "Todos" },
  ...OFFICIAL_SECURITY_PROFILES.map((p) => ({
    value: p.label,
    label: p.label,
  })),
];

const COURSE_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: "todos", label: "Todos los cursos" },
  { value: "vigente", label: "Curso Vigente (>30 días)" },
  { value: "proximo", label: "Próximo a vencer (1-30 días)" },
  { value: "vencido", label: "Por validar / Vencido" },
];

function normalizeSearchStr(str?: string | null): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function getInitials(name: string): string {
  const parts = (name || "A").trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return parts[0].charAt(0).toUpperCase();
}

export default function RadarRelevosPage() {
  const [guards, setGuards] = useState<AvailableGuard[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<AvailableGuard | null>(null);
  const [candidateForStudy, setCandidateForStudy] = useState<AvailableGuard | null>(null);
  const [isPaywallModalOpen, setIsPaywallModalOpen] = useState(false);

  // Company B2B State
  const [company, setCompany] = useState<CompanyB2BInfo | null>(null);
  const [salesNumber, setSalesNumber] = useState<string>(DEFAULT_WHATSAPP_SALES_NUMBER);
  const [notificationToast, setNotificationToast] = useState<string | null>(null);

  // Operational Filter States
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCity, setSelectedCity] = useState("Todas");
  const [selectedRole, setSelectedRole] = useState("Todos");
  const [courseFilter, setCourseFilter] = useState("todos");
  const [onlyImmediate, setOnlyImmediate] = useState(false);
  const [onlyMotorcycle, setOnlyMotorcycle] = useState(false);
  const [onlyMilitaryBooklet, setOnlyMilitaryBooklet] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const showToast = (msg: string) => {
    setNotificationToast(msg);
    setTimeout(() => setNotificationToast(null), 4200);
  };

  useEffect(() => {
    async function loadCompanyAndGuards() {
      setIsLoading(true);
      const supabase = createClient();

      fetchOfficialWhatsAppSalesNumber(supabase)
        .then((officialPhone) => {
          if (officialPhone) setSalesNumber(officialPhone);
        })
        .catch(() => {});

      try {
        // 0. Consultar la fila de la empresa autenticada en public.companies y evaluar acceso B2B ANTES de consultar candidatos
        let resolvedCompany: CompanyB2BInfo | null = null;
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          let { data: comp, error: compErr } = await supabase
            .from("companies")
            .select(
              "id, company_name, credits_security_studies, plan_name, plan_expires_at, is_verified_company"
            )
            .eq("owner_id", user.id)
            .maybeSingle();

          if (compErr) {
            const fallbackCompRes = await supabase
              .from("companies")
              .select(
                "id, company_name, credits_security_studies, plan_name, is_verified_company"
              )
              .eq("owner_id", user.id)
              .maybeSingle();
            if (!fallbackCompRes.error && fallbackCompRes.data) {
              comp = { ...fallbackCompRes.data, plan_expires_at: null };
            }
          }

          if (!comp) {
            const { data: prof } = await supabase
              .from("profiles")
              .select("full_name, phone_whatsapp")
              .eq("id", user.id)
              .maybeSingle();

            const compName =
              user.user_metadata?.company_name ||
              prof?.full_name ||
              user.user_metadata?.full_name ||
              "Empresa de Seguridad";

            const { data: createdComp } = await supabase
              .from("companies")
              .insert({
                owner_id: user.id,
                company_name: compName,
                nit: user.user_metadata?.nit || `NIT-${user.id.slice(0, 8)}`,
                contact_person:
                  prof?.full_name ||
                  user.user_metadata?.full_name ||
                  "Contacto Principal",
                contact_phone:
                  prof?.phone_whatsapp ||
                  user.user_metadata?.phone ||
                  "3000000000",
                city: "Bogotá D.C.",
                is_verified_company: false,
                plan_name: "basico",
                credits_security_studies: 0,
              })
              .select(
                "id, company_name, credits_security_studies, plan_name, plan_expires_at, is_verified_company"
              )
              .maybeSingle();

            if (createdComp) comp = createdComp;
          }

          if (comp) {
            resolvedCompany = {
              id: comp.id,
              company_name: comp.company_name || "Empresa de Seguridad",
              credits_security_studies: Number(
                comp.credits_security_studies ?? 0
              ),
              plan_name: comp.plan_name || "basico",
              plan_expires_at: (comp as any).plan_expires_at ?? null,
              is_verified_company: Boolean(comp.is_verified_company),
            };
            setCompany(resolvedCompany);
          }
        }

        const resolvedHasB2BAccess = evaluateCompanyB2BAccess(resolvedCompany);

        // =========================================================================
        // RAMA 1 — SIN ACCESO B2B (PAYWALL ACTIVO):
        // CERO PII en red ni en DOM: no consultar profiles ni candidate_documents.
        // =========================================================================
        if (!resolvedHasB2BAccess) {
          let previewCandidates: any[] = [];
          const { data: previewData, error: previewErr } = await supabase
            .from("candidate_profiles")
            .select(
              "user_id, city, locality_neighborhood, primary_role, profile_segment, years_experience, is_verified, verification_status, available_immediately, has_own_motorcycle, has_own_vehicle, motorcycle_cc, has_military_booklet, education_level"
            )
            .eq("is_verified", true)
            .eq("verification_status", "aprobado")
            .order("updated_at", { ascending: false });

          if (!previewErr && Array.isArray(previewData)) {
            previewCandidates = previewData;
          } else {
            const { data: safeFallbackData } = await supabase
              .from("candidate_profiles")
              .select(
                "user_id, city, locality_neighborhood, primary_role, profile_segment, years_experience, is_verified, verification_status, available_immediately, has_own_motorcycle, motorcycle_cc, has_military_booklet"
              )
              .eq("is_verified", true)
              .eq("verification_status", "aprobado")
              .order("updated_at", { ascending: false });
            if (Array.isArray(safeFallbackData)) {
              previewCandidates = safeFallbackData;
            }
          }

          previewCandidates = previewCandidates.filter(
            (c: any) =>
              c?.is_verified === true && c?.verification_status === "aprobado"
          );

          if (previewCandidates.length > 0) {
            const userIds = previewCandidates
              .map((c: any) => c.user_id)
              .filter(Boolean);

            // Solo vigencia no sensible de cursos (sin URLs de certificados/documentos)
            const { data: coursesPreviewData } =
              userIds.length > 0
                ? await supabase
                    .from("candidate_courses")
                    .select("candidate_id, expiration_date, course_name")
                    .in("candidate_id", userIds)
                : { data: [] as any[] };

            const previewCourseMap = new Map<
              string,
              { daysRemaining: number; courseName: string | null }
            >();
            (coursesPreviewData || []).forEach((cs: any) => {
              let diffDays = 0;
              if (cs.expiration_date) {
                const diffMs =
                  new Date(cs.expiration_date).getTime() - Date.now();
                diffDays = Math.max(
                  0,
                  Math.ceil(diffMs / (1000 * 60 * 60 * 24))
                );
              }
              const existing = previewCourseMap.get(cs.candidate_id);
              if (!existing || diffDays > existing.daysRemaining) {
                previewCourseMap.set(cs.candidate_id, {
                  daysRemaining: diffDays,
                  courseName: cs.course_name || null,
                });
              }
            });

            const anonymizedGuards: AvailableGuard[] = previewCandidates.map(
              (c: any) => {
                const uid = c.user_id;
                const courseInfo = previewCourseMap.get(uid);
                const resolvedCity = c.city || "Bogotá D.C.";
                const resolvedLocality =
                  c.locality_neighborhood || resolvedCity;

                return {
                  id: uid,
                  full_name: "Candidato Verificado",
                  national_id: null,
                  phone_whatsapp: null,
                  city: resolvedCity,
                  locality: resolvedLocality,
                  primary_role: c.primary_role || "vigilante_fijo",
                  profile_segment:
                    c.profile_segment === "operativo" ||
                    c.profile_segment === "administrativo"
                      ? c.profile_segment
                      : null,
                  education_level: c.education_level || null,
                  years_experience: Number(c.years_experience ?? 0),
                  has_military_booklet: Boolean(c.has_military_booklet),
                  has_own_motorcycle: Boolean(c.has_own_motorcycle),
                  has_vehicle: Boolean(
                    c.has_own_vehicle || c.has_own_motorcycle
                  ),
                  motorcycle_cc: c.motorcycle_cc || null,
                  days_remaining: courseInfo?.daysRemaining ?? 0,
                  course_name: courseInfo?.courseName || null,
                  avatar_url: null,
                  resume_pdf_url: null,
                  cedula_pdf_url: null,
                  diploma_pdf_url: null,
                  has_resume_pdf: false,
                  has_cedula_pdf: false,
                  has_diploma_pdf: false,
                  available_immediately:
                    c.available_immediately !== undefined
                      ? Boolean(c.available_immediately)
                      : true,
                  documents: [],
                };
              }
            );

            setGuards(anonymizedGuards);
          } else {
            setGuards([]);
          }
          return;
        }

        // =========================================================================
        // RAMA 2 — CON ACCESO B2B VIGENTE: comportamiento completo habitual
        // =========================================================================
        // 1. Consulta resiliente sobre public.candidate_profiles filtrando estrictamente personal verificado y aprobado (Fase B)
        let rawCandidates: any[] = [];
        const { data, error } = await supabase
          .from("candidate_profiles")
          .select("*, profiles(*)")
          .eq("is_verified", true)
          .eq("verification_status", "aprobado")
          .order("updated_at", { ascending: false });

        if (!error && Array.isArray(data) && data.length > 0) {
          rawCandidates = data;
        } else {
          const { data: directCandidates } = await supabase
            .from("candidate_profiles")
            .select("*")
            .eq("is_verified", true)
            .eq("verification_status", "aprobado")
            .order("updated_at", { ascending: false });
          if (Array.isArray(directCandidates)) {
            rawCandidates = directCandidates;
          }
        }

        // Doble garantía en cliente: solo personal aprobado oficialmente
        rawCandidates = rawCandidates.filter(
          (c: any) =>
            c?.is_verified === true && c?.verification_status === "aprobado"
        );

        if (rawCandidates.length > 0) {
          const userIds = rawCandidates
            .map((c: any) => c.user_id || c.id)
            .filter(Boolean);

          // 2. Consulta resiliente sobre public.profiles
          const { data: rawProfiles } =
            userIds.length > 0
              ? await supabase
                  .from("profiles")
                  .select("*")
                  .in("id", userIds)
              : { data: [] as any[] };
          const profMap = new Map((rawProfiles || []).map((p: any) => [p.id, p]));

          // 3. Consulta resiliente sobre public.candidate_courses
          const { data: coursesData } =
            userIds.length > 0
              ? await supabase
                  .from("candidate_courses")
                  .select("*")
                  .in("candidate_id", userIds)
              : { data: [] as any[] };

          const courseMap = new Map<
            string,
            { daysRemaining: number; courseName: string | null; certificateUrl: string | null }
          >();
          (coursesData || []).forEach((cs: any) => {
            let diffDays = 0;
            if (cs.expiration_date) {
              const diffMs = new Date(cs.expiration_date).getTime() - Date.now();
              diffDays = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
            }
            const existing = courseMap.get(cs.candidate_id);
            if (!existing || diffDays > existing.daysRemaining) {
              courseMap.set(cs.candidate_id, {
                daysRemaining: diffDays,
                courseName: cs.course_name || null,
                certificateUrl: cs.certificate_file_url || cs.diploma_pdf_url || null,
              });
            }
          });

          // 4. Consulta resiliente sobre public.candidate_documents
          const { data: docsData } =
            userIds.length > 0
              ? await supabase
                  .from("candidate_documents")
                  .select("*")
                  .in("candidate_id", userIds)
              : { data: [] as any[] };

          const docsByCandidate = new Map<
            string,
            { resumeUrl: string | null; cedulaUrl: string | null; diplomaUrl: string | null }
          >();

          (docsData || []).forEach((doc: any) => {
            const cid = doc.candidate_id;
            if (!cid) return;
            const current = docsByCandidate.get(cid) || {
              resumeUrl: null,
              cedulaUrl: null,
              diplomaUrl: null,
            };
            const rawType = String(doc.doc_type || doc.document_type || "").toLowerCase();
            const fileUrl = doc.file_url || null;

            if (
              fileUrl &&
              (rawType.includes("hoja_de_vida") ||
                rawType.includes("resume") ||
                rawType.includes("cv"))
            ) {
              current.resumeUrl = fileUrl;
            } else if (
              fileUrl &&
              (rawType.includes("cedula") ||
                rawType.includes("id_card") ||
                rawType.includes("identidad"))
            ) {
              current.cedulaUrl = fileUrl;
            } else if (
              fileUrl &&
              (rawType.includes("diploma") ||
                rawType.includes("curso") ||
                rawType.includes("certificado"))
            ) {
              current.diplomaUrl = fileUrl;
            }

            docsByCandidate.set(cid, current);
          });

          const mappedGuards: AvailableGuard[] = rawCandidates
            .filter((c: any) => {
              const uid = c.user_id || c.id;
              const p = profMap.get(uid) || c.profiles;
              return p?.role === "candidate" || !p?.role;
            })
            .map((c: any) => {
              const uid = c.user_id || c.id;
              const p = profMap.get(uid) || c.profiles;
              const courseInfo = courseMap.get(uid);
              const docInfo = docsByCandidate.get(uid);

              const resolvedResumeUrl =
                c.resume_pdf_url || docInfo?.resumeUrl || "";
              const resolvedCedulaUrl = docInfo?.cedulaUrl || null;
              const resolvedDiplomaUrl =
                courseInfo?.certificateUrl || docInfo?.diplomaUrl || null;

              const resolvedCity = c.city || p?.city || "Bogotá D.C.";
              const resolvedLocality =
                c.locality_neighborhood || c.locality || resolvedCity;

              // Verificar libreta militar en columna booleana o en work_experience_json
              let hasBooklet = Boolean(c.has_military_booklet);
              if (!hasBooklet && c.work_experience_json) {
                const bookletStr = String(
                  (c.work_experience_json as any)?.uniform_sizes?.booklet || ""
                ).toLowerCase();
                if (bookletStr.includes("primera") || bookletStr.includes("segunda")) {
                  hasBooklet = true;
                }
              }

              return {
                id: uid,
                full_name: p?.full_name || c.full_name || "Aspirante Operativo",
                national_id: c.national_id || "En verificación",
                phone_whatsapp: p?.phone_whatsapp || "",
                city: resolvedCity,
                locality: resolvedLocality,
                primary_role: c.primary_role || "vigilante_fijo",
                profile_segment:
                  c.profile_segment === "operativo" ||
                  c.profile_segment === "administrativo"
                    ? c.profile_segment
                    : null,
                education_level: c.education_level || null,
                years_experience: Number(c.years_experience ?? 0),
                has_military_booklet: hasBooklet,
                has_own_motorcycle: Boolean(c.has_own_motorcycle),
                has_vehicle: Boolean(c.has_own_vehicle || c.has_own_motorcycle),
                motorcycle_cc: c.motorcycle_cc || null,
                days_remaining: courseInfo?.daysRemaining ?? 0,
                course_name: courseInfo?.courseName || null,
                avatar_url: p?.avatar_url || c.avatar_url || null,
                resume_pdf_url: resolvedResumeUrl,
                cedula_pdf_url: resolvedCedulaUrl,
                diploma_pdf_url: resolvedDiplomaUrl,
                has_resume_pdf: Boolean(resolvedResumeUrl && resolvedResumeUrl.trim().length > 0),
                has_cedula_pdf: Boolean(resolvedCedulaUrl && resolvedCedulaUrl.trim().length > 0),
                has_diploma_pdf: Boolean(resolvedDiplomaUrl && resolvedDiplomaUrl.trim().length > 0),
                available_immediately:
                  c.available_immediately !== undefined ? Boolean(c.available_immediately) : true,
              };
            });

          setGuards(mappedGuards);
        } else {
          setGuards([]);
        }
      } catch (err) {
        console.error("Error loading available guards:", err);
        setGuards([]);
      } finally {
        setIsLoading(false);
      }
    }

    loadCompanyAndGuards();
  }, []);

  // Candado Comercial B2B Modo Computrabajo (verifica créditos o plan activo no vencido)
  const hasB2BAccess = evaluateCompanyB2BAccess(company);

  // Filtros Operativos en Vivo al 100%
  const filtered = guards.filter((g) => {
    // 1. Búsqueda de texto normalizada (sin tildes) en nombre, localidad, ciudad y cargo
    const q = normalizeSearchStr(searchTerm);
    const matchSearch =
      !q ||
      normalizeSearchStr(g.full_name).includes(q) ||
      normalizeSearchStr(g.locality).includes(q) ||
      normalizeSearchStr(g.city).includes(q) ||
      normalizeSearchStr(formatSecurityRoleLabel(g.primary_role)).includes(q);

    // 2. Filtro por Ciudad
    const targetCity = normalizeSearchStr(selectedCity);
    const guardCity = normalizeSearchStr(g.city);
    const guardLocality = normalizeSearchStr(g.locality);
    const matchCity =
      selectedCity === "Todas" ||
      guardCity.includes(targetCity.replace(" d.c.", "")) ||
      targetCity.includes(guardCity) ||
      guardLocality.includes(targetCity.replace(" d.c.", ""));

    // 3. Filtro por Cargo / Especialidad (13 Perfiles Oficiales + Retrocompatibilidad)
    const matchRole =
      selectedRole === "Todos" ||
      matchesOfficialSecurityProfile(selectedRole, g.primary_role);

    // 4. Filtro por Vigencia de Curso SuperVigilancia
    let matchCourse = true;
    if (courseFilter === "vigente") {
      matchCourse = g.days_remaining > 30;
    } else if (courseFilter === "proximo") {
      matchCourse = g.days_remaining >= 1 && g.days_remaining <= 30;
    } else if (courseFilter === "vencido") {
      matchCourse = g.days_remaining <= 0;
    }

    // 5. Toggles Operativos (Disponibilidad, Moto y Libreta Militar)
    const matchImmediate = !onlyImmediate || g.available_immediately;
    const matchMoto = !onlyMotorcycle || g.has_own_motorcycle;
    const matchBooklet = !onlyMilitaryBooklet || g.has_military_booklet;

    return (
      matchSearch &&
      matchCity &&
      matchRole &&
      matchCourse &&
      matchImmediate &&
      matchMoto &&
      matchBooklet
    );
  });

  // Acciones de los 3 botones con Candado B2B
  const handleActionViewResume = (guard: AvailableGuard) => {
    if (!hasB2BAccess) {
      setIsPaywallModalOpen(true);
      return;
    }
    setSelectedCandidate(guard);
  };

  const handleActionOpenWhatsapp = (guard: AvailableGuard, url: string) => {
    if (!hasB2BAccess) {
      setIsPaywallModalOpen(true);
      return;
    }
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const handleOpenStudyModal = (guard: AvailableGuard) => {
    if (!hasB2BAccess) {
      setIsPaywallModalOpen(true);
      return;
    }
    setCandidateForStudy(guard);
  };

  useEffect(() => {
    if (!isPaywallModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsPaywallModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPaywallModalOpen]);

  // Confirmar orden de estudio de seguridad / poligrafía mediante RPC atómica en Supabase
  const handleConfirmStudyOrder = async (
    orderPayload: SecurityStudyOrderSelection
  ) => {
    if (!candidateForStudy) {
      throw new Error("No se encontró el candidato seleccionado.");
    }
    const availableCredits = company?.credits_security_studies ?? 0;
    if (availableCredits <= 0) {
      throw new Error(
        "No tienes créditos disponibles. Recarga créditos para solicitar estudios de confiabilidad."
      );
    }

    const supabase = createClient();
    const activeCompanyId = company?.id;
    if (!activeCompanyId) {
      throw new Error("No se pudo identificar el registro de tu empresa.");
    }

    const studyType: SecurityStudyType =
      orderPayload?.study_type || "combo_integral_poligrafo_visita";

    const { data: rpcRawData, error: rpcError } = await supabase.rpc(
      "create_security_study_order",
      {
        p_company_id: activeCompanyId,
        p_study_type: studyType,
        p_candidate_id: candidateForStudy.id,
        p_application_id: null,
        p_is_external: false,
        p_evaluated_name: candidateForStudy.full_name || null,
        p_evaluated_national_id:
          candidateForStudy.national_id &&
          candidateForStudy.national_id !== "En verificación"
            ? candidateForStudy.national_id
            : null,
        p_evaluated_phone: candidateForStudy.phone_whatsapp || null,
        p_evaluated_city: candidateForStudy.city || null,
        p_notes:
          orderPayload?.notes?.trim() ||
          "Radicado desde Directorio de Personal Verificado y Radar de Relevos.",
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
        "";
      console.error(
        "Error creating security_study_order via RPC:",
        rpcError || rpcResult
      );
      if (/insuficien|cr[eé]dito|saldo|credit/i.test(rawErrMsg)) {
        setCompany((prev) =>
          prev ? { ...prev, credits_security_studies: 0 } : prev
        );
      }
      throw new Error(
        rawErrMsg ||
          "No fue posible radicar la solicitud de estudio en este momento. Intenta nuevamente."
      );
    }

    let nextCredits: number | null = null;
    if (rpcResult && typeof rpcResult === "object") {
      const candidates = [
        rpcResult.credits_security_studies,
        rpcResult.remaining_credits,
        rpcResult.credits_remaining,
        rpcResult.new_balance,
        rpcResult.balances?.credits_security_studies,
        rpcResult.company?.credits_security_studies,
      ];
      for (const val of candidates) {
        if (typeof val === "number" && Number.isFinite(val)) {
          nextCredits = val;
          break;
        }
      }
    }

    if (nextCredits === null) {
      const { data: refreshedComp } = await supabase
        .from("companies")
        .select("credits_security_studies")
        .eq("id", activeCompanyId)
        .maybeSingle();
      nextCredits =
        refreshedComp &&
        typeof refreshedComp.credits_security_studies === "number"
          ? refreshedComp.credits_security_studies
          : Math.max(availableCredits - 1, 0);
    }

    setCompany((prev) =>
      prev ? { ...prev, credits_security_studies: nextCredits as number } : prev
    );

    if (typeof window !== "undefined") {
      localStorage.setItem("fv_company_credits", String(nextCredits));
      window.dispatchEvent(
        new CustomEvent("fv:company-credits-updated", {
          detail: { credits_security_studies: nextCredits },
        })
      );
    }

    showToast(
      `Orden radicada con éxito para ${candidateForStudy.full_name}. Créditos restantes: ${nextCredits}.`
    );
  };

  const resetAllFilters = () => {
    setSearchTerm("");
    setSelectedCity("Todas");
    setSelectedRole("Todos");
    setCourseFilter("todos");
    setOnlyImmediate(false);
    setOnlyMotorcycle(false);
    setOnlyMilitaryBooklet(false);
  };

  const activeSecondaryFiltersCount =
    (selectedCity !== "Todas" ? 1 : 0) +
    (selectedRole !== "Todos" ? 1 : 0) +
    (courseFilter !== "todos" ? 1 : 0) +
    (onlyImmediate ? 1 : 0) +
    (onlyMotorcycle ? 1 : 0) +
    (onlyMilitaryBooklet ? 1 : 0);

  const whatsappSalesLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName: company?.company_name || "Empresa de Seguridad",
    packageType: "Activación de Plan B2B y Paquete de Créditos",
  });

  return (
    <div className="space-y-5">
      {/* Toast Flotante de Confirmación */}
      {notificationToast && (
        <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 sm:max-w-md bg-[#0B3B70] text-white px-5 py-3.5 rounded-2xl shadow-xl border border-[#005DA4] flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" strokeWidth={1.75} />
          <span className="text-xs font-semibold leading-snug">{notificationToast}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            Directorio de Personal Verificado & Radar de Relevos
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Base de datos de guardas, escoltas, supervisores y operadores CCTV con credencial SuperVigilancia y soportes auditados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!hasB2BAccess ? (
            <button
              type="button"
              onClick={() => setIsPaywallModalOpen(true)}
              className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-amber-700" strokeWidth={1.75} />
              <span>Modo Exploración (Activar Plan)</span>
            </button>
          ) : (
            <span className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5] inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              <span>
                Acceso B2B · <strong>{company?.credits_security_studies ?? 0}</strong> créditos
              </span>
            </span>
          )}

          <span className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
            {filtered.length} {filtered.length === 1 ? "candidato listo" : "candidatos listos"}
          </span>
        </div>
      </div>

      {/* PANEL DE FILTROS OPERATIVOS EN VIVO */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-sm space-y-3.5">
        {/* Fila 1: Buscador + botón Filtros (móvil < md) + Selectores inline (md+) */}
        <div className="flex items-center gap-2 md:grid md:grid-cols-12 md:gap-3">
          <div className="relative flex-1 md:col-span-5">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" strokeWidth={1.75} />
            <input
              type="text"
              placeholder="Buscar por nombre, ciudad, barrio o cargo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-11 bg-white border border-slate-300 rounded-full pl-10 pr-4 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 shadow-sm transition-all"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMobileFilters((prev) => !prev)}
            aria-expanded={showMobileFilters}
            className="md:hidden h-11 px-3.5 rounded-full bg-white border border-slate-300 text-xs font-semibold text-[#0B3B70] inline-flex items-center gap-1.5 shrink-0 hover:border-[#005DA4] transition-colors shadow-sm cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
            <span>Filtros</span>
            {activeSecondaryFiltersCount > 0 && (
              <span className="text-[10px] font-bold bg-[#EAF3FA] text-[#005DA4] px-1.5 py-0.5 rounded-full tabular-nums">
                {activeSecondaryFiltersCount}
              </span>
            )}
            {showMobileFilters ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
            )}
          </button>

          <div className="hidden md:block md:col-span-3">
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#005DA4] absolute left-3.5 top-3.5 pointer-events-none" strokeWidth={1.75} />
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                aria-label="Filtrar por ciudad"
                className="w-full h-11 bg-white border border-slate-300 rounded-full pl-10 pr-4 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 cursor-pointer transition-all"
              >
                {CITY_FILTER_OPTIONS.map((cityOpt) => (
                  <option key={cityOpt} value={cityOpt}>
                    {cityOpt === "Todas" ? "Todas las ciudades" : cityOpt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="hidden md:block md:col-span-4">
            <div className="relative">
              <Award className="w-4 h-4 text-[#005DA4] absolute left-3.5 top-3.5 pointer-events-none" strokeWidth={1.75} />
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                aria-label="Filtrar por vigencia de curso SuperVigilancia"
                className="w-full h-11 bg-white border border-slate-300 rounded-full pl-10 pr-4 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 cursor-pointer transition-all"
              >
                {COURSE_FILTER_OPTIONS.map((cOpt) => (
                  <option key={cOpt.value} value={cOpt.value}>
                    {cOpt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Filtros secundarios: colapsados por defecto en móvil (< md), siempre visibles en md+ */}
        <div
          className={`${
            showMobileFilters ? "block" : "hidden"
          } md:block space-y-3.5 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100`}
        >
          {/* Selectores Ciudad y Curso solo en móvil cuando se expande el acordeón */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#005DA4] absolute left-3.5 top-3 pointer-events-none" strokeWidth={1.75} />
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                aria-label="Filtrar por ciudad móvil"
                className="w-full h-10 bg-white border border-slate-300 rounded-full pl-10 pr-4 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#005DA4]"
              >
                {CITY_FILTER_OPTIONS.map((cityOpt) => (
                  <option key={cityOpt} value={cityOpt}>
                    {cityOpt === "Todas" ? "Todas las ciudades" : cityOpt}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Award className="w-4 h-4 text-[#005DA4] absolute left-3.5 top-3 pointer-events-none" strokeWidth={1.75} />
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                aria-label="Filtrar por vigencia de curso móvil"
                className="w-full h-10 bg-white border border-slate-300 rounded-full pl-10 pr-4 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#005DA4]"
              >
                {COURSE_FILTER_OPTIONS.map((cOpt) => (
                  <option key={cOpt.value} value={cOpt.value}>
                    {cOpt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Fila 2: Píldoras rápidas de Ciudad */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
              Sede:
            </span>
            {CITY_FILTER_OPTIONS.map((cityOpt) => (
              <button
                key={cityOpt}
                type="button"
                onClick={() => setSelectedCity(cityOpt)}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all ${
                  selectedCity === cityOpt
                    ? "bg-[#005DA4] text-white border-[#005DA4] shadow-sm"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:border-[#005DA4] hover:bg-[#EAF3FA]/40"
                }`}
              >
                {cityOpt}
              </button>
            ))}
          </div>

          {/* Fila 3: Píldoras completas de Cargo / Especialidad */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
              Especialidad:
            </span>
            {ROLE_PILL_OPTIONS.map((roleOpt) => (
              <button
                key={roleOpt.value}
                type="button"
                onClick={() => setSelectedRole(roleOpt.value)}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all ${
                  selectedRole === roleOpt.value
                    ? "bg-[#0B3B70] text-white border-[#0B3B70] shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-[#005DA4] hover:bg-[#EAF3FA]/30"
                }`}
              >
                {roleOpt.label}
              </button>
            ))}
          </div>

          {/* Fila 4: Toggles Operativos (Relevos Urgentes, Moto, Libreta Militar) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyImmediate(!onlyImmediate)}
                className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-all ${
                  onlyImmediate
                    ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-amber-400"
                }`}
              >
                <Clock
                  className={`w-4 h-4 ${
                    onlyImmediate ? "text-white" : "text-amber-600"
                  }`}
                  strokeWidth={1.75}
                />
                Solo Relevos Urgentes
              </button>

              <button
                type="button"
                onClick={() => setOnlyMotorcycle(!onlyMotorcycle)}
                className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-all ${
                  onlyMotorcycle
                    ? "bg-[#0B3B70] text-white border-[#0B3B70] shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-[#005DA4]"
                }`}
              >
                <Bike className="w-4 h-4" strokeWidth={1.75} />
                Solo con Moto
              </button>

              <button
                type="button"
                onClick={() => setOnlyMilitaryBooklet(!onlyMilitaryBooklet)}
                className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-all ${
                  onlyMilitaryBooklet
                    ? "bg-[#0B3B70] text-white border-[#0B3B70] shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-[#005DA4]"
                }`}
              >
                <Shield className="w-4 h-4" strokeWidth={1.75} />
                Solo con Libreta Militar
              </button>
            </div>

            {(searchTerm || activeSecondaryFiltersCount > 0) && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-semibold text-[#005DA4] hover:underline px-2 py-1"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* GRID DE TARJETAS DE PERSONAL VERIFICADO */}
      {isLoading ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-8 h-8 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-slate-600">
            Sincronizando directorio de personal verificado y soportes documentales...
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-12 text-center shadow-sm space-y-3">
          <Users className="w-10 h-10 mx-auto text-slate-300" strokeWidth={1.75} />
          <h3 className="text-base font-bold tracking-tight text-slate-900">
            No se encontraron perfiles operativos con estos filtros
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Prueba restableciendo los filtros de ciudad, especialidad o vigencia de curso para visualizar más candidatos disponibles.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold h-9 px-5 inline-flex items-center gap-1.5 transition-colors"
          >
            Restablecer todos los filtros
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((guard) => {
            const formattedPhone = hasB2BAccess
              ? formatColombiaPhone(guard.phone_whatsapp || "")
              : "";

            const roleLabel = formatSecurityRoleLabel(guard.primary_role);
            const directWhatsappLink =
              hasB2BAccess && formattedPhone
                ? `https://wa.me/${formattedPhone}?text=Hola%20${encodeURIComponent(
                    guard.full_name
                  )},%20te%20escribimos%20a%20través%20de%20FuerzaVerificada.%20Vimos%20tu%20perfil%20operativo%20de%20${encodeURIComponent(
                    roleLabel
                  )}%20y%20nos%20gustaría%20validar%20tu%20disponibilidad%20para%20un%20puesto.`
                : "";

            // Badge 1: Estado de verificación / vigencia curso SuperVigilancia
            let courseBadgeClass =
              "bg-slate-100 text-slate-700 border-slate-200";
            let courseBadgeText = "Curso por validar";
            let courseState: "vigente" | "proximo" | "pendiente" = "pendiente";
            if (guard.days_remaining > 30) {
              courseBadgeClass =
                "bg-emerald-50 text-emerald-700 border-emerald-200";
              courseBadgeText = `Curso Vigente · ${guard.days_remaining}d`;
              courseState = "vigente";
            } else if (guard.days_remaining >= 1 && guard.days_remaining <= 30) {
              courseBadgeClass =
                "bg-amber-50 text-amber-700 border-amber-200";
              courseBadgeText = `Vence en ${guard.days_remaining}d`;
              courseState = "proximo";
            }

            // Metadatos planos secundarios separados por ·
            const locationText =
              guard.locality &&
              normalizeSearchStr(guard.locality) !== normalizeSearchStr(guard.city)
                ? `${guard.city} (${guard.locality})`
                : guard.city;

            const secondaryMetadataItems = [
              `${guard.years_experience || 0} años exp.`,
              locationText,
              guard.has_own_motorcycle
                ? `Moto ${guard.motorcycle_cc || 150}cc`
                : "Sin moto",
              guard.has_military_booklet
                ? "Libreta al día"
                : "Libreta por validar",
              guard.available_immediately ? "Turno inmediato" : "Turno fijo",
            ];

            return (
              <div
                key={guard.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm hover:border-[#005DA4] transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3.5">
                  {/* Cabecera: Foto Real o Iniciales + Nombre (anonimizado si paywall activo) + Cargo */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    {hasB2BAccess && guard.avatar_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={guard.avatar_url}
                        alt={guard.full_name}
                        className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[#0B3B70] text-white font-bold flex items-center justify-center text-sm shrink-0 shadow-sm">
                        {hasB2BAccess ? getInitials(guard.full_name) : "CV"}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold tracking-tight text-slate-900 leading-snug truncate">
                        {hasB2BAccess
                          ? guard.full_name
                          : `Candidato Verificado · ${guard.city}`}
                      </h3>
                      <div className="text-xs font-semibold text-[#005DA4] mt-0.5 truncate">
                        {roleLabel}
                      </div>

                      {/* Máximo 2 badges semánticos: (1) Verificación curso + (2) Atributo principal */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${courseBadgeClass}`}
                        >
                          {courseState === "vigente" ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          ) : courseState === "proximo" ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          )}
                          <span>{courseBadgeText}</span>
                        </span>

                        {guard.available_immediately ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-[#EAF3FA] text-[#0B3B70] border-[#D5E6F5]">
                            <Clock className="w-3.5 h-3.5 shrink-0 text-[#005DA4]" strokeWidth={1.75} />
                            <span>Relevo Inmediato</span>
                          </span>
                        ) : guard.has_own_motorcycle ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-[#EAF3FA] text-[#0B3B70] border-[#D5E6F5]">
                            <Bike className="w-3.5 h-3.5 shrink-0 text-[#005DA4]" strokeWidth={1.75} />
                            <span>Moto {guard.motorcycle_cc || 150}cc</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-[#EAF3FA] text-[#0B3B70] border-[#D5E6F5]">
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#005DA4]" strokeWidth={1.75} />
                            <span>Verificado</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Metadatos secundarios planos separados por · */}
                  <div className="text-xs text-slate-600 leading-relaxed pt-3 border-t border-slate-100">
                    {secondaryMetadataItems.join(" · ")}
                  </div>

                  {/* Contacto y estado documental en texto plano limpio */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-600 pt-2.5 border-t border-slate-100">
                    {hasB2BAccess ? (
                      <>
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                          +57 {guard.phone_whatsapp || "Registrado"}
                        </span>

                        <span className="text-slate-300">·</span>

                        <span className="inline-flex items-center gap-1">
                          {guard.has_resume_pdf ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                          )}
                          <span>{guard.has_resume_pdf ? "HV PDF" : "HV pendiente"}</span>
                        </span>

                        <span className="text-slate-300">·</span>

                        <span className="inline-flex items-center gap-1">
                          {guard.has_cedula_pdf ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                          )}
                          <span>Cédula</span>
                        </span>

                        <span className="text-slate-300">·</span>

                        <span className="inline-flex items-center gap-1">
                          {guard.has_diploma_pdf ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                          )}
                          <span>Diploma</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsPaywallModalOpen(true)}
                          className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-[#005DA4] transition-colors cursor-pointer"
                          title="Desbloquear contacto y expediente con Plan B2B o Créditos"
                        >
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                          <span>Datos de contacto y soportes protegidos</span>
                        </button>

                        <span className="text-slate-300">·</span>

                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                          <span>Expediente auditado</span>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* LOS 3 BOTONES DE ACCIÓN EN 1 CLIC (Con Candado B2B si hasB2BAccess === false) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  {/* Botón A: Ver Hoja de Vida */}
                  <button
                    type="button"
                    onClick={() => handleActionViewResume(guard)}
                    className="rounded-full bg-[#EAF3FA] hover:bg-[#D5E6F5] text-[#0B3B70] border border-[#D5E6F5] text-xs h-9 px-3 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                  >
                    {!hasB2BAccess ? (
                      <Lock className="w-4 h-4 text-[#0B3B70] shrink-0" strokeWidth={1.75} />
                    ) : (
                      <FileText className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                    )}
                    <span className="truncate">Ver Hoja de Vida</span>
                  </button>

                  {/* Botón B: WhatsApp Inmediato */}
                  <button
                    type="button"
                    onClick={() => handleActionOpenWhatsapp(guard, directWhatsappLink)}
                    className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 px-3 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                  >
                    {!hasB2BAccess ? (
                      <Lock className="w-4 h-4 text-white shrink-0" strokeWidth={1.75} />
                    ) : (
                      <MessageCircle className="w-4 h-4 text-white shrink-0" strokeWidth={1.75} />
                    )}
                    <span className="truncate">WhatsApp Inmediato</span>
                  </button>

                  {/* Botón C: Solicitar Poligrafía / Estudio */}
                  <button
                    type="button"
                    onClick={() => handleOpenStudyModal(guard)}
                    className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-9 px-3 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                  >
                    {!hasB2BAccess ? (
                      <Lock className="w-4 h-4 text-white shrink-0" strokeWidth={1.75} />
                    ) : (
                      <Shield className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.75} />
                    )}
                    <span className="truncate">Solicitar Poligrafía</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DRAWER DE EXPEDIENTE Y HOJA DE VIDA PDF */}
      <ResumeDrawerModal
        isOpen={Boolean(selectedCandidate && hasB2BAccess)}
        onClose={() => setSelectedCandidate(null)}
        candidate={
          selectedCandidate && hasB2BAccess
            ? {
                ...selectedCandidate,
                national_id: selectedCandidate.national_id || "En verificación",
                phone_whatsapp: selectedCandidate.phone_whatsapp || "",
              }
            : null
        }
        onOpenStudyModal={() => {
          if (selectedCandidate) {
            handleOpenStudyModal(selectedCandidate);
          }
        }}
      />

      {/* MODAL DE ORDEN DE ESTUDIO DE SEGURIDAD & POLIGRAFÍA */}
      <OrderSecurityStudyModal
        isOpen={Boolean(candidateForStudy && hasB2BAccess)}
        onClose={() => setCandidateForStudy(null)}
        candidateName={candidateForStudy?.full_name || ""}
        candidateNationalId={candidateForStudy?.national_id || ""}
        candidateRole={
          candidateForStudy
            ? formatSecurityRoleLabel(candidateForStudy.primary_role)
            : ""
        }
        availableCredits={company?.credits_security_studies ?? 0}
        contextBadge="Personal Verificado"
        onConfirmOrder={handleConfirmStudyOrder}
      />

      {/* MODAL COMERCIAL B2B (PAYWALL POR CRÉDITOS O PLAN) */}
      {isPaywallModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Desbloquear directorio de personal verificado"
          onClick={() => setIsPaywallModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200/90 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl p-6 sm:p-7 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center shrink-0">
                  <Lock className="w-6 h-6 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                  Desbloquea el Directorio de Personal Verificado
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPaywallModalOpen(false)}
                aria-label="Cerrar modal de desbloqueo B2B"
                className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#F2F5F8] border border-slate-200/90 text-xs text-slate-700 leading-relaxed space-y-2">
              <p className="font-semibold text-slate-900 flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>
                  Desbloquea el contacto directo y Hojas de Vida verificadas. Necesitas créditos disponibles o un Plan Corporativo B2B activo para ver el teléfono/WhatsApp, descargar soportes en PDF y solicitar estudios de poligrafía.
                </span>
              </p>
              <ul className="space-y-1.5 pt-1 text-slate-600">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
                  <span>Contacto inmediato por WhatsApp y celular para cubrir relevos en minutos.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
                  <span>Descarga directa de Hoja de Vida, Cédula y Diploma SuperVigilancia en PDF.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
                  <span>Activación en 1 clic de estudios de poligrafía y visita domiciliaria.</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-1">
              <Link
                href="/precios-empresas"
                onClick={() => setIsPaywallModalOpen(false)}
                className="w-full sm:w-auto flex-1 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-bold h-11 px-6 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <span>Ver Planes y Recargar Créditos</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>

              <a
                href={whatsappSalesLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold h-11 px-5 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>Hablar con Ventas</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
