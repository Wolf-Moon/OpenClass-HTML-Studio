import { defaultData, validateData, type DataWidget } from '../dataWidgets/model.js';
import { validatePopup, type PopupOptions } from '../popup.js';
import { validateAppearance, type ComponentAppearance } from '../componentAppearance.js';
import type { TextStyle } from '../textRuns.js';
import { validFontFamily } from '../fontNames.js';
export type WidgetKind = 'dialogue' | 'tasks' | 'media' | 'eliza' | 'web' | 'table' | 'chart';
export interface TeachingWidget {
  data?: DataWidget;
  version: 1;
  kind: WidgetKind;
  title: string;
  showTitle?: boolean;
  appearance?: ComponentAppearance;
  showDescription?: boolean;
  textStyles?: Partial<Record<'title' | 'body' | 'button' | 'description', TextStyle>>;
  lines: string[];
  button: string;
  loop: boolean;
  typewriter: boolean;
  rules: { keyword: string; reply: string }[];
  fallback: string;
  assetId?: string;
  speechModelAssetId?: string;
  url?: string;
  allowNavigation?: boolean;
  networkCapabilities?: string[];
  popup?: PopupOptions;
  assetReferences?: string[];
}
export const widgetNames: Record<WidgetKind, string> = {
  dialogue: '剧情对话',
  tasks: '顺序任务',
  media: '媒体弹窗',
  eliza: 'ELIZA规则对话',
  web: '嵌入网页',
  table: '表格',
  chart: '图表',
};
export function defaultWidget(kind: WidgetKind = 'dialogue'): TeachingWidget {
  return {
    ...(kind === 'table' || kind === 'chart' ? { data: defaultData() } : {}),
    version: 1,
    kind,
    title: widgetNames[kind],
    lines:
      kind === 'tasks'
        ? ['前进', '起飞', '跳跃', '抖动', '鞠躬']
        : ['机械能够思考吗？', '让我们一起寻找答案。'],
    button: kind === 'tasks' ? '发布任务' : kind === 'media' ? '播放视频' : '继续',
    loop: false,
    typewriter: true,
    rules: [
      { keyword: '你好', reply: '你好！你想谈些什么？' },
      { keyword: '我觉得', reply: '为什么你觉得{rest}？' },
      { keyword: '因为', reply: '这是唯一的原因吗？' },
      { keyword: '难过', reply: '什么事情让你感到难过？' },
    ],
    fallback: '你能再多说一点吗？',
  };
}
export function validateWidget(value: unknown) {
  const w = value as TeachingWidget;
  if (!w || w.version !== 1 || !Object.hasOwn(widgetNames, w.kind)) throw Error('教学组件配置无效');
  if (
    w.networkCapabilities !== undefined &&
    (!Array.isArray(w.networkCapabilities) ||
      w.networkCapabilities.length > 3 ||
      w.networkCapabilities.some(
        (c) =>
          ![
            'network.activities.v1',
            'network.files.v1',
            'network.streams.v1',
            'network.rtc.v1',
          ].includes(c),
      ) ||
      w.kind !== 'web' ||
      !w.assetId ||
      !!w.url)
  )
    throw Error('联网能力仅允许声明给本地HTML组件');
  if (w.kind === 'table' || w.kind === 'chart') validateData(w.data!);
  const text = (s: unknown, max = 5000) => {
    if (typeof s !== 'string' || s.length > max) throw Error('教学组件文本无效');
  };
  if (w.allowNavigation !== undefined && typeof w.allowNavigation !== 'boolean')
    throw Error('链接跳转开关无效');
  if (w.showTitle !== undefined && typeof w.showTitle !== 'boolean')
    throw Error('标题显示设置无效');
  if (w.showDescription !== undefined && typeof w.showDescription !== 'boolean')
    throw Error('说明显示设置无效');
  if (w.appearance) validateAppearance(w.appearance);
  if (w.textStyles) {
    for (const [key, style] of Object.entries(w.textStyles)) {
      if (!['title', 'body', 'button', 'description'].includes(key)) throw Error('未知文字部分');
      validateComponentTextStyle(style);
    }
  }
  if (
    w.assetReferences &&
    (!Array.isArray(w.assetReferences) ||
      w.assetReferences.length > 100 ||
      w.assetReferences.some((id) => typeof id !== 'string' || id.length > 128))
  )
    throw Error('HTML资源声明无效');
  if (w.popup) validatePopup(w.popup);
  text(w.title, 120);
  text(w.button, 80);
  text(w.fallback);
  if (
    typeof w.loop !== 'boolean' ||
    typeof w.typewriter !== 'boolean' ||
    !Array.isArray(w.lines) ||
    w.lines.length > 100 ||
    !Array.isArray(w.rules) ||
    w.rules.length > 100
  )
    throw Error('教学组件列表或开关无效');
  w.lines.forEach((s) => text(s));
  for (const r of w.rules) {
    text(r.keyword, 100);
    text(r.reply);
    if (!r.keyword.trim()) throw Error('ELIZA关键词不能为空');
  }
  if (w.assetId !== undefined) text(w.assetId, 128);
  if (w.speechModelAssetId !== undefined) text(w.speechModelAssetId, 128);
  if (w.url !== undefined && w.url !== '' && !/^https?:\/\//i.test(w.url))
    throw Error('网页地址必须是http或https');
}

export function validateComponentTextStyle(s: unknown): asserts s is TextStyle {
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw Error('文字样式无效');
  for (const [k, v] of Object.entries(s)) {
    if (k === 'fontFamily') {
      if (!validFontFamily(v)) throw Error('字体名称无效');
    } else if (k === 'fontSize') {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 8 || v > 240) throw Error('字号无效');
    } else if (k === 'color') {
      if (typeof v !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v)) throw Error('文字颜色无效');
    } else if (['bold', 'italic', 'underline'].includes(k)) {
      if (typeof v !== 'boolean') throw Error('文字样式开关无效');
    } else throw Error('未知文字样式');
  }
}
