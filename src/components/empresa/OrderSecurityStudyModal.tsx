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
} from "lucide-react";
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
  onConfirmOrder: () => Promise<void>;
}

export function OrderSecurityStudyModal({
  isOpen,
  onClose,
  candidateName,
  candidateNationalId,
  candidateRole,
  availableCredits,
  onConfirmOrder,
}: OrderSecurityStudyModalProps) {
  const [loading, setLoading] = useState(false);
  const [includePolygraph, setIncludePolygraph] = useState(true);
  const [includeHomeVisit, setIncludeHomeVisit] = useState(true);
  const [includeBackground, setIncludeBackground] = useState(true);
  const [confirmedSuccess, setConfirmedSuccess] = useState(false);
  const [salesNumber, setSalesNumber] = useState<string>(DEFAULT_WHATSAPP_SALES_NUMBER);
  const [companyName, setCompanyName] = useState<string>("Empresa de Seguridad");

  useEffect(() => {
    if (!isOpen) return;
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

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    packageType: "Estudios de Seguridad y Poligrafía",
  });

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (availableCredits <= 0) return;
    setLoading(true);
    try {
      await onConfirmOrder();
      setConfirmedSuccess(true);
      setTimeout(() => {
        setConfirmedSuccess(false);
        onClose();
      }, 1600);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200/90 rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-[0_10px_25px_-5px_rgba(15,23,42,0.1)] p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200/90 text-slate-900 flex items-center justify-center">
              <Shield className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                Solicitud de Estudio de Seguridad & Poligrafía
              </h3>
              <p className="text-[11px] text-slate-500">
                Activación en 1 Clic con Créditos Corporativos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Candidate Summary Card */}
        <div className="p-3.5 rounded-md bg-slate-50/80 border border-slate-200/90 flex items-center justify-between text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
              Candidato a Evaluar
            </span>
            <strong className="text-slate-900 text-sm font-semibold block mt-0.5">
              {candidateName}
            </strong>
            <span className="text-slate-500 font-mono text-[11px] tabular-nums">
              C.C. {candidateNationalId} • {candidateRole}
            </span>
          </div>
          <div className="text-right">
            <span className="badge-emerald text-[10px] py-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Preseleccionado
            </span>
          </div>
        </div>

        {/* Included Services Checklist */}
        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
            Servicios Incluidos en Esta Orden (1 Crédito):
          </span>

          <div className="space-y-2 text-xs">
            <div className="p-3 rounded-md border border-slate-200/90 bg-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileCheck className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                <div>
                  <span className="font-semibold text-slate-900 block">
                    1. Estudio de Antecedentes & Credencial
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Cotejo en Fiscalía, Policía, OFAC y autenticidad SuperVigilancia
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-emerald-700 font-medium bg-emerald-50/80 px-2 py-0.5 rounded-md border border-emerald-200/60">
                Incluido
              </span>
            </div>

            <div className="p-3 rounded-md border border-slate-200/90 bg-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                <div>
                  <span className="font-semibold text-slate-900 block">
                    2. Visita Domiciliaria con Registro Fotográfico
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Verificación vecinal, familiar y concepto de riesgo en vivienda
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-emerald-700 font-medium bg-emerald-50/80 px-2 py-0.5 rounded-md border border-emerald-200/60">
                Incluido
              </span>
            </div>

            <div className="p-3 rounded-md border border-slate-200/90 bg-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
                <div>
                  <span className="font-semibold text-slate-900 block">
                    3. Examen de Poligrafía Preempleo (Cámara Silente)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Vínculos delictivos, hurtos y veracidad de antecedentes (Norma APA)
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-emerald-700 font-medium bg-emerald-50/80 px-2 py-0.5 rounded-md border border-emerald-200/60">
                Incluido
              </span>
            </div>
          </div>
        </div>

        {/* Credits Balance Indicator */}
        <div className="p-3 rounded-md bg-slate-900 text-white flex items-center justify-between text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Balance de Créditos
            </span>
            <span className="text-slate-300">
              Disponibles: <strong className="text-emerald-400 font-mono text-sm tabular-nums">{availableCredits}</strong>
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 block">Costo de la Orden</span>
            <span className="font-semibold font-mono text-emerald-400 text-sm tabular-nums">
              -1 Crédito
            </span>
          </div>
        </div>

        {/* Warning if 0 credits - Candado Estricto */}
        {availableCredits <= 0 && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-slate-900 font-semibold mb-0.5">
                  Créditos Agotados
                </strong>
                <p className="text-slate-600 leading-relaxed">
                  No tienes créditos disponibles. Tienes que comprar créditos para poder solicitar un estudio de poligrafía o seguridad.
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

        {/* Success confirmation */}
        {confirmedSuccess && (
          <div className="p-3.5 rounded-md bg-emerald-600 text-white text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
            <span>¡Orden radicada con éxito! Estado cambiado a &quot;En Estudio de Seguridad&quot;.</span>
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
                Confirmar y Descontar 1 Crédito
                <ArrowRight className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
