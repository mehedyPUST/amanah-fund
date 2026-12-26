/**
 * Static full-viewport geometric Islamic architectural backdrop shared across
 * the entire app (public pages, auth screens, dashboard, and loading/error views).
 * Rendered once in RootLayout as a fixed GPU-composited layer behind scrolling content.
 */
export function AmanahAmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="amanah-app-backdrop pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none print:hidden [transform:translateZ(0)]"
    >
      {/* Theme-aware layered gradient base harmonized with all 3 themes */}
      <div className="absolute inset-0 bg-[linear-gradient(155deg,#f4fbf8_0%,#eaf5f0_48%,#dfefe8_100%)] dark:bg-[linear-gradient(155deg,#001118_0%,#001e2b_52%,#012a26_100%)] classic:bg-[linear-gradient(155deg,#f8f8fa_0%,#f2f0f3_48%,#f6ece4_100%)] transition-colors duration-300" />

      {/* Soft celestial & corner ambient glows scaled to viewport */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_8%_0%,rgba(16,185,129,0.14)_0%,transparent_62%),radial-gradient(ellipse_55%_45%_at_92%_6%,rgba(212,170,72,0.11)_0%,transparent_62%),radial-gradient(ellipse_60%_45%_at_50%_100%,rgba(4,120,87,0.1)_0%,transparent_66%)] dark:bg-[radial-gradient(ellipse_62%_50%_at_8%_0%,rgba(0,237,100,0.09)_0%,transparent_62%),radial-gradient(ellipse_54%_46%_at_92%_6%,rgba(229,193,93,0.09)_0%,transparent_62%),radial-gradient(ellipse_56%_48%_at_50%_100%,rgba(0,104,74,0.18)_0%,transparent_68%)] classic:bg-[radial-gradient(ellipse_58%_48%_at_8%_0%,rgba(248,86,6,0.085)_0%,transparent_60%),radial-gradient(ellipse_52%_44%_at_92%_6%,rgba(217,119,6,0.095)_0%,transparent_62%),radial-gradient(ellipse_55%_44%_at_50%_100%,rgba(248,86,6,0.065)_0%,transparent_66%)] transition-colors duration-300" />

      {/* Full-viewport subtle mashrabiya / Rub el Hizb 8-pointed star tile pattern */}
      <svg
        className="absolute inset-0 w-full h-full opacity-[0.048] dark:opacity-[0.062] classic:opacity-[0.045] text-[#047857] dark:text-[#71f6a8] classic:text-[#c2410c]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="amanahAppMashrabiyaTile"
            width="72"
            height="72"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M36 0 L72 36 L36 72 L0 36 Z"
              stroke="currentColor"
              strokeWidth="0.65"
              fill="none"
            />
            <rect
              x="20"
              y="20"
              width="32"
              height="32"
              stroke="currentColor"
              strokeWidth="0.65"
              fill="none"
            />
            <rect
              x="20"
              y="20"
              width="32"
              height="32"
              transform="rotate(45 36 36)"
              stroke="currentColor"
              strokeWidth="0.65"
              fill="none"
            />
            <circle cx="36" cy="36" r="5" stroke="currentColor" strokeWidth="0.55" fill="none" />
            <circle cx="0" cy="0" r="3" stroke="currentColor" strokeWidth="0.5" fill="none" />
            <circle cx="72" cy="0" r="3" stroke="currentColor" strokeWidth="0.5" fill="none" />
            <circle cx="0" cy="72" r="3" stroke="currentColor" strokeWidth="0.5" fill="none" />
            <circle cx="72" cy="72" r="3" stroke="currentColor" strokeWidth="0.5" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#amanahAppMashrabiyaTile)" />
      </svg>

      {/* Top-right 12-pointed Islamic girih rosette medallion */}
      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="absolute -top-24 -right-24 w-[280px] h-[280px] sm:w-[420px] sm:h-[420px] lg:w-[500px] lg:h-[500px] opacity-[0.09] dark:opacity-[0.13] classic:opacity-[0.08] text-[#047857] dark:text-[#71f6a8] classic:text-[#d9480f]"
      >
        <g stroke="currentColor" strokeWidth="1.05">
          <rect x="78" y="78" width="204" height="204" />
          <rect x="78" y="78" width="204" height="204" transform="rotate(45 180 180)" />
          <rect x="108" y="108" width="144" height="144" />
          <rect x="108" y="108" width="144" height="144" transform="rotate(45 180 180)" />
          <circle cx="180" cy="180" r="144" strokeDasharray="3 5" />
          <circle cx="180" cy="180" r="102" />
          <circle cx="180" cy="180" r="48" />
          <path d="M180 20 L205 155 L340 180 L205 205 L180 340 L155 205 L20 180 L155 155 Z" />
          <path
            d="M180 20 L205 155 L340 180 L205 205 L180 340 L155 205 L20 180 L155 155 Z"
            transform="rotate(45 180 180)"
          />
          <circle cx="180" cy="180" r="18" />
        </g>
      </svg>

      {/* Softer mirrored rosette accent on bottom-left */}
      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="hidden sm:block absolute -bottom-32 -left-28 w-[340px] h-[340px] lg:w-[440px] lg:h-[440px] opacity-[0.06] dark:opacity-[0.09] classic:opacity-[0.055] text-[#047857] dark:text-[#71f6a8] classic:text-[#b45309]"
      >
        <g stroke="currentColor" strokeWidth="1">
          <rect x="78" y="78" width="204" height="204" />
          <rect x="78" y="78" width="204" height="204" transform="rotate(45 180 180)" />
          <circle cx="180" cy="180" r="144" strokeDasharray="4 6" />
          <circle cx="180" cy="180" r="96" />
          <path d="M180 20 L205 155 L340 180 L205 205 L180 340 L155 205 L20 180 L155 155 Z" />
        </g>
      </svg>

      {/* Subtle pointed Islamic ogee arch framing the viewport softly */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="absolute inset-0 w-full h-full opacity-[0.055] dark:opacity-[0.08] classic:opacity-[0.05] text-[#047857] dark:text-[#71f6a8] classic:text-[#b45309]"
      >
        <path
          d="M280 900 L280 470 C280 260 510 150 720 65 C930 150 1160 260 1160 470 L1160 900"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M312 900 L312 480 C312 288 528 186 720 108 C912 186 1128 288 1128 480 L1128 900"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeDasharray="5 6"
        />
        <path d="M720 53 L729 65 L720 77 L711 65 Z" fill="currentColor" />
      </svg>

      {/* Delicate crescent moon (Hilal) & faint stars in the upper-left sky */}
      <svg
        viewBox="0 0 180 130"
        fill="none"
        className="hidden md:block absolute top-14 left-[7%] w-[132px] h-[96px] opacity-[0.16] dark:opacity-[0.24] classic:opacity-[0.14] text-[#b8892b] dark:text-[#e5c15d] classic:text-[#d97706]"
      >
        <defs>
          <mask id="amanahAppSkyHilalMask">
            <rect width="180" height="130" fill="white" />
            <circle cx="101" cy="40" r="21" fill="black" />
          </mask>
        </defs>
        <circle cx="92" cy="46" r="24" fill="currentColor" mask="url(#amanahAppSkyHilalMask)" />
        <path
          d="M111 26 L113.2 31.8 L119 34 L113.2 36.2 L111 42 L108.8 36.2 L103 34 L108.8 31.8 Z"
          fill="currentColor"
        />
        <path
          d="M44 42 L45.6 46.4 L50 48 L45.6 49.6 L44 54 L42.4 49.6 L38 48 L42.4 46.4 Z"
          fill="currentColor"
          opacity="0.72"
        />
        <circle cx="148" cy="22" r="1.8" fill="currentColor" opacity="0.68" />
        <circle cx="28" cy="70" r="1.4" fill="currentColor" opacity="0.58" />
        <circle cx="140" cy="72" r="1.5" fill="currentColor" opacity="0.52" />
      </svg>

      {/* Soft serene mosque domes & slender minarets skyline anchored along bottom viewport edge */}
      <svg
        viewBox="0 0 1200 220"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="absolute bottom-0 inset-x-0 w-full h-[140px] sm:h-[185px] lg:h-[220px] opacity-[0.06] dark:opacity-[0.095] classic:opacity-[0.055] text-[#047857] dark:text-[#71f6a8] classic:text-[#b45309]"
      >
        <defs>
          <mask id="amanahAppDomeFinialsMask">
            <rect width="1200" height="220" fill="white" />
            <circle cx="144" cy="96" r="3.6" fill="black" />
            <circle cx="372.6" cy="23" r="5.3" fill="black" />
            <circle cx="838" cy="76" r="3.9" fill="black" />
          </mask>
        </defs>
        <g fill="currentColor" mask="url(#amanahAppDomeFinialsMask)">
          <rect x="66" y="72" width="12" height="148" />
          <rect x="62" y="96" width="20" height="4" rx="1" />
          <path d="M66 72 L72 48 L78 72 Z" />
          <circle cx="72" cy="44" r="2.2" />

          <rect x="86" y="168" width="110" height="52" />
          <path d="M108 168 C108 138 132 124 142 114 C152 124 176 138 176 168 Z" />
          <line x1="142" y1="104" x2="142" y2="115" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="142" cy="98" r="4.5" />

          <rect x="240" y="150" width="260" height="70" />
          <rect x="220" y="54" width="16" height="166" />
          <rect x="215" y="84" width="26" height="5" rx="1" />
          <rect x="217" y="122" width="22" height="4" rx="1" />
          <path d="M220 54 L228 24 L236 54 Z" />
          <circle cx="228" cy="20" r="2.5" />

          <rect x="504" y="58" width="16" height="162" />
          <rect x="499" y="88" width="26" height="5" rx="1" />
          <rect x="501" y="125" width="22" height="4" rx="1" />
          <path d="M504 58 L512 28 L520 58 Z" />
          <circle cx="512" cy="24" r="2.5" />

          <path d="M254 150 C254 126 274 114 282 106 C290 114 310 126 310 150 Z" />
          <path d="M430 150 C430 126 450 114 458 106 C466 114 486 126 486 150 Z" />

          <path d="M302 152 C292 108 336 74 370 50 C404 74 448 108 438 152 Z" />
          <rect x="314" y="144" width="112" height="10" />
          <line x1="370" y1="36" x2="370" y2="52" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="370" cy="43" r="3" />
          <circle cx="370" cy="26" r="6.5" />

          <rect x="520" y="182" width="160" height="38" />
          <rect x="0" y="188" width="1200" height="32" opacity="0.55" />

          <rect x="740" y="164" width="210" height="56" />
          <path d="M786 164 C786 128 820 110 836 96 C852 110 886 128 886 164 Z" />
          <line x1="836" y1="84" x2="836" y2="97" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="836" cy="78" r="4.8" />
          <rect x="970" y="96" width="14" height="124" />
          <rect x="966" y="120" width="22" height="4" rx="1" />
          <path d="M970 96 L977 72 L984 96 Z" />
          <circle cx="977" cy="68" r="2.2" />

          <path d="M1045 188 C1045 154 1072 138 1084 128 C1096 138 1123 154 1123 188 Z" />
          <rect x="1144" y="122" width="10" height="98" />
          <path d="M1144 122 L1149 102 L1154 122 Z" />
        </g>

        <g
          className="text-white/55 dark:text-[#001e2b]/65 classic:text-[#fff5ec]/65"
          fill="currentColor"
        >
          <path d="M352 220 L352 186 Q370 162 388 186 L388 220 Z" />
          <path d="M318 220 L318 194 Q329 178 340 194 L340 220 Z" />
          <path d="M400 220 L400 194 Q411 178 422 194 L422 220 Z" />
          <path d="M270 220 L270 196 Q280 182 290 196 L290 220 Z" />
          <path d="M450 220 L450 196 Q460 182 470 196 L470 220 Z" />
          <path d="M132 220 L132 198 Q142 184 152 198 L152 220 Z" />
          <path d="M824 220 L824 192 Q836 175 848 192 L848 220 Z" />
        </g>
      </svg>

      {/* Bottom edge fine geometric border trim */}
      <svg
        className="hidden sm:block absolute bottom-0 inset-x-0 w-full h-[14px] opacity-[0.12] dark:opacity-[0.16] classic:opacity-[0.11] text-[#b8892b] dark:text-[#71f6a8] classic:text-[#d9480f]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="amanahAppBorderTrim"
            width="28"
            height="14"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 14 L14 2 L28 14" stroke="currentColor" strokeWidth="0.9" fill="none" />
            <path d="M14 5 L17 9 L14 13 L11 9 Z" fill="currentColor" opacity="0.65" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#amanahAppBorderTrim)" />
      </svg>
    </div>
  );
}
