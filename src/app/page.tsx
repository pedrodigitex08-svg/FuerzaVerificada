"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Shield,
  CheckCircle,
  CheckCircle2,
  MapPin,
  Lock,
  ArrowRight,
  Search,
  Sparkles,
  FileText,
  BadgeCheck,
  Building2,
  Clock,
  ExternalLink,
  ChevronRight,
  AlertCircle,
  Briefcase,
  PlusCircle,
  Smartphone,
  Radio,
  Bike,
  Check,
  GraduationCap,
  Bell,
  UserCheck,
  Compass,
  Users,
  ShieldCheck,
  Monitor,
  Crown,
  Dog,
  Headset,
  FileSearch,
  UserCog,
  Zap,
  Star,
  Activity,
  Home,
  FileCheck2,
} from "lucide-react";
import Image from "next/image";
import { Navbar } from "@/components/public/Navbar";
import { Footer } from "@/components/public/Footer";
import { CityAutocompleteInput } from "@/components/ui/CityAutocompleteInput";
import { useAuth } from "@/lib/supabase/useAuth";
import { createClient } from "@/lib/supabase/client";
import {
  OFFICIAL_SECURITY_PROFILES,
  matchesOfficialSecurityProfile,
  OfficialSecurityIconName,
} from "@/lib/utils/shiftNormalizer";

const PROFILE_ICON_COMPONENTS: Record<OfficialSecurityIconName, any> = {
  Shield,
  ShieldCheck,
  UserCheck,
  Monitor,
  Crown,
  Dog,
  Headset,
  Building2,
  FileSearch,
  Search,
  UserCog,
  Users,
  Briefcase,
};

const HERO_SCENES = [
  {
    id: "vigilante",
    image: "/images/hero/hero-vigilante.jpg",
    tag: "Vigilancia Corporativa",
    alt: "Guardas de seguridad privada en torniquetes de cristal en rascacielos empresarial de Bogotá",
  },
  {
    id: "cctv",
    image: "/images/hero/hero-cctv.jpg",
    tag: "Operación CCTV",
    alt: "Operador de medios tecnológicos monitoreando centro de control de cámaras de seguridad",
  },
  {
    id: "supervisor",
    image: "/images/hero/hero-supervisor.jpg",
    tag: "Supervisión Táctica",
    alt: "Supervisor de seguridad privada con radio y tablet inspeccionando puesto corporativo",
  },
  {
    id: "escolta",
    image: "/images/hero/hero-escolta.jpg",
    tag: "Protección & Escoltas",
    alt: "Escolta ejecutivo y motorizado junto a camioneta blindada frente a edificio financiero",
  },
];

export default function HomePage() {
  const router = useRouter();
  const { role, isAuthenticated, fullName } = useAuth();
  const [roleSearch, setRoleSearch] = useState("");
  const [locationSearch, setLocationSearch] = useState("");
  const [warningToast, setWarningToast] = useState<string | null>(null);
  const [featuredJobs, setFeaturedJobs] = useState<any[]>([]);
  const [totalActiveJobs, setTotalActiveJobs] = useState<number>(0);
  const [profileCounts, setProfileCounts] = useState<Record<string, number>>({});
  const [activeDirectoryTab, setActiveDirectoryTab] = useState<"localizacion" | "cargos">("localizacion");
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [heroZoomReady, setHeroZoomReady] = useState(false);

  // Rotación suave de escenas panorámicas del Hero con efecto Ken Burns desde la primera diapositiva
  useEffect(() => {
    const raf = requestAnimationFrame(() => setHeroZoomReady(true));
    const timer = setInterval(() => {
      setActiveSceneIndex((prev) => (prev + 1) % HERO_SCENES.length);
    }, 5500);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, []);

  // Carga de vacantes destacadas y conteo real desde Supabase
  useEffect(() => {
    async function loadData() {
      try {
        const supabase = createClient();

        // 1. Conteo total y distribución real por los 13 perfiles oficiales en public.job_posts
        let { data: allActiveJobs, error: allActiveErr } = await supabase
          .from("job_posts")
          .select("id, title, role_required")
          .eq("is_active", true);

        if (allActiveErr || !allActiveJobs || allActiveJobs.length === 0) {
          const fallbackActive = await supabase
            .from("jobs")
            .select("id, title, role_required")
            .eq("is_active", true);
          if (!fallbackActive.error && fallbackActive.data) {
            allActiveJobs = fallbackActive.data;
          }
        }

        const activeList = allActiveJobs || [];
        setTotalActiveJobs(activeList.length);

        const computedCounts: Record<string, number> = {};
        for (const prof of OFFICIAL_SECURITY_PROFILES) {
          computedCounts[prof.id] = activeList.filter((j: any) =>
            matchesOfficialSecurityProfile(prof.label, j.role_required, j.title)
          ).length;
        }
        setProfileCounts(computedCounts);

        // 2. Carga de vacantes destacadas recientes priorizando potenciadores activos
        let { data, error } = await supabase
          .from("job_posts")
          .select("*, companies(company_name, is_verified_company)")
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(50);

        if (error || !data) {
          const direct = await supabase
            .from("job_posts")
            .select("*")
            .eq("is_active", true)
            .order("created_at", { ascending: false })
            .limit(50);
          if (!direct.error && direct.data) {
            data = direct.data;
            error = null;
          }
        }

        if (error || !data || data.length === 0) {
          const fallback = await supabase
            .from("jobs")
            .select("*, companies(company_name, is_verified_company)")
            .eq("is_active", true)
            .order("created_at", { ascending: false })
            .limit(50);
          if (!fallback.error && fallback.data && fallback.data.length > 0) {
            data = fallback.data;
            error = null;
          } else {
            const fallbackDirect = await supabase
              .from("jobs")
              .select("*")
              .eq("is_active", true)
              .order("created_at", { ascending: false })
              .limit(50);
            if (!fallbackDirect.error && fallbackDirect.data) {
              data = fallbackDirect.data;
              error = null;
            }
          }
        }

        if (!error && data && data.length > 0) {
          const sortedData = [...data].sort((a: any, b: any) => {
            const flashDiff = (b.is_flash === true ? 1 : 0) - (a.is_flash === true ? 1 : 0);
            if (flashDiff !== 0) return flashDiff;

            const urgentDiff =
              (b.is_urgent === true || b.is_urgent_relief === true ? 1 : 0) -
              (a.is_urgent === true || a.is_urgent_relief === true ? 1 : 0);
            if (urgentDiff !== 0) return urgentDiff;

            const featuredDiff =
              (b.is_featured === true ? 1 : 0) - (a.is_featured === true ? 1 : 0);
            if (featuredDiff !== 0) return featuredDiff;

            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            return timeB - timeA;
          });

          const mapped = sortedData.slice(0, 3).map((j: any) => {
            const isConfidential = j.hide_company_name === true;
            const resolvedCompany = isConfidential
              ? j.custom_company_alias?.trim() || "Empresa confidencial"
              : j.companies?.company_name || "Empresa de Seguridad";

            return {
              id: j.id,
              company: resolvedCompany,
              companyInitials: resolvedCompany.slice(0, 2).toUpperCase(),
              isVerifiedCompany: j.companies?.is_verified_company === true,
              hideCompanyName: isConfidential,
              isFlash: j.is_flash === true,
              isUrgent: j.is_urgent === true || j.is_urgent_relief === true,
              isFeatured: j.is_featured === true,
              title: j.title,
              role: j.role_required,
              location: `${j.city}${j.zone_neighborhood ? ` - ${j.zone_neighborhood}` : ""}`,
              salary: `$${Number(j.salary_monthly).toLocaleString("es-CO")} COP`,
              shift: j.shift || "Turno rotativo",
              description: j.description,
            };
          });
          setFeaturedJobs(mapped);
          return;
        }
      } catch (err) {
        console.error("Error cargando vacantes en portada:", err);
      }
      setFeaturedJobs([]);
    }

    loadData();
  }, []);

  const handleApplyClick = (jobId: string) => {
    if (!isAuthenticated) {
      router.push(`/login?redirect=${encodeURIComponent("/vacantes")}`);
      return;
    }

    if (role === "company") {
      setWarningToast(
        "Tu sesión actual es de Empresa de Seguridad. Las postulaciones son exclusivas para Personal Operativo."
      );
      setTimeout(() => setWarningToast(null), 4500);
      return;
    }

    router.push(`/vacantes?apply=${jobId}`);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    const cargo = roleSearch.trim();
    const lugar = locationSearch.trim();

    if (cargo) {
      params.set("q", cargo);
      params.set("search", cargo);
    }
    if (lugar) {
      params.set("ciudad", lugar);
      params.set("location", lugar);
      params.set("city", lugar);
    }
    const qs = params.toString();
    router.push(qs ? `/vacantes?${qs}` : "/vacantes");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F2F5F8] text-[#313944] font-sans antialiased">
      {/* Toast Warning */}
      {warningToast && (
        <div className="fixed top-20 right-4 z-50 max-w-md bg-amber-50/95 border border-amber-200/80 text-amber-900 px-4 py-3 rounded-lg shadow-lg flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs font-medium leading-relaxed">{warningToast}</div>
        </div>
      )}

      {/* NAVBAR GLOBAL ESTILO COMPUTRABAJO */}
      <Navbar />

      {/* ========================================================================= */}
      {/* BLOQUE 1: HERO CON IMAGEN CORPORATIVA, PÍLDORA GIGANTE Y CURVA EN ARCO    */}
      {/* ========================================================================= */}
      <section className="relative min-h-[580px] sm:min-h-[620px] bg-[#071a38] text-white pt-16 pb-20 sm:pb-28 overflow-hidden flex items-center justify-center">
        {/* Fondo dinámico multicapa con fotografías panorámicas hiperrealistas (Efecto Video Ken Burns) */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
          {HERO_SCENES.map((scene, idx) => {
            const isActive = idx === activeSceneIndex;
            return (
              <div
                key={scene.id}
                className={`absolute inset-0 w-full h-full transition-opacity duration-1000 ease-in-out ${
                  isActive ? "opacity-70" : "opacity-0"
                }`}
                aria-hidden={!isActive}
              >
                <Image
                  src={scene.image}
                  alt={scene.alt}
                  fill
                  priority={idx === 0}
                  sizes="100vw"
                  quality={85}
                  className={`object-cover object-center w-full h-full brightness-95 contrast-105 transition-all duration-[7000ms] ease-out ${
                    isActive && heroZoomReady ? "scale-105" : "scale-100"
                  }`}
                />
              </div>
            );
          })}

          {/* Degradado elegante que deja respirar el centro y oscurece suavemente los bordes */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#071a38]/75 via-[#0a234a]/45 to-[#071a38]/85" />
        </div>

        {/* Contenido principal del Hero */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center space-y-6 w-full">
          {/* Gran Título Hero Institucional de Autoridad */}
          <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.12] text-balance text-white max-w-4xl mx-auto drop-shadow-[0_2px_12px_rgba(0,0,0,0.55)]">
            El Portal de Empleos y Confiabilidad para la{" "}
            <span className="text-amber-300">
              Seguridad Privada y sus Aliados
            </span>{" "}
            en Colombia
          </h1>

          {/* Subtítulo 100% Real (Cero cifras infladas) */}
          <p className="text-sm sm:text-base md:text-lg text-slate-100/90 max-w-2xl mx-auto font-normal leading-relaxed text-balance drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
            Vacantes verificadas en cargos operativos, administrativos y gerenciales junto a las mejores empresas de seguridad y sus aliados.
          </p>

          {/* BUSCADOR EN PÍLDORA BLANCA GIGANTE (ROUNDED-2XL EN MÓVIL / ROUNDED-FULL EN DESKTOP) */}
          <div className="pt-2 max-w-4xl mx-auto w-full">
            <form
              onSubmit={handleSearchSubmit}
              className="bg-white rounded-2xl md:rounded-full p-3 md:p-2 shadow-2xl flex flex-col md:flex-row items-center gap-2 md:gap-0 border border-slate-100 text-slate-900 transition-all focus-within:ring-4 focus-within:ring-[#005DA4]/20"
            >
              {/* Campo 1: Cargo o Categoría */}
              <div className="flex-1 w-full flex items-center gap-3 px-2 py-1 text-left border-b border-slate-200/80 pb-2.5 md:border-b-0 md:pb-1 md:border-r md:pr-4 md:pl-3">
                <Briefcase className="w-5 h-5 text-slate-400 shrink-0" strokeWidth={2} />
                <div className="w-full min-w-0">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block leading-tight">
                    Cargo o Categoría
                  </label>
                  <input
                    type="text"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    placeholder="Cargo o categoría (Vigilante, Escolta, CCTV...)"
                    className="w-full text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                  />
                </div>
              </div>

              {/* Campo 2: Lugar o Ciudad */}
              <div className="flex-1 w-full flex items-center gap-3 px-2 py-1 text-left relative md:pl-4 md:pr-2">
                <MapPin className="w-5 h-5 text-slate-400 shrink-0" strokeWidth={2} />
                <div className="w-full min-w-0">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block leading-tight mb-0.5">
                    Lugar o Ciudad
                  </label>
                  <CityAutocompleteInput
                    value={locationSearch}
                    onChange={setLocationSearch}
                    placeholder="Lugar o ciudad (Bogotá, Barranquilla...)"
                    className="[&>div>svg:first-child]:hidden"
                  />
                </div>
              </div>

              {/* Botón Píldora Azul Marino (#0B3B70) */}
              <button
                type="submit"
                className="w-full md:w-auto rounded-xl md:rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white font-semibold py-3 md:py-3.5 px-6 text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shrink-0 active:scale-[0.98] transition-all cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                <span>Buscar empleos</span>
              </button>
            </form>

            {/* Accesos rápidos en píldoras */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-200">
              <span className="font-semibold text-slate-300">Búsquedas populares:</span>
              {[
                { label: "Vigilante Fijo 2x2x2", type: "role" as const },
                { label: "Escolta Motorizado", type: "role" as const },
                { label: "Operador CCTV", type: "role" as const },
                { label: "Supervisor de Puesto", type: "role" as const },
                { label: "Bogotá D.C.", type: "city" as const },
                { label: "Barranquilla", type: "city" as const },
              ].map((item) => (
                <Link
                  key={item.label}
                  href={
                    item.type === "city"
                      ? `/vacantes?ciudad=${encodeURIComponent(item.label)}`
                      : `/vacantes?q=${encodeURIComponent(item.label)}&search=${encodeURIComponent(item.label)}`
                  }
                  className="rounded-full bg-white/10 backdrop-blur-sm border border-white/20 px-3 py-1 text-[11px] font-medium text-white shadow-sm hover:bg-white/20 transition-colors"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Curva inferior en arco suave hacia el fondo #F2F5F8 */}
        <div className="absolute bottom-0 inset-x-0 w-full overflow-hidden leading-none pointer-events-none z-20">
          <svg
            viewBox="0 0 1440 60"
            fill="none"
            preserveAspectRatio="none"
            className="w-full h-8 sm:h-14 block fill-[#F2F5F8]"
          >
            <path d="M0,0 C480,60 960,60 1440,0 L1440,60 L0,60 Z" />
          </svg>
        </div>
      </section>

      {/* TEXTO INFORMATIVO JUSTO DEBAJO DE LA CURVA EN ARCO */}
      <div className="py-4 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full text-center">
        <p className="text-xs sm:text-sm font-medium text-[#627384]">
          Convocatorias verificadas con respaldo normativo y validación SuperVigilancia
        </p>
      </div>

      {/* ========================================================================= */}
      {/* CATÁLOGO DE PERFILES ESPECIALIZADOS EN SEGURIDAD PRIVADA (12 SIMÉTRICOS)  */}
      {/* ========================================================================= */}
      <section className="py-6 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B3B70]">
              Perfiles Especializados en Seguridad Privada
            </h2>
            <p className="text-xs sm:text-sm text-[#627384] mt-0.5">
              Selecciona tu cargo operativo o administrativo para explorar las vacantes activas en Colombia
            </p>
          </div>
          <Link
            href="/guarda/vacantes"
            className="text-xs font-bold text-[#005DA4] hover:text-[#0B3B70] inline-flex items-center gap-1 transition-colors"
          >
            <span>Explorar todas las categorías</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {OFFICIAL_SECURITY_PROFILES.map((perfil) => {
            const IconComponent = PROFILE_ICON_COMPONENTS[perfil.icon] || Shield;
            const count = profileCounts[perfil.id] ?? 0;

            return (
              <div
                key={perfil.id}
                onClick={() =>
                  router.push(
                    `/guarda/vacantes?categoria=${encodeURIComponent(perfil.label)}`
                  )
                }
                className="bg-white rounded-2xl border border-slate-200/80 p-6 hover:border-[#005DA4] hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="w-11 h-11 rounded-xl bg-[#F2F5F8] text-[#0B3B70] flex items-center justify-center mb-4">
                    <IconComponent className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <h3 className="text-base font-bold text-[#0B3B70] leading-snug">
                    {perfil.label}
                  </h3>
                </div>
                <p
                  className={
                    count > 0
                      ? "text-xs font-medium text-[#005DA4] mt-2"
                      : "text-xs text-slate-400 mt-2"
                  }
                >
                  {count > 0
                    ? `${count} ${count === 1 ? "vacante publicada" : "vacantes publicadas"}`
                    : "Sin vacantes publicadas"}
                </p>
              </div>
            );
          })}
        </div>

        <div className="pt-2 text-center">
          <Link
            href="/guarda/vacantes"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B3B70] hover:text-[#005DA4] transition-colors"
          >
            <span>Ver todas las vacantes y especialidades</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
          </Link>
        </div>
      </section>

      {/* VACANTES DESTACADAS RECIENTES (CONSULTA REAL DE SUPABASE) */}
      {featuredJobs.length > 0 && (
        <section className="py-6 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0B3B70]">
                Ofertas de Empleo Destacadas
              </h2>
              <p className="text-xs text-[#627384]">
                Empresas con acreditación de la Superintendencia de Vigilancia
              </p>
            </div>

            <Link
              href="/vacantes"
              className="rounded-full border border-slate-300 hover:border-[#0B3B70] text-xs font-bold text-[#0B3B70] px-4 py-2 transition-all bg-white shadow-sm inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0"
            >
              <span>Ver todas las ofertas</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {featuredJobs.map((job) => (
              <div
                key={job.id}
                className="bg-white border border-[#E1E4E9] hover:border-[#0B3B70] rounded-2xl p-5 transition-all shadow-sm hover:shadow-md flex flex-col justify-between space-y-3 group"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!job.hideCompanyName && job.isVerifiedCompany === true && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          <BadgeCheck className="w-3 h-3 text-emerald-600" strokeWidth={1.75} />
                          Empresa verificada
                        </span>
                      )}
                      {job.isFlash && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2 py-0.5 rounded-md">
                          <Zap className="w-3 h-3 text-[#005DA4]" strokeWidth={1.75} />
                          Flash
                        </span>
                      )}
                      {job.isUrgent && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-md">
                          <AlertCircle className="w-3 h-3 text-orange-600" strokeWidth={1.75} />
                          Urgente
                        </span>
                      )}
                      {job.isFeatured && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          <Star className="w-3 h-3 text-amber-600" strokeWidth={1.75} />
                          Destacada
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md border border-slate-200/80 ml-auto">
                      <Clock className="w-3 h-3 text-slate-500" strokeWidth={1.75} />
                      {job.shift}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 group-hover:text-[#005DA4] transition-colors line-clamp-1">
                    <Link
                      href={`/vacantes/${job.id}`}
                      className="hover:underline focus:outline-none"
                    >
                      {job.title}
                    </Link>
                  </h3>

                  <p className="text-xs font-semibold text-slate-600">
                    {job.company} | <span className="font-normal text-slate-500">{job.location}</span>
                  </p>

                  <p className="text-xs text-[#627384] line-clamp-2 leading-relaxed">
                    {job.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0B3B70] tabular-nums">
                    {job.salary}
                  </span>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/vacantes/${job.id}`}
                      className="rounded-lg border border-slate-200 hover:border-[#005DA4] bg-white text-[#0B3B70] text-xs font-semibold px-3 py-1.5 transition-colors inline-flex items-center gap-1"
                    >
                      <span>Ver oferta</span>
                      <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleApplyClick(job.id)}
                      className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-bold px-3.5 py-1.5 transition-all shadow-sm"
                    >
                      Postularme
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* BLOQUE 2: SECCIÓN EMPRESAS EN AZUL HIELO (#EAF3FA) CON 3 PASOS LIMPIOS    */}
      {/* ========================================================================= */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {/* Botón píldora contorneado centrado arriba */}
        <div className="text-center mb-6">
          <Link
            href="/precios-empresas"
            className="rounded-full border border-[#0B3B70] text-[#0B3B70] px-8 py-2.5 text-sm font-semibold hover:bg-[#EAF3FA] transition-all inline-flex items-center gap-2 shadow-sm bg-white"
          >
            <span>¿Quieres publicar?</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Contenedor Azul Hielo (#EAF3FA) alineado al ancho max-w-7xl */}
        <div className="bg-[#EAF3FA] rounded-3xl pt-10 pb-14 px-6 sm:px-10 text-center space-y-10 border border-[#D5E6F5]">
          <div className="max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B3B70] tracking-tight">
              ¿Eres empresa?{" "}
              <strong className="font-extrabold text-[#0B3B70]">Recluta gratis al mejor talento verificado</strong>{" "}
              hoy mismo
            </h2>
            <p className="text-xs sm:text-sm text-[#4B5968] leading-relaxed">
              Publica convocatorias operativas, audita licencias SuperVigilancia y acelera tus contrataciones.
            </p>
          </div>

          {/* 3 Tarjetas Institucionales Monocromáticas en Azul Marino Corporativo */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
            {/* PASO 01 */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#0B3B70] text-white flex items-center justify-center font-bold text-xs tracking-tight tabular-nums shrink-0">
                    01
                  </div>
                  <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider">
                    Publica gratis
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <strong className="font-bold text-slate-900">Crea tu cuenta</strong>, publica tus vacantes operativas y llega a personal de seguridad en todo el país.
                </p>
              </div>
            </div>

            {/* PASO 02 */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#0B3B70] text-white flex items-center justify-center font-bold text-xs tracking-tight tabular-nums shrink-0">
                    02
                  </div>
                  <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider">
                    Selecciona
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <strong className="font-bold text-slate-900">Accede a perfiles</strong> y filtra según curso SuperVigilancia vigente, libreta militar y moto.
                </p>
              </div>
            </div>

            {/* PASO 03 */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#0B3B70] text-white flex items-center justify-center font-bold text-xs tracking-tight tabular-nums shrink-0">
                    03
                  </div>
                  <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider">
                    Encuentra al mejor perfil
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <strong className="font-bold text-slate-900">Contacta al candidato</strong> verificado y solicita poligrafía o visita domiciliaria en 1 clic.
                </p>
              </div>
            </div>
          </div>

          {/* CTA Grande para Empresas */}
          <div className="pt-2">
            <Link
              href="/empresa/vacantes/nueva"
              className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white font-bold px-8 py-3.5 text-xs sm:text-sm inline-flex items-center gap-2 shadow-md transition-all active:scale-[0.98]"
            >
              <span>Publicar Ofertas Ahora</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* BLOQUE 2B: VITRINA DE ESTUDIOS DE CONFIABILIDAD Y POLIGRAFÍA              */}
      {/* ========================================================================= */}
      <section className="py-12 sm:py-16 bg-white border-y border-slate-200 w-full">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-3 py-1 rounded-md">
              <ShieldCheck className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
              <span>Respaldo Pericial Corporativo</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B3B70] tracking-tight leading-tight">
              Estudios de Confiabilidad y Poligrafía para Empresas de Seguridad
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Reduce riesgos de contratación y blinda tus puestos operativos y administrativos con evaluaciones periciales solicitadas directamente desde la plataforma, con trazabilidad de citas e informe PDF cifrado.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-slate-50/70 rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center">
                  <Activity className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  Poligrafía Pre-empleo y Rutina
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Evaluación psico-fisiológica de confiabilidad para personal operativo y administrativo en procesos de ingreso, control periódico o puestos críticos.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#0B3B70] pt-3 border-t border-slate-200/80">
                Operativo y administrativo
              </span>
            </div>

            <div className="bg-slate-50/70 rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center">
                  <Home className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  Visita Domiciliaria Verificada
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Verificación presencial del entorno familiar, económico y habitacional del aspirante con registro fotográfico y validación de arraigo.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#0B3B70] pt-3 border-t border-slate-200/80">
                Registro fotográfico incluido
              </span>
            </div>

            <div className="bg-slate-50/70 rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center">
                  <FileCheck2 className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
                </div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  Estudio de Antecedentes y Documentación
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Validación de identidad, referencias laborales y personales, y auditoría de soportes vigentes ante SuperVigilancia y SIMETRIC.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#0B3B70] pt-3 border-t border-slate-200/80">
                Validación SuperVigilancia / SIMETRIC
              </span>
            </div>

            <div className="bg-white rounded-xl border-2 border-[#0B3B70] p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#0B3B70] text-white flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-white" strokeWidth={1.75} />
                </div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  Combo Integral de Confiabilidad
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Integra antecedentes, visita domiciliaria y poligrafía con trazabilidad en tiempo real y entrega de informe PDF cifrado desde el panel de empresa.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 pt-3 border-t border-slate-200/80">
                <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                <span>Informe PDF cifrado en panel B2B</span>
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
            <Link
              href="/precios-empresas"
              className="rounded-lg bg-[#0B3B70] hover:bg-[#082B54] text-white font-semibold px-6 py-3 text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <span>Ver Planes Corporativos</span>
              <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </Link>
            <Link
              href="/empresa/estudios"
              className="rounded-lg bg-white hover:bg-slate-50 text-[#0B3B70] border border-slate-300 hover:border-[#0B3B70] font-semibold px-6 py-3 text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
              <span>Solicitar desde Panel Empresa</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* BLOQUE 3: BANNER CON ETIQUETA AMARILLA "NUEVO" + 4 TARJETAS VERTICALES    */}
      {/* ========================================================================= */}
      <section className="py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-10">
        {/* Banner Superior con Etiqueta Amarilla "Nuevo" */}
        <div className="bg-white border border-[#E1E4E9] rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FFE066]/30 border border-[#FFE066] flex items-center justify-center shrink-0 text-[#0B3B70]">
              <GraduationCap className="w-6 h-6 text-[#0B3B70]" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-[#FFD15C] text-slate-900 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                  Nuevo
                </span>
                <h3 className="text-base sm:text-lg font-bold text-[#0B3B70]">
                  Potencia tu desarrollo profesional y vigencia operativa
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                Renueva tu curso de Vigilancia, Escolta o CCTV con las Academias Aliadas acreditadas ante la SuperVigilancia y obtén descuentos especiales por convenio.
              </p>
            </div>
          </div>

          <Link
            href="/guarda/academias"
            className="rounded-full border-2 border-[#0B3B70] text-[#0B3B70] hover:bg-[#0B3B70] hover:text-white px-6 py-2.5 text-xs sm:text-sm font-bold transition-all shrink-0 whitespace-nowrap shadow-sm"
          >
            FuerzaVerificada te ayuda
          </Link>
        </div>

        {/* Sección "Si buscas trabajo ¡FuerzaVerificada es tu mejor aliado!" */}
        <div className="text-center space-y-2 pt-4">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B3B70] tracking-tight">
            Si buscas trabajo ¡FuerzaVerificada es tu mejor aliado!
          </h2>
          <p className="text-xs sm:text-sm text-[#627384] max-w-xl mx-auto">
            Herramientas creadas específicamente para el personal operativo de vigilancia y seguridad privada en Colombia.
          </p>
        </div>

        {/* Cuadrícula de 4 Tarjetas Verticales (3 en #EAF3FA + 1 en #0B3B70) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Tarjeta 1: Registro Gratuito */}
          <div className="bg-[#EAF3FA] rounded-3xl p-7 text-center space-y-4 hover:shadow-md transition-all border border-[#D5E6F5]/60 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white text-[#0B3B70] flex items-center justify-center mx-auto shadow-sm border border-slate-100">
                <FileText className="w-6 h-6 text-[#0B3B70]" strokeWidth={1.75} />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Registro gratuito
              </h3>
              <p className="text-xs text-[#627384] leading-relaxed">
                Crea tu Hoja de Vida estructurada en minutos sin costos ni intermediarios. Tu perfil queda listo para postularte en 1 clic.
              </p>
            </div>
            <Link
              href="/login"
              className="rounded-full bg-white hover:bg-slate-50 text-[#0B3B70] font-bold text-xs py-2 px-4 shadow-sm border border-slate-200 transition-colors inline-block"
            >
              Comenzar gratis
            </Link>
          </div>

          {/* Tarjeta 2: Vacantes Diarias */}
          <div className="bg-[#EAF3FA] rounded-3xl p-7 text-center space-y-4 hover:shadow-md transition-all border border-[#D5E6F5]/60 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white text-[#0B3B70] flex items-center justify-center mx-auto shadow-sm border border-slate-100">
                <Briefcase className="w-6 h-6 text-[#0B3B70]" strokeWidth={1.75} />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Vacantes diarias
              </h3>
              <p className="text-xs text-[#627384] leading-relaxed">
                Convocatorias directas con empresas legalmente constituidas y vigiladas por la Superintendencia de Vigilancia.
              </p>
            </div>
            <Link
              href="/vacantes"
              className="rounded-full bg-white hover:bg-slate-50 text-[#0B3B70] font-bold text-xs py-2 px-4 shadow-sm border border-slate-200 transition-colors inline-block"
            >
              Explorar ofertas
            </Link>
          </div>

          {/* Tarjeta 3: Alertas y Seguimiento de CV */}
          <div className="bg-[#EAF3FA] rounded-3xl p-7 text-center space-y-4 hover:shadow-md transition-all border border-[#D5E6F5]/60 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white text-[#0B3B70] flex items-center justify-center mx-auto shadow-sm border border-slate-100">
                <Bell className="w-6 h-6 text-[#0B3B70]" strokeWidth={1.75} />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Alertas y Seguimiento
              </h3>
              <p className="text-xs text-[#627384] leading-relaxed">
                Notificaciones en tiempo real cuando una empresa revisa tu hoja de vida o te cita a entrevista presencial.
              </p>
            </div>
            <Link
              href="/guarda/postulaciones"
              className="rounded-full bg-white hover:bg-slate-50 text-[#0B3B70] font-bold text-xs py-2 px-4 shadow-sm border border-slate-200 transition-colors inline-block"
            >
              Ver mis postulaciones
            </Link>
          </div>

          {/* Tarjeta 4: Acceso rápido desde el celular (App web instalable) */}
          <div className="bg-[#0B3B70] text-white rounded-3xl p-7 text-center space-y-4 hover:shadow-md transition-all border border-[#0B3B70] flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 text-white flex items-center justify-center mx-auto">
                <Smartphone className="w-6 h-6 text-white" strokeWidth={1.75} />
              </div>
              <h3 className="text-base font-bold text-white leading-snug">
                Acceso rápido desde tu celular
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                Agrega FuerzaVerificada a tu pantalla de inicio sin descargar aplicaciones pesadas. Consulta vacantes y postúlate desde cualquier lugar.
              </p>
            </div>

            <Link
              href="/vacantes"
              className="rounded-full bg-white text-[#0B3B70] hover:bg-slate-100 font-bold text-xs py-2 px-4 shadow-sm transition-colors inline-block"
            >
              Postularme ahora
            </Link>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* BLOQUE 4: PESTAÑAS BOLSA DE EMPLEO (LOCALIZACIÓN | CARGOS PROFESIONALES)   */}
      {/* ========================================================================= */}
      <section className="py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="bg-white border border-[#E1E4E9] rounded-3xl p-6 sm:p-10 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E1E4E9]">
            <div>
              <h3 className="text-lg font-bold text-[#0B3B70]">
                Bolsa de empleo según:
              </h3>
              <p className="text-xs text-[#627384]">
                Explora las convocatorias abiertas por departamento o especialidad táctica
              </p>
            </div>

            {/* Pestañas superiores estilo carpeta */}
            <div className="inline-flex p-1 rounded-full bg-[#F2F5F8] border border-[#E1E4E9]">
              <button
                type="button"
                onClick={() => setActiveDirectoryTab("localizacion")}
                className={`rounded-full px-5 py-2 text-xs font-bold transition-all ${
                  activeDirectoryTab === "localizacion"
                    ? "bg-[#0B3B70] text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Localización
              </button>
              <button
                type="button"
                onClick={() => setActiveDirectoryTab("cargos")}
                className={`rounded-full px-5 py-2 text-xs font-bold transition-all ${
                  activeDirectoryTab === "cargos"
                    ? "bg-[#0B3B70] text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Cargos profesionales
              </button>
            </div>
          </div>

          {/* Contenido en 4 Columnas limpias */}
          {activeDirectoryTab === "localizacion" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Columna 1: Bogotá D.C. y Cundinamarca */}
              <div className="space-y-2.5">
                <Link
                  href="/vacantes?location=Bogotá"
                  className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block"
                >
                  Empleos en Bogotá, D.C.
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?location=Bogotá&search=Vigilante" className="block hover:text-[#005DA4] transition-colors">
                    Vigilantes en Bogotá
                  </Link>
                  <Link href="/vacantes?location=Bogotá&search=Escolta" className="block hover:text-[#005DA4] transition-colors">
                    Escoltas en Bogotá
                  </Link>
                  <Link href="/vacantes?location=Bogotá&search=CCTV" className="block hover:text-[#005DA4] transition-colors">
                    Operadores CCTV en Bogotá
                  </Link>
                  <Link href="/vacantes?location=Cundinamarca" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Cundinamarca
                  </Link>
                  <Link href="/vacantes?location=Chía" className="block hover:text-[#005DA4] transition-colors">
                    Seguridad en Chía, Funza y Mosquera
                  </Link>
                </div>
              </div>

              {/* Columna 2: Antioquia */}
              <div className="space-y-2.5">
                <Link
                  href="/vacantes?location=Antioquia"
                  className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block"
                >
                  Empleos en Antioquia
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?location=Medellín" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Medellín
                  </Link>
                  <Link href="/vacantes?location=Itagüí" className="block hover:text-[#005DA4] transition-colors">
                    Vigilantes en Itagüí
                  </Link>
                  <Link href="/vacantes?location=Rionegro" className="block hover:text-[#005DA4] transition-colors">
                    Seguridad en Rionegro
                  </Link>
                  <Link href="/vacantes?location=Envigado" className="block hover:text-[#005DA4] transition-colors">
                    Operadores CCTV en Envigado
                  </Link>
                  <Link href="/vacantes?location=Bello" className="block hover:text-[#005DA4] transition-colors">
                    Vigilantes en Bello
                  </Link>
                </div>
              </div>

              {/* Columna 3: Valle del Cauca */}
              <div className="space-y-2.5">
                <Link
                  href="/vacantes?location=Valle%20del%20Cauca"
                  className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block"
                >
                  Empleos en Valle del Cauca
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?location=Cali" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Cali
                  </Link>
                  <Link href="/vacantes?location=Palmira" className="block hover:text-[#005DA4] transition-colors">
                    Vigilantes en Palmira
                  </Link>
                  <Link href="/vacantes?location=Yumbo" className="block hover:text-[#005DA4] transition-colors">
                    Custodia Industrial en Yumbo
                  </Link>
                  <Link href="/vacantes?location=Jamundí" className="block hover:text-[#005DA4] transition-colors">
                    Seguridad en Jamundí
                  </Link>
                  <Link href="/vacantes?location=Buenaventura" className="block hover:text-[#005DA4] transition-colors">
                    Seguridad Portuaria Buenaventura
                  </Link>
                </div>
              </div>

              {/* Columna 4: Atlántico, Magdalena, Bolívar, Santander, Meta */}
              <div className="space-y-2.5">
                <Link
                  href="/vacantes?location=Atlántico"
                  className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block"
                >
                  Caribe, Santander y Meta
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?location=Barranquilla" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Barranquilla y Soledad
                  </Link>
                  <Link href="/vacantes?location=Cartagena" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Cartagena (Bolívar)
                  </Link>
                  <Link href="/vacantes?location=Santa%20Marta" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Santa Marta (Magdalena)
                  </Link>
                  <Link href="/vacantes?location=Bucaramanga" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Santander (Bucaramanga)
                  </Link>
                  <Link href="/vacantes?location=Villavicencio" className="block hover:text-[#005DA4] transition-colors">
                    Empleos en Meta (Villavicencio)
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Columna 1: Vigilancia Fija y Móvil */}
              <div className="space-y-2.5">
                <Link href="/vacantes?search=Vigilante" className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block">
                  Vigilancia de Seguridad
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?search=Vigilante%20Fijo" className="block hover:text-[#005DA4] transition-colors">
                    Vigilante Fijo 2x2x2
                  </Link>
                  <Link href="/vacantes?search=Vigilante%20Movil" className="block hover:text-[#005DA4] transition-colors">
                    Vigilante Móvil con Arma
                  </Link>
                  <Link href="/vacantes?search=Guarda%20Residencial" className="block hover:text-[#005DA4] transition-colors">
                    Guarda Residencial
                  </Link>
                  <Link href="/vacantes?search=Guarda%20Comercial" className="block hover:text-[#005DA4] transition-colors">
                    Seguridad Comercial y Retail
                  </Link>
                </div>
              </div>

              {/* Columna 2: Escoltas VIP y Motorizados */}
              <div className="space-y-2.5">
                <Link href="/vacantes?search=Escolta" className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block">
                  Protección y Escoltas
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?search=Escolta%20VIP" className="block hover:text-[#005DA4] transition-colors">
                    Escolta VIP Dignatarios
                  </Link>
                  <Link href="/vacantes?search=Escolta%20Motorizado" className="block hover:text-[#005DA4] transition-colors">
                    Escolta Motorizado
                  </Link>
                  <Link href="/vacantes?search=Escolta%20Vehicular" className="block hover:text-[#005DA4] transition-colors">
                    Escolta Conductor Blindado
                  </Link>
                  <Link href="/vacantes?search=Custodia%20Mercancias" className="block hover:text-[#005DA4] transition-colors">
                    Custodia de Mercancías
                  </Link>
                </div>
              </div>

              {/* Columna 3: CCTV y Medios Tecnológicos */}
              <div className="space-y-2.5">
                <Link href="/vacantes?search=CCTV" className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block">
                  Medios Tecnológicos
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?search=Operador%20CCTV" className="block hover:text-[#005DA4] transition-colors">
                    Operador Centro de Control CCTV
                  </Link>
                  <Link href="/vacantes?search=Central%20Alarmas" className="block hover:text-[#005DA4] transition-colors">
                    Operador Central de Alarmas
                  </Link>
                  <Link href="/vacantes?search=Monitoreo%20GPS" className="block hover:text-[#005DA4] transition-colors">
                    Monitoreo Satelital GPS
                  </Link>
                  <Link href="/vacantes?search=Seguridad%20Electronica" className="block hover:text-[#005DA4] transition-colors">
                    Técnico en Seguridad Electrónica
                  </Link>
                </div>
              </div>

              {/* Columna 4: Supervisión, Caninos y Operaciones */}
              <div className="space-y-2.5">
                <Link href="/vacantes?search=Supervisor" className="text-sm font-bold text-slate-900 hover:text-[#005DA4] block">
                  Supervisión y Operaciones
                </Link>
                <div className="space-y-1.5 font-sans text-sm text-slate-600 pl-3 border-l border-slate-200">
                  <Link href="/vacantes?search=Supervisor%20Zona" className="block hover:text-[#005DA4] transition-colors">
                    Supervisor de Zona
                  </Link>
                  <Link href="/vacantes?search=Manejador%20Canino" className="block hover:text-[#005DA4] transition-colors">
                    Manejador Canino de Seguridad
                  </Link>
                  <Link href="/vacantes?search=Jefe%20Operaciones" className="block hover:text-[#005DA4] transition-colors">
                    Jefe de Operaciones
                  </Link>
                  <Link href="/vacantes?search=Coordinador%20Seguridad" className="block hover:text-[#005DA4] transition-colors">
                    Coordinador de Puestos
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ========================================================================= */}
      {/* BLOQUE 5: CINTILLO NORMATIVO Y FOOTER DE 4 COLUMNAS                       */}
      {/* ========================================================================= */}
      <Footer />
    </div>
  );
}
