"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Briefcase,
  PlusCircle,
  MapPin,
  ArrowRight,
  Zap,
  Users,
  Search,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  Copy,
  Archive,
  X,
  BarChart3,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";
import { formatSecurityRoleLabel } from "@/lib/utils/roleNormalizer";
import { formatShiftLabel } from "@/lib/utils/shiftNormalizer";

type VacancyLifecycleStatus = "activa" | "pausada" | "cerrada";
type StatusFilterTab = "todas" | VacancyLifecycleStatus;
type OwnershipFilter = "todas" | "mias";

interface VacancyItem {
  id: string;
  title: string;
  role: string;
  shift: string;
  salary: number;
  zone: string;
  applicants_count: number;
  avg_match: number | null;
  is_urgent: boolean;
  isActive: boolean;
  closedAt: string | null;
  lifecycleStatus: VacancyLifecycleStatus;
  date: string;
  closedDate: string | null;
  createdBy: string | null;
  creatorName: string | null;
}

function resolveLifecycleStatus(
  isActive: boolean,
  closedAt: string | null
): VacancyLifecycleStatus {
  if (closedAt) return "cerrada";
  return isActive ? "activa" : "pausada";
}

function computeAvgMatch(
  apps?: Array<{ match_score?: number | null }> | null
): number | null {
  if (!Array.isArray(apps) || apps.length === 0) return null;
  const scores = apps
    .map((a) => a?.match_score)
    .filter(
      (score): score is number =>
        typeof score === "number" && Number.isFinite(score)
    );
  if (scores.length === 0) return null;
  const sum = scores.reduce((acc, val) => acc + val, 0);
  return Math.round(sum / scores.length);
}

export default function EmpresaVacantesListPage() {
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [ownershipFilter, setOwnershipFilter] =
    useState<OwnershipFilter>("todas");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterTab>("todas");
  const [vacancies, setVacancies] = useState<VacancyItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [closingVacancy, setClosingVacancy] = useState<VacancyItem | null>(null);
  const [isClosingSubmitting, setIsClosingSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cerrar modal de confirmación con tecla Escape
  useEffect(() => {
    if (!closingVacancy) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isClosingSubmitting) {
        setClosingVacancy(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closingVacancy, isClosingSubmitting]);

  useEffect(() => {
    async function loadVacancies() {
      setIsLoading(true);
      setErrorMessage(null);
      const supabase = createClient();

      try {
        let currentCompanyId: string | null = null;
        const { user, context, isDisabled } = await resolveMyCompanyContext<{
          id: string;
        }>(supabase, {
          select: "id",
          autoProvisionOwner: true,
        });

        if (user) {
          setCurrentUserId(user.id);
        }

        if (!isDisabled && context?.companyId) {
          currentCompanyId = context.companyId;
        }

        setCompanyId(currentCompanyId);

        if (!currentCompanyId) {
          setVacancies([]);
          setIsLoading(false);
          return;
        }

        // Cargar nombres del equipo para atribución discreta de autoría (created_by)
        const creatorNameMap = new Map<string, string>();
        const { data: teamMembers } = await supabase
          .from("company_members")
          .select("user_id, full_name")
          .eq("company_id", currentCompanyId);

        if (Array.isArray(teamMembers)) {
          for (const member of teamMembers as Array<{
            user_id?: string | null;
            full_name?: string | null;
          }>) {
            if (member.user_id && member.full_name?.trim()) {
              creatorNameMap.set(member.user_id, member.full_name.trim());
            }
          }
        }

        let rawJobs: any[] = [];
        let hasEmbeddedApps = false;

        const { data, error } = await supabase
          .from("job_posts")
          .select("*, closed_at, applications(id, match_score)")
          .eq("company_id", currentCompanyId)
          .order("created_at", { ascending: false });

        if (!error && Array.isArray(data)) {
          rawJobs = data;
          hasEmbeddedApps = true;
        } else {
          // Respaldo anti-join: consulta directa sin JOIN a applications
          const { data: directJobs, error: directErr } = await supabase
            .from("job_posts")
            .select("*, closed_at")
            .eq("company_id", currentCompanyId)
            .order("created_at", { ascending: false });

          if (!directErr && Array.isArray(directJobs)) {
            rawJobs = directJobs;
          } else {
            const { data: fallbackJobs } = await supabase
              .from("job_posts")
              .select("*")
              .eq("company_id", currentCompanyId)
              .order("created_at", { ascending: false });
            if (Array.isArray(fallbackJobs)) {
              rawJobs = fallbackJobs;
            }
          }
        }

        // Si no vinieron embebidas las aplicaciones, cargarlas en una sola consulta para métricas reales
        const appsByJobId = new Map<
          string,
          Array<{ match_score?: number | null }>
        >();

        if (!hasEmbeddedApps && rawJobs.length > 0) {
          const jobIds = rawJobs.map((j: any) => j.id).filter(Boolean);
          if (jobIds.length > 0) {
            const { data: appsRows } = await supabase
              .from("applications")
              .select("job_id, match_score")
              .in("job_id", jobIds);

            if (Array.isArray(appsRows)) {
              for (const row of appsRows) {
                const list = appsByJobId.get(row.job_id) || [];
                list.push({ match_score: row.match_score });
                appsByJobId.set(row.job_id, list);
              }
            }
          }
        }

        if (rawJobs.length > 0) {
          // Resolver nombres faltantes de created_by desde public.profiles si hubiera autores fuera del listado
          const missingAuthorIds = Array.from(
            new Set(
              rawJobs
                .map((j: any) => j.created_by)
                .filter(
                  (id: unknown): id is string =>
                    typeof id === "string" &&
                    id.length > 0 &&
                    !creatorNameMap.has(id)
                )
            )
          );

          if (missingAuthorIds.length > 0) {
            const { data: authorProfiles } = await supabase
              .from("profiles")
              .select("id, full_name")
              .in("id", missingAuthorIds);

            if (Array.isArray(authorProfiles)) {
              for (const prof of authorProfiles as Array<{
                id?: string;
                full_name?: string | null;
              }>) {
                if (prof.id && prof.full_name?.trim()) {
                  creatorNameMap.set(prof.id, prof.full_name.trim());
                }
              }
            }
          }

          setVacancies(
            rawJobs.map((j: any) => {
              const closedAt: string | null = j.closed_at || null;
              const isActive = j.is_active === true && !closedAt;
              const lifecycleStatus = resolveLifecycleStatus(
                j.is_active === true,
                closedAt
              );
              const embeddedApps = Array.isArray(j.applications)
                ? j.applications
                : appsByJobId.get(j.id) || [];
              const createdBy: string | null =
                typeof j.created_by === "string" && j.created_by.trim()
                  ? j.created_by
                  : null;

              return {
                id: j.id,
                title: j.title,
                role: formatSecurityRoleLabel(j.role_required),
                shift: formatShiftLabel(j.shift),
                salary: j.salary_monthly || 0,
                zone: j.zone_neighborhood || j.city || "Colombia",
                applicants_count: embeddedApps.length,
                avg_match: computeAvgMatch(embeddedApps),
                is_urgent: Boolean(j.is_urgent || j.is_urgent_relief),
                isActive,
                closedAt,
                lifecycleStatus,
                date: new Date(j.created_at).toLocaleDateString("es-CO"),
                closedDate: closedAt
                  ? new Date(closedAt).toLocaleDateString("es-CO")
                  : null,
                createdBy,
                creatorName: createdBy
                  ? creatorNameMap.get(createdBy) || null
                  : null,
              };
            })
          );
        } else {
          setVacancies([]);
        }
      } catch (err) {
        console.error("Error loading jobs:", err);
        setErrorMessage(
          "No fue posible cargar tus vacantes en este momento. Intenta recargar la página."
        );
        setVacancies([]);
      } finally {
        setIsLoading(false);
      }
    }

    loadVacancies();
  }, []);

  const showSuccessToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const toggleVacancyStatus = async (vac: VacancyItem) => {
    if (vac.closedAt) return;
    if (!companyId) {
      setErrorMessage(
        "No se pudo verificar tu empresa autenticada para actualizar esta vacante."
      );
      return;
    }

    setErrorMessage(null);
    setStatusUpdatingId(vac.id);
    const prevIsActive = vac.isActive;
    const nextActive = !prevIsActive;
    const nowIso = new Date().toISOString();

    // Actualización optimista
    setVacancies((prev) =>
      prev.map((v) =>
        v.id === vac.id
          ? {
              ...v,
              isActive: nextActive,
              lifecycleStatus: resolveLifecycleStatus(nextActive, v.closedAt),
            }
          : v
      )
    );

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("job_posts")
        .update({
          is_active: nextActive,
          updated_at: nowIso,
        })
        .eq("id", vac.id)
        .eq("company_id", companyId);

      if (error) {
        // Revertir estado optimista ante error real de Supabase
        setVacancies((prev) =>
          prev.map((v) =>
            v.id === vac.id
              ? {
                  ...v,
                  isActive: prevIsActive,
                  lifecycleStatus: resolveLifecycleStatus(
                    prevIsActive,
                    v.closedAt
                  ),
                }
              : v
          )
        );
        setErrorMessage(
          `No se pudo ${
            nextActive ? "reactivar" : "pausar"
          } la vacante: ${error.message || "Error de permisos o conexión."}`
        );
        return;
      }

      showSuccessToast(
        nextActive
          ? "Vacante reactivada: visible nuevamente para postulaciones."
          : "Vacante pausada: dejó de recibir nuevas postulaciones."
      );
    } catch (err: any) {
      // Revertir estado optimista ante excepción inesperada
      setVacancies((prev) =>
        prev.map((v) =>
          v.id === vac.id
            ? {
                ...v,
                isActive: prevIsActive,
                lifecycleStatus: resolveLifecycleStatus(
                  prevIsActive,
                  v.closedAt
                ),
              }
            : v
        )
      );
      setErrorMessage(
        `Ocurrió un error al actualizar la vacante: ${
          err?.message || "Intenta nuevamente."
        }`
      );
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const handleConfirmCloseVacancy = async () => {
    if (!closingVacancy) return;
    if (!companyId) {
      setErrorMessage(
        "No se pudo verificar tu empresa autenticada para cerrar esta vacante."
      );
      setClosingVacancy(null);
      return;
    }

    const target = closingVacancy;
    const prevIsActive = target.isActive;
    const prevClosedAt = target.closedAt;
    const prevClosedDate = target.closedDate;
    const nowIso = new Date().toISOString();
    const formattedClosedDate = new Date(nowIso).toLocaleDateString("es-CO");

    setErrorMessage(null);
    setIsClosingSubmitting(true);

    // Actualización optimista
    setVacancies((prev) =>
      prev.map((v) =>
        v.id === target.id
          ? {
              ...v,
              isActive: false,
              closedAt: nowIso,
              closedDate: formattedClosedDate,
              lifecycleStatus: "cerrada",
            }
          : v
      )
    );

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("job_posts")
        .update({
          is_active: false,
          closed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", target.id)
        .eq("company_id", companyId);

      if (error) {
        // Revertir estado optimista
        setVacancies((prev) =>
          prev.map((v) =>
            v.id === target.id
              ? {
                  ...v,
                  isActive: prevIsActive,
                  closedAt: prevClosedAt,
                  closedDate: prevClosedDate,
                  lifecycleStatus: resolveLifecycleStatus(
                    prevIsActive,
                    prevClosedAt
                  ),
                }
              : v
          )
        );
        setErrorMessage(
          `No fue posible cerrar la vacante: ${
            error.message || "Error de permisos o conexión."
          }`
        );
        return;
      }

      setClosingVacancy(null);
      showSuccessToast(
        "Vacante cerrada y archivada. Puedes reutilizarla cuando desees con la opción Duplicar."
      );
    } catch (err: any) {
      setVacancies((prev) =>
        prev.map((v) =>
          v.id === target.id
            ? {
                ...v,
                isActive: prevIsActive,
                closedAt: prevClosedAt,
                closedDate: prevClosedDate,
                lifecycleStatus: resolveLifecycleStatus(
                  prevIsActive,
                  prevClosedAt
                ),
              }
            : v
        )
      );
      setErrorMessage(
        `Ocurrió un error al cerrar la vacante: ${
          err?.message || "Intenta nuevamente."
        }`
      );
    } finally {
      setIsClosingSubmitting(false);
    }
  };

  const myVacanciesCount = useMemo(() => {
    if (!currentUserId) return 0;
    return vacancies.filter((v) => v.createdBy === currentUserId).length;
  }, [vacancies, currentUserId]);

  const scopedVacancies = useMemo(() => {
    if (ownershipFilter === "mias" && currentUserId) {
      return vacancies.filter((v) => v.createdBy === currentUserId);
    }
    return vacancies;
  }, [vacancies, ownershipFilter, currentUserId]);

  const counts = useMemo(
    () => ({
      todas: scopedVacancies.length,
      activa: scopedVacancies.filter((v) => v.lifecycleStatus === "activa")
        .length,
      pausada: scopedVacancies.filter((v) => v.lifecycleStatus === "pausada")
        .length,
      cerrada: scopedVacancies.filter((v) => v.lifecycleStatus === "cerrada")
        .length,
    }),
    [scopedVacancies]
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedVacancies.filter((v) => {
      if (statusFilter !== "todas" && v.lifecycleStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.role.toLowerCase().includes(q) ||
        v.zone.toLowerCase().includes(q) ||
        (v.creatorName ? v.creatorName.toLowerCase().includes(q) : false)
      );
    });
  }, [scopedVacancies, searchTerm, statusFilter]);

  const totalApplicants = useMemo(
    () => scopedVacancies.reduce((acc, v) => acc + v.applicants_count, 0),
    [scopedVacancies]
  );

  return (
    <div className="space-y-6">
      {/* Header Corporativo */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Mis Vacantes Publicadas & Bandejas ATS
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] px-2.5 py-0.5 rounded-full border border-[#D5E6F5]">
              <Briefcase
                className="w-3.5 h-3.5 text-[#005DA4]"
                strokeWidth={1.75}
              />
              ATS Corporativo
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Administra el ciclo de vida completo de tus ofertas laborales: edita, duplica como plantilla, pausa, reactiva o cierra vacantes cubiertas.
          </p>
        </div>

        <Link
          href="/empresa/vacantes/nueva"
          className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-10 px-5 font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm shrink-0"
        >
          <PlusCircle className="w-4 h-4 text-white" strokeWidth={1.75} />
          <span>Publicar Nueva Vacante</span>
        </Link>
      </div>

      {toastMessage && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-[#0B3B70] text-white text-xs font-semibold flex items-center justify-between gap-3 shadow-md border border-slate-700"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="w-4 h-4 text-emerald-400 shrink-0"
              strokeWidth={1.75}
            />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Cerrar notificación"
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-medium flex items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Cerrar alerta de error"
            className="p-1 rounded-md text-rose-600 hover:text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* KPI METRICS OVERVIEW */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Vacantes
          </span>
          <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {counts.todas}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Historial registrado
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Vacantes Activas
          </span>
          <span className="text-2xl font-bold font-mono text-emerald-700 tabular-nums">
            {counts.activa}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Visibles en portal
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Pausadas / Cerradas
          </span>
          <span className="text-2xl font-bold font-mono text-slate-700 tabular-nums">
            {counts.pausada + counts.cerrada}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            {counts.pausada} pausadas · {counts.cerrada} cerradas
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-[#005DA4] transition-all">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Aspirantes Postulados
          </span>
          <span className="text-2xl font-bold font-mono text-[#0B3B70] tabular-nums">
            {totalApplicants}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Pendientes y evaluados
          </span>
        </div>
      </div>

      {/* Filtros de Propiedad (Todas / Mis vacantes), Estado y Buscador */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 self-start"
            role="group"
            aria-label="Filtrar vacantes por responsable"
          >
            <button
              type="button"
              onClick={() => setOwnershipFilter("todas")}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                ownershipFilter === "todas"
                  ? "bg-white text-[#0B3B70] shadow-sm border border-slate-200/70"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Todas las vacantes</span>
              <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                {vacancies.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setOwnershipFilter("mias")}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                ownershipFilter === "mias"
                  ? "bg-white text-[#0B3B70] shadow-sm border border-slate-200/70"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Mis vacantes</span>
              <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                {myVacanciesCount}
              </span>
            </button>
          </div>

          <div className="relative w-full sm:max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-3"
              strokeWidth={1.75}
            />
            <input
              type="text"
              placeholder="Buscar por cargo, título, zona o responsable..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 bg-slate-50 border border-slate-200 rounded-full pl-10 pr-9 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15 transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Filtrar vacantes por estado"
        >
          {(
            [
              { key: "todas", label: "Todas", count: counts.todas },
              { key: "activa", label: "Activas", count: counts.activa },
              { key: "pausada", label: "Pausadas", count: counts.pausada },
              { key: "cerrada", label: "Cerradas", count: counts.cerrada },
            ] as const
          ).map((tab) => {
            const isSelected = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setStatusFilter(tab.key)}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#0B3B70] text-white border-[#0B3B70] shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-[#005DA4] hover:text-[#0B3B70]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full ${
                    isSelected
                      ? "bg-white/15 text-white"
                      : "bg-white text-slate-600 border border-slate-200"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabla Corporativa de Vacantes */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 uppercase text-[10px] tracking-wider font-bold">
                <th className="py-3.5 px-5 font-bold">Puesto / Vacante</th>
                <th className="py-3.5 px-3 font-bold">Esquema y Salario</th>
                <th className="py-3.5 px-3 font-bold">Postulados</th>
                <th className="py-3.5 px-3 font-bold">Afinidad Prom.</th>
                <th className="py-3.5 px-3 font-bold">Estado</th>
                <th className="py-3.5 px-5 text-right font-bold">
                  Acciones & ATS
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="w-7 h-7 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <p className="text-xs text-slate-600 font-semibold">
                      Cargando tus vacantes empresariales...
                    </p>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Briefcase
                      className="w-9 h-9 mx-auto mb-3 text-slate-300"
                      strokeWidth={1.75}
                    />
                    <p className="text-sm font-bold text-slate-800">
                      {searchTerm || statusFilter !== "todas"
                        ? "No se encontraron vacantes con ese filtro"
                        : "Aún no tienes vacantes publicadas"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      {searchTerm || statusFilter !== "todas"
                        ? "Prueba cambiando de pestaña o limpiando el término de búsqueda."
                        : "Crea tu primera oferta laboral corporativa para recibir aspirantes con verificación."}
                    </p>
                    {!searchTerm && statusFilter === "todas" && (
                      <div className="mt-4">
                        <Link
                          href="/empresa/vacantes/nueva"
                          className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-9 px-5 font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
                        >
                          <PlusCircle
                            className="w-4 h-4 text-white"
                            strokeWidth={1.75}
                          />
                          <span>Publicar mi primera vacante</span>
                        </Link>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((vac) => {
                  const isClosed = vac.lifecycleStatus === "cerrada";
                  const isPaused = vac.lifecycleStatus === "pausada";
                  const isUpdating = statusUpdatingId === vac.id;

                  return (
                    <tr
                      key={vac.id}
                      className={`transition-colors ${
                        isClosed
                          ? "bg-slate-50/60 hover:bg-slate-50"
                          : "hover:bg-[#EAF3FA]/30"
                      }`}
                    >
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/empresa/vacantes/${vac.id}`}
                            className={`font-bold transition-colors ${
                              isClosed
                                ? "text-slate-600 hover:text-slate-900"
                                : "text-slate-900 hover:text-[#005DA4]"
                            }`}
                          >
                            {vac.title}
                          </Link>
                          {vac.is_urgent && !isClosed && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                              <Zap
                                className="w-3 h-3 text-amber-600"
                                strokeWidth={1.75}
                              />
                              Urgente
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <MapPin
                              className="w-3 h-3 text-slate-400 shrink-0"
                              strokeWidth={1.75}
                            />
                            {vac.zone}
                          </span>
                          <span>·</span>
                          <span>Publicada el {vac.date}</span>
                          {vac.creatorName && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                                <User
                                  className="w-3 h-3 text-slate-400 shrink-0"
                                  strokeWidth={1.75}
                                />
                                <span>
                                  {vac.createdBy && vac.createdBy === currentUserId
                                    ? `${vac.creatorName} (Tú)`
                                    : vac.creatorName}
                                </span>
                              </span>
                            </>
                          )}
                          {vac.closedDate && (
                            <>
                              <span>·</span>
                              <span className="text-slate-600 font-medium">
                                Cerrada el {vac.closedDate}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-3">
                        <div className="font-mono font-bold text-slate-900 tabular-nums">
                          ${vac.salary ? vac.salary.toLocaleString("es-CO") : "0"}{" "}
                          COP
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          {vac.shift}
                        </div>
                      </td>

                      <td className="py-4 px-3">
                        <Link
                          href={`/empresa/vacantes/${vac.id}`}
                          className="inline-flex items-center gap-1.5 font-bold text-[#0B3B70] bg-[#EAF3FA] hover:bg-[#D5E6F5] border border-[#D5E6F5] px-3 py-1 rounded-full tabular-nums transition-colors"
                        >
                          <Users
                            className="w-3.5 h-3.5 text-[#005DA4]"
                            strokeWidth={1.75}
                          />
                          <span>{vac.applicants_count}</span>
                        </Link>
                      </td>

                      <td className="py-4 px-3">
                        {vac.avg_match !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 font-mono font-bold text-[11px] px-2.5 py-1 rounded-full border tabular-nums ${
                              vac.avg_match >= 75
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : vac.avg_match >= 50
                                ? "bg-[#EAF3FA] text-[#005DA4] border-[#D5E6F5]"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                          >
                            <BarChart3
                              className="w-3 h-3"
                              strokeWidth={1.75}
                            />
                            {vac.avg_match}%
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Sin datos
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-3">
                        {vac.lifecycleStatus === "activa" && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Activa
                          </span>
                        )}
                        {vac.lifecycleStatus === "pausada" && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                            <PauseCircle
                              className="w-3 h-3 text-amber-600"
                              strokeWidth={1.75}
                            />
                            Pausada
                          </span>
                        )}
                        {vac.lifecycleStatus === "cerrada" && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-slate-100 text-slate-600 border-slate-300">
                            <Archive
                              className="w-3 h-3 text-slate-500"
                              strokeWidth={1.75}
                            />
                            Cerrada
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-5">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {!isClosed && (
                            <Link
                              href={`/empresa/vacantes/nueva?edit=${vac.id}`}
                              className="rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-[#005DA4] text-[11px] h-8 px-3 font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Pencil
                                className="w-3.5 h-3.5 text-slate-500"
                                strokeWidth={1.75}
                              />
                              <span>Editar</span>
                            </Link>
                          )}

                          <Link
                            href={`/empresa/vacantes/nueva?duplicate=${vac.id}`}
                            className="rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-[#005DA4] text-[11px] h-8 px-3 font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Copy
                              className="w-3.5 h-3.5 text-slate-500"
                              strokeWidth={1.75}
                            />
                            <span>Duplicar</span>
                          </Link>

                          {!isClosed && (
                            <button
                              type="button"
                              onClick={() => toggleVacancyStatus(vac)}
                              disabled={isUpdating}
                              className={`rounded-full text-[11px] h-8 px-3 font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                                isPaused
                                  ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                                  : "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                              }`}
                            >
                              {isPaused ? (
                                <>
                                  <PlayCircle
                                    className="w-3.5 h-3.5 text-emerald-700"
                                    strokeWidth={1.75}
                                  />
                                  <span>Reactivar</span>
                                </>
                              ) : (
                                <>
                                  <PauseCircle
                                    className="w-3.5 h-3.5 text-amber-700"
                                    strokeWidth={1.75}
                                  />
                                  <span>Pausar</span>
                                </>
                              )}
                            </button>
                          )}

                          {!isClosed && (
                            <button
                              type="button"
                              onClick={() => setClosingVacancy(vac)}
                              disabled={isUpdating}
                              className="rounded-full bg-white hover:bg-rose-50 text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] h-8 px-3 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Archive
                                className="w-3.5 h-3.5 text-rose-600"
                                strokeWidth={1.75}
                              />
                              <span>Cerrar</span>
                            </button>
                          )}

                          <Link
                            href={`/empresa/vacantes/${vac.id}`}
                            className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-[11px] h-8 px-3.5 font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                          >
                            <span>Gestionar ATS</span>
                            <ArrowRight
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                            />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Accesible de Confirmación de Cierre / Archivo */}
      {closingVacancy && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-vacancy-dialog-title"
        >
          <div
            className="fixed inset-0"
            onClick={() => {
              if (!isClosingSubmitting) setClosingVacancy(null);
            }}
          />
          <div className="relative z-10 w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                  <Archive className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h2
                    id="close-vacancy-dialog-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    Cerrar y archivar vacante
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Acción definitiva sobre la convocatoria actual
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClosingVacancy(null)}
                disabled={isClosingSubmitting}
                aria-label="Cerrar diálogo de confirmación"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <p className="text-xs font-bold text-slate-900">
                {closingVacancy.title}
              </p>
              <p className="text-[11px] text-slate-500">
                {closingVacancy.zone} · {closingVacancy.applicants_count}{" "}
                postulados registrados
              </p>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Al cerrar esta vacante, se retirará definitivamente del portal público y ya no podrá editarse ni reactivarse. Conservarás el historial de postulados en el ATS y podrás usar{" "}
              <strong className="text-slate-800">Duplicar</strong> para abrir una nueva convocatoria basada en esta plantilla.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setClosingVacancy(null)}
                disabled={isClosingSubmitting}
                className="rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs h-9 px-4 font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmCloseVacancy}
                disabled={isClosingSubmitting}
                className="rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 px-5 font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                <Archive className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {isClosingSubmitting
                    ? "Cerrando vacante..."
                    : "Confirmar cierre"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
