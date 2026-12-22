export function CyberTrayWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand-wordmark font-brand ${className}`}>
      <span className="brand-wordmark__prefix">Cyber</span>
      <span className="brand-wordmark__suffix">Tray</span>
    </span>
  );
}

export default function CyberTrayLogo({
  className = "w-6 h-6",
  animated = false,
  alt = "CyberTray",
}: {
  className?: string;
  animated?: boolean;
  alt?: string;
}) {
  const hasLabel = Boolean(alt);
  return (
    <div className={`relative ${className} flex items-center justify-center p-0.5`} style={animated ? { animation: 'spin 12s linear infinite' } : undefined}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1903 1903"
        fillRule="evenodd"
        clipRule="evenodd"
        className="w-full h-full block"
        focusable="false"
        role={hasLabel ? 'img' : undefined}
        aria-label={hasLabel ? alt : undefined}
        aria-hidden={hasLabel ? undefined : true}
      >
        <path
          fill="var(--brand-base, #11161f)"
          d="M419 41l1065 0c208,0 378,170 378,378l0 1065c0,208 -170,378 -378,378l-1065 0c-208,0 -378,-170 -378,-378l0 -1065c0,-208 170,-378 378,-378z"
        />
        <path
          fill="var(--brand-tab, #7bc6d4)"
          fillRule="nonzero"
          d="M1484 82l-1065 0 0 -82 1065 0 0 0 0 82zm419 337l-82 0 0 0 -1 -18 -1 -17 -2 -16 -3 -17 -4 -16 -4 -16 -6 -16 -6 -15 -7 -15 -7 -15 -8 -14 -9 -13 -9 -14 -10 -12 -11 -13 -11 -11 -12 -11 -12 -11 -13 -10 -13 -10 -14 -8 -14 -8 -15 -8 -14 -7 -16 -6 -15 -5 -16 -5 -16 -3 -17 -3 -17 -2 -17 -2 -17 0 0 -82 21 1 22 1 21 3 20 4 20 4 20 6 20 7 19 7 18 9 18 9 18 10 17 11 16 12 16 12 15 13 15 14 14 15 13 15 12 16 12 16 11 17 10 17 9 19 9 18 7 19 7 19 6 20 4 21 4 20 3 21 1 21 1 22 0 0zm-82 1065l0 -1065 82 0 0 1065 0 0 -82 0zm-337 419l0 -82 0 0 17 -1 17 -1 17 -2 17 -3 16 -4 16 -4 15 -6 16 -6 14 -7 15 -7 14 -8 14 -9 13 -9 13 -10 12 -11 12 -11 11 -12 11 -12 10 -13 9 -13 9 -14 8 -14 7 -14 7 -15 6 -16 6 -15 4 -16 4 -16 3 -17 2 -17 1 -17 1 -17 82 0 -1 21 -1 21 -3 21 -4 21 -4 20 -6 20 -7 19 -7 19 -9 19 -9 18 -10 18 -11 17 -12 16 -12 16 -13 15 -14 15 -15 13 -15 14 -16 12 -16 12 -17 11 -18 10 -18 9 -18 8 -19 8 -20 7 -20 5 -20 5 -20 4 -21 2 -22 2 -21 1 0 0zm-1065 -82l1065 0 0 82 -1065 0 0 0 0 -82zm-419 -337l82 0 0 0 1 17 1 17 2 17 3 17 4 16 4 16 6 15 6 16 6 15 8 14 8 14 9 14 9 13 10 13 11 12 11 12 12 11 12 11 13 10 13 9 14 9 14 8 14 7 15 7 15 6 16 6 16 4 16 4 17 3 17 2 17 1 17 1 0 82 -22 -1 -21 -2 -21 -2 -20 -4 -21 -5 -19 -5 -20 -7 -19 -8 -19 -8 -18 -9 -17 -10 -17 -11 -16 -12 -16 -12 -16 -14 -14 -13 -14 -15 -13 -15 -13 -16 -11 -16 -11 -17 -10 -18 -10 -18 -8 -19 -7 -19 -7 -19 -6 -20 -4 -20 -4 -21 -3 -21 -1 -21 -1 -21 0 0zm82 -1065l0 1065 -82 0 0 -1065 0 0 82 0zm337 -419l0 82 0 0 -17 0 -17 2 -17 2 -17 3 -16 3 -16 5 -16 5 -15 6 -15 7 -14 8 -14 8 -14 8 -13 10 -13 10 -12 11 -12 11 -11 11 -11 13 -10 12 -9 14 -9 13 -8 14 -8 15 -6 15 -6 15 -6 16 -4 16 -4 16 -3 17 -2 16 -1 17 -1 18 -82 0 1 -22 1 -21 3 -21 4 -20 4 -21 6 -20 7 -19 7 -19 8 -18 10 -19 10 -17 11 -17 11 -16 13 -16 13 -15 14 -15 14 -14 16 -13 16 -12 16 -12 17 -11 17 -10 18 -9 19 -9 19 -7 20 -7 19 -6 21 -4 20 -4 21 -3 21 -1 22 -1 0 0z"
        />
        <path
          fill="var(--brand-bright, #5fd4e8)"
          fillRule="nonzero"
          d="M1395 1394l154 0c13,0 19,-7 19,-19l0 -102c0,-12 -6,-18 -19,-18l-154 0 0 -155c0,-12 -7,-19 -20,-19l-101 0c-12,0 -19,7 -19,19l0 155 -158 0c-12,0 -19,6 -19,18l0 102c0,12 7,19 19,19l158 0 0 157c0,12 7,19 19,19l101 0c13,0 20,-7 20,-19l0 -157z"
        />
        <rect fill="var(--brand-mid, #249bb3)" x="1074" y="335" width="491" height="491" rx="119" ry="119" />
        <rect fill="var(--brand-mid, #249bb3)" x="334" y="335" width="491" height="491" rx="119" ry="119" />
        <rect fill="var(--brand-mid, #249bb3)" x="334" y="1082" width="491" height="491" rx="119" ry="119" />
      </svg>
    </div>
  );
}
