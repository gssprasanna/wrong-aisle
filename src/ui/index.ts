import { GHOST_NAMES } from "../mall/layout";
import type { DeathCause, EndingId } from "../game/contracts";
import type { HideKind } from "../mall/layout";
import { SaveManager } from "../save/SaveManager";
import { ENDING_ORDER, ENDING_TEXT, endingSlotLabel } from "./endings";
import { setupFrames } from "./frames";
import { GAMEOVER_TEXT } from "./gameover";
import { setupSettings } from "./settingsPanel";
import type { GameUI, UiHost } from "./types";

export type { GameUI, UiHost } from "./types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Dev-only `?ui=...` values: show one screen for visual checks. */
const DEV_SCREENS = [
  "menu", "settings", "endings", "credits", "pause", "note", "ending-escape", "ending-alone", "caption", "howto",
  "gameover-clerk", "gameover-listener", "gameover-mannequin", "ghostlabel", "breath",
  "hidden-stall", "hidden-locker", "hidden-curtain", "hidden-counter", "hidden-desk",
];

/** Dev screens use a throw-away save so checks never touch real progress. */
function defaultSave(): SaveManager {
  const dev = new URLSearchParams(window.location.search).get("ui");
  if (!dev) return new SaveManager();
  const s = new SaveManager(null);
  if (dev === "endings") {
    s.addEnding("escape");
    s.addEnding("alone");
  }
  return s;
}

export function setupUI(host: UiHost, save = defaultSave()): GameUI {
  const screens = Array.from(document.querySelectorAll<HTMLElement>(".overlay"));
  const show = (id: string | null) => screens.forEach((s) => s.classList.toggle("hidden", s.id !== id));
  const isShown = (id: string) => !$(id).classList.contains("hidden");

  let started = false;
  let noteOpen = false;
  let endingShown = false;
  let gameOver = false;
  let noteAt = 0; // when the note opened: the E that opened it must not close it in the same key press
  let escAt = 0; // time of the last Esc press while a note was open
  let captionTimer = 0;

  host.applySettings(save.settings);
  setupSettings(save, (s) => host.applySettings(s));

  // ---- fade
  const fadeEl = $("fade");
  const fade = (toBlack: boolean, ms: number): Promise<void> => {
    const t = reducedMotion() ? 0 : ms;
    fadeEl.style.transitionDuration = `${t}ms`;
    fadeEl.style.opacity = toBlack ? "1" : "0";
    return new Promise((r) => window.setTimeout(r, t));
  };

  // ---- pause / menu
  let settingsReturn = "menu";
  const setPaused = (paused: boolean) => host.bus.emit("pause", { paused });
  const openSettings = (from: string) => {
    settingsReturn = from;
    show("settings");
    $<HTMLInputElement>("s-volume").focus();
  };
  const openList = (id: string) => {
    show(id);
    if (id === "endings") renderEndings();
    $(id).querySelector<HTMLElement>("button")?.focus();
  };
  const renderEndings = () => {
    const found = save.endingsFound;
    $("ending-slots").replaceChildren(
      ...ENDING_ORDER.map((id, i) => {
        const li = document.createElement("li");
        li.textContent = `${i + 1}. ${endingSlotLabel(id, found)}`;
        li.className = found.includes(id) ? "found" : "";
        return li;
      }),
    );
  };

  const startShift = () => {
    void host.onStart?.(); // audio unlock must happen inside this click
    save.markHowToSeen();
    host.lock();
  };
  const openHowto = (firstTime: boolean) => {
    $("howto-go").hidden = !firstTime;
    show("howto");
    $(firstTime ? "howto-go" : "howto-back").focus();
  };
  // The rules are shown once, before the first shift, then only from the menu.
  $("start").addEventListener("click", () => (save.seenHowTo || host.isDebug ? startShift() : openHowto(true)));
  $("howto-go").addEventListener("click", startShift);
  $("open-howto").addEventListener("click", () => openHowto(false));
  $("resume").addEventListener("click", () => host.lock());
  $("relock-btn").addEventListener("click", () => host.lock());
  $("open-settings").addEventListener("click", () => openSettings("menu"));
  $("pause-settings").addEventListener("click", () => openSettings("pause"));
  $("open-endings").addEventListener("click", () => openList("endings"));
  $("open-credits").addEventListener("click", () => openList("credits"));
  $("quit").addEventListener("click", () => window.location.reload());
  for (const b of document.querySelectorAll<HTMLElement>(".back")) {
    b.addEventListener("click", () => {
      const to = b.closest("#settings") ? settingsReturn : "menu";
      show(to);
      $(to).querySelector<HTMLElement>("button")?.focus();
    });
  }

  host.onLockChange((locked) => {
    if (endingShown || gameOver) return;
    if (locked) {
      const wasPaused = isShown("pause");
      started = true;
      show(null);
      if (wasPaused) setPaused(false);
      if (!noteOpen) host.setRunning(true);
      return;
    }
    // Esc exits pointer lock in browsers. With a note open, that Esc was meant for the note.
    if (noteOpen || performance.now() - escAt < 400) {
      if (noteOpen) closeNote();
      show("relock");
      $("relock-btn").focus();
      return;
    }
    host.setRunning(false);
    if (started) {
      show("pause");
      setPaused(true);
      $("resume").focus();
    }
  });

  // ---- note
  function closeNote(): void {
    if (!noteOpen) return;
    noteOpen = false;
    $("note-overlay").classList.add("hidden");
    // If pointer lock is gone the relock screen resumes the game instead.
    if (document.pointerLockElement || host.isDebug) host.setRunning(true);
  }
  const showNote = (title: string, body: string) => {
    noteOpen = true;
    noteAt = performance.now();
    $("note-title").textContent = title;
    $("note-body").textContent = body;
    show("note-overlay");
    host.setRunning(false);
  };
  $("note-overlay").addEventListener("click", closeNote);
  window.addEventListener("keydown", (e) => {
    if (!noteOpen) return;
    if (e.code === "KeyE") {
      if (performance.now() - noteAt > 250) closeNote();
    }
    else if (e.code === "Escape") {
      escAt = performance.now();
      closeNote();
    }
  });

  // ---- ending
  const showEnding = (id: EndingId) => {
    if (endingShown) return;
    endingShown = true;
    noteOpen = false;
    host.setRunning(false);
    save.addEnding(id);
    const t = ENDING_TEXT[id];
    $("ending-title").textContent = t.title;
    $("ending-lines").replaceChildren(
      ...t.lines.map((l) => Object.assign(document.createElement("p"), { textContent: l })),
    );
    show("ending-screen");
    document.exitPointerLock?.(); // buttons need a free mouse
    $("ending-again").focus();
  };
  $("ending-again").addEventListener("click", () => window.location.reload());
  $("ending-menu").addEventListener("click", () => window.location.reload());
  host.bus.on("ending", ({ id }) => void fade(true, 1500).then(() => showEnding(id)));

  // ---- game over (a ghost caught you). The kill scene runs first, then asks for this screen.
  const RESTART_KEY = "wrong-aisle-restart";
  const showGameOver = (cause: DeathCause) => {
    gameOver = true;
    noteOpen = false;
    host.setRunning(false);
    $("gameover-line").textContent = GAMEOVER_TEXT[cause].line;
    $("gameover-lap").textContent = GAMEOVER_TEXT[cause].hint;
    show("gameover-screen");
    document.exitPointerLock?.(); // buttons need a free mouse
    $("gameover-restart").focus();
  };
  host.bus.on("caught", () => (gameOver = true));
  host.bus.on("gameover:screen", ({ cause }) => showGameOver(cause));
  $("gameover-restart").addEventListener("click", () => {
    try {
      sessionStorage.setItem(RESTART_KEY, "1");
    } catch {
      /* storage blocked: Restart then lands on the menu instead */
    }
    window.location.reload();
  });
  $("gameover-menu").addEventListener("click", () => window.location.reload());
  $("restart-btn").addEventListener("click", () => startShift());
  const takeRestart = (): boolean => {
    try {
      const on = sessionStorage.getItem(RESTART_KEY) === "1";
      sessionStorage.removeItem(RESTART_KEY);
      return on;
    } catch {
      return false;
    }
  };

  // ---- HUD
  const promptEl = $("prompt");
  const setPrompt = (text: string | null) => {
    promptEl.hidden = text === null;
    if (text !== null) promptEl.textContent = text;
  };
  const captionEl = $("caption");
  const caption = (text: string, seconds: number, who?: string) => {
    captionEl.textContent = who ? `${who}: ${text}` : text;
    captionEl.hidden = false;
    window.clearTimeout(captionTimer);
    captionTimer = window.setTimeout(() => (captionEl.hidden = true), seconds * 1000);
  };

  const { setHidden, setBreath, setGhostLabel } = setupFrames($("hide-frame"), $("breath-frame"), $("ghost-label"));

  // ---- skip (story talk). Enter works while the mouse is locked; the button also takes a click.
  const skipEl = document.createElement("button");
  skipEl.id = "skip";
  skipEl.type = "button";
  skipEl.hidden = true;
  skipEl.innerHTML = "Skip <kbd>Enter</kbd>";
  document.body.appendChild(skipEl);
  let onSkip: (() => void) | null = null;
  const runSkip = () => {
    const fn = onSkip;
    if (!fn) return;
    setSkip(null);
    fn();
  };
  const setSkip = (fn: (() => void) | null) => {
    onSkip = fn;
    skipEl.hidden = fn === null;
  };
  skipEl.addEventListener("click", (e) => {
    e.stopPropagation(); // not a click on the game, which would grab the mouse
    runSkip();
  });
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Enter" && e.code !== "NumpadEnter") return;
    if (!onSkip || noteOpen || e.repeat) return;
    e.preventDefault();
    runSkip();
  });

  const ui: GameUI = { setPrompt, caption, showNote, showEnding, showGameOver, setGhostLabel, setHidden, setBreath, setSkip, fade };

  // ---- start state
  const dev = new URLSearchParams(window.location.search).get("ui");
  if (dev && DEV_SCREENS.includes(dev)) {
    showDevScreen(dev, openHowto, ui, show, openSettings, openList);
  } else if (host.isDebug) {
    show(null);
    host.setRunning(true);
  } else if (takeRestart()) {
    show("restart");
    $("restart-btn").focus();
  } else {
    show("menu");
    $("start").focus();
  }
  return ui;
}

function showDevScreen(
  name: string,
  openHowto: (firstTime: boolean) => void,
  ui: GameUI,
  show: (id: string | null) => void,
  openSettings: (from: string) => void,
  openList: (id: string) => void,
): void {
  show(null);
  if (name === "menu") show("menu");
  else if (name === "howto") openHowto(true);
  else if (name === "settings") openSettings("menu");
  else if (name === "endings" || name === "credits") openList(name);
  else if (name === "pause") show("pause");
  else if (name === "note")
    ui.showNote("A PHOTO", "Ravi and the guy who had this desk before you, grinning at the counter.\n\nOn the back, in marker:\nRAVI - EMPLOYEE OF THE MONTH");
  else if (name === "caption") {
    ui.setPrompt("[E] Answer");
    ui.caption("Listen. They locked me in a room at the back.", 600, "Ravi");
  } else if (name === "ghostlabel") ui.setGhostLabel(GHOST_NAMES.listener);
  else if (name === "breath") ui.setBreath(0.25);
  else if (name.startsWith("hidden-")) {
    ui.setHidden(name.slice(7) as HideKind);
    ui.setBreath(null);
  } else if (name.startsWith("gameover-")) {
    const cause = name.slice(9) as DeathCause;
    ui.setGhostLabel(GHOST_NAMES[cause]);
    ui.showGameOver(cause);
  }
  else if (name.startsWith("ending-")) ui.showEnding(name.slice(7) as EndingId);
}
