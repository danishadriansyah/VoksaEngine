import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { parseGeminiSceneResponse } from '../geminiSceneClient';
import { createStarterProject } from '../projectFactory';
import { buildSceneStateSnapshot } from '../sceneSnapshot';
import {
  buildStandaloneHtml5ZipBlob,
  generateStandaloneRuntimeJs,
} from '../standaloneExporter';
import {
  buildMcpHttpEndpointUrl,
  buildMcpWebSocketUrl,
  maskUrlSecrets,
} from '../../types/ai';

describe('Phase 4 AI Copilot, MCP URL Helpers & Standalone HTML5 Export', () => {
  it('builds compact get_scene_state snapshot with entities, spritesheet tags, and dialogue counts', () => {
    const proj = createStarterProject();
    const snap = buildSceneStateSnapshot(proj);

    expect(snap.projectName).toBe('Forge Sanctum Demo');
    expect(snap.activeScene.cameraMode).toBe('2.5D');
    expect(snap.activeScene.entityCount).toBeGreaterThanOrEqual(8);

    const knightAsset = snap.assets.find((a) => a.id === 'asset_voksa_knight');
    expect(knightAsset?.tags).toEqual(['idle', 'walk', 'jump', 'attack']);

    const dlgAsset = snap.assets.find((a) => a.id === 'asset_dlg_elder');
    expect(dlgAsset?.nodeCount).toBe(4);
  });

  it('parses fenced Gemini JSON responses and strips invalid command types', () => {
    const fenced = `\`\`\`json
    {
      "summary": "Added boss torch and painted bridge",
      "commands": [
        { "type": "CREATE_ENTITY", "name": "Boss Torch", "preset": "pointLight" },
        { "type": "UNKNOWN_BAD_CMD", "foo": 123 },
        { "type": "PAINT_TILES", "entityId": "ent_level_tilemap", "cells": [{ "x": 0, "y": 2, "tileId": 3 }] }
      ]
    }
    \`\`\``;

    const parsed = parseGeminiSceneResponse(fenced);
    expect(parsed.summary).toBe('Added boss torch and painted bridge');
    expect(parsed.commands).toHaveLength(2);
    expect(parsed.commands[0].type).toBe('CREATE_ENTITY');
    expect(parsed.commands[1].type).toBe('PAINT_TILES');

    expect(() => parseGeminiSceneResponse('not json')).toThrow();
    expect(() =>
      parseGeminiSceneResponse(JSON.stringify({ commands: [{ type: 'NOPE' }] }))
    ).toThrow();
  });

  it('converts Cloudflare Worker URLs for WebSocket / HTTP MCP and masks tokens', () => {
    const ws = buildMcpWebSocketUrl(
      'https://voksa-engine-mcp-bridge.demo.workers.dev',
      'supersecret123',
      'tab1'
    );
    expect(ws).toBe(
      'wss://voksa-engine-mcp-bridge.demo.workers.dev/ws?token=supersecret123&session=tab1'
    );

    const mcp = buildMcpHttpEndpointUrl(ws, 'supersecret123', 'tab1');
    expect(mcp).toBe(
      'https://voksa-engine-mcp-bridge.demo.workers.dev/mcp?token=supersecret123&session=tab1'
    );
    expect(maskUrlSecrets(mcp!)).toBe(
      'https://voksa-engine-mcp-bridge.demo.workers.dev/mcp?token=****&session=tab1'
    );
  });

  it('builds a valid standalone HTML5 .zip package ready for itch.io and Netlify', async () => {
    const proj = createStarterProject();
    const { blob, filename } = await buildStandaloneHtml5ZipBlob(proj, {
      title: 'Forge Sanctum HTML5',
    });

    expect(filename).toBe('forge_sanctum_demo_html5.zip');

    const arrayBuf = await blob.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuf);
    const names = Object.keys(zip.files);

    expect(names).toContain('index.html');
    expect(names).toContain('runtime.js');
    expect(names).toContain('game-data.json');
    expect(names).toContain('game-data.js');
    expect(names).toContain('README.txt');

    const html = await zip.file('index.html')!.async('text');
    expect(html).toContain('<title>Forge Sanctum HTML5</title>');
    expect(html).toContain('importmap');

    const gameJson = JSON.parse(await zip.file('game-data.json')!.async('text'));
    expect(gameJson.version).toBe(1);
    expect(gameJson.assets['asset_voksa_knight']).toBeDefined();

    const runtimeSrc = generateStandaloneRuntimeJs();
    expect(runtimeSrc).toContain('bootGame');
    expect(runtimeSrc).toContain('THREE.NearestFilter');

    // Verify generated runtime.js parses as 100% valid JavaScript syntax
    const withoutImports = runtimeSrc.replace(/^import\s+.*$/gm, '');
    expect(() => new Function(withoutImports)).not.toThrow();
  });
});
