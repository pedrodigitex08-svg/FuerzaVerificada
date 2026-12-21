"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Shield,
  FileCheck2,
  Building2,
  GraduationCap,
  LogOut,
  Menu,
  X,
  BadgeCheck,
  ExternalLink,
  Lock,
  Settings,
  Coins,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ensureRoleProvisioning, UserRole } from "@/lib/supabase/useAuth";
import { NotificationBell } from "@/components/public/NotificationBell";

interface NavItem {
  name: string;
  href: string;
  icon: typeof BadgeCheck;
  badge: number | null;
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingVerificationsCount, setPendingVerificationsCount] = useState(0);
  const [activeStudiesCount, setActiveStudiesCount] = useState(0);
  const [companiesCount, setCompaniesCount] = useState(0);
  const [academiesCount, setAcademiesCount] = useState(0);
  const [adminName, setAdminName] = useState("SuperAdmin B2B");
  const [adminAvatarUrl, setAdminAvatarUrl] = useState<string | null>(null);
  const [adminUserId, setAdminUserId] = useState<string | null>(null);

  // Authentication & Route Protection States
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [, setIsDevOrDemo] = useState(false);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    let isMounted = true;

    async function verifyAdminAuthorization() {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.user) {
          // Respaldo local demo role únicamente cuando no existe sesión de Supabase
          if (typeof window !== "undefined") {
            const demoRole = localStorage.getItem("fv_demo_role");
            if (demoRole === "admin") {
              if (isMounted) {
                setIsAuthorized(true);
                setIsDevOrDemo(true);
                setAdminName("SuperAdmin B2B (Demo)");
                setAdminUserId(null);
              }
              return;
            }
          }

          if (isMounted) {
            setIsAuthorized(false);
            router.replace("/login?error=unauthorized_admin");
          }
          return;
        }

        // Única Fuente de la Verdad: consultar directamente public.profiles sin caché estático
        let profile: any = null;
        const { data: primaryProfile, error: primaryErr } = await supabase
          .from("profiles")
          .select("role, full_name, avatar_url")
          .eq("id", session.user.id)
          .single();

        if (!primaryErr && primaryProfile) {
          profile = primaryProfile;
        } else {
          const { data: fallbackProfile } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", session.user.id)
            .maybeSingle();
          profile = fallbackProfile;
        }

        const canonicalRole: UserRole =
          profile?.role === "admin" ||
          profile?.role === "company" ||
          profile?.role === "candidate"
            ? (profile.role as UserRole)
            : session.user.email === "admin@fuerzaverificada.com" ||
              session.user.user_metadata?.role === "admin"
            ? "admin"
            : (session.user.user_metadata?.role as UserRole) || "candidate";

        if (canonicalRole && typeof window !== "undefined") {
          localStorage.setItem("fv_demo_role", canonicalRole);
        }

        await ensureRoleProvisioning(
          supabase,
          session.user,
          canonicalRole,
          profile?.full_name,
          profile?.phone_whatsapp
        );

        if (canonicalRole === "admin") {
          if (isMounted) {
            const resolvedName =
              profile?.full_name || session.user.user_metadata?.full_name;
            if (resolvedName) setAdminName(resolvedName);
            if (profile?.avatar_url) setAdminAvatarUrl(profile.avatar_url);
            setAdminUserId(session.user.id);
            setIsAuthorized(true);
          }
          return;
        }

        // Redirección inteligente si public.profiles.role cambió a 'company' o 'candidate'
        if (isMounted) {
          setIsAuthorized(false);
          if (canonicalRole === "company") {
            router.replace("/empresa/dashboard");
          } else if (canonicalRole === "candidate") {
            router.replace("/guarda/vacantes");
          } else {
            router.replace("/login?error=unauthorized_admin");
          }
        }
      } catch {
        if (isMounted) {
          setIsAuthorized(false);
          router.replace("/login?error=unauthorized_admin");
        }
      }
    }

    verifyAdminAuthorization();

    const handleFocus = () => verifyAdminAuthorization();
    window.addEventListener("focus", handleFocus);

    // Sync metric counts from Supabase
    async function loadAdminCounts() {
      try {
        const supabase = createClient();

        // Conteo real de órdenes de estudio activas/pendientes
        const { count: activeStudies, error: studiesErr } = await supabase
          .from("security_study_orders")
          .select("*", { count: "exact", head: true })
          .in("status", ["pendiente", "solicitado", "agendado", "en_proceso"]);

        if (!studiesErr && activeStudies !== null && activeStudies !== undefined) {
          if (isMounted) setActiveStudiesCount(activeStudies);
        } else {
          const { count: totalStudies } = await supabase
            .from("security_study_orders")
            .select("*", { count: "exact", head: true });
          if (isMounted && totalStudies !== null && totalStudies !== undefined) {
            setActiveStudiesCount(totalStudies);
          }
        }

        const { count: compsCount } = await supabase
          .from("companies")
          .select("*", { count: "exact", head: true });
        if (isMounted && compsCount !== null && compsCount !== undefined) {
          setCompaniesCount(compsCount);
        }

        // Conteo en vivo de candidatos pendientes por verificar
        const { count: pendingCount, error: pendingErr } = await supabase
          .from("candidate_profiles")
          .select("*", { count: "exact", head: true })
          .or(
            "verification_status.eq.pendiente,and(is_verified.eq.false,verification_status.is.null),and(is_verified.is.null,verification_status.is.null)"
          );
        if (!pendingErr && pendingCount !== null && pendingCount !== undefined) {
          if (isMounted) setPendingVerificationsCount(pendingCount);
        } else {
          const { data: fallbackRows } = await supabase
            .from("candidate_profiles")
            .select("is_verified, verification_status");
          if (isMounted && Array.isArray(fallbackRows)) {
            const countVal = fallbackRows.filter((row: any) => {
              if (row.verification_status === "pendiente") return true;
              if (
                (row.verification_status === null ||
                  row.verification_status === undefined) &&
                row.is_verified !== true
              ) {
                return true;
              }
              return false;
            }).length;
            setPendingVerificationsCount(countVal);
          }
        }

        const { count: acadsCount } = await supabase
          .from("partner_academies")
          .select("*", { count: "exact", head: true });
        if (isMounted && acadsCount !== null && acadsCount !== undefined) {
          setAcademiesCount(acadsCount);
        }
      } catch {}
    }

    loadAdminCounts();
    window.addEventListener("fv_verificacion_updated", loadAdminCounts);
    window.addEventListener("fv_studies_updated", loadAdminCounts);

    return () => {
      isMounted = false;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("fv_verificacion_updated", loadAdminCounts);
      window.removeEventListener("fv_studies_updated", loadAdminCounts);
    };
  }, [pathname, router]);

  const navigation: NavItem[] = [
    {
      name: "Verificación Documental",
      href: "/admin/verificacion",
      icon: BadgeCheck,
      badge: pendingVerificationsCount,
    },
    {
      name: "Estudios y Poligrafía",
      href: "/admin/estudios",
      icon: FileCheck2,
      badge: activeStudiesCount,
    },
    {
      name: "Empresas y Créditos",
      href: "/admin/empresas",
      icon: Building2,
      badge: companiesCount,
    },
    {
      name: "Planes y Tarifas",
      href: "/admin/planes",
      icon: Coins,
      badge: null,
    },
    {
      name: "Academias Aliadas",
      href: "/admin/academias",
      icon: GraduationCap,
      badge: academiesCount,
    },
    {
      name: "Configuración Global",
      href: "/admin/configuracion",
      icon: Settings,
      badge: null,
    },
  ];

  // Render unauthorized fallback while redirecting
  if (isAuthorized === false) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 p-6 rounded-xl max-w-sm text-center space-y-3 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200/70 text-rose-700 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
            Acceso Restringido a SuperAdmin
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Esta sección requiere credenciales de Super Administrador con rol oficial en la base de datos. Redirigiendo...
          </p>
        </div>
      </div>
    );
  }

  const handleSignOut = async () => {
    const supabase = createClient();
    await Promise.race([
      supabase.auth.signOut().catch(() => {}),
      new Promise((res) => setTimeout(res, 800)),
    ]);
    localStorage.removeItem("fv_demo_role");
    localStorage.removeItem("fv_demo_user");
    sessionStorage.clear();
    window.location.href = "/login";
  };

  const adminInitials =
    adminName
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "SA";

  const isActiveRoute = (href: string) =>
    pathname === href || Boolean(pathname?.startsWith(`${href}/`));

  const isFullBleedPage =
    isActiveRoute("/admin/estudios") ||
    isActiveRoute("/admin/verificacion") ||
    isActiveRoute("/admin/empresas");

  const renderSidebarNavigation = (onNavigate?: () => void) => (
    <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Módulos Super Admin">
      {navigation.map((item) => {
        const Icon = item.icon;
        const isActive = isActiveRoute(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-colors ${
              isActive
                ? "bg-[#EFF6FF] text-[#005DA4] font-semibold"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? "text-[#005DA4]" : "text-slate-400"
                }`}
                strokeWidth={1.75}
              />
              <span className="truncate">{item.name}</span>
            </span>
            {item.badge !== null && (
              <span
                className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                  isActive
                    ? "bg-white text-[#005DA4] border border-blue-200/70 font-semibold"
                    : "bg-slate-100 text-slate-600 font-medium"
                }`}
              >
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  const renderSidebarFooter = (onNavigate?: () => void) => (
    <div className="p-4 border-t border-slate-200 flex flex-col gap-2.5 shrink-0 bg-white">
      <Link
        href="/empresa/dashboard"
        target="_blank"
        rel="noopener noreferrer"
        onClick={onNavigate}
        className="w-full h-9 px-3 rounded-lg bg-slate-50 hover:bg-[#EFF6FF] border border-slate-200 hover:border-blue-200 text-slate-700 hover:text-[#005DA4] text-xs font-medium flex items-center justify-between gap-2 whitespace-nowrap transition-colors"
        title="Abrir panel corporativo en nueva pestaña"
      >
        <span>Vista Empresa</span>
        <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
      </Link>

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-blue-200/70 text-[#005DA4] flex items-center justify-center text-xs font-semibold shrink-0 overflow-hidden">
            {adminAvatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={adminAvatarUrl}
                alt={adminName}
                className="w-full h-full object-cover"
              />
            ) : (
              adminInitials
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate leading-tight">
              {adminName}
            </p>
            <p className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
              Super Administrador
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-700 flex items-center justify-center shrink-0 transition-colors"
        >
          <LogOut className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900 font-sans antialiased">
      {/* DESKTOP LEFT SIDEBAR (240px) */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between bg-white border-r border-slate-200 sticky top-0 h-screen overflow-y-auto">
        <div className="flex flex-col flex-1 min-h-0">
          {/* Sidebar Brand Header */}
          <div className="h-16 px-4 flex items-center border-b border-slate-200 shrink-0">
            <Link
              href="/admin/estudios"
              className="flex items-center gap-2.5 min-w-0 group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#005DA4] flex items-center justify-center text-white shrink-0">
                <Shield className="w-4 h-4 text-white" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight text-slate-900 leading-none truncate">
                  Fuerza<span className="text-[#005DA4]">Verificada</span>
                </div>
                <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase mt-1 leading-none">
                  SUPER ADMIN
                </div>
              </div>
            </Link>
          </div>

          {/* Sidebar Vertical Navigation */}
          {renderSidebarNavigation()}
        </div>

        {/* Sidebar Sticky Footer */}
        {renderSidebarFooter()}
      </aside>

      {/* MOBILE DRAWER (< lg) */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación Super Admin"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[85vw] bg-white border-r border-slate-200 h-full flex flex-col justify-between shadow-xl">
            <div className="flex flex-col flex-1 min-h-0">
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 shrink-0">
                <Link
                  href="/admin/estudios"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 min-w-0"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#005DA4] flex items-center justify-center text-white shrink-0">
                    <Shield className="w-4 h-4 text-white" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold tracking-tight text-slate-900 leading-none truncate">
                      Fuerza<span className="text-[#005DA4]">Verificada</span>
                    </div>
                    <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase mt-0.5 leading-none">
                      SUPER ADMIN
                    </div>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {renderSidebarNavigation(() => setMobileMenuOpen(false))}
            </div>

            {renderSidebarFooter(() => setMobileMenuOpen(false))}
          </div>
        </div>
      )}

      {/* RIGHT CONTENT COLUMN */}
      <div className="flex-1 min-w-0 flex flex-col pb-20">
        {/* MOBILE TOP BAR (< lg) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              aria-expanded={mobileMenuOpen}
              className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 transition-colors"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <Link
              href="/admin/estudios"
              className="flex items-center gap-2 min-w-0"
            >
              <div className="w-7 h-7 rounded-lg bg-[#005DA4] flex items-center justify-center text-white shrink-0">
                <Shield className="w-3.5 h-3.5 text-white" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <span className="text-sm font-bold tracking-tight text-slate-900 block leading-none truncate">
                  Fuerza<span className="text-[#005DA4]">Verificada</span>
                </span>
                <span className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase block mt-0.5 leading-none">
                  SUPER ADMIN
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {adminUserId && <NotificationBell userId={adminUserId} />}
          </div>
        </header>

        {/* MAIN VIEWPORT CONTENT */}
        <main className="flex-1 min-w-0 flex flex-col">
          {isFullBleedPage ? (
            children
          ) : (
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
              {children}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
