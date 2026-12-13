"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Plus,
  Edit3,
  Check,
  CheckCircle2,
  AlertCircle,
  X,
  ExternalLink,
  Coins,
  Settings,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SubscriptionPlan } from "@/types/database";
import {
  DEFAULT_PLANS,
  getStoredPlans,
  setStoredPlans,
  fetchSubscriptionPlans,
  normalizeFeatures,
} from "@/lib/utils/subscriptionPlans";

export default function AdminPlanesPage() {
  const supabase = createClient();

  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [loading, setLoading] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form State for editing / creating
  const [formId, setFormId] = useState("");
  const [formName, setFormName] = useState("");
  const [formPrice, setFormPrice] = useState(0);
  const [formCredits, setFormCredits] = useState(0);
  const [formJobPostsCredits, setFormJobPostsCredits] = useState(0);
  const [formFeaturedCredits, setFormFeaturedCredits] = useState(0);
  const [formUrgentCredits, setFormUrgentCredits] = useState(0);
  const [formFlashCredits, setFormFlashCredits] = useState(0);
  const [formConfidentialCredits, setFormConfidentialCredits] = useState(0);
  const [formDurationDays, setFormDurationDays] = useState(30);
  const [formDescription, setFormDescription] = useState("");
  const [formBadge, setFormBadge] = useState("");
  const [formFeaturesText, setFormFeaturesText] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);

  // Load plans from Supabase / cache
  useEffect(() => {
    async function load() {
      // 1. Instant local read
      const cached = getStoredPlans();
      setPlans(cached);

      // 2. Remote sync
      const client = createClient();
      const remote = await fetchSubscriptionPlans(client);
      if (remote && remote.length > 0) {
        setPlans(remote);
      }
    }

    load();
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModalOpen, loading]);

  const parseNonNegativeInt = (val: unknown, fallback = 0): number => {
    const parsed = Number(val);
    if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return fallback;
    return Math.max(0, Math.floor(parsed));
  };

  const openEditModal = (plan?: SubscriptionPlan) => {
    setErrorMessage(null);
    if (plan) {
      setEditingPlan(plan);
      setFormId(plan.id);
      setFormName(plan.name);
      setFormPrice(plan.price);
      setFormCredits(plan.credits);
      setFormJobPostsCredits(plan.job_posts_credits ?? 0);
      setFormFeaturedCredits(plan.featured_credits ?? 0);
      setFormUrgentCredits(plan.urgent_credits ?? 0);
      setFormFlashCredits(plan.flash_credits ?? 0);
      setFormConfidentialCredits(plan.confidential_credits ?? 0);
      setFormDurationDays(plan.duration_days ?? 30);
      setFormDescription(plan.description || "");
      setFormBadge(plan.badge || "");
      const feats = normalizeFeatures(plan.features);
      setFormFeaturesText(feats.join("\n"));
      setFormIsActive(plan.is_active);
    } else {
      // New Plan
      setEditingPlan(null);
      const newId = `pack_${Date.now()}`;
      setFormId(newId);
      setFormName("Nuevo Paquete Corporativo");
      setFormPrice(1500000);
      setFormCredits(10);
      setFormJobPostsCredits(15);
      setFormFeaturedCredits(3);
      setFormUrgentCredits(3);
      setFormFlashCredits(1);
      setFormConfidentialCredits(1);
      setFormDurationDays(30);
      setFormDescription("Descripción del nuevo paquete para empresas.");
      setFormBadge("Personalizado");
      setFormFeaturesText(
        "15 vacantes estándar activas\n10 Combos de Verificación completos\nPoligrafía y Visitas incluidas\nSoporte prioritario"
      );
      setFormIsActive(true);
    }
    setIsModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setSavedSuccess(false);

    const parsedFeatures = formFeaturesText
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);

    const updatedPlan: SubscriptionPlan = {
      id: formId,
      name: formName.trim(),
      price: parseNonNegativeInt(formPrice, 0),
      credits: parseNonNegativeInt(formCredits, 0),
      job_posts_credits: parseNonNegativeInt(formJobPostsCredits, 0),
      featured_credits: parseNonNegativeInt(formFeaturedCredits, 0),
      urgent_credits: parseNonNegativeInt(formUrgentCredits, 0),
      flash_credits: parseNonNegativeInt(formFlashCredits, 0),
      confidential_credits: parseNonNegativeInt(formConfidentialCredits, 0),
      duration_days: parseNonNegativeInt(formDurationDays, 30),
      description: formDescription.trim(),
      badge: formBadge.trim() || null,
      features: parsedFeatures,
      is_active: formIsActive,
      sort_order: editingPlan?.sort_order ?? plans.length + 1,
      updated_at: new Date().toISOString(),
    };

    try {
      const { error } = await supabase.from("subscription_plans").upsert({
        id: updatedPlan.id,
        name: updatedPlan.name,
        price: updatedPlan.price,
        credits: updatedPlan.credits,
        job_posts_credits: updatedPlan.job_posts_credits,
        featured_credits: updatedPlan.featured_credits,
        urgent_credits: updatedPlan.urgent_credits,
        flash_credits: updatedPlan.flash_credits,
        confidential_credits: updatedPlan.confidential_credits,
        duration_days: updatedPlan.duration_days,
        description: updatedPlan.description,
        badge: updatedPlan.badge,
        features: updatedPlan.features as any,
        is_active: updatedPlan.is_active,
        sort_order: updatedPlan.sort_order,
        updated_at: updatedPlan.updated_at,
      });

      if (error) {
        setErrorMessage(
          `No se pudo guardar el plan en Supabase: ${error.message || "Error al persistir en base de datos."}`
        );
        return;
      }

      const existingIndex = plans.findIndex((p) => p.id === formId);
      let newPlansList: SubscriptionPlan[];

      if (existingIndex >= 0) {
        newPlansList = [...plans];
        newPlansList[existingIndex] = updatedPlan;
      } else {
        newPlansList = [...plans, updatedPlan];
      }

      setPlans(newPlansList);
      setStoredPlans(newPlansList);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
      setIsModalOpen(false);
    } catch (err: any) {
      setErrorMessage(
        `Error de red al guardar el plan: ${err?.message || "Verifica tu conexión e intenta nuevamente."}`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-md bg-slate-900 flex items-center justify-center text-white shadow-sm">
              <Coins className="w-4 h-4 text-white" strokeWidth={1.75} />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Gestión de Planes y Precios B2B
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Modifica precios, créditos de estudios y beneficios en tiempo real. Los cambios se reflejan inmediatamente en la vista pública de precios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/precios-empresas"
            target="_blank"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-slate-300 bg-white text-xs font-semibold text-[#0B3B70] hover:bg-[#EAF3FA] transition-all shadow-sm active:scale-[0.99]"
          >
            <span>Ver Vista Pública (/precios-empresas)</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#005DA4]" strokeWidth={1.75} />
          </Link>

          <button
            type="button"
            onClick={() => openEditModal()}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-xs font-semibold text-white transition-all shadow-sm active:scale-[0.99]"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>Crear Plan</span>
          </button>
        </div>
      </div>

      {/* TABS NAVIGATION */}
      <div className="flex border-b border-slate-200/80 gap-4">
        <Link
          href="/admin/configuracion"
          className="pb-2.5 px-2 border-b-2 border-transparent text-xs font-semibold text-slate-500 hover:text-[#0B3B70] flex items-center gap-1.5 transition-colors"
        >
          <Settings className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
          <span>Canal WhatsApp Ventas</span>
        </Link>
        <Link
          href="/admin/planes"
          className="pb-2.5 px-2 border-b-2 border-[#0B3B70] text-xs font-bold text-[#0B3B70] flex items-center gap-1.5"
        >
          <Coins className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
          <span>Planes & Tarifas B2B</span>
        </Link>
      </div>

      {/* FEEDBACK TOAST */}
      {savedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2.5 shadow-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
          <span className="font-semibold">
            ¡Planes y tarifas actualizados con éxito en Supabase y disponibles en la web pública!
          </span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 2. PLANS GRID CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {plans.map((plan) => {
          const featuresList = normalizeFeatures(plan.features);
          const unitCost =
            plan.credits > 0 ? Math.round(plan.price / plan.credits) : 0;

          return (
            <div
              key={plan.id}
              className={`rounded-2xl bg-white border p-6 flex flex-col justify-between shadow-sm relative transition-all ${
                plan.is_active
                  ? "border-slate-200/90 hover:border-[#005DA4]/40"
                  : "border-slate-200/60 bg-slate-50 opacity-70"
              }`}
            >
              {plan.badge && (
                <div className="absolute -top-2.5 left-4 px-3 py-0.5 bg-[#0B3B70] text-white text-[10px] font-bold rounded-full uppercase tracking-wider shadow-sm">
                  {plan.badge}
                </div>
              )}

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 pt-1">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 tracking-tight leading-tight">
                      {plan.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                      {plan.description}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md shrink-0 ${
                      plan.is_active
                        ? "bg-emerald-50/80 text-emerald-700 border border-emerald-200/60"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {plan.is_active ? "Activo" : "Oculto"}
                  </span>
                </div>

                {/* Price & Quotas Summary */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums font-mono">
                        ${plan.price.toLocaleString("es-CO")}
                      </span>
                      <span className="text-[11px] text-slate-500">COP</span>
                    </div>
                    <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                      {(plan.duration_days ?? 30) > 0
                        ? `Vigencia: ${plan.duration_days ?? 30} días`
                        : "Sin vencimiento"}
                    </span>
                  </div>

                  {plan.credits > 0 && (
                    <div className="flex items-center justify-between text-[10px] text-emerald-700 font-medium">
                      <span>Costo unitario por estudio:</span>
                      <span className="font-mono tabular-nums">
                        ${unitCost.toLocaleString("es-CO")} COP
                      </span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200/70 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Estudios:</span>
                      <strong className="text-slate-900 font-mono font-semibold tabular-nums">
                        {plan.credits}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Vacantes:</span>
                      <strong className="text-slate-900 font-mono font-semibold tabular-nums">
                        {plan.job_posts_credits ?? 0}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Destacadas:</span>
                      <strong className="text-slate-900 font-mono font-semibold tabular-nums">
                        {plan.featured_credits ?? 0}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Urgentes:</span>
                      <strong className="text-slate-900 font-mono font-semibold tabular-nums">
                        {plan.urgent_credits ?? 0}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Flash:</span>
                      <strong className="text-slate-900 font-mono font-semibold tabular-nums">
                        {plan.flash_credits ?? 0}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Confidenciales:</span>
                      <strong className="text-slate-900 font-mono font-semibold tabular-nums">
                        {plan.confidential_credits ?? 0}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Features Preview */}
                <div className="space-y-1.5 text-xs">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Beneficios ({featuresList.length}):
                  </span>
                  <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                    {featuresList.map((f, i) => (
                      <div key={i} className="flex items-start gap-2 text-[11px] text-slate-600">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                        <span className="leading-tight">{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action */}
              <div className="pt-5 mt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openEditModal(plan)}
                  className="w-full h-9 px-3 rounded-md border border-slate-200/90 bg-white hover:bg-slate-900 hover:text-white text-xs font-medium text-slate-800 transition-colors flex items-center justify-center gap-2 shadow-sm group"
                >
                  <Edit3 className="w-3.5 h-3.5 text-slate-500 group-hover:text-white" strokeWidth={1.75} />
                  <span>Editar Plan y Tarifas</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. MODAL DE EDICIÓN / CREACIÓN */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingPlan ? `Editar plan ${editingPlan.name}` : "Crear nuevo paquete comercial"}
        >
          <div className="bg-white border border-slate-200/90 rounded-xl w-full max-w-2xl shadow-xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/80">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-slate-900" strokeWidth={1.75} />
                <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                  {editingPlan ? `Editar: ${editingPlan.name}` : "Crear Nuevo Paquete Comercial"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar modal de plan"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nombre del Plan *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ej: Pack Contratación Segura x5"
                    className="w-full h-10 bg-white border border-slate-200/90 rounded-md px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Precio en COP *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={10000}
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="w-full h-10 bg-white border border-slate-200/90 rounded-md px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block font-mono tabular-nums">
                    ${Number(formPrice || 0).toLocaleString("es-CO")} COP
                  </span>
                </div>
              </div>

              {/* Cuotas y Vigencia */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Cuotas Operativas y Vigencia
                  </span>
                  {formCredits > 0 && (
                    <span className="text-[11px] text-emerald-700 font-mono font-medium tabular-nums">
                      ${Math.round(formPrice / formCredits).toLocaleString("es-CO")} COP / estudio
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Estudios de Seguridad / Poligrafía
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={1000}
                      value={formCredits}
                      onChange={(e) => setFormCredits(parseNonNegativeInt(e.target.value, 0))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Vacantes Estándar
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={5000}
                      value={formJobPostsCredits}
                      onChange={(e) => setFormJobPostsCredits(parseNonNegativeInt(e.target.value, 0))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Ofertas Destacadas
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={1000}
                      value={formFeaturedCredits}
                      onChange={(e) => setFormFeaturedCredits(parseNonNegativeInt(e.target.value, 0))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Se Precisa Urgente
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={1000}
                      value={formUrgentCredits}
                      onChange={(e) => setFormUrgentCredits(parseNonNegativeInt(e.target.value, 0))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Publicación Flash
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={1000}
                      value={formFlashCredits}
                      onChange={(e) => setFormFlashCredits(parseNonNegativeInt(e.target.value, 0))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Vacantes Confidenciales
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={1000}
                      value={formConfidentialCredits}
                      onChange={(e) => setFormConfidentialCredits(parseNonNegativeInt(e.target.value, 0))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Vigencia del Plan (días)
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={3650}
                      value={formDurationDays}
                      onChange={(e) => setFormDurationDays(parseNonNegativeInt(e.target.value, 30))}
                      className="w-full h-9 bg-white border border-slate-200/90 rounded-md px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono font-semibold tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Insignia / Badge Destacado (Opcional)
                  </label>
                  <input
                    type="text"
                    value={formBadge}
                    onChange={(e) => setFormBadge(e.target.value)}
                    placeholder="Ej: Más Vendido, Gran Volumen, Recomendado"
                    className="w-full h-10 bg-white border border-slate-200/90 rounded-md px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Descripción Corta
                  </label>
                  <input
                    type="text"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Descripción resumida para el card comercial"
                    className="w-full h-10 bg-white border border-slate-200/90 rounded-md px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Beneficios y Características (Uno por línea) *
                </label>
                <textarea
                  rows={4}
                  required
                  value={formFeaturesText}
                  onChange={(e) => setFormFeaturesText(e.target.value)}
                  placeholder="Vacantes ilimitadas activas&#10;5 Combos Completos incluidos&#10;Acceso al Radar de Relevos&#10;Informes en PDF"
                  className="w-full bg-white border border-slate-200/90 rounded-md p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 font-mono leading-relaxed"
                />
              </div>

              <div className="flex items-center gap-3 p-3 rounded-md bg-slate-50 border border-slate-200/80">
                <input
                  type="checkbox"
                  id="isActiveCheck"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900"
                />
                <label htmlFor="isActiveCheck" className="text-xs font-medium text-slate-800 cursor-pointer">
                  Plan Activo (Visible al público en /precios-empresas)
                </label>
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setIsModalOpen(false)}
                  className="w-1/3 h-10 px-3 rounded-md border border-slate-200/90 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-2/3 h-10 bg-slate-900 hover:bg-slate-800 text-white px-4 rounded-md text-xs font-medium transition-colors shadow-sm flex items-center justify-center gap-2"
                >
                  {loading ? "Guardando en Supabase..." : "Guardar Cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
