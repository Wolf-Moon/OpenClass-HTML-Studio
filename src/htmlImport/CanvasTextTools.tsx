import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { FontFamilySelect } from '../LocalFonts';
import type { CanvasChange, CanvasLabel, CanvasRule } from './canvasText';
import './quickText.css';
import './canvasText.css';

const numberPattern = /\d+(?:\.\d+)?/g;
function template(text: string) {
  let index = 0;
  return text.replace(numberPattern, () => '{' + ++index + '}');
}
function isLabel(row: any, page: string): row is CanvasLabel {
  return (
    row?.page === page &&
    typeof row.selector === 'string' &&
    row.selector.startsWith('canvas-text:') &&
    row.selector.length <= 5000 &&
    [row.source, row.display, row.canvas, row.family, row.color].every(
      (s) => typeof s === 'string' && s.length <= 4000,
    ) &&
    Number.isFinite(row.size) &&
    row.size > 0
  );
}
type Props = {
  frame: RefObject<HTMLIFrameElement | null>;
  nonce: RefObject<string>;
  html: string;
  stageOnly: boolean;
  picking: boolean;
  items: { page: string; selector: string; canvasText?: CanvasRule }[];
  save: (row: CanvasLabel, change?: CanvasChange) => void;
  notice: (text: string) => void;
};
export function CanvasTextTools({
  frame,
  nonce,
  html,
  stageOnly,
  picking,
  items,
  save,
  notice,
}: Props) {
  const [pages, setPages] = useState<Record<string, CanvasLabel[]>>({});
  const [current, setCurrent] = useState<CanvasLabel | null>(null);
  const rows = Object.values(pages).flat();
  const ruleFor = (row: CanvasLabel) =>
    items.find((i) => i.page === row.page && i.selector === row.selector)?.canvasText;
  function update(row: CanvasLabel, rule?: CanvasRule) {
    const change =
      rule &&
      Object.entries(rule).some(
        ([k, v]) => v !== undefined && (!['dx', 'dy'].includes(k) || v !== 0),
      )
        ? {
            page: row.page,
            selector: row.selector,
            label: '画布文字 · ' + row.source.slice(0, 40),
            x: 0,
            y: 0,
            canvasText: rule,
          }
        : undefined;
    save(row, change);
    setCurrent(null);
    notice(
      rule ? '已调整画布文字。若画面未刷新，请在预览设置中更新编辑预览。' : '已恢复画布原文字。',
    );
  }
  useEffect(() => {
    setPages({});
    setCurrent(null);
  }, [html]);
  useEffect(() => {
    function receive(e: MessageEvent) {
      const d = e.data;
      if (
        !nonce.current ||
        e.source !== frame.current?.contentWindow ||
        d?.token !== nonce.current ||
        d.kind !== 'oci-canvas' ||
        typeof d.page !== 'string'
      )
        return;
      if (d.action === 'list' && Array.isArray(d.rows)) {
        const next = d.rows.slice(0, 300).filter((v: unknown) => isLabel(v, d.page));
        setPages((prev) => (!next.length && !prev[d.page] ? prev : { ...prev, [d.page]: next }));
        return;
      }
      if (!picking || !isLabel(d.row, d.page)) return;
      if (stageOnly) {
        notice('画布文字属于共用内容，请切换到“所有阶段”后调整。');
        return;
      }
      if (d.action === 'open') setCurrent(d.row);
      if (d.action === 'move' && Number.isFinite(d.dx) && Number.isFinite(d.dy)) {
        const before = ruleFor(d.row) || {};
        update(d.row, {
          ...before,
          dx: Math.round(((before.dx || 0) + d.dx) * 10) / 10,
          dy: Math.round(((before.dy || 0) + d.dy) * 10) / 10,
        });
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  });
  if (!rows.length && !current) return null;
  return (
    <>
      <details className="oci-canvas-list">
        <summary>画布文字（{rows.length}）</summary>
        <p>
          {stageOnly
            ? '切换到“所有阶段”可编辑画布文字。'
            : '选取元素时，双击文字修改，拖动文字移位。点击下方条目也可以编辑。'}
        </p>
        {rows.map((row) => (
          <button
            type="button"
            key={row.page + row.selector}
            disabled={stageOnly || !picking}
            onClick={() => setCurrent(row)}
            title={row.page + ' · ' + row.canvas + ' · ' + row.source}
          >
            <small>
              {row.canvas}
              {ruleFor(row) ? ' · 已修改' : ''}
            </small>
            {row.display || '（空文字）'}
          </button>
        ))}
      </details>
      {current && (
        <CanvasTextDialog
          row={current}
          initial={ruleFor(current)}
          cancel={() => setCurrent(null)}
          commit={(v) => update(current, v)}
        />
      )}
    </>
  );
}

function CanvasTextDialog({
  row,
  initial,
  cancel,
  commit,
}: {
  row: CanvasLabel;
  initial?: CanvasRule;
  cancel: () => void;
  commit: (r?: CanvasRule) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const numbers = row.source.match(numberPattern) || [];
  const [keep, setKeep] = useState(numbers.length > 0 && !initial?.exact);
  const [text, setText] = useState(initial?.text ?? (keep ? template(row.source) : row.source));
  const [style, setStyle] = useState<CanvasRule>(initial || {});
  const patch = (s: CanvasRule) => setStyle((old) => ({ ...old, ...s }));
  const preview = keep ? text.replace(/\{(\d+)\}/g, (m, n) => numbers[Number(n) - 1] ?? m) : text;
  const missing = keep && numbers.some((_, i) => !text.includes('{' + (i + 1) + '}'));
  const bold = style.bold ?? row.bold,
    italic = style.italic ?? row.italic;
  function apply() {
    if (missing) return;
    const next = { ...style };
    delete next.exact;
    delete next.text;
    delete next.template;
    if (text !== (keep ? template(row.source) : row.source)) {
      next.text = text;
      if (keep) next.template = true;
    }
    if (numbers.length && !keep && next.text !== undefined) next.exact = row.source;
    commit(next);
  }
  useLayoutEffect(() => {
    const d = dialog.current!;
    d.showModal();
    d.querySelector('input')?.select();
    return () => d.close();
  }, []);
  const ink = style.color || row.color;
  const light =
    /^#[0-9a-f]{6}$/i.test(ink) &&
    [1, 3, 5].reduce((total, i) => total + parseInt(ink.slice(i, i + 2), 16), 0) > 525;
  return createPortal(
    <dialog
      className="oci-quick-mask oci-canvas-dialog"
      ref={dialog}
      aria-label="编辑画布文字"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.key === 'Enter' &&
          !e.nativeEvent.isComposing &&
          e.target instanceof HTMLInputElement &&
          e.target.type === 'text'
        ) {
          e.preventDefault();
          apply();
        }
      }}
    >
      <section className="oci-quick">
        <header>
          <strong>编辑画布文字</strong>
          <small>{row.canvas} · 修改这次绘制的整行文字</small>
        </header>
        <label className="oci-canvas-value">
          文字内容
          <input
            type="text"
            aria-label="画布文字内容"
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {!!numbers.length && (
          <div className="oci-canvas-vars">
            <label>
              <input
                type="checkbox"
                checked={keep}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setKeep(checked);
                  if (!checked) setText(preview);
                  else setText(template(preview));
                }}
              />
              保留变化的数字
            </label>
            <small>
              {keep
                ? '数字由原网页更新，保留对应标记。' +
                  numbers.map((v, i) => ' {' + (i + 1) + '} = ' + v).join('，')
                : '只匹配当前原文，数值变化后恢复原网页绘制。'}
            </small>
          </div>
        )}
        <div className="oci-quick-tools">
          <FontFamilySelect
            label="画布字体"
            value={style.fontFamily || row.family}
            onChange={(fontFamily) => patch({ fontFamily })}
          />
          <label>
            字号
            <input
              type="number"
              min="1"
              max="1000"
              aria-label="画布字号"
              value={style.fontSize ?? row.size}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (v >= 1 && v <= 1000) patch({ fontSize: v });
              }}
            />
          </label>
          <label>
            颜色
            <input
              type="color"
              aria-label="画布文字颜色"
              value={style.color || (/^#[a-f0-9]{6}$/i.test(row.color) ? row.color : '#000000')}
              onChange={(e) => patch({ color: e.target.value })}
            />
          </label>
          <button type="button" aria-pressed={bold} onClick={() => patch({ bold: !bold })}>
            加粗
          </button>
          <button type="button" aria-pressed={italic} onClick={() => patch({ italic: !italic })}>
            斜体
          </button>
          <button type="button" onClick={() => setStyle({ dx: style.dx, dy: style.dy })}>
            恢复原样式
          </button>
          <button
            type="button"
            disabled={!style.dx && !style.dy}
            onClick={() => patch({ dx: 0, dy: 0 })}
          >
            恢复原位置
          </button>
        </div>
        <div
          className="oci-quick-text oci-canvas-example"
          style={{
            fontFamily: style.fontFamily || row.family,
            fontSize: Math.min(80, style.fontSize || row.size),
            fontWeight: bold ? 700 : 400,
            fontStyle: italic ? 'italic' : 'normal',
            color: ink,
            background: light ? '#243044' : '#edf2f9',
          }}
        >
          {preview || ' '}
        </div>
        <footer>
          <small role="status">
            {missing
              ? '请保留每个数字标记，或取消勾选“保留变化的数字”。'
              : '应用后可在画布中拖动文字，也可以撤销。'}
          </small>
          {initial && (
            <button type="button" onClick={() => commit()}>
              恢复原文字
            </button>
          )}
          <button type="button" onClick={cancel}>
            取消
          </button>
          <button type="button" className="oci-quick-confirm" disabled={missing} onClick={apply}>
            应用文字
          </button>
        </footer>
      </section>
    </dialog>,
    document.body,
  );
}
