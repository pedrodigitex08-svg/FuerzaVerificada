"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Shield,
  ShieldCheck,
  FileCheck2,
  Clock,
  CheckCircle2,
  Search,
  Building2,
  Download,
  RefreshCw,
  UserCheck,
  Users,
  AlertTriangle,
  SlidersHorizontal,
} from "lucide-react";
import {
  SecurityStudyStatus,
  AdminSecurityStudyOrderItem as DemoSecurityOrder,
} from "@/types/database";
import { AdminStudyDrawerModal } from "@/components/admin/AdminStudyDrawerModal";
import { NotificationBell } from "@/components/public/NotificationBell";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";

type AdminServiceQueueTab = "todas" | "confiabilidad" | "poligrafia_visitas";

function isReliabilityStudyOrder(order: {
  study_type?: string | null;
  include_background_check?: boolean | null;
  include_background_study?: boolean | null;
  include_polygraph?: boolean | null;
  include_home_visit?: boolean | null;
}): boolean {
  if (order.study_type === "verificacion_antecedentes") return true;
  const hasBg = Boolean(
    order.include_background_check ?? order.include_background_study
  );
  const hasPoly = Boolean(order.include_polygraph);
  const hasVisit = Boolean(order.include_home_visit);
  return hasBg && !hasPoly && !hasVisit;
}

export default function AdminEstudiosPage() {
  const [orders, setOrders] = useState<DemoSecurityOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [adminUserId, setAdminUserId] = useState<string | null>(null);
  const [serviceQueueTab, setServiceQueueTab] =
    useState<AdminServiceQueueTab>("todas");
  const [selectedFilter, setSelectedFilter] = useState<string>("todos");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [errorNotification, setErrorNotification] = useState<string | null>(null);

  const loadOrdersFromSupabase = useCallback(async () => {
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
          if (
            cs.candidate_id &&
            cs.certificate_file_url &&
            !diplomaMap.has(cs.candidate_id)
          ) {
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
        setIsLoading(false);
        return;
      }
    } catch (err) {
      console.error("Error loading orders from Supabase:", err);
    }

    setOrders([]);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadOrdersFromSupabase();

    let isMounted = true;
    async function loadSessionUser() {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (isMounted && session?.user?.id) {
          setAdminUserId(session.user.id);
        }
      } catch {}
    }
    loadSessionUser();
    return () => {
      isMounted = false;
    };
  }, [loadOrdersFromSupabase]);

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

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("fv_studies_updated"));
    }

    setNotification(
      `Orden #${updated.id.slice(0, 8)} actualizada en Supabase. El dictamen ya está disponible para ${updated.company_name}.`
    );
    setTimeout(() => setNotification(null), 4000);
  };

  // Service queue split counts
  const reliabilityOrders = orders.filter((o) => isReliabilityStudyOrder(o));
  const polygraphVisitOrders = orders.filter(
    (o) => !isReliabilityStudyOrder(o)
  );
  const scopedOrders =
    serviceQueueTab === "confiabilidad"
      ? reliabilityOrders
      : serviceQueueTab === "poligrafia_visitas"
      ? polygraphVisitOrders
      : orders;

  // KPI calculations (Órdenes reales de la cola activa)
  const totalOrders = scopedOrders.length;
  const pendingScheduling = scopedOrders.filter(
    (o) => o.status === "solicitado" || (o.status as any) === "pendiente"
  ).length;
  const inEvaluation = scopedOrders.filter(
    (o) => o.status === "agendado" || o.status === "en_proceso"
  ).length;
  const completedApproved = scopedOrders.filter(
    (o) => o.status === "aprobado"
  ).length;
  const completedRejected = scopedOrders.filter(
    (o) => o.status === "rechazado_riesgo"
  ).length;
  const totalEmitted = completedApproved + completedRejected;

  // Filtered orders list
  const filteredOrders = scopedOrders.filter((order) => {
    const isPendingOrSolicitado =
      order.status === "solicitado" || (order.status as any) === "pendiente";
    const matchesFilter =
      selectedFilter === "todos" ||
      order.status === selectedFilter ||
      (selectedFilter === "solicitado" && isPendingOrSolicitado);
    const term = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !term ||
      order.candidate_name.toLowerCase().includes(term) ||
      order.national_id.toLowerCase().includes(term) ||
      order.company_name.toLowerCase().includes(term) ||
      order.job_title.toLowerCase().includes(term);
    return matchesFilter && matchesSearch;
  });

  // Resolve active order for inline panel (auto-selects first visible order on desktop xl:)
  const explicitSelectedOrder = selectedOrderId
    ? orders.find((o) => o.id === selectedOrderId) || null
    : null;
  const activeInlineOrder =
    (explicitSelectedOrder &&
    filteredOrders.some((o) => o.id === explicitSelectedOrder.id)
      ? explicitSelectedOrder
      : filteredOrders[0]) || null;

  const activeModalOrder = mobileDrawerOpen ? explicitSelectedOrder : null;

  const handleSelectOrder = (order: DemoSecurityOrder) => {
    setSelectedOrderId(order.id);
    setMobileDrawerOpen(true);
  };

  const handleSync = async () => {
    setIsSyncing(true);
    await loadOrdersFromSupabase();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("fv_studies_updated"));
    }
    setIsSyncing(false);
    setNotification("Bandeja de estudios sincronizada con Supabase.");
    setTimeout(() => setNotification(null), 3000);
  };

  const getStatusBadge = (status: SecurityStudyStatus) => {
    switch (status) {
      case "solicitado":
      case "pendiente":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            Solicitado
          </span>
        );
      case "agendado":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-[#005DA4] border border-blue-200/70 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-[#005DA4] shrink-0" />
            Agendado
          </span>
        );
      case "en_proceso":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/70 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            En Proceso
          </span>
        );
      case "aprobado":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            Favorable
          </span>
        );
      case "rechazado_riesgo":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-rose-50 text-rose-800 border border-rose-200/70 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
            Riesgo
          </span>
        );
      default:
        return null;
    }
  };

  const filterTabs = [
    { id: "todos", label: "Todos", count: totalOrders },
    { id: "solicitado", label: "Solicitados", count: pendingScheduling },
    {
      id: "agendado",
      label: "Agendados",
      count: scopedOrders.filter((o) => o.status === "agendado").length,
    },
    {
      id: "en_proceso",
      label: "En Proceso",
      count: scopedOrders.filter((o) => o.status === "en_proceso").length,
    },
    { id: "aprobado", label: "Aprobados", count: completedApproved },
    { id: "rechazado_riesgo", label: "Riesgo", count: completedRejected },
  ];

  const queueTabs: Array<{
    id: AdminServiceQueueTab;
    label: string;
    count: number;
  }> = [
    { id: "todas", label: "Todas", count: orders.length },
    {
      id: "confiabilidad",
      label: "Estudios de Confiabilidad",
      count: reliabilityOrders.length,
    },
    {
      id: "poligrafia_visitas",
      label: "Poligrafía & Visitas",
      count: polygraphVisitOrders.length,
    },
  ];

  return (
    <div className="min-w-0 flex flex-col">
      {/* STICKY WHITE MODULE HEADER */}
      <header className="sticky top-0 z-20 min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 leading-tight">
            Centro de Estudios de Confiabilidad
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Poligrafía, visitas domiciliarias y validación de antecedentes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {/* Compact Search */}
          <div className="relative flex-1 sm:flex-initial sm:w-64 min-w-[200px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              placeholder="Nombre, cédula o empresa..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Buscar órdenes por nombre, cédula o empresa"
              className="w-full h-9 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] transition-colors"
            />
          </div>

          {/* Real NotificationBell (desktop only to avoid duplicating mobile top bar bell) */}
          {adminUserId && (
            <div className="hidden lg:flex items-center shrink-0">
              <NotificationBell userId={adminUserId} />
            </div>
          )}

          {/* Discreet Sync Button */}
          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing}
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
            title="Sincronizar órdenes con Supabase"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-slate-500 ${
                isSyncing ? "animate-spin" : ""
              }`}
              strokeWidth={1.75}
            />
            <span>Sincronizar</span>
          </button>

          {/* Direct Cross-Module Link */}
          <Link
            href="/admin/verificacion"
            className="h-9 px-3 rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 border border-blue-200/70 text-[#005DA4] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Verificación Documental</span>
          </Link>
        </div>
      </header>

      {/* PAGE CONTENT */}
      <div className="px-4 sm:px-6 py-6 space-y-6 min-w-0">
        {/* Notifications */}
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

        {errorNotification && (
          <div className="p-3.5 rounded-xl bg-rose-50 text-rose-800 text-xs font-medium flex items-center justify-between gap-3 border border-rose-200/70">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle
                className="w-4 h-4 text-rose-600 shrink-0"
                strokeWidth={1.75}
              />
              <span>{errorNotification}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorNotification(null)}
              className="text-rose-700 hover:text-rose-900 text-xs font-semibold whitespace-nowrap"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* ROW OF 4 OPERATIONAL KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1: Solicitados / Por Agendar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Solicitados / Por Agendar
              </span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
              {pendingScheduling}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Requieren programación de cita
            </p>
          </div>

          {/* KPI 2: En Proceso / Agendados */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                En Proceso / Agendados
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
              {inEvaluation}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              En polígrafo, visita o análisis
            </p>
          </div>

          {/* KPI 3: Total Órdenes */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Total Órdenes
              </span>
              <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
              {totalOrders}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Radicadas por empresas cliente
            </p>
          </div>

          {/* KPI 4: Dictámenes Emitidos */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Dictámenes Emitidos
              </span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
              {totalEmitted}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              <span className="text-emerald-700 font-medium">
                {completedApproved} favorables
              </span>
              {completedRejected > 0 ? (
                <>
                  {" · "}
                  <span className="text-rose-700 font-medium">
                    {completedRejected} con riesgo
                  </span>
                </>
              ) : (
                " · Sin hallazgos de riesgo"
              )}
            </p>
          </div>
        </div>

        {/* SERVICE QUEUE TABS: TODAS | ESTUDIOS DE CONFIABILIDAD | POLIGRAFÍA & VISITAS */}
        <div className="bg-white border border-slate-200 rounded-xl p-1.5 inline-flex flex-wrap items-center gap-1.5">
          {queueTabs.map((tab) => {
            const isActive = serviceQueueTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setServiceQueueTab(tab.id)}
                className={`h-9 px-3.5 rounded-lg text-xs inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#005DA4] text-white font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                }`}
              >
                {tab.id === "confiabilidad" ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                ) : tab.id === "poligrafia_visitas" ? (
                  <Shield className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                ) : (
                  <FileCheck2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                )}
                <span>{tab.label}</span>
                <span
                  className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                    isActive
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

        {/* MAIN OPERATIONAL AREA: TABLE + RIGHT INSPECTOR PANEL */}
        <div className="flex flex-col xl:flex-row items-start gap-6 min-w-0">
          {/* LEFT: FILTER TABS & ORDERS TABLE */}
          <section className="w-full xl:flex-1 min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Table Top Filter Bar */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Filtrar órdenes por estado"
              >
                {filterTabs.map((tab) => {
                  const active = selectedFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedFilter(tab.id)}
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
                {filteredOrders.length}{" "}
                {filteredOrders.length === 1 ? "orden" : "órdenes"}
              </span>
            </div>

            {/* Responsive Table */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Evaluado</th>
                    <th className="py-3 px-4">Empresa</th>
                    <th className="py-3 px-4">Alcance</th>
                    <th className="py-3 px-4">Fecha Cita</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 px-4 text-center text-slate-500 text-xs"
                      >
                        Cargando órdenes de estudios desde Supabase...
                      </td>
                    </tr>
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 px-4 text-center text-slate-500 text-xs"
                      >
                        No se encontraron órdenes para este filtro o criterio de
                        búsqueda.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => {
                      const isRowActive = activeInlineOrder?.id === order.id;
                      return (
                        <tr
                          key={order.id}
                          onClick={() => handleSelectOrder(order)}
                          className={`transition-colors cursor-pointer ${
                            isRowActive
                              ? "bg-slate-50"
                              : "bg-white hover:bg-slate-50/70"
                          }`}
                        >
                          {/* Evaluado */}
                          <td
                            className={`py-3.5 px-4 border-l-2 ${
                              isRowActive
                                ? "border-l-[#005DA4]"
                                : "border-l-transparent"
                            }`}
                          >
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{order.candidate_name}</span>
                              {order.is_external_candidate ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                                  <UserCheck
                                    className="w-2.5 h-2.5 text-slate-500"
                                    strokeWidth={1.75}
                                  />
                                  Externo
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#EFF6FF] text-[#005DA4] border border-blue-200/70 whitespace-nowrap">
                                  <Users
                                    className="w-2.5 h-2.5 text-[#005DA4]"
                                    strokeWidth={1.75}
                                  />
                                  Postulante
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              C.C. {order.national_id}
                            </div>
                          </td>

                          {/* Empresa */}
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-slate-800 flex items-center gap-1.5">
                              <Building2
                                className="w-3.5 h-3.5 text-slate-400 shrink-0"
                                strokeWidth={1.75}
                              />
                              <span className="truncate max-w-[180px]">
                                {order.company_name}
                              </span>
                            </div>
                          </td>

                          {/* Alcance */}
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap items-center gap-1">
                              {(order.include_background_check ??
                                order.include_background_study) && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium whitespace-nowrap">
                                  Antecedentes
                                </span>
                              )}
                              {order.include_home_visit && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium whitespace-nowrap">
                                  Visita
                                </span>
                              )}
                              {order.include_polygraph && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-blue-50 text-[#005DA4] border border-blue-200/70 font-medium whitespace-nowrap">
                                  Polígrafo
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Fecha Cita */}
                          <td className="py-3.5 px-4">
                            <div className="text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                              {order.scheduled_date || "Por agendar"}
                            </div>
                            {order.report_pdf_url && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openSecureDocument(order.report_pdf_url);
                                }}
                                className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline whitespace-nowrap"
                              >
                                <Download
                                  className="w-3 h-3 shrink-0"
                                  strokeWidth={1.75}
                                />
                                <span>Informe PDF</span>
                              </button>
                            )}
                          </td>

                          {/* Estado */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {getStatusBadge(order.status)}
                          </td>

                          {/* Acción */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectOrder(order);
                              }}
                              className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                                isRowActive
                                  ? "bg-[#EFF6FF] text-[#005DA4] border-blue-200/70 font-semibold"
                                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                              }`}
                            >
                              Gestionar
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

          {/* RIGHT: INLINE STUDY MANAGEMENT PANEL ON DESKTOP (xl:) */}
          <aside className="hidden xl:block w-[420px] shrink-0 sticky top-20">
            {activeInlineOrder ? (
              <AdminStudyDrawerModal
                variant="inline"
                order={activeInlineOrder}
                onClose={() => setSelectedOrderId(null)}
                onSaveOrder={handleSaveOrder}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2.5">
                <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                  <SlidersHorizontal className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Selecciona una orden para gestionar
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Haz clic en cualquier orden de la tabla para agendar cita,
                  cargar el informe pericial PDF y emitir el dictamen.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* ACCESSIBLE MODAL DRAWER ON SCREENS < xl */}
      <div className="xl:hidden">
        <AdminStudyDrawerModal
          variant="modal"
          order={activeModalOrder}
          onClose={() => setMobileDrawerOpen(false)}
          onSaveOrder={handleSaveOrder}
        />
      </div>
    </div>
  );
}
