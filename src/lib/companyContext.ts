import { SupabaseClient, User } from "@supabase/supabase-js";
import type {
  CompanyMemberRole,
  CompanyMemberStatus,
} from "@/types/database";

export interface RawCompanyContextRpc {
  company_id?: string | null;
  member_id?: string | null;
  member_role?: string | null;
  is_owner?: boolean | null;
  status?: string | null;
  full_name?: string | null;
  email?: string | null;
}

export interface ResolvedCompanyContext<TCompany = Record<string, any>> {
  userId: string;
  companyId: string;
  memberId: string | null;
  memberRole: CompanyMemberRole;
  isOwner: boolean;
  status: CompanyMemberStatus;
  memberFullName: string | null;
  memberEmail: string | null;
  company: TCompany | null;
}

export interface ResolveMyCompanyResult<TCompany = Record<string, any>> {
  user: User | null;
  context: ResolvedCompanyContext<TCompany> | null;
  isDisabled: boolean;
  error: string | null;
}

interface ResolveMyCompanyOptions {
  select?: string;
  fallbackSelect?: string;
  existingUser?: User | null;
  autoProvisionOwner?: boolean;
  ownerDefaults?: {
    companyName?: string | null;
    city?: string | null;
    contactPerson?: string | null;
    contactPhone?: string | null;
  };
}

function normalizeMemberRole(raw: unknown): CompanyMemberRole {
  return raw === "recruiter" ? "recruiter" : "admin";
}

function normalizeMemberStatus(raw: unknown): CompanyMemberStatus {
  if (raw === "disabled" || raw === "pending" || raw === "active") {
    return raw;
  }
  return "active";
}

/**
 * Comprueba si un usuario ya pertenece a alguna empresa (como propietario o miembro)
 * para evitar crear empresas duplicadas en flujos de inicio de sesión o aprovisionamiento.
 */
export async function hasExistingCompanyAssociation(
  supabase: SupabaseClient<any, any, any>,
  userId: string
): Promise<boolean> {
  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "get_my_company_context"
    );
    if (!rpcError && rpcData && typeof rpcData === "object") {
      const ctx = rpcData as RawCompanyContextRpc;
      if (ctx.company_id) return true;
    }
  } catch (err) {
    console.warn("No se pudo verificar get_my_company_context:", err);
  }

  const [{ data: memberRow }, { data: ownedComp }] = await Promise.all([
    supabase
      .from("company_members")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("companies")
      .select("id")
      .eq("owner_id", userId)
      .limit(1)
      .maybeSingle(),
  ]);

  return Boolean(memberRow?.id || ownedComp?.id);
}

/**
 * Resolver único multiusuario para el Portal Empresas:
 * - Soporta propietario principal, administradores secundarios y reclutadores.
 * - Detecta miembros con estado 'disabled' para bloquear el acceso en UI.
 * - Mantiene compatibilidad retroactiva si la RPC aún no ha sido ejecutada en BD.
 */
export async function resolveMyCompanyContext<TCompany = Record<string, any>>(
  supabase: SupabaseClient<any, any, any>,
  options: ResolveMyCompanyOptions = {}
): Promise<ResolveMyCompanyResult<TCompany>> {
  const {
    select = "id, owner_id, company_name, nit, city, is_verified_company, plan_name, plan_expires_at, credits_security_studies, credits_job_posts, credits_featured, credits_urgent, credits_flash, credits_confidential",
    fallbackSelect,
    existingUser,
    autoProvisionOwner = false,
    ownerDefaults,
  } = options;

  let user = existingUser ?? null;
  if (!user) {
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError) {
      return {
        user: null,
        context: null,
        isDisabled: false,
        error: authError.message,
      };
    }
    user = data.user;
  }

  if (!user) {
    return {
      user: null,
      context: null,
      isDisabled: false,
      error: null,
    };
  }

  const fetchCompanyById = async (
    companyId: string
  ): Promise<{ data: TCompany | null; error: string | null }> => {
    const primary = await supabase
      .from("companies")
      .select(select)
      .eq("id", companyId)
      .maybeSingle();

    if (!primary.error) {
      return { data: (primary.data as TCompany | null) ?? null, error: null };
    }

    if (fallbackSelect) {
      const fallback = await supabase
        .from("companies")
        .select(fallbackSelect)
        .eq("id", companyId)
        .maybeSingle();
      if (!fallback.error) {
        return {
          data: (fallback.data as TCompany | null) ?? null,
          error: null,
        };
      }
      return { data: null, error: fallback.error.message };
    }

    return { data: null, error: primary.error.message };
  };

  // 1. Ruta principal: RPC SECURITY DEFINER get_my_company_context()
  let rpcSucceeded = false;
  try {
    const { data: rpcRaw, error: rpcError } = await supabase.rpc(
      "get_my_company_context"
    );

    if (!rpcError) {
      rpcSucceeded = true;
      const ctx = (
        Array.isArray(rpcRaw) ? rpcRaw[0] : rpcRaw
      ) as RawCompanyContextRpc | null;

      if (ctx?.company_id) {
        const status = normalizeMemberStatus(ctx.status);
        const memberRole = normalizeMemberRole(ctx.member_role);
        const isOwner = Boolean(ctx.is_owner);

        if (status === "disabled") {
          return {
            user,
            context: {
              userId: user.id,
              companyId: ctx.company_id,
              memberId: ctx.member_id ?? null,
              memberRole,
              isOwner,
              status: "disabled",
              memberFullName: ctx.full_name ?? null,
              memberEmail: ctx.email ?? user.email ?? null,
              company: null,
            },
            isDisabled: true,
            error: null,
          };
        }

        const { data: companyData, error: companyErr } = await fetchCompanyById(
          ctx.company_id
        );

        return {
          user,
          context: {
            userId: user.id,
            companyId: ctx.company_id,
            memberId: ctx.member_id ?? null,
            memberRole,
            isOwner,
            status,
            memberFullName: ctx.full_name ?? null,
            memberEmail: ctx.email ?? user.email ?? null,
            company: companyData,
          },
          isDisabled: false,
          error: companyErr,
        };
      }
    } else {
      console.warn(
        "get_my_company_context no disponible; usando resolución de respaldo:",
        rpcError.message
      );
    }
  } catch (err) {
    console.warn("Excepción consultando get_my_company_context:", err);
  }

  // 2. Respaldo directo en public.company_members si la RPC falló
  if (!rpcSucceeded) {
    const { data: memberRow, error: memberErr } = await supabase
      .from("company_members")
      .select("id, company_id, role, is_owner, status, full_name, email")
      .eq("user_id", user.id)
      .order("is_owner", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!memberErr && memberRow?.company_id) {
      const status = normalizeMemberStatus(memberRow.status);
      const memberRole = normalizeMemberRole(memberRow.role);
      if (status === "disabled") {
        return {
          user,
          context: {
            userId: user.id,
            companyId: memberRow.company_id,
            memberId: memberRow.id,
            memberRole,
            isOwner: Boolean(memberRow.is_owner),
            status: "disabled",
            memberFullName: memberRow.full_name ?? null,
            memberEmail: memberRow.email ?? user.email ?? null,
            company: null,
          },
          isDisabled: true,
          error: null,
        };
      }

      const { data: companyData, error: companyErr } = await fetchCompanyById(
        memberRow.company_id
      );

      return {
        user,
        context: {
          userId: user.id,
          companyId: memberRow.company_id,
          memberId: memberRow.id,
          memberRole,
          isOwner: Boolean(memberRow.is_owner),
          status,
          memberFullName: memberRow.full_name ?? null,
          memberEmail: memberRow.email ?? user.email ?? null,
          company: companyData,
        },
        isDisabled: false,
        error: companyErr,
      };
    }
  }

  // 3. Respaldo heredado para propietario directo en public.companies
  const ownedRes = await supabase
    .from("companies")
    .select(select)
    .eq("owner_id", user.id)
    .maybeSingle();

  let ownedCompany: Record<string, any> | null = !ownedRes.error
    ? (ownedRes.data as Record<string, any> | null)
    : null;

  if (ownedRes.error && fallbackSelect) {
    const ownedFallback = await supabase
      .from("companies")
      .select(fallbackSelect)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (!ownedFallback.error) {
      ownedCompany = (ownedFallback.data as Record<string, any> | null) ?? null;
    }
  }

  if (ownedCompany?.id) {
    return {
      user,
      context: {
        userId: user.id,
        companyId: String(ownedCompany.id),
        memberId: null,
        memberRole: "admin",
        isOwner: true,
        status: "active",
        memberFullName: user.user_metadata?.full_name ?? null,
        memberEmail: user.email ?? null,
        company: ownedCompany as TCompany,
      },
      isDisabled: false,
      error: null,
    };
  }

  // 4. Auto-aprovisionamiento SOLO para cuentas dueñas recién registradas (NUNCA para sub-usuarios invitados)
  const isInvitedSubUser = Boolean(user.user_metadata?.invited_company_id);
  if (autoProvisionOwner && !isInvitedSubUser) {
    const meta = user.user_metadata || {};
    const compName =
      ownerDefaults?.companyName?.trim() ||
      meta.company_name ||
      meta.full_name ||
      user.email?.split("@")[0] ||
      "Empresa de Seguridad";

    const { data: createdComp, error: createErr } = await supabase
      .from("companies")
      .insert({
        owner_id: user.id,
        company_name: compName,
        nit: meta.nit || `NIT-${user.id.slice(0, 8)}`,
        city: ownerDefaults?.city?.trim() || meta.city || "Bogotá D.C.",
        contact_person:
          ownerDefaults?.contactPerson?.trim() ||
          meta.full_name ||
          "Contacto Principal",
        contact_phone:
          ownerDefaults?.contactPhone?.trim() ||
          meta.phone_whatsapp ||
          meta.phone ||
          "3000000000",
        is_verified_company: false,
        plan_name: "basico",
        credits_security_studies: 0,
      })
      .select(select)
      .maybeSingle();

    if (!createErr && createdComp && (createdComp as Record<string, any>).id) {
      const createdRow = createdComp as Record<string, any>;
      return {
        user,
        context: {
          userId: user.id,
          companyId: String(createdRow.id),
          memberId: null,
          memberRole: "admin",
          isOwner: true,
          status: "active",
          memberFullName:
            ownerDefaults?.contactPerson ?? meta.full_name ?? null,
          memberEmail: user.email ?? null,
          company: createdComp as TCompany,
        },
        isDisabled: false,
        error: null,
      };
    }

    if (createErr) {
      return {
        user,
        context: null,
        isDisabled: false,
        error: createErr.message,
      };
    }
  }

  return {
    user,
    context: null,
    isDisabled: false,
    error: null,
  };
}
