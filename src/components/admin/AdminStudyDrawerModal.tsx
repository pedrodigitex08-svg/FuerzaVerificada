"use client";

import { useState, useEffect } from "react";
import {
  X,
  Shield,
  FileCheck2,
  Calendar,
  Building2,
  User,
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
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && !uploading) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [order, saving, uploading, onClose]);

  if (!order) return null;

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
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1100);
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
      label: "Antecedentes y Judicial",
      included: includeBackground,
    },
    {
      key: "home_visit",
      label: "Visita Domiciliaria",
      included: includeHomeVisit,
    },
    {
      key: "polygraph",
      label: "Poligrafía Pre-empleo",
      included: includePolygraph,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-end p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Gestión de orden de estudio ${order.id}`}
      onClick={() => {
        if (!saving && !uploading) onClose();
      }}
    >
      {/* Drawer Container */}
      <div
        className="bg-white w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl shadow-2xl flex flex-col border border-slate-200/90"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-800 bg-slate-900 text-white flex items-center justify-between sticky top-0 z-10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Shield className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-2 flex-wrap">
                <span>Orden #{order.id.slice(0, 8)}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono truncate max-w-[260px]">
                  {order.job_title}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Cliente solicitante:{" "}
                <strong className="text-white font-semibold">
                  {order.company_name}
                </strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving || uploading}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            title="Cerrar panel"
            aria-label="Cerrar panel de gestión de orden"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="p-5 sm:p-6 space-y-5 flex-1">
          {/* Save Success Toast */}
          {saveSuccess && (
            <div className="p-3.5 rounded-lg bg-emerald-600 text-white text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>
                Orden actualizada con éxito en Supabase. La empresa cliente ya puede consultar el dictamen.
              </span>
            </div>
          )}

          {/* Save Error Alert */}
          {saveError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertTriangle
                className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span>{saveError}</span>
            </div>
          )}

          {/* SECTION 1: CANDIDATE INFO & VISITING ADDRESS */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ficha del Evaluado</span>
                {order.is_external_candidate && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200 normal-case tracking-normal">
                    <UserCheck className="w-3 h-3 text-slate-500" strokeWidth={1.75} />
                    Externo
                  </span>
                )}
              </span>
              <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                C.C. {order.national_id}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <span className="text-slate-400 text-[11px] block">
                  Nombre Completo
                </span>
                <span className="font-semibold text-slate-900">
                  {order.candidate_name}
                </span>
              </div>
              <div>
                <span className="text-slate-400 text-[11px] block">
                  Teléfono / WhatsApp
                </span>
                <span className="font-semibold text-slate-900 font-mono tabular-nums">
                  {normalizedCandidatePhone
                    ? `+57 ${normalizedCandidatePhone}`
                    : "Sin registro"}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-400 text-[11px] flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Ubicación / Dirección de Evaluación</span>
                </span>
                <span className="font-medium text-slate-800">
                  {normalizedCandidateAddress || "Sin registro"}
                </span>
              </div>
            </div>

            {/* Observaciones de la empresa solicitante */}
            {order.notes && (
              <div className="p-3 rounded-md bg-white border border-slate-200/80 text-xs space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 flex items-center gap-1">
                  <StickyNote className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Observaciones de la Empresa</span>
                </span>
                <p className="text-slate-700 leading-relaxed">{order.notes}</p>
              </div>
            )}

            {/* Soportes y HV PDF */}
            <div className="pt-1 flex flex-wrap gap-2">
              {order.resume_pdf_url ? (
                <button
                  type="button"
                  onClick={() => openSecureDocument(order.resume_pdf_url)}
                  className="btn-secondary text-[11px] h-8 px-2.5 inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                  <span>Ver / Descargar Hoja de Vida</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 py-1">
                  Sin HV adjunta
                </span>
              )}

              {order.course_diploma_url ? (
                <button
                  type="button"
                  onClick={() => openSecureDocument(order.course_diploma_url)}
                  className="btn-secondary text-[11px] h-8 px-2.5 inline-flex items-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                  <span>Diploma SuperVigilancia</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                </button>
              ) : null}
            </div>
          </div>

          {/* SECTION 2: ALCANCE REAL CONTRATADO */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
              Alcance Contratado ({order.job_title})
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {scopeCards.map((item) => (
                <div
                  key={item.key}
                  className={`p-2.5 rounded-md border flex items-center gap-2 ${
                    item.included
                      ? "border-emerald-200/80 bg-emerald-50/40"
                      : "border-slate-200/70 bg-slate-50 opacity-60"
                  }`}
                >
                  {item.included ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 shrink-0"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <Minus
                      className="w-4 h-4 text-slate-400 shrink-0"
                      strokeWidth={1.75}
                    />
                  )}
                  <span
                    className={`text-xs font-medium ${
                      item.included ? "text-slate-800" : "text-slate-500 line-through"
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* SECTION 3: ESTADO Y CITACIÓN */}
          <div className="space-y-3 p-4 rounded-lg border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex items-center justify-between">
              <label
                htmlFor="order-status-select"
                className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5"
              >
                <Clock className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                <span>Estado del Estudio</span>
              </label>
              <span className="text-[11px] text-slate-400">
                Actualiza el avance del caso
              </span>
            </div>

            <select
              id="order-status-select"
              value={status}
              onChange={(e) => setStatus(e.target.value as SecurityStudyStatus)}
              className="w-full h-10 text-xs font-medium px-3 rounded-md border border-slate-200/90 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Scheduled Date Field (ISO-safe datetime-local) */}
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="order-scheduled-datetime"
                  className="text-xs font-medium text-slate-700 flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                  <span>Fecha y Hora de Programación</span>
                </label>
                {scheduledDateLocal && (
                  <button
                    type="button"
                    onClick={() => setScheduledDateLocal("")}
                    className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                  >
                    Limpiar fecha
                  </button>
                )}
              </div>
              <input
                id="order-scheduled-datetime"
                type="datetime-local"
                value={scheduledDateLocal}
                onChange={(e) => setScheduledDateLocal(e.target.value)}
                className="w-full h-10 text-xs px-3.5 rounded-md border border-slate-200/90 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono tabular-nums"
              />
            </div>

            {/* Candidate WhatsApp Citation Button */}
            <div className="pt-1">
              {normalizedCandidatePhone ? (
                <a
                  href={candidateCitationLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full btn-secondary text-xs h-9 flex items-center justify-center gap-2 border-emerald-200/80 text-emerald-800 hover:bg-emerald-50/60"
                >
                  <MessageCircle
                    className="w-4 h-4 text-emerald-600"
                    strokeWidth={1.75}
                  />
                  <span>Enviar Citación al Evaluado por WhatsApp</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                </a>
              ) : (
                <div className="w-full h-9 px-3 rounded-md border border-slate-200 bg-slate-50 text-slate-500 text-xs flex items-center justify-center gap-2">
                  <MessageCircle className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                  <span>Sin teléfono del evaluado registrado para WhatsApp</span>
                </div>
              )}
            </div>
          </div>

          {/* SECTION 4: DICTAMEN / CONCEPTO FINAL EJECUTIVO */}
          <div className="space-y-2 p-4 rounded-lg border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor="final-concept-textarea"
                className="text-xs font-semibold uppercase tracking-wider text-slate-700"
              >
                Concepto Final Ejecutivo (Analista)
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyTemplate("favorable")}
                  className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-50/80 text-emerald-700 border border-emerald-200/60 hover:bg-emerald-100"
                >
                  + Plantilla Favorable
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate("desfavorable")}
                  className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-rose-50/80 text-rose-700 border border-rose-200/60 hover:bg-rose-100"
                >
                  + Plantilla Riesgo
                </button>
              </div>
            </div>

            <textarea
              id="final-concept-textarea"
              rows={4}
              value={finalConcept}
              onChange={(e) => setFinalConcept(e.target.value)}
              placeholder="Redacta las conclusiones técnicas del estudio de confiabilidad..."
              className="w-full text-xs p-3 rounded-md border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 leading-relaxed"
            />
          </div>

          {/* SECTION 5: CARGA DEL INFORME CONFIDENCIAL EN PDF */}
          <div className="space-y-3 p-4 rounded-lg border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-slate-700" strokeWidth={1.75} />
                  <span>Informe Confidencial en PDF</span>
                </span>
                <p className="text-[11px] text-slate-400">
                  Al cargar el PDF, la empresa cliente lo descargará con enlace firmado en su panel.
                </p>
              </div>
            </div>

            {reportPdfUrl ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 rounded-md bg-emerald-100/80 text-emerald-700 shrink-0">
                    <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 block truncate">
                      Informe cargado y disponible
                    </span>
                    <button
                      type="button"
                      onClick={() => openSecureDocument(reportPdfUrl)}
                      className="text-[11px] text-emerald-700 hover:underline flex items-center gap-1 truncate"
                    >
                      <span>Abrir con enlace firmado (1h)</span>
                      <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                <label className="btn-secondary text-[11px] h-8 px-2.5 cursor-pointer shrink-0">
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
              <label className="border-2 border-dashed border-slate-300 hover:border-slate-400 rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer transition-colors text-center bg-slate-50/50">
                <Upload className="w-5 h-5 text-slate-400 mb-1" strokeWidth={1.75} />
                <span className="text-xs font-medium text-slate-700">
                  {uploading
                    ? "Subiendo a Supabase Storage..."
                    : "Subir Informe PDF Firmado"}
                </span>
                <span className="text-[10px] text-slate-400">PDF hasta 25 MB</span>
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
              <div className="p-2.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-medium flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" strokeWidth={1.75} />
                <span>{uploadError}</span>
              </div>
            )}

            {uploadSuccess && (
              <div className="p-2.5 rounded-md bg-emerald-50/80 text-emerald-800 text-[11px] font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                <span>
                  PDF almacenado correctamente en Supabase Storage (Bucket: documents).
                </span>
              </div>
            )}
          </div>

          {/* SECTION 6: NOTIFICAR A LA EMPRESA */}
          <div className="pt-1">
            {normalizedCompanyPhone ? (
              <a
                href={companyDeliveryLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full btn-secondary text-xs h-10 flex items-center justify-center gap-2 border-slate-300 text-slate-800 hover:bg-slate-100"
              >
                <Building2 className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
                <span>
                  Notificar Entrega del Dictamen a la Empresa ({order.company_name})
                </span>
                <ExternalLink className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
              </a>
            ) : (
              <div className="w-full h-10 px-3 rounded-md border border-slate-200 bg-slate-50 text-slate-500 text-xs flex items-center justify-center gap-2">
                <Building2 className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                <span>
                  Empresa sin teléfono válido registrado ({order.company_name})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Drawer Footer Actions */}
        <div className="p-4 border-t border-slate-200/80 bg-slate-50 flex items-center justify-between sticky bottom-0 z-10 shrink-0">
          <button
            type="button"
            disabled={saving || uploading}
            onClick={onClose}
            className="btn-secondary text-xs h-9 px-4"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={saving || uploading}
            onClick={handleSave}
            className="btn-primary text-xs h-9 px-5 font-medium flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
            <span>
              {saving ? "Guardando..." : "Guardar Dictamen y Actualizar"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
