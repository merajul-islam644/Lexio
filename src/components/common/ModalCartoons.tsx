/** Animated cartoons for the "Got it" modals — one per modal's goal, drawn
 *  purely as inline SVG on the theme tokens (light and dark both suit
 *  them), with every animation dropped under prefers-reduced-motion. */

const GOTIT_STYLE = `
  @keyframes gotit-bob { from { transform: translateY(0); } to { transform: translateY(-5px); } }
  @keyframes gotit-flip { 0%, 18% { transform: rotateY(0deg); } 40%, 62% { transform: rotateY(-155deg); } 85%, 100% { transform: rotateY(0deg); } }
  @keyframes gotit-shake { 0%, 86%, 100% { transform: rotate(0deg); } 88% { transform: rotate(-9deg); } 90% { transform: rotate(8deg); } 92% { transform: rotate(-6deg); } 94% { transform: rotate(4deg); } 96% { transform: rotate(-2deg); } }
  @keyframes gotit-climb { 0% { transform: translate(22px, 78px); opacity: 0; } 8% { opacity: 1; } 28% { transform: translate(30px, 58px); } 45% { transform: translate(58px, 58px); } 62% { transform: translate(66px, 40px); } 78% { transform: translate(92px, 40px); } 88% { opacity: 1; } 100% { transform: translate(92px, 40px); opacity: 0; } }
  @keyframes gotit-twinkle { 0%, 100% { opacity: 0.15; transform: scale(0.8); } 50% { opacity: 1; transform: scale(1.15); } }
  @keyframes gotit-check-pop { 0% { transform: scale(0); } 55% { transform: scale(1.22); } 78% { transform: scale(0.94); } 100% { transform: scale(1); } }
  @keyframes gotit-pop-a { 0% { transform: translate(0px, 0px) scale(0.3) rotate(0deg); opacity: 0; } 18% { opacity: 1; } 62% { opacity: 1; } 100% { transform: translate(15px, -15px) scale(1) rotate(150deg); opacity: 0; } }
  @keyframes gotit-pop-b { 0% { transform: translate(0px, 0px) scale(0.3) rotate(0deg); opacity: 0; } 18% { opacity: 1; } 62% { opacity: 1; } 100% { transform: translate(-16px, -11px) scale(1) rotate(-130deg); opacity: 0; } }
  @keyframes gotit-pop-c { 0% { transform: translate(0px, 0px) scale(0.3) rotate(0deg); opacity: 0; } 18% { opacity: 1; } 62% { opacity: 1; } 100% { transform: translate(13px, 13px) scale(1) rotate(110deg); opacity: 0; } }
  .gotit-bob { animation: gotit-bob 3s ease-in-out infinite alternate; }
  .gotit-flip { transform-box: fill-box; transform-origin: left center; animation: gotit-flip 4.8s ease-in-out infinite; }
  .gotit-shake { transform-box: fill-box; transform-origin: center; animation: gotit-shake 4.8s ease-in-out infinite; }
  .gotit-climb { animation: gotit-climb 3s ease-in-out infinite; }
  .gotit-twinkle { transform-box: fill-box; transform-origin: center; animation: gotit-twinkle 2.2s ease-in-out infinite; }
  .gotit-check-pop { transform-box: fill-box; transform-origin: center; animation: gotit-check-pop 0.9s cubic-bezier(0.34, 1.4, 0.64, 1) both; }
  .gotit-pop { transform-box: fill-box; transform-origin: center; animation: gotit-pop-a 2.4s ease-out infinite; }
  .gotit-pop-b { animation-name: gotit-pop-b; }
  .gotit-pop-c { animation-name: gotit-pop-c; }
  @media (prefers-reduced-motion: reduce) {
    .gotit-art, .gotit-art *, .gotit-art *::before, .gotit-art *::after { animation: none !important; }
  }
`;

/** The read-locked modal's cartoon: an open book whose page turns while a
 *  waiting lock wiggles on it — "the lesson first, then the reading." */
export function LessonFirstCartoon() {
  return (
    <div aria-hidden="true" className="gotit-art shrink-0 select-none">
      <style>{GOTIT_STYLE}</style>
      <svg width="84" height="70" viewBox="0 0 120 100" fill="none" role="presentation">
        <g fill="var(--accent-strong)">
          <path className="gotit-twinkle" style={{ animationDelay: '0s' }} transform="translate(14 18)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
          <path className="gotit-twinkle" style={{ animationDelay: '1.1s' }} transform="translate(108 14)" d="M0 -4 L1.2 -1.2 L4 0 L1.2 1.2 L0 4 L-1.2 1.2 L-4 0 L-1.2 -1.2 Z" />
          <path className="gotit-twinkle" style={{ animationDelay: '1.7s' }} transform="translate(104 72)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
        </g>
        <g className="gotit-bob" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          {/* the open book — pages ride surface2, one step above the dialog's
              own surface, and fg3 strokes keep every edge visible in dark */}
          <path d="M60 28 Q40 16 16 24 L16 70 Q40 62 60 74 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" />
          <path d="M60 28 Q80 16 104 24 L104 70 Q80 62 60 74 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" />
          <g stroke="var(--fg3)" strokeWidth="2.4" strokeLinecap="round">
            <path d="M26 34 L50 40" />
            <path d="M26 42 L50 48" />
            <path d="M26 50 L44 55" />
          </g>
          {/* the turning page — rotates around the spine */}
          <path className="gotit-flip" d="M60 28 Q78 18 98 24 L98 64 Q78 58 60 68 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" opacity="0.95" />
          {/* the waiting lock — wiggles until the lesson exists */}
          <g className="gotit-shake">
            <rect x="86" y="30" width="20" height="16" rx="4" fill="var(--warning-strong)" />
            <path d="M90 30 L90 24 A6 6 0 0 1 102 24 L102 30" fill="none" stroke="var(--warning-strong)" strokeWidth="3.4" />
            <circle cx="96" cy="37" r="2.6" fill="var(--surface2)" />
          </g>
          <path d="M60 28 L60 74" stroke="var(--fg3)" strokeWidth="2" />
        </g>
      </svg>
    </div>
  );
}

/** The lesson-ready modal's cartoon: the same open book with its turning
 *  page, but the waiting lock is gone — a settled check sits where it used
 *  to: "today's lesson exists, nothing left to build." */
export function LessonReadyCartoon() {
  return (
    <div aria-hidden="true" className="gotit-art shrink-0 select-none">
      <style>{GOTIT_STYLE}</style>
      <svg width="84" height="70" viewBox="0 0 120 100" fill="none" role="presentation">
        <g fill="var(--accent-strong)">
          <path className="gotit-twinkle" style={{ animationDelay: '0s' }} transform="translate(14 18)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
          <path className="gotit-twinkle" style={{ animationDelay: '1.1s' }} transform="translate(108 14)" d="M0 -4 L1.2 -1.2 L4 0 L1.2 1.2 L0 4 L-1.2 1.2 L-4 0 L-1.2 -1.2 Z" />
          <path className="gotit-twinkle" style={{ animationDelay: '1.7s' }} transform="translate(104 72)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
        </g>
        <g className="gotit-bob" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          <path d="M60 28 Q40 16 16 24 L16 70 Q40 62 60 74 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" />
          <path d="M60 28 Q80 16 104 24 L104 70 Q80 62 60 74 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" />
          <g stroke="var(--fg3)" strokeWidth="2.4" strokeLinecap="round">
            <path d="M26 34 L50 40" />
            <path d="M26 42 L50 48" />
            <path d="M26 50 L44 55" />
          </g>
          <path className="gotit-flip" d="M60 28 Q78 18 98 24 L98 64 Q78 58 60 68 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" opacity="0.95" />
          {/* the settled check — where the lock used to wait */}
          <circle cx="96" cy="38" r="11" fill="var(--accent-strong)" />
          <path d="M91 38 L95 42 L102 34" fill="none" stroke="var(--surface2)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M60 28 L60 74" stroke="var(--fg3)" strokeWidth="2" />
        </g>
      </svg>
    </div>
  );
}

/** The lesson-complete celebration: the finished book wearing a big check
 *  badge that pops in while confetti drifts around it — "you finished;
 *  go again right now?" */
export function LessonCompleteCartoon() {
  return (
    <div aria-hidden="true" className="gotit-art shrink-0 select-none">
      <style>{GOTIT_STYLE}</style>
      <svg width="84" height="70" viewBox="0 0 120 100" fill="none" role="presentation">
        <g className="gotit-bob" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          {/* the finished open book */}
          <path d="M60 28 Q40 16 16 24 L16 70 Q40 62 60 74 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" />
          <path d="M60 28 Q80 16 104 24 L104 70 Q80 62 60 74 Z" fill="var(--surface2)" stroke="var(--fg3)" strokeWidth="2" />
          <g stroke="var(--fg3)" strokeWidth="2.4" strokeLinecap="round">
            <path d="M26 34 L50 40" />
            <path d="M26 42 L50 48" />
            <path d="M26 50 L44 55" />
          </g>
          <path d="M60 28 L60 74" stroke="var(--fg3)" strokeWidth="2" />
          {/* the big check badge — pops in once as the dialog opens */}
          <g transform="translate(96 38)">
            <g className="gotit-check-pop" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <circle r="12" fill="var(--success-strong)" />
              <path d="M-5.5 0 L-1.5 4 L6 -4" fill="none" stroke="var(--surface2)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
          {/* confetti — six bits popping around the badge in turns; each
              piece sits inside a positioned group so the CSS drift never
              fights the SVG placement */}
          <g transform="translate(84 20)"><rect className="gotit-pop" width="5" height="5" rx="1.4" fill="var(--warning-strong)" style={{ animationDelay: '0s' }} /></g>
          <g transform="translate(110 26)"><circle className="gotit-pop gotit-pop-b" r="2.6" fill="var(--accent-strong)" style={{ animationDelay: '0.5s' }} /></g>
          <g transform="translate(114 54)"><rect className="gotit-pop" width="4.6" height="4.6" rx="1.3" fill="var(--success-strong)" style={{ animationDelay: '1.1s' }} /></g>
          <g transform="translate(78 58)"><circle className="gotit-pop gotit-pop-c" r="2.6" fill="var(--accent-strong)" style={{ animationDelay: '0.8s' }} /></g>
          <g transform="translate(104 12)"><rect className="gotit-pop gotit-pop-b" width="4.6" height="4.6" rx="1.3" fill="var(--warning-strong)" style={{ animationDelay: '1.6s' }} /></g>
          <g transform="translate(72 30)"><circle className="gotit-pop gotit-pop-c" r="2.4" fill="var(--success-strong)" style={{ animationDelay: '1.9s' }} /></g>
        </g>
      </svg>
    </div>
  );
}

/** The locked-level modal's cartoon: the ladder of levels with a dot
 *  hopping step by step toward the flag — "finish the level below first." */
export function LevelStepsCartoon() {
  return (
    <div aria-hidden="true" className="gotit-art shrink-0 select-none">
      <style>{GOTIT_STYLE}</style>
      <svg width="84" height="77" viewBox="0 0 120 110" fill="none" role="presentation">
        <g fill="var(--accent-strong)">
          <path className="gotit-twinkle" style={{ animationDelay: '0.4s' }} transform="translate(108 18)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
          <path className="gotit-twinkle" style={{ animationDelay: '1.3s' }} transform="translate(10 26)" d="M0 -4 L1.2 -1.2 L4 0 L1.2 1.2 L0 4 L-1.2 1.2 L-4 0 L-1.2 -1.2 Z" />
        </g>
        <g className="gotit-bob" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          {/* the ladder of levels — accent at rising opacities stays visible
              over the dialog background in both themes (accent-soft all but
              vanished in dark) */}
          <rect x="14" y="84" width="28" height="18" rx="3" fill="var(--accent)" opacity="0.25" stroke="var(--accent-strong)" strokeWidth="2" />
          <rect x="46" y="66" width="28" height="36" rx="3" fill="var(--accent)" opacity="0.45" stroke="var(--accent-strong)" strokeWidth="2" />
          <rect x="78" y="48" width="28" height="54" rx="3" fill="var(--accent)" stroke="var(--accent-strong)" strokeWidth="2" />
          {/* the flag on the top step */}
          <path d="M92 48 L92 26" stroke="var(--fg)" strokeWidth="2.4" />
          <path d="M92 26 L108 31 L92 37 Z" fill="var(--warning-strong)" />
          {/* the learner's dot hopping step by step toward the flag — amber
              for contrast on every step fill */}
          <circle className="gotit-climb" r="6" fill="var(--warning-strong)" />
        </g>
      </svg>
    </div>
  );
}
