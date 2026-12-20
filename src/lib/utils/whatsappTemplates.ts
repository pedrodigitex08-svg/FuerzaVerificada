import { createClient } from "@/lib/supabase/client";

/**
 * Cleans phone number and formats it with Colombian country code 57.
 */
export function formatColombiaPhone(phone: string): string {
  if (!phone) return "";
  let cleaned = phone.replace(/\D/g, "");
  if (!cleaned) return "";
  while (cleaned.startsWith("5757") && cleaned.length >= 14) {
    cleaned = cleaned.slice(2);
  }
  if (cleaned.startsWith("57") && cleaned.length >= 12) {
    return cleaned;
  }
  if (cleaned.length === 10) {
    return `57${cleaned}`;
  }
  return cleaned;
}

export interface InterviewCitationParams {
  phone: string;
  candidateName: string;
  companyName: string;
  jobTitle: string;
  shift?: string;
  interviewAddress?: string | null;
  interviewDateText?: string;
}

/**
 * Generates 1-click WhatsApp citation link for recruiting managers to contact candidates.
 */
export function generateInterviewCitationLink(params: InterviewCitationParams): string {
  const phone = formatColombiaPhone(params.phone);
  const text = `Hola *${params.candidateName.trim()}*, te escribimos de *${params.companyName.trim()}* a través de *FuerzaVerificada*.

Hemos revisado tu perfil y quedamos muy interesados en tu postulación para la vacante de *${params.jobTitle.trim()}*${params.shift ? ` (Turno ${params.shift})` : ""}.

Nos gustaría citarte a entrevista presencial:
- *Lugar:* ${params.interviewAddress ? params.interviewAddress.trim() : "Nuestra sede principal"}
- *Fecha/Hora:* ${params.interviewDateText ? params.interviewDateText.trim() : "Por favor indícanos tu disponibilidad para hoy o mañana"}
- *Documentos requeridos:* Cédula original, Hoja de vida y Diploma/Credencial de Curso de Vigilancia vigente.

Por favor confírmanos si puedes asistir. Te esperamos.`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export interface AcademyRenewalParams {
  academyPhone: string;
  academyName: string;
  candidateName: string;
  city: string;
  courseName?: string;
  referralCode?: string;
  discountText?: string;
}

/**
 * Generates WhatsApp link for candidates to renew expired/expiring security courses with partner academies.
 */
export function generateAcademyRenewalLink(params: AcademyRenewalParams): string {
  const phone = formatColombiaPhone(params.academyPhone);
  const text = `Hola *${params.academyName.trim()}*, me comunico desde la plataforma *FuerzaVerificada*. 

Mi nombre es *${params.candidateName.trim()}* en la ciudad de *${params.city.trim()}*. 
Necesito realizar/renovar mi curso de *${params.courseName || "Reentrenamiento / Vigilancia"}*.

Tengo el código de descuento por convenio: *${params.referralCode || "FUERZA2026"}*${
    params.discountText ? ` (${params.discountText})` : ""
  }. ¿Me podrían indicar fechas de inicio, horarios y precios? Gracias.`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export const DEFAULT_WHATSAPP_SALES_NUMBER = "573133778276";

/**
 * Returns current corporate sales WhatsApp number from client cache or default fallback.
 */
export function getStoredWhatsAppSalesNumber(): string {
  if (typeof window !== "undefined") {
    const cached = localStorage.getItem("fv_whatsapp_sales_number");
    if (cached && cached.trim()) {
      return formatColombiaPhone(cached.trim());
    }
  }
  return DEFAULT_WHATSAPP_SALES_NUMBER;
}

/**
 * Persists the corporate sales WhatsApp number in client cache.
 */
export function setStoredWhatsAppSalesNumber(phone: string): void {
  if (typeof window !== "undefined") {
    const clean = formatColombiaPhone(phone);
    localStorage.setItem("fv_whatsapp_sales_number", clean);
  }
}

/**
 * Reads the official corporate sales WhatsApp number from public.platform_settings (id = 'global'),
 * synchronizes local cache if valid, and falls back safely on network errors.
 */
export async function fetchOfficialWhatsAppSalesNumber(
  supabaseClient?: any
): Promise<string> {
  try {
    const client = supabaseClient || createClient();
    const { data, error } = await client
      .from("platform_settings")
      .select("whatsapp_sales_number")
      .eq("id", "global")
      .maybeSingle();

    if (!error && data?.whatsapp_sales_number) {
      const clean = formatColombiaPhone(String(data.whatsapp_sales_number));
      if (clean && clean.length >= 10) {
        setStoredWhatsAppSalesNumber(clean);
        return clean;
      }
    }
  } catch {
    // Fallback gracefully to stored/default number
  }

  return getStoredWhatsAppSalesNumber();
}

export interface BoostUpgradeParams {
  companyName: string;
  planName?: string | null;
  itemLabel: string;
  salesNumber?: string;
}

/**
 * Generates a WhatsApp link for companies requesting to recharge job posts or a specific boost from the publisher.
 */
export function generateBoostUpgradeLink(params: BoostUpgradeParams): string {
  const phone = formatColombiaPhone(
    params.salesNumber || getStoredWhatsAppSalesNumber()
  );
  const company = params.companyName?.trim() || "Empresa Cliente";
  const planSegment = params.planName?.trim()
    ? ` (Plan actual: ${params.planName.trim()})`
    : "";
  const item = params.itemLabel?.trim() || "créditos de publicación y potenciadores";

  const text = `Hola equipo comercial de *FuerzaVerificada*, me comunico de *${company}*${planSegment}.

Deseamos ampliar o recargar nuestro saldo de *${item}* para publicar nuestras vacantes activas.

¿Nos pueden compartir la cotización y activar los créditos en nuestro panel corporativo?`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export interface PackageRechargeParams {
  supportPhone?: string;
  companyName: string;
  nit?: string;
  packageType?: string;
}

/**
 * Generates WhatsApp link for security companies to request or recharge B2B security study & polygraph packages.
 */
export function generatePackageRechargeLink(params: PackageRechargeParams): string {
  const dynamicSalesPhone = getStoredWhatsAppSalesNumber();
  const phone = formatColombiaPhone(params.supportPhone || dynamicSalesPhone);
  const text = `Hola equipo de *FuerzaVerificada*, me comunico de la empresa *${params.companyName.trim()}*${
    params.nit ? ` (NIT: ${params.nit})` : ""
  }.

Deseamos recargar/adquirir un paquete corporativo de *Estudios de Seguridad, Visitas Domiciliarias y Poligrafía* para nuestros procesos de selección${
    params.packageType ? ` (Interesados en: ${params.packageType})` : ""
  }. 

¿Nos pueden compartir la cotización y activación de créditos inmediata?`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export interface CandidatePolygraphCitationParams {
  candidatePhone: string;
  candidateName: string;
  companyName: string;
  scheduledDateText: string;
  studyType?: string;
  appointmentType?: string;
  locationAddress?: string;
}

function resolveStudyScopeLabel(studyType?: string): string {
  switch (studyType) {
    case "combo_integral_poligrafo_visita":
      return "Estudio Integral de Confiabilidad (Poligrafía, Visita Domiciliaria y Antecedentes)";
    case "poligrafia_preempleo":
      return "Examen de Poligrafía Pre-empleo";
    case "visita_domiciliaria":
      return "Visita Domiciliaria con Registro Fotográfico";
    case "verificacion_antecedentes":
      return "Verificación de Antecedentes y Credencial SuperVigilancia";
    default:
      return "Estudio de Confiabilidad y Seguridad";
  }
}

/**
 * Generates WhatsApp citation link for candidates regarding their polygraph, home visit, or background evaluation.
 */
export function generateCandidatePolygraphCitationLink(
  params: CandidatePolygraphCitationParams
): string {
  const phone = formatColombiaPhone(params.candidatePhone);
  const studyType = params.studyType || "";
  const type =
    params.appointmentType?.trim() || resolveStudyScopeLabel(studyType);

  let defaultLocation = "Laboratorio Central de Poligrafía FuerzaVerificada";
  let requirementsBlock = `1. Cédula de ciudadanía física original.
2. Presentarse con 15 minutos de anticipación.
3. Dormir mínimo 6 horas y evitar consumir energizantes o medicamentos sedantes.`;

  if (studyType === "visita_domiciliaria") {
    defaultLocation = "Dirección de residencia registrada";
    requirementsBlock = `1. Cédula de ciudadanía física original.
2. Permanecer disponible en la dirección acordada en el horario indicado.
3. Tener a mano un recibo de servicio público reciente y soportes laborales.`;
  } else if (studyType === "verificacion_antecedentes") {
    defaultLocation = "Validación documental y pericial (remota / presencial)";
    requirementsBlock = `1. Cédula de ciudadanía legible (ambas caras).
2. Diploma y credencial vigente de curso SuperVigilancia.
3. Confirmación de datos de contacto y referencias laborales.`;
  }

  const location = params.locationAddress?.trim() || defaultLocation;

  const text = `Hola *${params.candidateName.trim()}*, te contactamos del Departamento de Confiabilidad y Seguridad de *FuerzaVerificada*.

Has sido programado para tu *${type}* dentro del proceso de selección con *${params.companyName.trim()}*.

- *Fecha y Hora:* ${params.scheduledDateText.trim()}
- *Lugar / Modalidad:* ${location}
- *Requisitos:*
${requirementsBlock}

Por favor confírmanos recibido y asistencia respondiendo a este mensaje.`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export interface CompanyReportDeliveryParams {
  companyPhone: string;
  companyName: string;
  candidateName: string;
  candidateNationalId: string;
  status: "aprobado" | "rechazado_riesgo" | string;
  studyType?: string;
  studyLabel?: string;
  finalConceptSummary?: string;
}

/**
 * Generates WhatsApp notification link for enterprise clients informing that the candidate's security report is ready.
 */
export function generateCompanyReportDeliveryLink(
  params: CompanyReportDeliveryParams
): string {
  const phone = formatColombiaPhone(params.companyPhone);
  const serviceLabel =
    params.studyLabel?.trim() || resolveStudyScopeLabel(params.studyType);
  const statusLabel =
    params.status === "aprobado"
      ? "APROBADO SIN RIESGO (Favorable)"
      : params.status === "rechazado_riesgo"
      ? "NO FAVORABLE (Riesgo Identificado)"
      : "ACTUALIZACIÓN DE AVANCE EN PROCESO";

  const text = `Estimado equipo de Selección de *${params.companyName.trim()}*,

Les notificamos que el proceso de *${serviceLabel}* para *${params.candidateName.trim()}* (C.C. ${params.candidateNationalId}) ha sido actualizado.

- *Concepto / Estado:* *${statusLabel}*
${params.finalConceptSummary ? `- *Observación:* ${params.finalConceptSummary}\n` : ""}
Pueden consultar el dictamen y descargar el informe confidencial en PDF ingresando a su panel corporativo en *FuerzaVerificada* (/empresa/estudios).`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
