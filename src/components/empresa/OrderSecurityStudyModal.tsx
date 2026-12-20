"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Shield,
  CheckCircle2,
  AlertCircle,
  X,
  FileCheck,
  Building2,
  Lock,
  ArrowRight,
  MessageCircle,
  Minus,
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

interface OrderSecurityStudyModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateName: string;
  candidateNationalId: string;
  candidateRole: string;
  availableCredits: number;
  contextBadge?: string;
  onConfirmOrder: (payload: SecurityStudyOrderSelection) => Promise<void>;
}

const STUDY_TYPE_OPTIONS: {
  value: SecurityStudyType;
  label: string;
  description: string;
  includeBackground: boolean;
  includeHomeVisit: boolean;
  includePolygraph: boolean;
}[] = [
  {
    value: "combo_integral_poligrafo_visita",
    label: "Combo Integral (Polígrafo + Visita + Antecedentes)",
    description: "Validación 360 completa para cargos de alta confianza y personal armado.",
    includeBackground: true,
    includeHomeVisit: true,
    includePolygraph: true,
  },
  {
    value: "poligrafia_preempleo",
    label: "Poligrafía Pre-empleo (Cámara Silente APA)",
    description: "Evaluación psicofisiológica de veracidad, hurtos y vínculos delictivos.",
    includeBackground: false,
    includeHomeVisit: false,
    includePolygraph: true,
  },
  {
    value: "visita_domiciliaria",
    label: "Visita Domiciliaria con Registro Fotográfico",
    description: "Verificación presencial de entorno familiar, vivienda y referencias vecinales.",
    includeBackground: false,
    includeHomeVisit: true,
    includePolygraph: false,
  },
  {
    value: "verificacion_antecedentes",
    label: "Verificación de Antecedentes y Credencial",
    description: "Cotejo judicial, Policía, Fiscalía, OFAC y autenticidad SuperVigilancia.",
    includeBackground: true,
    includeHomeVisit: false,
    includePolygraph: false,
  },
];

export function OrderSecurityStudyModal({
  isOpen,
  onClose,
  candidateName,
  candidateNationalId,
  candidateRole,
  availableCredits,
  contextBadge = "Evaluación B2B",
  onConfirmOrder,
}: OrderSecurityStudyModalProps) {
  const [loading, setLoading] = useState(false);
  const [selectedStudyType, setSelectedStudyType] = useState<SecurityStudyType>(
    "combo_integral_poligrafo_visita"
  );
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedSuccess, setConfirmedSuccess] = useState(false);
  const [salesNumber, setSalesNumber] = useState<string>(
    DEFAULT_WHATSAPP_SALES_NUMBER
  );
  const [companyName, setCompanyName] = useState<string>(
    "Empresa de Seguridad"
  );

  useEffect(() => {
    if (!isOpen) return;
    setSelectedStudyType("combo_integral_poligrafo_visita");
    setNotes("");
    setErrorMessage(null);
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

    supabase.auth
      .getUser()
      .then(({ data: { user } }) => {
        if (!user || !isMounted) return;
        return supabase
          .from("companies")
          .select("company_name")
          .eq("owner_id", user.id)
          .maybeSingle();
      })
      .then((res) => {
        if (isMounted && res?.data?.company_name) {
          setCompanyName(res.data.company_name.trim());
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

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

  if (!isOpen) return null;

  const activeStudyOption =
    STUDY_TYPE_OPTIONS.find((opt) => opt.value === selectedStudyType) ||
    STUDY_TYPE_OPTIONS[0];

  const handleConfirm = async () => {
    if (availableCredits <= 0 || loading) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      await onConfirmOrder({
        study_type: selectedStudyType,
        notes: notes.trim() || undefined,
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
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const serviceRows = [
    {
      key: "background",
      title: "1. Estudio de Antecedentes y Credencial",
      subtitle: "Cotejo en Fiscalía, Policía, OFAC y autenticidad SuperVigilancia",
      included: activeStudyOption.includeBackground,
      icon: FileCheck,
    },
    {
      key: "home_visit",
      title: "2. Visita Domiciliaria con Registro Fotográfico",
      subtitle: "Verificación vecinal, familiar y concepto de riesgo en vivienda",
      included: activeStudyOption.includeHomeVisit,
      icon: Building2,
    },
    {
      key: "polygraph",
      title: "3. Examen de Poligrafía Pre-empleo (Cámara Silente)",
      subtitle: "Vínculos delictivos, hurtos y veracidad de antecedentes (Norma APA)",
      included: activeStudyOption.includePolygraph,
      icon: Lock,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Solicitar estudio de confiabilidad y poligrafía"
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200/90 rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-[0_10px_25px_-5px_rgba(15,23,42,0.1)] p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200/90 text-slate-900 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                Solicitud de Estudio de Confiabilidad
              </h3>
              <p className="text-[11px] text-slate-500">
                Descuento atómico verificado con créditos corporativos
              </p>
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

        {/* Candidate Summary Card */}
        <div className="p-3.5 rounded-md bg-slate-50/80 border border-slate-200/90 flex items-center justify-between gap-3 text-xs">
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

        {/* Study Type Selector */}
        <div className="space-y-2">
          <label
            htmlFor="modal-study-type-select"
            className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block"
          >
            Tipo de Estudio a Solicitar
          </label>
          <select
            id="modal-study-type-select"
            value={selectedStudyType}
            disabled={loading || confirmedSuccess}
            onChange={(e) =>
              setSelectedStudyType(e.target.value as SecurityStudyType)
            }
            className="w-full h-10 bg-white border border-slate-300 rounded-md px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 cursor-pointer"
          >
            {STUDY_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {activeStudyOption.description}
          </p>
        </div>

        {/* Included Services Checklist (Dynamic) */}
        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
            Alcance de esta Orden (1 Crédito):
          </span>

          <div className="space-y-2 text-xs">
            {serviceRows.map((row) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.key}
                  className={`p-3 rounded-md border flex items-center justify-between gap-2 transition-colors ${
                    row.included
                      ? "border-slate-200/90 bg-white"
                      : "border-slate-200/60 bg-slate-50/70 opacity-65"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {row.included ? (
                      <Icon
                        className="w-4 h-4 text-emerald-600 shrink-0"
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
                    <span className="text-[10px] text-emerald-700 font-medium bg-emerald-50/80 px-2 py-0.5 rounded-md border border-emerald-200/60 shrink-0">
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
            className="w-full bg-white border border-slate-200/90 rounded-md p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
          />
        </div>

        {/* Credits Balance Indicator */}
        <div className="p-3 rounded-md bg-slate-900 text-white flex items-center justify-between text-xs">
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

        {/* Warning if 0 credits - Candado Estricto */}
        {availableCredits <= 0 && (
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
                <p className="text-slate-600 leading-relaxed">
                  No tienes créditos disponibles. Debes comprar o recargar créditos para solicitar estudios de confiabilidad.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link
                href="/precios-empresas"
                className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-[11px] h-8 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <span>Comprar / Recargar Créditos</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>
              <a
                href={whatsappRechargeLink}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] h-8 px-4 font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>Recargar por WhatsApp</span>
              </a>
            </div>
          </div>
        )}

        {/* Inline Error Alert */}
        {errorMessage && (
          <div className="p-3.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
            <AlertCircle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Success confirmation */}
        {confirmedSuccess && (
          <div className="p-3.5 rounded-md bg-emerald-600 text-white text-xs font-medium flex items-center gap-2">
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
            disabled={loading || availableCredits <= 0 || confirmedSuccess}
            onClick={handleConfirm}
            className="w-2/3 h-10 bg-slate-900 hover:bg-slate-800 text-white rounded-md px-4 text-xs font-medium transition-all shadow-[0_1px_2px_rgba(15,23,42,0.08)] flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? (
              "Radicando orden..."
            ) : confirmedSuccess ? (
              "Completado"
            ) : (
              <>
                <span>Confirmar y Descontar 1 Crédito</span>
                <ArrowRight
                  className="w-4 h-4 text-emerald-400"
                  strokeWidth={1.75}
                />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
