import { cssFontFamily } from './fontNames.js';
import type { TextRun } from './textRuns.js';
import type { CanvasElement } from './model.js';
import { escapeHTML, cssText } from './render.js';
export interface Paragraph {
  text: string;
  runs?: TextRun[];
  lineHeight: number;
  before: number;
  after: number;
  list: 'none' | 'bullet' | 'number';
  level: number;
  fontSize?: number;
}
export const paragraphDefaults = {
  lineHeight: 1.2,
  before: 0,
  after: 0,
  list: 'none' as const,
  level: 0,
};
export function paragraphsOf(e: CanvasElement): Paragraph[] {
  return (
    e.props.paragraphs ??
    (e.props.text ?? '').split('\n').map((text) => ({ ...paragraphDefaults, text }))
  );
}
export function paragraphPatch(paragraphs: Paragraph[]) {
  return { paragraphs, text: paragraphs.map((p) => p.text).join('\n'), legacyTextLayout: false };
}
export function paragraphMarkup(paragraphs: Paragraph[], underline = false): string {
  const counts = [0, 0, 0];
  let previous = 'none';
  return paragraphs
    .map((p, i) => {
      if (p.list !== previous || p.list === 'none') counts.fill(0);
      counts.fill(0, p.level + 1);
      if (p.list === 'number') counts[p.level]++;
      previous = p.list;
      const marker = p.list === 'number' ? `${counts[p.level]}.` : p.list === 'bullet' ? '•' : '';
      const style = cssText({
        position: 'relative',
        lineHeight: String(p.lineHeight),
        paddingTop: p.before,
        paddingBottom: p.after,
        paddingLeft: p.list === 'none' ? 0 : 24 * (p.level + 1),
        fontSize: p.fontSize,
        minHeight: String(p.lineHeight) + 'em',
      });
      return `<div data-paragraph="${i}" style="${style}">${marker ? `<span class="list-marker" contenteditable="false" style="left:${24 * p.level}px">${marker}</span>` : ''}<span data-paragraph-text>${inlineMarkup(p, underline) || '<br>'}</span></div>`;
    })
    .join('<span style="display:none">\n</span>');
}

export function inlineMarkup(p: Paragraph, underline = false): string {
  let offset = 0,
    html = '';
  const plain = (text: string) =>
    underline && text
      ? `<span style="text-decoration:underline">${escapeHTML(text)}</span>`
      : escapeHTML(text);
  for (const r of p.runs ?? []) {
    html += plain(p.text.slice(offset, r.start));
    const s = r.style;
    const style = cssText({
      fontFamily: s.fontFamily ? cssFontFamily(s.fontFamily) : undefined,
      fontSize: s.fontSize,
      color: s.color,
      fontWeight: s.bold === undefined ? undefined : s.bold ? 'bold' : 'normal',
      fontStyle: s.italic === undefined ? undefined : s.italic ? 'italic' : 'normal',
      textDecoration: (s.underline ?? underline) ? 'underline' : 'none',
    });
    html += `<span data-text-run style="${escapeHTML(style)}">${escapeHTML(p.text.slice(r.start, r.end))}</span>`;
    offset = r.end;
  }
  return html + plain(p.text.slice(offset));
}
