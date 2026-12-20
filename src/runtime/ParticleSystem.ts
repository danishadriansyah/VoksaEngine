import * as THREE from 'three';
import type {
  ParticleEmitterComponent,
  ParticlePreset,
} from '../types/components';

interface ParticleSlot {
  active: boolean;
  age: number;
  lifetime: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
}

const MAX_PARTICLES = 140;

export function getParticlePresetDefaults(
  preset: ParticlePreset
): Partial<ParticleEmitterComponent> {
  switch (preset) {
    case 'embers':
      return {
        preset: 'embers',
        emitRate: 14,
        burstCount: 16,
        lifetime: 1.15,
        speed: 1.8,
        spread: 0.9,
        gravity: 0.9,
        startSize: 0.13,
        endSize: 0.02,
        startColor: '#ffb692',
        endColor: '#e07a42',
        loop: true,
      };
    case 'explosion':
      return {
        preset: 'explosion',
        emitRate: 0,
        burstCount: 36,
        lifetime: 0.65,
        speed: 5.2,
        spread: 3.14,
        gravity: -7.5,
        startSize: 0.22,
        endSize: 0.02,
        startColor: '#fbbf24',
        endColor: '#f87171',
        loop: false,
      };
    case 'dust':
      return {
        preset: 'dust',
        emitRate: 0,
        burstCount: 12,
        lifetime: 0.45,
        speed: 1.7,
        spread: 1.8,
        gravity: -1.5,
        startSize: 0.16,
        endSize: 0.04,
        startColor: '#cbd5e1',
        endColor: '#475569',
        loop: false,
      };
    case 'arcane':
      return {
        preset: 'arcane',
        emitRate: 18,
        burstCount: 24,
        lifetime: 1.3,
        speed: 1.4,
        spread: 1.5,
        gravity: 0.5,
        startSize: 0.14,
        endSize: 0.01,
        startColor: '#5cd6ed',
        endColor: '#818cf8',
        loop: true,
      };
    case 'rain':
      return {
        preset: 'rain',
        emitRate: 40,
        burstCount: 20,
        lifetime: 0.9,
        speed: 6.5,
        spread: 0.2,
        gravity: -8,
        startSize: 0.08,
        endSize: 0.05,
        startColor: '#93c5fd',
        endColor: '#38bdf8',
        loop: true,
      };
  }
}

export class ParticleEmitterInstance {
  readonly mesh: THREE.InstancedMesh;
  private slots: ParticleSlot[] = [];
  private component: ParticleEmitterComponent;
  private emitAccumulator = 0;
  private dummy = new THREE.Object3D();
  private startColor = new THREE.Color('#ffb692');
  private endColor = new THREE.Color('#e07a42');
  private workColor = new THREE.Color();

  constructor(component: ParticleEmitterComponent, entityId: string) {
    this.component = component;
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
    });
    this.mesh = new THREE.InstancedMesh(geom, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.entityId = entityId;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots.push({
        active: false,
        age: 0,
        lifetime: 1,
        px: 0,
        py: 0,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.startColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.updateConfig(component);
  }

  updateConfig(component: ParticleEmitterComponent): void {
    this.component = component;
    this.mesh.visible = component.enabled;
    this.startColor.set(component.startColor || '#ffb692');
    this.endColor.set(component.endColor || '#e07a42');
  }

  burst(countOverride?: number, presetOverride?: ParticlePreset): void {
    const cfg = presetOverride
      ? { ...this.component, ...getParticlePresetDefaults(presetOverride) }
      : this.component;
    const count = Math.min(MAX_PARTICLES, Math.max(1, countOverride ?? cfg.burstCount ?? 16));
    const prevStart = this.startColor.clone();
    const prevEnd = this.endColor.clone();
    if (presetOverride) {
      this.startColor.set(cfg.startColor || '#ffb692');
      this.endColor.set(cfg.endColor || '#e07a42');
    }
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (!this.slots[i].active) {
        this.spawnSlot(this.slots[i], cfg);
        spawned += 1;
      }
    }
    if (presetOverride) {
      // Keep burst colors briefly if continuous emitter isn't running
      if (!this.component.loop || this.component.emitRate <= 0) {
        return;
      }
      this.startColor.copy(prevStart);
      this.endColor.copy(prevEnd);
    }
  }

  private spawnSlot(slot: ParticleSlot, cfg: ParticleEmitterComponent): void {
    const spread = Math.max(0.05, cfg.spread);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * spread;
    const speed = cfg.speed * (0.55 + Math.random() * 0.7);

    slot.active = true;
    slot.age = 0;
    slot.lifetime = Math.max(0.1, cfg.lifetime * (0.75 + Math.random() * 0.5));

    if (cfg.preset === 'rain') {
      slot.px = (Math.random() - 0.5) * 6;
      slot.py = 3.5 + Math.random() * 1.5;
      slot.pz = (Math.random() - 0.5) * 3;
      slot.vx = (Math.random() - 0.5) * 0.4;
      slot.vy = -speed;
      slot.vz = 0;
    } else {
      slot.px = (Math.random() - 0.5) * 0.25;
      slot.py = Math.random() * 0.15;
      slot.pz = (Math.random() - 0.5) * 0.25;
      slot.vx = Math.sin(phi) * Math.cos(theta) * speed;
      slot.vy = Math.cos(phi) * speed;
      slot.vz = Math.sin(phi) * Math.sin(theta) * speed * 0.6;
    }
  }

  tick(dt: number): void {
    if (!this.component.enabled) return;

    if (this.component.playing && this.component.loop && this.component.emitRate > 0) {
      this.emitAccumulator += dt * this.component.emitRate;
      const toSpawn = Math.min(12, Math.floor(this.emitAccumulator));
      if (toSpawn > 0) {
        this.emitAccumulator -= toSpawn;
        let spawned = 0;
        for (let i = 0; i < MAX_PARTICLES && spawned < toSpawn; i++) {
          if (!this.slots[i].active) {
            this.spawnSlot(this.slots[i], this.component);
            spawned += 1;
          }
        }
      }
    }

    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const s = this.slots[i];
      if (!s.active) continue;

      dirty = true;
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      s.vy += this.component.gravity * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;

      const t = s.age / s.lifetime;
      const size = Math.max(
        0.005,
        this.component.startSize +
          (this.component.endSize - this.component.startSize) * t
      );

      this.dummy.position.set(s.px, s.py, s.pz);
      this.dummy.rotation.set(t * 2.5, t * 3.1, 0);
      this.dummy.scale.set(size, size, size);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      this.workColor.copy(this.startColor).lerp(this.endColor, t);
      this.mesh.setColorAt(i, this.workColor);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    const mat = this.mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat.dispose();
  }
}
