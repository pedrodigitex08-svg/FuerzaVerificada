"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Shield,
  ShieldCheck,
  Download,
  Clock,
  CheckCircle2,
  Search,
  PlusCircle,
  X,
  ArrowRight,
  MapPin,
  UserCheck,
} from "lucide-react";
import { SecurityStudyStatus, SecurityStudyType } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import {
  OrderSecurityStudyModal,
  OrderSecurityStudySubmitPayload,
} from "@/components/empresa/OrderSecurityStudyModal";

interface SecurityOrder {
  id: string;
  candidate_name: string;
  national_id: string;
  evaluated_city: string | null;
  is_external_candidate: boolean;
  study_type: SecurityStudyType | string;
  service_label: string;
  include_polygraph: boolean;
  include_home_visit: boolean;
  include_background_check: boolean;
  notes: string | null;
  status: SecurityStudyStatus;
  scheduled_date: string;
  final_concept: string;
  report_pdf_url: string | null;
  created_at: string;
}

function getStudyServiceLabel(
  studyType?: string | null,
  flags?: {
    includePolygraph?: boolean;
    includeHomeVisit?: boolean;
    includeBackgroundCheck?: boolean;
  }
): string {
  switch (studyType) {
    case "combo_integral_poligrafo_visita":
      return "Combo Integral (Polígrafo + Visita + Antecedentes)";
    case "poligrafia_preempleo":
      return "Poligrafía Pre-empleo";
    case "visita_domiciliaria":
      return "Visita Domiciliaria con Fotos";
    case "verificacion_antecedentes":
      return "Verificación de Antecedentes y Credencial";
    default:
      if (flags?.includePolygraph && flags?.includeHomeVisit) {
        return "Combo Integral (Polígrafo + Visita + Antecedentes)";
      }
      if (flags?.includePolygraph) return "Poligrafía Pre-empleo";
      if (flags?.includeHomeVisit) return "Visita Domiciliaria con Fotos";
      if (flags?.includeBackgroundCheck) {
        return "Verificación de Antecedentes y Credencial";
      }
      return "Estudio de Confiabilidad";
  }
}

function extractRemainingCredits(rpcResult: any): number | null {
  if (!rpcResult || typeof rpcResult !== "object") return null;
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
      return val;
    }
  }
  return null;
}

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

export default function EmpresaEstudiosPage() {
  const [orders, setOrders] = useState<SecurityOrder[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [credits, setCredits] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("todos");
  const [isLoading, setIsLoading] = useState(true);

  // Modal State for OrderSecurityStudyModal (serviceScope="polygraph_visit")
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const loadSecurityOrders = useCallback(async () => {
    setIsLoading(true);
    const supabase = createClient();

    try {
      let currentCompanyId: string | null = null;
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        let { data: comp } = await supabase
          .from("companies")
          .select("id, company_name, credits_security_studies")
          .eq("owner_id", user.id)
          .maybeSingle();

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
                "Contacto Empresa",
              contact_phone:
                prof?.phone_whatsapp ||
                user.user_metadata?.phone ||
                "3000000000",
              city: "Bogotá D.C.",
              is_verified_company: false,
              plan_name: "basico",
              credits_security_studies: 0,
            })
            .select("id, company_name, credits_security_studies")
            .maybeSingle();

          if (createdComp) comp = createdComp;
        }

        if (comp?.id) {
          currentCompanyId = comp.id;
          setCompanyId(comp.id);
          const resolvedCredits = Number(comp.credits_security_studies ?? 0);
          setCredits(resolvedCredits);
          if (typeof window !== "undefined") {
            localStorage.setItem("fv_company_credits", String(resolvedCredits));
          }
        }
      }

      if (!currentCompanyId) {
        setOrders([]);
        setIsLoading(false);
        return;
      }

      // Consulta directa resiliente: filtrar únicamente Poligrafía, Visita Domiciliaria y Combo Integral
      const { data: rawOrdersData, error: ordersErr } = await supabase
        .from("security_study_orders")
        .select("*")
        .eq("company_id", currentCompanyId)
        .order("created_at", { ascending: false });

      const rawOrders =
        !ordersErr && Array.isArray(rawOrdersData)
          ? rawOrdersData.filter((row: any) => !isReliabilityStudyOrder(row))
          : [];

      if (rawOrders.length > 0) {
        const candIds = rawOrders
          .map((s: any) => s.candidate_id)
          .filter(Boolean);

        const [{ data: candProfs }, { data: profs }] = await Promise.all([
          candIds.length > 0
            ? supabase
                .from("candidate_profiles")
                .select("user_id, national_id, city")
                .in("user_id", candIds)
            : Promise.resolve({ data: [] as any[] }),
          candIds.length > 0
            ? supabase
                .from("profiles")
                .select("id, full_name, phone_whatsapp")
                .in("id", candIds)
            : Promise.resolve({ data: [] as any[] }),
        ]);

        const candMap = new Map(
          (candProfs || []).map((cp: any) => [cp.user_id, cp])
        );
        const profMap = new Map((profs || []).map((p: any) => [p.id, p]));

        setOrders(
          rawOrders.map((s: any) => {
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

            // 2. Fallback a perfil del candidato registrado
            if (!candName && p?.full_name) candName = p.full_name;
            if (!candNatId && cp?.national_id) candNatId = cp.national_id;

            // 3. Fallback retrocompatible para órdenes heredadas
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

            if (!candName) candName = "Evaluado en proceso";
            if (!candNatId) candNatId = "Por confirmar";

            const includePolygraph = Boolean(s.include_polygraph);
            const includeHomeVisit = Boolean(s.include_home_visit);
            const includeBackgroundCheck = Boolean(
              s.include_background_check ?? s.include_background_study
            );
            const serviceLabel = getStudyServiceLabel(s.study_type, {
              includePolygraph,
              includeHomeVisit,
              includeBackgroundCheck,
            });

            const dateDisplay = s.scheduled_date
              ? new Date(s.scheduled_date).toLocaleString("es-CO", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "En programación pericial";

            return {
              id: s.id,
              candidate_name: candName,
              national_id: candNatId,
              evaluated_city:
                (typeof s.evaluated_city === "string" && s.evaluated_city.trim()) ||
                cp?.city ||
                null,
              is_external_candidate: Boolean(
                s.is_external_candidate || !s.candidate_id
              ),
              study_type: s.study_type || "combo_integral_poligrafo_visita",
              service_label: serviceLabel,
              include_polygraph: includePolygraph,
              include_home_visit: includeHomeVisit,
              include_background_check: includeBackgroundCheck,
              notes:
                typeof s.notes === "string" && s.notes.trim()
                  ? s.notes.trim()
                  : null,
              status: (s.status as SecurityStudyStatus) || "solicitado",
              scheduled_date: dateDisplay,
              final_concept:
                (typeof s.final_concept === "string" && s.final_concept.trim()) ||
                "Pendiente de dictamen técnico del analista.",
              report_pdf_url: s.report_pdf_url || null,
              created_at: new Date(s.created_at).toLocaleDateString("es-CO"),
            };
          })
        );
      } else {
        setOrders([]);
      }
    } catch (err) {
      console.error("Error loading security study orders:", err);
      setOrders([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurityOrders();
  }, [loadSecurityOrders]);

  const handleConfirmPolygraphVisitOrder = async (
    payload: OrderSecurityStudySubmitPayload
  ) => {
    const evaluatedName = (payload.evaluated_name || "").trim();
    const cleanNatId = (payload.evaluated_national_id || "").trim();
    if (!evaluatedName || !cleanNatId) {
      throw new Error(
        "El nombre completo y la cédula del evaluado son obligatorios."
      );
    }

    const supabase = createClient();
    let activeCompanyId = companyId;
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!activeCompanyId && user) {
      const { data: comp } = await supabase
        .from("companies")
        .select("id, credits_security_studies")
        .eq("owner_id", user.id)
        .maybeSingle();

      if (comp?.id) {
        activeCompanyId = comp.id;
        setCompanyId(comp.id);
        setCredits(Number(comp.credits_security_studies ?? 0));
      }
    }

    if (!activeCompanyId) {
      throw new Error(
        "No se pudo identificar tu empresa autenticada para radicar la orden."
      );
    }

    // Verificar si la cédula corresponde a un candidato registrado en la plataforma
    const { data: candMatch } = await supabase
      .from("candidate_profiles")
      .select("user_id")
      .eq("national_id", cleanNatId)
      .maybeSingle();

    const matchedCandidateId = candMatch?.user_id || null;
    const isExternal = !matchedCandidateId;

    const { data: rpcRawData, error: rpcError } = await supabase.rpc(
      "create_security_study_order",
      {
        p_company_id: activeCompanyId,
        p_study_type: payload.study_type,
        p_candidate_id: matchedCandidateId,
        p_application_id: null,
        p_is_external: isExternal,
        p_evaluated_name: evaluatedName,
        p_evaluated_national_id: cleanNatId,
        p_evaluated_phone: payload.evaluated_phone?.trim() || null,
        p_evaluated_city: payload.evaluated_city?.trim() || null,
        p_notes: payload.notes?.trim() || null,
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

      if (/insuficien|cr[eé]dito|saldo|credit/i.test(rawErrMsg)) {
        setCredits(0);
      }
      throw new Error(
        rawErrMsg ||
          "No fue posible radicar la solicitud de Poligrafía / Visita en este momento."
      );
    }

    let nextCredits = extractRemainingCredits(rpcResult);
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
          : Math.max(credits - 1, 0);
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

    await loadSecurityOrders();

    setSuccessToast(
      `Orden radicada con éxito para ${evaluatedName}. Créditos restantes: ${nextCredits}.`
    );
    setTimeout(() => setSuccessToast(null), 4500);
  };

  const inProgressStatuses: SecurityStudyStatus[] = [
    "solicitado",
    "pendiente",
    "agendado",
    "en_proceso",
  ];

  const filtered = orders.filter((o) => {
    const q = searchTerm.toLowerCase();
    const matchSearch =
      o.candidate_name.toLowerCase().includes(q) ||
      o.national_id.toLowerCase().includes(q) ||
      o.service_label.toLowerCase().includes(q) ||
      (o.evaluated_city || "").toLowerCase().includes(q);
    const matchStatus =
      selectedFilter === "todos" ||
      (selectedFilter === "en_proceso"
        ? inProgressStatuses.includes(o.status)
        : o.status === selectedFilter);
    return matchSearch && matchStatus;
  });

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {successToast && (
        <div className="p-4 rounded-xl bg-[#005DA4] text-white text-xs font-semibold flex items-center justify-between shadow-md border border-blue-800">
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="w-4 h-4 text-emerald-300 shrink-0"
              strokeWidth={1.75}
            />
            <span>{successToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessToast(null)}
            aria-label="Cerrar notificación"
            className="text-blue-200 hover:text-white ml-4"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Poligrafía & Visitas Domiciliarias
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EFF6FF] px-2.5 py-0.5 rounded-full border border-blue-200/70 whitespace-nowrap">
              <Shield className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              Filtro Final Post-Entrevista
            </span>
          </div>
          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            Bandeja exclusiva para Poligrafía Pre-empleo, Visita Domiciliaria con registro fotográfico y Combo Integral de seguridad.
          </p>
          <div className="pt-0.5">
            <Link
              href="/empresa/confiabilidad"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005DA4] hover:text-[#004882] whitespace-nowrap transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>¿Buscas Estudios de Confiabilidad? Ir a Confiabilidad</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs h-10 px-4 font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-white shrink-0" strokeWidth={1.75} />
            <span>Solicitar Poligrafía o Visita</span>
          </button>

          <Link
            href="/precios-empresas"
            className="rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-blue-200/70 text-xs h-10 px-3.5 font-semibold inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap transition-colors"
          >
            <Shield className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
            <span>Recargar Créditos ({credits} disp.)</span>
          </Link>
        </div>
      </div>

      {/* KPI BENTO STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
            Total Evaluados
          </span>
          <span className="text-2xl font-bold tracking-tight font-mono text-slate-900 tabular-nums mt-1 block">
            {orders.length}
          </span>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
            En Proceso / Agendados
          </span>
          <span className="text-2xl font-bold tracking-tight font-mono text-amber-600 tabular-nums mt-1 block">
            {orders.filter((o) => inProgressStatuses.includes(o.status)).length}
          </span>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
            Aprobados Sin Riesgo
          </span>
          <span className="text-2xl font-bold tracking-tight font-mono text-emerald-700 tabular-nums mt-1 block">
            {orders.filter((o) => o.status === "aprobado").length}
          </span>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
            Riesgo Detectado
          </span>
          <span className="text-2xl font-bold tracking-tight font-mono text-rose-600 tabular-nums mt-1 block">
            {orders.filter((o) => o.status === "rechazado_riesgo").length}
          </span>
        </div>
      </div>

      {/* FILTER & SEARCH EN PÍLDORA */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-4 top-3.5"
            strokeWidth={1.75}
          />
          <input
            type="text"
            placeholder="Buscar por evaluado, cédula o servicio..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-11 bg-white border border-slate-300 rounded-full pl-11 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 shadow-sm transition-all"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto w-full sm:w-auto scrollbar-none">
          {[
            { key: "todos", label: "Todos" },
            { key: "aprobado", label: "Aprobados" },
            { key: "en_proceso", label: "En Proceso" },
            { key: "rechazado_riesgo", label: "Riesgo Detectado" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setSelectedFilter(f.key)}
              className={`h-10 px-4 rounded-full text-xs font-semibold whitespace-nowrap border transition-all ${
                selectedFilter === f.key
                  ? "bg-[#0B3B70] text-white border-[#0B3B70] shadow-sm"
                  : "bg-white text-slate-700 border-slate-200 hover:border-[#005DA4] hover:bg-[#EAF3FA]/30"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* ORDERS LIST OR CLEAN EMPTY STATE */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-sm">
          <div className="w-8 h-8 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-slate-600">
            Cargando estudios periciales...
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-sm">
          <Shield
            className="w-10 h-10 mx-auto mb-3 text-slate-300"
            strokeWidth={1.75}
          />
          <h3 className="text-base font-bold tracking-tight text-slate-900">
            {searchTerm || selectedFilter !== "todos"
              ? "No se encontraron evaluaciones con ese criterio"
              : "No has solicitado pruebas de poligrafía ni visitas domiciliarias todavía"}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {searchTerm || selectedFilter !== "todos"
              ? "Intenta con otro número de documento o cambia el filtro de estado."
              : "Solicita Poligrafía Pre-empleo, Visita Domiciliaria o Combo Integral para tus finalistas desde este panel o desde la bandeja ATS de tus vacantes."}
          </p>
          {!searchTerm && selectedFilter === "todos" && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs h-9 px-4 font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-white" strokeWidth={1.75} />
                <span>Solicitar Poligrafía o Visita</span>
              </button>
              <Link
                href="/empresa/confiabilidad"
                className="rounded-lg bg-[#EFF6FF] hover:bg-blue-100/80 text-[#005DA4] border border-blue-200/70 text-xs h-9 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Ir a Estudios de Confiabilidad</span>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const includedItems = [
              order.include_background_check && "Antecedentes y SuperVigilancia",
              order.include_home_visit && "Visita Domiciliaria con Fotos",
              order.include_polygraph && "Examen Poligráfico APA",
            ].filter(Boolean) as string[];

            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 hover:border-[#005DA4] transition-all"
              >
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base font-bold tracking-tight text-slate-900">
                        {order.candidate_name}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        C.C. {order.national_id}
                      </span>
                      {order.is_external_candidate && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          <UserCheck className="w-3 h-3 text-slate-500" strokeWidth={1.75} />
                          Externo
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          order.status === "aprobado"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : order.status === "rechazado_riesgo"
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full inline-block mr-1.5 ${
                            order.status === "aprobado"
                              ? "bg-emerald-500"
                              : order.status === "rechazado_riesgo"
                              ? "bg-rose-500"
                              : "bg-amber-500"
                          }`}
                        />
                        {order.status === "aprobado"
                          ? "Aprobado Sin Riesgo"
                          : order.status === "rechazado_riesgo"
                          ? "Riesgo Detectado"
                          : order.status === "agendado"
                          ? "Agendado"
                          : "En Proceso Pericial"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        Servicio:{" "}
                        <strong className="text-slate-800 font-semibold">
                          {order.service_label}
                        </strong>
                      </span>
                      {order.evaluated_city && (
                        <span className="inline-flex items-center gap-1">
                          ·
                          <MapPin className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                          {order.evaluated_city}
                        </span>
                      )}
                      <span>· Solicitud: {order.created_at}</span>
                    </div>
                  </div>

                  {order.report_pdf_url && (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(order.report_pdf_url)}
                      className="rounded-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs h-9 px-4 font-semibold self-start sm:self-auto inline-flex items-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Download
                        className="w-4 h-4 text-emerald-600"
                        strokeWidth={1.75}
                      />
                      <span>Descargar Dictamen (PDF)</span>
                    </button>
                  )}
                </div>

                {/* Final Concept Box */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
                    Dictamen Técnico del Analista:
                  </span>
                  <p className="text-slate-700 leading-relaxed font-medium">
                    {order.final_concept}
                  </p>
                  {order.notes && (
                    <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                      <strong className="font-semibold text-slate-600">
                        Observaciones de la solicitud:
                      </strong>{" "}
                      {order.notes}
                    </p>
                  )}
                  <div className="text-[11px] text-slate-500 pt-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                    <span>{order.scheduled_date}</span>
                  </div>
                </div>

                {/* Dynamic Checklist of Included Sub-Services */}
                {includedItems.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs pt-2 border-t border-slate-100 text-slate-600 font-semibold">
                    {includedItems.map((label) => (
                      <div key={label} className="flex items-center gap-2">
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL EXCLUSIVO DE POLIGRAFÍA & VISITAS */}
      <OrderSecurityStudyModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        candidateName=""
        candidateNationalId=""
        candidateRole=""
        availableCredits={credits}
        contextBadge="Poligrafía & Visitas"
        companyId={companyId}
        candidateId={null}
        applicationId={null}
        serviceScope="polygraph_visit"
        defaultStudyType="combo_integral_poligrafo_visita"
        allowManualCandidateInput={true}
        onConfirmOrder={handleConfirmPolygraphVisitOrder}
      />
    </div>
  );
}
