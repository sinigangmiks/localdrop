interface GuideBannerProps {
  dismissed: boolean;
  onDismiss: () => void;
}

const GUIDE_STEPS = [
  {
    num: '1',
    title: 'Pair or expose',
    detail: 'Turn on Nearby visibility to request a drop in one tap, or create a 6-character code.',
  },
  {
    num: '2',
    title: 'Direct handshake',
    detail: 'Both devices connect directly over encrypted WebRTC — no files ever hit a server.',
  },
  {
    num: '3',
    title: 'Drop anything',
    detail: 'Drag & drop photos, videos, or archives. Watch live progress, speed, and instant save.',
  },
];

export function GuideBanner({ dismissed, onDismiss }: GuideBannerProps) {
  if (dismissed) return null;

  return (
    <section className="guide-banner fade-in" aria-label="Quick-start guide">
      <div className="guide-head">
        <div>
          <span className="eyebrow">Quick start</span>
          <h2>How LocalDrop works in 30 seconds</h2>
        </div>
        <button type="button" className="btn ghost btn-sm" onClick={onDismiss}>
          Got it
        </button>
      </div>

      <div className="guide-grid">
        {GUIDE_STEPS.map((step) => (
          <div key={step.num} className="guide-step">
            <span className="guide-num" aria-hidden>
              {step.num}
            </span>
            <div>
              <div className="guide-title">{step.title}</div>
              <p className="guide-detail">{step.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
