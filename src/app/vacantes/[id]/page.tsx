import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  EyeOff,
  GraduationCap,
  MapPin,
  Shield,
  ShieldCheck,
  Star,
  Users,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/public/Navbar";
import { Footer } from "@/components/public/Footer";
import { ShareJobButton } from "@/components/public/ShareJobButton";
import { JobPost, ProfileSegment } from "@/types/database";
import { inferProfileSegment } from "@/lib/utils/roleNormalizer";
import { formatShiftLabel } from "@/lib/utils/shiftNormalizer";

export const revalidate = 300;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://fuerza-verificada.vercel.app"
).replace(/\/+$/, "");

interface PublicCompanyRelation {
  company_name?: string | null;
  city?: string | null;
  is_verified_company?: boolean | null;
  logo_url?: string | null;
}

type PublicJobRecord = JobPost & {
  companies?: PublicCompanyRelation | PublicCompanyRelation[] | null;
};

interface PublicJobPageProps {
  params: {
    id: string;
  };
}

function getSupabasePublicClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    "https://lihghugfobzvglyrnxpp.supabase.co";
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sb_publishable_IKiRr--RHawb7ejqLSnTvQ_Jc2TbbO6";

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false },
  });
}

function normalizeCompanyRelation(
  relation: PublicJobRecord["companies"]
): PublicCompanyRelation | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0] || null;
  return relation;
}

const fetchPublicJobById = cache(
  async (id: string): Promise<{
    job: JobPost;
    company: PublicCompanyRelation | null;
  } | null> => {
    if (!id || !UUID_REGEX.test(id)) {
      return null;
    }

    try {
      const supabase = getSupabasePublicClient();

      const primary = await supabase
        .from("job_posts")
        .select(
          "*, companies(company_name, city, is_verified_company, logo_url)"
        )
        .eq("id", id)
        .eq("is_active", true)
        .maybeSingle();

      if (!primary.error && primary.data) {
        const record = primary.data as PublicJobRecord;
        if (record.is_active === false) return null;
        return {
          job: record,
          company: normalizeCompanyRelation(record.companies),
        };
      }

      const fallbackJob = await supabase
        .from("job_posts")
        .select("*")
        .eq("id", id)
        .eq("is_active", true)
        .maybeSingle();

      if (fallbackJob.error || !fallbackJob.data) {
        return null;
      }

      const job = fallbackJob.data as JobPost;
      if (job.is_active === false) return null;

      let company: PublicCompanyRelation | null = null;
      if (job.company_id && job.hide_company_name !== true) {
        const compRes = await supabase
          .from("companies")
          .select("company_name, city, is_verified_company, logo_url")
          .eq("id", job.company_id)
          .maybeSingle();

        if (!compRes.error && compRes.data) {
          company = compRes.data as PublicCompanyRelation;
        }
      }

      return { job, company };
    } catch {
      return null;
    }
  }
);

function resolveSegment(job: JobPost): ProfileSegment {
  if (
    job.profile_segment === "operativo" ||
    job.profile_segment === "administrativo"
  ) {
    return job.profile_segment;
  }
  return inferProfileSegment(job.role_required);
}

function resolvePublicCompanyView(
  job: JobPost,
  company: PublicCompanyRelation | null
) {
  const isConfidential = job.hide_company_name === true;
  const displayName = isConfidential
    ? job.custom_company_alias?.trim() ||
      "Empresa confidencial del sector seguridad"
    : company?.company_name?.trim() || "Empresa de Seguridad";
  const isVerified = !isConfidential && company?.is_verified_company === true;
  const logoUrl = !isConfidential ? company?.logo_url || null : null;

  return {
    isConfidential,
    displayName,
    isVerified,
    logoUrl,
  };
}

function formatCopSalary(value?: number | null): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return `$${value.toLocaleString("es-CO")} COP`;
}

function formatRelativeDate(dateString?: string | null): string {
  if (!dateString) return "Publicada recientemente";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "Publicada recientemente";

  const diffMs = Date.now() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffHours < 1) return "Publicada hace unos minutos";
  if (diffHours < 24) {
    return `Publicada hace ${diffHours} ${diffHours === 1 ? "hora" : "horas"}`;
  }
  if (diffDays === 1) return "Publicada hace 1 día";
  if (diffDays < 7) return `Publicada hace ${diffDays} días`;
  if (diffDays < 14) return "Publicada hace 1 semana";
  if (diffDays < 30) {
    return `Publicada hace ${Math.floor(diffDays / 7)} semanas`;
  }
  const months = Math.floor(diffDays / 30);
  return `Publicada hace ${months} ${months === 1 ? "mes" : "meses"}`;
}

function resolveSchemaEmploymentType(contractType?: string | null): string {
  const normalized = (contractType || "").toLowerCase();
  if (normalized.includes("prestaci") || normalized.includes("obra")) {
    return "CONTRACTOR";
  }
  if (normalized.includes("medio tiempo") || normalized.includes("parcial")) {
    return "PART_TIME";
  }
  if (normalized.includes("temporal")) {
    return "TEMPORARY";
  }
  return "FULL_TIME";
}

export async function generateMetadata({
  params,
}: PublicJobPageProps): Promise<Metadata> {
  const result = await fetchPublicJobById(params.id);

  if (!result) {
    return {
      title: {
        absolute: "Vacante no disponible | FuerzaVerificada",
      },
      description:
        "Esta oferta laboral ya no se encuentra activa en FuerzaVerificada. Explora otras vacantes vigentes de seguridad privada en Colombia.",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const { job, company } = result;
  const companyView = resolvePublicCompanyView(job, company);
  const segment = resolveSegment(job);
  const formattedSalary = formatCopSalary(job.salary_monthly);
  const shiftLabel = formatShiftLabel(job.shift);
  const segmentLabel =
    segment === "administrativo" ? "Perfil Administrativo" : "Perfil Operativo";

  const fullTitle = `${job.title} en ${job.city} | FuerzaVerificada`;
  const summaryParts = [
    `${companyView.displayName} busca ${job.title} en ${job.city}.`,
    formattedSalary ? `Salario: ${formattedSalary} mensuales.` : null,
    `Jornada: ${shiftLabel}.`,
    `${segmentLabel}. Postulación directa y gratuita en FuerzaVerificada.`,
  ].filter(Boolean);
  const description = summaryParts.join(" ");
  const canonicalPath = `/vacantes/${job.id}`;

  return {
    title: {
      absolute: fullTitle,
    },
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: fullTitle,
      description,
      url: `${SITE_URL}${canonicalPath}`,
      siteName: "FuerzaVerificada",
      locale: "es_CO",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
    },
  };
}

export default async function PublicJobDetailPage({
  params,
}: PublicJobPageProps) {
  const result = await fetchPublicJobById(params.id);

  if (!result) {
    notFound();
  }

  const { job, company } = result;
  const companyView = resolvePublicCompanyView(job, company);
  const segment = resolveSegment(job);
  const requiresSecurityCourse =
    job.requires_active_course === true && segment !== "administrativo";
  const formattedSalary = formatCopSalary(job.salary_monthly);
  const shiftLabel = formatShiftLabel(job.shift);
  const relativeDate = formatRelativeDate(job.created_at);
  const isFlash = job.is_flash === true;
  const isUrgent = job.is_urgent === true || job.is_urgent_relief === true;
  const isFeatured = job.is_featured === true;
  const skills = Array.isArray(job.required_skills)
    ? job.required_skills.filter(
        (s): s is string => typeof s === "string" && s.trim().length > 0
      )
    : [];
  const languages = Array.isArray(job.required_languages)
    ? job.required_languages.filter(
        (l) => l && typeof l.language === "string" && l.language.trim().length > 0
      )
    : [];

  const locationLine = [
    job.city,
    job.department && job.department !== job.city ? job.department : null,
  ]
    .filter(Boolean)
    .join(", ");

  const zoneDetail = job.postal_code_zone || job.zone_neighborhood || null;

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.description,
    datePosted: job.created_at,
    hiringOrganization: {
      "@type": "Organization",
      name: companyView.displayName,
      ...(companyView.logoUrl ? { logo: companyView.logoUrl } : {}),
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: job.city,
        ...(job.department ? { addressRegion: job.department } : {}),
        addressCountry: "CO",
      },
    },
    employmentType: resolveSchemaEmploymentType(job.contract_type),
    url: `${SITE_URL}/vacantes/${job.id}`,
  };

  if (
    typeof job.salary_monthly === "number" &&
    Number.isFinite(job.salary_monthly) &&
    job.salary_monthly > 0
  ) {
    jsonLd.baseSalary = {
      "@type": "MonetaryAmount",
      currency: "COP",
      value: {
        "@type": "QuantitativeValue",
        value: job.salary_monthly,
        unitText: "MONTH",
      },
    };
  }

  const sanitizedJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <div className="min-h-screen flex flex-col bg-[#F2F5F8] text-slate-900 font-sans antialiased">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: sanitizedJsonLd }}
      />

      <Navbar />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Breadcrumb sobrio */}
        <nav
          aria-label="Ruta de navegación"
          className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500 mb-5"
        >
          <Link
            href="/"
            className="hover:text-[#0B3B70] font-medium transition-colors"
          >
            Inicio
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
          <Link
            href="/guarda/vacantes"
            className="hover:text-[#0B3B70] font-medium transition-colors"
          >
            Vacantes
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
          <span className="text-slate-800 font-semibold truncate max-w-[240px] sm:max-w-md">
            {job.title}
          </span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Columna principal (contenido de la vacante) */}
          <article className="lg:col-span-8 space-y-5">
            {/* Tarjeta cabecera */}
            <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
              {/* Badges reales */}
              <div className="flex flex-wrap items-center gap-2">
                {isFlash && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-[#EAF3FA] text-[#005DA4] border border-[#D5E6F5] px-2.5 py-0.5 rounded-md">
                    <Zap className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                    <span>Publicación Flash</span>
                  </span>
                )}
                {isUrgent && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-0.5 rounded-md">
                    <AlertCircle className="w-3.5 h-3.5 text-orange-600 shrink-0" strokeWidth={1.75} />
                    <span>Urgente</span>
                  </span>
                )}
                {isFeatured && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-md">
                    <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                    <span>Destacada</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-md">
                  <Briefcase className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>
                    {segment === "administrativo"
                      ? "Perfil Administrativo"
                      : "Perfil Operativo"}
                  </span>
                </span>
              </div>

              {/* Título + Empresa */}
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
                    {job.title}
                  </h1>
                  {job.title_complement && (
                    <p className="text-sm font-medium text-slate-600">
                      {job.title_complement}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-sm font-bold text-[#005DA4]">
                      {companyView.displayName}
                    </span>

                    {companyView.isVerified && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2.5 py-0.5 rounded-md">
                        <BadgeCheck className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                        <span>Empresa verificada</span>
                      </span>
                    )}

                    {companyView.isConfidential && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-md">
                        <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
                        <span>Vacante confidencial</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Monograma o logo corporativo (nunca visible en confidenciales) */}
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#EAF3FA] border border-[#D5E6F5] text-[#0B3B70] flex items-center justify-center font-extrabold text-base shrink-0 overflow-hidden">
                  {companyView.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={companyView.logoUrl}
                      alt={companyView.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : companyView.isConfidential ? (
                    <Shield className="w-6 h-6 text-[#0B3B70]" strokeWidth={1.75} />
                  ) : (
                    companyView.displayName.slice(0, 2).toUpperCase()
                  )}
                </div>
              </div>

              {/* Resumen clave (ciudad, salario, turno, fecha) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100 text-xs sm:text-sm">
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <MapPin className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-slate-500 block">
                      Ubicación
                    </span>
                    <span className="font-semibold text-slate-900 block">
                      {locationLine}
                      {zoneDetail ? ` · ${zoneDetail}` : ""}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <Banknote className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-slate-500 block">
                      Salario mensual
                    </span>
                    <span className="font-mono font-bold text-[#0B3B70] tabular-nums block">
                      {formattedSalary || "A convenir según perfil"}
                    </span>
                    {job.includes_surcharges && (
                      <span className="text-[11px] text-emerald-700 font-medium block mt-0.5">
                        + Recargos de ley y prestaciones sociales
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <Clock className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-slate-500 block">
                      Jornada / Turno
                    </span>
                    <span className="font-semibold text-slate-900 block">
                      {shiftLabel}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <Building2 className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-slate-500 block">
                      Modalidad y publicación
                    </span>
                    <span className="font-semibold text-slate-900 block">
                      {job.work_modality || "Presencial"} · {relativeDate}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Descripción completa */}
            <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Descripción de la vacante
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {job.description}
              </p>
            </section>

            {/* Requisitos del puesto */}
            <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Requisitos del puesto
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="text-slate-600">Curso de Seguridad:</span>
                  <strong className="text-slate-900 font-bold text-right">
                    {requiresSecurityCourse
                      ? "Vigente SuperVigilancia"
                      : "No requiere curso SuperVigilancia"}
                  </strong>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="text-slate-600">Experiencia mínima:</span>
                  <strong className="text-slate-900 font-bold text-right">
                    {job.min_experience_years === 0
                      ? "Sin experiencia"
                      : `${job.min_experience_years || 1} ${
                          (job.min_experience_years || 1) === 1 ? "año" : "años"
                        }`}
                  </strong>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="text-slate-600">Libreta militar:</span>
                  <strong className="text-slate-900 font-bold text-right">
                    {job.requires_military_booklet ? "Requerida" : "Opcional"}
                  </strong>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="text-slate-600">Moto propia:</span>
                  <strong className="text-slate-900 font-bold text-right">
                    {job.requires_motorcycle
                      ? `Sí (${job.min_motorcycle_cc || 150}cc mínimo)`
                      : "No requerida"}
                  </strong>
                </div>

                {job.min_education_level && (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 sm:col-span-2">
                    <span className="text-slate-600 inline-flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
                      <span>Estudios mínimos:</span>
                    </span>
                    <strong className="text-slate-900 font-bold text-right">
                      {job.min_education_level}
                    </strong>
                  </div>
                )}

                {job.requires_license && (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 sm:col-span-2">
                    <span className="text-slate-600">Licencia de conducción:</span>
                    <strong className="text-slate-900 font-bold text-right">
                      {job.license_class_required
                        ? `Categoría ${job.license_class_required}`
                        : "Vigente requerida"}
                    </strong>
                  </div>
                )}
              </div>

              {skills.length > 0 && (
                <div className="pt-2 space-y-2">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Destrezas y conocimientos solicitados
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {skills.map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {languages.length > 0 && (
                <div className="pt-2 space-y-2">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Idiomas requeridos
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {languages.map((lang) => (
                      <span
                        key={`${lang.language}-${lang.level}`}
                        className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200"
                      >
                        {lang.language} ({lang.level})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Condiciones y beneficios */}
            <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Condiciones laborales y beneficios
              </h2>

              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>
                    <strong className="font-semibold text-slate-900">
                      Tipo de contrato:{" "}
                    </strong>
                    {job.contract_type ||
                      "Contrato laboral formal con todas las prestaciones de ley"}
                  </span>
                </li>
                {job.includes_surcharges && (
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>
                      Incluye pago de recargos nocturnos, dominicales, festivos y
                      prestaciones sociales vigentes.
                    </span>
                  </li>
                )}
                {typeof job.vacancies_count === "number" &&
                  job.vacancies_count > 0 && (
                    <li className="flex items-start gap-2.5">
                      <Users className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                      <span>
                        <strong className="font-semibold text-slate-900">
                          Plazas disponibles:{" "}
                        </strong>
                        {job.vacancies_count}{" "}
                        {job.vacancies_count === 1 ? "vacante" : "vacantes"}
                      </span>
                    </li>
                  )}
                {job.interview_address && !companyView.isConfidential && (
                  <li className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>
                      <strong className="font-semibold text-slate-900">
                        Sede de entrevistas:{" "}
                      </strong>
                      {job.interview_address}
                    </span>
                  </li>
                )}
              </ul>
            </section>
          </article>

          {/* Columna lateral de acción */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#005DA4]">
                  Postulación directa
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Aplica en un clic con tu Hoja de Vida verificada y recibe
                  seguimiento en tiempo real del proceso.
                </p>
              </div>

              <Link
                href={`/guarda/vacantes?jobId=${job.id}`}
                className="w-full min-h-[44px] rounded-lg bg-[#0B3B70] hover:bg-[#082B54] text-white text-sm font-bold px-5 py-3 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <span>Postularme a esta vacante</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              </Link>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Compartir esta oferta laboral
                </span>
                <ShareJobButton
                  jobId={job.id}
                  jobTitle={job.title}
                  city={job.city}
                />
              </div>

              {/* Bloque sobrio Garantía Cero Cobros */}
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>Garantía Cero Cobros · FuerzaVerificada</span>
                </div>
                <p className="text-xs text-emerald-900/90 leading-relaxed">
                  Postularte es 100% gratuito. Ninguna empresa de seguridad puede
                  cobrarte por entrevistas, exámenes ni vinculación laboral. Tus
                  datos están protegidos bajo la Ley 1581.
                </p>
              </div>
            </div>

            <Link
              href="/guarda/vacantes"
              className="w-full min-h-[40px] rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 hover:text-[#0B3B70] text-xs font-semibold px-4 py-2.5 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>Explorar más vacantes activas</span>
            </Link>
          </aside>
        </div>
      </main>

      <Footer />
    </div>
  );
}
