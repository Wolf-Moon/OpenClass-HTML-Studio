import { assertJson } from '../projectValidation.js';
import {
  activityParameter,
  bindActivity,
  propagateActivity,
  newActivityId,
} from './sharedActivity.js';
import type { Project } from '../model.js';
import { definitions, instantiate, definitionFor } from './resolve.js';
import { instanceData, parameters, validateParameter } from './validation.js';
import { componentCapabilities, type ComponentDefinition } from './model.js';
export type CommandContext = { project: Project; permissions: readonly string[]; revision: number };
const descriptors = [
  { id: 'component.list', permissions: ['read'], mutatesProject: false, undoable: false },
  { id: 'component.inspect', permissions: ['read'], mutatesProject: false, undoable: false },
  {
    id: 'component.listCapabilities',
    permissions: ['read'],
    mutatesProject: false,
    undoable: false,
  },
  { id: 'component.instantiate', permissions: ['edit'], mutatesProject: true, undoable: true },
  { id: 'component.updateParameters', permissions: ['edit'], mutatesProject: true, undoable: true },
  { id: 'component.remove', permissions: ['delete'], mutatesProject: true, undoable: true },
  { id: 'component.bindActivity', permissions: ['edit'], mutatesProject: true, undoable: true },
] as const;
export const commandDescriptors = descriptors.map((d) => ({
  ...d,
  apiVersion: '1.0.0',
  requiresConfirmation: false,
  inputSchema: {
    type: 'object',
    required: [
      'id',
      ...(['component.list', 'component.listCapabilities'].includes(d.id) ? [] : ['slideId']),
      ...(['component.inspect', 'component.updateParameters', 'component.remove', 'component.bindActivity'].includes(d.id)
        ? ['instanceId']
        : []),
      ...(d.id === 'component.instantiate' ? ['definition'] : []),
    ],
    properties: {
      id: { const: d.id },
      slideId: { type: 'string' },
      instanceId: { type: 'string' },
      sourceInstanceId: { type: 'string' },
      definition: { type: 'object' },
      overrides: { type: 'object' },
      assets: { type: 'object', additionalProperties: { type: 'string' } },
      assetNames: { type: 'object', additionalProperties: { type: 'string' } },
      expectedRevision: { type: 'integer', minimum: 0 },
      replaceIds: { type: 'array', items: { type: 'string' } },
    },
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    required: ['ok'],
    properties: { ok: { type: 'boolean' }, data: {}, error: { type: 'object' } },
  },
}));
export type ComponentCommand = {
  id: string;
  slideId?: string;
  instanceId?: string;
  sourceInstanceId?: string;
  definition?: ComponentDefinition;
  assets?: Record<string, string>;
  assetNames?: Record<string, string>;
  overrides?: Record<string, unknown>;
  expectedRevision?: number;
  replaceIds?: string[];
};
export function executeComponentCommand(
  command: ComponentCommand,
  ctx: CommandContext,
):
  | { ok: true; project: Project; data: unknown }
  | { ok: false; error: { code: string; message: string } } {
  try {
    assertJson(command);
    if (
      Object.keys(command).some(
        (k) =>
          ![
            'id',
            'slideId',
            'instanceId',
            'sourceInstanceId',
            'definition',
            'assets',
            'assetNames',
            'overrides',
            'expectedRevision',
            'replaceIds',
          ].includes(k),
      )
    )
      throw Error('未知命令参数');
    const desc = commandDescriptors.find((c) => c.id === command.id);
    if (!desc) throw Error('未知命令');
    if (desc.permissions.some((p) => !ctx.permissions.includes(p)))
      return { ok: false, error: { code: 'PERMISSION_DENIED', message: '没有操作权限' } };
    if (command.expectedRevision !== undefined && command.expectedRevision !== ctx.revision)
      return {
        ok: false,
        error: { code: 'REVISION_CONFLICT', message: '工程已改变，请刷新后重试' },
      };
    const p = ctx.project;
    if (command.id === 'component.list')
      return { ok: true, project: p, data: Object.values(definitions(p)) };
    if (command.id === 'component.listCapabilities')
      return {
        ok: true,
        project: p,
        data: componentCapabilities.map((id) => ({
          id,
          name: id,
          description: '宿主受控声明式能力',
          inputSchema: { type: 'object' },
          outputSchema: { type: 'object' },
          permissions: [],
          sideEffects: id.startsWith('actions.'),
          undoable: false,
          requiresConfirmation: false,
          compatibleVersion: '1.0.0',
        })),
      };
    const slide = p.slides.find((s) => s.id === command.slideId);
    if (!slide) throw Error('页面不存在');
    if (command.id === 'component.instantiate') {
      if (!command.definition) throw Error('缺少组件定义');
      const { project, element } = instantiate(
        p,
        command.definition,
        command.overrides,
        command.assets,
      );
      const s = project.slides.find((s) => s.id === slide.id)!;
      const activityKey = activityParameter(project, element);
      if (activityKey && command.overrides?.[activityKey] === undefined) {
        const instance = instanceData(element);
        element.props.component = {
          ...instance,
          overrides: {
            ...instance.overrides,
            [activityKey]: newActivityId(project, element, activityKey),
          },
        };
      }
      if (command.replaceIds?.length) {
        const originals = s.elements.filter((e) => command.replaceIds!.includes(e.id));
        if (originals.length !== command.replaceIds.length || originals.some((e) => e.locked))
          throw Error('原选择已改变或锁定');
        element.x = Math.min(...originals.map((e) => e.x));
        element.y = Math.min(...originals.map((e) => e.y));
        s.elements = s.elements
          .filter((e) => !command.replaceIds!.includes(e.id))
          .map((e, zIndex) => ({ ...e, zIndex }));
      }
      element.zIndex = s.elements.length;
      s.elements.push(element);
      return { ok: true, project, data: { instanceId: element.id } };
    }
    const e = slide.elements.find((e) => e.id === command.instanceId && e.type === 'component');
    if (!e) throw Error('组件实例不存在');
    if (command.id === 'component.inspect')
      return {
        ok: true,
        project: p,
        data: {
          instance: structuredClone(instanceData(e)),
          definition: structuredClone(definitionFor(p, e)),
        },
      };
    if (e.locked) throw Error('组件已锁定');
    if (command.id === 'component.bindActivity')
      return {
        ok: true,
        project: bindActivity(p, e.id, command.sourceInstanceId),
        data: { instanceId: e.id },
      };
    // Keep unchanged snapshots shared: property input must not copy every slide and asset.
    const s = { ...slide, elements: [...slide.elements] };
    const project = { ...p, slides: p.slides.map((item) => (item === slide ? s : item)) };
    if (command.id === 'component.remove')
      s.elements = s.elements
        .filter((x) => x.id !== e.id)
        .map((x, zIndex) => (x.zIndex === zIndex ? x : { ...x, zIndex }));
    else {
      if (Object.keys(command.assets ?? {}).length) project.assets = { ...p.assets };
      for (const [id, src] of Object.entries(command.assets ?? {})) {
        if (project.assets[id] && project.assets[id] !== src) throw Error('资源 ID 冲突');
        project.assets[id] = src;
      }
      const target = { ...e, props: { ...e.props } };
      if (command.assetNames) {
        project.assetNames = { ...p.assetNames };
        for (const [id, name] of Object.entries(command.assetNames)) {
          if (
            !Object.hasOwn(project.assets, id) ||
            typeof name !== 'string' ||
            !name.trim() ||
            name.length > 100
          )
            throw Error('素材名称无效');
          project.assetNames[id] = name;
        }
      }
      s.elements[s.elements.indexOf(e)] = target;
      const i = instanceData(target);
      const overrides = { ...i.overrides, ...structuredClone(command.overrides ?? {}) };
      const definition = definitionFor(project, target);
      for (const [key, value] of Object.entries(command.overrides ?? {})) {
        const parameter = definition.parameters.find((p) => p.key === key);
        if (!parameter) throw Error('未知参数');
        validateParameter(parameter, value, project, definition);
      }
      parameters(definition, overrides, project);
      target.props.component = { ...i, overrides };
    }
    return {
      ok: true,
      project:
        command.id === 'component.updateParameters'
          ? propagateActivity(
              project,
              s.elements.find((x) => x.id === e.id)!,
              command.overrides ?? {},
            )
          : project,
      data: { instanceId: e.id },
    };
  } catch (error) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: String(error) } };
  }
}
