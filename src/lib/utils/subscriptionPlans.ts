import { SubscriptionPlan } from "@/types/database";
import { createClient } from "@/lib/supabase/client";

export const DEFAULT_PLANS: SubscriptionPlan[] = [
  {
    id: "pack_inicial",
    name: "Cazatalentos Inicial",
    price: 0,
    credits: 0,
    job_posts_credits: 1,
    featured_credits: 0,
    urgent_credits: 0,
    flash_credits: 0,
    confidential_credits: 0,
    duration_days: 30,
    description: "Ideal para evaluar el flujo de candidatos y probar el Semáforo del Curso en 1 vacante puntual.",
    features: [
      "1 vacante activa simultánea",
      "Filtro inteligente de Curso SuperVigilancia",
      "Recepción de hojas de vida con Match %",
      "Sin créditos de Poligrafía incluidos",
      "Sin acceso al Radar de Relevos de Emergencia",
    ],
    badge: "Acceso Gratuito",
    is_active: true,
    sort_order: 1,
  },
  {
    id: "pack_operativo",
    name: "Pack Contratación Segura x5",
    price: 850000,
    credits: 5,
    job_posts_credits: 10,
    featured_credits: 2,
    urgent_credits: 2,
    flash_credits: 1,
    confidential_credits: 1,
    duration_days: 30,
    description: "Para empresas que necesitan cubrir relevos urgentes y blindar ingresos con antecedentes, visita y poligrafía.",
    features: [
      "Vacantes ilimitadas activas en el mes",
      "5 Combos Completos (Antecedentes + Visita + Poligrafía)",
      "Acceso prioritario al Radar de Relevos de Emergencia",
      "Sello Dorado 'Empresa Verificada' en ofertas",
      "Descarga de Informes Confidenciales en PDF",
      "Soporte corporativo vía WhatsApp",
    ],
    badge: "Más Vendido",
    is_active: true,
    sort_order: 2,
  },
  {
    id: "pack_corporativo_vip",
    name: "Pack Operación Blindada x15",
    price: 2250000,
    credits: 15,
    job_posts_credits: 30,
    featured_credits: 6,
    urgent_credits: 6,
    flash_credits: 3,
    confidential_credits: 3,
    duration_days: 30,
    description: "Diseñado para licitaciones, aperturas de nuevos servicios y empresas de vigilancia de escala nacional.",
    features: [
      "Vacantes ilimitadas con máxima prioridad",
      "15 Combos Completos (Antecedentes + Visita + Poligrafía)",
      "Entrega express de dictamen en 24 a 48 horas",
      "Analista de seguridad y poligrafista dedicado",
      "Acceso total ilimitado al Radar de Relevos 24/7",
      "Facturación electrónica corporativa inmediata",
    ],
    badge: "Corporativo VIP",
    is_active: true,
    sort_order: 3,
  },
];

function toNonNegativeInt(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return fallback;
  }
  return Math.max(0, Math.floor(parsed));
}

/**
 * Normalizes a raw subscription plan row so all quota integers are valid (>= 0).
 */
export function normalizeSubscriptionPlan(item: any): SubscriptionPlan {
  const defaultMatch = DEFAULT_PLANS.find((plan) => plan.id === item?.id);

  return {
    id: String(item?.id || ""),
    name: String(item?.name || "Plan Corporativo"),
    price: toNonNegativeInt(item?.price, defaultMatch?.price ?? 0),
    credits: toNonNegativeInt(item?.credits, defaultMatch?.credits ?? 0),
    job_posts_credits: toNonNegativeInt(
      item?.job_posts_credits,
      defaultMatch?.job_posts_credits ?? 0
    ),
    featured_credits: toNonNegativeInt(
      item?.featured_credits,
      defaultMatch?.featured_credits ?? 0
    ),
    urgent_credits: toNonNegativeInt(
      item?.urgent_credits,
      defaultMatch?.urgent_credits ?? 0
    ),
    flash_credits: toNonNegativeInt(
      item?.flash_credits,
      defaultMatch?.flash_credits ?? 0
    ),
    confidential_credits: toNonNegativeInt(
      item?.confidential_credits,
      defaultMatch?.confidential_credits ?? 0
    ),
    duration_days: toNonNegativeInt(
      item?.duration_days,
      defaultMatch?.duration_days ?? 30
    ),
    description: item?.description || "",
    features: normalizeFeatures(item?.features),
    badge: item?.badge || null,
    is_active: item?.is_active ?? true,
    sort_order: toNonNegativeInt(item?.sort_order, defaultMatch?.sort_order ?? 0),
    created_at: item?.created_at,
    updated_at: item?.updated_at,
  };
}

/**
 * Returns cached plans from localStorage or defaults.
 */
export function getStoredPlans(): SubscriptionPlan[] {
  if (typeof window !== "undefined") {
    const cached = localStorage.getItem("fv_subscription_plans");
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item) => normalizeSubscriptionPlan(item));
        }
      } catch {}
    }
  }
  return DEFAULT_PLANS;
}

/**
 * Saves plans list to localStorage cache.
 */
export function setStoredPlans(plans: SubscriptionPlan[]): void {
  if (typeof window !== "undefined") {
    localStorage.setItem("fv_subscription_plans", JSON.stringify(plans));
  }
}

/**
 * Normalizes features from Supabase jsonb/string/array into string[].
 */
export function normalizeFeatures(features: any): string[] {
  if (!features) return [];
  if (Array.isArray(features)) return features.map((f) => String(f));
  if (typeof features === "string") {
    try {
      const parsed = JSON.parse(features);
      if (Array.isArray(parsed)) return parsed.map((f) => String(f));
    } catch {
      return features.split("\n").map((f) => f.trim()).filter(Boolean);
    }
  }
  return [];
}

/**
 * Fetches active subscription plans from Supabase, syncing with local cache.
 */
export async function fetchSubscriptionPlans(supabaseClient?: any): Promise<SubscriptionPlan[]> {
  try {
    const supabase = supabaseClient || createClient();
    const { data, error } = await supabase
      .from("subscription_plans")
      .select("*")
      .order("sort_order", { ascending: true });

    if (!error && data && data.length > 0) {
      const formatted: SubscriptionPlan[] = data.map((item: any) =>
        normalizeSubscriptionPlan(item)
      );

      setStoredPlans(formatted);
      return formatted;
    }
  } catch (err) {
    // fallback gracefully
  }

  return getStoredPlans();
}
