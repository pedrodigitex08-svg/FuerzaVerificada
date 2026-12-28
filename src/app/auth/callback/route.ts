import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasExistingCompanyAssociation } from "@/lib/companyContext";
import { EmailOtpType } from "@supabase/supabase-js";
import { normalizeSecurityRole } from "@/lib/utils/roleNormalizer";

function sanitizeRelativeRedirect(rawPath: string | null): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    trimmed.includes("://") ||
    /[\r\n]/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function resolveSafePostCallbackRedirect(
  rawRedirect: string | null,
  role: string,
  defaultPath: string
): string {
  const safePath = sanitizeRelativeRedirect(rawRedirect);
  if (!safePath) return defaultPath;

  const pathname = safePath.split("?")[0].split("#")[0];
  if (pathname === "/login" || pathname.startsWith("/auth")) {
    return defaultPath;
  }

  if (pathname.startsWith("/admin")) {
    return role === "admin" ? safePath : defaultPath;
  }
  if (pathname.startsWith("/empresa")) {
    return role === "company" || role === "admin" ? safePath : defaultPath;
  }
  if (pathname.startsWith("/guarda")) {
    if (
      pathname === "/guarda/vacantes" ||
      pathname.startsWith("/guarda/vacantes/")
    ) {
      return safePath;
    }
    return role === "candidate" || role === "admin" ? safePath : defaultPath;
  }

  return safePath;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const token_hash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as EmailOtpType | null;
  const intent = requestUrl.searchParams.get("intent");
  const roleParam = requestUrl.searchParams.get("role");
  const safeNext = sanitizeRelativeRedirect(requestUrl.searchParams.get("next"));
  const safeRedirect = sanitizeRelativeRedirect(
    requestUrl.searchParams.get("redirect")
  );
  const origin = requestUrl.origin;

  if (code || (token_hash && type)) {
    const supabase = createClient();

    let sessionUser = null;

    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data?.session?.user) {
        sessionUser = data.session.user;
      }
    } else if (token_hash && type) {
      const { data, error } = await supabase.auth.verifyOtp({
        type,
        token_hash,
      });
      if (!error && data?.user) {
        sessionUser = data.user;
      }
    }

    if (sessionUser) {
      const user = sessionUser;
      const meta = user.user_metadata || {};

      // Si se especificó una ruta relativa segura en `next` (ej: /actualizar-password), redirigir de inmediato
      if (safeNext) {
        return NextResponse.redirect(`${origin}${safeNext}`);
      }

      // 1. Verify canonical profile in public.profiles
      let { data: profile } = await supabase
        .from("profiles")
        .select("id, role, full_name, phone_whatsapp")
        .eq("id", user.id)
        .maybeSingle();

      // Si intent es 'login' por Google OAuth y el usuario no tiene perfil ni metadatos de registro por correo, bloquear ingreso
      if (intent === "login" && !profile && !meta.role) {
        await supabase.auth.signOut();
        const redirectSuffix = safeRedirect
          ? `&redirect=${encodeURIComponent(safeRedirect)}`
          : "";
        return NextResponse.redirect(
          `${origin}/login?error=not_registered${redirectSuffix}`
        );
      }

      const targetRole = (profile?.role || roleParam || meta.role || "candidate") as
        | "candidate"
        | "company"
        | "admin";

      // Si el perfil no existe (viene de registro OAuth o confirmación de correo), crearlo sin sobrescribir un rol existente
      if (!profile) {
        const resolvedFullName =
          meta.full_name ||
          meta.name ||
          meta.company_name ||
          user.email?.split("@")[0] ||
          (targetRole === "company" ? "Empresa de Seguridad" : "Personal Operativo");

        const { data: upsertedProfile } = await supabase
          .from("profiles")
          .upsert(
            {
              id: user.id,
              role: targetRole,
              full_name: resolvedFullName,
              email: user.email ?? "",
              phone_whatsapp: meta.phone_whatsapp || user.phone || "",
              ...(meta.habeas_data_accepted_at
                ? { habeas_data_accepted_at: meta.habeas_data_accepted_at }
                : {}),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id", ignoreDuplicates: true }
          )
          .select("id, role, full_name, phone_whatsapp")
          .maybeSingle();

        if (upsertedProfile) {
          profile = upsertedProfile;
        }
      }

      // Verificación de rol: Si el perfil ya tiene role definido en public.profiles, se respeta como única fuente de verdad
      let activeRole = profile?.role;
      const hasExistingRole =
        activeRole === "candidate" || activeRole === "company" || activeRole === "admin";

      // Solo consultar public.companies / company_members si el usuario NO tenía un rol definido en public.profiles
      if (!hasExistingRole) {
        const isCompanyAssociated = await hasExistingCompanyAssociation(
          supabase,
          user.id
        );

        if (isCompanyAssociated) {
          activeRole = "company";
        } else {
          activeRole = targetRole;
        }
      }

      if (!activeRole) {
        activeRole = "candidate";
      }

      // Si es empresa (y NO un sub-usuario invitado), garantizar que tenga su registro en public.companies
      if (activeRole === "company" && !meta.invited_company_id) {
        const alreadyAssociated = await hasExistingCompanyAssociation(
          supabase,
          user.id
        );

        if (!alreadyAssociated) {
          await supabase.from("companies").insert({
            owner_id: user.id,
            company_name:
              meta.company_name ||
              profile?.full_name ||
              meta.full_name ||
              "Empresa de Seguridad",
            nit: meta.nit || `NIT-${user.id.slice(0, 8)}`,
            city: meta.city || "Bogotá D.C.",
            contact_person: profile?.full_name || meta.full_name || "Contacto Principal",
            contact_phone: profile?.phone_whatsapp || meta.phone_whatsapp || user.phone || "",
            is_verified_company: false,
            plan_name: "basico",
            credits_security_studies: 0,
          });
        }
      }

      // Role-based destination respecting safe ?redirect= param
      if (activeRole === "admin") {
        const dest = resolveSafePostCallbackRedirect(
          safeRedirect,
          "admin",
          "/admin/estudios"
        );
        return NextResponse.redirect(`${origin}${dest}`);
      } else if (activeRole === "company") {
        const dest = resolveSafePostCallbackRedirect(
          safeRedirect,
          "company",
          "/empresa/dashboard"
        );
        return NextResponse.redirect(`${origin}${dest}`);
      }

      // Candidate: Check if structured profile exists in candidate_profiles
      const { data: candidateProfile } = await supabase
        .from("candidate_profiles")
        .select("user_id, national_id, primary_role")
        .eq("user_id", user.id)
        .maybeSingle();

      // If candidate profile does not exist yet or was auto-initialized with CC- prefix, redirect to onboarding wizard
      if (
        !candidateProfile ||
        !candidateProfile.national_id ||
        candidateProfile.national_id.startsWith("CC-") ||
        intent === "register"
      ) {
        if (!candidateProfile) {
          const validRole = normalizeSecurityRole(meta.primary_role);
          const resolvedProfileSegment =
            meta.profile_segment === "administrativo" ||
            meta.profile_segment === "operativo"
              ? meta.profile_segment
              : "operativo";

          await supabase.from("candidate_profiles").upsert(
            {
              user_id: user.id,
              national_id: `CC-${user.id.slice(0, 8)}`,
              city: meta.city || "Bogotá D.C.",
              primary_role: validRole,
              profile_segment: resolvedProfileSegment,
              years_experience: 0,
              available_immediately: true,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );
        }
        const onboardingSuffix = safeRedirect
          ? `?redirect=${encodeURIComponent(safeRedirect)}`
          : "";
        return NextResponse.redirect(
          `${origin}/guarda/onboarding${onboardingSuffix}`
        );
      }

      // If profile is already structured and completed, redirect to safe target or jobs feed
      const candidateDest = resolveSafePostCallbackRedirect(
        safeRedirect,
        "candidate",
        "/guarda/vacantes"
      );
      return NextResponse.redirect(`${origin}${candidateDest}`);
    }
  }

  // Fallback if exchange failed (preserving safe ?redirect=)
  const fallbackRedirectSuffix = safeRedirect
    ? `&redirect=${encodeURIComponent(safeRedirect)}`
    : "";
  return NextResponse.redirect(
    `${origin}/login?error=auth_callback_failed${fallbackRedirectSuffix}`
  );
}
