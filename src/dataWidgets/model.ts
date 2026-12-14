import type { Project, CanvasElement } from '../model.js';
import type { TextStyle } from '../textRuns.js';
import { validateMediaEnd, type MediaEndAction } from '../mediaEnd.js';
import { validFontFamily } from '../fontNames.js';
export type Cell = string | number | boolean | null;
export type Rows = Cell[][];
export type DataStyle = TextStyle & {
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  padding?: number;
  background?: string;
};
export type DataWidget = {
  version: 1;
  rows: Rows;
  sourceTableId?: string;
  sourceName?: string;
  sheetName?: string;
  chartType: 'bar' | 'line' | 'pie' | 'doughnut';
  series: number[];
  palette: string[];
  preset: 'blue' | 'green' | 'plain';
  showLegend: boolean;
  showValues: boolean;
  showYAxisLabels?: boolean;
  showXAxisLabels?: boolean;
  body: DataStyle;
  header: DataStyle;
  title: DataStyle;
  cellStyles?: Record<string, DataStyle>;
  events: Record<string, MediaEndAction[]>;
  borderColor: string;
  rowHeight: number;
};
export const dataPresets = {
  blue: { header: '#245b92', background: '#edf5ff', border: '#b8cee5' },
  green: { header: '#23705c', background: '#edf8f2', border: '#bbd9cc' },
  plain: { header: '#374151', background: '#f3f4f6', border: '#d1d5db' },
};
export function defaultData(): DataWidget {
  return {
    version: 1,
    rows: [
      ['项目', '数量', '目标'],
      ['甲', 30, 40],
      ['乙', 50, 45],
      ['丙', 40, 50],
    ],
    chartType: 'bar',
    series: [1],
    palette: ['#367cc1', '#e39335', '#57a579', '#9368b7', '#dc6682'],
    preset: 'blue',
    showLegend: true,
    showValues: true,
    showYAxisLabels: true,
    showXAxisLabels: true,
    body: {
      fontFamily: 'Microsoft YaHei',
      fontSize: 20,
      color: '#17233d',
      align: 'left',
      lineHeight: 1.4,
      padding: 8,
    },
    header: {
      fontFamily: 'Microsoft YaHei',
      fontSize: 20,
      color: '#ffffff',
      bold: true,
      align: 'center',
      lineHeight: 1.4,
      padding: 8,
    },
    title: {
      fontFamily: 'Microsoft YaHei',
      fontSize: 28,
      color: '#17233d',
      bold: true,
      align: 'center',
      lineHeight: 1.4,
      padding: 8,
    },
    events: {},
    borderColor: '#b8cee5',
    rowHeight: 44,
  };
}
export function validateRows(rows: unknown): asserts rows is Rows {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 201 ||
    !Array.isArray(rows[0]) ||
    !rows[0].length ||
    rows[0].length > 32
  )
    throw Error('表格支持1–201行（含表头）、1–32列');
  const n = rows[0].length;
  for (const r of rows) {
    if (!Array.isArray(r) || r.length !== n) throw Error('表格各行列数须一致');
    for (const v of r)
      if (!(
        v === null ||
        typeof v === 'boolean' ||
        (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12) ||
        (typeof v === 'string' && v.length <= 5000)
      ))
        throw Error('单元格只支持文字、有限数字和布尔值');
  }
}
export function validateData(d: DataWidget) {
  if (!d || d.version !== 1) throw Error('数据组件版本无效');
  validateRows(d.rows);
  for (const key of ['showYAxisLabels', 'showXAxisLabels'] as const)
    if (d[key] !== undefined && typeof d[key] !== 'boolean') throw Error('坐标轴标签开关无效');
  if (
    !['bar', 'line', 'pie', 'doughnut'].includes(d.chartType) ||
    !Object.hasOwn(dataPresets, d.preset)
  )
    throw Error('图表或表格样式无效');
  if (
    !Array.isArray(d.series) ||
    !d.series.length ||
    d.series.length > 31 ||
    d.series.some((c) => !Number.isInteger(c) || c < 1 || c > 31) ||
    new Set(d.series).size !== d.series.length
  )
    throw Error('图表系列须为1–31且不可重复');
  const color = (v: unknown) => {
    if (typeof v !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v)) throw Error('数据样式颜色无效');
  };
  if (!Array.isArray(d.palette) || !d.palette.length || d.palette.length > 32)
    throw Error('图表配色无效');
  d.palette.forEach(color);
  color(d.borderColor);
  if (
    typeof d.showLegend !== 'boolean' ||
    typeof d.showValues !== 'boolean' ||
    !Number.isFinite(d.rowHeight) ||
    d.rowHeight < 20 ||
    d.rowHeight > 300
  )
    throw Error('数据显示选项无效');
  for (const v of [d.sourceTableId, d.sourceName, d.sheetName])
    if (v !== undefined && (typeof v !== 'string' || v.length > 200)) throw Error('数据来源无效');
  if (
    !d.events ||
    typeof d.events !== 'object' ||
    Array.isArray(d.events) ||
    Object.keys(d.events).length > 1000
  )
    throw Error('数据事件无效');
  for (const [key, actions] of Object.entries(d.events)) {
    if (
      !/^\d{1,3}:\d{1,2}$/.test(key) ||
      Number(key.split(':')[0]) > 200 ||
      Number(key.split(':')[1]) > 31
    )
      throw Error('数据事件坐标无效');
    validateMediaEnd({ version: 1, actions });
  }
  if (
    d.cellStyles &&
    (typeof d.cellStyles !== 'object' ||
      Array.isArray(d.cellStyles) ||
      Object.keys(d.cellStyles).some((k) => !/^\d{1,3}:\d{1,2}$/.test(k)))
  )
    throw Error('单元格样式坐标无效');
  const styles = [d.body, d.header, d.title, ...Object.values(d.cellStyles ?? {})];
  if (styles.length > 1003) throw Error('单元格样式过多');
  for (const s of styles) {
    if (!s || typeof s !== 'object') throw Error('数据样式无效');
    for (const [k, v] of Object.entries(s)) {
      if (v === undefined) continue;
      if (['color', 'background'].includes(k)) color(v);
      else if (k === 'fontFamily') {
        if (!validFontFamily(v)) throw Error('字体名称无效');
      } else if (k === 'fontSize') {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 8 || v > 240)
          throw Error('字号范围8–240');
      } else if (['bold', 'italic', 'underline'].includes(k)) {
        if (typeof v !== 'boolean') throw Error('文字开关无效');
      } else if (k === 'align') {
        if (!['left', 'center', 'right'].includes(String(v))) throw Error('对齐无效');
      } else if (k === 'lineHeight') {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.5 || v > 4)
          throw Error('行距范围0.5–4');
      } else if (k === 'padding') {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 40)
          throw Error('内边距范围0–40');
      } else if (k === 'spaceBefore' || k === 'spaceAfter') {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100)
          throw Error('段间距范围0–100');
      } else throw Error('未知数据样式属性');
    }
  }
}
export function widgetOf(p: Project, e: CanvasElement): any {
  if (e.type === 'teaching') return e.props.teachingWidget;
  if (e.type === 'component') {
    const i = e.props.component as any,
      d = (p.componentDefinitions as any)?.[i?.definitionId];
    const parameter = d?.parameters?.find((v: any) => v.type === 'teachingWidget');
    return parameter ? (i.overrides?.[parameter.key] ?? parameter.default) : undefined;
  }
}
export function dataRows(p: Project | undefined, w: any): Rows {
  const d = w.data as DataWidget;
  if (!d.sourceTableId) return d.rows;
  if (!p) throw Error('绑定表格的工程上下文不可用');
  const e = p.slides.flatMap((s) => s.elements).find((e) => e.id === d.sourceTableId),
    source = e && widgetOf(p, e);
  if (!source || source.kind !== 'table' || source.data?.sourceTableId)
    throw Error('绑定的表格已删除或无效，请重新选择数据源');
  return source.data.rows;
}

export function remapDataProps(
  e: CanvasElement,
  ids: Map<string, string>,
  animations: Map<string, string>,
) {
  const props = structuredClone(e.props),
    i = props.component as any,
    w = props.teachingWidget ?? i?.overrides?.widget;
  if (w?.data) {
    const d = w.data;
    if (d.sourceTableId) d.sourceTableId = ids.get(d.sourceTableId) ?? d.sourceTableId;
    for (const actions of Object.values(d.events) as MediaEndAction[][])
      for (const a of actions) {
        if ('targetId' in a && !['page', 'pagePopup'].includes(a.type))
          a.targetId = ids.get(a.targetId) ?? a.targetId;
        if (a.type === 'animation')
          a.animationIds = a.animationIds.map((id) => animations.get(id) ?? id);
      }
  }
  return props;
}

export function validateDataSource(w: import('../teaching/widgets').TeachingWidget, p?: Project) {
  const rows = dataRows(p, w),
    d = w.data!;
  if (w.kind !== 'chart') return;
  const series = d.series.filter((c) => c < rows[0].length);
  if (!series.length || rows.length < 2) throw Error('图表需要表头、至少一行数据和一个数值系列');
  for (const c of series)
    for (const r of rows.slice(1))
      if (!Number.isFinite(Number(r[c]))) throw Error('图表系列包含非数值');
  if (d.chartType === 'pie' || d.chartType === 'doughnut') {
    const values = rows.slice(1).map((r) => Number(r[series[0]]));
    if (values.some((v) => v < 0) || values.reduce((a, b) => a + b, 0) <= 0)
      throw Error('饼图/圆环图需要非负数值且总数大于零');
  }
}
