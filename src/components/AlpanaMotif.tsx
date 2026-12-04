interface AlpanaProps {
  className?: string;
}

/**
 * Geometric 8-petal Alpana lotus mandala watermark for hero & modal backdrops.
 */
export function AlpanaMandala({ className = 'w-64 h-64' }: AlpanaProps) {
  const petals = [0, 45, 90, 135, 180, 225, 270, 315];

  return (
    <svg
      viewBox="0 0 200 200"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="100"
        cy="100"
        r="92"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeDasharray="4 5"
      />
      <circle cx="100" cy="100" r="78" stroke="currentColor" strokeWidth="1" />
      <circle cx="100" cy="100" r="26" stroke="currentColor" strokeWidth="1.25" />
      <circle cx="100" cy="100" r="9" fill="currentColor" fillOpacity="0.35" />

      {petals.map((deg) => (
        <g key={deg} transform={`rotate(${deg} 100 100)`}>
          <path
            d="M100 26 C113 46, 113 62, 100 74 C87 62, 87 46, 100 26 Z"
            stroke="currentColor"
            strokeWidth="1.35"
          />
          <path
            d="M100 14 L103.5 21 L100 25 L96.5 21 Z"
            fill="currentColor"
            fillOpacity="0.55"
          />
          <circle cx="100" cy="52" r="2.2" fill="currentColor" fillOpacity="0.6" />
        </g>
      ))}
    </svg>
  );
}

/**
 * Repeating scalloped Alpana border strip inspired by traditional Bengal floor art.
 */
export function AlpanaBorderStrip({ className = 'w-full h-5' }: AlpanaProps) {
  return (
    <svg
      viewBox="0 0 480 20"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M0 10 Q15 2 30 10 T60 10 T90 10 T120 10 T150 10 T180 10 T210 10 T240 10 T270 10 T300 10 T330 10 T360 10 T390 10 T420 10 T450 10 T480 10"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      {Array.from({ length: 16 }).map((_, idx) => (
        <circle
          key={idx}
          cx={15 + idx * 30}
          cy={10}
          r={2}
          fill="currentColor"
          fillOpacity="0.7"
        />
      ))}
    </svg>
  );
}