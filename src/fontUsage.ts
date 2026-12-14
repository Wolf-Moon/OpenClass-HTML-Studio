import type { Project, CanvasElement } from './model.js';
import { resolveComponent } from './components/resolve.js';
import { usedFontFamilies } from './fontNames.js';
/** Resolve active instance values instead of embedding unused library defaults. */
export function projectFontFamilies(p: Project) {
  const found = new Set<string>();
  const add = (v: unknown) => usedFontFamilies(v).forEach((f) => found.add(f));
  const visit = (e: CanvasElement, depth = 0) => {
    if (depth > 3) return;
    if (e.type === 'component') {
      add(e.props.componentTextStyles);
      const r = resolveComponent(p, e);
      add(r.values);
      if (r.definition.hotspot || r.definition.panorama) found.add('Arial');
      for (const child of r.elements) visit(child, depth + 1);
    } else if (e.type === 'text' || e.type === 'teaching') {
      add(e);
      if (e.type === 'teaching') found.add('Arial');
    }
  };
  for (const slide of p.slides) for (const e of slide.elements) visit(e);
  return [...found];
}
