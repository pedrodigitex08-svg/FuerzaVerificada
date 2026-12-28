"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Shield,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  X,
  FileCheck,
  Building2,
  Lock,
  ArrowRight,
  MessageCircle,
  Minus,
  Zap,
} from "lucide-react";
import {
  SecurityStudyType,
  SecurityStudyOrderSelection,
} from "@/types/database";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";
import {
  PartialReliabilityResult,
  PartialReliabilityResultModal,
} from "@/components/empresa/PartialReliabilityResultModal";

export type OrderSecurityStudyServiceScope =
  | "all"
  | "reliability"
  | "polygraph_visit";

export interface OrderSecurityStudySubmitPayload
  extends SecurityStudyOrderSelection {
  evaluated_name?: string;
  evaluated_national_id?: string;
  evaluated_phone?: string;
  evaluated_city?: string;
}

interface OrderSecurityStudyModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateName: string;
  candidateNationalId: string;
  candidateRole: string;
  availableCredits: number;
  contextBadge?: string;
  companyId?: string | null;
  candidateId?: string | null;
  applicationId?: string | null;
  defaultStudyType?: SecurityStudyType;
  serviceScope?: OrderSecurityStudyServiceScope;
  allowManualCandidateInput?: boolean;
  isDiscardedCandidate?: boolean;
  onPartialReliabilitySuccess?: (result: PartialReliabilityResult) => void;
  onConfirmOrder: (payload: OrderSecurityStudySubmitPayload) => Promise<void>;
}

const STUDY_TYPE_OPTIONS: {
  value: SecurityStudyType;
  label: string;
  description: string;
  featuredNote?: string;
  isFeatured?: boolean;
  includeBackground: boolean;
  includeHomeVisit: boolean;
  includePolygraph: boolean;
}[] = [
  {
    value: "verificacion_antecedentes",
    label: "Estudio de Confiabilidad Parcial",
    description: "Consulta en plataformas públicas y privadas",
    featuredNote:
      "Descuenta 1 crédito. Si el candidato ya fue verificado previamente, obtienes el dictamen y el informe PDF al instante; de lo contrario pasa a validación prioritaria.",
    isFeatured: true,
    includeBackground: true,
    includeHomeVisit: false,
    includePolygraph: false,
  },
  {
    value: "poligrafia_preempleo",
    label: "Poligrafía Pre-empleo (Cámara Silente APA)",
    description:
      "Evaluación psicofisiológica de veracidad, hurtos y vínculos delictivos.",
    includeBackground: false,
    includeHomeVisit: false,
    includePolygraph: true,
  },
  {
    value: "visita_domiciliaria",
    label: "Visita Domiciliaria con Registro Fotográfico",
    description:
      "Verificación presencial de entorno familiar, vivienda y referencias vecinales.",
    includeBackground: false,
    includeHomeVisit: true,
    includePolygraph: false,
  },
  {
    value: "combo_integral_poligrafo_visita",
    label: "Combo Integral (Polígrafo + Visita + Antecedentes)",
    description:
      "Validación 360 completa para cargos de alta confianza y personal armado.",
    includeBackground: true,
    includeHomeVisit: true,
    includePolygraph: true,
  },
];

function resolveDefaultStudyType(
  serviceScope: OrderSecurityStudyServiceScope,
  defaultStudyType?: SecurityStudyType
): SecurityStudyType {
  if (serviceScope === "reliability") {
    return "verificacion_antecedentes";
  }
  if (serviceScope === "polygraph_visit") {
    if (defaultStudyType && defaultStudyType !== "verificacion_antecedentes") {
      return defaultStudyType;
    }
    return "combo_integral_poligrafo_visita";
  }
  return defaultStudyType || "verificacion_antecedentes";
}

export function OrderSecurityStudyModal({
  isOpen,
  onClose,
  candidateName,
  candidateNationalId,
  candidateRole,
  availableCredits,
  contextBadge = "Evaluación B2B",
  companyId = null,
  candidateId = null,
  applicationId = null,
  defaultStudyType,
  serviceScope = "all",
  allowManualCandidateInput = false,
  isDiscardedCandidate = false,
  onPartialReliabilitySuccess,
  onConfirmOrder,
}: OrderSecurityStudyModalProps) {
  const [loading, setLoading] = useState(false);
  const [selectedStudyType, setSelectedStudyType] = useState<SecurityStudyType>(
    () => resolveDefaultStudyType(serviceScope, defaultStudyType)
  );
  const [manualName, setManualName] = useState("");
  const [manualNationalId, setManualNationalId] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualCity, setManualCity] = useState("Bogotá D.C.");
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [insufficientCreditsError, setInsufficientCreditsError] =
    useState(false);
  const [confirmedSuccess, setConfirmedSuccess] = useState(false);
  const [salesNumber, setSalesNumber] = useState<string>(
    DEFAULT_WHATSAPP_SALES_NUMBER
  );
  const [companyName, setCompanyName] = useState<string>(
    "Empresa de Seguridad"
  );
  const [resolvedCompanyId, setResolvedCompanyId] = useState<string | null>(
    companyId
  );
  const [fallbackResult, setFallbackResult] =
    useState<PartialReliabilityResult | null>(null);

  useEffect(() => {
    setResolvedCompanyId(companyId);
  }, [companyId]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedStudyType(
      resolveDefaultStudyType(serviceScope, defaultStudyType)
    );
    setManualName(candidateName || "");
    setManualNationalId(candidateNationalId || "");
    setManualPhone("");
    setManualCity("Bogotá D.C.");
    setNotes("");
    setErrorMessage(null);
    setInsufficientCreditsError(false);
    setConfirmedSuccess(false);

    let isMounted = true;
    const supabase = createClient();

    fetchOfficialWhatsAppSalesNumber(supabase)
      .then((officialPhone) => {
        if (isMounted && officialPhone) {
          setSalesNumber(officialPhone);
        }
      })
      .catch(() => {});

    resolveMyCompanyContext<{ id: string; company_name?: string | null }>(
      supabase,
      { select: "id, company_name" }
    )
      .then(({ context }) => {
        if (isMounted && context) {
          if (context.company?.company_name) {
            setCompanyName(context.company.company_name.trim());
          }
          if (!companyId && context.companyId) {
            setResolvedCompanyId(context.companyId);
          }
        }
      })
      .catch((err) => {
        console.error("Error resolviendo empresa en modal de estudio:", err);
      });

    return () => {
      isMounted = false;
    };
  }, [
    isOpen,
    defaultStudyType,
    serviceScope,
    companyId,
    candidateName,
    candidateNationalId,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, loading, onClose]);

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    packageType: "Estudios de Seguridad y Poligrafía",
  });

  if (!isOpen) {
    if (fallbackResult) {
      return (
        <PartialReliabilityResultModal
          isOpen={true}
          onClose={() => setFallbackResult(null)}
          candidateName={candidateName}
          candidateNationalId={candidateNationalId}
          result={fallbackResult}
        />
      );
    }
    return null;
  }

  const activeStudyOption =
    STUDY_TYPE_OPTIONS.find((opt) => opt.value === selectedStudyType) ||
    STUDY_TYPE_OPTIONS[0];

  const isPartialReliabilityInstantFlow =
    selectedStudyType === "verificacion_antecedentes" && Boolean(candidateId);

  const handleConfirm = async () => {
    if (loading) return;

    if (allowManualCandidateInput) {
      if (!manualName.trim() || !manualNationalId.trim()) {
        setErrorMessage(
          "Ingresa el nombre completo y la cédula del evaluado para continuar."
        );
        return;
      }
    }

    // Para modalidades tradicionales o llamadas sin candidateId, mantener candado previo
    if (!isPartialReliabilityInstantFlow && availableCredits <= 0) {
      setInsufficientCreditsError(true);
      setErrorMessage(
        "No tienes créditos disponibles. Debes recargar créditos para solicitar estudios de confiabilidad."
      );
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    setInsufficientCreditsError(false);

    try {
      if (isPartialReliabilityInstantFlow && candidateId) {
        const supabase = createClient();
        let activeCompId = resolvedCompanyId || companyId;

        if (!activeCompId) {
          const { context, isDisabled } = await resolveMyCompanyContext(
            supabase,
            { select: "id" }
          );
          if (isDisabled) {
            throw new Error(
              "Tu cuenta empresarial se encuentra desactivada por el administrador."
            );
          }
          if (context?.companyId) {
            activeCompId = context.companyId;
            setResolvedCompanyId(context.companyId);
          }
        }

        if (!activeCompId) {
          throw new Error(
            "No se pudo identificar tu empresa autenticada para procesar el estudio."
          );
        }

        const { data: rpcRawData, error: rpcError } = await (
          supabase as any
        ).rpc("request_partial_reliability_study", {
          p_company_id: activeCompId,
          p_candidate_id: candidateId,
          p_application_id: applicationId || null,
          p_notes: notes.trim() || null,
        });

        if (rpcError) {
          const rawMsg = rpcError.message || "";
          if (
            /INSUFFICIENT_CREDITS|insuficien|cr[eé]dito|saldo/i.test(rawMsg)
          ) {
            setInsufficientCreditsError(true);
            setErrorMessage(
              "Saldo insuficiente de créditos para solicitar este estudio. Recarga tus créditos para continuar."
            );
            return;
          }
          throw new Error(
            rawMsg ||
              "No fue posible procesar el Estudio de Confiabilidad Parcial."
          );
        }

        const parsed = (
          Array.isArray(rpcRawData) ? rpcRawData[0] : rpcRawData
        ) as PartialReliabilityResult | null;

        if (!parsed || typeof parsed !== "object" || !parsed.order_id) {
          throw new Error(
            "Respuesta inválida del servidor al procesar el Estudio de Confiabilidad Parcial."
          );
        }

        const nextCredits =
          typeof parsed.remaining_credits === "number" &&
          Number.isFinite(parsed.remaining_credits)
            ? parsed.remaining_credits
            : availableCredits;

        if (typeof window !== "undefined") {
          localStorage.setItem("fv_company_credits", String(nextCredits));
          if (!parsed.already_purchased) {
            window.dispatchEvent(
              new CustomEvent("fv:company-credits-updated", {
                detail: { credits_security_studies: nextCredits },
              })
            );
          }
        }

        if (onPartialReliabilitySuccess) {
          onPartialReliabilitySuccess(parsed);
          onClose();
        } else {
          setFallbackResult(parsed);
          onClose();
        }
        return;
      }

      // Flujo intacto para Poligrafía, Visita Domiciliaria, Combo Integral y externos
      await onConfirmOrder({
        study_type: selectedStudyType,
        notes: notes.trim() || undefined,
        ...(allowManualCandidateInput
          ? {
              evaluated_name: manualName.trim(),
              evaluated_national_id: manualNationalId.trim(),
              evaluated_phone: manualPhone.trim() || undefined,
              evaluated_city: manualCity.trim() || undefined,
            }
          : {}),
      });
      setConfirmedSuccess(true);
      setTimeout(() => {
        setConfirmedSuccess(false);
        onClose();
      }, 1400);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "No fue posible radicar la orden de estudio en este momento. Verifica tu saldo e intenta nuevamente.";
      if (/INSUFFICIENT_CREDITS|insuficien|cr[eé]dito|saldo/i.test(msg)) {
        setInsufficientCreditsError(true);
      }
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const serviceRows = [
    {
      key: "background",
      title: "1. Consulta en Plataformas Públicas y Privadas",
      subtitle:
        "Antecedentes judiciales, Policía, Procuraduría, Contraloría y validación SuperVigilancia",
      included: activeStudyOption.includeBackground,
      icon: FileCheck,
    },
    {
      key: "home_visit",
      title: "2. Visita Domiciliaria con Registro Fotográfico",
      subtitle:
        "Verificación vecinal, familiar y concepto de riesgo en vivienda",
      included: activeStudyOption.includeHomeVisit,
      icon: Building2,
    },
    {
      key: "polygraph",
      title: "3. Examen de Poligrafía Pre-empleo (Cámara Silente)",
      subtitle:
        "Vínculos delictivos, hurtos y veracidad de antecedentes (Norma APA)",
      included: activeStudyOption.includePolygraph,
      icon: Lock,
    },
  ];

  const featuredOption = STUDY_TYPE_OPTIONS[0];
  const otherOptions = STUDY_TYPE_OPTIONS.slice(1);
  const showReliabilityOption =
    serviceScope === "all" || serviceScope === "reliability";
  const showPolygraphVisitOptions =
    serviceScope === "all" || serviceScope === "polygraph_visit";
  const visibleServiceRows =
    serviceScope === "reliability"
      ? serviceRows.filter((r) => r.key === "background")
      : serviceRows;

  const modalTitle =
    serviceScope === "polygraph_visit"
      ? "Poligrafía & Visita Domiciliaria"
      : serviceScope === "reliability"
      ? "Estudio de Confiabilidad"
      : "Solicitud de Estudio de Confiabilidad";

  const modalSubtitle =
    serviceScope === "polygraph_visit"
      ? "Fase final post-entrevista · Descuento atómico verificado"
      : serviceScope === "reliability"
      ? "Consulta en plataformas públicas y privadas · Filtro pre-entrevista"
      : "Descuento atómico verificado con créditos corporativos";

  const disableConfirmButton =
    loading ||
    confirmedSuccess ||
    (!isPartialReliabilityInstantFlow && availableCredits <= 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200/90 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-[0_10px_25px_-5px_rgba(15,23,42,0.1)] p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/80 text-[#005DA4] flex items-center justify-center shrink-0">
              {serviceScope === "reliability" ? (
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Shield className="w-4 h-4" strokeWidth={1.75} />
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                {modalTitle}
              </h3>
              <p className="text-[11px] text-slate-500">{modalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Cerrar modal de solicitud de estudio"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Candidate Summary Card OR Manual Evaluated Form */}
        {allowManualCandidateInput ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
              Datos del Evaluado
            </span>
            <div>
              <label
                htmlFor="modal-manual-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nombre Completo *
              </label>
              <input
                id="modal-manual-name"
                type="text"
                required
                disabled={loading || confirmedSuccess}
                placeholder="Ej. Carlos Andrés Gómez"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="modal-manual-doc"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Cédula de Ciudadanía *
                </label>
                <input
                  id="modal-manual-doc"
                  type="text"
                  required
                  disabled={loading || confirmedSuccess}
                  placeholder="Ej. 1020304050"
                  value={manualNationalId}
                  onChange={(e) => setManualNationalId(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-mono font-semibold tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                />
              </div>
              <div>
                <label
                  htmlFor="modal-manual-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Teléfono / WhatsApp
                </label>
                <input
                  id="modal-manual-phone"
                  type="tel"
                  disabled={loading || confirmedSuccess}
                  placeholder="Ej. 3101234567"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="modal-manual-city"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Ciudad de Evaluación
              </label>
              <input
                id="modal-manual-city"
                type="text"
                disabled={loading || confirmedSuccess}
                placeholder="Ej. Bogotá D.C."
                value={manualCity}
                onChange={(e) => setManualCity(e.target.value)}
                className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
              />
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                Candidato a Evaluar
              </span>
              <strong className="text-slate-900 text-sm font-semibold block mt-0.5 truncate">
                {candidateName}
              </strong>
              <span className="text-slate-500 font-mono text-[11px] tabular-nums block truncate">
                C.C. {candidateNationalId} · {candidateRole}
              </span>
            </div>
            <div className="text-right shrink-0">
              <span className="badge-emerald text-[10px] py-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {contextBadge}
              </span>
            </div>
          </div>
        )}

        {/* Discreet warning if candidate is in 'descartado' stage */}
        {isDiscardedCandidate && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle
              className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <p className="leading-relaxed">
              <strong className="font-semibold">
                Candidato en fase Descartado:
              </strong>{" "}
              confirma que deseas continuar antes de consumir un crédito
              corporativo.
            </p>
          </div>
        )}

        {/* Study Type Selector: Scoped by serviceScope */}
        <div className="space-y-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
            {serviceScope === "polygraph_visit"
              ? "Modalidad de Fase Final (Post-Entrevista)"
              : serviceScope === "reliability"
              ? "Servicio Seleccionado (Filtro Pre-Entrevista)"
              : "Modalidad de Estudio"}
          </span>

          {/* Featured Option: Estudio de Confiabilidad Parcial */}
          {showReliabilityOption && (
            <button
              type="button"
              disabled={loading || confirmedSuccess}
              onClick={() => {
                setSelectedStudyType(featuredOption.value);
                setErrorMessage(null);
                setInsufficientCreditsError(false);
              }}
              className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                selectedStudyType === featuredOption.value
                  ? "border-[#005DA4] bg-[#EFF6FF]/70 ring-1 ring-[#005DA4]/20"
                  : "border-slate-200 bg-white hover:border-[#005DA4]/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border ${
                      selectedStudyType === featuredOption.value
                        ? "bg-[#005DA4] text-white border-[#005DA4]"
                        : "bg-[#EFF6FF] text-[#005DA4] border-blue-200"
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        {featuredOption.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-[#059669] border border-emerald-200 whitespace-nowrap">
                        <Zap className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>Entrega ágil</span>
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#005DA4] mt-0.5">
                      {featuredOption.description}
                    </p>
                    {featuredOption.featuredNote && (
                      <p className="text-[11px] text-slate-600 leading-relaxed mt-1.5">
                        {featuredOption.featuredNote}
                      </p>
                    )}
                  </div>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                    selectedStudyType === featuredOption.value
                      ? "border-[#005DA4] bg-[#005DA4]"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {selectedStudyType === featuredOption.value && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  )}
                </span>
              </div>
            </button>
          )}

          {/* Polygraph, Home Visit & Combo Integral modalities */}
          {showPolygraphVisitOptions && (
            <div className="space-y-1.5 pt-0.5">
              {serviceScope === "all" && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Otras modalidades presenciales e integrales
                </span>
              )}
              <div className="space-y-1.5">
                {otherOptions.map((opt) => {
                  const isSelected = selectedStudyType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={loading || confirmedSuccess}
                      onClick={() => {
                        setSelectedStudyType(opt.value);
                        setErrorMessage(null);
                        setInsufficientCreditsError(false);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors flex items-start justify-between gap-2.5 cursor-pointer ${
                        isSelected
                          ? "border-[#005DA4] bg-[#EFF6FF]/50 ring-1 ring-[#005DA4]/15"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-900 block">
                          {opt.label}
                        </span>
                        <span className="text-[11px] text-slate-500 block mt-0.5 leading-snug">
                          {opt.description}
                        </span>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                          isSelected
                            ? "border-[#005DA4] bg-[#005DA4]"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Included Services Checklist (Dynamic) */}
        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
            Alcance de esta Orden (1 Crédito):
          </span>

          <div className="space-y-2 text-xs">
            {visibleServiceRows.map((row) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.key}
                  className={`p-3 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                    row.included
                      ? "border-slate-200/90 bg-white"
                      : "border-slate-200/60 bg-slate-50/70 opacity-65"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {row.included ? (
                      <Icon
                        className="w-4 h-4 text-[#059669] shrink-0"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <Minus
                        className="w-4 h-4 text-slate-400 shrink-0"
                        strokeWidth={1.75}
                      />
                    )}
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 block">
                        {row.title}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        {row.subtitle}
                      </span>
                    </div>
                  </div>
                  {row.included ? (
                    <span className="text-[10px] text-[#059669] font-medium bg-emerald-50/80 px-2 py-0.5 rounded-md border border-emerald-200/60 shrink-0">
                      Incluido
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 shrink-0">
                      No incluido
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional Notes */}
        <div className="space-y-1.5">
          <label
            htmlFor="modal-study-notes"
            className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block"
          >
            Observaciones o Puesto a Asignar (Opcional)
          </label>
          <textarea
            id="modal-study-notes"
            rows={2}
            disabled={loading || confirmedSuccess}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Puesto en sede norte, requiere prioridad para ingreso esta semana."
            className="w-full bg-white border border-slate-200/90 rounded-lg p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
          />
        </div>

        {/* Credits Balance Indicator */}
        <div className="p-3 rounded-lg bg-slate-900 text-white flex items-center justify-between text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Balance de Créditos
            </span>
            <span className="text-slate-300">
              Disponibles:{" "}
              <strong className="text-emerald-400 font-mono text-sm tabular-nums">
                {availableCredits}
              </strong>
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 block">
              Costo de la Orden
            </span>
            <span className="font-semibold font-mono text-emerald-400 text-sm tabular-nums">
              -1 Crédito
            </span>
          </div>
        </div>

        {/* Warning if 0 credits OR RPC returned INSUFFICIENT_CREDITS */}
        {(availableCredits <= 0 || insufficientCreditsError) && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Lock
                className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <div>
                <strong className="block text-slate-900 font-semibold mb-0.5">
                  Créditos Insuficientes
                </strong>
                <p className="text-slate-600 leading-relaxed">
                  {isPartialReliabilityInstantFlow && !insufficientCreditsError
                    ? "Tu saldo actual es 0. Si ya consultaste antes a este candidato puedes ver el resultado sin costo; de lo contrario recarga créditos para continuar."
                    : "No tienes créditos disponibles. Debes comprar o recargar créditos para solicitar estudios de confiabilidad."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link
                href="/precios-empresas"
                className="rounded-full bg-[#005DA4] hover:bg-[#004882] text-white text-[11px] h-8 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <span>Comprar / Recargar Créditos</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>
              <a
                href={whatsappRechargeLink}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-[#059669] hover:bg-emerald-700 text-white text-[11px] h-8 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>Recargar por WhatsApp</span>
              </a>
            </div>
          </div>
        )}

        {/* Inline Error Alert */}
        {errorMessage && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
            <AlertCircle
              className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Success confirmation (traditional study flow) */}
        {confirmedSuccess && (
          <div className="p-3.5 rounded-lg bg-[#059669] text-white text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>
              Orden radicada con éxito. Se descontó 1 crédito de forma atómica.
            </span>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="btn-secondary w-1/3 text-xs h-10"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={disableConfirmButton}
            onClick={handleConfirm}
            className="w-2/3 h-10 bg-[#005DA4] hover:bg-[#004882] text-white rounded-lg px-4 text-xs font-semibold transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              isPartialReliabilityInstantFlow ? (
                "Consultando confiabilidad..."
              ) : (
                "Radicando orden..."
              )
            ) : confirmedSuccess ? (
              "Completado"
            ) : isPartialReliabilityInstantFlow ? (
              <>
                <span>Consultar / Solicitar (1 Crédito)</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              </>
            ) : (
              <>
                <span>Confirmar y Descontar 1 Crédito</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
