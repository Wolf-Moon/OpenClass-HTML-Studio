import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FontFamilySelect } from '../LocalFonts';
import { directTextEdits } from './runtime';
import type { TextAppearance } from './textAppearance';
import './quickText.css';

type Style = Record<string, string>;
type Line = { style: Style; runs: { text: string; style: Style }[] };
export type TextEdit = { before: string; after: string; lines?: Line[] };
const chars = [
  'font-family',
  'font-size',
  'color',
  'font-weight',
  'font-style',
  'text-decoration-line',
  'letter-spacing',
  'background-color',
];
const paragraphs = [
  'text-align',
  'line-height',
  'text-indent',
  'padding-left',
  'margin-top',
  'margin-bottom',
];
function properties(node: HTMLElement, keys: string[]) {
  const result: Style = {};
  for (const key of keys) {
    const v = node.style.getPropertyValue(key);
    if (v) result[key] = v;
  }
  return result;
}
// Copy text and supported typography only. Never transfer authored markup to the host.
function readLines(root: HTMLElement) {
  const lines: Line[] = [];
  let current: Line | undefined;
  function visit(node: Node, style: Style) {
    const block = node instanceof HTMLElement && node.matches('p,div');
    if (block || !current) {
      current = { style: block ? properties(node as HTMLElement, paragraphs) : {}, runs: [] };
      lines.push(current);
    }
    if (node.nodeType === 3) {
      const last = current.runs.at(-1),
        text = node.textContent || '';
      if (last && JSON.stringify(last.style) === JSON.stringify(style)) last.text += text;
      else if (text) current.runs.push({ text, style });
    } else if (node instanceof HTMLElement) {
      const next = { ...style, ...properties(node, chars) };
      for (const child of node.childNodes) visit(child, next);
      if (block) current = undefined;
    }
  }
  for (const node of root.childNodes) visit(node, {});
  return lines;
}
function colorHex(color: string) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  const rgb = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return rgb
    ? '#' +
        rgb
          .slice(1, 4)
          .map((x) => Number(x).toString(16).padStart(2, '0'))
          .join('')
    : '#152338';
}
export function QuickTextEditor({
  value,
  appearance: a,
  onApply,
  onCancel,
}: {
  value: TextEdit;
  appearance: TextAppearance & { textAlign?: string; lineHeight?: string; letterSpacing?: string };
  onApply: (edit: TextEdit) => void;
  onCancel: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null),
    saved = useRef<Range | null>(null);
  const [error, setError] = useState(''),
    [current, setCurrent] = useState<Style>({});
  const [fixed, setFixed] = useState(false);
  const initial = useRef('');
  const remember = () => {
    const sel = window.getSelection(),
      root = body.current;
    if (!sel?.rangeCount || !root) return;
    const r = sel.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer)) return;
    saved.current = r.cloneRange();
    const start = r.startContainer;
    const el =
      start === root
        ? root.querySelector('span') || root.firstElementChild || root
        : start instanceof Element
          ? start
          : start.parentElement;
    if (!el) return;
    const css = getComputedStyle(el),
      line = el.closest('div:not([contenteditable])');
    const p = line && root.contains(line) ? properties(line as HTMLElement, paragraphs) : {};
    setCurrent({ ...Object.fromEntries(chars.map((k) => [k, css.getPropertyValue(k)])), ...p });
    setFixed(!!p['line-height']?.endsWith('px'));
  };
  useLayoutEffect(() => {
    const popup = modal.current!;
    popup.showModal();
    const root = body.current!;
    const lines = Array.isArray(value.lines)
      ? value.lines
      : value.after.split('\n').map((text) => ({ runs: [{ text }] }));
    const content = directTextEdits({}).richContent(lines, true);
    root.replaceChildren(...content.childNodes);
    initial.current = JSON.stringify(readLines(root));
    root.focus();
    const range = document.createRange();
    range.selectNodeContents(root);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    remember();
    document.addEventListener('selectionchange', remember);
    return () => {
      document.removeEventListener('selectionchange', remember);
      popup.close();
    };
  }, []);
  const apply = () => {
    const lines = readLines(body.current!);
    if (JSON.stringify(lines) === initial.current) {
      onCancel();
      return;
    }
    const after = lines.map((l) => l.runs.map((r) => r.text).join('')).join('\n');
    if (after.length > 10000) {
      setError('文字超过 10000 字，请缩短后再应用。');
      return;
    }
    if (a.placeholder) {
      onApply({ before: value.before, after });
      return;
    }
    const formatted =
      lines.length > 1 ||
      lines.some(
        (l) => Object.keys(l.style).length || l.runs.some((r) => Object.keys(r.style).length),
      );
    onApply({ before: value.before, after, ...(formatted ? { lines } : {}) });
  };
  function format(style: Style, paragraph = false) {
    const root = body.current!;
    const r = saved.current?.cloneRange() ?? document.createRange();
    if (!root.contains(r.commonAncestorContainer) || (!paragraph && r.collapsed))
      r.selectNodeContents(root);
    const set = (el: HTMLElement) => {
      for (const [k, v] of Object.entries(style)) el.style.setProperty(k, v, 'important');
    };
    if (paragraph) {
      if (!root.querySelector(':scope > div,:scope > p')) {
        const row = document.createElement('div');
        row.append(...root.childNodes);
        root.append(row);
        r.selectNodeContents(row);
      }
      for (const node of root.children)
        if (node instanceof HTMLElement && r.intersectsNode(node)) set(node);
    } else {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const pieces: { node: Text; start: number; end: number }[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (!r.intersectsNode(node)) continue;
        const start = node === r.startContainer ? r.startOffset : 0,
          end = node === r.endContainer ? r.endOffset : node.length;
        if (end > start) pieces.push({ node, start, end });
      }
      if (!pieces.length) return;
      const selected = pieces.map(({ node, start, end }) => {
        if (end < node.length) node.splitText(end);
        const text = start ? node.splitText(start) : node;
        // A colour picker and number fields can emit many input events for one selection.
        if (text.parentElement?.tagName === 'SPAN' && text.parentElement.childNodes.length === 1) {
          set(text.parentElement);
          return text;
        }
        const span = document.createElement('span');
        set(span);
        text.replaceWith(span);
        span.append(text);
        return text;
      });
      r.setStart(selected[0], 0);
      r.setEnd(selected.at(-1)!, selected.at(-1)!.length);
    }
    saved.current = r.cloneRange();
    if (!document.activeElement?.matches('input,select')) {
      const sel = window.getSelection()!;
      root.focus();
      sel.removeAllRanges();
      sel.addRange(r);
      remember();
    }
    setCurrent((prev) => ({ ...prev, ...style }));
  }
  const toggles = [
    ['加粗', 'font-weight', '700', '400', parseInt(current['font-weight']) >= 600],
    ['斜体', 'font-style', 'italic', 'normal', current['font-style'] === 'italic'],
    [
      '下划线',
      'text-decoration-line',
      'underline',
      'none',
      current['text-decoration-line'] === 'underline',
    ],
  ] as const;
  const size = parseFloat(current['font-size']) || a.fontSize || 16;
  const number = (
    label: string,
    k: string,
    min: number,
    max: number,
    fallback: number,
    para = false,
    unit = 'px',
  ) => (
    <label>
      {label}
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step="any"
        value={Number.isFinite(parseFloat(current[k])) ? parseFloat(current[k]) : fallback}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (v >= min && v <= max)
            format(
              {
                [k]: v + unit,
                ...(k === 'text-indent' ? { 'padding-left': Math.max(0, -v) + 'px' } : {}),
              },
              para,
            );
        }}
      />
    </label>
  );
  const ink = colorHex(a.color || '');
  const dark = [1, 3, 5].reduce((sum, i) => sum + parseInt(ink.slice(i, i + 2), 16), 0) > 540;
  return createPortal(
    <dialog
      ref={modal}
      aria-label="编辑文字与段落"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
      className="oci-quick-mask"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' && !modal.current?.querySelector('.oc-font-popup')) {
          e.preventDefault();
          onCancel();
        }
        if (e.ctrlKey || e.metaKey) {
          if (e.key === 'Enter') {
            e.preventDefault();
            apply();
          }
          const toggle = toggles['biu'.indexOf(e.key.toLowerCase())];
          if (!a.placeholder && toggle && e.target === body.current) {
            e.preventDefault();
            format({ [toggle[1]]: toggle[4] ? toggle[3] : toggle[2] });
          }
        }
      }}
    >
      <section className="oci-quick">
        <header>
          <strong>{a.placeholder ? '编辑输入框提示文字' : '编辑文字与段落'}</strong>
          {a.placeholder ? (
            <small>仅修改输入前显示的提示，保留用户填写的内容。</small>
          ) : (
            <small>
              拖选文字可局部修改，未选中时应用到全文。
              {a.svgText ? '对齐以原图中的文字定位点为准。' : '段落设置作用于光标或选区所在段落。'}
            </small>
          )}
        </header>
        {!a.placeholder && (
          <>
            <div className="oci-quick-tools">
              <FontFamilySelect
                label="局部字体"
                value={current['font-family'] || a.fontFamily || 'sans-serif'}
                onChange={(v) => format({ 'font-family': v })}
              />
              {number('字号', 'font-size', 1, 500, size)}
              <label>
                字色
                <input
                  aria-label="局部文字颜色"
                  type="color"
                  value={colorHex(current.color || ink)}
                  onChange={(e) => format({ color: e.target.value })}
                />
              </label>
              {toggles.map(([name, k, on, off, pressed]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={pressed}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => format({ [k]: pressed ? off : on })}
                >
                  {name}
                </button>
              ))}
              {number('字间距', 'letter-spacing', -100, 500, 0)}
              <button
                type="button"
                onClick={() => {
                  const rows = readLines(body.current!).map((l) => ({
                    runs: [{ text: l.runs.map((r) => r.text).join('') }],
                  }));
                  const content = directTextEdits({}).richContent(rows, true);
                  const root = body.current!;
                  root.replaceChildren(...content.childNodes);
                  root.focus();
                  const r = document.createRange();
                  r.selectNodeContents(root);
                  const selection = window.getSelection()!;
                  selection.removeAllRanges();
                  selection.addRange(r);
                  remember();
                }}
              >
                清除全文格式
              </button>
            </div>
            <div className="oci-quick-tools">
              <label>
                对齐
                <select
                  aria-label="段落对齐"
                  value={current['text-align'] || a.textAlign || 'start'}
                  onChange={(e) => format({ 'text-align': e.target.value }, true)}
                >
                  <option value="start">默认</option>
                  <option value="left">左对齐</option>
                  <option value="center">居中</option>
                  <option value="right">右对齐</option>
                  {!a.svgText && <option value="justify">两端对齐</option>}
                </select>
              </label>
              <label>
                行距
                <select
                  aria-label="行距类型"
                  value={fixed ? 'fixed' : 'multiple'}
                  onChange={(e) => {
                    const next = e.target.value === 'fixed';
                    setFixed(next);
                    const n = parseFloat(current['line-height']) || (fixed ? size * 1.2 : 1.2);
                    format(
                      {
                        'line-height': next
                          ? Math.max(1, Math.round(n * size)) + 'px'
                          : String(Math.round((100 * n) / size) / 100),
                      },
                      true,
                    );
                  }}
                >
                  <option value="multiple">倍数</option>
                  <option value="fixed">固定 px</option>
                </select>
              </label>
              {number(
                fixed ? '固定行距' : '行距倍率',
                'line-height',
                fixed ? 1 : 0.1,
                fixed ? 2000 : 20,
                fixed ? Math.round(size * 1.2) : 1.2,
                true,
                fixed ? 'px' : '',
              )}
              {!a.svgText && (
                <>
                  {number('首行缩进', 'text-indent', -2000, 2000, 0, true)}
                  {number('段前', 'margin-top', 0, 2000, 0, true)}
                  {number('段后', 'margin-bottom', 0, 2000, 0, true)}
                </>
              )}
            </div>
          </>
        )}
        <div
          className="oci-quick-text"
          ref={body}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="编辑局部文字"
          style={{
            fontFamily: a.fontFamily,
            fontSize: a.fontSize,
            color: ink,
            background: dark ? '#243044' : 'white',
            fontWeight: a.bold ? 700 : 400,
            fontStyle: a.italic ? 'italic' : 'normal',
            textDecoration: a.underline ? 'underline' : undefined,
            textAlign: a.textAlign as React.CSSProperties['textAlign'],
            letterSpacing: a.letterSpacing,
          }}
          onKeyUp={remember}
          onPointerUp={remember}
          onBlur={remember}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
          }}
          onKeyDown={(e) => {
            if (e.shiftKey && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              document.execCommand('insertParagraph');
            }
          }}
          onDrop={(e) => e.preventDefault()}
        />
        <footer>
          <small>
            {error ||
              (a.svgText || a.placeholder
                ? '回车换行。Ctrl + Enter 应用，Esc 取消。'
                : '回车分段，缩进负值为悬挂缩进。Ctrl + Enter 应用，Esc 取消。')}
          </small>
          <button type="button" onClick={onCancel}>
            取消
          </button>
          <button type="button" className="oci-quick-confirm" onClick={apply}>
            应用文字
          </button>
        </footer>
      </section>
    </dialog>,
    document.body,
  );
}
