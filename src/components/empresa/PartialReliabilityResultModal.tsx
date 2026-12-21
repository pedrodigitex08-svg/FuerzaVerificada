"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  Download,
  ExternalLink,
  X,
  CheckCircle2,
  Info,
  ArrowRight,
} from "lucide-react";
import { openSecureDocument } from "@/lib/utils/storageSecurity";

export interface PartialReliabilityResult {
  already_purchased: boolean;
  delivered_instantly: boolean;
  order_id: string;
  status: string;
  verdict: "favorable" | "no_favorable" | null;
  executive_summary: string | null;
  report_pdf_url: string | null;
  remaining_credits: number;
}

interface PartialReliabilityResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateName: string;
  candidateNationalId?: string;
  result: PartialReliabilityResult | null;
}

export function PartialReliabilityResultModal({
  isOpen,
  onClose,
  candidateName,
  candidateNationalId,
  result,
}: PartialReliabilityResultModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !result) return null;

  const isFavorable =
    result.delivered_instantly && result.verdict === "favorable";
  const isNoFavorable =
    result.delivered_instantly && result.verdict === "no_favorable";
  const isPending = !result.delivered_instantly;

  const creditNoticeText = result.already_purchased
    ? isPending
      ? "Ya existe una solicitud activa para este candidato · No se descontó crédito adicional"
      : "Ya consultado anteriormente · No se descontó crédito adicional"
    : `1 crédito descontado · Saldo restante: ${result.remaining_credits}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Resultado de Estudio de Confiabilidad Parcial"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {isFavorable && (
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-[#059669] border border-emerald-200 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" strokeWidth={1.75} />
              </div>
            )}
            {isNoFavorable && (
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-[#E11D48] border border-rose-200 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" strokeWidth={1.75} />
              </div>
            )}
            {isPending && (
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-[#D97706] border border-amber-200 flex items-center justify-center shrink-0">
                <Clock className="w-6 h-6" strokeWidth={1.75} />
              </div>
            )}

            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Estudio de Confiabilidad Parcial
              </span>
              <h3
                className={`text-base font-bold tracking-tight mt-0.5 ${
                  isFavorable
                    ? "text-[#059669]"
                    : isNoFavorable
                    ? "text-[#E11D48]"
                    : "text-[#D97706]"
                }`}
              >
                {isFavorable
                  ? "Resultado: Favorable"
                  : isNoFavorable
                  ? "Resultado: No Favorable"
                  : "Solicitud en validación"}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de resultado"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Candidate Identity Block */}
        <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
            Candidato Evaluado
          </span>
          <p className="text-sm font-semibold text-slate-900 truncate">
            {candidateName}
          </p>
          {candidateNationalId && (
            <p className="text-xs font-mono tabular-nums text-slate-500">
              C.C. {candidateNationalId}
            </p>
          )}
        </div>

        {/* Main Result Details */}
        {isPending ? (
          <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1.5">
            <p className="font-semibold text-slate-900 text-sm">
              Solicitud en validación, te notificaremos al subir el informe
            </p>
            <p className="text-slate-600 leading-relaxed">
              Tu orden ingresó a nuestra cola prioritaria de verificación en
              plataformas privadas y del Estado. Podrás consultar el dictamen y
              descargar el PDF apenas finalice el análisis.
            </p>
          </div>
        ) : (
          <div
            className={`p-4 rounded-lg border text-xs space-y-1.5 ${
              isFavorable
                ? "bg-emerald-50/60 border-emerald-200 text-emerald-950"
                : "bg-rose-50/60 border-rose-200 text-rose-950"
            }`}
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 block">
              Concepto Ejecutivo
            </span>
            <p className="text-slate-800 leading-relaxed">
              {result.executive_summary ||
                (isFavorable
                  ? "Evaluación favorable en consulta de plataformas privadas y del Estado."
                  : "Se registraron hallazgos de riesgo en consulta de plataformas privadas y del Estado.")}
            </p>
          </div>
        )}

        {/* Credit / Anti-Double-Charge Info Tag */}
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2 text-xs text-slate-700">
          {result.already_purchased ? (
            <Info
              className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
          ) : (
            <CheckCircle2
              className="w-4 h-4 text-[#059669] shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
          )}
          <span className="font-medium leading-snug">{creditNoticeText}</span>
        </div>

        {/* Actions */}
        <div className="space-y-2.5 pt-1">
          {!isPending && result.report_pdf_url ? (
            <button
              type="button"
              onClick={() => openSecureDocument(result.report_pdf_url)}
              className="w-full h-10 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shadow-sm cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>Descargar Informe PDF</span>
              <ExternalLink
                className="w-3.5 h-3.5 text-blue-200 shrink-0"
                strokeWidth={1.75}
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full h-10 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shadow-sm cursor-pointer"
            >
              <span>Entendido</span>
            </button>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {!isPending ? (
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            ) : (
              <span />
            )}

            <Link
              href="/empresa/estudios"
              onClick={onClose}
              className="text-xs font-semibold text-[#005DA4] hover:text-[#004882] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Ver en Mis Estudios</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
