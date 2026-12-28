interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  showWordmark?: boolean;
  hideSubtitleOnMobile?: boolean;
  className?: string;
}

const SIZE_CONFIG = {
  sm: {
    px: 32,
    imgClass: "w-8 h-8",
    wordmarkClass: "text-sm sm:text-[15px]",
    gapClass: "gap-2",
  },
  md: {
    px: 36,
    imgClass: "w-9 h-9",
    wordmarkClass: "text-base sm:text-lg",
    gapClass: "gap-2 sm:gap-2.5",
  },
  lg: {
    px: 44,
    imgClass: "w-11 h-11",
    wordmarkClass: "text-lg sm:text-xl",
    gapClass: "gap-2.5",
  },
} as const;

export function BrandLogo({
  size = "md",
  subtitle,
  showWordmark = true,
  hideSubtitleOnMobile = false,
  className = "",
}: BrandLogoProps) {
  const { px, imgClass, wordmarkClass, gapClass } = SIZE_CONFIG[size];

  return (
    <span
      className={`inline-flex items-center ${gapClass} min-w-0 select-none ${className}`.trim()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/logo-oficial.png"
        alt="FuerzaVerificada"
        width={px}
        height={px}
        className={`${imgClass} shrink-0 object-contain`}
      />
      {showWordmark && (
        <span className="flex flex-col min-w-0 text-left">
          <span
            className={`${wordmarkClass} font-bold tracking-tight leading-none text-slate-900 whitespace-nowrap truncate`}
          >
            Fuerza<span className="text-[#005DA4]">Verificada</span>
          </span>
          {subtitle && (
            <span
              className={`${
                hideSubtitleOnMobile ? "hidden sm:block" : "block"
              } text-[10px] font-semibold uppercase tracking-wider text-slate-500 leading-none mt-1 whitespace-nowrap truncate`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
