"use client";

import { useState, useEffect } from "react";
import {
  Shield,
  FileCheck2,
  Clock,
  CheckCircle2,
  Search,
  Building2,
  User,
  Download,
  RefreshCw,
  BadgeCheck,
  FileText,
  Award,
  Check,
  X,
  UserCheck,
  AlertTriangle,
} from "lucide-react";
import { SecurityStudyStatus, AdminSecurityStudyOrderItem as DemoSecurityOrder } from "@/types/database";
import { AdminStudyDrawerModal } from "@/components/admin/AdminStudyDrawerModal";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";

interface CandidateVerificationItem {
  user_id: string;
  full_name: string;
  national_id: string;
  phone_whatsapp: string;
  city: string;
  locality?: string;
  primary_role: string;
  years_experience: number;
  is_verified_by_admin: boolean;
  resume_url: string | null;
  diploma_url: string | null;
  cedula_url: string | null;
  judicial_url: string | null;
  medical_url: string | null;
  course_name: string | null;
  academy_name: string | null;
  credential_number: string | null;
}

export default function AdminEstudiosPage() {
  const [activeTab, setActiveTab] = useState<"ordenes" | "candidatos">("ordenes");
  const [orders, setOrders] = useState<DemoSecurityOrder[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<string>("todos");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedOrderForDrawer, setSelectedOrderForDrawer] = useState<DemoSecurityOrder | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [errorNotification, setErrorNotification] = useState<string | null>(null);

  // Candidate validation state
  const [candidateList, setCandidateList] = useState<CandidateVerificationItem[]>([]);
  const [candidateFilter, setCandidateFilter] = useState<"todos" | "verificados" | "sin_validar">("todos");
  const [candidateSearchTerm, setCandidateSearchTerm] = useState("");
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);

  const loadCandidatesFromSupabase = async () => {
    setIsLoadingCandidates(true);
    const supabase = createClient();
    try {
      let rawCandData: any[] = [];
      const { data: candData, error: candError } = await supabase
        .from("candidate_profiles")
        .select("*, profiles(*)")
        .order("updated_at", { ascending: false });

      if (!candError && candData && candData.length > 0) {
        rawCandData = candData;
      } else {
        const { data: directCandData } = await supabase
          .from("candidate_profiles")
          .select("*")
          .order("updated_at", { ascending: false });
        if (Array.isArray(directCandData)) {
          rawCandData = directCandData;
        }
      }

      if (rawCandData.length > 0) {
        const userIds = rawCandData.map((c: any) => c.user_id).filter(Boolean);

        const { data: rawProfiles } =
          userIds.length > 0
            ? await supabase
                .from("profiles")
                .select("id, full_name, phone_whatsapp")
                .in("id", userIds)
            : { data: [] as any[] };
        const profileMap = new Map((rawProfiles || []).map((p: any) => [p.id, p]));

        const { data: docData } =
          userIds.length > 0
            ? await supabase
                .from("candidate_documents")
                .select("*")
                .in("candidate_id", userIds)
            : { data: [] as any[] };

        const { data: courseData } =
          userIds.length > 0
            ? await supabase
                .from("candidate_courses")
                .select("*")
                .in("candidate_id", userIds)
            : { data: [] as any[] };

        const mapped: CandidateVerificationItem[] = rawCandData.map((c: any) => {
          const userProf = profileMap.get(c.user_id) || c.profiles;
          const uDocs = (docData || []).filter((d: any) => d.candidate_id === c.user_id);
          const uCourses = (courseData || []).filter((cs: any) => cs.candidate_id === c.user_id);
          const latestCourse = uCourses[0] || null;

          const cedulaDoc = uDocs.find((d: any) =>
            ["cedula_ciudadania", "cedula"].includes(d.doc_type || d.document_type)
          );
          const resumeDoc = uDocs.find((d: any) =>
            ["hoja_de_vida_pdf", "hoja_de_vida", "resume"].includes(d.doc_type || d.document_type)
          );
          const diplomaDoc = uDocs.find((d: any) =>
            ["diploma_curso", "diploma", "curso"].includes(d.doc_type || d.document_type)
          );
          const judicialDoc = uDocs.find((d: any) =>
            ["certificado_judicial", "judicial", "antecedentes"].includes(d.doc_type || d.document_type)
          );
          const medicalDoc = uDocs.find((d: any) =>
            ["examen_medico", "medico"].includes(d.doc_type || d.document_type)
          );

          const isVerified = Boolean(
            latestCourse?.is_verified_by_admin || c.is_verified || (c as any).is_verified_by_admin
          );

          return {
            user_id: c.user_id,
            full_name: userProf?.full_name || c.full_name || "Aspirante Operativo",
            national_id: c.national_id || "En validación",
            phone_whatsapp: userProf?.phone_whatsapp || "Sin registrar",
            city: c.city || "Bogotá D.C.",
            locality: c.locality_neighborhood || undefined,
            primary_role: c.primary_role || "Vigilante Fijo",
            years_experience: c.years_experience || 0,
            is_verified_by_admin: isVerified,
            resume_url: c.resume_pdf_url || resumeDoc?.file_url || null,
            diploma_url:
              latestCourse?.certificate_file_url ||
              latestCourse?.diploma_pdf_url ||
              diplomaDoc?.file_url ||
              null,
            cedula_url: cedulaDoc?.file_url || null,
            judicial_url: judicialDoc?.file_url || null,
            medical_url: medicalDoc?.file_url || null,
            course_name: latestCourse?.course_name || "Curso de Vigilancia Básica",
            academy_name: latestCourse?.academy_name || "Academia de Seguridad",
            credential_number:
              latestCourse?.nro_credencial_supervigilancia ||
              latestCourse?.credential_number ||
              null,
          };
        });

        setCandidateList(mapped);
        setIsLoadingCandidates(false);
        return;
      }
    } catch (err) {
      console.error("Error loading candidate verification in admin:", err);
    }

    setCandidateList([]);
    setIsLoadingCandidates(false);
  };

  const handleToggleCandidateVerification = async (cand: CandidateVerificationItem) => {
    const nextStatus = !cand.is_verified_by_admin;

    setCandidateList((prev) =>
      prev.map((c) =>
        c.user_id === cand.user_id ? { ...c, is_verified_by_admin: nextStatus } : c
      )
    );

    try {
      const supabase = createClient();
      await supabase
        .from("candidate_courses")
        .update({ is_verified_by_admin: nextStatus })
        .eq("candidate_id", cand.user_id);

      await supabase
        .from("candidate_profiles")
        .update({ updated_at: new Date().toISOString() })
        .eq("user_id", cand.user_id);
    } catch (err) {
      console.error("Error saving verification in Supabase:", err);
    }

    setNotification(
      nextStatus
        ? `¡Sello de Perfil Verificado OTORGADO a ${cand.full_name}! Insignia oficial visible para empresas.`
        : `Sello de Verificación REVOCADO para ${cand.full_name}.`
    );
    setTimeout(() => setNotification(null), 4000);
  };

  const loadOrdersFromSupabase = async () => {
    const supabase = createClient();
    try {
      // Consulta directa resiliente: candidate_id es nullable para evaluados externos
      const { data: directOrders, error: directErr } = await supabase
        .from("security_study_orders")
        .select("*")
        .order("created_at", { ascending: false });

      const rawOrders =
        !directErr && Array.isArray(directOrders) ? directOrders : [];

      if (rawOrders.length > 0) {
        const compIds = rawOrders.map((s: any) => s.company_id).filter(Boolean);
        const candIds = rawOrders
          .map((s: any) => s.candidate_id)
          .filter(Boolean);

        const [
          { data: rawComps },
          { data: candProfs },
          { data: rawProfiles },
          { data: candCourses },
        ] = await Promise.all([
          compIds.length > 0
            ? supabase
                .from("companies")
                .select("id, company_name, contact_phone")
                .in("id", compIds)
            : Promise.resolve({ data: [] as any[] }),
          candIds.length > 0
            ? supabase
                .from("candidate_profiles")
                .select(
                  "user_id, national_id, city, locality_neighborhood, address, resume_pdf_url"
                )
                .in("user_id", candIds)
            : Promise.resolve({ data: [] as any[] }),
          candIds.length > 0
            ? supabase
                .from("profiles")
                .select("id, full_name, phone_whatsapp")
                .in("id", candIds)
            : Promise.resolve({ data: [] as any[] }),
          candIds.length > 0
            ? supabase
                .from("candidate_courses")
                .select("candidate_id, certificate_file_url")
                .in("candidate_id", candIds)
            : Promise.resolve({ data: [] as any[] }),
        ]);

        const compMap = new Map((rawComps || []).map((c: any) => [c.id, c]));
        const candMap = new Map(
          (candProfs || []).map((cp: any) => [cp.user_id, cp])
        );
        const profMap = new Map((rawProfiles || []).map((p: any) => [p.id, p]));
        const diplomaMap = new Map<string, string>();
        (candCourses || []).forEach((cs: any) => {
          if (cs.candidate_id && cs.certificate_file_url && !diplomaMap.has(cs.candidate_id)) {
            diplomaMap.set(cs.candidate_id, cs.certificate_file_url);
          }
        });

        const mapped: DemoSecurityOrder[] = rawOrders.map((s: any) => {
          const comp = compMap.get(s.company_id);
          const cp = s.candidate_id ? candMap.get(s.candidate_id) : null;
          const p = s.candidate_id ? profMap.get(s.candidate_id) : null;

          // 1. Priorizar nuevas columnas explícitas evaluated_*
          let candName =
            typeof s.evaluated_name === "string" && s.evaluated_name.trim()
              ? s.evaluated_name.trim()
              : "";
          let candNatId =
            typeof s.evaluated_national_id === "string" &&
            s.evaluated_national_id.trim()
              ? s.evaluated_national_id.trim()
              : "";
          let candPhone =
            typeof s.evaluated_phone === "string" && s.evaluated_phone.trim()
              ? s.evaluated_phone.trim()
              : "";

          // 2. Fallback a perfiles de candidato registrado
          if (!candName && p?.full_name) candName = p.full_name;
          if (!candNatId && cp?.national_id) candNatId = cp.national_id;
          if (!candPhone && p?.phone_whatsapp) candPhone = p.phone_whatsapp;

          // 3. Fallback retrocompatible para órdenes heredadas
          if (
            (!candName || !candNatId || !candPhone) &&
            typeof s.final_concept === "string"
          ) {
            if (!candName) {
              const nameMatch = s.final_concept.match(/para\s+([^(\n]+?)\s*\(/i);
              if (nameMatch?.[1]) candName = nameMatch[1].trim();
            }
            if (!candNatId) {
              const idMatch = s.final_concept.match(/C\.C\.\s*([^,\n)]+)/i);
              if (idMatch?.[1]) candNatId = idMatch[1].trim();
            }
            if (!candPhone) {
              const phoneMatch = s.final_concept.match(/Tel:\s*([^,\n)]+)/i);
              if (phoneMatch?.[1]) candPhone = phoneMatch[1].trim();
            }
          }

          if (!candName) candName = "Aspirante Registrado";
          if (!candNatId) candNatId = "En verificación";
          if (!candPhone) candPhone = "Sin registrar";

          const includePolygraph = Boolean(s.include_polygraph);
          const includeHomeVisit = Boolean(s.include_home_visit);
          const includeBackgroundCheck = Boolean(
            s.include_background_check ?? s.include_background_study
          );

          let studyLabel = "Estudio de Confiabilidad";
          if (s.study_type === "combo_integral_poligrafo_visita") {
            studyLabel = "Combo Integral (Polígrafo + Visita + Antecedentes)";
          } else if (s.study_type === "poligrafia_preempleo") {
            studyLabel = "Poligrafía Pre-empleo";
          } else if (s.study_type === "visita_domiciliaria") {
            studyLabel = "Visita Domiciliaria con Fotos";
          } else if (s.study_type === "verificacion_antecedentes") {
            studyLabel = "Verificación de Antecedentes";
          } else if (includePolygraph && includeHomeVisit) {
            studyLabel = "Combo Integral (Polígrafo + Visita + Antecedentes)";
          } else if (includePolygraph) {
            studyLabel = "Poligrafía Pre-empleo";
          } else if (includeHomeVisit) {
            studyLabel = "Visita Domiciliaria con Fotos";
          } else if (includeBackgroundCheck) {
            studyLabel = "Verificación de Antecedentes";
          }

          const scheduledDateRaw = s.scheduled_date || null;
          const scheduledDateLabel = scheduledDateRaw
            ? new Date(scheduledDateRaw).toLocaleString("es-CO", {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "Por agendar";

          const evaluatedCity =
            (typeof s.evaluated_city === "string" && s.evaluated_city.trim()) ||
            cp?.city ||
            null;

          const addressParts = [
            cp?.address,
            cp?.locality_neighborhood,
            evaluatedCity,
          ].filter(Boolean);

          return {
            id: s.id,
            company_id: s.company_id,
            company_name: comp?.company_name || "Empresa Solicitante",
            company_phone: comp?.contact_phone || "",
            candidate_id: s.candidate_id || null,
            application_id: s.application_id || null,
            is_external_candidate: Boolean(
              s.is_external_candidate || !s.candidate_id
            ),
            candidate_name: candName,
            candidate_phone: candPhone,
            evaluated_city: evaluatedCity,
            candidate_address:
              addressParts.length > 0 ? addressParts.join(", ") : "Por confirmar",
            notes:
              typeof s.notes === "string" && s.notes.trim()
                ? s.notes.trim()
                : null,
            national_id: candNatId,
            job_title: studyLabel,
            study_type: s.study_type || "combo_integral_poligrafo_visita",
            status: (s.status as SecurityStudyStatus) || "solicitado",
            scheduled_date: scheduledDateLabel,
            scheduled_date_raw: scheduledDateRaw,
            final_concept: s.final_concept || "",
            report_pdf_url: s.report_pdf_url || null,
            resume_pdf_url: cp?.resume_pdf_url || null,
            course_diploma_url: s.candidate_id
              ? diplomaMap.get(s.candidate_id) || null
              : null,
            include_polygraph: includePolygraph,
            include_home_visit: includeHomeVisit,
            include_background_check: includeBackgroundCheck,
            include_background_study: includeBackgroundCheck,
            created_at: s.created_at,
          };
        });
        setOrders(mapped);
        return;
      }
    } catch (err) {
      console.error("Error loading orders from Supabase:", err);
    }

    setOrders([]);
  };

  useEffect(() => {
    loadOrdersFromSupabase();
    loadCandidatesFromSupabase();
  }, []);

  // Save updated order to Supabase (con validación de error real y fecha ISO segura)
  const handleSaveOrder = async (updated: DemoSecurityOrder) => {
    setErrorNotification(null);
    const supabase = createClient();

    let cleanScheduledDate: string | null = null;
    if (updated.scheduled_date_raw) {
      const parsed = new Date(updated.scheduled_date_raw);
      if (!Number.isNaN(parsed.getTime())) {
        cleanScheduledDate = parsed.toISOString();
      }
    }

    const { error } = await supabase
      .from("security_study_orders")
      .update({
        status: updated.status,
        scheduled_date: cleanScheduledDate,
        final_concept: updated.final_concept || null,
        report_pdf_url: updated.report_pdf_url || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", updated.id);

    if (error) {
      console.error("Error saving updated order in Supabase:", error);
      const errMsg =
        error.message ||
        "No se pudo guardar el dictamen en Supabase. Verifica permisos e intenta nuevamente.";
      setErrorNotification(errMsg);
      setTimeout(() => setErrorNotification(null), 5000);
      throw new Error(errMsg);
    }

    const formattedDisplay = cleanScheduledDate
      ? new Date(cleanScheduledDate).toLocaleString("es-CO", {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Por agendar";

    const normalizedUpdated: DemoSecurityOrder = {
      ...updated,
      scheduled_date_raw: cleanScheduledDate,
      scheduled_date: formattedDisplay,
    };

    setOrders((prev) =>
      prev.map((o) => (o.id === normalizedUpdated.id ? normalizedUpdated : o))
    );

    setNotification(
      `Orden #${updated.id.slice(0, 8)} actualizada en Supabase. El dictamen ya está disponible para ${updated.company_name}.`
    );
    setTimeout(() => setNotification(null), 4000);
  };

  // KPI calculations (Órdenes)
  const totalOrders = orders.length;
  const pendingScheduling = orders.filter(
    (o) => o.status === "solicitado" || (o.status as any) === "pendiente"
  ).length;
  const inEvaluation = orders.filter((o) => o.status === "agendado" || o.status === "en_proceso").length;
  const completedApproved = orders.filter((o) => o.status === "aprobado").length;
  const completedRejected = orders.filter((o) => o.status === "rechazado_riesgo").length;

  // Filtered orders list
  const filteredOrders = orders.filter((order) => {
    const isPendingOrSolicitado =
      order.status === "solicitado" || (order.status as any) === "pendiente";
    const matchesFilter =
      selectedFilter === "todos" ||
      order.status === selectedFilter ||
      (selectedFilter === "solicitado" && isPendingOrSolicitado);
    const matchesSearch =
      order.candidate_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.national_id.includes(searchTerm) ||
      order.company_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.job_title.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  // KPI calculations (Candidatos)
  const totalCandidates = candidateList.length;
  const verifiedCandidates = candidateList.filter((c) => c.is_verified_by_admin).length;
  const unverifiedCandidates = candidateList.filter((c) => !c.is_verified_by_admin).length;
  const candidatesWithDocs = candidateList.filter(
    (c) => c.resume_url || c.diploma_url || c.cedula_url || c.judicial_url || c.medical_url
  ).length;

  // Filtered candidates list
  const filteredCandidates = candidateList.filter((cand) => {
    const matchesFilter =
      candidateFilter === "todos" ||
      (candidateFilter === "verificados" && cand.is_verified_by_admin) ||
      (candidateFilter === "sin_validar" && !cand.is_verified_by_admin);
    const matchesSearch =
      cand.full_name.toLowerCase().includes(candidateSearchTerm.toLowerCase()) ||
      cand.national_id.includes(candidateSearchTerm) ||
      cand.primary_role.toLowerCase().includes(candidateSearchTerm.toLowerCase()) ||
      cand.city.toLowerCase().includes(candidateSearchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const getStatusBadge = (status: SecurityStudyStatus) => {
    switch (status) {
      case "solicitado":
      case "pendiente":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50/80 text-blue-700 border border-blue-200/70">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            Solicitado (Pendiente)
          </span>
        );
      case "agendado":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50/80 text-amber-800 border border-amber-200/70">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Agendado
          </span>
        );
      case "en_proceso":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50/80 text-indigo-700 border border-indigo-200/70">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
            En Proceso
          </span>
        );
      case "aprobado":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50/80 text-emerald-700 border border-emerald-200/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Aprobado Sin Riesgo
          </span>
        );
      case "rechazado_riesgo":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-rose-50/80 text-rose-700 border border-rose-200/60">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            Riesgo Identificado
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {notification && (
        <div className="p-3.5 rounded-lg bg-slate-900 text-white text-xs font-medium flex items-center justify-between border border-slate-800 shadow-card">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.75} />
            <span>{notification}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-white text-xs ml-4"
          >
            Cerrar
          </button>
        </div>
      )}

      {errorNotification && (
        <div className="p-3.5 rounded-lg bg-rose-50 text-rose-800 text-xs font-medium flex items-center justify-between border border-rose-200 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
            <span>{errorNotification}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorNotification(null)}
            className="text-rose-600 hover:text-rose-800 text-xs ml-4"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Bandeja Operativa: Estudios de Seguridad y Validación de Personal
          </h1>
          <p className="text-xs text-slate-500 font-normal">
            Gestión de investigaciones de antecedentes, poligrafía B2B y validación documental oficial para otorgar sello a guardas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await Promise.all([loadOrdersFromSupabase(), loadCandidatesFromSupabase()]);
              setNotification("Bandeja operativa sincronizada con Supabase.");
              setTimeout(() => setNotification(null), 3000);
            }}
            className="h-9 px-4 rounded-full bg-white border border-slate-300 hover:bg-[#EAF3FA] text-[#0B3B70] text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm active:scale-[0.99]"
            title="Recargar órdenes y candidatos"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
            <span>Sincronizar</span>
          </button>
        </div>
      </div>

      {/* MODULE TABS: ESTUDIOS B2B vs VALIDACIÓN CANDIDATOS */}
      <div className="flex border-b border-slate-200/80 gap-2 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab("ordenes")}
          className={`pb-3 px-4 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 shrink-0 whitespace-nowrap ${
            activeTab === "ordenes"
              ? "border-[#0B3B70] text-[#0B3B70]"
              : "border-transparent text-slate-500 hover:text-[#0B3B70]"
          }`}
        >
          <Shield className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
          <span>Órdenes de Poligrafía & Visitas</span>
          <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-[#EAF3FA] text-[#0B3B70] font-bold">
            {totalOrders}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("candidatos")}
          className={`pb-3 px-4 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 shrink-0 whitespace-nowrap ${
            activeTab === "candidatos"
              ? "border-[#0B3B70] text-[#0B3B70]"
              : "border-transparent text-slate-500 hover:text-[#0B3B70]"
          }`}
        >
          <BadgeCheck className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
          <span>Validación de Candidatos & Documentos</span>
          <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-[#EAF3FA] text-[#0B3B70] font-bold">
            {totalCandidates}
          </span>
        </button>
      </div>

      {/* TAB 1: ÓRDENES DE ESTUDIOS DE SEGURIDAD */}
      {activeTab === "ordenes" && (
        <div className="space-y-6">
          {/* KPI BENTO GRID */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Total Órdenes</span>
                <span className="p-1.5 rounded-xl bg-[#EAF3FA] text-[#0B3B70]">
                  <FileCheck2 className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-[#0B3B70] tracking-tight tabular-nums">
                {totalOrders}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Radicadas por empresas</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Por Agendar</span>
                <span className="p-1.5 rounded-xl bg-blue-50 text-blue-600">
                  <Clock className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-blue-600 tracking-tight tabular-nums">
                {pendingScheduling}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Requieren cita inmediata</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">En Evaluación</span>
                <span className="p-1.5 rounded-xl bg-amber-50 text-amber-600">
                  <Shield className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-amber-600 tracking-tight tabular-nums">
                {inEvaluation}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">En polígrafo o visita</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Dictámenes Listos</span>
                <span className="p-1.5 rounded-xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-600 tracking-tight tabular-nums">
                {completedApproved}{" "}
                <span className="text-xs font-semibold text-rose-500">({completedRejected} no aptos)</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Informes emitidos</p>
            </div>
          </div>

          {/* FILTER & SEARCH BAR */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm space-y-3">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              {/* Search Input */}
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  placeholder="Buscar por candidato, cédula, empresa o cargo..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4] transition-colors"
                />
              </div>

              {/* Status Filter Chips */}
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { id: "todos", label: "Todos", count: totalOrders },
                  { id: "solicitado", label: "Solicitados", count: pendingScheduling },
                  { id: "agendado", label: "Agendados", count: orders.filter((o) => o.status === "agendado").length },
                  { id: "en_proceso", label: "En Proceso", count: orders.filter((o) => o.status === "en_proceso").length },
                  { id: "aprobado", label: "Aprobados", count: completedApproved },
                  { id: "rechazado_riesgo", label: "Con Riesgo", count: completedRejected },
                ].map((chip) => {
                  const active = selectedFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      onClick={() => setSelectedFilter(chip.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all border active:scale-[0.98] ${
                        active
                          ? "bg-[#0B3B70] border-[#0B3B70] text-white shadow-sm"
                          : "bg-white border-slate-200/90 text-slate-600 hover:bg-[#EAF3FA]/50 hover:text-[#0B3B70]"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`ml-1.5 text-[10px] tabular-nums font-mono px-1.5 py-0.5 rounded-full ${
                          active ? "bg-[#005DA4] text-white" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* HIGH DENSITY ORDERS TABLE */}
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200/90 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Candidato / Documento</th>
                    <th className="py-3 px-4">Empresa Solicitante</th>
                    <th className="py-3 px-4">Alcance</th>
                    <th className="py-3 px-4">Estado del Estudio</th>
                    <th className="py-3 px-4">Cita / Avance</th>
                    <th className="py-3 px-4">Informe PDF</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        No se encontraron órdenes para este filtro o criterio de búsqueda.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => (
                      <tr
                        key={order.id}
                        onClick={() => setSelectedOrderForDrawer(order)}
                        className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
                      >
                        {/* Candidate */}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 group-hover:text-slate-700 transition-colors flex items-center gap-1.5 flex-wrap">
                            <span>{order.candidate_name}</span>
                            {order.is_external_candidate && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                <UserCheck className="w-2.5 h-2.5 text-slate-500" strokeWidth={1.75} />
                                Externo
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            C.C. {order.national_id} · {order.job_title}
                          </div>
                        </td>

                        {/* Company */}
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                            <span>{order.company_name}</span>
                          </div>
                        </td>

                        {/* Scope (Dynamic) */}
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1">
                            {(order.include_background_check ??
                              order.include_background_study) && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                                Antecedentes
                              </span>
                            )}
                            {order.include_home_visit && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                                Visita
                              </span>
                            )}
                            {order.include_polygraph && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-50/80 text-amber-800 font-medium border border-amber-200/70">
                                Polígrafo
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Status Badge */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          {getStatusBadge(order.status)}
                        </td>

                        {/* Scheduled Date / Progress */}
                        <td className="py-3 px-4 text-slate-600 max-w-xs">
                          <div className="truncate text-xs font-medium tabular-nums">
                            {order.scheduled_date || "Por agendar"}
                          </div>
                        </td>

                        {/* PDF Report */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          {order.report_pdf_url ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSecureDocument(order.report_pdf_url);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                            >
                              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Descargar PDF</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-normal">
                              Pendiente
                            </span>
                          )}
                        </td>

                        {/* Action Button */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedOrderForDrawer(order);
                            }}
                            className="btn-secondary text-[11px] h-8 px-3 group-hover:border-slate-400"
                          >
                            Gestionar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VALIDACIÓN DE CANDIDATOS Y DOCUMENTOS */}
      {activeTab === "candidatos" && (
        <div className="space-y-6">
          {/* CANDIDATES KPI BENTO GRID */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Total Candidatos</span>
                <span className="p-1.5 rounded-xl bg-[#EAF3FA] text-[#0B3B70]">
                  <User className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-[#0B3B70] tracking-tight tabular-nums">
                {totalCandidates}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Registrados en la plataforma</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Perfiles Verificados</span>
                <span className="p-1.5 rounded-xl bg-emerald-50 text-emerald-600">
                  <BadgeCheck className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-600 tracking-tight tabular-nums">
                {verifiedCandidates}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Con sello oficial activo</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Sin Validar</span>
                <span className="p-1.5 rounded-xl bg-amber-50 text-amber-600">
                  <Clock className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-amber-600 tracking-tight tabular-nums">
                {unverifiedCandidates}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Pendientes de revisión</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Con Documentos</span>
                <span className="p-1.5 rounded-xl bg-blue-50 text-blue-600">
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-blue-600 tracking-tight tabular-nums">
                {candidatesWithDocs}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Archivos adjuntos cargados</p>
            </div>
          </div>

          {/* CANDIDATES FILTER & SEARCH BAR */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm space-y-3">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              {/* Search Input */}
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  placeholder="Buscar por nombre, cédula, cargo o ciudad..."
                  value={candidateSearchTerm}
                  onChange={(e) => setCandidateSearchTerm(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/20 focus:border-[#005DA4] transition-colors"
                />
              </div>

              {/* Status Filter Chips */}
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { id: "todos", label: "Todos", count: totalCandidates },
                  { id: "verificados", label: "Verificados", count: verifiedCandidates },
                  { id: "sin_validar", label: "Sin Validar", count: unverifiedCandidates },
                ].map((chip) => {
                  const active = candidateFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      onClick={() => setCandidateFilter(chip.id as any)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all border active:scale-[0.98] ${
                        active
                          ? "bg-[#0B3B70] border-[#0B3B70] text-white shadow-sm"
                          : "bg-white border-slate-200/90 text-slate-600 hover:bg-[#EAF3FA]/50 hover:text-[#0B3B70]"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`ml-1.5 text-[10px] tabular-nums font-mono px-1.5 py-0.5 rounded-full ${
                          active ? "bg-[#005DA4] text-white" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* CANDIDATES VERIFICATION TABLE */}
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200/90 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Candidato / Identificación</th>
                    <th className="py-3 px-4">Curso de Seguridad</th>
                    <th className="py-3 px-4">Documentos Verificables</th>
                    <th className="py-3 px-4">Sello Oficial</th>
                    <th className="py-3 px-4 text-right">Acción de Validación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCandidates.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        {isLoadingCandidates
                          ? "Cargando postulantes y documentos desde Supabase..."
                          : "No se encontraron candidatos para este criterio de búsqueda."}
                      </td>
                    </tr>
                  ) : (
                    filteredCandidates.map((cand) => (
                      <tr
                        key={cand.user_id}
                        className="hover:bg-slate-50/70 transition-colors group"
                      >
                        {/* Candidate & ID */}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{cand.full_name}</span>
                            {cand.is_verified_by_admin && (
                              <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            CC. {cand.national_id} • {cand.primary_role}
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                            {cand.city} {cand.locality ? `(${cand.locality})` : ""} • Tel: {cand.phone_whatsapp}
                          </div>
                        </td>

                        {/* Course & Credential */}
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800">
                            {cand.course_name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {cand.academy_name}
                          </div>
                          <div className="text-[10px] text-slate-600 font-mono tabular-nums mt-0.5">
                            Credencial: {cand.credential_number || "Por validar"}
                          </div>
                        </td>

                        {/* Verifiable Documents Links */}
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {cand.cedula_url ? (
                              <button
                                type="button"
                                onClick={() => openSecureDocument(cand.cedula_url)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-blue-50/80 text-blue-700 hover:bg-blue-100 transition-colors border border-blue-200/60"
                                title="Ver documento de identidad"
                              >
                                <FileText className="w-3 h-3" strokeWidth={1.75} />
                                <span>Cédula</span>
                              </button>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400">
                                Sin Cédula
                              </span>
                            )}

                            {cand.resume_url ? (
                              <button
                                type="button"
                                onClick={() => openSecureDocument(cand.resume_url)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-indigo-50/80 text-indigo-700 hover:bg-indigo-100 transition-colors border border-indigo-200/60"
                                title="Ver hoja de vida"
                              >
                                <Download className="w-3 h-3" strokeWidth={1.75} />
                                <span>Hoja de Vida</span>
                              </button>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400">
                                Sin HV
                              </span>
                            )}

                            {cand.diploma_url ? (
                              <button
                                type="button"
                                onClick={() => openSecureDocument(cand.diploma_url)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-amber-50/80 text-amber-800 hover:bg-amber-100 transition-colors border border-amber-200/60"
                                title="Ver diploma de curso"
                              >
                                <Award className="w-3 h-3" strokeWidth={1.75} />
                                <span>Diploma</span>
                              </button>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400">
                                Sin Diploma
                              </span>
                            )}

                            {cand.judicial_url && (
                              <button
                                type="button"
                                onClick={() => openSecureDocument(cand.judicial_url)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100 transition-colors border border-emerald-200/60"
                                title="Ver antecedentes judiciales"
                              >
                                <Shield className="w-3 h-3" strokeWidth={1.75} />
                                <span>Judicial</span>
                              </button>
                            )}

                            {cand.medical_url && (
                              <button
                                type="button"
                                onClick={() => openSecureDocument(cand.medical_url)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-rose-50/80 text-rose-700 hover:bg-rose-100 transition-colors border border-rose-200/60"
                                title="Ver examen médico"
                              >
                                <FileCheck2 className="w-3 h-3" strokeWidth={1.75} />
                                <span>Médico</span>
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Verification Status Badge */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          {cand.is_verified_by_admin ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50/80 text-emerald-700 border border-emerald-200/60">
                              <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                              Perfil Verificado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/80">
                              <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                              Sin Validar
                            </span>
                          )}
                        </td>

                        {/* Action Button */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {cand.is_verified_by_admin ? (
                            <button
                              type="button"
                              onClick={() => handleToggleCandidateVerification(cand)}
                              className="btn-secondary text-[11px] h-8 px-3 text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition-colors inline-flex items-center gap-1"
                              title="Revocar sello de verificación"
                            >
                              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Revocar Sello</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleCandidateVerification(cand)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[11px] h-8 px-3 rounded-md shadow-sm transition-colors inline-flex items-center gap-1"
                              title="Validar antecedentes y otorgar sello oficial"
                            >
                              <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Otorgar Sello</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER MODAL FOR MANAGING AND QUALIFYING STUDY */}
      <AdminStudyDrawerModal
        order={selectedOrderForDrawer}
        onClose={() => setSelectedOrderForDrawer(null)}
        onSaveOrder={handleSaveOrder}
      />
    </div>
  );
}
