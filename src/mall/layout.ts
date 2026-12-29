/**
 * Lucky Mart, one floor, as plain data. Shared by the world builder, the ghosts and the story.
 * Units are metres, Y is up. The front shutter is at +Z, the back rooms at -Z.
 * yawDeg: 0 faces -Z (into the store), 90 faces -X, 180 faces +Z, -90 faces +X.
 * Design and map sketch: docs/escape-design.md. Change on purpose only: three parts use it.
 */

export interface Rect2 {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export type Vec3 = readonly [number, number, number];

const r = (x0: number, x1: number, z0: number, z1: number): Rect2 => ({ x0, x1, z0, z1 });

export const PLAYER_RADIUS = 0.3;
export const EYE_HEIGHT = 1.65;
export const HALL_CEILING_Y = 3.2;
export const ROOM_CEILING_Y = 2.8;

/** Whole floor (outer walls sit just outside this). */
export const BOUNDS = r(-22, 22, -16, 16);

/** The shop floor: aisles, walkways, checkouts, your desk. */
export const HALL = r(-22, 22, -9, 16);

// ------------------------------------------------------------------ back rooms

export type RoomId = "loading" | "staff" | "toilets" | "storage" | "office" | "security" | "cold";

export interface RoomSpec {
  id: RoomId;
  /** Shown on the door sign. */
  label: string;
  rect: Rect2;
  /** Door in the wall between the back walkway (z -9) and the room (z -9.3). */
  door: { id: string; x: number; width: number };
}

const BACK_Z0 = -16;
const BACK_Z1 = -9.3; // 0.3 m wall band up to the hall edge at z -9
const door = (id: RoomId, x: number) => ({ id: `DOOR_${id}`, x, width: 1.2 });

export const ROOMS: readonly RoomSpec[] = [
  { id: "loading", label: "LOADING BAY", rect: r(-22, -16.15, BACK_Z0, BACK_Z1), door: door("loading", -19) },
  { id: "staff", label: "STAFF ROOM", rect: r(-15.85, -10.15, BACK_Z0, BACK_Z1), door: door("staff", -13) },
  { id: "toilets", label: "TOILETS", rect: r(-9.85, -3.15, BACK_Z0, BACK_Z1), door: door("toilets", -6.5) },
  { id: "storage", label: "STORAGE", rect: r(-2.85, 2.85, BACK_Z0, BACK_Z1), door: door("storage", 0) },
  { id: "office", label: "OFFICE", rect: r(3.15, 8.85, BACK_Z0, BACK_Z1), door: door("office", 6) },
  { id: "security", label: "SECURITY", rect: r(9.15, 14.85, BACK_Z0, BACK_Z1), door: door("security", 12) },
  { id: "cold", label: "COLD ROOM", rect: r(15.15, 22, BACK_Z0, BACK_Z1), door: door("cold", 18.5) },
];

/** Rooms Ravi can be locked in (never the loading bay: that is the way out). */
export const RAVI_ROOMS: readonly RoomId[] = ["staff", "toilets", "storage", "office", "security", "cold"];

/** The walkable gap of a room door, bridging the wall band. */
export function doorRect(room: RoomSpec): Rect2 {
  const h = room.door.width / 2;
  return r(room.door.x - h, room.door.x + h, BACK_Z1, HALL.z0);
}

/** The back exit: a roller door in the loading bay's back wall, opened by the keypad. */
export const BACK_EXIT = {
  id: "DOOR_back_exit",
  rect: r(-21, -18, BACK_Z0 - 0.3, BACK_Z0),
  keypad: [-17.6, 1.3, -15.85] as Vec3,
  /** Small yard outside. Walking past `outZ` ends the game. */
  yard: r(-22, -17, -21, BACK_Z0 - 0.3),
  outZ: -18,
  /** Seconds the roller door takes to rise. */
  openSeconds: 6,
} as const;

/** Front shutter: open while the owner leaves, then down and locked for good. */
export const FRONT_SHUTTER = { id: "SHUTTER_front", rect: r(-3, 3, 16, 16.3) } as const;

// ------------------------------------------------------------------ shop floor

export type SectionId = "frozen" | "food" | "drinks" | "home" | "toys" | "tech" | "clothes";

export interface SectionSpec {
  id: SectionId;
  /** Hanging sign text. */
  label: string;
  /** The walkable aisle (between gondolas) or area. */
  rect: Rect2;
}

export const SECTIONS: readonly SectionSpec[] = [
  { id: "frozen", label: "FROZEN", rect: r(-21.2, -16.6, -6, 5) },
  { id: "food", label: "FOOD", rect: r(-15.4, -11.6, -6, 5) },
  { id: "drinks", label: "DRINKS", rect: r(-10.4, -6.6, -6, 5) },
  { id: "home", label: "HOME", rect: r(-5.4, -1.6, -6, 5) },
  { id: "toys", label: "TOYS", rect: r(-0.4, 3.4, -6, 5) },
  { id: "tech", label: "TECH", rect: r(4.6, 8.4, -6, 5) },
  { id: "clothes", label: "CLOTHES", rect: r(9.6, 20, -9, 8) },
];

/**
 * Double-sided shelf rows (gondolas), 2.1 m tall, so they block sight and walking.
 * `faces` says what is stocked on each side (-X side, +X side).
 */
export interface GondolaSpec {
  name: string;
  rect: Rect2;
  faces: readonly [SectionId, SectionId];
}

const gondola = (name: string, cx: number, faces: readonly [SectionId, SectionId]): GondolaSpec => ({
  name,
  rect: r(cx - 0.6, cx + 0.6, -6, 5),
  faces,
});

export const GONDOLA_HEIGHT = 2.1;
export const GONDOLAS: readonly GondolaSpec[] = [
  gondola("SHELF_row_1", -16, ["frozen", "food"]),
  gondola("SHELF_row_2", -11, ["food", "drinks"]),
  gondola("SHELF_row_3", -6, ["drinks", "home"]),
  gondola("SHELF_row_4", -1, ["home", "toys"]),
  gondola("SHELF_row_5", 4, ["toys", "tech"]),
  gondola("SHELF_row_6", 9, ["tech", "clothes"]),
];

/** Upright freezers along the west wall (glass doors face +X). */
export const FREEZER_WALL = r(-22, -21.2, -6, 5);

/** Fitting rooms: 4 curtained cubicles on the east wall, open to -X (curtain at x 20). */
export const FITTING_ROOMS: readonly Rect2[] = [
  r(20, 22, -7, -5),
  r(20, 22, -5, -3),
  r(20, 22, -3, -1),
  r(20, 22, -1, 1),
];

/** Round clothes racks (radius 0.6) and the mannequin's display stand. */
export const CLOTHES_RACKS: readonly { x: number; z: number }[] = [
  { x: 12.5, z: -5 }, { x: 12.5, z: -1 }, { x: 12.5, z: 3 },
  { x: 16, z: -6 }, { x: 16, z: -2 },
];
export const MANNEQUIN_STAND = { x: 16.5, z: 3.5, yawDeg: 180 } as const;

/** Checkouts: counters 2 m along X, 0.8 m deep. The cashier stands on the +Z side. */
export const CHECKOUTS: readonly Rect2[] = [-15, -9, 9, 15].map((cx) => r(cx - 1, cx + 1, 10, 10.8));

/** Your desk (reception). You sit on the +Z side facing the store. */
export const DESK = {
  rect: r(-1.4, 1.4, 11.6, 12.4),
  /** Three drawers on your side of the desk, left to right. */
  drawers: [
    [-0.9, 0.55, 12.42],
    [0, 0.55, 12.42],
    [0.9, 0.55, 12.42],
  ] as readonly Vec3[],
  phone: [0.95, 0.8, 12.0] as Vec3,
  chair: [0, 0, 13.0] as Vec3,
} as const;

/** Mall map board on the front wall, west of the shutter, facing -Z. */
export const MAP_BOARD = { position: [-6, 1.6, 15.9] as Vec3, rotY: Math.PI, width: 2.4, height: 1.6 } as const;

export const SPAWN = { x: 0, z: 13.1, yawDeg: 0 } as const;

/** Mr. Anand stands in front of the desk, then walks out through the shutter. */
export const OWNER = {
  start: { x: 0, z: 10.9, yawDeg: 180 },
  exitPath: [
    { x: 2.3, z: 11.2 },
    { x: 2.3, z: 14.6 },
    { x: 0, z: 15.6 },
    { x: 0, z: 17.5 },
  ],
} as const;

// ------------------------------------------------------------------ hiding

export type HideKind = "stall" | "locker" | "curtain" | "counter" | "desk";

export interface HideSpotSpec {
  id: string;
  kind: HideKind;
  /** Where the camera sits while hidden. */
  eye: Vec3;
  yawDeg: number;
  /** Where the player must stand to press E (also where they come out). */
  enter: { x: number; z: number };
  room: RoomId | null;
}

const stall = (i: number, x: number): HideSpotSpec => ({
  id: `HIDE_stall_${i}`, kind: "stall", eye: [x, 1.15, -15.3], yawDeg: 180, enter: { x, z: -13.8 }, room: "toilets",
});
const locker = (i: number, z: number): HideSpotSpec => ({
  id: `HIDE_locker_${i}`, kind: "locker", eye: [-15.6, 1.6, z], yawDeg: -90, enter: { x: -14.9, z }, room: "staff",
});
const curtain = (i: number, z: number): HideSpotSpec => ({
  id: `HIDE_fitting_${i}`, kind: "curtain", eye: [21.2, 1.2, z], yawDeg: 90, enter: { x: 19.4, z }, room: null,
});
const counter = (i: number, x: number): HideSpotSpec => ({
  id: `HIDE_checkout_${i}`, kind: "counter", eye: [x, 0.6, 10.5], yawDeg: 0, enter: { x, z: 11.4 }, room: null,
});

export const HIDE_SPOTS: readonly HideSpotSpec[] = [
  stall(1, -8.6), stall(2, -7.0), stall(3, -5.4),
  locker(1, -13.5), locker(2, -12.3),
  curtain(1, -6), curtain(2, -4), curtain(3, -2), curtain(4, 0),
  counter(1, -15), counter(2, -9), counter(3, 9), counter(4, 15),
  { id: "HIDE_desk", kind: "desk", eye: [0, 0.6, 12.1], yawDeg: 180, enter: { x: 0, z: 13.0 }, room: null },
];

/** Max seconds of held breath; letting go after GASP_AFTER seconds makes a gasp. */
export const BREATH_MAX = 5;
export const GASP_AFTER = 4;

// ------------------------------------------------------------------ the key

export interface KeySpotSpec {
  id: string;
  position: Vec3;
  room: RoomId | null;
  /** One line Ravi or a sign could use as a hint. */
  hint: string;
}

export const KEY_SPOTS: readonly KeySpotSpec[] = [
  { id: "food-shelf", position: [-15.3, 0.25, -1.5], room: null, hint: "bottom shelf, by the food" },
  { id: "toys-bin", position: [1.6, 0.55, 2.0], room: null, hint: "in the toy bin" },
  { id: "tech-counter", position: [6.5, 0.95, -7.2], room: null, hint: "on the tech counter" },
  { id: "clothes-rack", position: [12.5, 1.05, -4.4], room: null, hint: "in a coat pocket" },
  { id: "fitting-bench", position: [21.6, 0.45, -2.0], room: null, hint: "on a fitting room bench" },
  { id: "checkout-till", position: [15, 0.95, 10.4], room: null, hint: "by the last till" },
  { id: "staff-table", position: [-13, 0.78, -12.8], room: "staff", hint: "on the staff table" },
  { id: "toilet-sink", position: [-3.5, 0.88, -11.5], room: "toilets", hint: "by the sinks" },
  { id: "storage-box", position: [1.5, 1.2, -15.2], room: "storage", hint: "in a box in storage" },
  { id: "office-desk", position: [6, 0.78, -13.5], room: "office", hint: "on the office desk" },
  { id: "security-panel", position: [12, 0.95, -15.3], room: "security", hint: "by the camera screens" },
  { id: "cold-crate", position: [19.5, 0.9, -14.5], room: "cold", hint: "on a crate in the cold" },
  { id: "loading-pallet", position: [-20, 0.3, -12], room: "loading", hint: "on a pallet out back" },
];

// ------------------------------------------------------------------ ghosts

export type GhostKind = "clerk" | "listener" | "mannequin";

export const GHOST_NAMES: Record<GhostKind, string> = {
  clerk: "THE NIGHT CLERK",
  listener: "THE LISTENER",
  mannequin: "THE MANNEQUIN",
};

/** Each ghost stays inside its zone (a union of rectangles). */
export const ZONES: Record<GhostKind, readonly Rect2[]> = {
  clerk: [r(-22, 9.6, -9, 16), r(9.6, 22, 8, 16)],
  listener: [r(-22, 22, -16, -6)],
  mannequin: [r(9.6, 22, -9, 8)],
};

export const GHOST_SPAWN: Record<GhostKind, { x: number; z: number }> = {
  clerk: { x: -8.5, z: -2 },
  listener: { x: 0, z: -7.5 },
  mannequin: { x: MANNEQUIN_STAND.x, z: MANNEQUIN_STAND.z },
};

/** Patrol points, visited in order (the mannequin has none: it waits on its stand). */
export const PATROL: Record<GhostKind, readonly { x: number; z: number }[]> = {
  clerk: [
    { x: -13.5, z: 6.5 }, { x: -13.5, z: -7.5 }, { x: -8.5, z: -7.5 }, { x: -8.5, z: 6.5 },
    { x: -3.5, z: 6.5 }, { x: -3.5, z: -7.5 }, { x: 1.5, z: -7.5 }, { x: 1.5, z: 6.5 },
    { x: 6.5, z: 6.5 }, { x: 6.5, z: -7.5 }, { x: -18.9, z: -7.5 }, { x: -18.9, z: 6.5 },
    { x: -12, z: 8.6 }, { x: 12, z: 12.5 }, { x: 0, z: 8.6 },
  ],
  listener: [
    { x: -19, z: -7.6 }, { x: -13, z: -12.5 }, { x: -6.5, z: -12 }, { x: 0, z: -12.5 },
    { x: 6, z: -12.5 }, { x: 12, z: -12.5 }, { x: 18.5, z: -12.5 }, { x: 18.5, z: -7.6 }, { x: 0, z: -7.6 },
  ],
  mannequin: [],
};

// ------------------------------------------------------------------ lights and signs

/** Ceiling panels in the hall. All die at the power cut. */
export const CEILING_LIGHTS: readonly Vec3[] = [-18, -12, -6, 0, 6, 12, 18].flatMap((x) =>
  [-6, 0, 6, 12].map((z) => [x, HALL_CEILING_Y - 0.02, z] as Vec3),
);

/** Red EXIT signs (emissive, they stay on after the power cut). */
export const EXIT_SIGNS: readonly { position: Vec3; rotY: number }[] = [
  { position: [-19, 2.55, -8.95], rotY: 0 },
  { position: [-19.5, 2.4, -15.9], rotY: 0 },
  { position: [0, 2.9, 15.85], rotY: Math.PI },
];

// ------------------------------------------------------------------ helpers

export function inRect(x: number, z: number, q: Rect2): boolean {
  return x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1;
}

export function inRects(x: number, z: number, list: readonly Rect2[]): boolean {
  return list.some((q) => inRect(x, z, q));
}

/** Which back room a point is in, or null for the hall. */
export function roomAt(x: number, z: number): RoomId | null {
  return ROOMS.find((room) => inRect(x, z, room.rect))?.id ?? null;
}

export function roomById(id: RoomId): RoomSpec {
  return ROOMS.find((room) => room.id === id)!;
}
