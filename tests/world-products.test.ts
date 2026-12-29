import { describe, expect, it } from "vitest";
import {
  ATLAS_H, ATLAS_W, CATEGORY_TYPES, CELL_COLS, CELL_H, CELL_W, PRODUCTS, SWATCH_Y, VARIANTS, cellIndex, cellOrigin,
  placeProduct, productGeometry,
} from "../src/world/products";
import { planProducts } from "../src/world/productsLayout";
import { seededRandom } from "../src/world/random";
import { gondolaFace } from "../src/world/shelves";

describe("product atlas", () => {
  it("every label cell fits above the swatch rows and no two overlap", () => {
    const seen = new Set<string>();
    PRODUCTS.forEach((_, t) =>
      Array.from({ length: VARIANTS }, (_, v) => {
        const o = cellOrigin(cellIndex(t, v));
        expect(o.x + CELL_W).toBeLessThanOrEqual(ATLAS_W);
        expect(o.y + CELL_H).toBeLessThanOrEqual(SWATCH_Y);
        seen.add(`${o.x},${o.y}`);
      }),
    );
    expect(seen.size).toBe(PRODUCTS.length * VARIANTS);
    expect(CELL_COLS * CELL_W).toBe(ATLAS_W);
    expect(ATLAS_H).toBe(SWATCH_Y + 64);
  });

  it("every product has uvs inside the atlas and stays within its stated size", () => {
    PRODUCTS.forEach((t, i) => {
      const g = productGeometry(i, 0);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(b.min.x).toBeGreaterThanOrEqual(-0.002); // front plane at x 0 (can rims stick out 1 mm)
      expect(b.max.y).toBeLessThanOrEqual(t.h + 0.01);
      expect(b.max.x).toBeLessThanOrEqual(t.d + 0.01);
      const uv = g.getAttribute("uv");
      for (let k = 0; k < uv.count; k++) {
        expect(uv.getX(k)).toBeGreaterThanOrEqual(0);
        expect(uv.getX(k)).toBeLessThanOrEqual(1);
        expect(uv.getY(k)).toBeGreaterThanOrEqual(0);
        expect(uv.getY(k)).toBeLessThanOrEqual(1);
      }
    });
  });
});

describe("shelf layout", () => {
  const plan = () =>
    planProducts({
      zStart: -2, length: 2, boards: [{ top: 0.1, minH: 0.2, maxH: 0.44 }, { top: 0.6, minH: 0, maxH: 0.3 }],
      types: CATEGORY_TYPES.dry, rand: seededRandom(5), margin: 0.05, depth: 0.5, maxRows: 2,
    });

  it("is the same every time", () => expect(plan()).toEqual(plan()));

  it("keeps items on the unit, on suitable boards", () => {
    for (const p of plan()) {
      expect(p.z).toBeLessThan(-2);
      expect(p.z).toBeGreaterThan(-4);
      const h = PRODUCTS[p.type].h;
      expect(h).toBeLessThanOrEqual(p.top === 0.1 ? 0.44 : 0.3);
    }
  });

  it("stocks every gondola category, with product fronts behind the board front", () => {
    for (const stock of ["food", "drinks", "home", "toys", "tech", "frozen", "clothes"] as const) {
      const face = gondolaFace({ frontX: 1.25, sign: 1, zStart: 5, length: 11, depth: 0.6, height: 2.1, stock, rand: seededRandom(9) });
      expect(face.items.length, stock).toBeGreaterThan(20);
      for (const g of face.items) {
        g.computeBoundingBox();
        expect(g.boundingBox!.min.x).toBeGreaterThanOrEqual(1.25 + 0.03 - 0.035); // a turned corner may lean a little
        expect(g.boundingBox!.max.x).toBeLessThanOrEqual(1.25 + 0.6);
      }
    }
  });

  it("mirrors for the left side", () => {
    const g = placeProduct(0, 0, { frontX: -1.28, sign: -1, y: 0, z: 0, turn: 0, k: 1 });
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x).toBeCloseTo(-1.28, 3);
  });
});
