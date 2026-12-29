/** Everything the characters say, and the junk in the drawers. Words from docs/escape-design.md. */

export const OWNER_NAME = "Mr. Anand";
export const OWNER_LINES: readonly string[] = [
  "Ravi didn't come home last night. The police found nothing.",
  "Thanks for taking the shift so fast.",
  "Lock up at six. Don't go in the back rooms.",
];

export const POWER_CUT_CAPTION = "Power cut. The torch is in one of the desk drawers (the glowing handles).";
export const TORCH_CAPTION = "You found the torch. [F] turns it on and off.";
export const NO_TORCH_HERE = "No torch in this drawer. Try the others.";
export const NO_TORCH_LAST = "Not this one. The torch must be in the last drawer.";
export const NO_TORCH_YET = "You don't have a torch yet. It's in one of the desk drawers.";

export const RAVI_NAME = "Ravi";
/** The phone call, one caption each. */
export const CALL_LINES: readonly string[] = [
  "Hello? You're the new guy?",
  "Listen. They locked me in a room at the back.",
  "I can't get out. The key is somewhere in the store.",
  "Please find it. And don't let them see you.",
  "If they come, hide. Hold your breath.",
];

export const FREED_LINES: readonly string[] = [
  "You came...",
  "The back exit. Loading bay. The code is 4-1-7-9.",
  "If anything happens to me, use it.",
];

export const KEYPAD_CODE = "4-1-7-9";
export const KEY_CAPTION = "You found a key. Find the locked door.";
export const LOCKED_CAPTION = "Locked.";
export const HELP_CAPTION = "(muffled, from inside) Help...";
/** What Ravi cries through the locked door (recorded, muffled). */
export const HELP_LINE = "Help... please... is someone there?";
export const TAKEN_CAPTION = "RAVI!";

export interface Junk {
  title: string;
  body: string;
}

/** What the two drawers without the torch hold. */
export const DRAWER_JUNK: readonly Junk[] = [
  {
    title: "RECEIPTS",
    body: "A rubber-banded stack of till receipts. Tea, bread, tea, bread.\nThe last one is from yesterday, 21:47.\nNothing after that.",
  },
  {
    title: "A PHOTO",
    body: "Ravi and the guy who had this desk before you, grinning at the counter.\n\nOn the back, in marker:\nRAVI - EMPLOYEE OF THE MONTH",
  },
];
