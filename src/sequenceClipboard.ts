import { boundAnimationIds } from './animationOperations.js';
import type { CanvasElement, Slide } from './model';
import { allEventActions } from './mediaEnd.js';
import { reference, type SequenceSet } from './sequences.js';

/** Include the targets required by copied sequence triggers; never create dangling references. */
export function sequenceClipboard(source: Slide, selected: CanvasElement[]) {
  const ids = new Set(selected.map((e) => e.id)),
    sequences = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const e of source.elements.filter((e) => ids.has(e.id)))
      for (const action of allEventActions(e)) {
        if (action.type !== 'sequence') continue;
        sequences.add(action.sequenceId);
        const seq = source.sequences?.sub.find((s) => s.id === action.sequenceId);
        for (const r of seq?.entries ?? []) {
          const target = source.elements.find((e) =>
            e.animations?.some((a) => a.id === r.animationId),
          );
          if (target && !ids.has(target.id)) {
            ids.add(target.id);
            changed = true;
          }
        }
      }
  }
  return {
    elements: source.elements.filter((e) => ids.has(e.id)),
    sequences: source.sequences?.sub.filter((s) => sequences.has(s.id)) ?? [],
  };
}

export function pasteSequences(
  source: Slide,
  selected: CanvasElement[],
  destination: Slide,
  clone: (items: CanvasElement[], offset: number) => CanvasElement[],
  offset: number,
) {
  const payload = sequenceClipboard(source, selected),
    items = clone(payload.elements, offset);
  const animations = new Map<string, string>();
  for (const [i, e] of payload.elements.entries())
    for (const [j, a] of (e.animations ?? []).entries())
      animations.set(a.id, items[i].animations![j].id);
  const sequenceIds = new Map(payload.sequences.map((s) => [s.id, crypto.randomUUID()]));
  const variableNames = new Map<string, string>();
  const variables = structuredClone(destination.variables ?? []);
  if (source.id !== destination.id)
    for (const v of source.variables ?? []) {
      let name = v.name,
        n = 2;
      while (variables.some((x) => x.name === name)) name = v.name.slice(0, 90) + ' 副本 ' + n++;
      variableNames.set('page.' + v.name, 'page.' + name);
      variables.push({ ...structuredClone(v), name });
    }
  const remap = (v: any): any =>
    Array.isArray(v)
      ? v.map(remap)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v).map(([k, x]) => [
              k,
              k === 'sequenceId' && typeof x === 'string'
                ? (sequenceIds.get(x) ?? x)
                : k === 'variable' && typeof x === 'string'
                  ? (variableNames.get(x) ?? x)
                  : k === 'variableText' && typeof x === 'string'
                    ? (variableNames.get(x) ?? x)
                    : remap(x),
            ]),
          )
        : v;
  const copied = items.map(remap) as CanvasElement[];
  let sequences: SequenceSet | undefined =
    destination.sequences && structuredClone(destination.sequences);
  if (payload.sequences.length || sequences) {
    sequences ??= {
      version: 1,
      main: destination.elements
        .flatMap((e) => e.animations ?? [])
        .filter((a) => !boundAnimationIds(destination).has(a.id))
        .sort((a, b) => a.order - b.order)
        .map(reference),
      sub: [],
    };
    sequences.main.push(
      ...(source.sequences?.main ?? [])
        .filter((r) => animations.has(r.animationId))
        .map((r) => ({
          ...r,
          id: crypto.randomUUID(),
          animationId: animations.get(r.animationId)!,
        })),
    );
    sequences.sub.push(
      ...payload.sequences.map((s) => ({
        ...structuredClone(s),
        id: sequenceIds.get(s.id)!,
        name: s.name + ' 副本',
        entries: s.entries.map((r) => ({
          ...r,
          id: crypto.randomUUID(),
          animationId: animations.get(r.animationId)!,
        })),
      })),
    );
  }
  return { items: copied, sequences, variables };
}
