/** ApplyZen mark: solid accent tile, white form lines, yellow bolt. The tile shade follows the theme. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden className="shrink-0">
      <rect width="128" height="128" rx="28" fill="var(--lv, var(--accent))" />
      <rect x="20" y="42" width="88" height="24" rx="9" fill="none" stroke="#fff" strokeWidth="9" />
      <rect x="20" y="80" width="56" height="24" rx="9" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="9" />
      <path d="M84 12L54 60h20l-8 36 38-52H80z" fill="#FFD23F" stroke="var(--lv, var(--accent))" strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}
