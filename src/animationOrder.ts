import type { CanvasElement } from './model.js';
/** Changed/new animations take their requested slot; occupants and later slots move together. */
export function insertAnimationOrders(
  before: CanvasElement[],
  after: CanvasElement[],
): CanvasElement[] {
  const old = new Map(
    before.flatMap((e) => (e.animations ?? []).map((a) => [a.id, a.order] as const)),
  );
  const all = after.flatMap((e) => e.animations ?? []),
    changed = all.filter(
      (a) => Number.isFinite(a.order) && (!old.has(a.id) || old.get(a.id) !== a.order),
    );
  if (!changed.length) return after;
  const active = new Map(all.filter((a) => !changed.includes(a)).map((a) => [a.id, a.order]));
  for (const a of changed) {
    const requested = Math.max(0, Math.round(a.order));
    if ([...active.values()].includes(requested))
      for (const [id, n] of active) if (n >= requested) active.set(id, n + 1);
    active.set(a.id, requested);
  }
  return after.map((e) => {
    if (!e.animations?.some((a) => active.get(a.id) !== a.order)) return e;
    return {
      ...e,
      animations: e.animations.map((a) => ({ ...a, order: active.get(a.id) ?? a.order })),
    };
  });
}
