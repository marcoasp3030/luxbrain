/** LUX Executive — modelo padrão do assistente flutuante. */
export default function LuxExecutiveBot({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 118 150" aria-hidden="true">
      <defs>
        <linearGradient id="luxExecShell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="46%" stopColor="#F4F2EE" />
          <stop offset="100%" stopColor="#D6CFDD" />
        </linearGradient>
        <linearGradient id="luxExecSuit" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3E3058" />
          <stop offset="60%" stopColor="#2E2340" />
          <stop offset="100%" stopColor="#221A2C" />
        </linearGradient>
        <radialGradient id="luxExecVisor" cx="38%" cy="28%" r="82%">
          <stop offset="0%" stopColor="#4A3A66" />
          <stop offset="58%" stopColor="#2E2340" />
          <stop offset="100%" stopColor="#1B1424" />
        </radialGradient>
        <linearGradient id="luxExecGloss" x1="0" y1="0" x2="0.34" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.26" />
          <stop offset="58%" stopColor="#FFFFFF" stopOpacity="0.03" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="luxExecShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#1A1520" stopOpacity="0.22" />
          <stop offset="70%" stopColor="#1A1520" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#1A1520" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="59" cy="142" rx="26" ry="5" fill="url(#luxExecShadow)" />

      <g className="lux-exec-rig">
        <g className="lux-exec-armL">
          <rect x="20" y="103" width="14" height="9.5" rx="4.75" fill="url(#luxExecSuit)" />
          <rect x="30.5" y="103" width="3.5" height="9.5" rx="1.75" fill="#F4F2EE" opacity="0.9" />
        </g>
        <g className="lux-exec-armR">
          <rect x="84" y="103" width="14" height="9.5" rx="4.75" fill="url(#luxExecSuit)" />
          <rect x="84" y="103" width="3.5" height="9.5" rx="1.75" fill="#F4F2EE" opacity="0.9" />
        </g>

        <g className="lux-exec-torso">
          <path
            d="M48 90h22c9.6 0 17.5 6.4 17.5 14.3V126a5 5 0 0 1-5 5H35a5 5 0 0 1-5-5v-21.7C30 96.4 37.9 90 47.5 90z"
            fill="url(#luxExecSuit)"
          />
          <path d="M48.5 90.4 59 105.5 69.5 90.4l5.4 2.1L59 114.5 43.1 92.5z" fill="#F7F5F2" />
          <path d="M48.5 90.4 59 105.5l-5 2.6-8.4-15.4z" fill="#CFC4DB" opacity="0.55" />
          <path d="M69.5 90.4 59 105.5l5 2.6 8.4-15.4z" fill="#CFC4DB" opacity="0.55" />
          <path d="M55.6 106.2h6.8l-1.2 13-2.2 2.6-2.2-2.6z" fill="#4A3A66" />
          <circle className="lux-exec-core" cx="47.6" cy="99.4" r="2" fill="#C9A24B" />
        </g>

        <g className="lux-exec-head">
          <rect x="53" y="76" width="12" height="12" rx="4" fill="#CFC4DB" />
          <rect x="32" y="26" width="54" height="56" rx="17" fill="url(#luxExecShell)" />
          <rect
            x="33.3"
            y="27.3"
            width="51.4"
            height="53.4"
            rx="15.8"
            fill="none"
            stroke="#C9A24B"
            strokeWidth="0.7"
            opacity="0.45"
          />
          <path
            d="M39 30q13-5 27-1"
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
            opacity="0.45"
          />
          <rect x="36" y="42" width="46" height="24" rx="12" fill="url(#luxExecVisor)" />
          <g className="lux-exec-brows">
            <rect x="45" y="46.6" width="10" height="1.8" rx="0.9" fill="#A594BD" opacity="0.75" />
            <rect x="63" y="46.6" width="10" height="1.8" rx="0.9" fill="#A594BD" opacity="0.75" />
          </g>
          <g className="lux-exec-eyes">
            <rect className="lux-exec-eyeL" x="47" y="52" width="6" height="10" rx="3" fill="#E9E2F0" />
            <rect className="lux-exec-eyeR" x="65" y="52" width="6" height="10" rx="3" fill="#E9E2F0" />
          </g>
          <rect x="36" y="42" width="46" height="24" rx="12" fill="url(#luxExecGloss)" />
          <path
            d="M50 73 Q59 74.5 68 73"
            stroke="#A594BD"
            strokeWidth="1.4"
            fill="none"
            strokeLinecap="round"
            opacity="0.3"
          />
          <g className="lux-exec-antenna">
            <path
              d="M43 22.5Q59 14.5 75 22.5"
              stroke="#C9A24B"
              strokeWidth="1"
              fill="none"
              strokeLinecap="round"
              opacity="0.5"
            />
            <circle className="lux-exec-tip" cx="59" cy="17.6" r="2.5" fill="#C9A24B" />
          </g>
        </g>
      </g>
    </svg>
  )
}
