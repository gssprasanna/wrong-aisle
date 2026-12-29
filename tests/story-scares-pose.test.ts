import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Character } from "../src/world/character";
import { clipLength, poseModel } from "../src/story/scares/kit";

/** A character with a bone that slides 0 -> 1 along x over 2 s in clip "a", and a still clip "b". */
function fake(): Character {
  const root = new THREE.Group();
  const bone = new THREE.Bone();
  bone.name = "b";
  root.add(bone);
  const mixer = new THREE.AnimationMixer(root);
  const a = new THREE.AnimationClip("a", 2, [new THREE.VectorKeyframeTrack("b.position", [0, 2], [0, 0, 0, 1, 0, 0])]);
  const b = new THREE.AnimationClip("b", 1, [new THREE.VectorKeyframeTrack("b.position", [0, 1], [0, 0, 0, 0, 0, 0])]);
  const actions = new Map([
    ["a", mixer.clipAction(a)],
    ["b", mixer.clipAction(b)],
  ]);
  return { root, mixer, actions, bones: new Map([["b", bone]]), meshes: [], dispose() {} };
}

describe("poseModel", () => {
  it("poses a clip as a pure function of time, clamped to its length", () => {
    const c = fake();
    poseModel(c, { a: 1 });
    expect(c.bones.get("b")!.position.x).toBeCloseTo(0.5);
    poseModel(c, { a: 5 });
    expect(c.bones.get("b")!.position.x).toBeCloseTo(1);
    poseModel(c, { a: 0.5 });
    expect(c.bones.get("b")!.position.x).toBeCloseTo(0.25);
  });

  it("wraps when looping and weights clips that are not named to zero", () => {
    const c = fake();
    poseModel(c, { a: 3 }, {}, true);
    expect(c.bones.get("b")!.position.x).toBeCloseTo(0.5);
    expect(c.actions.get("b")!.getEffectiveWeight()).toBe(0);
  });

  it("blends two clips by weight and reports clip length", () => {
    const c = fake();
    poseModel(c, { a: 2, b: 0 }, { a: 0.5, b: 0.5 });
    expect(c.bones.get("b")!.position.x).toBeCloseTo(0.5);
    expect(clipLength(c, "a")).toBe(2);
    expect(clipLength(c, "none")).toBe(0);
  });
});
