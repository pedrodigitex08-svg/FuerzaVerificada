"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ExternalLink,
  FileText,
  CreditCard,
  Award,
  Mail,
  Phone,
  MapPin,
  MessageCircle,
  GraduationCap,
  Calendar,
  AlertTriangle,
  RefreshCw,
  Scale,
  Search,
  Copy,
  Check,
  X,
  FolderOpen,
  Briefcase,
  UserCheck,
  Upload,
  FileCheck2,
  Save,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatSecurityRoleLabel,
  inferProfileSegment,
} from "@/lib/utils/roleNormalizer";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import { findDepartmentByCity } from "@/lib/constants/colombiaSecurityCatalog";
import { NotificationBell } from "@/components/public/NotificationBell";
import type { ProfileSegment } from "@/types/database";

type VerificationStatusKey = "pendiente" | "aprobado" | "rechazado";
type TabFilterKey = "pendiente" | "aprobado" | "rechazado";
type SegmentFilterKey = "todos" | "operativo" | "administrativo";
type PartialReliabilityVerdict = "favorable" | "no_favorable";

interface PartialReliabilityReportRecord {
  id: string;
  candidate_id: string;
  verdict: PartialReliabilityVerdict;
  executive_summary: string | null;
  report_pdf_url: string;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

interface SecurityCourseEntry {
  id?: string;
  courseName: string;
  academyName: string;
  completionDate?: string;
  hasSimetric: boolean;
  simetricNumber?: string;
  certificateUrl?: string | null;
}

interface DiplomaEntry {
  id?: string;
  name: string;
  url: string;
}

interface ExtraDocumentEntry {
  id: string;
  docType: string;
  label: string;
  url: string;
  uploadedAt?: string | null;
}

interface CandidateAuditRecord {
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string | null;
  created_at: string | null;
  updated_at: string | null;
  national_id: string;
  department: string;
  city: string;
  locality: string;
  profile_segment: ProfileSegment;
  primary_role: string;
  selected_roles: string[];
  years_experience: number;
  education_level: string;
  has_military_booklet: boolean;
  has_simetric_course: boolean;
  simetric_course_number: string;
  security_courses: SecurityCourseEntry[];
  has_legacy_courses: boolean;
  // Bóveda documental
  document_cedula_url: string | null;
  document_cv_url: string | null;
  document_libreta_url: string | null;
  diplomas: DiplomaEntry[];
  extra_documents: ExtraDocumentEntry[];
  supports_count: number;
  // Estado de verificación
  is_verified: boolean;
  verification_status: VerificationStatusKey;
  verification_notes: string | null;
  verified_at: string | null;
  verified_by: string | null;
}

const OFFICIAL_BACKGROUND_PORTALS = [
  {
    name: "Policía Nacional",
    url: "https://antecedentes.policia.gov.co:7005/WebJudicial/",
  },
  {
    name: "Procuraduría",
    url: "https://www.procuraduria.gov.co/Pages/Consulta-de-Antecedentes.aspx",
  },
  {
    name: "Contraloría",
    url: "https://www.contraloria.gov.co/web/guest/persona-natural",
  },
  {
    name: "RNMC (Medidas Correctivas)",
    url: "https://srvcnpc.policia.gov.co/PSC/frm_cnp_consulta.aspx",
  },
  {
    name: "SuperVigilancia / SIMETRIC",
    url: "https://www.supervigilancia.gov.co/",
  },
];

const QUICK_REJECTION_REASONS = [
  "Cédula ilegible o incompleta, por favor volver a subir",
  "Falta certificado de curso de seguridad SIMETRIC vigente",
  "No supera validación de antecedentes oficiales",
  "Hoja de vida incompleta o sin soportes legibles",
];

function cleanColombianPhone(rawPhone?: string | null): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("57") && digits.length > 10) return digits.slice(2);
  return digits;
}

function formatDateEs(isoDate?: string | null): string {
  if (!isoDate) return "Sin fecha";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function normalizeStr(val?: string | null): string {
  if (!val) return "";
  return val
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function formatDocTypeLabel(docType?: string | null): string {
  const clean = String(docType || "").trim();
  if (!clean) return "Documento adjunto";
  return clean
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function AdminVerificacionPage() {
  const [candidates, setCandidates] = useState<CandidateAuditRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentAdminId, setCurrentAdminId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabFilterKey>("pendiente");
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilterKey>("todos");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);
  const [processingUserId, setProcessingUserId] = useState<string | null>(null);

  // Notas / motivo de corrección en el pie fijo del dictamen
  const [decisionNotes, setDecisionNotes] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const notesInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Estudio de Confiabilidad Parcial (pre-informe cargado por SuperAdmin)
  const [partialReport, setPartialReport] =
    useState<PartialReliabilityReportRecord | null>(null);
  const [loadingPartialReport, setLoadingPartialReport] = useState(false);
  const [partialReportLoadError, setPartialReportLoadError] = useState<
    string | null
  >(null);
  const [partialVerdict, setPartialVerdict] =
    useState<PartialReliabilityVerdict>("favorable");
  const [partialSummary, setPartialSummary] = useState("");
  const [partialPdfPath, setPartialPdfPath] = useState<string | null>(null);
  const [uploadingPartialPdf, setUploadingPartialPdf] = useState(false);
  const [savingPartialReport, setSavingPartialReport] = useState(false);
  const [partialFeedback, setPartialFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const partialFileInputRef = useRef<HTMLInputElement | null>(null);

  // Toast de feedback
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const loadCandidates = useCallback(async () => {
    setIsLoading(true);
    const supabase = createClient();

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.id) {
        setCurrentAdminId(user.id);
      } else {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user?.id) {
          setCurrentAdminId(session.user.id);
        }
      }

      // 1. Consultar public.candidate_profiles
      const { data: candRows, error: candErr } = await supabase
        .from("candidate_profiles")
        .select("*")
        .order("updated_at", { ascending: false });

      if (candErr) {
        throw new Error(
          `No se pudo leer public.candidate_profiles: ${candErr.message}`
        );
      }

      const rawCands = Array.isArray(candRows) ? candRows : [];
      if (rawCands.length === 0) {
        setCandidates([]);
        setIsLoading(false);
        return;
      }

      const userIds = rawCands
        .map((c: any) => c.user_id)
        .filter((id: unknown): id is string => typeof id === "string" && id.length > 0);

      // 2. Cruzar con public.profiles
      const { data: profRows } =
        userIds.length > 0
          ? await supabase.from("profiles").select("*").in("id", userIds)
          : { data: [] as any[] };
      const profMap = new Map((profRows || []).map((p: any) => [p.id, p]));

      // 3. Cruzar con public.candidate_courses
      const { data: courseRows } =
        userIds.length > 0
          ? await supabase
              .from("candidate_courses")
              .select("*")
              .in("candidate_id", userIds)
              .order("completion_date", { ascending: false })
          : { data: [] as any[] };
      const coursesByUser = new Map<string, any[]>();
      (courseRows || []).forEach((cs: any) => {
        const list = coursesByUser.get(cs.candidate_id) || [];
        list.push(cs);
        coursesByUser.set(cs.candidate_id, list);
      });

      // 4. Respaldo de soportes en public.candidate_documents
      const { data: docRows } =
        userIds.length > 0
          ? await supabase
              .from("candidate_documents")
              .select("*")
              .in("candidate_id", userIds)
          : { data: [] as any[] };
      const docsByUser = new Map<string, any[]>();
      (docRows || []).forEach((d: any) => {
        const list = docsByUser.get(d.candidate_id) || [];
        list.push(d);
        docsByUser.set(d.candidate_id, list);
      });

      const mapped: CandidateAuditRecord[] = rawCands.map((cp: any) => {
        const uid = cp.user_id;
        const prof = profMap.get(uid) || {};
        const legacyCourses = coursesByUser.get(uid) || [];
        const legacyDocs = docsByUser.get(uid) || [];

        const isCvType = (t: string) =>
          ["hoja_de_vida_pdf", "hoja_de_vida", "resume"].includes(t);
        const isCedulaType = (t: string) =>
          ["cedula_ciudadania", "cedula"].includes(t);
        const isLibretaType = (t: string) =>
          ["libreta_militar", "libreta"].includes(t);
        const isDiplomaType = (t: string) =>
          ["diploma_curso", "diploma", "curso"].includes(t);

        const legacyCv = legacyDocs.find((d: any) =>
          isCvType(String(d.doc_type || d.document_type || "").toLowerCase())
        );
        const legacyCedula = legacyDocs.find((d: any) =>
          isCedulaType(String(d.doc_type || d.document_type || "").toLowerCase())
        );
        const legacyLibreta = legacyDocs.find((d: any) =>
          isLibretaType(String(d.doc_type || d.document_type || "").toLowerCase())
        );
        const legacyDiplomas = legacyDocs.filter((d: any) =>
          isDiplomaType(String(d.doc_type || d.document_type || "").toLowerCase())
        );

        // Diplomas consolidados
        const diplomas: DiplomaEntry[] = [];
        const seenUrls = new Set<string>();

        if (
          Array.isArray(cp.document_diplomas_list) &&
          cp.document_diplomas_list.length > 0
        ) {
          cp.document_diplomas_list.forEach((d: any, idx: number) => {
            if (d?.url && !seenUrls.has(d.url)) {
              seenUrls.add(d.url);
              diplomas.push({
                id: d.id || `dip_${idx}`,
                name: d.name || `Diploma / Certificado #${idx + 1}`,
                url: d.url,
              });
            }
          });
        } else if (cp.document_diplomas_url) {
          seenUrls.add(cp.document_diplomas_url);
          diplomas.push({
            id: "dip_main",
            name: "Diploma / Certificado Principal",
            url: cp.document_diplomas_url,
          });
        } else {
          legacyDiplomas.forEach((d: any, idx: number) => {
            if (d?.file_url && !seenUrls.has(d.file_url)) {
              seenUrls.add(d.file_url);
              diplomas.push({
                id: d.id || `legacy_dip_${idx}`,
                name: d.file_name || `Diploma #${idx + 1}`,
                url: d.file_url,
              });
            }
          });
        }

        // Cursos de seguridad consolidados
        const securityCourses: SecurityCourseEntry[] = [];
        if (Array.isArray(cp.security_courses) && cp.security_courses.length > 0) {
          cp.security_courses.forEach((sc: any, idx: number) => {
            securityCourses.push({
              id: sc.id || `sc_${idx}`,
              courseName:
                sc.courseName || sc.course_name || sc.name || "Curso de Seguridad",
              academyName:
                sc.academyName ||
                sc.academy_name ||
                sc.academy ||
                "Academia acreditada",
              completionDate: sc.completionDate || sc.completion_date || "",
              hasSimetric: Boolean(
                sc.hasSimetricCourse ??
                  sc.has_simetric_course ??
                  sc.has_simetric ??
                  false
              ),
              simetricNumber:
                sc.simetricCourseNumber || sc.simetric_course_number || "",
              certificateUrl:
                sc.certificateUrl || sc.certificate_file_url || null,
            });
          });
        } else if (legacyCourses.length > 0) {
          legacyCourses.forEach((lc: any, idx: number) => {
            securityCourses.push({
              id: lc.id || `lc_${idx}`,
              courseName: lc.course_name || "Curso de Vigilancia",
              academyName: lc.academy_name || "Academia SuperVigilancia",
              completionDate: lc.completion_date || "",
              hasSimetric: Boolean(lc.nro_credencial_supervigilancia),
              simetricNumber: lc.nro_credencial_supervigilancia || "",
              certificateUrl: lc.certificate_file_url || null,
            });
            if (lc.certificate_file_url && !seenUrls.has(lc.certificate_file_url)) {
              seenUrls.add(lc.certificate_file_url);
              diplomas.push({
                id: `course_cert_${lc.id || idx}`,
                name: lc.course_name || `Certificado Curso #${idx + 1}`,
                url: lc.certificate_file_url,
              });
            }
          });
        }

        const documentCedulaUrl =
          cp.document_cedula_url || legacyCedula?.file_url || null;
        const documentCvUrl =
          cp.document_cv_url ||
          cp.resume_pdf_url ||
          legacyCv?.file_url ||
          null;
        const documentLibretaUrl =
          cp.document_libreta_url || legacyLibreta?.file_url || null;

        if (documentCedulaUrl) seenUrls.add(documentCedulaUrl);
        if (documentCvUrl) seenUrls.add(documentCvUrl);
        if (documentLibretaUrl) seenUrls.add(documentLibretaUrl);

        // Soportes adicionales en candidate_documents que no estén ya mapeados
        const extraDocuments: ExtraDocumentEntry[] = [];
        legacyDocs.forEach((d: any, idx: number) => {
          const url = d?.file_url;
          if (!url || seenUrls.has(url)) return;
          seenUrls.add(url);
          const rawType = String(d.doc_type || d.document_type || "");
          extraDocuments.push({
            id: d.id || `extra_doc_${idx}`,
            docType: rawType,
            label: d.file_name || formatDocTypeLabel(rawType),
            url,
            uploadedAt: d.uploaded_at || null,
          });
        });

        // Roles / especialidades
        const selectedRoles: string[] =
          Array.isArray(cp.selected_roles) && cp.selected_roles.length > 0
            ? cp.selected_roles
                .filter((r: unknown): r is string => typeof r === "string")
                .map((r: string) => formatSecurityRoleLabel(r))
            : cp.primary_role
            ? [formatSecurityRoleLabel(cp.primary_role)]
            : ["Guarda de seguridad"];

        const primaryRoleFormatted = formatSecurityRoleLabel(
          cp.primary_role || selectedRoles[0] || "Guarda de seguridad"
        );

        // Segmento de perfil (operativo | administrativo)
        const resolvedSegment: ProfileSegment =
          cp.profile_segment === "administrativo" ||
          cp.profile_segment === "operativo"
            ? cp.profile_segment
            : inferProfileSegment(cp.primary_role || primaryRoleFormatted);

        // Normalización de estado de verificación
        let resolvedStatus: VerificationStatusKey = "pendiente";
        if (
          cp.verification_status === "aprobado" ||
          (cp.is_verified === true && cp.verification_status !== "rechazado")
        ) {
          resolvedStatus = "aprobado";
        } else if (cp.verification_status === "rechazado") {
          resolvedStatus = "rechazado";
        } else {
          resolvedStatus = "pendiente";
        }

        const candCity = cp.city || "Bogotá D.C.";
        const candDept = cp.department || findDepartmentByCity(candCity);

        const supportsCount =
          (documentCedulaUrl ? 1 : 0) +
          (documentCvUrl ? 1 : 0) +
          (documentLibretaUrl ? 1 : 0) +
          diplomas.length +
          extraDocuments.length;

        return {
          user_id: uid,
          full_name:
            prof.full_name || cp.full_name || "Aspirante sin nombre",
          email: prof.email || cp.email || "Sin correo registrado",
          phone: prof.phone_whatsapp || prof.phone || cp.phone || "",
          avatar_url: prof.avatar_url || cp.avatar_url || null,
          created_at: prof.created_at || cp.created_at || cp.updated_at || null,
          updated_at: cp.updated_at || null,
          national_id: cp.national_id || "Sin cédula",
          department: candDept,
          city: candCity,
          locality: cp.locality_neighborhood || cp.locality || "",
          profile_segment: resolvedSegment,
          primary_role: primaryRoleFormatted,
          selected_roles: Array.from(new Set(selectedRoles)).slice(0, 5),
          years_experience: Number(cp.years_experience ?? 0),
          education_level: cp.education_level || "Sin registrar",
          has_military_booklet: Boolean(cp.has_military_booklet),
          has_simetric_course: Boolean(
            cp.has_simetric_course ||
              securityCourses.some((sc) => sc.hasSimetric)
          ),
          simetric_course_number:
            cp.simetric_course_number ||
            securityCourses.find((sc) => sc.simetricNumber)?.simetricNumber ||
            "",
          security_courses: securityCourses,
          has_legacy_courses: legacyCourses.length > 0,
          document_cedula_url: documentCedulaUrl,
          document_cv_url: documentCvUrl,
          document_libreta_url: documentLibretaUrl,
          diplomas,
          extra_documents: extraDocuments,
          supports_count: supportsCount,
          is_verified: resolvedStatus === "aprobado",
          verification_status: resolvedStatus,
          verification_notes: cp.verification_notes || null,
          verified_at: cp.verified_at || null,
          verified_by: cp.verified_by || null,
        };
      });

      setCandidates(mapped);
    } catch (err: any) {
      console.error("Error cargando Centro de Verificación:", err);
      showToast(
        "error",
        err?.message || "Error al cargar los candidatos desde Supabase."
      );
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  // KPIs en tiempo real
  const kpis = useMemo(() => {
    const total = candidates.length;
    const pendientes = candidates.filter(
      (c) => c.verification_status === "pendiente"
    ).length;
    const aprobadosList = candidates.filter(
      (c) => c.verification_status === "aprobado"
    );
    const aprobados = aprobadosList.length;
    const aprobadosOperativos = aprobadosList.filter(
      (c) => c.profile_segment === "operativo"
    ).length;
    const aprobadosAdministrativos = aprobadosList.filter(
      (c) => c.profile_segment === "administrativo"
    ).length;
    const rechazados = candidates.filter(
      (c) => c.verification_status === "rechazado"
    ).length;
    const totalVerificados = aprobados + rechazados;
    return {
      total,
      pendientes,
      aprobados,
      aprobadosOperativos,
      aprobadosAdministrativos,
      rechazados,
      totalVerificados,
    };
  }, [candidates]);

  // Candidatos filtrados por segmento y búsqueda (para calcular conteos reales de pestañas)
  const segmentAndSearchFiltered = useMemo(() => {
    const q = normalizeStr(searchTerm);
    return candidates.filter((cand) => {
      if (
        segmentFilter !== "todos" &&
        cand.profile_segment !== segmentFilter
      ) {
        return false;
      }
      if (q) {
        const haystack = normalizeStr(
          `${cand.full_name} ${cand.national_id} ${cand.email} ${cand.city} ${cand.department} ${cand.primary_role}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [candidates, segmentFilter, searchTerm]);

  const tabCounts = useMemo(
    () => ({
      pendiente: segmentAndSearchFiltered.filter(
        (c) => c.verification_status === "pendiente"
      ).length,
      aprobado: segmentAndSearchFiltered.filter(
        (c) => c.verification_status === "aprobado"
      ).length,
      rechazado: segmentAndSearchFiltered.filter(
        (c) => c.verification_status === "rechazado"
      ).length,
    }),
    [segmentAndSearchFiltered]
  );

  // Lista visible en la cola izquierda
  const filteredCandidates = useMemo(
    () =>
      segmentAndSearchFiltered.filter(
        (cand) => cand.verification_status === activeTab
      ),
    [segmentAndSearchFiltered, activeTab]
  );

  // Preselección automática del primer expediente visible al cambiar pestaña/filtro
  const activeCandidate = useMemo(() => {
    if (filteredCandidates.length === 0) return null;
    if (selectedUserId) {
      const found = filteredCandidates.find(
        (c) => c.user_id === selectedUserId
      );
      if (found) return found;
    }
    return filteredCandidates[0];
  }, [filteredCandidates, selectedUserId]);

  // Sincronizar textarea de observaciones al cambiar expediente activo
  useEffect(() => {
    setDecisionNotes(activeCandidate?.verification_notes || "");
    setDecisionError(null);
  }, [activeCandidate?.user_id, activeCandidate?.verification_notes]);

  // Consultar pre-informe de Estudio de Confiabilidad Parcial del candidato activo
  useEffect(() => {
    const candidateId = activeCandidate?.user_id;
    if (!candidateId) {
      setPartialReport(null);
      setPartialVerdict("favorable");
      setPartialSummary("");
      setPartialPdfPath(null);
      setPartialReportLoadError(null);
      setPartialFeedback(null);
      setLoadingPartialReport(false);
      return;
    }

    let cancelled = false;
    setLoadingPartialReport(true);
    setPartialReportLoadError(null);
    setPartialFeedback(null);

    const supabase = createClient();
    (supabase as any)
      .from("candidate_partial_reliability_reports")
      .select(
        "id, candidate_id, verdict, executive_summary, report_pdf_url, uploaded_by, created_at, updated_at"
      )
      .eq("candidate_id", candidateId)
      .maybeSingle()
      .then(
        ({
          data,
          error,
        }: {
          data: PartialReliabilityReportRecord | null;
          error: { message: string } | null;
        }) => {
          if (cancelled) return;
          if (error) {
            setPartialReport(null);
            setPartialVerdict("favorable");
            setPartialSummary("");
            setPartialPdfPath(null);
            setPartialReportLoadError(
              `No se pudo consultar el pre-informe: ${error.message}`
            );
            return;
          }
          if (data) {
            setPartialReport(data);
            setPartialVerdict(
              data.verdict === "no_favorable" ? "no_favorable" : "favorable"
            );
            setPartialSummary(data.executive_summary || "");
            setPartialPdfPath(data.report_pdf_url || null);
          } else {
            setPartialReport(null);
            setPartialVerdict("favorable");
            setPartialSummary("");
            setPartialPdfPath(null);
          }
        }
      )
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Error inesperado consultando pre-informe.";
        setPartialReportLoadError(msg);
      })
      .finally(() => {
        if (!cancelled) setLoadingPartialReport(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCandidate?.user_id]);

  // Subir o reemplazar PDF del pre-informe al bucket privado 'documents'
  const handleUploadPartialReportPdf = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !activeCandidate) return;

    setPartialFeedback(null);

    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setPartialFeedback({
        type: "error",
        message: "Solo se permiten archivos en formato PDF (.pdf).",
      });
      if (partialFileInputRef.current) partialFileInputRef.current.value = "";
      return;
    }

    const MAX_PDF_BYTES = 20 * 1024 * 1024;
    if (file.size > MAX_PDF_BYTES) {
      setPartialFeedback({
        type: "error",
        message: "El archivo PDF supera el límite máximo permitido de 20 MB.",
      });
      if (partialFileInputRef.current) partialFileInputRef.current.value = "";
      return;
    }

    setUploadingPartialPdf(true);
    try {
      const supabase = createClient();
      const targetPath = `partial-reports/${activeCandidate.user_id}/${Date.now()}.pdf`;
      const { data, error } = await supabase.storage
        .from("documents")
        .upload(targetPath, file, {
          contentType: "application/pdf",
          upsert: false,
        });

      if (error || !data?.path) {
        throw new Error(
          error?.message ||
            "No se pudo subir el informe PDF a Supabase Storage (documents)."
        );
      }

      setPartialPdfPath(data.path);
      setPartialFeedback({
        type: "success",
        message:
          "PDF subido al repositorio seguro. Haz clic en 'Guardar Pre-informe' para aplicarlo.",
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Error inesperado al subir el archivo PDF.";
      setPartialFeedback({ type: "error", message: msg });
    } finally {
      setUploadingPartialPdf(false);
      if (partialFileInputRef.current) partialFileInputRef.current.value = "";
    }
  };

  // Guardar pre-informe mediante upsert (onConflict: candidate_id)
  const handleSavePartialReport = async () => {
    if (!activeCandidate || savingPartialReport || uploadingPartialPdf) return;

    if (!partialPdfPath) {
      setPartialFeedback({
        type: "error",
        message:
          "Debes subir el archivo PDF del informe antes de guardar el dictamen.",
      });
      return;
    }

    setSavingPartialReport(true);
    setPartialFeedback(null);

    try {
      const supabase = createClient();
      const nowIso = new Date().toISOString();
      const payload = {
        candidate_id: activeCandidate.user_id,
        verdict: partialVerdict,
        executive_summary: partialSummary.trim() || null,
        report_pdf_url: partialPdfPath,
        uploaded_by: currentAdminId,
        updated_at: nowIso,
      };

      const { data, error } = await (supabase as any)
        .from("candidate_partial_reliability_reports")
        .upsert(payload, { onConflict: "candidate_id" })
        .select(
          "id, candidate_id, verdict, executive_summary, report_pdf_url, uploaded_by, created_at, updated_at"
        )
        .single();

      if (error || !data) {
        throw new Error(
          error?.message ||
            "No se pudo guardar el pre-informe en candidate_partial_reliability_reports."
        );
      }

      setPartialReport(data as PartialReliabilityReportRecord);
      setPartialFeedback({
        type: "success",
        message:
          "Pre-informe guardado. Las empresas recibirán este dictamen y PDF al instante al solicitar el estudio.",
      });
      showToast(
        "success",
        `Pre-informe de Confiabilidad Parcial guardado para ${activeCandidate.full_name}.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Error inesperado al guardar el pre-informe.";
      setPartialFeedback({ type: "error", message: msg });
      showToast("error", `Error guardando pre-informe: ${msg}`);
    } finally {
      setSavingPartialReport(false);
    }
  };

  // Copiar cédula en 1 clic
  const handleCopyNationalId = async (cand: CandidateAuditRecord) => {
    if (!cand.national_id) return;
    try {
      await navigator.clipboard.writeText(cand.national_id);
      setCopiedUserId(cand.user_id);
      setTimeout(() => setCopiedUserId(null), 2000);
    } catch {}
  };

  // Aprobar expediente en 1 clic
  const handleApproveCandidate = async (cand: CandidateAuditRecord) => {
    setProcessingUserId(cand.user_id);
    setDecisionError(null);
    const supabase = createClient();
    const nowIso = new Date().toISOString();

    try {
      const { error: updateErr } = await supabase
        .from("candidate_profiles")
        .update({
          is_verified: true,
          verification_status: "aprobado",
          verification_notes: null,
          verified_at: nowIso,
          verified_by: currentAdminId,
          updated_at: nowIso,
        } as any)
        .eq("user_id", cand.user_id);

      if (updateErr) {
        throw new Error(updateErr.message);
      }

      if (cand.has_legacy_courses) {
        await supabase
          .from("candidate_courses")
          .update({ is_verified_by_admin: true })
          .eq("candidate_id", cand.user_id);
      }

      setCandidates((prev) =>
        prev.map((c) =>
          c.user_id === cand.user_id
            ? {
                ...c,
                is_verified: true,
                verification_status: "aprobado",
                verification_notes: null,
                verified_at: nowIso,
                verified_by: currentAdminId,
              }
            : c
        )
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("fv_verificacion_updated"));
      }
      showToast(
        "success",
        `Candidato ${cand.full_name} APROBADO y verificado exitosamente.`
      );
    } catch (err: any) {
      console.error("Error aprobando candidato:", err);
      showToast(
        "error",
        `Error al aprobar a ${cand.full_name}: ${
          err?.message || "Verifica permisos RLS en public.candidate_profiles."
        }`
      );
    } finally {
      setProcessingUserId(null);
    }
  };

  // Devolver para corrección / rechazar expediente
  const handleReturnForCorrection = async (cand: CandidateAuditRecord) => {
    const cleanReason = decisionNotes.trim();
    if (!cleanReason) {
      setDecisionError(
        "Debes escribir un motivo u observación obligatoria para devolver el expediente."
      );
      notesInputRef.current?.focus();
      return;
    }

    setProcessingUserId(cand.user_id);
    setDecisionError(null);
    const supabase = createClient();
    const nowIso = new Date().toISOString();

    try {
      const { error: updateErr } = await supabase
        .from("candidate_profiles")
        .update({
          is_verified: false,
          verification_status: "rechazado",
          verification_notes: cleanReason,
          verified_at: null,
          verified_by: currentAdminId,
          updated_at: nowIso,
        } as any)
        .eq("user_id", cand.user_id);

      if (updateErr) {
        throw new Error(updateErr.message);
      }

      if (cand.has_legacy_courses) {
        await supabase
          .from("candidate_courses")
          .update({ is_verified_by_admin: false })
          .eq("candidate_id", cand.user_id);
      }

      setCandidates((prev) =>
        prev.map((c) =>
          c.user_id === cand.user_id
            ? {
                ...c,
                is_verified: false,
                verification_status: "rechazado",
                verification_notes: cleanReason,
                verified_at: null,
                verified_by: currentAdminId,
              }
            : c
        )
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("fv_verificacion_updated"));
      }
      showToast(
        "success",
        `Expediente de ${cand.full_name} devuelto para corrección. Se notificará al candidato.`
      );
    } catch (err: any) {
      console.error("Error rechazando candidato:", err);
      showToast(
        "error",
        `Error al devolver a ${cand.full_name}: ${
          err?.message || "Verifica permisos RLS en public.candidate_profiles."
        }`
      );
    } finally {
      setProcessingUserId(null);
    }
  };

  // Volver candidato a estado pendiente para reevaluación
  const handleResetToPending = async (cand: CandidateAuditRecord) => {
    setProcessingUserId(cand.user_id);
    setDecisionError(null);
    const supabase = createClient();
    const nowIso = new Date().toISOString();

    try {
      const { error: updateErr } = await supabase
        .from("candidate_profiles")
        .update({
          is_verified: false,
          verification_status: "pendiente",
          verification_notes: null,
          verified_at: null,
          verified_by: currentAdminId,
          updated_at: nowIso,
        } as any)
        .eq("user_id", cand.user_id);

      if (updateErr) {
        throw new Error(updateErr.message);
      }

      if (cand.has_legacy_courses) {
        await supabase
          .from("candidate_courses")
          .update({ is_verified_by_admin: false })
          .eq("candidate_id", cand.user_id);
      }

      setCandidates((prev) =>
        prev.map((c) =>
          c.user_id === cand.user_id
            ? {
                ...c,
                is_verified: false,
                verification_status: "pendiente",
                verification_notes: null,
                verified_at: null,
                verified_by: currentAdminId,
              }
            : c
        )
      );

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("fv_verificacion_updated"));
      }
      showToast(
        "success",
        `Candidato ${cand.full_name} devuelto a estado Pendiente para reevaluación.`
      );
    } catch (err: any) {
      console.error("Error devolviendo a pendiente:", err);
      showToast(
        "error",
        `Error al actualizar estado: ${err?.message || "Error en Supabase"}`
      );
    } finally {
      setProcessingUserId(null);
    }
  };

  const renderStatusBadge = (status: VerificationStatusKey) => {
    if (status === "aprobado") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          Aprobado
        </span>
      );
    }
    if (status === "rechazado") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-rose-50 text-rose-800 border border-rose-200/70 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
          Corrección
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
        Pendiente
      </span>
    );
  };

  const renderSegmentBadge = (segment: ProfileSegment) => {
    if (segment === "administrativo") {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
          Administrativo
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70 whitespace-nowrap">
        Operativo
      </span>
    );
  };

  const activePhoneClean = activeCandidate
    ? cleanColombianPhone(activeCandidate.phone)
    : "";
  const activeWaUrl =
    activeCandidate && activePhoneClean
      ? `https://wa.me/57${activePhoneClean}?text=${encodeURIComponent(
          `Hola ${activeCandidate.full_name}, te escribimos del equipo de verificación de FuerzaVerificada respecto a la validación de tu perfil y soportes documentales.`
        )}`
      : null;

  const isBusy = activeCandidate
    ? processingUserId === activeCandidate.user_id
    : false;
  const isCopied = activeCandidate
    ? copiedUserId === activeCandidate.user_id
    : false;

  return (
    <div className="min-w-0 flex flex-col">
      {/* HEADER SUPERIOR BLANCO STICKY */}
      <header className="sticky top-0 z-20 min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 leading-tight">
            Verificación Documental de Candidatos
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Auditoría de identidad, soportes SuperVigilancia/SIMETRIC y perfiles administrativos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {/* Buscador compacto */}
          <div className="relative flex-1 sm:flex-initial sm:w-56 min-w-[180px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Nombre o cédula..."
              aria-label="Buscar candidatos por nombre o cédula"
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

          {/* Filtro segmentado real (Todos | Operativo | Administrativo) */}
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0"
            role="group"
            aria-label="Filtrar por segmento de perfil"
          >
            {(
              [
                { key: "todos", label: "Todos" },
                { key: "operativo", label: "Operativo" },
                { key: "administrativo", label: "Administrativo" },
              ] as const
            ).map((seg) => {
              const active = segmentFilter === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onClick={() => setSegmentFilter(seg.key)}
                  className={`h-8 px-2.5 rounded-md text-xs whitespace-nowrap transition-colors ${
                    active
                      ? "bg-white text-[#005DA4] font-semibold shadow-sm"
                      : "text-slate-600 hover:text-slate-900 font-medium"
                  }`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>

          {/* Botón discreto de sincronización */}
          <button
            type="button"
            onClick={loadCandidates}
            disabled={isLoading}
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
            title="Actualizar bandeja desde Supabase"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-slate-500 ${
                isLoading ? "animate-spin" : ""
              }`}
              strokeWidth={1.75}
            />
            <span className="hidden sm:inline">Actualizar</span>
          </button>

          {/* NotificationBell real en escritorio */}
          {currentAdminId && (
            <div className="hidden lg:flex items-center shrink-0">
              <NotificationBell userId={currentAdminId} />
            </div>
          )}
        </div>
      </header>

      {/* CONTENEDOR INTERNO */}
      <div className="p-4 sm:p-6 flex flex-col gap-6 min-w-0">
        {/* Toast de confirmación o error */}
        {toast && (
          <div
            className={`p-3.5 rounded-xl text-xs font-medium flex items-center justify-between gap-3 border ${
              toast.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200/70"
                : "bg-rose-50 text-rose-800 border-rose-200/70"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {toast.type === "success" ? (
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 shrink-0"
                  strokeWidth={1.75}
                />
              ) : (
                <AlertTriangle
                  className="w-4 h-4 text-rose-600 shrink-0"
                  strokeWidth={1.75}
                />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className={`text-xs font-semibold whitespace-nowrap ${
                toast.type === "success"
                  ? "text-emerald-700 hover:text-emerald-900"
                  : "text-rose-700 hover:text-rose-900"
              }`}
            >
              Cerrar
            </button>
          </div>
        )}

        {/* FILA DE 4 KPIs REALES */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1: Expedientes Pendientes */}
          <button
            type="button"
            onClick={() => setActiveTab("pendiente")}
            className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-4 text-left transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Expedientes Pendientes
              </span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.pendientes}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              En cola de auditoría documental
            </p>
          </button>

          {/* KPI 2: Aprobados */}
          <button
            type="button"
            onClick={() => setActiveTab("aprobado")}
            className="bg-white border border-slate-200 hover:border-emerald-300 rounded-xl p-4 text-left transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Aprobados
              </span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.aprobados}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              <span className="text-slate-700 font-medium">
                {kpis.aprobadosOperativos} Oper.
              </span>
              {" · "}
              <span className="text-slate-700 font-medium">
                {kpis.aprobadosAdministrativos} Admin.
              </span>
            </p>
          </button>

          {/* KPI 3: Devueltos para Corrección */}
          <button
            type="button"
            onClick={() => setActiveTab("rechazado")}
            className="bg-white border border-slate-200 hover:border-rose-300 rounded-xl p-4 text-left transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Devueltos para Corrección
              </span>
              <span className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200/70 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.rechazados}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Con observación enviada al aspirante
            </p>
          </button>

          {/* KPI 4: Total Verificados */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Total Verificados
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-mono tabular-nums">
              {kpis.totalVerificados}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              de {kpis.total} candidatos registrados
            </p>
          </div>
        </div>

        {/* ÁREA MAESTRO-DETALLE (45% / 55%) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* IZQUIERDA (xl:col-span-5): PESTAÑAS Y COLA DE EXPEDIENTES */}
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col min-w-0">
            {/* Pestañas limpias */}
            <div
              className="px-3 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Filtrar expedientes por estado"
            >
              {(
                [
                  {
                    key: "pendiente",
                    label: "Pendientes",
                    count: tabCounts.pendiente,
                  },
                  {
                    key: "aprobado",
                    label: "Aprobados",
                    count: tabCounts.aprobado,
                  },
                  {
                    key: "rechazado",
                    label: "Rechazados / Corrección",
                    count: tabCounts.rechazado,
                  },
                ] as const
              ).map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.key)}
                    className={`h-8 px-2.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-colors border ${
                      isActive
                        ? "bg-[#EFF6FF] text-[#005DA4] border-blue-200/70 font-semibold"
                        : "bg-white text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900 font-medium"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                        isActive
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

            {/* Lista compacta de expedientes */}
            {isLoading ? (
              <div className="p-10 text-center space-y-2.5">
                <div className="w-6 h-6 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500">
                  Cargando expedientes desde Supabase...
                </p>
              </div>
            ) : filteredCandidates.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                  <FolderOpen className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Sin expedientes en esta cola
                </h2>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  {searchTerm || segmentFilter !== "todos"
                    ? "Prueba ajustando el filtro de segmento o limpiando la búsqueda."
                    : activeTab === "pendiente"
                    ? "No hay candidatos pendientes por verificar en este momento."
                    : "Aún no existen expedientes registrados en esta categoría."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[760px] overflow-y-auto">
                {filteredCandidates.map((cand) => {
                  const isSelected = activeCandidate?.user_id === cand.user_id;
                  return (
                    <button
                      key={cand.user_id}
                      type="button"
                      onClick={() => setSelectedUserId(cand.user_id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors flex flex-col gap-1.5 border-l-2 ${
                        isSelected
                          ? "bg-slate-50 border-l-[#005DA4]"
                          : "bg-white hover:bg-slate-50/70 border-l-transparent"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {cand.full_name}
                        </span>
                        {renderSegmentBadge(cand.profile_segment)}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        <span>C.C. {cand.national_id}</span>
                        <span className="text-slate-300 font-sans">·</span>
                        <span className="font-sans truncate">{cand.city}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-xs text-slate-600 truncate">
                          {cand.primary_role}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                          {cand.supports_count}{" "}
                          {cand.supports_count === 1 ? "soporte" : "soportes"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* DERECHA (xl:col-span-7): INSPECTOR DE EXPEDIENTE Y DICTAMEN */}
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col min-w-0">
            {!activeCandidate ? (
              <div className="p-12 text-center space-y-2.5">
                <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Ningún expediente seleccionado
                </h2>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Selecciona un candidato de la bandeja izquierda para auditar
                  sus soportes documentales, consultar antecedentes y emitir tu
                  dictamen.
                </p>
              </div>
            ) : (
              <>
                {/* CABECERA DEL CANDIDATO */}
                <div className="p-5 border-b border-slate-200 space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                        {activeCandidate.avatar_url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={activeCandidate.avatar_url}
                            alt={activeCandidate.full_name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          activeCandidate.full_name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-slate-900 tracking-tight truncate">
                            {activeCandidate.full_name}
                          </h2>
                          {renderSegmentBadge(activeCandidate.profile_segment)}
                          {renderStatusBadge(activeCandidate.verification_status)}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {activeCandidate.primary_role}
                        </p>
                      </div>
                    </div>

                    {/* Bloque Cédula + Copiar 1 clic */}
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 shrink-0">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block leading-none">
                          Cédula
                        </span>
                        <span className="text-xs font-semibold font-mono tabular-nums text-slate-900 mt-0.5 block">
                          {activeCandidate.national_id}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyNationalId(activeCandidate)}
                        className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors border ${
                          isCopied
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200/70"
                            : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Copiada</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Datos de contacto y ubicación reales */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin
                        className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>
                        {activeCandidate.city}
                        {activeCandidate.department &&
                        activeCandidate.department !== activeCandidate.city
                          ? `, ${activeCandidate.department}`
                          : ""}
                      </span>
                    </span>

                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Phone
                        className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>{activeCandidate.phone || "Sin teléfono"}</span>
                      {activeWaUrl && (
                        <a
                          href={activeWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-sans text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/70 whitespace-nowrap transition-colors"
                        >
                          <MessageCircle className="w-3 h-3" strokeWidth={1.75} />
                          <span>WhatsApp</span>
                        </a>
                      )}
                    </span>

                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Mail
                        className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{activeCandidate.email}</span>
                    </span>
                  </div>

                  {/* Alertas de estado previo (aprobado o devuelto) */}
                  {activeCandidate.verification_status === "rechazado" &&
                    activeCandidate.verification_notes && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200/70 text-xs text-rose-800 flex items-start gap-2">
                        <AlertTriangle
                          className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                          strokeWidth={1.75}
                        />
                        <div className="min-w-0">
                          <span className="font-semibold block text-rose-900">
                            Observación enviada previamente:
                          </span>
                          <p className="mt-0.5 leading-relaxed">
                            {activeCandidate.verification_notes}
                          </p>
                        </div>
                      </div>
                    )}

                  {activeCandidate.verification_status === "aprobado" &&
                    activeCandidate.verified_at && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200/70 text-xs text-emerald-800 flex items-center gap-2">
                        <ShieldCheck
                          className="w-4 h-4 text-emerald-600 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>
                          Expediente aprobado oficialmente el{" "}
                          <strong className="font-mono tabular-nums">
                            {formatDateEs(activeCandidate.verified_at)}
                          </strong>
                          .
                        </span>
                      </div>
                    )}
                </div>

                {/* SOPORTES DOCUMENTALES ADJUNTOS */}
                <div className="p-5 border-b border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Soportes Documentales Adjuntos
                    </h3>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {activeCandidate.supports_count} archivo(s) cargado(s)
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {/* 1. Documento de Identidad (Cédula) */}
                    <div className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                          <CreditCard className="w-4 h-4" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">
                            Documento de Identidad (Cédula)
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            C.C. {activeCandidate.national_id}
                          </div>
                        </div>
                      </div>

                      {activeCandidate.document_cedula_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            openSecureDocument(
                              activeCandidate.document_cedula_url
                            )
                          }
                          className="h-8 px-3 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-blue-200/70 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <span>Ver documento seguro</span>
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
                          Pendiente de carga
                        </span>
                      )}
                    </div>

                    {/* 2. Hoja de Vida (PDF) */}
                    <div className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">
                            Hoja de Vida (PDF)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Currículum registrado por el aspirante
                          </div>
                        </div>
                      </div>

                      {activeCandidate.document_cv_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            openSecureDocument(activeCandidate.document_cv_url)
                          }
                          className="h-8 px-3 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-blue-200/70 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <span>Ver documento seguro</span>
                          <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
                          Pendiente de carga
                        </span>
                      )}
                    </div>

                    {/* 3. Curso SuperVigilancia / SIMETRIC */}
                    <div className="p-3.5 bg-white space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                            <Award className="w-4 h-4" strokeWidth={1.75} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900">
                              Curso SuperVigilancia / SIMETRIC
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {activeCandidate.profile_segment === "administrativo"
                                ? "No aplica — Perfil Administrativo"
                                : activeCandidate.has_simetric_course
                                ? activeCandidate.simetric_course_number
                                  ? `SIMETRIC #${activeCandidate.simetric_course_number}`
                                  : "SIMETRIC reportado en el perfil"
                                : "Certificación de academia acreditada"}
                            </div>
                          </div>
                        </div>

                        {activeCandidate.profile_segment === "administrativo" ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                            No aplica — Perfil Administrativo
                          </span>
                        ) : activeCandidate.diplomas.length === 0 ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
                            Sin diploma adjunto
                          </span>
                        ) : null}
                      </div>

                      {/* Lista real de diplomas / certificados cargados */}
                      {activeCandidate.diplomas.length > 0 && (
                        <div className="pl-11 space-y-2">
                          {activeCandidate.diplomas.map((dip, idx) => (
                            <div
                              key={dip.id || `dip_${idx}`}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="text-xs font-medium text-slate-800 truncate min-w-0">
                                {dip.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => openSecureDocument(dip.url)}
                                className="h-7 px-2.5 rounded-md bg-white hover:bg-[#EFF6FF] text-[#005DA4] border border-slate-200 hover:border-blue-200/70 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                              >
                                <span>Ver documento seguro</span>
                                <ExternalLink
                                  className="w-3 h-3"
                                  strokeWidth={1.75}
                                />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Cursos registrados en BD */}
                      {activeCandidate.security_courses.length > 0 && (
                        <div className="pl-11 space-y-1.5 pt-1">
                          {activeCandidate.security_courses.map((sc, idx) => (
                            <div
                              key={sc.id || `sc_${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-slate-800">
                                  {sc.courseName}
                                </span>
                                <span className="text-slate-400"> · </span>
                                <span>{sc.academyName}</span>
                                {sc.completionDate && (
                                  <span className="text-slate-400 font-mono tabular-nums">
                                    {" · "}
                                    {formatDateEs(sc.completionDate)}
                                  </span>
                                )}
                              </div>
                              {sc.hasSimetric && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold tabular-nums bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
                                  {sc.simetricNumber
                                    ? `SIMETRIC #${sc.simetricNumber}`
                                    : "SIMETRIC"}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 4. Libreta Militar (cuando existe archivo o aplica) */}
                    {(activeCandidate.document_libreta_url ||
                      activeCandidate.has_military_booklet) && (
                      <div className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900">
                              Libreta Militar
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Soporte de situación militar definida
                            </div>
                          </div>
                        </div>

                        {activeCandidate.document_libreta_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              openSecureDocument(
                                activeCandidate.document_libreta_url
                              )
                            }
                            className="h-8 px-3 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#005DA4] border border-slate-200 hover:border-blue-200/70 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <span>Ver documento seguro</span>
                            <ExternalLink
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                            />
                          </button>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                            Declarada sin archivo
                          </span>
                        )}
                      </div>
                    )}

                    {/* 5. Soportes adicionales en candidate_documents */}
                    {activeCandidate.extra_documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" strokeWidth={1.75} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {doc.label}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {doc.uploadedAt
                                ? `Cargado el ${formatDateEs(doc.uploadedAt)}`
                                : "Soporte adicional en bóveda"}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openSecureDocument(doc.url)}
                          className="h-8 px-3 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#005DA4] border border-slate-200 hover:border-blue-200/70 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <span>Ver documento seguro</span>
                          <ExternalLink
                            className="w-3.5 h-3.5"
                            strokeWidth={1.75}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* RESUMEN HONESTO DEL EXPEDIENTE + PORTALES OFICIALES */}
                <div className="p-5 space-y-4">
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Metadatos del Expediente
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                        <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                          Experiencia
                        </span>
                        <p className="mt-1 text-xs font-semibold text-slate-900 tabular-nums">
                          {activeCandidate.years_experience}{" "}
                          {activeCandidate.years_experience === 1 ? "año" : "años"}
                        </p>
                      </div>

                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                        <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <GraduationCap className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                          Nivel Educativo
                        </span>
                        <p className="mt-1 text-xs font-semibold text-slate-900 truncate">
                          {activeCandidate.education_level}
                        </p>
                      </div>

                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                        <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                          Fecha de Registro
                        </span>
                        <p className="mt-1 text-xs font-semibold text-slate-900 font-mono tabular-nums">
                          {formatDateEs(activeCandidate.created_at)}
                        </p>
                      </div>
                    </div>

                    {activeCandidate.selected_roles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {activeCandidate.selected_roles.map((role) => (
                          <span
                            key={role}
                            className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap"
                          >
                            {role}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Consulta oficial de antecedentes */}
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <Scale
                        className="w-3.5 h-3.5 text-[#005DA4]"
                        strokeWidth={1.75}
                      />
                      <span>Consulta Oficial de Antecedentes (Colombia)</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {OFFICIAL_BACKGROUND_PORTALS.map((portal) => (
                        <a
                          key={portal.name}
                          href={portal.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#EFF6FF] text-slate-700 hover:text-[#005DA4] border border-slate-200 hover:border-blue-200/70 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <span>{portal.name}</span>
                          <ExternalLink
                            className="w-3 h-3 text-slate-400"
                            strokeWidth={1.75}
                          />
                        </a>
                      ))}
                    </div>
                  </div>

                  {/* Tarjeta: Estudio de Confiabilidad Parcial (Pre-informe para entrega instantánea) */}
                  <div className="pt-4 border-t border-slate-200">
                    <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                            <FileCheck2
                              className="w-4 h-4"
                              strokeWidth={1.75}
                            />
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-xs font-semibold text-slate-900">
                              Estudio de Confiabilidad Parcial (Plataformas privadas y del Estado)
                            </h3>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                              Pre-carga confidencial para entrega instantánea cuando una empresa consuma 1 crédito.
                            </p>
                          </div>
                        </div>

                        {loadingPartialReport ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white text-slate-500 border border-slate-200 whitespace-nowrap">
                            Consultando...
                          </span>
                        ) : partialReport ? (
                          partialReport.verdict === "favorable" ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#059669] border border-emerald-200 whitespace-nowrap">
                              <CheckCircle2
                                className="w-3.5 h-3.5 shrink-0"
                                strokeWidth={1.75}
                              />
                              <span>Favorable</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-50 text-[#E11D48] border border-rose-200 whitespace-nowrap">
                              <AlertTriangle
                                className="w-3.5 h-3.5 shrink-0"
                                strokeWidth={1.75}
                              />
                              <span>No Favorable</span>
                            </span>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                            Sin informe cargado
                          </span>
                        )}
                      </div>

                      {partialReportLoadError && (
                        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                          <AlertTriangle
                            className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5"
                            strokeWidth={1.75}
                          />
                          <span>{partialReportLoadError}</span>
                        </div>
                      )}

                      {/* Dictamen segmentado: Favorable | No Favorable */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold text-slate-700 block">
                          Dictamen del Estudio Parcial
                        </span>
                        <div
                          className="grid grid-cols-2 gap-2"
                          role="group"
                          aria-label="Seleccionar dictamen del estudio de confiabilidad parcial"
                        >
                          <button
                            type="button"
                            disabled={
                              loadingPartialReport ||
                              savingPartialReport ||
                              uploadingPartialPdf
                            }
                            onClick={() => {
                              setPartialVerdict("favorable");
                              setPartialFeedback(null);
                            }}
                            className={`h-9 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                              partialVerdict === "favorable"
                                ? "bg-[#059669] text-white border-[#059669]"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-[#059669] hover:border-emerald-200"
                            }`}
                          >
                            <ShieldCheck
                              className="w-4 h-4 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span>Favorable</span>
                          </button>

                          <button
                            type="button"
                            disabled={
                              loadingPartialReport ||
                              savingPartialReport ||
                              uploadingPartialPdf
                            }
                            onClick={() => {
                              setPartialVerdict("no_favorable");
                              setPartialFeedback(null);
                            }}
                            className={`h-9 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                              partialVerdict === "no_favorable"
                                ? "bg-[#E11D48] text-white border-[#E11D48]"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-rose-50 hover:text-[#E11D48] hover:border-rose-200"
                            }`}
                          >
                            <ShieldAlert
                              className="w-4 h-4 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span>No Favorable</span>
                          </button>
                        </div>
                      </div>

                      {/* Concepto Ejecutivo breve (opcional) */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="partial-reliability-summary"
                          className="text-[11px] font-semibold text-slate-700 block"
                        >
                          Concepto Ejecutivo breve (opcional)
                        </label>
                        <textarea
                          id="partial-reliability-summary"
                          rows={2}
                          disabled={
                            loadingPartialReport || savingPartialReport
                          }
                          value={partialSummary}
                          onChange={(e) => {
                            setPartialSummary(e.target.value);
                            if (partialFeedback) setPartialFeedback(null);
                          }}
                          placeholder="Ej: Sin novedades en Policía Nacional, Procuraduría, Contraloría ni plataformas restrictivas."
                          className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                        />
                      </div>

                      {/* Informe PDF + Botón Ver informe actual */}
                      <div className="space-y-2">
                        <span className="text-[11px] font-semibold text-slate-700 block">
                          Informe PDF (obligatorio, solo .pdf hasta 20 MB)
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="h-9 px-3.5 rounded-lg bg-white hover:bg-[#EFF6FF] border border-slate-300 hover:border-[#005DA4] text-slate-800 hover:text-[#005DA4] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors">
                            <Upload
                              className="w-3.5 h-3.5 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span>
                              {uploadingPartialPdf
                                ? "Subiendo PDF..."
                                : partialPdfPath
                                ? "Reemplazar PDF"
                                : "Subir Informe PDF"}
                            </span>
                            <input
                              ref={partialFileInputRef}
                              type="file"
                              accept="application/pdf,.pdf"
                              disabled={
                                uploadingPartialPdf ||
                                savingPartialReport ||
                                loadingPartialReport
                              }
                              onChange={handleUploadPartialReportPdf}
                              className="hidden"
                            />
                          </label>

                          {partialPdfPath && (
                            <button
                              type="button"
                              onClick={() => openSecureDocument(partialPdfPath)}
                              className="h-9 px-3 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <FileText
                                className="w-3.5 h-3.5 shrink-0"
                                strokeWidth={1.75}
                              />
                              <span>Ver informe actual</span>
                              <ExternalLink
                                className="w-3 h-3 shrink-0"
                                strokeWidth={1.75}
                              />
                            </button>
                          )}

                          {partialReport?.updated_at && (
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums ml-auto">
                              Actualizado: {formatDateEs(partialReport.updated_at)}
                            </span>
                          )}
                        </div>
                      </div>

                      {partialFeedback && (
                        <div
                          className={`p-2.5 rounded-lg text-xs font-medium flex items-start gap-2 border ${
                            partialFeedback.type === "success"
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-rose-50 text-rose-800 border-rose-200"
                          }`}
                        >
                          {partialFeedback.type === "success" ? (
                            <CheckCircle2
                              className="w-4 h-4 text-[#059669] shrink-0 mt-0.5"
                              strokeWidth={1.75}
                            />
                          ) : (
                            <AlertTriangle
                              className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5"
                              strokeWidth={1.75}
                            />
                          )}
                          <span>{partialFeedback.message}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-end pt-1">
                        <button
                          type="button"
                          disabled={
                            loadingPartialReport ||
                            uploadingPartialPdf ||
                            savingPartialReport ||
                            !partialPdfPath
                          }
                          onClick={handleSavePartialReport}
                          className="h-9 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          <span>
                            {savingPartialReport
                              ? "Guardando pre-informe..."
                              : partialReport
                              ? "Actualizar Pre-informe"
                              : "Guardar Pre-informe"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* PIE FIJO DE DICTAMEN */}
                <div className="bg-slate-50 border-t border-slate-200 p-5 flex flex-col gap-4 mt-auto">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="decision-notes"
                        className="text-xs font-semibold text-slate-900"
                      >
                        Observaciones o motivo de corrección
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Obligatorio solo al devolver el expediente
                      </span>
                    </div>

                    {/* Motivos rápidos en 1 clic */}
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_REJECTION_REASONS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => {
                            setDecisionNotes(reason);
                            setDecisionError(null);
                          }}
                          className="px-2 py-1 rounded-md text-[11px] font-medium bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 transition-colors text-left"
                        >
                          {reason}
                        </button>
                      ))}
                    </div>

                    <textarea
                      ref={notesInputRef}
                      id="decision-notes"
                      rows={3}
                      value={decisionNotes}
                      onChange={(e) => {
                        setDecisionNotes(e.target.value);
                        if (decisionError) setDecisionError(null);
                      }}
                      placeholder="Ej: Cédula ilegible o falta certificado SIMETRIC vigente..."
                      className="w-full bg-white border border-slate-300 rounded-lg p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4]"
                    />

                    <p className="text-[11px] text-slate-500">
                      Se enviará automáticamente por notificación al candidato si devuelves el expediente.
                    </p>

                    {decisionError && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200/70 text-xs font-medium text-rose-800 flex items-center gap-2">
                        <AlertTriangle
                          className="w-3.5 h-3.5 text-rose-600 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>{decisionError}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    {activeCandidate.verification_status !== "pendiente" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetToPending(activeCandidate)}
                        className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Volver a Pendiente</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleReturnForCorrection(activeCandidate)
                        }
                        className="h-9 px-4 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" strokeWidth={1.75} />
                        <span>Devolver para Corrección</span>
                      </button>

                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          activeCandidate.verification_status === "aprobado"
                        }
                        onClick={() => handleApproveCandidate(activeCandidate)}
                        className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
                      >
                        {isBusy ? (
                          <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                        )}
                        <span>Aprobar Expediente</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
