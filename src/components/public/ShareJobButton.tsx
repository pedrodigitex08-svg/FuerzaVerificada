"use client";

import { useState, useEffect, useRef } from "react";
import { Check, Link2, MessageCircle } from "lucide-react";

interface ShareJobButtonProps {
  jobId: string;
  jobTitle: string;
  city?: string | null;
  variant?: "default" | "compact";
}

const FALLBACK_SITE_ORIGIN =
  process.env.NEXT_PUBLIC_SITE_URL || "https://fuerza-verificada.vercel.app";

export function ShareJobButton({
  jobId,
  jobTitle,
  city,
  variant = "default",
}: ShareJobButtonProps) {
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState<string>(FALLBACK_SITE_ORIGIN);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const normalizedOrigin = origin.replace(/\/+$/, "");
  const publicUrl = `${normalizedOrigin}/vacantes/${jobId}`;

  const locationClause = city?.trim() ? ` en ${city.trim()}` : "";
  const whatsappText = `Vacante disponible en FuerzaVerificada: ${jobTitle}${locationClause}. Consulta los requisitos y postúlate aquí: ${publicUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const handleCopyLink = async () => {
    const runtimeUrl =
      typeof window !== "undefined" && window.location?.origin
        ? `${window.location.origin}/vacantes/${jobId}`
        : publicUrl;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(runtimeUrl);
      } else {
        const tempInput = document.createElement("textarea");
        tempInput.value = runtimeUrl;
        tempInput.setAttribute("readonly", "");
        tempInput.style.position = "fixed";
        tempInput.style.opacity = "0";
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);
      }

      setCopied(true);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        setCopied(false);
      }, 2500);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  if (variant === "compact") {
    return (
      <div className="inline-flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={handleCopyLink}
          aria-label={
            copied
              ? "Enlace público copiado"
              : `Copiar enlace público de ${jobTitle}`
          }
          className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer ${
            copied
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-white border-slate-200 text-slate-700 hover:border-[#005DA4] hover:text-[#0B3B70]"
          }`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
              <span>Enlace copiado</span>
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
              <span>Copiar enlace</span>
            </>
          )}
        </button>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Compartir vacante ${jobTitle} por WhatsApp`}
          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
        >
          <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
          <span>WhatsApp</span>
        </a>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
      <button
        type="button"
        onClick={handleCopyLink}
        aria-label={
          copied
            ? "Enlace público copiado al portapapeles"
            : `Copiar enlace público de ${jobTitle}`
        }
        className={`w-full min-h-[40px] px-4 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer ${
          copied
            ? "bg-emerald-50 border-emerald-300 text-emerald-800"
            : "bg-white border-slate-300 text-slate-700 hover:border-[#005DA4] hover:text-[#0B3B70]"
        }`}
      >
        {copied ? (
          <>
            <Check className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            <span>Enlace copiado</span>
          </>
        ) : (
          <>
            <Link2 className="w-4 h-4 text-[#005DA4] shrink-0" strokeWidth={1.75} />
            <span>Copiar enlace</span>
          </>
        )}
      </button>

      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Compartir vacante ${jobTitle} por WhatsApp`}
        className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
      >
        <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
        <span>Compartir en WhatsApp</span>
      </a>
    </div>
  );
}
