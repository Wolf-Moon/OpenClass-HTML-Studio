import type { CanvasElement, TextInteraction } from '../model.js';
import type { Tour } from './model.js';

// Read-only adapter for animation routing / inspection; never persisted as text interactions.
export function panoramaAnimationBindings(element: CanvasElement): TextInteraction[] {
  if (element.type !== 'component') return [];
  const tour = (element.props.component as any)?.overrides?.tour as Tour | undefined;
  return (tour?.scenes ?? []).flatMap((s) =>
    s.hotspots.flatMap((h) =>
      h.action === 'animation' && h.targetId && h.animationId
        ? [
            {
              version: 1,
              mode: 'animation',
              targetId: h.targetId,
              animationId: h.animationId,
              hotspotId: h.name,
            } as TextInteraction,
          ]
        : [],
    ),
  );
}
