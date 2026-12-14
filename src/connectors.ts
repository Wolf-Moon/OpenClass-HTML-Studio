import type { CanvasElement } from './model.js';
function anchor(e: CanvasElement, side: number) {
  const a = (e.rotation * Math.PI) / 180;
  return {
    x: e.x + e.width / 2 + ((Math.cos(a) * e.width) / 2) * side,
    y: e.y + e.height / 2 + ((Math.sin(a) * e.width) / 2) * side,
  };
}
export function syncConnectors(elements: CanvasElement[]) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return elements.map((e) => {
    if (!e.connector) return e;
    const from = byId.get(e.connector.from),
      to = byId.get(e.connector.to);
    if (!from || !to || from.connector || to.connector) return { ...e, connector: undefined };
    const a = anchor(from, 1),
      b = anchor(to, -1),
      width = Math.max(24, Math.hypot(b.x - a.x, b.y - a.y)),
      height = Math.max(24, e.height);
    const x = (a.x + b.x) / 2 - width / 2,
      y = (a.y + b.y) / 2 - height / 2,
      rotation = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return x === e.x &&
      y === e.y &&
      width === e.width &&
      height === e.height &&
      rotation === e.rotation
      ? e
      : { ...e, x, y, width, height, rotation };
  });
}
export function remapConnector(e: CanvasElement, ids: Map<string, string>) {
  const c = e.connector;
  return c && ids.has(c.from) && ids.has(c.to)
    ? { from: ids.get(c.from)!, to: ids.get(c.to)! }
    : undefined;
}
