'use client';

import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Film,
  Play,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  MeshRefinementAuditReport,
  QaSnapshotFrame,
} from '@/lib/dino/inspector/types';
import { ALL_INSPECTOR_TARGETS } from '@/lib/dino/inspector/registry';

interface StudioQaMcpPanelProps {
  auditReport: MeshRefinementAuditReport | null;
  onAutoFixGroundAndNormals: () => void;
  onCaptureFourAngleQa: () => Promise<QaSnapshotFrame[]>;
  onCaptureEightFrameAnim: () => Promise<QaSnapshotFrame[]>;
  onExecuteMcpCode: (code: string) => Promise<unknown>;
  onGetMcpSceneInfo: () => Record<string, unknown>;
}

const DEFAULT_MCP_SNIPPET = `// MCP Tool: inspect_execute_code
// Available globals: THREE, scene, camera, renderer, instance, controls, bridge
const box = new THREE.Box3().setFromObject(instance.root);
const size = new THREE.Vector3();
box.getSize(size);
return {
  minY: Number(box.min.y.toFixed(4)),
  dimensions: size.toArray().map(n => Number(n.toFixed(3))),
  splinePoints: bridge ? bridge.getControlPoints().length : 0,
};`;

export function StudioQaMcpPanel({
  auditReport,
  onAutoFixGroundAndNormals,
  onCaptureFourAngleQa,
  onCaptureEightFrameAnim,
  onExecuteMcpCode,
  onGetMcpSceneInfo,
}: StudioQaMcpPanelProps) {
  const [qaFrames, setQaFrames] = useState<QaSnapshotFrame[]>([]);
  const [animFrames, setAnimFrames] = useState<QaSnapshotFrame[]>([]);
  const [capturingQa, setCapturingQa] = useState(false);
  const [capturingAnim, setCapturingAnim] = useState(false);
  const [mcpCode, setMcpCode] = useState<string>(DEFAULT_MCP_SNIPPET);
  const [mcpOutput, setMcpOutput] = useState<string>('');
  const [runningMcp, setRunningMcp] = useState(false);

  const handleRun4AngleQa = async () => {
    setCapturingQa(true);
    try {
      const frames = await onCaptureFourAngleQa();
      setQaFrames(frames);
    } finally {
      setCapturingQa(false);
    }
  };

  const handleRun8FrameAnim = async () => {
    setCapturingAnim(true);
    try {
      const frames = await onCaptureEightFrameAnim();
      setAnimFrames(frames);
    } finally {
      setCapturingAnim(false);
    }
  };

  const handleRunMcpSnippet = async () => {
    setRunningMcp(true);
    try {
      const res = await onExecuteMcpCode(mcpCode);
      setMcpOutput(
        typeof res === 'string' ? res : JSON.stringify(res, null, 2),
      );
    } catch (err) {
      setMcpOutput(
        `Error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setRunningMcp(false);
    }
  };

  const handleQuickMcpTool = (toolName: string) => {
    if (toolName === 'inspect_get_scene_info') {
      const info = onGetMcpSceneInfo();
      setMcpOutput(JSON.stringify(info, null, 2));
    } else if (toolName === 'inspect_list_targets') {
      const list = ALL_INSPECTOR_TARGETS.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category,
        variants: t.variants.map((v) => v.id),
      }));
      setMcpOutput(
        JSON.stringify({ totalTargets: list.length, targets: list }, null, 2),
      );
    } else if (toolName === 'inspect_audit_7_laws') {
      setMcpOutput(JSON.stringify(auditReport, null, 2));
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
      {/* Section 1: 7 Universal Laws of 3D Assets Scorecard */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-200">
              7 Universal Laws of 3D Assets
            </span>
          </div>
          {auditReport && (
            <span
              className={`font-mono tabular-nums text-xs font-bold ${
                auditReport.overallScore >= 85
                  ? 'text-emerald-400'
                  : auditReport.overallScore >= 65
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {auditReport.passedCount}/7 LAWS ({auditReport.overallScore}%)
            </span>
          )}
        </div>

        {/* Bounding Box & Ground Plane Readout */}
        {auditReport && (
          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums">
            <div className="rounded bg-stone-950 p-1.5 border border-stone-800">
              <div className="text-stone-500">GROUND MIN Y</div>
              <div
                className={`mt-0.5 font-bold ${
                  Math.abs(auditReport.minY) <= 0.08
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {auditReport.minY.toFixed(3)}u
              </div>
            </div>
            <div className="rounded bg-stone-950 p-1.5 border border-stone-800">
              <div className="text-stone-500">DIMENSIONS</div>
              <div className="text-stone-200 mt-0.5 font-bold">
                {auditReport.dimensions.width}×{auditReport.dimensions.height}×
                {auditReport.dimensions.depth}m
              </div>
            </div>
            <div className="rounded bg-stone-950 p-1.5 border border-stone-800">
              <div className="text-stone-500">INVERTED TRIS</div>
              <div className="text-stone-200 mt-0.5 font-bold">
                {auditReport.invertedNormalTriangles}
              </div>
            </div>
          </div>
        )}

        {/* Auto-Fix Ground Plane & Outward Winding button */}
        <button
          type="button"
          onClick={onAutoFixGroundAndNormals}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase tracking-wider transition-colors"
        >
          <Wrench className="w-3.5 h-3.5" />
          Auto-Seat Ground (y = 0) &amp; Recompute Outward Normals
        </button>

        {/* Individual Law Rows */}
        {auditReport && (
          <div className="space-y-1.5">
            {auditReport.laws.map((law) => (
              <div
                key={law.lawNumber}
                className="rounded bg-stone-950/85 border border-stone-800/85 p-2 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {law.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span className="text-[11px] font-semibold text-stone-200 truncate">
                      Law {law.lawNumber}: {law.title}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[10px] text-stone-400 whitespace-nowrap shrink-0">
                    {law.metricLabel}
                  </span>
                </div>
                <p className="text-[10px] text-stone-400 leading-snug pl-5">
                  {law.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Automated 4-Angle Visual QA & 8-Frame Animation Filmstrip */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-200">
              Closed-Loop Visual QA Filmstrip
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={capturingQa}
              onClick={handleRun4AngleQa}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500 text-stone-950 hover:bg-amber-400 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0"
            >
              <Camera className="w-3 h-3" />
              {capturingQa ? 'Capturing...' : '4-Angle QA'}
            </button>
            <button
              type="button"
              disabled={capturingAnim}
              onClick={handleRun8FrameAnim}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-stone-800 text-stone-200 hover:bg-stone-700 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0"
            >
              <Film className="w-3 h-3" />
              {capturingAnim ? 'Baking...' : '8-Frame Anim'}
            </button>
          </div>
        </div>

        {qaFrames.length > 0 ? (
          <div className="space-y-2">
            <span className="block text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
              4-Angle Orthographic &amp; Perspective Verification
            </span>
            <div className="grid grid-cols-2 gap-2">
              {qaFrames.map((frame) => (
                <div
                  key={frame.id}
                  className="rounded border border-stone-800 bg-stone-950 overflow-hidden group relative"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={frame.dataUrl}
                    alt={frame.label}
                    className="w-full h-24 object-cover bg-stone-950"
                  />
                  <div className="flex items-center justify-between px-2 py-1 bg-stone-900/90 border-t border-stone-800">
                    <span className="text-[10px] font-mono text-stone-300 truncate">
                      {frame.label}
                    </span>
                    <a
                      href={frame.dataUrl}
                      download={`${frame.id}-qa.png`}
                      className="text-amber-400 hover:text-amber-300"
                      title="Download PNG"
                    >
                      <Download className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-stone-500">
            Click <strong>4-Angle QA</strong> to automatically snap Overview,
            Front, Side, and Top verification renders and satisfy Law #7.
          </p>
        )}

        {animFrames.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-stone-800">
            <span className="block text-[10px] uppercase tracking-wider text-sky-400 font-semibold">
              8-Frame Animation Cycle Filmstrip (t = 0.00 → 0.88)
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {animFrames.map((frame) => (
                <div
                  key={frame.id}
                  className="rounded border border-stone-800 bg-stone-950 overflow-hidden"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={frame.dataUrl}
                    alt={frame.label}
                    className="w-full h-14 object-cover"
                  />
                  <div className="px-1.5 py-0.5 text-[9px] font-mono tabular-nums text-stone-400 text-center bg-stone-900">
                    {frame.presetId}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: In-Browser MCP Tool Console (mcp-for-mesh-inspector) */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-200">
              MCP Live Inspector Console
            </span>
          </div>
          <span className="font-mono text-[10px] text-stone-500">
            8 MCP Tools Ready
          </span>
        </div>

        {/* Quick MCP Tool Triggers */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => handleQuickMcpTool('inspect_get_scene_info')}
            className="px-2 py-1 rounded bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[10px] font-mono text-sky-300"
          >
            inspect_get_scene_info
          </button>
          <button
            type="button"
            onClick={() => handleQuickMcpTool('inspect_list_targets')}
            className="px-2 py-1 rounded bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[10px] font-mono text-amber-300"
          >
            inspect_list_targets
          </button>
          <button
            type="button"
            onClick={() => handleQuickMcpTool('inspect_audit_7_laws')}
            className="px-2 py-1 rounded bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[10px] font-mono text-emerald-300"
          >
            inspect_audit_7_laws
          </button>
        </div>

        {/* Live inspect_execute_code Editor */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono text-stone-400">
              inspect_execute_code (Live Three.js Sandbox)
            </span>
            <button
              type="button"
              disabled={runningMcp}
              onClick={handleRunMcpSnippet}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 text-[10px] font-bold uppercase tracking-wider"
            >
              <Play className="w-3 h-3" />
              {runningMcp ? 'Running...' : 'Execute JS'}
            </button>
          </div>
          <textarea
            rows={6}
            value={mcpCode}
            onChange={(e) => setMcpCode(e.target.value)}
            className="w-full rounded bg-stone-950 border border-stone-800 p-2 text-[11px] font-mono text-stone-200 focus:outline-none focus:border-sky-500/60"
          />
        </div>

        {mcpOutput && (
          <div className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-stone-500">
              MCP Tool Response JSON
            </span>
            <pre className="rounded bg-stone-950 border border-stone-800 p-2 text-[10px] font-mono text-emerald-300 overflow-x-auto max-h-48">
              {mcpOutput}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
