import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createDefaultPostProcessing } from '../engine/commandDispatcher';
import type { PostProcessingConfig } from '../types/project';

const HD2D_COMBINED_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTiltEnabled: { value: 1.0 },
    uTiltFocus: { value: 0.52 },
    uTiltAmount: { value: 0.35 },
    uVignetteEnabled: { value: 1.0 },
    uVignetteIntensity: { value: 0.32 },
    uPixelateEnabled: { value: 0.0 },
    uPixelSize: { value: 3.0 },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.04 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTiltEnabled;
    uniform float uTiltFocus;
    uniform float uTiltAmount;
    uniform float uVignetteEnabled;
    uniform float uVignetteIntensity;
    uniform float uPixelateEnabled;
    uniform float uPixelSize;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;

      if (uPixelateEnabled > 0.5 && uPixelSize > 1.0) {
        vec2 stepUv = vec2(uPixelSize) / max(uResolution, vec2(1.0));
        uv = floor(uv / stepUv) * stepUv + stepUv * 0.5;
      }

      vec4 color = texture2D(tDiffuse, uv);

      // HD-2D Tilt-Shift vertical depth blur (miniature diorama feel)
      if (uTiltEnabled > 0.5 && uTiltAmount > 0.01) {
        float dist = abs(uv.y - uTiltFocus);
        float blurFactor = smoothstep(0.18, 0.52, dist) * uTiltAmount * 3.5;
        if (blurFactor > 0.05) {
          vec2 texel = blurFactor / max(uResolution, vec2(1.0));
          vec4 acc = color * 0.28;
          acc += texture2D(tDiffuse, clamp(uv + vec2(texel.x, 0.0), 0.0, 1.0)) * 0.14;
          acc += texture2D(tDiffuse, clamp(uv - vec2(texel.x, 0.0), 0.0, 1.0)) * 0.14;
          acc += texture2D(tDiffuse, clamp(uv + vec2(0.0, texel.y), 0.0, 1.0)) * 0.14;
          acc += texture2D(tDiffuse, clamp(uv - vec2(0.0, texel.y), 0.0, 1.0)) * 0.14;
          acc += texture2D(tDiffuse, clamp(uv + vec2(texel.x, texel.y), 0.0, 1.0)) * 0.04;
          acc += texture2D(tDiffuse, clamp(uv - vec2(texel.x, texel.y), 0.0, 1.0)) * 0.04;
          acc += texture2D(tDiffuse, clamp(uv + vec2(-texel.x, texel.y), 0.0, 1.0)) * 0.04;
          acc += texture2D(tDiffuse, clamp(uv + vec2(texel.x, -texel.y), 0.0, 1.0)) * 0.04;
          color = acc;
        }
      }

      // Saturation & Contrast grade
      float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
      color.rgb = mix(vec3(luma), color.rgb, uSaturation);
      color.rgb = (color.rgb - 0.5) * uContrast + 0.5;

      // Cinematic Vignette
      if (uVignetteEnabled > 0.5 && uVignetteIntensity > 0.01) {
        vec2 centered = uv - 0.5;
        float vig = smoothstep(0.82, 0.25, length(centered) * (1.0 + uVignetteIntensity * 0.75));
        color.rgb *= mix(1.0 - uVignetteIntensity * 0.85, 1.0, vig);
      }

      gl_FragColor = vec4(clamp(color.rgb, 0.0, 1.0), color.a);
    }
  `,
};

export class PostProcessingPipeline {
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private hd2dPass: ShaderPass;
  private outputPass: OutputPass;
  private config: PostProcessingConfig = createDefaultPostProcessing();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    initialCamera: THREE.Camera,
    width: number,
    height: number
  ) {
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, initialCamera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
      this.config.bloomStrength,
      this.config.bloomRadius,
      this.config.bloomThreshold
    );
    this.hd2dPass = new ShaderPass(HD2D_COMBINED_SHADER);
    this.hd2dPass.uniforms.uResolution.value.set(
      Math.max(1, width),
      Math.max(1, height)
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.hd2dPass);
    this.composer.addPass(this.outputPass);
  }

  updateConfig(cfg?: PostProcessingConfig): void {
    this.config = cfg
      ? { ...createDefaultPostProcessing(), ...cfg }
      : { ...createDefaultPostProcessing(), enabled: false };

    this.bloomPass.enabled = this.config.bloomEnabled;
    this.bloomPass.strength = this.config.bloomStrength;
    this.bloomPass.threshold = this.config.bloomThreshold;
    this.bloomPass.radius = this.config.bloomRadius;

    const u = this.hd2dPass.uniforms;
    u.uTiltEnabled.value = this.config.tiltShiftEnabled ? 1.0 : 0.0;
    u.uTiltFocus.value = this.config.tiltShiftFocus;
    u.uTiltAmount.value = this.config.tiltShiftAmount;
    u.uVignetteEnabled.value = this.config.vignetteEnabled ? 1.0 : 0.0;
    u.uVignetteIntensity.value = this.config.vignetteIntensity;
    u.uPixelateEnabled.value = this.config.pixelateEnabled ? 1.0 : 0.0;
    u.uPixelSize.value = this.config.pixelSize;
    u.uSaturation.value = this.config.saturation;
    u.uContrast.value = this.config.contrast;
  }

  isEnabled(): boolean {
    return Boolean(this.config.enabled);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.hd2dPass.uniforms.uResolution.value.set(w, h);
  }

  render(camera: THREE.Camera): void {
    this.renderPass.camera = camera;
    this.composer.render();
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
