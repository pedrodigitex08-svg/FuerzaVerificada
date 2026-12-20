"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Minus,
  MessageCircle,
  ArrowRight,
  Lock,
  CheckCircle,
  Briefcase,
  Zap,
  Filter,
  Users,
  Clock,
  Award,
  ShieldCheck,
  FileText,
} from "lucide-react";
import { Navbar } from "@/components/public/Navbar";
import { Footer } from "@/components/public/Footer";
import {
  DEFAULT_WHATSAPP_SALES_NUMBER,
  fetchOfficialWhatsAppSalesNumber,
  generatePackageRechargeLink,
  getStoredWhatsAppSalesNumber,
} from "@/lib/utils/whatsappTemplates";
import {
  DEFAULT_PLANS,
  getStoredPlans,
  fetchSubscriptionPlans,
  normalizeFeatures,
} from "@/lib/utils/subscriptionPlans";
import { SubscriptionPlan } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/lib/supabase/useAuth";

const B2B_BENEFITS = [
  {
    icon: Zap,
    title: "Publicación con Plantillas en 1 Clic",
    description:
      "Crea convocatorias en segundos utilizando plantillas precargadas con turnos y salarios normativos para Vigilante Fijo, Escolta VIP, Supervisor Motorizado y Operador CCTV.",
  },
  {
    icon: Filter,
    title: "Filtro Estricto SuperVigilancia (Killer Checks)",
    description:
      "Filtra automáticamente aspirantes que no cumplan con el curso vigente de la SuperVigilancia, libreta militar de primera clase o cilindraje mínimo de motocicleta.",
  },
  {
    icon: Users,
    title: "Gestión de Candidatos (ATS)",
    description:
      "Gestiona todo el embudo de contratación en 4 etapas ('Postulado', 'Preseleccionado', 'En Estudio', 'Contratado'), con marca automática de 'CV Visto' y citación por WhatsApp.",
  },
  {
    icon: Clock,
    title: "Radar de Relevos Urgentes 24/7",
    description:
      "Accede en tiempo real a guardas y vigilantes acreditados con disponibilidad inmediata para cubrir turnos caídos, incapacidades o refuerzos de última hora en tu ciudad.",
  },
  {
    icon: Lock,
    title: "Poligrafía y Visitas Domiciliarias",
    description:
      "Solicita estudios periciales de seguridad y pruebas de polígrafo pre-empleo con un solo clic directamente desde el perfil del candidato, con dictamen oficial en 24h.",
  },
  {
    icon: Award,
    title: "Directorio de Empresas Verificadas",
    description:
      "Tu empresa obtiene la insignia oficial de Empresa Verificada con validación de NIT y licencia de la Superintendencia de Vigilancia, atrayendo al mejor talento calificado.",
  },
];

export default function PricingPage() {
  const router = useRouter();
  const { role, isAuthenticated, isLoading: authLoading } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [salesPhone, setSalesPhone] = useState(DEFAULT_WHATSAPP_SALES_NUMBER);

  useEffect(() => {
    if (!authLoading && role === "candidate") {
      router.replace("/guarda/vacantes");
    }
  }, [authLoading, role, router]);

  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      const cachedPlans = getStoredPlans();
      if (isMounted && cachedPlans.length > 0) {
        setPlans(cachedPlans);
      }

      const cachedPhone = getStoredWhatsAppSalesNumber();
      if (isMounted && cachedPhone) {
        setSalesPhone(cachedPhone);
      }

      const supabase = createClient();

      const [officialPhone, remotePlans] = await Promise.all([
        fetchOfficialWhatsAppSalesNumber(supabase),
        fetchSubscriptionPlans(supabase),
      ]);

      if (isMounted && officialPhone) {
        setSalesPhone(officialPhone);
      }

      if (isMounted && remotePlans && remotePlans.length > 0) {
        setPlans(remotePlans);
      }
    }

    loadData();

    return () => {
      isMounted = false;
    };
  }, []);

  const publishTarget =
    isAuthenticated && role === "company"
      ? "/empresa/vacantes/nueva"
      : "/login?role=company";

  const directSalesUrl = `https://wa.me/${salesPhone}?text=${encodeURIComponent(
    "Hola, represento a una empresa de seguridad y deseo recibir información comercial sobre los planes de FuerzaVerificada."
  )}`;

  const studiesQuoteUrl = `https://wa.me/${salesPhone}?text=${encodeURIComponent(
    "Hola, represento a una empresa de seguridad y deseo cotizar modalidades de Estudios de Confiabilidad (Antecedentes, Visita Domiciliaria, Poligrafía o Combo Integral) en FuerzaVerificada."
  )}`;

  const studyModalities = [
    {
      name: "Estudio de Antecedentes",
      recommendedFor:
        "Personal Operativo (guardas, supervisores, CCTV) y Personal Administrativo de ingreso.",
      checks: {
        identityAndDocs: true,
        referencesAndSuper: true,
        homeVisit: false,
        polygraph: false,
        realTimeTrackingAndPdf: true,
      },
    },
    {
      name: "Visita Domiciliaria",
      recommendedFor:
        "Personal Operativo en puestos residenciales, comerciales, escoltas y personal administrativo.",
      checks: {
        identityAndDocs: true,
        referencesAndSuper: true,
        homeVisit: true,
        polygraph: false,
        realTimeTrackingAndPdf: true,
      },
    },
    {
      name: "Poligrafía Pre-empleo",
      recommendedFor:
        "Escoltas, operadores de medios tecnológicos, supervisores y cargos administrativos con manejo de información o valores.",
      checks: {
        identityAndDocs: true,
        referencesAndSuper: false,
        homeVisit: false,
        polygraph: true,
        realTimeTrackingAndPdf: true,
      },
    },
    {
      name: "Combo Integral",
      recommendedFor:
        "Cargos críticos operativos (escoltas VIP, jefes de puesto, manejo de armas) y administrativos con acceso a información sensible o valores.",
      checks: {
        identityAndDocs: true,
        referencesAndSuper: true,
        homeVisit: true,
        polygraph: true,
        realTimeTrackingAndPdf: true,
      },
    },
  ];

  const comparisonRows: Array<{
    key: keyof (typeof studyModalities)[number]["checks"];
    label: string;
    detail: string;
  }> = [
    {
      key: "identityAndDocs",
      label: "Validación de identidad y antecedentes",
      detail: "Cédula, bases judiciales, disciplinarias y listas restrictivas",
    },
    {
      key: "referencesAndSuper",
      label: "Referencias y soportes SuperVigilancia / SIMETRIC",
      detail: "Verificación de referencias laborales y vigencia de acreditaciones",
    },
    {
      key: "homeVisit",
      label: "Visita domiciliaria con registro fotográfico",
      detail: "Entorno familiar, económico, habitacional y arraigo residencial",
    },
    {
      key: "polygraph",
      label: "Prueba de poligrafía pre-empleo / rutina",
      detail: "Evaluación psico-fisiológica de confiabilidad por perito certificado",
    },
    {
      key: "realTimeTrackingAndPdf",
      label: "Trazabilidad en tiempo real + informe PDF cifrado",
      detail: "Seguimiento de cita, dictamen ejecutivo y descarga segura en panel B2B",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F2F5F8] text-slate-900 font-sans antialiased">
      <Navbar />

      {/* ========================================================================= */}
      {/* HERO COMERCIAL CORPORATIVO B2B                                            */}
      {/* ========================================================================= */}
      <section className="bg-gradient-to-b from-[#0B3B70] via-[#092E57] to-[#072140] text-white pt-16 pb-20 px-4 sm:px-6 lg:px-8 text-center relative overflow-hidden">
        {/* Patrón de fondo sutil */}
        <div className="absolute inset-0 bg-[radial-gradient(#005DA4_1px,transparent_1px)] [background-size:24px_24px] opacity-20 pointer-events-none" />

        <div className="max-w-4xl mx-auto space-y-6 relative z-10">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight leading-tight">
            Atrae el Mejor Talento de Vigilancia y{" "}
            <span className="text-[#FFE066]">Blinda tu Operación en 1 Clic</span>
          </h1>

          <p className="text-sm sm:text-base md:text-lg text-slate-200 max-w-2xl mx-auto leading-relaxed font-normal">
            La solución definitiva para departamentos de selección de empresas de seguridad. Publica vacantes tácticas, filtra candidatos con cursos SuperVigilancia al día, cubre relevos urgentes 24/7 y radica pruebas de poligrafía desde tu panel ATS.
          </p>

          {/* BOTÓN PRINCIPAL DESTACADO "PUBLICA TU OFERTA" */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href={publishTarget}
              className="rounded-full bg-[#005DA4] hover:bg-[#004A85] text-white font-bold text-sm px-8 py-4 shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2 w-full sm:w-auto active:scale-[0.98] border border-sky-400/30"
            >
              <Briefcase className="w-4 h-4" />
              <span>Publica tu oferta</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href={directSalesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-sm px-6 py-4 shadow-sm transition-colors flex items-center justify-center gap-2 w-full sm:w-auto border border-white/20"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              <span>Hablar con Asesor Comercial</span>
            </a>
          </div>

          {/* Micro credenciales de autoridad */}
          <div className="pt-6 flex flex-wrap items-center justify-center gap-6 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <span>Cero intermediación a guardas</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <span>Validación de Cursos y Credencial</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <span>Dictamen Pericial en 24h</span>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 6 PILARES DE VALOR PARA EMPRESAS                                          */}
      {/* ========================================================================= */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              ¿Por qué las mejores empresas de vigilancia contratan en FuerzaVerificada?
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Diseñamos cada módulo respondiendo a los desafíos reales del reclutamiento de seguridad privada: deserción, falsificación documental y turnos caídos.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {B2B_BENEFITS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200 bg-[#F2F5F8]/40 hover:bg-white hover:border-[#005DA4] p-6 transition-all duration-200 shadow-sm hover:shadow-md flex flex-col justify-between group"
                >
                  <div className="space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#0B3B70] text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                      <Icon className="w-6 h-6 text-white" strokeWidth={2} />
                    </div>

                    <h3 className="text-base font-bold text-slate-900 tracking-tight leading-snug">
                      {item.title}
                    </h3>

                    <p className="text-xs text-slate-600 leading-relaxed font-normal">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Banner central de llamada a la acción intermedia */}
          <div className="mt-12 p-6 sm:p-8 rounded-3xl bg-[#0B3B70] text-white flex flex-col sm:flex-row items-center justify-between gap-6 shadow-md">
            <div className="space-y-1.5 text-center sm:text-left">
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                ¿Tienes una vacante urgente de Vigilante, Escolta o CCTV?
              </h3>
              <p className="text-xs sm:text-sm text-slate-200">
                Regístrate como empresa y publica tu primera oferta en menos de 2 minutos.
              </p>
            </div>
            <Link
              href={publishTarget}
              className="rounded-full bg-white hover:bg-slate-100 text-[#0B3B70] font-bold text-xs sm:text-sm px-7 py-3.5 shadow-sm transition-colors shrink-0 inline-flex items-center gap-2"
            >
              <span>Publica tu oferta ahora</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </Link>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* SECCIÓN DE PLANES Y TARIFAS DE CONTRATACIÓN CON POLIGRAFÍA                */}
      {/* ========================================================================= */}
      <section className="py-16 bg-[#F2F5F8] flex-1">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Planes Comerciales y Recargas de Estudios
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Elige el paquete que mejor se adapte a tu volumen de contratación. Solicita estudios periciales en cualquier momento con descuento por volumen.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6 pt-3 items-stretch">
            {plans
              .filter((plan) => plan.is_active)
              .map((plan) => {
                const featuresList = normalizeFeatures(plan.features);
                const isHighlight =
                  plan.badge === "Más Vendido" ||
                  plan.badge === "Más Elegido por Empresas" ||
                  plan.badge === "Recomendado" ||
                  plan.credits === 5;

                const whatsappUrl = generatePackageRechargeLink({
                  companyName: "Empresa de Seguridad Interesada",
                  packageType: `${plan.name} ($${plan.price.toLocaleString("es-CO")} COP)`,
                  supportPhone: salesPhone,
                });

                  const quotaRows = [
                    {
                      label: "Estudios de Seguridad / Poligrafía",
                      value: Number(plan.credits ?? 0),
                      unit: (v: number) => (v === 1 ? "estudio" : "estudios"),
                    },
                    {
                      label: "Vacantes Estándar",
                      value: Number(plan.job_posts_credits ?? 0),
                      unit: (v: number) => (v === 1 ? "vacante" : "vacantes"),
                    },
                    {
                      label: "Ofertas Destacadas",
                      value: Number(plan.featured_credits ?? 0),
                      unit: (v: number) => (v === 1 ? "crédito" : "créditos"),
                    },
                    {
                      label: "Se Precisa Urgente",
                      value: Number(plan.urgent_credits ?? 0),
                      unit: (v: number) => (v === 1 ? "crédito" : "créditos"),
                    },
                    {
                      label: "Publicación Flash",
                      value: Number(plan.flash_credits ?? 0),
                      unit: (v: number) => (v === 1 ? "crédito" : "créditos"),
                    },
                    {
                      label: "Vacantes Confidenciales",
                      value: Number(plan.confidential_credits ?? 0),
                      unit: (v: number) => (v === 1 ? "crédito" : "créditos"),
                    },
                    {
                      label: "Vigencia del Plan",
                      value: Number(plan.duration_days ?? 0),
                      unit: (v: number) => (v === 1 ? "día" : "días"),
                    },
                  ].filter((item) => item.value > 0);

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl bg-white p-7 flex flex-col justify-between relative transition-all duration-200 ${
                        isHighlight
                          ? "border-2 border-[#0B3B70] shadow-md ring-2 ring-[#0B3B70]/10"
                          : "border border-slate-200 shadow-sm hover:border-[#005DA4]"
                      }`}
                    >
                      {plan.badge && (
                        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3.5 py-1 bg-[#0B3B70] text-white text-[11px] font-bold rounded-full uppercase tracking-wider shadow-sm whitespace-nowrap">
                          {plan.badge}
                        </div>
                      )}

                      <div className="space-y-5">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#005DA4]">
                            {plan.credits === 0
                              ? "Plan Inicial"
                              : plan.credits >= 15
                              ? "Gran Volumen / Corporativo"
                              : "Paquete Operativo Recomendado"}
                          </span>
                          <h3 className="text-xl font-bold tracking-tight text-slate-900 mt-1">{plan.name}</h3>
                          {plan.description && (
                            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                              {plan.description}
                            </p>
                          )}
                        </div>

                        <div className="pt-1">
                          <div className="flex items-baseline gap-1">
                            <span className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums font-mono">
                              ${plan.price.toLocaleString("es-CO")}
                            </span>
                            <span className="text-xs text-slate-500 font-medium">
                              COP {plan.credits === 0 ? "/ mes" : "/ paquete"}
                            </span>
                          </div>
                          {plan.credits > 0 ? (
                            <span className="inline-block mt-2 text-[11px] text-emerald-800 font-semibold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full tabular-nums">
                              ${Math.round(plan.price / plan.credits).toLocaleString("es-CO")} COP por candidato blindado ({plan.credits} créditos)
                            </span>
                          ) : (
                            <span className="inline-block mt-2 text-[11px] text-slate-500 font-medium">Acceso gratuito para empresas</span>
                          )}
                        </div>

                        {quotaRows.length > 0 && (
                          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                              Cuotas incluidas
                            </span>
                            <div className="divide-y divide-slate-200/70">
                              {quotaRows.map((row) => (
                                <div
                                  key={row.label}
                                  className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="text-slate-600">{row.label}</span>
                                  <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                                    {row.value} {row.unit(row.value)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="border-t border-slate-100 pt-5 space-y-2.5 text-xs text-slate-800">
                          {featuresList.map((feat, idx) => {
                            const isExcluded = feat.startsWith("Sin ");
                            return (
                              <div
                                key={idx}
                                className={`flex items-center gap-2.5 ${
                                  isExcluded ? "text-slate-400" : ""
                                }`}
                              >
                                {isExcluded ? (
                                  <span className="w-4 h-4 flex items-center justify-center text-xs font-semibold shrink-0">
                                    -
                                  </span>
                                ) : (
                                  <Check
                                    className="w-4 h-4 text-emerald-600 shrink-0"
                                    strokeWidth={1.75}
                                  />
                                )}
                                <span className="font-medium">{feat}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-7">
                        {plan.price === 0 ? (
                          <Link
                            href={publishTarget}
                            className="w-full h-11 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold flex items-center justify-center transition-colors shadow-sm"
                          >
                            Publica tu oferta
                          </Link>
                        ) : (
                          <a
                            href={whatsappUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full h-11 bg-[#0B3B70] hover:bg-[#082B54] text-white rounded-full px-4 text-xs font-semibold transition-all duration-200 flex items-center justify-center gap-2 shadow-sm text-center"
                          >
                            <MessageCircle className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
                            <span>Adquirir Paquete por WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
              })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* MATRIZ COMPARATIVA DE MODALIDADES DE ESTUDIOS DE CONFIABILIDAD            */}
      {/* ========================================================================= */}
      <section className="py-16 bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-3xl space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-3 py-1 rounded-md">
                <ShieldCheck className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                <span>Estudios de Confiabilidad B2B</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Modalidades de Estudios de Confiabilidad
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Compara el alcance de cada modalidad para blindar tu proceso de selección tanto en cargos operativos como administrativos con manejo de información o valores. Todas las solicitudes se gestionan con tus créditos de plan o bajo cotización corporativa por volumen.
              </p>
            </div>

            <a
              href={studiesQuoteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs sm:text-sm font-semibold px-5 py-3 inline-flex items-center justify-center gap-2 shadow-sm transition-colors shrink-0 self-start lg:self-auto"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.75} />
              <span>Cotizar Estudios por WhatsApp</span>
            </a>
          </div>

          {/* Tabla comparativa corporativa */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="py-4 px-5 text-xs font-bold uppercase tracking-wider text-slate-600 w-[34%]">
                      Alcance y entregables
                    </th>
                    {studyModalities.map((mod) => (
                      <th
                        key={mod.name}
                        className={`py-4 px-4 text-center text-xs font-bold tracking-tight ${
                          mod.name === "Combo Integral"
                            ? "bg-[#EAF3FA]/70 text-[#0B3B70]"
                            : "text-slate-900"
                        }`}
                      >
                        <span className="block">{mod.name}</span>
                        {mod.name === "Combo Integral" && (
                          <span className="inline-block mt-1 text-[10px] font-semibold text-[#005DA4] bg-white border border-[#D5E6F5] px-2 py-0.5 rounded-md">
                            Cobertura total
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-xs">
                  {comparisonRows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-5 align-top">
                        <span className="font-semibold text-slate-900 block">
                          {row.label}
                        </span>
                        <span className="text-[11px] text-slate-500 block mt-0.5">
                          {row.detail}
                        </span>
                      </td>
                      {studyModalities.map((mod) => {
                        const included = mod.checks[row.key];
                        return (
                          <td
                            key={`${row.key}-${mod.name}`}
                            className={`py-3.5 px-4 text-center align-middle ${
                              mod.name === "Combo Integral" ? "bg-[#EAF3FA]/35" : ""
                            }`}
                          >
                            {included ? (
                              <span
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700"
                                aria-label="Incluido"
                              >
                                <Check className="w-4 h-4" strokeWidth={1.75} />
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-slate-100 border border-slate-200 text-slate-400"
                                aria-label="No incluido"
                              >
                                <Minus className="w-4 h-4" strokeWidth={1.75} />
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}

                  {/* Fila de cargos recomendados */}
                  <tr className="bg-slate-50/70">
                    <td className="py-4 px-5 align-top">
                      <span className="font-bold text-slate-900 block">
                        Cargos recomendados
                      </span>
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        Personal Operativo y Personal Administrativo
                      </span>
                    </td>
                    {studyModalities.map((mod) => (
                      <td
                        key={`rec-${mod.name}`}
                        className={`py-4 px-4 align-top text-[11px] leading-relaxed text-slate-700 ${
                          mod.name === "Combo Integral" ? "bg-[#EAF3FA]/45 font-medium text-slate-800" : ""
                        }`}
                      >
                        {mod.recommendedFor}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Bloque entregable incluido + CTA WhatsApp */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 text-[#0B3B70] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-[#005DA4]" strokeWidth={1.75} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  Entregable incluido en todas las modalidades
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                  Cada orden incluye trazabilidad de cita en tiempo real, dictamen ejecutivo del equipo pericial e informe PDF descargable con enlace cifrado directamente en tu panel B2B de FuerzaVerificada.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/empresa/estudios"
                className="rounded-lg bg-white hover:bg-slate-100 text-[#0B3B70] border border-slate-300 text-xs font-semibold px-4 py-2.5 inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <Lock className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
                <span>Ir al Panel de Estudios</span>
              </Link>
              <a
                href={studiesQuoteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs font-semibold px-4 py-2.5 inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
                <span>Consultar con Asesor</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER GLOBAL */}
      <Footer />
    </div>
  );
}
