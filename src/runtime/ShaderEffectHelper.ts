import * as THREE from 'three';
import type { ShaderEffectComponent, ShaderFxPreset } from '../types/components';

const PRESET_MODE_MAP: Record<ShaderFxPreset, number> = {
  none: 0,
  outline: 1,
  dissolve: 2,
  water_sway: 3,
  hit_flash: 4,
  hologram: 5,
};

const SPRITE_FX_VERTEX = /* glsl */ `
  varying vec2 vLocalUv;
  void main() {
    vLocalUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SPRITE_FX_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uUvRepeat;
  uniform vec2 uUvOffset;
  uniform vec2 uTexSize;
  uniform vec3 uTint;
  uniform float uOpacity;
  uniform int uMode;
  uniform vec3 uFxColor;
  uniform float uIntensity;
  uniform float uSpeed;
  uniform float uThickness;
  uniform float uTime;
  varying vec2 vLocalUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 toAtlasUv(vec2 localUv) {
    return localUv * uUvRepeat + uUvOffset;
  }

  void main() {
    vec2 localUv = vLocalUv;

    // Water Sway (mode 3)
    if (uMode == 3) {
      float wave = sin(localUv.y * 14.0 + uTime * uSpeed) * uIntensity * 0.04;
      localUv.x = clamp(localUv.x + wave, 0.001, 0.999);
    }

    vec2 atlasUv = toAtlasUv(localUv);
    vec4 tex = texture2D(uMap, atlasUv);
    vec3 col = tex.rgb * uTint;
    float alpha = tex.a * uOpacity;

    // Pixel Outline (mode 1)
    if (uMode == 1 && tex.a < 0.5) {
      vec2 stepUv = (vec2(max(1.0, uThickness)) / max(uTexSize, vec2(1.0))) * abs(uUvRepeat);
      float neighbor = 0.0;
      neighbor = max(neighbor, texture2D(uMap, atlasUv + vec2(stepUv.x, 0.0)).a);
      neighbor = max(neighbor, texture2D(uMap, atlasUv - vec2(stepUv.x, 0.0)).a);
      neighbor = max(neighbor, texture2D(uMap, atlasUv + vec2(0.0, stepUv.y)).a);
      neighbor = max(neighbor, texture2D(uMap, atlasUv - vec2(0.0, stepUv.y)).a);
      if (neighbor >= 0.5) {
        gl_FragColor = vec4(uFxColor, uOpacity);
        return;
      }
      discard;
    }

    if (alpha < 0.05) discard;

    // Pixel Dissolve (mode 2)
    if (uMode == 2) {
      float n = hash21(floor(localUv * 28.0));
      if (n < uIntensity) discard;
      float edge = smoothstep(uIntensity + 0.14, uIntensity, n);
      col = mix(col, uFxColor, edge);
    }

    // Hit Flash (mode 4)
    if (uMode == 4) {
      col = mix(col, uFxColor, clamp(uIntensity, 0.0, 1.0));
    }

    // Hologram Scanlines (mode 5)
    if (uMode == 5) {
      float scan = 0.72 + 0.28 * sin(localUv.y * 64.0 - uTime * uSpeed * 4.0);
      col = mix(col, uFxColor, 0.55) * scan;
      alpha *= mix(0.95, 0.55, clamp(uIntensity, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createSpriteFxShaderMaterial(
  texture: THREE.Texture,
  fx: ShaderEffectComponent,
  tint: string,
  opacity: number
): THREE.ShaderMaterial {
  const img = texture.image as { width?: number; height?: number } | undefined;
  const w = img?.width || 32;
  const h = img?.height || 32;

  return new THREE.ShaderMaterial({
    vertexShader: SPRITE_FX_VERTEX,
    fragmentShader: SPRITE_FX_FRAGMENT,
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uUvRepeat: { value: new THREE.Vector2(texture.repeat.x, texture.repeat.y) },
      uUvOffset: { value: new THREE.Vector2(texture.offset.x, texture.offset.y) },
      uTexSize: { value: new THREE.Vector2(w, h) },
      uTint: { value: new THREE.Color(tint || '#ffffff') },
      uOpacity: { value: opacity },
      uMode: { value: PRESET_MODE_MAP[fx.preset] ?? 0 },
      uFxColor: { value: new THREE.Color(fx.color || '#5cd6ed') },
      uIntensity: { value: fx.intensity ?? 0.65 },
      uSpeed: { value: fx.speed ?? 2.5 },
      uThickness: { value: fx.thickness ?? 1.5 },
      uTime: { value: 0 },
    },
  });
}

export function updateSpriteFxMaterialUniforms(
  mat: THREE.ShaderMaterial,
  texture: THREE.Texture,
  fx: ShaderEffectComponent,
  tint: string,
  opacity: number,
  time: number
): void {
  const u = mat.uniforms;
  if (!u || !u.uMode) return;
  u.uMap.value = texture;
  u.uUvRepeat.value.set(texture.repeat.x, texture.repeat.y);
  u.uUvOffset.value.set(texture.offset.x, texture.offset.y);
  u.uTint.value.set(tint || '#ffffff');
  u.uOpacity.value = opacity;
  u.uMode.value = PRESET_MODE_MAP[fx.preset] ?? 0;
  u.uFxColor.value.set(fx.color || '#5cd6ed');
  u.uIntensity.value = fx.intensity ?? 0.65;
  u.uSpeed.value = fx.speed ?? 2.5;
  u.uThickness.value = fx.thickness ?? 1.5;
  u.uTime.value = time;
}
