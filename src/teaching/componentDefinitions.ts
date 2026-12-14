import { createElement } from '../model.js';
import type { ComponentDefinition } from '../components/model.js';
import { defaultWidget, widgetNames, type WidgetKind } from './widgets.js';
export function teachingDefinitions(): ComponentDefinition[] {
  return (Object.keys(widgetNames) as WidgetKind[]).map((kind) => {
    const e = createElement('teaching', 0);
    e.id = 'widget';
    e.x = 0;
    e.y = 0;
    e.width = 780;
    e.height = 480;
    e.props.teachingWidget = defaultWidget(kind);
    return {
      componentSchemaVersion: '1.0.0',
      componentId: 'org.openclass.teaching.' + kind,
      componentVersion: '1.0.0',
      componentKind: 'built-in-reference',
      name: widgetNames[kind],
      description: '可配置教学组件，可保存参数预设并导出组件包',
      tags: ['教学', kind],
      size: { width: 780, height: 480 },
      elements: [e],
      parameters: [
        { key: 'widget', label: '教学配置', type: 'teachingWidget', default: defaultWidget(kind) },
      ],
      bindings: [
        { parameter: 'widget', target: { elementId: 'widget', path: 'props.teachingWidget' } },
      ],
      states: [],
      interactions: [],
      requiredCapabilities: ['teaching.v1'],
    };
  });
}
