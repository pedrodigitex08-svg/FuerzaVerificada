"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import {
  Shield,
  CheckCircle,
  Clock,
  MessageCircle,
  Briefcase,
  Layers,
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
  const { role, isAuthenticated, isLoading, fullName } = useAuth();
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);

  const [credits, setCredits] = useState(0);
  const [jobPostCredits, setJobPostCredits] = useState(0);
  const [companyName, setCompanyName] = useState("Empresa de Seguridad");
  const [companyNit, setCompanyNit] = useState("En validación");
  const [planName, setPlanName] = useState("Plan Básico");
  const [planExpiresAt, setPlanExpiresAt] = useState<string | null>(null);
  const [salesNumber, setSalesNumber] = useState<string>(DEFAULT_WHATSAPP_SALES_NUMBER);
  const [isVerifiedCompany, setIsVerifiedCompany] = useState(false);

  const syncCompanyBalances = useCallback(async (isMountedCheck: () => boolean) => {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !isMountedCheck()) return;

      const { data: comp } = await supabase
        .from("companies")
        .select(
          "company_name, plan_name, plan_expires_at, credits_security_studies, credits_job_posts"
        )
        .eq("owner_id", user.id)
        .maybeSingle();

      if (comp && isMountedCheck()) {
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
      }
    } catch {}
  }, []);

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

        setIsAuthorized(true);

        let { data: comp } = await supabase
          .from("companies")
          .select(
            "company_name, nit, is_verified_company, plan_name, plan_expires_at, credits_security_studies, credits_job_posts"
          )
          .eq("owner_id", user.id)
          .maybeSingle();

        const isUserCompany = canonicalRole === "company" || canonicalRole === "admin";

        // Si el usuario tiene rol 'company' pero su registro en public.companies aún no existe, crearlo automáticamente
        if (!comp && isUserCompany) {
          const meta = user.user_metadata || {};
          const resolvedCompName =
            meta.company_name ||
            prof?.full_name ||
            fullName ||
            user.email?.split("@")[0] ||
            "Empresa de Seguridad";

          const { data: createdComp } = await supabase
            .from("companies")
            .insert({
              owner_id: user.id,
              company_name: resolvedCompName,
              nit: meta.nit || `NIT-${user.id.slice(0, 8)}`,
              city: meta.city || "Bogotá D.C.",
              contact_person: prof?.full_name || meta.full_name || "Contacto Principal",
              contact_phone: prof?.phone_whatsapp || meta.phone_whatsapp || "3000000000",
              is_verified_company: false,
              plan_name: "basico",
              credits_security_studies: 0,
            })
            .select(
              "company_name, nit, is_verified_company, plan_name, plan_expires_at, credits_security_studies, credits_job_posts"
            )
            .maybeSingle();

          if (createdComp) {
            comp = createdComp;
          }
        }

        if (comp && isMounted) {
          const validName =
            comp.company_name?.trim() ||
            prof?.full_name ||
            fullName ||
            user.email?.split("@")[0] ||
            "Empresa Registrada";
          setCompanyName(validName);

          const hasRealNit =
            comp.nit && !comp.nit.startsWith("NIT-") && comp.nit.trim().length > 0;
          if (hasRealNit) {
            setCompanyNit(`NIT ${comp.nit.trim()}`);
          } else {
            setCompanyNit("NIT pendiente de registrar");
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
          return;
        }
      } catch {}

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

    window.addEventListener("focus", handleFocus);
    window.addEventListener("fv:company-credits-updated", handleCreditsUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("fv:company-credits-updated", handleCreditsUpdated);
    };
  }, [pathname, fullName, role, isAuthenticated, isLoading, router, syncCompanyBalances]);

  const whatsappRechargeLink = generatePackageRechargeLink({
    supportPhone: salesNumber,
    companyName,
    nit: companyNit.startsWith("NIT ") ? companyNit.replace(/^NIT\s+/, "") : undefined,
    packageType: "Recarga de Paquete B2B (Vacantes, Potenciadores y Estudios)",
  });

  if (isLoading || isAuthorized === null) {
    return (
      <div className="min-h-screen bg-[#F2F5F8] flex items-center justify-center p-6 text-center">
        <div className="space-y-3">
          <div className="w-8 h-8 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-700">
            Verificando autorización empresarial...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2F5F8] text-[#313944] flex flex-col">
      {/* 1. Global Navbar Computrabajo Style */}
      <Navbar />

      {/* 2. Sub-barra Corporativa B2B (Plan activo, saldos reales y estado SuperVigilancia) */}
      <div className="bg-white border-b border-[#E1E4E9] shadow-sm py-2.5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="text-slate-500 font-medium">Portal Empresas:</span>
              <strong className="text-slate-900 font-bold">{companyName}</strong>
            </div>
            <span className="h-3.5 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
            {isVerifiedCompany ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                Sello SuperVigilancia Activo
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                <Clock className="w-3.5 h-3.5 text-amber-600" strokeWidth={1.75} />
                Validación NIT en Curso
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1"
              title={
                planExpiresAt
                  ? `Vigencia hasta ${new Date(planExpiresAt).toLocaleDateString("es-CO")}`
                  : "Plan activo"
              }
            >
              <Layers className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
              <span className="text-slate-500">Plan:</span>
              <strong className="text-slate-900 font-semibold">{planName}</strong>
            </div>

            <div className="inline-flex items-center gap-1.5 font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <Briefcase className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
              <span className="text-slate-500">Vacantes disponibles:</span>
              <strong className="font-mono text-[#0B3B70] font-bold tabular-nums">
                {jobPostCredits}
              </strong>
            </div>

            <div className="inline-flex items-center gap-1.5 font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <Shield className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
              <span className="text-slate-500">Estudios / Poligrafía:</span>
              <strong className="font-mono text-[#0B3B70] font-bold tabular-nums">
                {credits}
              </strong>
            </div>

            <a
              href={whatsappRechargeLink}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3.5 py-1.5 text-[11px] inline-flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Recargar Paquete</span>
            </a>
          </div>
        </div>
      </div>

      {/* 3. Área de Contenido Principal a Ancho Completo */}
      <main className="flex-1 w-full p-4 sm:p-6 lg:p-8 pb-20 md:pb-8 max-w-7xl mx-auto">
        {children}
      </main>

      {/* 4. Navegación Inferior Móvil */}
      <BottomNav />
    </div>
  );
}
