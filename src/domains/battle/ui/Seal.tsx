export function Seal() {
  return (
    <svg className="seal" viewBox="0 0 240 100" fill="url(#metal)" aria-hidden="true">
      <defs>
        <linearGradient id="metal" x1="0%" x2="34%" y1="0%" y2="100%">
          <stop stopColor="#ba8444" />
          <stop offset=".42" stopColor="#ffebb1" />
          <stop offset=".75" stopColor="#d7a663" />
          <stop offset="1" stopColor="#a4763e" />
        </linearGradient>
        <g id="leaf">
          <path d="M119 91 Q69 88 59 32 Q73 85 119 89" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = 0.13 + i * 0.182
            return (
              <path
                key={i}
                transform={
                  'translate(' +
                  (119 - 61 * Math.cos(a)) +
                  ' ' +
                  (28 + 61 * Math.sin(a)) +
                  ') rotate(' +
                  -a * 57 +
                  ')'
                }
                d="M0 3Q-11 -3 -10 -15Q-2 -11 0 3M2 3 Q-1 -10 9 -16Q9 -5 2 3"
              />
            )
          })}
          <path d="M3 55L47 54L54 55L47 56ZM36 59L54 59L46 60Z" />
        </g>
      </defs>
      <use href="#leaf" />
      <use href="#leaf" transform="translate(240,0) scale(-1,1)" />
      <path d="M120 3L128 17L120 26L112 17ZM85 30L104 44L120 22L136 44L155 30L145 61Q120 55 95 61ZM96 64Q120 58 144 64L143 70Q120 65 97 70ZM120 83L126 90L120 97L114 90Z" />
      <path
        fill="#553521"
        d="M120 36L125 46L120 53L115 46ZM98 46L104 51L103 55L99 54ZM142 46L136 51L137 55L141 54Z"
      />
      <circle cx="85" cy="29" r="3" />
      <circle cx="155" cy="29" r="3" />
    </svg>
  )
}
