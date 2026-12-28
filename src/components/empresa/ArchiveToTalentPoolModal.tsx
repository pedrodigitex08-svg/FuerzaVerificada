"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Archive,
  FolderPlus,
  X,
  AlertCircle,
  CheckCircle2,
  Bookmark,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";

export const DEFAULT_TALENT_POOL_FOLDERS = [
  "Reserva General",
  "Operativos",
  "Escoltas",
  "Administrativos",
] as const;

export interface ArchiveToTalentPoolResult {
  companyId: string;
  candidateId: string;
  sourceApplicationId: string | null;
  folderName: string;
  notes: string | null;
  archivedAt: string;
}

interface ArchiveToTalentPoolModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyId: string | null;
  candidateId: string | null;
  candidateName: string;
  candidateNationalId?: string;
  candidateRole?: string;
  sourceApplicationId?: string | null;
  initialFolder?: string | null;
  initialNotes?: string | null;
  existingFolders?: string[];
  mode?: "archive" | "edit";
  onSaved?: (result: ArchiveToTalentPoolResult) => void;
}

export function ArchiveToTalentPoolModal({
  isOpen,
  onClose,
  companyId,
  candidateId,
  candidateName,
  candidateNationalId,
  candidateRole,
  sourceApplicationId = null,
  initialFolder = "Reserva General",
  initialNotes = "",
  existingFolders = [],
  mode = "archive",
  onSaved,
}: ArchiveToTalentPoolModalProps) {
  const folderOptions = useMemo(() => {
    const merged = new Set<string>(DEFAULT_TALENT_POOL_FOLDERS);
    for (const f of existingFolders) {
      const clean = f?.trim();
      if (clean) merged.add(clean);
    }
    if (initialFolder?.trim()) {
      merged.add(initialFolder.trim());
    }
    return Array.from(merged);
  }, [existingFolders, initialFolder]);

  const [selectedFolder, setSelectedFolder] = useState<string>(
    initialFolder?.trim() || "Reserva General"
  );
  const [useCustomFolder, setUseCustomFolder] = useState(false);
  const [customFolderName, setCustomFolderName] = useState("");
  const [notes, setNotes] = useState<string>(initialNotes || "");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedFolder(initialFolder?.trim() || "Reserva General");
    setUseCustomFolder(false);
    setCustomFolderName("");
    setNotes(initialNotes || "");
    setErrorMessage(null);
    setSavedSuccess(false);
  }, [isOpen, initialFolder, initialNotes, candidateId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const finalFolder = useCustomFolder
      ? customFolderName.trim()
      : selectedFolder.trim();

    if (!finalFolder) {
      setErrorMessage("Ingresa o selecciona una carpeta válida para el Banco de Talento.");
      return;
    }

    if (!candidateId) {
      setErrorMessage("No se encontró el identificador del candidato para archivar.");
      return;
    }

    setSaving(true);
    setErrorMessage(null);

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: userErr,
      } = await supabase.auth.getUser();

      if (userErr || !user) {
        throw new Error(
          userErr?.message || "Tu sesión expiró. Inicia sesión nuevamente."
        );
      }

      let activeCompanyId = companyId;
      if (!activeCompanyId) {
        const { context, isDisabled, error: ctxErr } =
          await resolveMyCompanyContext(supabase, {
            select: "id",
            existingUser: user,
          });

        if (isDisabled) {
          throw new Error(
            "Tu cuenta empresarial se encuentra desactivada por el administrador."
          );
        }
        if (ctxErr) {
          throw new Error(`Error al consultar tu empresa: ${ctxErr}`);
        }
        activeCompanyId = context?.companyId ?? null;
      }

      if (!activeCompanyId) {
        throw new Error("No se pudo identificar la empresa asociada a tu cuenta.");
      }

      const nowIso = new Date().toISOString();
      const cleanNotes = notes.trim() || null;

      const { error: upsertErr } = await supabase
        .from("company_talent_pool")
        .upsert(
          {
            company_id: activeCompanyId,
            candidate_id: candidateId,
            source_application_id: sourceApplicationId || null,
            folder_name: finalFolder,
            notes: cleanNotes,
            saved_by: user.id,
            updated_at: nowIso,
          },
          { onConflict: "company_id,candidate_id" }
        );

      if (upsertErr) {
        throw new Error(
          `No se pudo guardar en el Banco de Talento: ${upsertErr.message}`
        );
      }

      if (sourceApplicationId && mode === "archive") {
        const { error: appUpdateErr } = await supabase
          .from("applications")
          .update({
            archived_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", sourceApplicationId);

        if (appUpdateErr) {
          throw new Error(
            `El perfil se guardó en reserva, pero falló actualizar la postulación: ${appUpdateErr.message}`
          );
        }
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fv:company-applications-updated"));
      }

      setSavedSuccess(true);
      onSaved?.({
        companyId: activeCompanyId,
        candidateId,
        sourceApplicationId: sourceApplicationId || null,
        folderName: finalFolder,
        notes: cleanNotes,
        archivedAt: nowIso,
      });

      setTimeout(() => {
        setSavedSuccess(false);
        onClose();
      }, 650);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Ocurrió un error inesperado al archivar al candidato.";
      setErrorMessage(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-talent-pool-title"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-lg p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center shrink-0">
              {mode === "edit" ? (
                <Bookmark className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Archive className="w-4 h-4" strokeWidth={1.75} />
              )}
            </div>
            <div className="min-w-0">
              <h3
                id="archive-talent-pool-title"
                className="text-sm font-semibold text-slate-900 tracking-tight"
              >
                {mode === "edit"
                  ? "Editar carpeta en Banco de Talento"
                  : "Archivar en Banco de Talento"}
              </h3>
              <p className="text-xs text-slate-500">
                Guarda este perfil en reserva para futuras vacantes.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Cerrar modal de Banco de Talento"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5 text-xs">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
            Candidato en Reserva
          </span>
          <p className="text-sm font-semibold text-slate-900 truncate">
            {candidateName}
          </p>
          {(candidateNationalId || candidateRole) && (
            <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
              {candidateNationalId ? `C.C. ${candidateNationalId}` : ""}
              {candidateNationalId && candidateRole ? " · " : ""}
              {candidateRole || ""}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="talent-pool-folder-select"
                className="text-xs font-semibold text-slate-700"
              >
                Carpeta de reserva
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setUseCustomFolder((prev) => !prev);
                  setErrorMessage(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] hover:text-[#004882] transition-colors whitespace-nowrap cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {useCustomFolder ? "Usar carpeta existente" : "Nueva carpeta"}
                </span>
              </button>
            </div>

            {useCustomFolder ? (
              <input
                id="talent-pool-folder-select"
                type="text"
                maxLength={60}
                disabled={saving}
                value={customFolderName}
                onChange={(e) => {
                  setCustomFolderName(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Ej. Supervisores Zona Norte"
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
              />
            ) : (
              <select
                id="talent-pool-folder-select"
                disabled={saving}
                value={selectedFolder}
                onChange={(e) => {
                  setSelectedFolder(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 cursor-pointer"
              >
                {folderOptions.map((folder) => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="talent-pool-notes"
              className="text-xs font-semibold text-slate-700 block"
            >
              Nota interna de reserva (opcional)
            </label>
            <textarea
              id="talent-pool-notes"
              rows={3}
              disabled={saving}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Excelente entrevista y curso vigente; considerar para relevo nocturno en sede norte."
              className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
            />
          </div>

          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle
                className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span>{errorMessage}</span>
            </div>
          )}

          {savedSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <CheckCircle2
                className="w-4 h-4 text-emerald-600 shrink-0"
                strokeWidth={1.75}
              />
              <span>Candidato guardado correctamente en el Banco de Talento.</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || savedSuccess}
              className="h-9 px-4 rounded-lg bg-[#005DA4] hover:bg-[#004882] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Archive className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>
                {saving
                  ? "Guardando..."
                  : mode === "edit"
                  ? "Actualizar reserva"
                  : "Guardar en reserva"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
