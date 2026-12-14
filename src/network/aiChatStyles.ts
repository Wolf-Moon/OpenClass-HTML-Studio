import type { ComponentDefinition, Parameter } from '../components/model.js';
import type { ComponentEditorSchema, EditorField } from '../components/editorSchema.js';

/** Additive upgrade: preserves saved layout, conversation settings and custom component IDs. */
export function withAIChatStyles(d: ComponentDefinition): ComponentDefinition {
  if (!d.requiredCapabilities?.includes('network.aiChat.v1')) return d;
  if (d.parameters.some((p) => p.key === 'assistantBubbleColor')) return d;
  const parameters: Parameter[] = [];
  const groups: ComponentEditorSchema['tabs'][number]['groups'] = [];
  for (const [role, label, background] of [
    ['user', '用户消息', '#e4efff'],
    ['assistant', '模型回复', '#ffffff'],
  ]) {
    const fields: EditorField[] = [];
    const add = (
      suffix: string,
      label: string,
      type: Parameter['type'],
      value: unknown,
      extra: Partial<Parameter> = {},
      options?: EditorField['options'],
    ) => {
      const key = role + suffix;
      parameters.push({ key, label, type, default: value, ...extra });
      fields.push({
        key,
        label,
        kind:
          type === 'enum'
            ? 'select'
            : type === 'shortText'
              ? 'text'
              : (type as 'color' | 'number' | 'boolean'),
        min: extra.min,
        max: extra.max,
        options,
      });
    };
    add('BubbleColor', '气泡背景', 'color', background);
    add('TextColor', '文字颜色', 'color', '#24364b');
    add('FontSize', '字号', 'number', 22, { min: 10, max: 72 });
    add('FontFamily', '字体', 'shortText', 'Arial', { maxLength: 120 });
    add('Bold', '文字加粗', 'boolean', false);
    add(
      'Align',
      '气泡位置',
      'enum',
      role === 'user' ? 'right' : 'left',
      { options: ['left', 'right', 'full'] },
      [
        { value: 'left', label: '靠左' },
        { value: 'right', label: '靠右' },
        { value: 'full', label: '占满宽度' },
      ],
    );
    add('Width', '最大宽度（%）', 'number', 90, { min: 30, max: 100 });
    add('Radius', '圆角', 'number', 12, { min: 0, max: 48 });
    add('Padding', '内边距', 'number', 12, { min: 0, max: 40 });
    add('BorderWidth', '边框粗细', 'number', 0, { min: 0, max: 8 });
    add('BorderColor', '边框颜色', 'color', '#9eb5cf');
    add('Shadow', '气泡阴影', 'boolean', false);
    add('Markdown', '渲染 Markdown', 'boolean', role === 'assistant');
    groups.push({ label, fields });
  }
  parameters.push(
    { key: 'messageGap', label: '消息间距', type: 'number', default: 10, min: 0, max: 40 },
    { key: 'showRoleLabels', label: '显示角色名称', type: 'boolean', default: true },
  );
  groups.push({
    label: '通用设置',
    fields: [
      { key: 'messageGap', label: '消息间距', kind: 'number', min: 0, max: 40 },
      { key: 'showRoleLabels', label: '显示角色名称', kind: 'boolean' },
    ],
  });
  return {
    ...d,
    parameters: [...d.parameters, ...parameters],
    editor: {
      version: 1,
      title: d.editor?.title || '大模型对话设置',
      tabs: [...(d.editor?.tabs || []), { id: 'message-style', label: '消息与气泡', groups }],
    },
  };
}
