import type { GameSettings } from "../game/contracts";
import type { SaveManager } from "../save/SaveManager";

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface Row {
  input: string;
  out: string;
  key: "masterVolume" | "mouseSensitivity" | "fov" | "brightness";
  fmt: (v: number) => string;
}

const ROWS: Row[] = [
  { input: "s-volume", out: "o-volume", key: "masterVolume", fmt: (v) => `${Math.round(v * 100)}%` },
  { input: "s-sens", out: "o-sens", key: "mouseSensitivity", fmt: (v) => `${v.toFixed(2)}x` },
  { input: "s-fov", out: "o-fov", key: "fov", fmt: (v) => `${Math.round(v)}°` },
  { input: "s-bright", out: "o-bright", key: "brightness", fmt: (v) => `${v.toFixed(2)}x` },
];

/** Wires the settings form: shows saved values, saves and live-applies each change. */
export function setupSettings(save: SaveManager, apply: (s: GameSettings) => void): void {
  const s = save.settings;
  for (const r of ROWS) {
    const input = el<HTMLInputElement>(r.input);
    const out = el<HTMLOutputElement>(r.out);
    input.value = String(s[r.key]);
    out.textContent = r.fmt(s[r.key]);
    input.addEventListener("input", () => {
      const next = save.updateSettings({ [r.key]: Number(input.value) });
      out.textContent = r.fmt(next[r.key]);
      apply(next);
    });
  }
  const fx = el<HTMLInputElement>("s-fx");
  fx.checked = s.effects;
  fx.addEventListener("change", () => apply(save.updateSettings({ effects: fx.checked })));
}
