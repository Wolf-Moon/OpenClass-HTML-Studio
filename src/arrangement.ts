import type { CanvasElement } from './model';
import { selectionBounds, type Bounds } from './geometry.js';
export interface SnapSettings {
  showGrid: boolean;
  grid: boolean;
  objects: boolean;
  spacing: number;
}
export const defaultSnap: SnapSettings = {
  showGrid: false,
  grid: false,
  objects: false,
  spacing: 10,
};
export function arrangementUnits(elements: CanvasElement[]) {
  const groups = new Map<string, CanvasElement[]>();
  for (const e of elements)
    groups.set(e.groupId ?? e.id, [...(groups.get(e.groupId ?? e.id) ?? []), e]);
  return [...groups.values()].map((items) => ({ items, box: selectionBounds(items) }));
}
export function distribute(elements: CanvasElement[], axis: 'x' | 'y') {
  if (elements.some((e) => e.locked)) return [];
  const units = arrangementUnits(elements).sort((a, b) => a.box[axis] - b.box[axis]);
  if (units.length < 3) return [];
  const size = axis === 'x' ? 'width' : 'height';
  const first = units[0].box,
    last = units.at(-1)!.box;
  const gap =
    (last[axis] + last[size] - first[axis] - units.reduce((sum, unit) => sum + unit.box[size], 0)) /
    (units.length - 1);
  let cursor = first[axis];
  return units.flatMap((unit, i) => {
    const delta = i === 0 || i === units.length - 1 ? 0 : cursor - unit.box[axis];
    cursor += unit.box[size] + gap;
    return unit.items.map((e) => ({ id: e.id, [axis]: e[axis] + delta }));
  });
}
export function snapMove(
  box: Bounds,
  others: CanvasElement[],
  canvas: { width: number; height: number; guides?: { x: number[]; y: number[] } },
  dx: number,
  dy: number,
  scale: number,
  settings: SnapSettings,
) {
  const unitBoxes = arrangementUnits(others.filter((e) => e.visible && !e.locked)).map(
    (u) => u.box,
  );
  const result: { dx: number; dy: number; x?: number; y?: number } = { dx, dy };
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'width' : 'height',
      move = axis === 'x' ? dx : dy;
    const anchors = [
      box[axis] + move,
      box[axis] + move + box[size] / 2,
      box[axis] + move + box[size],
    ];
    const targets: { value: number; priority: number }[] = [];
    if (settings.objects) {
      for (const value of canvas.guides?.[axis] ?? []) targets.push({ value, priority: -1 });
      targets.push(
        { value: canvas[size] / 2, priority: 0 },
        { value: 0, priority: 1 },
        { value: canvas[size], priority: 1 },
      );
      for (const other of unitBoxes)
        for (const value of [other[axis], other[axis] + other[size] / 2, other[axis] + other[size]])
          targets.push({ value, priority: 2 });
    }
    if (settings.grid)
      for (const anchor of anchors)
        targets.push({
          value: Math.round(anchor / settings.spacing) * settings.spacing,
          priority: 3,
        });
    const matches = anchors
      .flatMap((anchor) => targets.map((target) => ({ ...target, delta: target.value - anchor })))
      .filter((match) => Math.abs(match.delta) <= 6 / scale)
      .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta) || a.priority - b.priority);
    if (matches[0]) {
      result[axis === 'x' ? 'dx' : 'dy'] += matches[0].delta;
      result[axis] = matches[0].value;
    }
  }
  return result;
}
