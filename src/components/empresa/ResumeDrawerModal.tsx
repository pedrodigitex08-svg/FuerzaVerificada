"use client";

import { useState, useEffect } from "react";
import {
  X,
  FileText,
  FileCheck,
  CreditCard,
  Download,
  ExternalLink,
  Shield,
  Phone,
  Mail,
  MessageCircle,
  AlertTriangle,
  CheckCircle2,
  BadgeCheck,
  Clock,
  Lock,
  Save,
  Check,
  AlertCircle,
} from "lucide-react";
import { ProfileSegment, SecurityRoleType } from "@/types/database";
import {
  formatSecurityRoleLabel,
  inferProfileSegment,
} from "@/lib/utils/roleNormalizer";
import { openSecureDocument } from "@/lib/utils/storageSecurity";

function normalizeColombianWhatsApp(rawPhone?: string | null): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("5757") && digits.length === 14) {
    return digits.slice(2);
  }
  if (digits.startsWith("57") && digits.length === 12) {
    return digits;
  }
  if (digits.length === 10 && digits.startsWith("3")) {
    return `57${digits}`;
  }
  if (digits.startsWith("57") && digits.length > 10) {
    return digits;
  }
  if (digits.length === 10) {
    return `57${digits}`;
  }
  return digits;
}

function formatColombianDisplayPhone(rawPhone?: string | null): string {
  const normalized = normalizeColombianWhatsApp(rawPhone);
  if (!normalized) return "";
  if (normalized.startsWith("57") && normalized.length === 12) {
    return `+57 ${normalized.slice(2)}`;
  }
  return `+${normalized}`;
}

interface ResumeDrawerModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: {
    id: string;
    full_name: string;
    national_id: string;
    phone_whatsapp: string;
    email?: string | null;
    is_verified?: boolean;
    profile_segment?: ProfileSegment | null;
    city: string;
    locality?: string | null;
    primary_role: SecurityRoleType;
    years_experience: number;
    has_military_booklet: boolean;
    has_own_motorcycle: boolean;
    motorcycle_cc?: number | null;
    available_immediately: boolean;
    avatar_url?: string | null;
    resume_pdf_url?: string | null;
    diploma_pdf_url?: string | null;
    cedula_pdf_url?: string | null;
    has_resume_pdf?: boolean;
    has_diploma_pdf?: boolean;
    has_cedula_pdf?: boolean;
    course_name?: string | null;
    completion_date?: string | null;
    expiration_date?: string | null;
    days_remaining?: number | null;
    match_score?: number;
    work_history?: { company: string; role: string; dates: string }[];
  } | null;
  onOpenStudyModal?: () => void;
  recruiterNotes?: string | null;
  onSaveRecruiterNotes?: (notes: string) => Promise<boolean | void>;
}

export function ResumeDrawerModal({
  isOpen,
  onClose,
  candidate,
  onOpenStudyModal,
  recruiterNotes,
  onSaveRecruiterNotes,
}: ResumeDrawerModalProps) {
  const [notesDraft, setNotesDraft] = useState(recruiterNotes || "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesFeedback, setNotesFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setNotesDraft(recruiterNotes || "");
    setNotesFeedback(null);
  }, [candidate?.id, recruiterNotes]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !candidate) return null;

  const normalizedWaPhone = normalizeColombianWhatsApp(
    candidate.phone_whatsapp
  );
  const displayPhone = formatColombianDisplayPhone(candidate.phone_whatsapp);
  const telHref =
    normalizedWaPhone.length >= 7 ? `tel:+${normalizedWaPhone}` : null;
  const validEmail =
    candidate.email && candidate.email.trim().includes("@")
      ? candidate.email.trim()
      : null;
  const mailtoHref = validEmail ? `mailto:${validEmail}` : null;
  const whatsappHref =
    normalizedWaPhone.length >= 10
      ? `https://wa.me/${normalizedWaPhone}?text=${encodeURIComponent(
          `Hola ${candidate.full_name}, te escribimos de nuestra empresa de seguridad a través de FuerzaVerificada.`
        )}`
      : null;

  const resolvedSegment =
    candidate.profile_segment || inferProfileSegment(candidate.primary_role);
  const isAdministrative = resolvedSegment === "administrativo";
  const isVerifiedCandidate = candidate.is_verified === true;

  const handleSaveNotesClick = async () => {
    if (!onSaveRecruiterNotes || savingNotes) return;
    setSavingNotes(true);
    setNotesFeedback(null);
    try {
      const result = await onSaveRecruiterNotes(notesDraft);
      if (result === false) {
        setNotesFeedback({
          type: "error",
          text: "No se pudo guardar la nota.",
        });
      } else {
        setNotesFeedback({
          type: "success",
          text: "Nota guardada",
        });
      }
    } catch {
      setNotesFeedback({
        type: "error",
        text: "Error al guardar la nota.",
      });
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-end p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Expediente del aspirante ${candidate.full_name}`}
    >
      {/* Background click to close */}
      <div className="fixed inset-0" onClick={onClose} />

      {/* Slide-over panel */}
      <div className="relative z-10 w-full max-w-xl bg-white max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl border border-slate-200/90 flex flex-col justify-between">
        <div>
          {/* Header */}
          <div className="p-5 border-b border-slate-200/80 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Expediente del Aspirante
              </span>
              {candidate.match_score !== undefined && (
                <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 bg-emerald-50/80 border border-emerald-200/60 px-2 py-0.5 rounded-md">
                  {candidate.match_score}% Match
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar expediente del aspirante"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="p-6 space-y-6">
            {/* Candidate Identity Card */}
            <div className="p-5 rounded-xl bg-slate-900 text-white space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap pb-3 border-b border-slate-800">
                {isVerifiedCandidate ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-700/60 px-2.5 py-0.5 rounded-full">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
                    <span>
                      Expediente Verificado
                      {!isAdministrative ? " · SuperVigilancia" : ""}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 bg-slate-800 border border-slate-700 px-2.5 py-0.5 rounded-full">
                    <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                    <span>Verificación pendiente</span>
                  </span>
                )}
                {!isAdministrative && (
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {typeof candidate.days_remaining === "number" &&
                    candidate.days_remaining > 0
                      ? `${candidate.days_remaining} días restantes`
                      : "Sin registro de vigencia"}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3.5">
                {candidate.avatar_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={candidate.avatar_url}
                    alt={candidate.full_name}
                    className="w-11 h-11 rounded-full object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#0B3B70] border border-slate-700 flex items-center justify-center font-semibold text-white text-base shrink-0">
                    {candidate.full_name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-semibold tracking-tight text-white leading-tight truncate">
                    {candidate.full_name}
                  </h3>
                  <div className="text-xs font-medium text-emerald-400 font-mono mt-0.5 truncate">
                    {formatSecurityRoleLabel(candidate.primary_role)}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                    C.C. {candidate.national_id} · {candidate.city}{" "}
                    {candidate.locality ? `(${candidate.locality})` : ""}
                  </div>
                </div>
              </div>

              {/* Technical attributes */}
              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-800">
                <div className="p-2 rounded-md bg-slate-950/60 border border-slate-800 text-center">
                  <span className="text-[10px] text-slate-400 block">
                    Experiencia
                  </span>
                  <span className="font-semibold text-white font-mono tabular-nums">
                    {candidate.years_experience} años
                  </span>
                </div>
                <div className="p-2 rounded-md bg-slate-950/60 border border-slate-800 text-center">
                  <span className="text-[10px] text-slate-400 block">
                    Libreta Militar
                  </span>
                  <span className="font-semibold text-white">
                    {candidate.has_military_booklet ? "Al día" : "No"}
                  </span>
                </div>
                <div className="p-2 rounded-md bg-slate-950/60 border border-slate-800 text-center">
                  <span className="text-[10px] text-slate-400 block">
                    Moto Propia
                  </span>
                  <span className="font-semibold text-white tabular-nums">
                    {candidate.has_own_motorcycle
                      ? `${candidate.motorcycle_cc || 150}cc`
                      : "No"}
                  </span>
                </div>
              </div>
            </div>

            {/* DOWNLOAD RESUME / HOJA DE VIDA SECTION */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Documentos y Soportes Originales
              </h4>

              <div className="space-y-2 text-xs">
                {/* 1. PDF Resume */}
                <div className="p-3.5 rounded-lg border border-slate-200/90 bg-slate-50/70 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-white border border-slate-200/90 flex items-center justify-center text-slate-700 shrink-0">
                      <FileText
                        className="w-4 h-4 text-slate-700"
                        strokeWidth={1.75}
                      />
                    </div>
                    <div className="min-w-0">
                      <strong className="text-slate-900 block font-semibold truncate">
                        Hoja de Vida Completa (PDF)
                      </strong>
                      <span className="text-[11px] text-slate-500">
                        Formato tradicional con referencias y datos personales
                      </span>
                    </div>
                  </div>
                  {candidate.resume_pdf_url ? (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(candidate.resume_pdf_url!)}
                      className="btn-secondary text-xs h-8 px-3 font-semibold text-slate-800 hover:text-slate-950 inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <Download
                        className="w-3.5 h-3.5 text-slate-700"
                        strokeWidth={1.75}
                      />
                      Ver / Descargar PDF
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full font-medium shrink-0">
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>Pendiente</span>
                    </span>
                  )}
                </div>

                {/* 2. Course Diploma */}
                <div className="p-3.5 rounded-lg border border-slate-200/90 bg-slate-50/70 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-white border border-slate-200/90 flex items-center justify-center text-emerald-600 shrink-0">
                      <FileCheck
                        className="w-4 h-4 text-emerald-600"
                        strokeWidth={1.75}
                      />
                    </div>
                    <div className="min-w-0">
                      <strong className="text-slate-900 block font-semibold truncate">
                        Certificado / Diploma de Curso de Vigilancia
                      </strong>
                      <span className="text-[11px] text-slate-500">
                        {candidate.course_name ||
                          "Expedido por Academia con aval MinDefensa"}
                      </span>
                    </div>
                  </div>
                  {candidate.diploma_pdf_url ? (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(candidate.diploma_pdf_url!)}
                      className="btn-secondary text-xs h-8 px-3 font-semibold text-slate-800 hover:text-slate-950 inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <ExternalLink
                        className="w-3.5 h-3.5 text-slate-700"
                        strokeWidth={1.75}
                      />
                      Ver Diploma
                    </button>
                  ) : candidate.has_diploma_pdf === false ? (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full font-medium shrink-0">
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>Pendiente</span>
                    </span>
                  ) : (
                    <span className="badge-emerald inline-flex items-center gap-1 text-[11px] font-mono shrink-0">
                      <CheckCircle2
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>Registrado</span>
                    </span>
                  )}
                </div>

                {/* 3. Cédula */}
                <div className="p-3.5 rounded-lg border border-slate-200/90 bg-slate-50/70 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-white border border-slate-200/90 flex items-center justify-center text-slate-700 shrink-0">
                      <CreditCard
                        className="w-4 h-4 text-slate-600"
                        strokeWidth={1.75}
                      />
                    </div>
                    <div className="min-w-0">
                      <strong className="text-slate-900 block font-semibold truncate">
                        Cédula de Ciudadanía (Cotejo de Identidad)
                      </strong>
                      <span className="text-[11px] text-slate-500">
                        Copia digital de documento de identidad
                      </span>
                    </div>
                  </div>
                  {candidate.cedula_pdf_url ? (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(candidate.cedula_pdf_url!)}
                      className="btn-secondary text-xs h-8 px-3 font-semibold text-slate-800 hover:text-slate-950 inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <ExternalLink
                        className="w-3.5 h-3.5 text-slate-700"
                        strokeWidth={1.75}
                      />
                      Ver Cédula
                    </button>
                  ) : candidate.has_cedula_pdf === false ? (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full font-medium shrink-0">
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>Pendiente</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium bg-emerald-50/80 px-2 py-0.5 rounded-md border border-emerald-200/60 shrink-0">
                      <CheckCircle2
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>Auditada</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Work History */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Historial de Experiencias Laborales
              </h4>

              <div className="space-y-2 text-xs">
                {candidate.work_history && candidate.work_history.length > 0 ? (
                  candidate.work_history.map((wh, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-md border border-slate-200/90 bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-slate-900 font-semibold">
                          {wh.company}
                        </strong>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {wh.dates}
                        </span>
                      </div>
                      <p className="text-slate-600 mt-0.5">{wh.role}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 italic py-2">
                    Sin registros adicionales de empresas anteriores.
                  </p>
                )}
              </div>
            </div>

            {/* Notas internas del reclutador (opcional) */}
            {onSaveRecruiterNotes && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Lock
                      className="w-3.5 h-3.5 text-[#005DA4]"
                      strokeWidth={1.75}
                    />
                    <span>Notas internas (solo visibles para tu empresa)</span>
                  </div>
                  {notesFeedback && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        notesFeedback.type === "success"
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }`}
                    >
                      {notesFeedback.type === "success" ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                      ) : (
                        <AlertCircle
                          className="w-3.5 h-3.5"
                          strokeWidth={1.75}
                        />
                      )}
                      <span>{notesFeedback.text}</span>
                    </span>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => {
                    setNotesDraft(e.target.value);
                    if (notesFeedback) setNotesFeedback(null);
                  }}
                  placeholder="Agrega observaciones privadas para tu equipo de selección..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveNotesClick}
                    disabled={savingNotes}
                    className="h-8 px-4 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{savingNotes ? "Guardando..." : "Guardar nota"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Quick Contact Bar (WhatsApp normalizado + tel: + mailto:) */}
            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/90 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    Contacto del Aspirante
                  </span>
                  <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                    {displayPhone || "Teléfono no registrado"}
                  </span>
                  {validEmail && (
                    <span className="text-[11px] text-slate-600 block mt-0.5 truncate">
                      {validEmail}
                    </span>
                  )}
                </div>
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-emerald text-xs h-9 px-3.5 font-medium inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Abrir WhatsApp</span>
                  </a>
                )}
              </div>

              {(telHref || mailtoHref) && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                  {telHref && (
                    <a
                      href={telHref}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Phone
                        className="w-3.5 h-3.5 text-[#005DA4]"
                        strokeWidth={1.75}
                      />
                      <span>Llamar</span>
                    </a>
                  )}
                  {mailtoHref && (
                    <a
                      href={mailtoHref}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Mail
                        className="w-3.5 h-3.5 text-[#005DA4]"
                        strokeWidth={1.75}
                      />
                      <span>Enviar correo</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Action Footer */}
        <div className="p-4 border-t border-slate-200/80 bg-slate-50/95 sticky bottom-0 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary flex-1 text-xs h-9 cursor-pointer"
          >
            Cerrar Expediente
          </button>
          {onOpenStudyModal && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStudyModal();
              }}
              className="btn-primary flex-[2] text-xs font-medium h-9 cursor-pointer"
            >
              <Shield
                className="w-4 h-4 text-emerald-400"
                strokeWidth={1.75}
              />
              Solicitar Poligrafía & Visita
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
