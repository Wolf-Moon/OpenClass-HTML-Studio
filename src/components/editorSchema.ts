import type { ComponentDefinition } from './model.js';
export type EditorField = {
  key: string;
  label: string;
  kind:
    | 'text'
    | 'textarea'
    | 'number'
    | 'boolean'
    | 'select'
    | 'color'
    | 'asset'
    | 'slide'
    | 'object'
    | 'list';
  bulkImport?: { assetKey: string; nameKey: string; accept: 'image' | 'audio' | 'video' | 'media' };
  help?: string;
  required?: boolean;
  autoId?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
  options?: { value: string; label: string }[];
  fields?: EditorField[];
  minItems?: number;
  maxItems?: number;
  itemLabel?: string;
  when?: { key: string; equals: string | number | boolean };
};
export type ComponentEditorSchema = {
  version: 1;
  title: string;
  tabs: {
    id: string;
    label: string;
    groups: { label: string; collapsed?: boolean; fields: EditorField[] }[];
  }[];
};
export function editorFields(editor?: ComponentEditorSchema): EditorField[] {
  return editor?.tabs.flatMap((t) => t.groups.flatMap((g) => g.fields)) ?? [];
}
const safe = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[\w-]{1,80}$/.test(v) &&
  !['__proto__', 'prototype', 'constructor'].includes(v);
export function validateEditorSchema(d: ComponentDefinition) {
  const e = d.editor;
  if (e === undefined) return;
  const fail = (message: string): never => {
    throw Error('组件编辑面板：' + message);
  };
  const label = (s: unknown) => {
    if (typeof s !== 'string' || !s.trim() || s.length > 200) fail('标题或标签无效');
  };
  if (e.version !== 1 || !Array.isArray(e.tabs) || !e.tabs.length || e.tabs.length > 12)
    fail('版本或分页数量无效');
  label(e.title);
  let count = 0;
  const keys = new Set<string>(),
    tabs = new Set<string>();
  const visit = (fields: EditorField[], depth: number, root = false) => {
    if (!Array.isArray(fields) || fields.length > 64 || depth > 5) fail('字段数量或嵌套层级超限');
    const siblings = new Set<string>();
    for (const f of fields) {
      if (!f || !safe(f.key) || siblings.has(f.key) || ++count > 1024) fail('字段编号重复或无效');
      siblings.add(f.key);
      label(f.label);
      if (
        ![
          'text',
          'textarea',
          'number',
          'boolean',
          'select',
          'color',
          'asset',
          'slide',
          'object',
          'list',
        ].includes(f.kind)
      )
        fail('不支持的字段控件');
      if (f.help !== undefined) label(f.help);
      if (
        f.bulkImport &&
        (f.kind !== 'list' ||
          !['image', 'audio', 'video', 'media'].includes(f.bulkImport.accept) ||
          !f.fields?.some((x) => x.key === f.bulkImport!.assetKey && x.kind === 'asset') ||
          !f.fields?.some((x) => x.key === f.bulkImport!.nameKey && x.kind === 'text'))
      )
        fail('批量素材导入必须指定列表内的素材字段和名称字段');

      if (f.autoId && (root || f.kind !== 'text')) fail('自动编号仅用于列表/对象内部文字字段');
      for (const n of ['min', 'max', 'minItems', 'maxItems', 'maxLength'] as const)
        if (f[n] !== undefined && (!Number.isFinite(f[n]) || Math.abs(f[n]!) > 100000))
          fail('字段范围无效');
      if (f.min !== undefined && f.max !== undefined && f.min > f.max) fail('数值上下限倒置');
      if (
        (f.minItems ?? 0) < 0 ||
        (f.maxItems ?? 100) > 1000 ||
        (f.minItems ?? 0) > (f.maxItems ?? 100) ||
        !Number.isInteger(f.minItems ?? 0) ||
        !Number.isInteger(f.maxItems ?? 100)
      )
        fail('列表数量范围无效');
      if (f.kind === 'select') {
        if (!Array.isArray(f.options) || !f.options.length || f.options.length > 100)
          fail('缺少选择项');
        const values = new Set();
        for (const o of f.options!) {
          label(o.label);
          if (typeof o.value !== 'string' || o.value.length > 200 || values.has(o.value))
            fail('选择项值重复或无效');
          values.add(o.value);
        }
      }
      if (
        f.when &&
        (!safe(f.when.key) || !['string', 'number', 'boolean'].includes(typeof f.when.equals))
      )
        fail('条件无效');
      if (f.kind === 'object' || f.kind === 'list') visit(f.fields!, depth + 1);
      if (root) {
        const p = d.parameters.find((p) => p.key === f.key);
        if (!p || keys.has(f.key)) fail('参数不存在或重复：' + f.key);
        keys.add(f.key);
        const allowed: Record<string, string[]> = {
          text: ['shortText', 'longText'],
          textarea: ['shortText', 'longText'],
          number: ['number'],
          boolean: ['boolean'],
          select: ['enum', 'shortText'],
          color: ['color'],
          asset: ['image', 'media', 'scratchProject'],
          slide: ['slideTarget'],
          object: ['dictionary'],
          list: ['list'],
        };
        if (!allowed[f.kind].includes(p!.type)) fail('控件与参数类型不匹配：' + f.key);
        if (p!.type === 'enum' && f.options?.some((o) => !p!.options?.includes(o.value)))
          fail('选择项不属于参数枚举');
      }
    }
    for (const f of fields)
      if (
        f.when &&
        !siblings.has(f.when.key) &&
        !(root && d.parameters.some((p) => p.key === f.when!.key))
      )
        fail('条件引用字段不存在');
  };
  for (const tab of e.tabs) {
    if (!safe(tab.id) || tabs.has(tab.id)) fail('分页编号重复或无效');
    tabs.add(tab.id);
    label(tab.label);
    if (!Array.isArray(tab.groups) || !tab.groups.length || tab.groups.length > 20)
      fail('分组数量无效');
    for (const g of tab.groups) {
      label(g.label);
      visit(g.fields, 0, true);
    }
  }
  const errors = editorValueErrors(
    e,
    Object.fromEntries(d.parameters.map((p) => [p.key, p.default])),
  );
  if (errors.length) fail('默认值：' + errors[0]);
}
export function editorValueErrors(
  editor: ComponentEditorSchema,
  values: Record<string, unknown>,
): string[] {
  const errors: string[] = [];
  const visit = (fields: EditorField[], data: any, prefix = '') => {
    for (const f of fields) {
      if (f.when && data?.[f.when.key] !== f.when.equals) continue;
      const v = data?.[f.key],
        name = prefix + f.label;
      if (f.kind === 'object') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) errors.push(name + '需要对象');
        else visit(f.fields!, v, name + ' / ');
      } else if (f.kind === 'list') {
        if (!Array.isArray(v)) {
          errors.push(name + '需要列表');
          continue;
        }
        if (v.length < (f.minItems ?? 0) || v.length > (f.maxItems ?? 100))
          errors.push(name + `数量须为${f.minItems ?? 0}至${f.maxItems ?? 100}`);
        const ids = new Map<string, Set<string>>();
        for (const [i, item] of v.entries()) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            errors.push(name + '第' + (i + 1) + '项需要对象');
            continue;
          }
          visit(f.fields!, item, name + ' ' + (i + 1) + ' / ');
          for (const child of f.fields!.filter((x) => x.autoId)) {
            const seen = ids.get(child.key) ?? new Set();
            if (
              typeof item[child.key] !== 'string' ||
              !item[child.key] ||
              seen.has(item[child.key])
            )
              errors.push(name + '内部编号为空或重复');
            seen.add(item[child.key]);
            ids.set(child.key, seen);
          }
        }
      } else if (f.kind === 'number') {
        if (
          typeof v !== 'number' ||
          !Number.isFinite(v) ||
          v < (f.min ?? -100000) ||
          v > (f.max ?? 100000)
        )
          errors.push(name + '数字不在允许范围内');
      } else if (f.kind === 'boolean') {
        if (typeof v !== 'boolean') errors.push(name + '需要开关值');
      } else if (
        typeof v !== 'string' ||
        v.length > (f.maxLength ?? 10000) ||
        (f.required && !v.trim())
      )
        errors.push(name + '为空或文字过长');
      else if (f.kind === 'select' && !f.options!.some((o) => o.value === v))
        errors.push(name + '请选择有效选项');
      else if (f.kind === 'color' && !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v)) errors.push(name + '颜色无效');
    }
  };
  for (const t of editor.tabs) for (const g of t.groups) visit(g.fields, values);
  return errors;
}
export function editorNewItem(
  fields: EditorField[],
  freshId: () => string = () => crypto.randomUUID(),
): Record<string, unknown> {
  return Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.autoId
        ? 'item-' + freshId()
        : f.kind === 'object'
          ? editorNewItem(f.fields!, freshId)
          : f.kind === 'list'
            ? Array.from({ length: f.minItems ?? 0 }, () => editorNewItem(f.fields!, freshId))
            : f.kind === 'boolean'
              ? false
              : f.kind === 'number'
                ? (f.min ?? 0)
                : f.kind === 'select'
                  ? f.options![0].value
                  : f.kind === 'color'
                    ? '#ffffff'
                    : '',
    ]),
  );
}
export function editorAssetIds(
  editor: ComponentEditorSchema | undefined,
  values: Record<string, unknown>,
): Set<string> {
  const ids = new Set<string>();
  const visit = (fields: EditorField[], data: any) => {
    for (const f of fields) {
      const v = data?.[f.key];
      if (f.kind === 'asset' && typeof v === 'string' && v) ids.add(v);
      if (f.kind === 'object') visit(f.fields!, v);
      if (f.kind === 'list' && Array.isArray(v)) for (const item of v) visit(f.fields!, item);
    }
  };
  if (editor) visit(editorFields(editor), values);
  return ids;
}
export const componentEditorProtocol = `
可声明专用配置面板editor:{version:1,title:"编辑题目",tabs:[{id:"content",label:"内容",groups:[{label:"题目",collapsed:false,fields:[{key:"questions",label:"题目列表",kind:"list",minItems:1,maxItems:20,itemLabel:"label",fields:[{key:"id",label:"内部编号",kind:"text",autoId:true},{key:"label",label:"题干",kind:"text",required:true},{key:"type",label:"题型",kind:"select",options:[{value:"choice",label:"单选"},{value:"multiple",label:"多选"}]},{key:"options",label:"选项",kind:"list",minItems:2,maxItems:30,itemLabel:"label",fields:[{key:"id",label:"内部编号",kind:"text",autoId:true},{key:"label",label:"选项内容",kind:"text",required:true}]}]}]}]}]}。顶层key绑定已有参数（此例questions的type=list），内部key对应对象属性。kind支持text/textarea/number/boolean/select/color/asset/slide/object/list；object配dictionary参数，list配list参数。list项必须是对象，fields定义内部字段。仅editor中kind=select的options项必须同时提供value和中文label；parameters中enum的options是字符串数组，两者不可互换。autoId仅用于内部文字编号，添加/复制时自动生成，编辑面板隐藏；参数默认数据也必须提供唯一非空编号。when:{key:"type",equals:"choice"}引用同级字段，可控制显隐，隐藏不删除值。支持help、required、min/max、maxLength、minItems/maxItems；不支持脚本、HTML、自定义控件代码。素材选择asset用于工程已有图片/音视频；list可声明bulkImport:{assetKey:"assetId",nameKey:"name",accept:"image"|"audio"|"video"|"media"}，fields对应asset和text控件，支持多文件/文件夹导入；资源随配置保存，取消不写入。单次128MiB且受maxItems限制。editor素材字段自动加入本组件本地HTML context.assets；绑定scratchProject参数时可选择已有Scratch工程或在面板导入sb2/sb3，导入随保存配置一起提交、取消不修改工程。slide选择本工程页面；资源ID由宿主管理。面板字段覆盖的参数不再重复堆在属性侧栏，保存一次可撤销，取消不修改工程。默认值必须符合校验。
必须由模型依据教师的自然语言需求主动设计上述面板，不要要求教师描述tabs、groups或schema。自行确定清晰的分组、常用控件、中文标签、合理默认值；只有影响教学流程的真正歧义才澄清。多题/选项/步骤/项目等可变长度内容应使用list编辑器，不得把payload、action、readPayload等接口参数作为教师配置；使用组件内部变量组装请求，一个活动编号供所有动作共用。普通显示结果应转换为可读文字/图表，不直接显示整份API JSON。仅在宿主声明支持联网能力时，联网活动监听对应事件自动刷新；破坏性动作应清楚标注并用已有可实现的确认流程，不得伪装确认。内容配置面板与外观编辑器分离；教师仍可自由调整放映部件外观。已有不带editor的组件继续使用原参数面板。
`;
