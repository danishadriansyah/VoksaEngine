import { describe, expect, it } from 'vitest';
import { createDefaultComponent, getActiveScene } from '../commandDispatcher';
import {
  computePathLength,
  samplePathPoint,
  samplePathPolyline,
} from '../pathSpline';
import { createStarterProject } from '../projectFactory';
import { generateStandaloneRuntimeJs } from '../standaloneExporter';
import { APP_RELEASE_LABEL, APP_VERSION, CURRENT_PHASE } from '../version';
import {
  createStarterVisualScriptGraph,
  traverseVisualScriptGraph,
} from '../visualScriptGraph';
import { GameplayRuntime } from '../../runtime/GameplayRuntime';
import type {
  EventGraphComponent,
  PathFollowerComponent,
} from '../../types/components';

describe('Phase 20 (v1.6.0) Node-Based Visual Scripting (Blueprint) & Waypoint Path2D/3D', () => {
  it('samples linear & Catmull-Rom 2D/3D waypoint splines smoothly with accurate length', () => {
    const pts: Array<[number, number, number]> = [
      [0, 0, 0],
      [2, 2, 0],
      [4, 0, 0],
    ];
    const start = samplePathPoint(pts, 0, 'linear', false);
    const mid = samplePathPoint(pts, 0.5, 'linear', false);
    const end = samplePathPoint(pts, 1, 'linear', false);

    expect(start.position).toEqual([0, 0, 0]);
    expect(mid.position[0]).toBeCloseTo(2, 4);
    expect(mid.position[1]).toBeCloseTo(2, 4);
    expect(end.position).toEqual([4, 0, 0]);

    const smoothMid = samplePathPoint(pts, 0.25, 'catmullRom', false);
    expect(smoothMid.position[0]).toBeGreaterThan(0);
    expect(smoothMid.position[1]).toBeGreaterThan(0);

    const poly = samplePathPolyline(pts, 'catmullRom', false, 8);
    expect(poly.length).toBe(17);
    expect(computePathLength(pts, 'linear', false)).toBeCloseTo(Math.hypot(2, 2) * 2, 1);
  });

  it('moves entities along PathFollower spline routes in GameplayRuntime (loop / pingpong / once)', () => {
    const project = createStarterProject();
    if (project.hud) project.hud.showTitleScreen = false;
    const scene = getActiveScene(project);
    const pathComp = createDefaultComponent('PathFollower', {
      points: [
        [0, 0, 0],
        [4, 0, 0],
      ],
      curve: 'linear',
      mode: 'once',
      speed: 4,
      playing: true,
      relativeToStart: true,
    }) as PathFollowerComponent;

    scene.entities['ent_drone'] = {
      id: 'ent_drone',
      name: 'Patrol Drone',
      parentId: null,
      childIds: [],
      visible: true,
      locked: false,
      transform: { position: [1, 2, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      components: [pathComp],
    };
    scene.rootIds.push('ent_drone');

    const rt = new GameplayRuntime();
    for (let i = 0; i < 30; i++) {
      rt.step(project, { keysDown: new Set(), keysPressedThisFrame: new Set() }, 1 / 60);
    }
    // After 0.5s at 4 u/s, drone moved ~2 units from x=1 -> x~3
    expect(scene.entities['ent_drone'].transform.position[0]).toBeCloseTo(3, 1);
  });

  it('evaluates Blueprint Visual Script graphs with True/False condition branching and cycle safety', () => {
    const starter = createStarterVisualScriptGraph();
    const firedTrue: string[] = [];
    const countTrue = traverseVisualScriptGraph(
      starter.nodes,
      starter.edges,
      'trigger_key',
      'KeyF',
      {
        getScore: () => 10,
        getHp: () => 100,
        hasItem: () => false,
        onAction: (n) => firedTrue.push(n.kind),
      }
    );
    expect(countTrue).toBe(3);
    expect(firedTrue).toEqual(['action_sfx', 'action_add_score', 'action_shake']);

    // If condition fails (score < 50), false branch fires instead of true branch
    const branchNodes = [
      { id: 't1', kind: 'trigger_start' as const, label: 'Start', x: 0, y: 0, param: '' },
      { id: 'c1', kind: 'cond_compare_score' as const, label: 'Score >= 50', x: 100, y: 0, param: '50' },
      { id: 'a1', kind: 'action_log' as const, label: 'Win', x: 200, y: 0, param: 'HIGH' },
      { id: 'a2', kind: 'action_log' as const, label: 'Low', x: 200, y: 80, param: 'LOW' },
    ];
    const branchEdges = [
      { id: 'e1', fromNodeId: 't1', fromPort: 'out' as const, toNodeId: 'c1' },
      { id: 'e2', fromNodeId: 'c1', fromPort: 'true' as const, toNodeId: 'a1' },
      { id: 'e3', fromNodeId: 'c1', fromPort: 'false' as const, toNodeId: 'a2' },
    ];
    const logs: string[] = [];
    traverseVisualScriptGraph(branchNodes, branchEdges, 'trigger_start', undefined, {
      getScore: () => 10,
      getHp: () => 100,
      hasItem: () => false,
      onAction: (n) => logs.push(n.param),
    });
    expect(logs).toEqual(['LOW']);
  });

  it('executes EventGraph Blueprint nodes live inside GameplayRuntime on key press', () => {
    const project = createStarterProject();
    if (project.hud) {
      project.hud.showTitleScreen = false;
      project.hud.scoreValue = 0;
    }
    const scene = getActiveScene(project);
    const starter = createStarterVisualScriptGraph();
    const targetEnt = Object.values(scene.entities)[0];
    const graphComp: EventGraphComponent = {
      id: 'cmp_bp_test',
      type: 'EventGraph',
      enabled: true,
      rules: [],
      nodes: starter.nodes,
      edges: starter.edges,
    };
    targetEnt.components.push(graphComp);

    const rt = new GameplayRuntime();
    rt.step(
      project,
      { keysDown: new Set(['KeyF']), keysPressedThisFrame: new Set(['KeyF']) },
      1 / 60
    );

    expect(project.hud?.scoreValue).toBe(25);
    expect(rt.getActiveShakeIntensity()).toBeGreaterThan(0);
  });

  it('embeds PathFollower spline math and Blueprint graph runner in standalone runtime.js', () => {
    const js = generateStandaloneRuntimeJs();
    expect(js).toContain('samplePathPt');
    expect(js).toContain('runVisualNodes');
    expect(js).toContain("c.type === 'PathFollower'");
    const withoutImports = js.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });

  it('tracks Phase 20 (v1.6.0) semantic release metadata', () => {
    expect(CURRENT_PHASE).toBeGreaterThanOrEqual(20);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_RELEASE_LABEL).toContain(`Phase ${CURRENT_PHASE}`);
  });
});
