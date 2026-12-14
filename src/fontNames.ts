export const validFontFamily = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.length <= 128 &&
  !/[\x00-\x1f\x7f<>]/.test(value);
export const cssFontFamily = (name: string) =>
  ['sans-serif', 'serif', 'monospace', 'system-ui'].includes(name)
    ? name
    : '"' + name.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
export function usedFontFamilies(value: unknown): string[] {
  const result = new Set<string>();
  const visit = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    for (const [key, item] of Object.entries(v)) {
      if (['assets', 'assetNames', 'assetMetadata', 'fonts'].includes(key)) continue;
      if (key === 'fontFamily' && validFontFamily(item)) result.add(item);
      else if (typeof item === 'object') visit(item);
    }
  };
  visit(value);
  return [...result];
}
