import type { Cat, Level, NodeDef, ZoneDef } from '../data/types';

export const NODE_W = 184;
export const NODE_H = 72;
const COL = 270;
const ROW = 150;
/** Gaps wider than this many grid units are collapsed, so low levels stay compact. */
const CAP = 1.5;
const PAD = 22;
const HEAD = 40;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ZoneBox {
  id: string;
  label: string;
  short: string;
  /** show the short name as a watermark when zoomed far out */
  mark: boolean;
  cat: Cat;
  rect: Rect;
  depth: number;
}

export interface Layout {
  nodes: NodeDef[];
  rects: Record<string, Rect>;
  zones: ZoneBox[];
}

function axis(values: number[], unit: number) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const map = new Map<number, number>();
  let pos = 0;
  sorted.forEach((v, i) => {
    if (i) pos += Math.min(v - sorted[i - 1], CAP) * unit;
    map.set(v, pos);
  });
  return map;
}

export function computeLayout(level: Level, allNodes: NodeDef[], allZones: ZoneDef[]): Layout {
  const nodes = allNodes.filter((n) => level >= n.min && (!n.max || level <= n.max));
  const xs = axis(nodes.map((n) => n.col), COL);
  const ys = axis(nodes.map((n) => n.row), ROW);

  const rects: Record<string, Rect> = {};
  for (const n of nodes) rects[n.id] = { x: xs.get(n.col)!, y: ys.get(n.row)!, w: NODE_W, h: NODE_H };

  const byId = new Map(allZones.map((z) => [z.id, z]));
  const active = (z: ZoneDef) => level >= (z.min ?? 1);
  /** nearest ancestor zone that exists at this level */
  const parentOf = (id?: string): string | undefined => {
    let p = id ? byId.get(id) : undefined;
    while (p && !active(p)) p = p.parent ? byId.get(p.parent) : undefined;
    return p?.id;
  };
  const depthOf = (z: ZoneDef): number => {
    const p = parentOf(z.parent);
    return p ? depthOf(byId.get(p)!) + 1 : 0;
  };

  const zones = allZones.filter(active).map((z) => ({ z, depth: depthOf(z) }));
  zones.sort((a, b) => b.depth - a.depth);

  const boxes = new Map<string, Rect>();
  const out: ZoneBox[] = [];
  for (const { z, depth } of zones) {
    const members: Rect[] = [
      ...nodes.filter((n) => parentOf(n.zone) === z.id).map((n) => rects[n.id]),
      ...zones.filter((c) => parentOf(c.z.parent) === z.id && boxes.has(c.z.id)).map((c) => boxes.get(c.z.id)!),
    ];
    if (!members.length) continue;
    const x1 = Math.min(...members.map((m) => m.x)) - PAD;
    const y1 = Math.min(...members.map((m) => m.y)) - HEAD;
    const x2 = Math.max(...members.map((m) => m.x + m.w)) + PAD;
    const y2 = Math.max(...members.map((m) => m.y + m.h)) + PAD;
    const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    boxes.set(z.id, rect);
    const parent = parentOf(z.parent);
    const mark = z.short !== '' && (depth === 0 || (depth === 1 && byId.get(parent!)?.short === ''));
    out.push({ id: z.id, label: z.labels?.[level] ?? z.label, short: z.short ?? z.label, mark, cat: z.cat, rect, depth });
  }
  out.sort((a, b) => a.depth - b.depth);
  return { nodes, rects, zones: out };
}

export const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Point on the border of r (plus a small gap) in the direction of `toward`. */
export function clip(r: Rect, toward: { x: number; y: number }) {
  const c = center(r);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const sx = dx ? (r.w / 2 + 6) / Math.abs(dx) : Infinity;
  const sy = dy ? (r.h / 2 + 6) / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: c.x + dx * s, y: c.y + dy * s };
}
