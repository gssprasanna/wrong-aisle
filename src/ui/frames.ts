import type { HideKind } from "../mall/layout";

/** Typewriter delay between letters of the ghost name, in ms. */
const TYPE_MS = 55;

/** Breath left (1..0) to the radius, in % of the screen, of the clear circle in the middle of the view. */
export function breathRadius(left: number): number {
  return 10 + 75 * Math.min(1, Math.max(0, left));
}

/**
 * The screen overlays: hiding place frames, the held-breath tunnel and the ghost name.
 * Plain DOM, styled in styles.css (#hide-frame, #breath-frame, #ghost-label).
 */
export function setupFrames(hideEl: HTMLElement, breathEl: HTMLElement, ghostEl: HTMLElement) {
  let ghostText: string | null = null;

  const setHidden = (kind: HideKind | null) => {
    if (kind) hideEl.dataset.kind = kind;
    else delete hideEl.dataset.kind;
    hideEl.classList.toggle("on", kind !== null);
  };

  const setBreath = (left: number | null) => {
    breathEl.classList.toggle("on", left !== null);
    if (left !== null) breathEl.style.setProperty("--r", `${breathRadius(left)}%`);
  };

  /** Each letter gets its own delay: it types in red and settles to white. The CSS fades the whole label. */
  const setGhostLabel = (text: string | null) => {
    if (text === ghostText) return;
    ghostText = text;
    ghostEl.classList.toggle("on", text !== null);
    if (text === null) return; // keep the letters while the label fades out
    ghostEl.setAttribute("aria-label", text);
    ghostEl.replaceChildren(
      ...[...text].map((ch, i) => {
        const s = document.createElement("span");
        s.textContent = ch === " " ? "\u00a0" : ch;
        s.style.animationDelay = `${i * TYPE_MS}ms`;
        return s;
      }),
    );
  };

  return { setHidden, setBreath, setGhostLabel };
}
