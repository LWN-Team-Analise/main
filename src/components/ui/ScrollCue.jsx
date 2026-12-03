/**
 * "Role a tela": a small frosted pill with a mouse whose wheel slides down,
 * telling the visitor that the screen (a video scrubbed by the scroll)
 * moves as they scroll. Decorative, so hidden from screen readers.
 * Styled in pages/GasesPage.css (shared by /gases and /smoke-test).
 */
export default function ScrollCue({ label, className = '' }) {
  return (
    <span className={`scroll-cue ${className}`.trim()} aria-hidden="true">
      <span className="scroll-cue__mouse">
        <span className="scroll-cue__wheel" />
      </span>
      {label}
    </span>
  );
}
