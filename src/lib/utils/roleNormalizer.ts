import type { ProfileSegment } from "@/types/database";

/**
 * Catálogo Oficial de los 13 Perfiles Especializados en Seguridad Privada
 * Retrocompatible con los antiguos valores de enum (`vigilante_fijo`, `escolta_vip`, etc.).
 */

export type OfficialSecurityIconName =
  | "Shield"
  | "ShieldCheck"
  | "UserCheck"
  | "Monitor"
  | "Crown"
  | "Dog"
  | "Headset"
  | "Building2"
  | "FileSearch"
  | "Search"
  | "UserCog"
  | "Users"
  | "Briefcase";

export type DbSecurityRoleEnum =
  | "Guarda de seguridad"
  | "Supervisor de seguridad"
  | "Escolta"
  | "Operador de medios tecnológicos"
  | "Coordinador de seguridad"
  | "Guía canino"
  | "Recepcionista"
  | "Conserje"
  | "Analista de seguridad"
  | "Investigador"
  | "Asesor de seguridad"
  | "Consultor de seguridad"
  | "Personal administrativo"
  | "vigilante_fijo"
  | "vigilante_movil"
  | "escolta_vip"
  | "escolta_mercancia"
  | "supervisor_motorizado"
  | "supervisor_zona"
  | "operador_medios_tecnologicos"
  | "manejador_canino"
  | string;

export interface OfficialSecurityProfile {
  id: string;
  slug: string;
  value: string;
  label: string;
  icon: OfficialSecurityIconName;
  aliases: string[];
}

export interface SecurityRoleOption {
  value: string;
  label: string;
  id?: string;
  slug?: string;
  icon?: OfficialSecurityIconName;
  aliases?: string[];
}

export const OFFICIAL_SECURITY_PROFILES: OfficialSecurityProfile[] = [
  {
    id: "guarda_de_seguridad",
    slug: "guarda_de_seguridad",
    value: "Guarda de seguridad",
    label: "Guarda de seguridad",
    icon: "Shield",
    aliases: [
      "guarda de seguridad",
      "guarda_de_seguridad",
      "vigilante_fijo",
      "vigilante_movil",
      "vigilante fijo",
      "vigilante movil",
      "vigilante móvil",
      "vigilante",
      "guarda",
    ],
  },
  {
    id: "supervisor_de_seguridad",
    slug: "supervisor_de_seguridad",
    value: "Supervisor de seguridad",
    label: "Supervisor de seguridad",
    icon: "ShieldCheck",
    aliases: [
      "supervisor de seguridad",
      "supervisor_de_seguridad",
      "supervisor_motorizado",
      "supervisor_zona",
      "supervisor motorizado",
      "supervisor de zona",
      "supervisor de puesto",
      "supervisor",
      "inspector de seguridad",
    ],
  },
  {
    id: "escolta",
    slug: "escolta",
    value: "Escolta",
    label: "Escolta",
    icon: "UserCheck",
    aliases: [
      "escolta",
      "escolta_vip",
      "escolta_mercancia",
      "escolta vip",
      "escolta mercancia",
      "escolta mercancía",
      "escolta motorizado",
      "escolta profesional",
    ],
  },
  {
    id: "operador_de_medios_tecnologicos",
    slug: "operador_de_medios_tecnologicos",
    value: "Operador de medios tecnológicos",
    label: "Operador de medios tecnológicos",
    icon: "Monitor",
    aliases: [
      "operador de medios tecnologicos",
      "operador de medios tecnológicos",
      "operador_de_medios_tecnologicos",
      "operador_medios_tecnologicos",
      "operador medios tecnologicos",
      "operador medios tecnológicos",
      "operador cctv",
      "cctv",
      "operador de medios",
      "monitoreo",
    ],
  },
  {
    id: "coordinador_de_seguridad",
    slug: "coordinador_de_seguridad",
    value: "Coordinador de seguridad",
    label: "Coordinador de seguridad",
    icon: "Crown",
    aliases: [
      "coordinador de seguridad",
      "coordinador_de_seguridad",
      "coordinador operativo",
      "jefe de operaciones",
      "director de operaciones",
      "coordinador",
    ],
  },
  {
    id: "guia_canino",
    slug: "guia_canino",
    value: "Guía canino",
    label: "Guía canino",
    icon: "Dog",
    aliases: [
      "guia canino",
      "guía canino",
      "guia_canino",
      "manejador_canino",
      "manejador canino",
      "guarda canino",
      "guarda canino (guia)",
      "guarda canino (guía)",
      "binomio canino",
      "canino",
    ],
  },
  {
    id: "recepcionista",
    slug: "recepcionista",
    value: "Recepcionista",
    label: "Recepcionista",
    icon: "Headset",
    aliases: [
      "recepcionista",
      "recepcionista corporativo",
      "recepcionista de seguridad",
      "recepcion",
    ],
  },
  {
    id: "conserje",
    slug: "conserje",
    value: "Conserje",
    label: "Conserje",
    icon: "Building2",
    aliases: [
      "conserje",
      "portero conserje",
      "conserjeria",
      "todero",
    ],
  },
  {
    id: "analista_de_seguridad",
    slug: "analista_de_seguridad",
    value: "Analista de seguridad",
    label: "Analista de seguridad",
    icon: "FileSearch",
    aliases: [
      "analista de seguridad",
      "analista_de_seguridad",
      "analista de riesgos",
      "analista",
    ],
  },
  {
    id: "investigador",
    slug: "investigador",
    value: "Investigador",
    label: "Investigador",
    icon: "Search",
    aliases: [
      "investigador",
      "investigador judicial",
      "investigador de seguridad",
      "poligrafista",
      "visitador domiciliario",
    ],
  },
  {
    id: "asesor_de_seguridad",
    slug: "asesor_de_seguridad",
    value: "Asesor de seguridad",
    label: "Asesor de seguridad",
    icon: "UserCog",
    aliases: [
      "asesor de seguridad",
      "asesor_de_seguridad",
      "asesor comercial de seguridad",
      "asesor",
    ],
  },
  {
    id: "consultor_de_seguridad",
    slug: "consultor_de_seguridad",
    value: "Consultor de seguridad",
    label: "Consultor de seguridad",
    icon: "Users",
    aliases: [
      "consultor de seguridad",
      "consultor_de_seguridad",
      "consultor en seguridad",
      "consultor",
    ],
  },
  {
    id: "personal_administrativo",
    slug: "personal_administrativo",
    value: "Personal administrativo",
    label: "Personal administrativo",
    icon: "Briefcase",
    aliases: [
      "personal administrativo",
      "personal_administrativo",
      "auxiliar administrativo",
      "programador de turnos",
      "talento humano",
      "administrativo",
    ],
  },
];

export const SECURITY_ROLE_OPTIONS: SecurityRoleOption[] =
  OFFICIAL_SECURITY_PROFILES.map((p) => ({
    value: p.label,
    label: p.label,
    id: p.id,
    slug: p.slug,
    icon: p.icon,
    aliases: p.aliases,
  }));

export interface AdministrativeRoleDefinition {
  label: string;
  aliases: string[];
}

export const ADMINISTRATIVE_SECURITY_ROLES: AdministrativeRoleDefinition[] = [
  {
    label: "Talento Humano / Selección",
    aliases: [
      "talento humano / seleccion",
      "talento humano / selección",
      "talento humano",
      "recursos humanos",
      "rrhh",
      "gestion humana",
      "gestión humana",
      "seleccion de personal",
      "selección de personal",
      "reclutamiento",
      "reclutador",
      "analista de seleccion",
      "analista de selección",
    ],
  },
  {
    label: "Psicólogo de Selección",
    aliases: [
      "psicologo de seleccion",
      "psicólogo de selección",
      "psicologa de seleccion",
      "psicóloga de selección",
      "psicologo organizacional",
      "psicólogo organizacional",
      "psicologo",
      "psicólogo",
      "psicologa",
      "psicóloga",
    ],
  },
  {
    label: "Facturación y Cartera",
    aliases: [
      "facturacion y cartera",
      "facturación y cartera",
      "facturacion",
      "facturación",
      "cartera",
      "analista de facturacion",
      "analista de cartera",
      "auxiliar de facturacion",
      "auxiliar de cartera",
      "cobros",
    ],
  },
  {
    label: "Contabilidad y Nómina",
    aliases: [
      "contabilidad y nomina",
      "contabilidad y nómina",
      "contabilidad",
      "nomina",
      "nómina",
      "auxiliar contable",
      "contador",
      "contadora",
      "analista de nomina",
      "analista de nómina",
      "auxiliar de nomina",
      "tesoreria",
      "tesorería",
      "finanzas",
    ],
  },
  {
    label: "Asesor Comercial",
    aliases: [
      "asesor comercial",
      "ejecutivo comercial",
      "asesora comercial",
      "director comercial",
      "coordinador comercial",
      "licitaciones",
      "ventas corporativas",
      "comercial",
    ],
  },
  {
    label: "Gerente / Director de Operaciones",
    aliases: [
      "gerente / director de operaciones",
      "director de operaciones",
      "gerente de operaciones",
      "gerente general",
      "gerente administrativo",
      "gerente comercial",
      "director administrativo",
      "director general",
      "jefe de operaciones",
      "subgerente",
      "gerencia",
    ],
  },
  {
    label: "Coordinador Administrativo",
    aliases: [
      "coordinador administrativo",
      "coordinadora administrativa",
      "jefe administrativo",
      "lider administrativo",
      "líder administrativo",
      "programador de turnos",
      "programacion de turnos",
      "programación de turnos",
    ],
  },
  {
    label: "Recepcionista / Servicio al Cliente",
    aliases: [
      "recepcionista / servicio al cliente",
      "servicio al cliente",
      "atencion al cliente",
      "atención al cliente",
      "auxiliar de servicio al cliente",
      "recepcionista corporativo",
      "call center",
      "contact center",
      "pqr",
    ],
  },
  {
    label: "Analista / Auxiliar Administrativo",
    aliases: [
      "analista / auxiliar administrativo",
      "auxiliar administrativo",
      "auxiliar administrativa",
      "analista administrativo",
      "asistente administrativo",
      "asistente de gerencia",
      "secretaria",
      "gestion documental",
      "gestión documental",
      "auxiliar de compras",
      "compras y logistica",
      "sgsst",
      "hseq",
      "analista sst",
      "coordinador sst",
      "abogado",
      "juridico",
      "jurídico",
    ],
  },
];

const ADMINISTRATIVE_CANONICAL_SET = new Set<string>([
  "personal administrativo",
  "talento humano / seleccion",
  "facturacion y cartera",
  "contabilidad y nomina",
  "asesor comercial",
  "gerente / director de operaciones",
  "coordinador administrativo",
  "psicologo de seleccion",
  "recepcionista / servicio al cliente",
  "analista / auxiliar administrativo",
  "consultor de seguridad",
  "asesor de seguridad",
  "analista de seguridad",
  "coordinador de seguridad",
  "recepcionista",
  "investigador",
]);

const ADMINISTRATIVE_SUBROLE_SET = new Set<string>(
  ADMINISTRATIVE_SECURITY_ROLES.map((r) => cleanRoleStr(r.label))
);

function cleanRoleStr(input?: string | null): string {
  if (!input || typeof input !== "string") return "";
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Infiere el segmento de perfil ('operativo' | 'administrativo') a partir de un cargo o categoría.
 */
export function inferProfileSegment(
  roleOrCategory?: string | null
): ProfileSegment {
  const clean = cleanRoleStr(roleOrCategory);
  if (!clean) return "operativo";

  if (clean === "administrativo" || clean === "personal administrativo") {
    return "administrativo";
  }
  if (clean === "operativo" || clean === "personal operativo") {
    return "operativo";
  }

  // 1. Cargos explícitamente operativos de campo
  if (
    clean.includes("guarda") ||
    clean.includes("vigilante") ||
    clean.includes("escolta") ||
    clean.includes("supervisor") ||
    clean.includes("inspector") ||
    clean.includes("operador de medios") ||
    clean.includes("operador medios") ||
    clean.includes("cctv") ||
    clean.includes("monitoreo") ||
    clean.includes("canino") ||
    clean.includes("manejador") ||
    clean.includes("conserj") ||
    clean.includes("portero") ||
    clean.includes("todero") ||
    clean.includes("coordinador operativo") ||
    clean.includes("relevo")
  ) {
    return "operativo";
  }

  // 2. Cargos administrativos, comerciales, gerenciales y de soporte corporativo
  if (
    clean.includes("administrativ") ||
    clean.includes("talento humano") ||
    clean.includes("recursos humanos") ||
    clean.includes("rrhh") ||
    clean.includes("gestion humana") ||
    clean.includes("seleccion") ||
    clean.includes("reclutad") ||
    clean.includes("psicolog") ||
    clean.includes("facturac") ||
    clean.includes("cartera") ||
    clean.includes("cobros") ||
    clean.includes("contabil") ||
    clean.includes("contador") ||
    clean.includes("contable") ||
    clean.includes("nomina") ||
    clean.includes("tesorer") ||
    clean.includes("finanz") ||
    clean.includes("comercial") ||
    clean.includes("ventas") ||
    clean.includes("licitacion") ||
    clean.includes("gerent") ||
    clean.includes("gerencia") ||
    clean.includes("director") ||
    clean.includes("subgerent") ||
    clean.includes("jefe de operaciones") ||
    clean.includes("coordinador") ||
    clean.includes("recepcion") ||
    clean.includes("servicio al cliente") ||
    clean.includes("atencion al cliente") ||
    clean.includes("analista") ||
    clean.includes("auxiliar") ||
    clean.includes("asistente") ||
    clean.includes("secretari") ||
    clean.includes("consultor") ||
    clean.includes("asesor") ||
    clean.includes("investigador") ||
    clean.includes("poligraf") ||
    clean.includes("visitador") ||
    clean.includes("programador") ||
    clean.includes("juridic") ||
    clean.includes("abogad") ||
    clean.includes("hseq") ||
    clean.includes("sgsst") ||
    clean.includes("sst") ||
    clean.includes("calidad") ||
    clean.includes("compras") ||
    clean.includes("documental") ||
    clean.includes("archivo") ||
    clean.includes("sistemas") ||
    clean.includes("mercadeo") ||
    clean.includes("marketing")
  ) {
    return "administrativo";
  }

  const normalized = cleanRoleStr(normalizeSecurityRole(roleOrCategory));
  return ADMINISTRATIVE_CANONICAL_SET.has(normalized)
    ? "administrativo"
    : "operativo";
}

/**
 * Normaliza cualquier texto de interfaz, slug o valor histórico de BD (`vigilante_fijo`, `escolta_vip`, etc.)
 * preservando tanto los 13 Perfiles Oficiales de Seguridad Privada como los cargos administrativos del sector.
 */
export function normalizeSecurityRole(inputRole?: string | null): string {
  const clean = cleanRoleStr(inputRole);
  if (!clean) {
    return "Guarda de seguridad";
  }

  // 1. Coincidencia exacta por id, slug o label en los 13 perfiles oficiales
  for (const profile of OFFICIAL_SECURITY_PROFILES) {
    if (
      clean === cleanRoleStr(profile.id) ||
      clean === cleanRoleStr(profile.slug) ||
      clean === cleanRoleStr(profile.label)
    ) {
      return profile.label;
    }
  }

  // 2. Coincidencia exacta en especialidades administrativas del sector seguridad
  for (const adminRole of ADMINISTRATIVE_SECURITY_ROLES) {
    if (
      clean === cleanRoleStr(adminRole.label) ||
      adminRole.aliases.some((alias) => clean === cleanRoleStr(alias))
    ) {
      return adminRole.label;
    }
  }

  // 3. Coincidencia exacta por alias retrocompatible en los 13 perfiles oficiales
  for (const profile of OFFICIAL_SECURITY_PROFILES) {
    if (profile.aliases.some((alias) => clean === cleanRoleStr(alias))) {
      return profile.label;
    }
  }

  // 4. Búsqueda heurística de cargos administrativos (evita degradarlos a "Guarda de seguridad")
  if (clean.includes("psicolog")) return "Psicólogo de Selección";
  if (
    clean.includes("talento humano") ||
    clean.includes("recursos humanos") ||
    clean.includes("rrhh") ||
    clean.includes("gestion humana") ||
    clean.includes("reclutad") ||
    clean.includes("seleccion")
  ) {
    return "Talento Humano / Selección";
  }
  if (
    clean.includes("facturac") ||
    clean.includes("cartera") ||
    clean.includes("cobros")
  ) {
    return "Facturación y Cartera";
  }
  if (
    clean.includes("contabil") ||
    clean.includes("contador") ||
    clean.includes("contable") ||
    clean.includes("nomina") ||
    clean.includes("tesorer") ||
    clean.includes("finanz")
  ) {
    return "Contabilidad y Nómina";
  }
  if (
    clean.includes("asesor comercial") ||
    clean.includes("ejecutivo comercial") ||
    clean.includes("comercial") ||
    clean.includes("ventas") ||
    clean.includes("licitacion")
  ) {
    return "Asesor Comercial";
  }
  if (
    clean.includes("gerent") ||
    clean.includes("gerencia") ||
    clean.includes("director de operaciones") ||
    clean.includes("director general") ||
    clean.includes("director administrativo") ||
    clean.includes("subgerent") ||
    clean.includes("jefe de operaciones")
  ) {
    return "Gerente / Director de Operaciones";
  }
  if (
    clean.includes("coordinador administrativ") ||
    clean.includes("coordinadora administrativ") ||
    clean.includes("jefe administrativ") ||
    clean.includes("lider administrativ") ||
    clean.includes("programador de turnos") ||
    clean.includes("programacion de turnos")
  ) {
    return "Coordinador Administrativo";
  }
  if (
    clean.includes("servicio al cliente") ||
    clean.includes("atencion al cliente") ||
    clean.includes("call center") ||
    clean.includes("contact center") ||
    clean.includes("pqr")
  ) {
    return "Recepcionista / Servicio al Cliente";
  }
  if (
    clean.includes("auxiliar administrativ") ||
    clean.includes("analista administrativ") ||
    clean.includes("asistente administrativ") ||
    clean.includes("asistente de gerencia") ||
    clean.includes("secretari") ||
    clean.includes("gestion documental") ||
    clean.includes("compras") ||
    clean.includes("juridic") ||
    clean.includes("abogad") ||
    clean.includes("hseq") ||
    clean.includes("sgsst") ||
    clean.includes("sst")
  ) {
    return "Analista / Auxiliar Administrativo";
  }

  // 5. Búsqueda heurística operativa y especializada de seguridad (orden específico a general)
  if (clean.includes("canino")) return "Guía canino";
  if (
    clean.includes("medios") ||
    clean.includes("cctv") ||
    clean.includes("monitoreo") ||
    clean.includes("operador")
  ) {
    return "Operador de medios tecnológicos";
  }
  if (clean.includes("coordinador")) {
    return "Coordinador de seguridad";
  }
  if (clean.includes("supervisor") || clean.includes("inspector")) {
    return "Supervisor de seguridad";
  }
  if (clean.includes("escolta")) {
    return "Escolta";
  }
  if (clean.includes("recepcion")) {
    return "Recepcionista";
  }
  if (clean.includes("conserj") || clean.includes("todero") || clean.includes("portero")) {
    return "Conserje";
  }
  if (clean.includes("analista")) {
    return "Analista de seguridad";
  }
  if (
    clean.includes("investigador") ||
    clean.includes("poligraf") ||
    clean.includes("visitador")
  ) {
    return "Investigador";
  }
  if (clean.includes("asesor")) {
    return "Asesor de seguridad";
  }
  if (clean.includes("consultor")) {
    return "Consultor de seguridad";
  }
  if (
    clean.includes("administrativ") ||
    clean.includes("programador") ||
    clean.includes("oficina") ||
    clean.includes("calidad") ||
    clean.includes("archivo") ||
    clean.includes("digitador") ||
    clean.includes("mercadeo") ||
    clean.includes("marketing") ||
    clean.includes("sistemas")
  ) {
    return "Personal administrativo";
  }
  if (clean.includes("vigilante") || clean.includes("guarda")) {
    return "Guarda de seguridad";
  }

  return "Guarda de seguridad";
}

/**
 * Devuelve la etiqueta legible de cualquiera de los perfiles oficiales, administrativos o roles previos.
 */
export function formatSecurityRoleLabel(role?: string | null): string {
  if (!role) return "Guarda de seguridad";
  return normalizeSecurityRole(role);
}

/**
 * Evalúa de forma retrocompatible si una vacante (`role_required` + `title`) o un candidato
 * pertenece a un perfil oficial seleccionado.
 */
export function matchesOfficialSecurityProfile(
  selectedProfileOrCategory: string,
  roleValue?: string | null,
  titleValue?: string | null
): boolean {
  const cleanSelected = cleanRoleStr(selectedProfileOrCategory);
  if (!cleanSelected || cleanSelected === "todas" || cleanSelected === "todos") {
    return true;
  }

  const targetCanonical = normalizeSecurityRole(selectedProfileOrCategory);
  const roleCanonical = roleValue ? normalizeSecurityRole(roleValue) : "";

  if (roleValue && roleCanonical === targetCanonical) {
    return true;
  }

  // Si se filtra por "Personal administrativo", incluir especialidades administrativas
  if (
    cleanRoleStr(targetCanonical) === "personal administrativo" &&
    roleCanonical &&
    ADMINISTRATIVE_SUBROLE_SET.has(cleanRoleStr(roleCanonical))
  ) {
    return true;
  }

  // Si se filtra por "Recepcionista", incluir "Recepcionista / Servicio al Cliente"
  if (
    cleanRoleStr(targetCanonical) === "recepcionista" &&
    cleanRoleStr(roleCanonical) === "recepcionista / servicio al cliente"
  ) {
    return true;
  }

  const profileObj = OFFICIAL_SECURITY_PROFILES.find(
    (p) => p.label === targetCanonical
  );
  if (!profileObj) return false;

  const combinedText = `${cleanRoleStr(roleValue)} ${cleanRoleStr(titleValue)}`.trim();
  if (!combinedText) return false;

  return profileObj.aliases.some((alias) => {
    const cleanAlias = cleanRoleStr(alias);
    return cleanAlias.length >= 4 && combinedText.includes(cleanAlias);
  });
}
