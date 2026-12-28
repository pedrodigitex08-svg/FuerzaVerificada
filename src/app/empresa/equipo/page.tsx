"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  UserCheck,
  Clock,
  UserX,
  ShieldCheck,
  Briefcase,
  Crown,
  Mail,
  Phone,
  Search,
  X,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ArrowLeft,
  Lock,
  Power,
  ArrowLeftRight,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";
import type {
  CompanyMember,
  CompanyMemberRole,
} from "@/types/database";

interface TeamMemberRow extends CompanyMember {
  vacancies_count: number;
}

export default function EmpresaEquipoPage() {
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("Empresa de Seguridad");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [memberRole, setMemberRole] = useState<CompanyMemberRole | null>(null);
  const [members, setMembers] = useState<TeamMemberRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Search & Feedback
  const [searchTerm, setSearchTerm] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);

  // Invite Modal State
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteRole, setInviteRole] = useState<CompanyMemberRole>("recruiter");
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const loadTeamData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    setLoadError(null);

    try {
      const supabase = createClient();
      const { user, context, isDisabled, error: ctxError } =
        await resolveMyCompanyContext<{
          id: string;
          company_name?: string | null;
        }>(supabase, {
          select: "id, company_name",
        });

      if (ctxError) {
        throw new Error(`No fue posible verificar tu empresa: ${ctxError}`);
      }

      if (!user || !context || isDisabled) {
        setCompanyId(null);
        setMemberRole(null);
        setMembers([]);
        return;
      }

      setCurrentUserId(user.id);
      setCompanyId(context.companyId);
      setMemberRole(context.memberRole);
      if (context.company?.company_name?.trim()) {
        setCompanyName(context.company.company_name.trim());
      }

      // Solo administradores pueden gestionar Mi Equipo
      if (context.memberRole !== "admin") {
        setMembers([]);
        return;
      }

      const [membersRes, jobsRes] = await Promise.all([
        supabase
          .from("company_members")
          .select("*")
          .eq("company_id", context.companyId)
          .order("is_owner", { ascending: false })
          .order("created_at", { ascending: true }),
        supabase
          .from("job_posts")
          .select("id, created_by")
          .eq("company_id", context.companyId),
      ]);

      if (membersRes.error) {
        throw new Error(
          `No se pudo cargar la lista de miembros: ${membersRes.error.message}`
        );
      }

      const jobCountsByUser = new Map<string, number>();
      if (!jobsRes.error && Array.isArray(jobsRes.data)) {
        for (const job of jobsRes.data as Array<{ created_by?: string | null }>) {
          if (job.created_by) {
            jobCountsByUser.set(
              job.created_by,
              (jobCountsByUser.get(job.created_by) || 0) + 1
            );
          }
        }
      }

      const rawMembers = Array.isArray(membersRes.data)
        ? (membersRes.data as CompanyMember[])
        : [];

      setMembers(
        rawMembers.map((m) => ({
          ...m,
          vacancies_count: jobCountsByUser.get(m.user_id) || 0,
        }))
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Ocurrió un error al cargar el equipo de tu empresa.";
      console.error("Error cargando Mi Equipo:", err);
      setLoadError(msg);
      setMembers([]);
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTeamData(true);
  }, [loadTeamData]);

  useEffect(() => {
    if (!isInviteOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isInviting) {
        setIsInviteOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isInviteOpen, isInviting]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadTeamData(false);
    setIsRefreshing(false);
  };

  const openInviteModal = () => {
    setInviteName("");
    setInviteEmail("");
    setInvitePhone("");
    setInviteRole("recruiter");
    setInviteError(null);
    setIsInviteOpen(true);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInviting) return;

    const cleanName = inviteName.trim();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    const cleanPhone = invitePhone.trim();

    if (cleanName.length < 2) {
      setInviteError("Ingresa el nombre completo del miembro.");
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setInviteError("Ingresa un correo electrónico corporativo válido.");
      return;
    }

    setIsInviting(true);
    setInviteError(null);

    try {
      const response = await fetch("/api/empresa/equipo/invitar", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: cleanName,
          email: cleanEmail,
          phone: cleanPhone || null,
          role: inviteRole,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        message?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        throw new Error(
          payload?.error ||
            "No fue posible enviar la invitación. Verifica los datos e intenta nuevamente."
        );
      }

      setIsInviteOpen(false);
      showToast(
        payload.message ||
          `Invitación enviada a ${cleanEmail}. El usuario aparecerá como Pendiente hasta activar su cuenta.`
      );
      await loadTeamData(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Error de conexión al invitar al miembro.";
      console.error("Error invitando miembro:", err);
      setInviteError(msg);
    } finally {
      setIsInviting(false);
    }
  };

  const handlePatchMember = async (
    member: TeamMemberRow,
    patch: { role?: CompanyMemberRole; status?: "active" | "disabled" }
  ) => {
    if (updatingMemberId || member.is_owner) return;

    setActionError(null);
    setUpdatingMemberId(member.id);

    try {
      const response = await fetch(`/api/empresa/equipo/${member.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        member?: CompanyMember;
      } | null;

      if (!response.ok || !payload?.ok || !payload.member) {
        throw new Error(
          payload?.error ||
            "No fue posible actualizar los permisos del miembro."
        );
      }

      const updated = payload.member;
      setMembers((prev) =>
        prev.map((row) =>
          row.id === member.id
            ? {
                ...row,
                role: updated.role,
                status: updated.status,
                updated_at: updated.updated_at,
              }
            : row
        )
      );

      if (patch.role) {
        const nextRoleText =
          patch.role === "admin" ? "Administrador" : "Reclutador";
        showToast(
          `Rol de ${member.full_name} actualizado a ${nextRoleText}.`
        );
      } else if (patch.status === "disabled") {
        showToast(`Acceso desactivado para ${member.full_name}.`);
      } else if (patch.status === "active") {
        showToast(`Acceso reactivado para ${member.full_name}.`);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Ocurrió un error al actualizar el miembro.";
      console.error("Error actualizando miembro:", err);
      setActionError(msg);
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const kpis = useMemo(() => {
    const total = members.length;
    const activos = members.filter((m) => m.status === "active").length;
    const pendientes = members.filter((m) => m.status === "pending").length;
    const desactivados = members.filter((m) => m.status === "disabled").length;
    return { total, activos, pendientes, desactivados };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.phone && m.phone.toLowerCase().includes(q))
    );
  }, [members, searchTerm]);

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <div className="w-7 h-7 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-semibold text-slate-600">
          Cargando miembros del equipo corporativo...
        </p>
      </div>
    );
  }

  if (memberRole !== "admin") {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center max-w-lg mx-auto shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" strokeWidth={1.75} />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-base font-bold text-slate-900 tracking-tight">
            Sección exclusiva para Administradores
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tu cuenta tiene rol de <strong className="text-slate-800">Reclutador</strong>.
            Puedes publicar vacantes, gestionar postulaciones, usar el Banco de
            Talento y solicitar estudios, pero la administración de usuarios está
            reservada a los Administradores de la empresa.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href="/empresa/dashboard"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold h-10 px-5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Volver al Panel ATS</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado Corporativo */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Mi Equipo
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] px-2.5 py-0.5 rounded-full border border-[#D5E6F5]">
              <Users className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              <span>Acceso Multiusuario</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Administra los accesos de <strong className="text-slate-700">{companyName}</strong>.
            Todos los miembros comparten el saldo de vacantes y estudios con trazabilidad individual.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="h-10 px-3.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            title="Actualizar lista del equipo"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            <span className="hidden sm:inline">Actualizar</span>
          </button>

          <button
            type="button"
            onClick={openInviteModal}
            disabled={!companyId}
            className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-10 px-5 font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4 text-white" strokeWidth={1.75} />
            <span>Invitar Miembro</span>
          </button>
        </div>
      </div>

      {/* Toast & Alerts */}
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

      {(loadError || actionError) && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-medium flex items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.75}
            />
            <span>{actionError || loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setLoadError(null);
            }}
            aria-label="Cerrar mensaje de error"
            className="p-1 rounded-md text-rose-600 hover:text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Miembros
            </span>
            <Users className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
          </div>
          <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums mt-1 block">
            {kpis.total}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Usuarios registrados
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Activos
            </span>
            <UserCheck className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
          </div>
          <span className="text-2xl font-bold font-mono text-emerald-700 tabular-nums mt-1 block">
            {kpis.activos}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Con acceso habilitado
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Pendientes de activación
            </span>
            <Clock className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
          </div>
          <span className="text-2xl font-bold font-mono text-amber-700 tabular-nums mt-1 block">
            {kpis.pendientes}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Invitación por confirmar
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Desactivados
            </span>
            <UserX className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
          </div>
          <span className="text-2xl font-bold font-mono text-slate-700 tabular-nums mt-1 block">
            {kpis.desactivados}
          </span>
          <span className="text-xs text-slate-500 mt-0.5 block">
            Acceso revocado
          </span>
        </div>
      </div>

      {/* Buscador */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-slate-900">Roles disponibles:</span>{" "}
          <span>
            Administrador (control total y gestión de equipo) y Reclutador
            (vacantes, ATS, Banco de Talento y estudios).
          </span>
        </div>
        <div className="relative w-full sm:max-w-xs shrink-0">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-3"
            strokeWidth={1.75}
          />
          <input
            type="text"
            placeholder="Buscar por nombre o correo..."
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

      {/* Tabla Corporativa del Equipo */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 uppercase text-[10px] tracking-wider font-bold">
                <th className="py-3.5 px-5 font-bold">Miembro</th>
                <th className="py-3.5 px-3 font-bold">Correo Electrónico</th>
                <th className="py-3.5 px-3 font-bold">Rol</th>
                <th className="py-3.5 px-3 font-bold">Estado</th>
                <th className="py-3.5 px-3 font-bold">Vacantes Creadas</th>
                <th className="py-3.5 px-5 text-right font-bold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Users
                      className="w-9 h-9 mx-auto mb-3 text-slate-300"
                      strokeWidth={1.75}
                    />
                    <p className="text-sm font-bold text-slate-800">
                      {searchTerm
                        ? "No se encontraron miembros con ese criterio"
                        : "Aún no hay miembros adicionales en tu equipo"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {searchTerm
                        ? "Intenta limpiar el filtro de búsqueda."
                        : "Invita a tus reclutadores o administradores para colaborar en la contratación."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member) => {
                  const isSelf = member.user_id === currentUserId;
                  const isUpdating = updatingMemberId === member.id;
                  const isDisabled = member.status === "disabled";
                  const nextRole: CompanyMemberRole =
                    member.role === "admin" ? "recruiter" : "admin";

                  return (
                    <tr
                      key={member.id}
                      className={`transition-colors ${
                        isDisabled
                          ? "bg-slate-50/70 hover:bg-slate-50"
                          : "hover:bg-[#EAF3FA]/30"
                      }`}
                    >
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">
                            {member.full_name}
                          </span>
                          {isSelf && (
                            <span className="text-[10px] font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2 py-0.5 rounded-full">
                              Tú
                            </span>
                          )}
                        </div>
                        {member.phone && (
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 flex items-center gap-1">
                            <Phone
                              className="w-3 h-3 text-slate-400 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span>{member.phone}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-3">
                        <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                          <Mail
                            className="w-3.5 h-3.5 text-slate-400 shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>{member.email}</span>
                        </span>
                      </td>

                      <td className="py-4 px-3">
                        {member.is_owner ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-[#EAF3FA] text-[#0B3B70] border-[#D5E6F5]">
                            <Crown
                              className="w-3 h-3 text-[#005DA4]"
                              strokeWidth={1.75}
                            />
                            <span>Propietario</span>
                          </span>
                        ) : member.role === "admin" ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-blue-50 text-[#005DA4] border-blue-200">
                            <ShieldCheck
                              className="w-3 h-3 text-[#005DA4]"
                              strokeWidth={1.75}
                            />
                            <span>Administrador</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-slate-100 text-slate-700 border-slate-200">
                            <Briefcase
                              className="w-3 h-3 text-slate-500"
                              strokeWidth={1.75}
                            />
                            <span>Reclutador</span>
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-3">
                        {member.status === "active" && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>Activo</span>
                          </span>
                        )}
                        {member.status === "pending" && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                            <Clock
                              className="w-3 h-3 text-amber-600"
                              strokeWidth={1.75}
                            />
                            <span>Pendiente</span>
                          </span>
                        )}
                        {member.status === "disabled" && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border bg-rose-50 text-rose-700 border-rose-200">
                            <UserX
                              className="w-3 h-3 text-rose-600"
                              strokeWidth={1.75}
                            />
                            <span>Desactivado</span>
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-3">
                        <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-800 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full tabular-nums">
                          <Briefcase
                            className="w-3 h-3 text-slate-500"
                            strokeWidth={1.75}
                          />
                          <span>{member.vacancies_count}</span>
                        </span>
                      </td>

                      <td className="py-4 px-5">
                        {member.is_owner ? (
                          <div className="flex justify-end">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 bg-slate-50 border border-slate-200/80 px-3 py-1 rounded-full">
                              <Lock className="w-3 h-3" strokeWidth={1.75} />
                              <span>Cuenta protegida</span>
                            </span>
                          </div>
                        ) : isSelf ? (
                          <div className="flex justify-end">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1 rounded-full">
                              <span>Sesión actual</span>
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                handlePatchMember(member, { role: nextRole })
                              }
                              className="rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-[#005DA4] text-[11px] h-8 px-3 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <ArrowLeftRight
                                className="w-3.5 h-3.5 text-[#005DA4]"
                                strokeWidth={1.75}
                              />
                              <span>
                                {nextRole === "admin"
                                  ? "Hacer Administrador"
                                  : "Pasar a Reclutador"}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                handlePatchMember(member, {
                                  status: isDisabled ? "active" : "disabled",
                                })
                              }
                              className={`rounded-full text-[11px] h-8 px-3 font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                                isDisabled
                                  ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                                  : "bg-white hover:bg-rose-50 text-rose-700 border-slate-200 hover:border-rose-200"
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>
                                {isDisabled ? "Reactivar" : "Desactivar"}
                              </span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Accesible: Invitar Miembro */}
      {isInviteOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-member-dialog-title"
          onClick={() => {
            if (!isInviting) setIsInviteOpen(false);
          }}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EAF3FA] border border-[#D5E6F5] text-[#005DA4] flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h2
                    id="invite-member-dialog-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    Invitar Miembro al Equipo
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Enviaremos un correo oficial para que configure su contraseña
                    e ingrese al Portal Empresas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isInviting}
                onClick={() => setIsInviteOpen(false)}
                aria-label="Cerrar modal de invitación"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {inviteError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5"
              >
                <AlertCircle
                  className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span className="leading-relaxed">{inviteError}</span>
              </div>
            )}

            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="invite-full-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nombre completo *
                </label>
                <input
                  id="invite-full-name"
                  type="text"
                  required
                  disabled={isInviting}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Ej. Laura Marcela Torres"
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="invite-email"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Correo electrónico *
                  </label>
                  <input
                    id="invite-email"
                    type="email"
                    required
                    disabled={isInviting}
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="reclutamiento@empresa.com"
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="invite-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Teléfono (opcional)
                  </label>
                  <input
                    id="invite-phone"
                    type="tel"
                    disabled={isInviting}
                    value={invitePhone}
                    onChange={(e) => setInvitePhone(e.target.value)}
                    placeholder="Ej. 3101234567"
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#005DA4] focus:ring-2 focus:ring-[#005DA4]/15"
                  />
                </div>
              </div>

              {/* Selector de Rol con descripción clara de permisos */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  Rol asignado *
                </span>

                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    disabled={isInviting}
                    onClick={() => setInviteRole("recruiter")}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      inviteRole === "recruiter"
                        ? "border-[#005DA4] bg-[#EFF6FF]/70 ring-1 ring-[#005DA4]/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                          <Briefcase className="w-4 h-4" strokeWidth={1.75} />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-900 block">
                            Reclutador
                          </span>
                          <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">
                            Ve todas las vacantes de la empresa con filtro Mis
                            vacantes / Todas, publica sus propias vacantes,
                            gestiona postulaciones y Banco de Talento, y solicita
                            Estudios de Confiabilidad y Poligrafía con el saldo
                            compartido.
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                          inviteRole === "recruiter"
                            ? "border-[#005DA4] bg-[#005DA4]"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {inviteRole === "recruiter" && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isInviting}
                    onClick={() => setInviteRole("admin")}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      inviteRole === "admin"
                        ? "border-[#005DA4] bg-[#EFF6FF]/70 ring-1 ring-[#005DA4]/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#EAF3FA] border border-[#D5E6F5] text-[#005DA4] flex items-center justify-center shrink-0 mt-0.5">
                          <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-900 block">
                            Administrador
                          </span>
                          <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">
                            Control total de la empresa: gestión de miembros en
                            Mi Equipo (invitar, cambiar roles y activar o
                            desactivar usuarios), todas las vacantes,
                            postulaciones, Banco de Talento y estudios.
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                          inviteRole === "admin"
                            ? "border-[#005DA4] bg-[#005DA4]"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {inviteRole === "admin" && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={isInviting}
                  onClick={() => setIsInviteOpen(false)}
                  className="rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs h-9 px-4 font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isInviting}
                  className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs h-9 px-5 font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    {isInviting ? "Enviando invitación..." : "Enviar Invitación"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
