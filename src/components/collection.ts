import type { ComponentDefinition } from './model.js';
export interface CollectionSpec {
  version: 1;
  source: 'chat' | 'photoWall' | 'stickyWall' | 'scratch' | 'activity' | 'files';
  idParameter?: string;
  label: string;
  fields?: string[];
}
export function collectionSpec(d: ComponentDefinition): CollectionSpec | undefined {
  if (d.collection === false) return;
  if (d.collection) return d.collection;
  const native: Record<string, [CollectionSpec['source'], string?, string?]> = {
    'org.openclass.network.chat': ['chat', undefined, '课堂消息'],
    'org.openclass.network.photo-wall': ['photoWall', 'wallId', '学生照片与视频'],
    'org.openclass.network.sticky-wall': ['stickyWall', 'wallId', '便签图像与笔迹'],
    'org.openclass.network.scratch': ['scratch', 'taskId', '学生Scratch作品'],
    'org.openclass.network.vote': ['activity', 'activityId', '学生投票答案'],
    'org.openclass.network.multi-vote': ['activity', 'activityId', '学生答题结果'],
  };
  const n = native[d.componentId];
  return n
    ? { version: 1, source: n[0], ...(n[1] ? { idParameter: n[1] } : {}), label: n[2]! }
    : undefined;
}
export function validateCollection(d: ComponentDefinition) {
  const c = d.collection;
  if (c === undefined || c === false) return;
  if (
    !c ||
    c.version !== 1 ||
    !['chat', 'photoWall', 'stickyWall', 'scratch', 'activity', 'files'].includes(c.source) ||
    typeof c.label !== 'string' ||
    !c.label.trim() ||
    c.label.length > 120 ||
    Object.keys(c).some((k) => !['version', 'source', 'idParameter', 'label', 'fields'].includes(k))
  )
    throw Error('组件保存声明无效');
  if (
    c.source !== 'chat' &&
    (!c.idParameter || !d.parameters.some((p) => p.key === c.idParameter && p.type === 'shortText'))
  )
    throw Error('组件保存声明必须引用编号文字参数（files为上传channel）');
  if (
    c.fields !== undefined &&
    (c.source !== 'activity' ||
      !Array.isArray(c.fields) ||
      !c.fields.length ||
      c.fields.length > 20 ||
      c.fields.some((f) => typeof f !== 'string' || !/^[-\w.]{1,80}$/.test(f)) ||
      new Set(c.fields).size !== c.fields.length)
  )
    throw Error('保存字段只能声明活动答案字段编号');
}
