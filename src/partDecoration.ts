import type { PartAppearance } from './componentAppearance.js';
/** Content insets are border-box pixels and do not change the stored part geometry. */
export function partDecoration(
  p?: Pick<PartAppearance, 'padding' | 'borderStyle' | 'shadow' | 'borderColor'>,
) {
  return {
    ...(p?.padding
      ? {
          paddingTop: p.padding.top,
          paddingRight: p.padding.right,
          paddingBottom: p.padding.bottom,
          paddingLeft: p.padding.left,
          boxSizing: 'border-box' as const,
          overflowWrap: 'anywhere' as const,
        }
      : {}),
    borderStyle: p?.borderStyle,
    boxShadow:
      p?.shadow === 'offset'
        ? `4px 4px 0 ${p.borderColor ?? '#24364b'}`
        : p?.shadow === 'soft'
          ? '0 5px 16px #17233d22'
          : p?.shadow === 'none'
            ? 'none'
            : undefined,
  };
}
