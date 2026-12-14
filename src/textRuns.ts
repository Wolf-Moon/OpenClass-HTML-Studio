import type { CanvasElement } from './model.js';
import type { Paragraph } from './paragraphs.js';
export interface TextStyle {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}
export interface TextRun {
  start: number;
  end: number;
  style: TextStyle;
}
export function styleAt(p: Paragraph, offset: number): TextStyle {
  return p.runs?.find((r) => r.start <= offset && r.end > offset)?.style ?? {};
}
export function sliceText(p: Paragraph, start: number, end: number): Paragraph {
  return {
    ...p,
    text: p.text.slice(start, end),
    runs: p.runs
      ?.filter((r) => r.end > start && r.start < end)
      .map((r) => ({
        start: Math.max(start, r.start) - start,
        end: Math.min(end, r.end) - start,
        style: { ...r.style },
      })),
  };
}
export function joinText(parts: Paragraph[]): Paragraph {
  let text = '';
  const runs: TextRun[] = [];
  for (const p of parts) {
    for (const r of p.runs ?? []) {
      const next = { ...r, start: r.start + text.length, end: r.end + text.length };
      const last = runs.at(-1);
      if (
        last &&
        last.end === next.start &&
        JSON.stringify(last.style) === JSON.stringify(next.style)
      )
        last.end = next.end;
      else runs.push(next);
    }
    text += p.text;
  }
  return { ...parts[0], text, runs: runs.length ? runs : undefined };
}
export function formatText(
  p: Paragraph,
  start: number,
  end: number,
  patch: TextStyle | null,
): Paragraph {
  if (start >= end) return p;
  const points = [
    ...new Set([
      start,
      end,
      ...(p.runs ?? []).flatMap((r) => [r.start, r.end]).filter((x) => x > start && x < end),
    ]),
  ].sort((a, b) => a - b);
  const parts = [sliceText(p, 0, start)];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1];
    const style = patch === null ? {} : { ...styleAt(p, a), ...patch };
    parts.push({
      ...p,
      text: p.text.slice(a, b),
      runs: Object.keys(style).length ? [{ start: 0, end: b - a, style }] : undefined,
    });
  }
  parts.push(sliceText(p, end, p.text.length));
  return joinText(parts);
}
// Preserve unchanged prefixes/suffixes for inspector edits and IME DOM updates.
export function reconcileText(p: Paragraph, text: string): Paragraph {
  let a = 0,
    b = 0;
  while (a < p.text.length && a < text.length && p.text[a] === text[a]) a++;
  while (
    b < p.text.length - a &&
    b < text.length - a &&
    p.text[p.text.length - 1 - b] === text[text.length - 1 - b]
  )
    b++;
  const middle = text.slice(a, text.length - b),
    style = styleAt(p, Math.max(0, a - 1));
  return joinText([
    sliceText(p, 0, a),
    {
      ...p,
      text: middle,
      runs:
        middle && Object.keys(style).length ? [{ start: 0, end: middle.length, style }] : undefined,
    },
    sliceText(p, p.text.length - b, p.text.length),
  ]);
}

export function textFonts(e: CanvasElement): string[] {
  return [
    e.props.fontFamily,
    ...(e.props.paragraphs ?? []).flatMap((p) =>
      (p.runs ?? []).flatMap((r) => (r.style.fontFamily ? [r.style.fontFamily] : [])),
    ),
  ];
}
export function replaceTextFonts(
  e: CanvasElement,
  mapping: (family: string) => string,
): CanvasElement {
  return {
    ...e,
    props: {
      ...e.props,
      fontFamily: mapping(e.props.fontFamily),
      ...(e.props.paragraphs
        ? {
            paragraphs: e.props.paragraphs.map((p) => ({
              ...p,
              runs: p.runs?.map((r) => ({
                ...r,
                style: {
                  ...r.style,
                  ...(r.style.fontFamily ? { fontFamily: mapping(r.style.fontFamily) } : {}),
                },
              })),
            })),
          }
        : {}),
    },
  };
}
