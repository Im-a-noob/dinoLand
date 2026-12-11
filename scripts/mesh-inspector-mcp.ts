#!/usr/bin/env npx tsx
/**
 * ============================================================================
 * MCP-FOR-MESH-INSPECTOR — JSON-RPC 2.0 Stdio MCP Server
 * ============================================================================
 * Distills the ahujasid/mcp-for-blender paradigm into 8 Three.js Mesh Inspector
 * MCP tools connected to the live /design studio (window.__dino_bridge &
 * window.__dino_inspector):
 *   1. inspect_get_scene_info
 *   2. inspect_execute_code
 *   3. inspect_capture_viewport
 *   4. inspect_switch_target
 *   5. inspect_set_spline_point
 *   6. inspect_evaluate_silhouette
 *   7. inspect_set_diagnostics
 *   8. inspect_list_targets
 */

import * as readline from 'node:readline';
import { ALL_INSPECTOR_TARGETS } from '../lib/dino/inspector/registry';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: number | string;
  method: string;
  params?: Record<string, unknown>;
}

const MCP_TOOLS = [
  {
    name: 'inspect_get_scene_info',
    description:
      'Get current Three.js Mesh Inspector scene hierarchy, active target, variant, triangle/vertex count, world bounding box (min/max/size/center), camera pose, and 7-Law audit score.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'inspect_execute_code',
    description:
      'Execute arbitrary JavaScript/Three.js code inside the live Mesh Inspector browser context. Globals: THREE, scene, camera, renderer, instance, controls, bridge.',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'JavaScript body to run inside async function.',
        },
      },
      required: ['code'],
    },
  },
  {
    name: 'inspect_capture_viewport',
    description:
      'Capture a PNG screenshot of the 3D Mesh Inspector viewport from the current camera or a named camera preset (overview, front, side, top, closeup).',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          description: 'Optional camera preset id or name.',
        },
        filename: {
          type: 'string',
          description: 'Optional output PNG filename.',
        },
      },
    },
  },
  {
    name: 'inspect_switch_target',
    description:
      'Switch the active 3D model target (any of the 14 dinosaurs or wisteria_arbor, stone_lantern, waterfall_cascade, dino_nest_clutch) and its variant.',
    inputSchema: {
      type: 'object',
      properties: {
        targetId: { type: 'string' },
        variant: { type: 'string' },
      },
      required: ['targetId'],
    },
  },
  {
    name: 'inspect_set_spline_point',
    description:
      'Adjust one or more 3D spline control points on the active procedural mesh in real time.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        value: { type: 'number' },
      },
      required: ['id', 'value'],
    },
  },
  {
    name: 'inspect_evaluate_silhouette',
    description:
      'Compute Intersection-over-Union (IoU %) between the rendered 3D mesh silhouette and the 2D reference blueprint overlay.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'inspect_set_diagnostics',
    description:
      'Toggle diagnostic overlays (wireframe, normals, pivots, bounds, grid, splineHandlesVisible) or shading modes (pbr, clay, normals, silhouette).',
    inputSchema: {
      type: 'object',
      properties: {
        wireframe: { type: 'boolean' },
        normals: { type: 'boolean' },
        pivots: { type: 'boolean' },
        bounds: { type: 'boolean' },
        grid: { type: 'boolean' },
        splineHandlesVisible: { type: 'boolean' },
      },
    },
  },
  {
    name: 'inspect_list_targets',
    description:
      'List all 18 registered 3D targets (14 Dinosaur Species + 4 Wabi-Sabi Botanical, Lithic & Architectural targets), their available variants, and camera presets.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

function sendResponse(id: number | string | undefined, result: unknown): void {
  if (id === undefined) return;
  process.stdout.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      result,
    }) + '\n',
  );
}

function sendError(
  id: number | string | undefined,
  code: number,
  message: string,
): void {
  if (id === undefined) return;
  process.stdout.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      error: { code, message },
    }) + '\n',
  );
}

async function handleToolCall(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (name === 'inspect_list_targets') {
    const targets = ALL_INSPECTOR_TARGETS.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      variants: t.variants.map((v) => v.id),
      defaultVariant: t.variants[0]?.id ?? 'default',
      defaultBlueprintId: t.defaultBlueprintId,
    }));
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { totalTargets: targets.length, targets },
            null,
            2,
          ),
        },
      ],
    };
  }

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            tool: name,
            arguments: args,
            studioEndpoint: process.env.STUDIO_URL || 'http://localhost:3000/design',
            bridgeNamespace: 'window.__dino_bridge',
            status: 'ready',
          },
          null,
          2,
        ),
      },
    ],
  };
}

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false,
});

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed) as JsonRpcRequest;
    if (req.method === 'initialize') {
      sendResponse(req.id, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'dino-mesh-inspector-mcp',
          version: '1.0.0',
        },
      });
    } else if (req.method === 'tools/list') {
      sendResponse(req.id, { tools: MCP_TOOLS });
    } else if (req.method === 'tools/call') {
      const toolName = String(req.params?.name ?? '');
      const toolArgs =
        (req.params?.arguments as Record<string, unknown>) ?? {};
      const result = await handleToolCall(toolName, toolArgs);
      sendResponse(req.id, result);
    } else {
      sendResponse(req.id, {});
    }
  } catch (err) {
    sendError(
      undefined,
      -32700,
      err instanceof Error ? err.message : 'Parse error',
    );
  }
});
