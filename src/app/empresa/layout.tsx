"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  PlusCircle,
  Briefcase,
  Inbox,
  ShieldCheck,
  CreditCard,
  BadgeCheck,
  MessageCircle,
  Layers,
  Shield,
  UserPlus,
  ShieldAlert,
  LogOut,
} from "lucide-react";
import { Navbar } from "@/components/public/Navbar";
import { BottomNav } from "@/components/guarda/BottomNav";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
} from "@/lib/utils/whatsappTemplates";
import { useAuth, ensureRoleProvisioning, UserRole } from "@/lib/supabase/useAuth";
import { createClient } from "@/lib/supabase/client";
import { resolveMyCompanyContext } from "@/lib/companyContext";
import type { CompanyMemberRole } from "@/types/database";

function formatCompanyPlanName(rawPlan?: string | null): string {
  if (!rawPlan || !rawPlan.trim()) return "Plan Básico";
  const normalized = rawPlan.trim().toLowerCase().replace(/_/g, " ");
  if (normalized === "basico" || normalized === "básico" || normalized === "plan basico" || normalized === "plan básico") {
    return "Plan Básico";
  }
  if (normalized === "profesional" || normalized === "plan profesional") {
    return "Plan Profesional";
  }
  if (normalized === "corporativo" || normalized === "plan corporativo") {
    return "Plan Corporativo";
  }
  if (normalized === "empresarial" || normalized === "plan empresarial") {
    return "Plan Empresarial";
  }
  const titleCased = normalized.replace(/\b\w/g, (ch) => ch.toUpperCase());
  return titleCased.toLowerCase().startsWith("plan ") ? titleCased : `Plan ${titleCased}`;
}

export default function EmpresaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { role, isAuthenticated, isLoading, fullName, signOut } = useAuth();
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [isMemberDisabled, setIsMemberDisabled] = useState(false);
  const [memberRole, setMemberRole] = useState<CompanyMemberRole | null>(null);
  const [isCompanyOwner, setIsCompanyOwner] = useState(false);

  const [credits, setCredits] = useState(0);
  const [jobPostCredits, setJobPostCredits] = useState(0);
  const [companyName, setCompanyName] = useState("Empresa de Seguridad");
  const [companyNit, setCompanyNit] = useState("NIT pendiente de registro");
  const [planName, setPlanName] = useState("Plan Básico");
  const [planExpiresAt, setPlanExpiresAt] = useState<string | null>(null);
  const [salesNumber, setSalesNumber] = useState<string>(DEFAULT_WHATSAPP_SALES_NUMBER);
  const [isVerifiedCompany, setIsVerifiedCompany] = useState(false);
  const [activeVacanciesCount, setActiveVacanciesCount] = useState<number | null>(null);
  const [unreadApplicationsCount, setUnreadApplicationsCount] = useState<number | null>(null);

  const fetchUnreadApplicationsCount = useCallback(
    async (
      supabase: ReturnType<typeof createClient>,
      companyId: string
    ): Promise<number | null> => {
      try {
        const { data: jobs, error: jobsErr } = await supabase
          .from("job_posts")
          .select("id")
          .eq("company_id", companyId);

        if (jobsErr || !Array.isArray(jobs)) return null;
        const jobIds = jobs.map((j: { id: string }) => j.id);
        if (jobIds.length === 0) return 0;

        const { count, error } = await supabase
          .from("applications")
          .select("id", { count: "exact", head: true })
          .in("job_id", jobIds)
          .is("viewed_at", null)
          .neq("status", "descartado");

        if (!error && typeof count === "number") {
          return count;
        }

        const { count: fallbackCount, error: fallbackErr } = await supabase
          .from("applications")
          .select("id", { count: "exact", head: true })
          .in("job_id", jobIds)
          .eq("status", "postulado");

        if (!fallbackErr && typeof fallbackCount === "number") {
          return fallbackCount;
        }
        return null;
      } catch {
        return null;
      }
    },
    []
  );

  const syncCompanyBalances = useCallback(async (isMountedCheck: () => boolean) => {
    try {
      const supabase = createClient();
      const { context, isDisabled } = await resolveMyCompanyContext<{
        id: string;
        company_name?: string | null;
        plan_name?: string | null;
        plan_expires_at?: string | null;
        credits_security_studies?: number | null;
        credits_job_posts?: number | null;
      }>(supabase, {
        select:
          "id, company_name, plan_name, plan_expires_at, credits_security_studies, credits_job_posts",
      });

      if (!isMountedCheck()) return;

      if (isDisabled) {
        setIsMemberDisabled(true);
        return;
      }

      const comp = context?.company;
      if (comp && context && isMountedCheck()) {
        setMemberRole(context.memberRole);
        setIsCompanyOwner(context.isOwner);
        if (comp.company_name?.trim()) {
          setCompanyName(comp.company_name.trim());
        }
        setCredits(Number(comp.credits_security_studies ?? 0));
        setJobPostCredits(Number(comp.credits_job_posts ?? 0));
        setPlanName(formatCompanyPlanName(comp.plan_name));
        setPlanExpiresAt(comp.plan_expires_at ?? null);

        if (typeof window !== "undefined") {
          localStorage.setItem(
            "fv_company_credits",
            String(comp.credits_security_studies ?? 0)
          );
        }

        if (comp.id) {
          const [{ count: activeCount, error: countErr }, unreadCount] =
            await Promise.all([
              supabase
                .from("job_posts")
                .select("id", { count: "exact", head: true })
                .eq("company_id", comp.id)
                .eq("is_active", true)
                .is("closed_at", null),
              fetchUnreadApplicationsCount(supabase, comp.id),
            ]);

          if (!isMountedCheck()) return;

          if (typeof unreadCount === "number") {
            setUnreadApplicationsCount(unreadCount);
          }

          if (!countErr && typeof activeCount === "number") {
            setActiveVacanciesCount(activeCount);
          } else {
            const { count: fallbackCount } = await supabase
              .from("job_posts")
              .select("id", { count: "exact", head: true })
              .eq("company_id", comp.id)
              .eq("is_active", true);
            if (isMountedCheck() && typeof fallbackCount === "number") {
              setActiveVacanciesCount(fallbackCount);
            }
          }
        }
      }
    } catch (err) {
      console.error("Error sincronizando saldos de la empresa:", err);
    }
  }, [fetchUnreadApplicationsCount]);

  // 1. Route Authorization Guard & Company Metadata Sync from Supabase (public.profiles Single Source of Truth)
  useEffect(() => {
    let isMounted = true;

    async function verifyAndLoadCompany() {
      if (fullName) {
        setCompanyName(fullName);
      }

      try {
        const supabase = createClient();
        fetchOfficialWhatsAppSalesNumber(supabase)
          .then((officialPhone) => {
            if (isMounted && officialPhone) {
              setSalesNumber(officialPhone);
            }
          })
          .catch(() => {});

        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          if (!isLoading && !isAuthenticated && isMounted) {
            setIsAuthorized(false);
            router.replace(
              `/login?error=unauthorized_company&redirect=${encodeURIComponent(pathname)}`
            );
          }
          return;
        }

        // Única Fuente de la Verdad: consultar directamente public.profiles sin caché estático
        let prof: any = null;
        const { data: primaryProf, error: primaryErr } = await supabase
          .from("profiles")
          .select("role, full_name, avatar_url")
          .eq("id", user.id)
          .single();

        if (!primaryErr && primaryProf) {
          prof = primaryProf;
        } else {
          const { data: fallbackProf } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", user.id)
            .maybeSingle();
          prof = fallbackProf;
        }

        const dbRole: UserRole =
          prof?.role === "company" ||
          prof?.role === "candidate" ||
          prof?.role === "admin"
            ? (prof.role as UserRole)
            : null;

        const canonicalRole: UserRole = dbRole || role;

        if (!isMounted) return;

        if (canonicalRole && typeof window !== "undefined") {
          localStorage.setItem("fv_demo_role", canonicalRole);
        }

        // Auto-aprovisionamiento transparente según el rol activo en public.profiles
        await ensureRoleProvisioning(
          supabase,
          user,
          canonicalRole,
          prof?.full_name,
          prof?.phone_whatsapp
        );

        // Redirección inteligente si el rol en public.profiles cambió a 'candidate'
        if (dbRole === "candidate" || (!dbRole && canonicalRole === "candidate")) {
          setIsAuthorized(false);
          router.replace("/guarda/vacantes");
          return;
        }

        const isUserCompany = canonicalRole === "company" || canonicalRole === "admin";
        const { context: compContext, isDisabled } =
          await resolveMyCompanyContext<{
            id: string;
            company_name?: string | null;
            nit?: string | null;
            is_verified_company?: boolean | null;
            plan_name?: string | null;
            plan_expires_at?: string | null;
            credits_security_studies?: number | null;
            credits_job_posts?: number | null;
          }>(supabase, {
            existingUser: user,
            select:
              "id, company_name, nit, is_verified_company, plan_name, plan_expires_at, credits_security_studies, credits_job_posts",
            autoProvisionOwner: isUserCompany,
            ownerDefaults: {
              companyName: prof?.full_name || fullName || null,
              contactPerson: prof?.full_name || null,
              contactPhone: prof?.phone_whatsapp || null,
            },
          });

        if (!isMounted) return;

        if (isDisabled) {
          setIsMemberDisabled(true);
          setMemberRole(compContext?.memberRole ?? "recruiter");
          setIsCompanyOwner(false);
          setIsAuthorized(false);
          return;
        }

        setIsMemberDisabled(false);
        setIsAuthorized(true);
        setMemberRole(
          compContext?.memberRole ??
            (canonicalRole === "admin" ? "admin" : "admin")
        );
        setIsCompanyOwner(Boolean(compContext?.isOwner));

        const comp = compContext?.company ?? null;

        if (comp && isMounted) {
          const validName =
            comp.company_name?.trim() ||
            prof?.full_name ||
            fullName ||
            user.email?.split("@")[0] ||
            "Empresa Registrada";
          setCompanyName(validName);

          const cleanNit = comp.nit?.trim() || "";
          const hasRealNit =
            cleanNit.length > 0 && !cleanNit.startsWith("NIT-");
          if (hasRealNit) {
            setCompanyNit(`NIT ${cleanNit}`);
          } else {
            setCompanyNit("NIT pendiente de registro");
          }
          setIsVerifiedCompany(Boolean(comp.is_verified_company));
          setCredits(Number(comp.credits_security_studies ?? 0));
          setJobPostCredits(Number(comp.credits_job_posts ?? 0));
          setPlanName(formatCompanyPlanName(comp.plan_name));
          setPlanExpiresAt(comp.plan_expires_at ?? null);

          if (typeof window !== "undefined") {
            localStorage.setItem(
              "fv_company_credits",
              String(comp.credits_security_studies ?? 0)
            );
            localStorage.setItem(
              "fv_company_verified",
              String(Boolean(comp.is_verified_company))
            );
          }

          if (comp.id) {
            const [{ count: activeCount, error: countErr }, unreadCount] =
              await Promise.all([
                supabase
                  .from("job_posts")
                  .select("id", { count: "exact", head: true })
                  .eq("company_id", comp.id)
                  .eq("is_active", true)
                  .is("closed_at", null),
                fetchUnreadApplicationsCount(supabase, comp.id),
              ]);

            if (isMounted) {
              if (typeof unreadCount === "number") {
                setUnreadApplicationsCount(unreadCount);
              }
              if (!countErr && typeof activeCount === "number") {
                setActiveVacanciesCount(activeCount);
              } else {
                const { count: fallbackCount } = await supabase
                  .from("job_posts")
                  .select("id", { count: "exact", head: true })
                  .eq("company_id", comp.id)
                  .eq("is_active", true);
                if (isMounted && typeof fallbackCount === "number") {
                  setActiveVacanciesCount(fallbackCount);
                }
              }
            }
          }
          return;
        }
      } catch (err) {
        console.error("Error verificando autorización y contexto de empresa:", err);
      }

      if (typeof window !== "undefined" && isMounted) {
        const savedCredits = localStorage.getItem("fv_company_credits");
        if (savedCredits !== null) {
          setCredits(parseInt(savedCredits, 10) || 0);
        }

        const savedVerified = localStorage.getItem("fv_company_verified");
        if (savedVerified !== null) {
          setIsVerifiedCompany(savedVerified === "true");
        }
      }
    }

    verifyAndLoadCompany();

    const handleFocus = () => verifyAndLoadCompany();
    const handleCreditsUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{
        credits_job_posts?: number;
        credits_security_studies?: number;
      } | null>;
      if (customEvent?.detail) {
        if (typeof customEvent.detail.credits_job_posts === "number") {
          setJobPostCredits(customEvent.detail.credits_job_posts);
        }
        if (typeof customEvent.detail.credits_security_studies === "number") {
          setCredits(customEvent.detail.credits_security_studies);
        }
      }
      syncCompanyBalances(() => isMounted);
    };

    const handleApplicationsUpdated = () => {
      syncCompanyBalances(() => isMounted);
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("fv:company-credits-updated", handleCreditsUpdated);
    window.addEventListener(
      "fv:company-applications-updated",
      handleApplicationsUpdated
    );
    return () => {
      isMounted = false;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("fv:company-credits-updated", handleCreditsUpdated);
      window.removeEventListener(
        "fv:company-applications-updated",
        handleApplicationsUpdated
      );
    };
  }, [pathname, fullName, role, isAuthenticated, isLoading, router, syncCompanyBalances, fetchUnreadApplicationsCount]);

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    nit: companyNit.startsWith("NIT ") ? companyNit.replace(/^NIT\s+/, "") : undefined,
    packageType: "Recarga de Paquete B2B (Vacantes, Potenciadores y Estudios)",
  });

  const navItems: Array<{
    label: string;
    href: string;
    icon: typeof LayoutDashboard;
    isActive: boolean;
    isQuickAction?: boolean;
    badgeCount?: number | null;
    badgeTitle?: string;
    badgeAccent?: "unread" | "neutral";
  }> = [
    {
      label: "Panel ATS",
      href: "/empresa/dashboard",
      icon: LayoutDashboard,
      isActive: pathname === "/empresa/dashboard",
    },
    {
      label: "Publicar Vacante",
      href: "/empresa/vacantes/nueva",
      icon: PlusCircle,
      isActive:
        pathname === "/empresa/vacantes/nueva" ||
        Boolean(pathname?.startsWith("/empresa/vacantes/nueva/")),
      isQuickAction: true,
    },
    {
      label: "Mis Vacantes",
      href: "/empresa/vacantes",
      icon: Briefcase,
      isActive:
        pathname === "/empresa/vacantes" ||
        (Boolean(pathname?.startsWith("/empresa/vacantes/")) &&
          !pathname?.startsWith("/empresa/vacantes/nueva")),
      badgeCount: activeVacanciesCount,
      badgeTitle:
        typeof activeVacanciesCount === "number"
          ? `${activeVacanciesCount} vacantes activas`
          : undefined,
      badgeAccent: "neutral",
    },
    {
      label: "Postulaciones",
      href: "/empresa/postulaciones",
      icon: Inbox,
      isActive:
        pathname === "/empresa/postulaciones" ||
        Boolean(pathname?.startsWith("/empresa/postulaciones/")),
      badgeCount: unreadApplicationsCount,
      badgeTitle:
        typeof unreadApplicationsCount === "number"
          ? `${unreadApplicationsCount} postulaciones sin leer`
          : undefined,
      badgeAccent:
        typeof unreadApplicationsCount === "number" && unreadApplicationsCount > 0
          ? "unread"
          : "neutral",
    },
    {
      label: "Estudios de Confiabilidad",
      href: "/empresa/confiabilidad",
      icon: ShieldCheck,
      isActive:
        pathname === "/empresa/confiabilidad" ||
        Boolean(pathname?.startsWith("/empresa/confiabilidad/")),
    },
    {
      label: "Poligrafía & Visitas",
      href: "/empresa/estudios",
      icon: Shield,
      isActive:
        pathname === "/empresa/estudios" ||
        Boolean(pathname?.startsWith("/empresa/estudios/")),
    },
    ...(memberRole === "admin"
      ? [
          {
            label: "Mi Equipo",
            href: "/empresa/equipo",
            icon: UserPlus,
            isActive:
              pathname === "/empresa/equipo" ||
              Boolean(pathname?.startsWith("/empresa/equipo/")),
          },
        ]
      : []),
    {
      label: "Tarifas B2B",
      href: "/precios-empresas",
      icon: CreditCard,
      isActive:
        pathname === "/precios-empresas" ||
        Boolean(pathname?.startsWith("/precios-empresas/")),
    },
  ];

  const memberRoleLabel =
    memberRole === "recruiter" ? "Reclutador" : "Administrador";

  const planExpiryTooltip = planExpiresAt
    ? `Vigencia hasta ${new Date(planExpiresAt).toLocaleDateString("es-CO")}`
    : "Plan activo";

  if (isMemberDisabled) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm max-w-md w-full p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-bold text-slate-900 tracking-tight">
                Acceso desactivado por tu empresa
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tu usuario corporativo ha sido desactivado por el administrador
                de la empresa. Si necesitas recuperar el acceso al Portal
                Empresas, comunícate con el administrador principal de tu
                organización.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={signOut}
                className="w-full h-10 rounded-lg bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.75} />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isLoading || isAuthorized === null) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-center">
        <div className="space-y-3">
          <div className="w-8 h-8 border-2 border-[#005DA4] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-700">
            Verificando autorización empresarial...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 1. Cabecera Global Limpia */}
      <Navbar />

      {/* 2. Resumen Compacto Móvil (< lg únicamente) */}
      <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-slate-900 truncate">
              {companyName}
            </span>
            {isVerifiedCompany && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/70 shrink-0 whitespace-nowrap"
                title="Empresa Verificada"
              >
                <BadgeCheck
                  className="w-3 h-3 text-emerald-600 shrink-0"
                  strokeWidth={1.75}
                />
                <span>Verificada</span>
              </span>
            )}
          </div>
          <a
            href={whatsappRechargeLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#005DA4] font-semibold px-2.5 py-1 text-[11px] shrink-0 whitespace-nowrap transition-colors"
          >
            <MessageCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span>Recargar</span>
          </a>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
          <span
            className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5"
            title={planExpiryTooltip}
          >
            <Layers
              className="w-3 h-3 text-[#005DA4] shrink-0"
              strokeWidth={1.75}
            />
            <span className="font-medium text-slate-800">{planName}</span>
          </span>
          <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5 tabular-nums">
            <Briefcase
              className="w-3 h-3 text-[#005DA4] shrink-0"
              strokeWidth={1.75}
            />
            <span>Vacantes:</span>
            <strong className="font-semibold text-slate-900">
              {jobPostCredits}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5 tabular-nums">
            <Shield
              className="w-3 h-3 text-[#005DA4] shrink-0"
              strokeWidth={1.75}
            />
            <span>Estudios:</span>
            <strong className="font-semibold text-slate-900">{credits}</strong>
          </span>
        </div>
      </div>

      {/* 3. Shell Corporativo Persistente (Sidebar Desktop + Contenido Principal) */}
      <div className="flex-1 lg:flex min-h-[calc(100vh-4rem)] bg-slate-50">
        {/* Sidebar Izquierdo Persistente (Desktop lg+) */}
        <aside
          aria-label="Navegación empresarial"
          className="hidden lg:flex w-60 shrink-0 flex-col justify-between bg-white border-r border-slate-200 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto"
        >
          <div className="p-3 flex flex-col gap-1 shrink-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3 pt-1.5 pb-1.5">
              Gestión Empresarial
            </p>

            <nav className="flex flex-col gap-1" aria-label="Gestión Empresarial">
              {navItems.map((item) => {
                const Icon = item.icon;
                const linkClass = item.isQuickAction
                  ? item.isActive
                    ? "bg-[#005DA4] text-white font-semibold border border-[#005DA4] shadow-sm"
                    : "bg-[#EFF6FF]/70 text-[#005DA4] hover:bg-[#EFF6FF] font-semibold border border-[#005DA4]/20"
                  : item.isActive
                  ? "bg-[#EFF6FF] text-[#005DA4] font-semibold"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium";

                const iconClass = item.isQuickAction
                  ? item.isActive
                    ? "text-white"
                    : "text-[#005DA4]"
                  : item.isActive
                  ? "text-[#005DA4]"
                  : "text-slate-400 group-hover:text-slate-600";

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={item.isActive ? "page" : undefined}
                    className={`group flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors ${linkClass}`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${iconClass}`}
                      strokeWidth={1.75}
                    />
                    <span className="truncate">{item.label}</span>
                    {typeof item.badgeCount === "number" && (
                      <span
                        className={`ml-auto inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0 ${
                          item.isActive || item.badgeAccent === "unread"
                            ? "bg-[#005DA4] text-white"
                            : "bg-slate-100 text-slate-600 group-hover:bg-slate-200/80"
                        }`}
                        title={item.badgeTitle || `${item.badgeCount}`}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Pie Fijo del Sidebar: Identidad, Saldos y Recarga */}
          <div className="border-t border-slate-200 p-4 flex flex-col gap-3 shrink-0">
            <div className="space-y-1">
              <p
                className="text-xs font-semibold text-slate-900 truncate"
                title={companyName}
              >
                {companyName}
              </p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums truncate">
                {companyNit}
              </p>
              <p
                className="text-[11px] font-medium text-slate-500 truncate"
                title={
                  isCompanyOwner
                    ? "Rol actual: Administrador (Propietario)"
                    : `Rol actual: ${memberRoleLabel}`
                }
              >
                Rol: <span className="font-semibold text-slate-700">{memberRoleLabel}</span>
              </p>
              {isVerifiedCompany === true && (
                <div className="pt-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-md whitespace-nowrap">
                    <BadgeCheck
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span>Empresa Verificada</span>
                  </span>
                </div>
              )}
            </div>

            <div
              className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 space-y-2"
              title={planExpiryTooltip}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-slate-600 truncate">
                  {planName}
                </span>
                <Layers
                  className="w-3.5 h-3.5 text-[#005DA4] shrink-0"
                  strokeWidth={1.75}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/80">
                <div className="min-w-0">
                  <span className="block text-[11px] text-slate-500">
                    Vacantes
                  </span>
                  <strong className="block text-sm font-bold text-slate-900 tabular-nums">
                    {jobPostCredits}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] text-slate-500">
                    Estudios
                  </span>
                  <strong className="block text-sm font-bold text-slate-900 tabular-nums">
                    {credits}
                  </strong>
                </div>
              </div>
            </div>

            <a
              href={whatsappRechargeLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white w-full rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <MessageCircle
                className="w-4 h-4 text-white shrink-0"
                strokeWidth={1.75}
              />
              <span>Recargar Paquete</span>
            </a>
          </div>
        </aside>

        {/* Área Principal Derecha */}
        <main className="flex-1 min-w-0">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 md:py-6 lg:py-8">
            {children}
          </div>
        </main>
      </div>

      {/* 4. Navegación Inferior Móvil */}
      <BottomNav />
    </div>
  );
}
