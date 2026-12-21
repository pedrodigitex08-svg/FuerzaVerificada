"use client";

import { useState, useEffect } from "react";
import {
  X,
  Shield,
  FileCheck2,
  Calendar,
  Building2,
  MapPin,
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  MessageCircle,
  ExternalLink,
  Minus,
  UserCheck,
  StickyNote,
  Phone,
} from "lucide-react";
import { SecurityStudyStatus, DemoSecurityOrder } from "@/types/database";
import {
  generateCandidatePolygraphCitationLink,
  generateCompanyReportDeliveryLink,
} from "@/lib/utils/whatsappTemplates";
import { createClient } from "@/lib/supabase/client";
import { openSecureDocument } from "@/lib/utils/storageSecurity";

interface AdminStudyDrawerModalProps {
  order: DemoSecurityOrder | null;
  onClose: () => void;
  onSaveOrder: (updatedOrder: DemoSecurityOrder) => Promise<void> | void;
  variant?: "modal" | "inline";
}

function isoToDateTimeLocal(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDateTimeLocalLabel(val: string): string {
  if (!val) return "";
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return val;
  return date.toLocaleString("es-CO", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminStudyDrawerModal({
  order,
  onClose,
  onSaveOrder,
  variant = "modal",
}: AdminStudyDrawerModalProps) {
  const [status, setStatus] = useState<SecurityStudyStatus>("solicitado");
  const [scheduledDateLocal, setScheduledDateLocal] = useState("");
  const [finalConcept, setFinalConcept] = useState("");
  const [reportPdfUrl, setReportPdfUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (order) {
      setStatus(order.status);
      setScheduledDateLocal(isoToDateTimeLocal(order.scheduled_date_raw));
      setFinalConcept(order.final_concept || "");
      setReportPdfUrl(order.report_pdf_url);
      setUploadError(null);
      setUploadSuccess(false);
      setSaveError(null);
      setSaveSuccess(false);
    }
  }, [order]);

  useEffect(() => {
    if (variant !== "modal" || !order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && !uploading) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [variant, order, saving, uploading, onClose]);

  if (!order) return null;

  const isInline = variant === "inline";
  const fieldPrefix = isInline ? "inline-order" : "modal-order";

  const includeBackground = Boolean(
    order.include_background_check ?? order.include_background_study
  );
  const includeHomeVisit = Boolean(order.include_home_visit);
  const includePolygraph = Boolean(order.include_polygraph);

  const statusOptions: { value: SecurityStudyStatus; label: string }[] = [
    { value: "pendiente", label: "Pendiente (Recién Solicitado)" },
    { value: "solicitado", label: "Solicitado (Pendiente Agendamiento)" },
    { value: "agendado", label: "Agendado (Cita Asignada)" },
    { value: "en_proceso", label: "En Proceso (En Campo / Poligrafía)" },
    { value: "aprobado", label: "Aprobado (Favorable Sin Riesgo)" },
    { value: "rechazado_riesgo", label: "Rechazado (Riesgo de Confiabilidad)" },
  ];

  const applyTemplate = (type: "favorable" | "desfavorable") => {
    if (type === "favorable") {
      setFinalConcept(
        "Aprobado sin riesgo para servicio de vigilancia y seguridad privada. Sin antecedentes judiciales ni medidas de convivencia ciudadana relevantes. Evaluación pericial favorable conforme al alcance contratado."
      );
      setStatus("aprobado");
    } else {
      setFinalConcept(
        "Concepto NO favorable por inconsistencias significativas o hallazgos de riesgo identificados durante la evaluación pericial. Alto nivel de riesgo para la posición de confianza requerida."
      );
      setStatus("rechazado_riesgo");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setUploadSuccess(false);

    if (file.size > 25 * 1024 * 1024) {
      setUploadError("El archivo supera el límite máximo de 25 MB.");
      return;
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const fileExt = file.name.split(".").pop() || "pdf";
      const fileName = `informe-${order.id}-${Date.now()}.${fileExt}`;
      const filePath = `reports/${fileName}`;

      const { data, error } = await supabase.storage
        .from("documents")
        .upload(filePath, file, { upsert: true });

      if (error || !data) {
        console.error("Error al cargar informe:", error?.message);
        setUploadError(
          error?.message ||
            "No se pudo subir el informe PDF a Supabase Storage."
        );
      } else {
        const { data: publicData } = supabase.storage
          .from("documents")
          .getPublicUrl(data.path);
        setReportPdfUrl(publicData.publicUrl);
        setUploadSuccess(true);
        setTimeout(() => setUploadSuccess(false), 3500);
      }
    } catch (err) {
      console.error("Error subiendo PDF:", err);
      setUploadError("Error inesperado al subir el archivo PDF.");
    } finally {
      setUploading(false);
    }
  };

  const normalizedCandidatePhone =
    order.candidate_phone &&
    order.candidate_phone.trim() &&
    order.candidate_phone.trim().toLowerCase() !== "sin registrar" &&
    order.candidate_phone.trim().toLowerCase() !== "n/a"
      ? order.candidate_phone.trim()
      : "";

  const normalizedCandidateAddress =
    order.candidate_address &&
    order.candidate_address.trim() &&
    order.candidate_address.trim().toLowerCase() !== "por confirmar"
      ? order.candidate_address.trim()
      : order.evaluated_city?.trim() || "";

  const normalizedCompanyPhone =
    order.company_phone &&
    order.company_phone.trim() &&
    order.company_phone.trim() !== "3150000000" &&
    order.company_phone.trim() !== "3000000000"
      ? order.company_phone.trim()
      : "";

  const formattedScheduledForWhatsapp = scheduledDateLocal
    ? formatDateTimeLocalLabel(scheduledDateLocal)
    : order.scheduled_date && order.scheduled_date !== "Por agendar"
    ? order.scheduled_date
    : "Fecha y hora por confirmar";

  const candidateCitationLink = generateCandidatePolygraphCitationLink({
    candidatePhone: normalizedCandidatePhone,
    candidateName: order.candidate_name,
    companyName: order.company_name,
    scheduledDateText: formattedScheduledForWhatsapp,
    studyType: order.study_type,
    appointmentType: order.job_title,
    locationAddress: normalizedCandidateAddress || undefined,
  });

  const companyDeliveryLink = generateCompanyReportDeliveryLink({
    companyPhone: normalizedCompanyPhone,
    companyName: order.company_name,
    candidateName: order.candidate_name,
    candidateNationalId: order.national_id,
    status,
    studyType: order.study_type,
    studyLabel: order.job_title,
    finalConceptSummary: finalConcept
      ? finalConcept.slice(0, 140) + (finalConcept.length > 140 ? "..." : "")
      : undefined,
  });

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);

    try {
      let nextScheduledRaw: string | null = null;
      let nextScheduledDisplay = "Por agendar";

      if (scheduledDateLocal.trim()) {
        const parsed = new Date(scheduledDateLocal);
        if (!Number.isNaN(parsed.getTime())) {
          nextScheduledRaw = parsed.toISOString();
          nextScheduledDisplay = formatDateTimeLocalLabel(scheduledDateLocal);
        }
      }

      const updated: DemoSecurityOrder = {
        ...order,
        status,
        scheduled_date_raw: nextScheduledRaw,
        scheduled_date: nextScheduledDisplay,
        final_concept: finalConcept.trim(),
        report_pdf_url: reportPdfUrl,
      };

      await onSaveOrder(updated);
      setSaveSuccess(true);
      if (isInline) {
        setTimeout(() => {
          setSaveSuccess(false);
        }, 2500);
      } else {
        setTimeout(() => {
          setSaveSuccess(false);
          onClose();
        }, 1100);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "No fue posible guardar los cambios en Supabase. Intenta nuevamente.";
      setSaveError(msg);
    } finally {
      setSaving(false);
    }
  };

  const scopeCards = [
    {
      key: "background",
      label: "Antecedentes",
      included: includeBackground,
    },
    {
      key: "home_visit",
      label: "Visita Domiciliaria",
      included: includeHomeVisit,
    },
    {
      key: "polygraph",
      label: "Poligrafía",
      included: includePolygraph,
    },
  ];

  const panelContent = (
    <div
      className={
        isInline
          ? "bg-white w-full rounded-xl border border-slate-200 flex flex-col overflow-hidden max-h-[calc(100vh-6rem)]"
          : "bg-white w-full max-w-xl max-h-[92vh] rounded-xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
      }
      onClick={(e) => e.stopPropagation()}
    >
      {/* Clean Corporate Header */}
      <div className="px-5 py-4 border-b border-slate-200 bg-white flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
              Gestión de Estudio
            </h2>
            <span className="text-[11px] font-mono tabular-nums font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap">
              #{order.id.slice(0, 8)}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {order.job_title}
          </p>
        </div>

        {!isInline && (
          <button
            type="button"
            disabled={saving || uploading}
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center shrink-0 transition-colors"
            title="Cerrar panel"
            aria-label="Cerrar panel de gestión de estudio"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="p-5 space-y-4 overflow-y-auto flex-1">
        {/* Save Success Alert */}
        {saveSuccess && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-800 text-xs font-medium flex items-start gap-2">
            <CheckCircle2
              className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>
              Cambios guardados en Supabase. El dictamen ya está visible para{" "}
              {order.company_name}.
            </span>
          </div>
        )}

        {/* Save Error Alert */}
        {saveError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200/70 text-rose-800 text-xs font-medium flex items-start gap-2">
            <AlertTriangle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>{saveError}</span>
          </div>
        )}

        {/* Evaluado Summary Card */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                  {order.candidate_name}
                </h3>
                {order.is_external_candidate && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-white text-slate-600 border border-slate-200 whitespace-nowrap">
                    <UserCheck
                      className="w-3 h-3 text-slate-500"
                      strokeWidth={1.75}
                    />
                    Externo
                  </span>
                )}
              </div>
              <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                C.C. {order.national_id}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 text-xs pt-1 border-t border-slate-200/80">
            <div className="flex items-center gap-2 text-slate-700 min-w-0">
              <Building2
                className="w-3.5 h-3.5 text-slate-400 shrink-0"
                strokeWidth={1.75}
              />
              <span className="font-medium text-slate-900 truncate">
                {order.company_name}
              </span>
            </div>

            <div className="flex items-center gap-2 text-slate-600 min-w-0">
              <Phone
                className="w-3.5 h-3.5 text-slate-400 shrink-0"
                strokeWidth={1.75}
              />
              <span className="font-mono tabular-nums truncate">
                {normalizedCandidatePhone
                  ? `+57 ${normalizedCandidatePhone}`
                  : "Teléfono sin registrar"}
              </span>
            </div>

            <div className="flex items-start gap-2 text-slate-600 min-w-0">
              <MapPin
                className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span className="leading-snug">
                {normalizedCandidateAddress || "Dirección por confirmar"}
              </span>
            </div>
          </div>

          {/* Alcance Contratado Pills */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {scopeCards.map((item) => (
              <span
                key={item.key}
                className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border whitespace-nowrap ${
                  item.included
                    ? "bg-white text-slate-700 border-slate-200"
                    : "bg-slate-100/70 text-slate-400 border-slate-200/60 line-through"
                }`}
              >
                {item.included ? (
                  <CheckCircle2
                    className="w-3 h-3 text-emerald-600 shrink-0"
                    strokeWidth={1.75}
                  />
                ) : (
                  <Minus
                    className="w-3 h-3 text-slate-400 shrink-0"
                    strokeWidth={1.75}
                  />
                )}
                <span>{item.label}</span>
              </span>
            ))}
          </div>

          {/* Soportes: Hoja de Vida PDF & Diploma */}
          <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
            {order.resume_pdf_url ? (
              <button
                type="button"
                onClick={() => openSecureDocument(order.resume_pdf_url)}
                className="h-8 px-3 rounded-lg bg-white hover:bg-[#EFF6FF] border border-slate-200 hover:border-blue-200 text-slate-700 hover:text-[#005DA4] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Hoja de Vida PDF</span>
                <ExternalLink
                  className="w-3 h-3 text-slate-400 shrink-0"
                  strokeWidth={1.75}
                />
              </button>
            ) : (
              <span className="text-xs text-slate-500">
                Sin Hoja de Vida adjunta
              </span>
            )}

            {order.course_diploma_url && (
              <button
                type="button"
                onClick={() => openSecureDocument(order.course_diploma_url)}
                className="h-8 px-3 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200 text-slate-700 hover:text-emerald-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Shield
                  className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                  strokeWidth={1.75}
                />
                <span>Diploma SuperVigilancia</span>
                <ExternalLink
                  className="w-3 h-3 text-slate-400 shrink-0"
                  strokeWidth={1.75}
                />
              </button>
            )}
          </div>
        </div>

        {/* Observaciones de la Empresa */}
        {order.notes && (
          <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/70 space-y-1">
            <span className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
              <StickyNote className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>Observaciones de la Empresa</span>
            </span>
            <p className="text-xs text-slate-700 leading-relaxed">
              {order.notes}
            </p>
          </div>
        )}

        {/* Formulario: Estado y Fecha de Cita */}
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor={`${fieldPrefix}-status-select`}
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
            >
              <Clock
                className="w-3.5 h-3.5 text-slate-400"
                strokeWidth={1.75}
              />
              <span>Estado</span>
            </label>
            <select
              id={`${fieldPrefix}-status-select`}
              value={status}
              onChange={(e) => setStatus(e.target.value as SecurityStudyStatus)}
              className="w-full h-10 px-3 text-xs font-medium text-slate-900 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] transition-colors"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`${fieldPrefix}-scheduled-datetime`}
                className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <Calendar
                  className="w-3.5 h-3.5 text-slate-400"
                  strokeWidth={1.75}
                />
                <span>Fecha y Hora de Cita</span>
              </label>
              {scheduledDateLocal && (
                <button
                  type="button"
                  onClick={() => setScheduledDateLocal("")}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline"
                >
                  Limpiar
                </button>
              )}
            </div>
            <input
              id={`${fieldPrefix}-scheduled-datetime`}
              type="datetime-local"
              value={scheduledDateLocal}
              onChange={(e) => setScheduledDateLocal(e.target.value)}
              className="w-full h-10 px-3 text-xs text-slate-900 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] font-mono tabular-nums transition-colors"
            />
          </div>

          {/* Concepto Ejecutivo / Dictamen */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor={`${fieldPrefix}-final-concept`}
                className="text-xs font-semibold text-slate-700"
              >
                Concepto Ejecutivo / Dictamen
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyTemplate("favorable")}
                  className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/70 hover:bg-emerald-100/70 whitespace-nowrap transition-colors"
                >
                  + Favorable
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate("desfavorable")}
                  className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200/70 hover:bg-rose-100/70 whitespace-nowrap transition-colors"
                >
                  + Riesgo
                </button>
              </div>
            </div>
            <textarea
              id={`${fieldPrefix}-final-concept`}
              rows={4}
              value={finalConcept}
              onChange={(e) => setFinalConcept(e.target.value)}
              placeholder="Redacta las conclusiones técnicas del estudio de confiabilidad..."
              className="w-full text-xs text-slate-900 p-3 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#005DA4]/15 focus:border-[#005DA4] leading-relaxed transition-colors"
            />
          </div>

          {/* Informe Pericial PDF */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <FileCheck2
                className="w-3.5 h-3.5 text-slate-400"
                strokeWidth={1.75}
              />
              <span>Informe Pericial PDF</span>
            </span>

            {reportPdfUrl ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block truncate">
                      Informe cargado
                    </span>
                    <button
                      type="button"
                      onClick={() => openSecureDocument(reportPdfUrl)}
                      className="text-[11px] font-medium text-[#005DA4] hover:underline inline-flex items-center gap-1 truncate"
                    >
                      <span>Abrir enlace firmado</span>
                      <ExternalLink
                        className="w-3 h-3 shrink-0"
                        strokeWidth={1.75}
                      />
                    </button>
                  </div>
                </div>

                <label className="h-8 px-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium inline-flex items-center justify-center cursor-pointer shrink-0 whitespace-nowrap transition-colors">
                  <span>{uploading ? "Subiendo..." : "Reemplazar"}</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    disabled={uploading}
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            ) : (
              <label className="border border-dashed border-slate-300 hover:border-[#005DA4] rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer transition-colors text-center bg-slate-50/70 hover:bg-[#EFF6FF]/40">
                <Upload
                  className="w-4 h-4 text-slate-400 mb-1.5"
                  strokeWidth={1.75}
                />
                <span className="text-xs font-medium text-slate-700">
                  {uploading
                    ? "Subiendo a Supabase Storage..."
                    : "Cargar Informe Pericial PDF"}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  Formato PDF hasta 25 MB (descarga segura con enlace firmado)
                </span>
                <input
                  type="file"
                  accept="application/pdf"
                  disabled={uploading}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            )}

            {uploadError && (
              <div className="p-2.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200/70 text-[11px] font-medium flex items-center gap-1.5">
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-600 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{uploadError}</span>
              </div>
            )}

            {uploadSuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/70 text-[11px] font-medium flex items-center gap-1.5">
                <CheckCircle2
                  className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                  strokeWidth={1.75}
                />
                <span>
                  PDF almacenado correctamente en Supabase Storage (documents).
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Footer Actions */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/80 space-y-2.5 shrink-0">
        <button
          type="button"
          disabled={saving || uploading}
          onClick={handleSave}
          className="w-full h-10 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors disabled:opacity-60"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{saving ? "Guardando..." : "Guardar Cambios"}</span>
        </button>

        {/* Two WhatsApp Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {normalizedCandidatePhone ? (
            <a
              href={candidateCitationLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200/70 text-emerald-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <MessageCircle
                className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                strokeWidth={1.75}
              />
              <span>Citar Evaluado</span>
            </a>
          ) : (
            <div className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
              <MessageCircle
                className="w-3.5 h-3.5 text-slate-400 shrink-0"
                strokeWidth={1.75}
              />
              <span>Sin tel. evaluado</span>
            </div>
          )}

          {normalizedCompanyPhone ? (
            <a
              href={companyDeliveryLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[180px] h-9 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <MessageCircle
                className="w-3.5 h-3.5 text-slate-500 shrink-0"
                strokeWidth={1.75}
              />
              <span>Entregar Informe a Empresa</span>
            </a>
          ) : (
            <div className="flex-1 min-w-[180px] h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
              <MessageCircle
                className="w-3.5 h-3.5 text-slate-400 shrink-0"
                strokeWidth={1.75}
              />
              <span>Sin tel. empresa</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (isInline) {
    return panelContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-end p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Gestión de orden de estudio ${order.id}`}
      onClick={() => {
        if (!saving && !uploading) onClose();
      }}
    >
      {panelContent}
    </div>
  );
}
