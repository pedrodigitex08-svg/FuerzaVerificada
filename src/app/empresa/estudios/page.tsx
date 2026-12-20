"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Shield,
  Download,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  MessageCircle,
  PlusCircle,
  X,
  Lock,
  ArrowRight,
  MapPin,
  UserCheck,
} from "lucide-react";
import { SecurityStudyStatus, SecurityStudyType } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";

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

export default function EmpresaEstudiosPage() {
  const [orders, setOrders] = useState<SecurityOrder[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("Empresa de Seguridad");
  const [salesNumber, setSalesNumber] = useState<string>(
    DEFAULT_WHATSAPP_SALES_NUMBER
  );
  const [credits, setCredits] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("todos");
  const [isLoading, setIsLoading] = useState(true);

  // Modal State for new study request
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isNoCreditsModalOpen, setIsNoCreditsModalOpen] = useState(false);
  const [formCandName, setFormCandName] = useState("");
  const [formNationalId, setFormNationalId] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formStudyType, setFormStudyType] = useState<SecurityStudyType>(
    "combo_integral_poligrafo_visita"
  );
  const [formCity, setFormCity] = useState("Bogotá D.C.");
  const [formNotes, setFormNotes] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const loadSecurityOrders = useCallback(async () => {
    setIsLoading(true);
    const supabase = createClient();

    fetchOfficialWhatsAppSalesNumber(supabase)
      .then((officialPhone) => {
        if (officialPhone) setSalesNumber(officialPhone);
      })
      .catch(() => {});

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
          if (comp.company_name?.trim()) {
            setCompanyName(comp.company_name.trim());
          }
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

      // Consulta directa resiliente (candidate_id es nullable para evaluados externos)
      const { data: rawOrdersData, error: ordersErr } = await supabase
        .from("security_study_orders")
        .select("*")
        .eq("company_id", currentCompanyId)
        .order("created_at", { ascending: false });

      const rawOrders = !ordersErr && Array.isArray(rawOrdersData) ? rawOrdersData : [];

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

  useEffect(() => {
    if (!isModalOpen && !isNoCreditsModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submittingOrder) {
        setIsModalOpen(false);
        setIsNoCreditsModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModalOpen, isNoCreditsModalOpen, submittingOrder]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCandName.trim() || !formNationalId.trim()) return;

    if (credits <= 0) {
      setIsModalOpen(false);
      setIsNoCreditsModalOpen(true);
      return;
    }

    setSubmittingOrder(true);
    setFormError(null);
    const supabase = createClient();

    try {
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
        setFormError(
          "No se pudo identificar tu empresa autenticada para radicar la orden."
        );
        return;
      }

      // Verificar si la cédula corresponde a un candidato registrado en la plataforma
      const cleanNatId = formNationalId.trim();
      const { data: candMatch } = await supabase
        .from("candidate_profiles")
        .select("user_id")
        .eq("national_id", cleanNatId)
        .maybeSingle();

      const matchedCandidateId = candMatch?.user_id || null;
      const isExternal = !matchedCandidateId;

      // RPC atómica: valida saldo, descuenta 1 crédito, registra auditoría y crea orden
      const { data: rpcRawData, error: rpcError } = await supabase.rpc(
        "create_security_study_order",
        {
          p_company_id: activeCompanyId,
          p_study_type: formStudyType,
          p_candidate_id: matchedCandidateId,
          p_application_id: null,
          p_is_external: isExternal,
          p_evaluated_name: formCandName.trim(),
          p_evaluated_national_id: cleanNatId,
          p_evaluated_phone: formPhone.trim() || null,
          p_evaluated_city: formCity.trim() || null,
          p_notes: formNotes.trim() || null,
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

        console.error("Error creating security order via RPC:", rpcError || rpcResult);

        if (/insuficien|cr[eé]dito|saldo|credit/i.test(rawErrMsg)) {
          setCredits(0);
          setIsModalOpen(false);
          setIsNoCreditsModalOpen(true);
          return;
        }

        setFormError(
          rawErrMsg ||
            "No fue posible radicar la solicitud de estudio en este momento. Verifica los datos e intenta nuevamente."
        );
        return;
      }

      // Sincronizar saldo real desde la respuesta RPC o consulta de lectura a companies
      let nextCredits = extractRemainingCredits(rpcResult);
      if (nextCredits === null) {
        const { data: refreshedComp } = await supabase
          .from("companies")
          .select("credits_security_studies")
          .eq("id", activeCompanyId)
          .maybeSingle();
        nextCredits =
          refreshedComp && typeof refreshedComp.credits_security_studies === "number"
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

      const evaluatedLabel = formCandName.trim();
      setIsModalOpen(false);
      setFormCandName("");
      setFormNationalId("");
      setFormPhone("");
      setFormStudyType("combo_integral_poligrafo_visita");
      setFormNotes("");
      setFormError(null);

      await loadSecurityOrders();

      setSuccessToast(
        `Orden radicada con éxito para ${evaluatedLabel}. Créditos restantes: ${nextCredits}.`
      );
      setTimeout(() => setSuccessToast(null), 4500);
    } catch (err) {
      console.error("Error creating security order:", err);
      setFormError(
        "Ocurrió un error inesperado al radicar la orden. Intenta nuevamente."
      );
    } finally {
      setSubmittingOrder(false);
    }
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

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    packageType: "Estudios de Seguridad y Poligrafía",
  });

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {successToast && (
        <div className="p-4 rounded-2xl bg-[#0B3B70] text-white text-xs font-semibold flex items-center justify-between shadow-md border border-slate-700">
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="w-4 h-4 text-emerald-400 shrink-0"
              strokeWidth={1.75}
            />
            <span>{successToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessToast(null)}
            aria-label="Cerrar notificación"
            className="text-slate-300 hover:text-white ml-4"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Centro de Estudios de Seguridad & Poligrafía
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] px-2.5 py-0.5 rounded-full border border-[#D5E6F5]">
              <Shield className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              Confiabilidad B2B
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Bandeja de dictámenes periciales: antecedentes judiciales, visitas domiciliarias y reportes de polígrafo para candidatos internos o externos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              if (credits > 0) {
                setIsModalOpen(true);
              } else {
                setIsNoCreditsModalOpen(true);
              }
            }}
            className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-10 px-5 font-semibold inline-flex items-center gap-2 transition-colors shadow-sm"
          >
            <PlusCircle className="w-4 h-4 text-white" strokeWidth={1.75} />
            <span>Solicitar Estudio / Polígrafo</span>
          </button>

          <Link
            href="/precios-empresas"
            className="rounded-full bg-[#EAF3FA] hover:bg-[#D5E6F5] text-[#0B3B70] border border-[#D5E6F5] text-xs h-10 px-4 font-semibold inline-flex items-center gap-1.5 tabular-nums transition-colors shadow-sm"
          >
            <Shield className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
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
              : "No has solicitado estudios de confiabilidad ni pruebas de poligrafía todavía"}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {searchTerm || selectedFilter !== "todos"
              ? "Intenta con otro número de documento o cambia el filtro de estado."
              : "Solicita estudios de seguridad, antecedentes periciales o pruebas de poligrafía para tus aspirantes desde este panel o directamente desde la bandeja ATS de tus vacantes."}
          </p>
          {!searchTerm && selectedFilter === "todos" && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  if (credits > 0) {
                    setIsModalOpen(true);
                  } else {
                    setIsNoCreditsModalOpen(true);
                  }
                }}
                className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-9 px-5 font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
              >
                <PlusCircle className="w-4 h-4 text-white" strokeWidth={1.75} />
                <span>Solicitar mi primer estudio</span>
              </button>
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

      {/* MODAL SOLICITUD DE NUEVO ESTUDIO */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Solicitar nuevo estudio de seguridad y poligrafía"
          onClick={() => {
            if (!submittingOrder) setIsModalOpen(false);
          }}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl p-6 sm:p-7 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-base font-bold tracking-tight text-slate-900">
                    Solicitar Estudio de Seguridad & Poligrafía
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Créditos disponibles: {credits} estudio(s) · Costo: 1 crédito
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingOrder}
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar modal de solicitud"
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCreateOrder} className="space-y-4">
              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                  />
                  <div className="space-y-1">
                    <strong className="block font-semibold">Error de Registro</strong>
                    <p className="leading-relaxed">{formError}</p>
                  </div>
                </div>
              )}

              <div className="space-y-3.5">
                <div>
                  <label
                    htmlFor="study-cand-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nombre Completo del Evaluado *
                  </label>
                  <input
                    id="study-cand-name"
                    type="text"
                    required
                    placeholder="Ej. Carlos Andrés Gómez"
                    value={formCandName}
                    onChange={(e) => setFormCandName(e.target.value)}
                    className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 transition-all"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="study-national-id"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Cédula de Ciudadanía *
                    </label>
                    <input
                      id="study-national-id"
                      type="text"
                      required
                      placeholder="Ej. 1020304050"
                      value={formNationalId}
                      onChange={(e) => setFormNationalId(e.target.value)}
                      className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 font-mono tabular-nums transition-all"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="study-phone"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Teléfono / WhatsApp
                    </label>
                    <input
                      id="study-phone"
                      type="tel"
                      placeholder="Ej. 3101234567"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 font-mono tabular-nums transition-all"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="study-type-select"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Tipo de Servicio
                    </label>
                    <select
                      id="study-type-select"
                      value={formStudyType}
                      onChange={(e) =>
                        setFormStudyType(e.target.value as SecurityStudyType)
                      }
                      className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 transition-all cursor-pointer"
                    >
                      <option value="combo_integral_poligrafo_visita">
                        Combo Integral (Polígrafo + Visita + Antecedentes)
                      </option>
                      <option value="poligrafia_preempleo">
                        Poligrafía Pre-empleo
                      </option>
                      <option value="visita_domiciliaria">
                        Visita Domiciliaria con Fotos
                      </option>
                      <option value="verificacion_antecedentes">
                        Verificación de Antecedentes y Credencial
                      </option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="study-city"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Ciudad de Evaluación
                    </label>
                    <input
                      id="study-city"
                      type="text"
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="study-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Observaciones o Puesto a Asignar
                  </label>
                  <textarea
                    id="study-notes"
                    rows={2}
                    placeholder="Ej. Vacante de guarda con moto en Suba. Urgente para asignación de puesto."
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 transition-all"
                  />
                </div>
              </div>

              {credits <= 0 && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <Lock
                      className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                    <div>
                      <strong className="block text-slate-900 font-semibold mb-0.5">
                        Créditos Agotados
                      </strong>
                      <p className="text-slate-600">
                        No tienes créditos disponibles. Debes comprar créditos para solicitar un estudio de poligrafía o seguridad.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Link
                      href="/precios-empresas"
                      className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-[11px] h-8 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Comprar / Recargar Créditos</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </Link>
                    <a
                      href={whatsappRechargeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] h-8 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submittingOrder}
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs h-10 px-5 font-semibold transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingOrder || credits <= 0}
                  className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-10 px-6 font-semibold inline-flex items-center gap-2 shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submittingOrder ? (
                    <span>Registrando orden...</span>
                  ) : credits <= 0 ? (
                    <>
                      <Lock className="w-4 h-4 text-white" strokeWidth={1.75} />
                      <span>Créditos Requeridos</span>
                    </>
                  ) : (
                    <>
                      <Shield className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
                      <span>Confirmar y Descontar 1 Crédito</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CANDADO ESTRICTO DE CRÉDITOS (REGLA A) */}
      {isNoCreditsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Créditos agotados para estudios de confiabilidad"
          onClick={() => setIsNoCreditsModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl p-6 sm:p-7 space-y-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" strokeWidth={1.75} />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Créditos Agotados
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed max-w-xs mx-auto">
                No tienes créditos disponibles. Debes comprar o recargar créditos para solicitar un estudio de poligrafía o seguridad.
              </p>
            </div>

            <div className="space-y-2.5 pt-2">
              <Link
                href="/precios-empresas"
                className="w-full h-11 bg-[#0B3B70] hover:bg-[#082B54] text-white rounded-full px-5 text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <span>Comprar / Recargar Créditos</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>

              <a
                href={whatsappRechargeLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full px-5 text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>Recargar por WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => setIsNoCreditsModalOpen(false)}
                className="w-full h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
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
