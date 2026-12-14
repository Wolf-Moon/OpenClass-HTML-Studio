import { widgetAppearance } from '../componentAppearance.js';
import type { ComponentDefinition } from './model';
export type ComponentAI = { version: 1; summary: string; usage: string; examples: string[] };
export function validateComponentAI(value: unknown): asserts value is ComponentAI {
  const v = value as ComponentAI;
  if (
    !v ||
    v.version !== 1 ||
    Object.keys(v).some((k) => !['version', 'summary', 'usage', 'examples'].includes(k)) ||
    typeof v.summary !== 'string' ||
    !v.summary.trim() ||
    v.summary.length > 1000 ||
    typeof v.usage !== 'string' ||
    !v.usage.trim() ||
    v.usage.length > 5000 ||
    !Array.isArray(v.examples) ||
    v.examples.length > 10 ||
    v.examples.some((e) => typeof e !== 'string' || e.length > 2000)
  )
    throw Error('组件AI说明无效：需要version:1、summary、usage、examples');
}
export function componentAIContract(d: ComponentDefinition) {
  return {
    definitionId: d.componentId + '@' + d.componentVersion,
    ai: d.ai ?? {
      version: 1,
      summary: d.description,
      usage:
        '使用component.add实例化，component.update修改下列已声明参数；外观使用element.update.props.componentAppearance。',
      examples: [],
    },
    ...(d.variables?.length
      ? {
          dataModel: {
            capability: 'data.v1',
            scope: '实例独立运行状态，重进页面重置；component.update只修改声明的初始参数',
            variables: d.variables.map((v) => ({
              name: v.name,
              type: v.type,
              parameter: v.parameter,
            })),
            bindings: d.dataBindings?.map((b) => ({ elementId: b.elementId, path: b.path })),
          },
        }
      : {}),
    appearance: {
      version: 1,
      surface: true,
      shapes: ['rectangle', 'ellipse', 'pill', 'diamond', 'hexagon', 'triangle', 'custom'],
      media: '授权assetId图片/GIF/视频装饰；保持部件ID和交互不变',
    },
    widgetParts: d.parameters.some((p) => p.type === 'teachingWidget')
      ? Object.keys(
          widgetAppearance(
            (d.parameters.find((p) => p.type === 'teachingWidget')?.default as any)?.kind,
          ).parts,
        )
      : undefined,
    parameters: d.parameters,
    parts: d.elements.map((e) => ({ id: e.id, type: e.type, name: e.name })),
  };
}
