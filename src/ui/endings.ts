import type { EndingId } from "../game/contracts";

export interface EndingText {
  name: string;
  title: string;
  lines: string[];
}

/** `name` is what the Endings list shows once found. */
export const ENDING_TEXT: Record<EndingId, EndingText> = {
  escape: {
    name: "Both of us",
    title: "BOTH OF US",
    lines: [
      "The roller door clatters shut behind you.",
      "Ravi is shaking, but he is alive.",
      "The sky over the loading yard is turning grey.",
      "Mr. Anand never opened the shop again.",
    ],
  },
  alone: {
    name: "Alone",
    title: "ALONE",
    lines: [
      "You run into the rain.",
      "Behind you, Ravi stops screaming.",
      "On Monday, a new poster goes up by the till: MISSING.",
      "Under it, a second one, with your face.",
    ],
  },
};

export const ENDING_ORDER: readonly EndingId[] = ["escape", "alone"];

/** Label for one slot of the Endings list. */
export function endingSlotLabel(id: EndingId, found: readonly EndingId[]): string {
  return found.includes(id) ? ENDING_TEXT[id].name : "???";
}
