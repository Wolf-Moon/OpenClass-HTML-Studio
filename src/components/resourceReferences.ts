import { editorAssetIds } from './editorSchema.js';
import type { ComponentDefinition } from './model.js';
/** Reserved asset-reference keys in host-owned component schemas. Never infer refs from arbitrary text. */
export function declaredAssetIds(value: unknown): Set<string> {
  const ids = new Set<string>();
  const visit = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 40) return;
    if (Array.isArray(v)) {
      for (const child of v) visit(child, depth + 1);
      return;
    }
    for (const [key, child] of Object.entries(v)) {
      if (
        ['assetId', 'iconAssetId', 'narrationAssetId', 'speechModelAssetId'].includes(key) &&
        typeof child === 'string' &&
        child
      )
        ids.add(child);
      else if (key === 'assetReferences' && Array.isArray(child))
        child.forEach((id) => {
          if (typeof id === 'string' && id) ids.add(id);
        });
      else if (
        !['src', 'variables', 'dataBindings', 'literal'].includes(key) &&
        !(key === 'default' && ['list', 'dictionary'].includes(String((v as any).type)))
      )
        visit(child, depth + 1);
    }
  };
  visit(value, 0);
  return ids;
}
export function definitionAssetIds(d: ComponentDefinition): Set<string> {
  const ids = declaredAssetIds(d);
  for (const id of editorAssetIds(d.editor,Object.fromEntries(d.parameters.map(p=>[p.key,p.default])))) ids.add(id);
  for (const p of d.parameters)
    if (['image', 'media', 'scratchProject'].includes(p.type) && typeof p.default === 'string' && p.default)
      ids.add(p.default);
  for (const s of d.states)
    for (const o of s.overrides)
      if (o.path === 'props.assetId' && typeof o.value === 'string' && o.value) ids.add(o.value);
  for (const child of Object.values(d.definitions ?? {}))
    for (const id of definitionAssetIds(child)) ids.add(id);
  return ids;
}

/** Data collection parameters are plain JSON, not implicit media references. */
export function resourceParameterValues(d: ComponentDefinition, values: Record<string, unknown>) {
  return {editorAssetReferences: {assetReferences:[...editorAssetIds(d.editor,values), ...d.parameters.filter(p=>['image','media','scratchProject'].includes(p.type)).map(p=>values[p.key]).filter((v):v is string=>typeof v==='string'&&!!v)]}, ...Object.fromEntries(
    Object.entries(values).filter(
      ([key]) =>
        !d.parameters.some((p) => p.key === key && ['list', 'dictionary'].includes(p.type)),
    ),
  )};
}
