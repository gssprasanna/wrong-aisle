import { Effect } from "postprocessing";
import { Uniform } from "three";

/** Multiplies the picture by `gain`. Put it before tone mapping to act as a brightness setting. */
export class ExposureEffect extends Effect {
  constructor(gain = 1) {
    super(
      "ExposureEffect",
      "uniform float gain; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = vec4(inputColor.rgb * gain, inputColor.a); }",
      { uniforms: new Map([["gain", new Uniform(gain)]]) },
    );
  }

  get gain(): number {
    return this.uniforms.get("gain")!.value as number;
  }

  set gain(v: number) {
    this.uniforms.get("gain")!.value = v;
  }
}
