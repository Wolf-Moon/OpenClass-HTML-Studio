import { validatePopup, type PopupOptions } from '../popup.js';
export type TeachingAction =
  | { type: 'media'; assetId: string; popup?: PopupOptions; resource?: number }
  | { type: 'pagePopup'; pageId: string; popup?: PopupOptions }
  | { type: 'set'; variable: string; value: number }
  | { type: 'show' | 'hide'; targetId: string }
  | { type: 'reset' };
export interface TeachingState {
  version: 1;
  initiallyHidden: boolean;
  event: 'none' | 'click' | 'drop';
  once: boolean;
  condition?: { variable: string; operator: 'eq' | 'gte' | 'lte'; value: number };
  actions: TeachingAction[];
}

export function validateTeachingState(value: unknown) {
  const obj = (v: unknown): Record<string, any> => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('教学状态必须为对象');
    return v as Record<string, any>;
  };
  const keys = (v: Record<string, any>, allowed: string[]) => {
    if (Object.keys(v).some((k) => !allowed.includes(k))) throw Error('未知教学状态字段');
  };
  const name = (v: unknown) => {
    if (
      typeof v !== 'string' ||
      !v.trim() ||
      v.length > 128 ||
      ['__proto__', 'constructor', 'prototype'].includes(v)
    )
      throw Error('教学变量或对象名称无效');
  };
  const number = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1000000)
      throw Error('教学变量数值无效');
  };
  const s = obj(value);
  keys(s, ['version', 'initiallyHidden', 'event', 'once', 'condition', 'actions']);
  if (
    s.version !== 1 ||
    typeof s.initiallyHidden !== 'boolean' ||
    typeof s.once !== 'boolean' ||
    !['none', 'click', 'drop'].includes(s.event)
  )
    throw Error('教学状态配置无效');
  if (s.condition !== undefined) {
    const c = obj(s.condition);
    keys(c, ['variable', 'operator', 'value']);
    name(c.variable);
    number(c.value);
    if (!['eq', 'gte', 'lte'].includes(c.operator)) throw Error('教学条件比较无效');
  }
  if (!Array.isArray(s.actions) || s.actions.length > 32) throw Error('教学动作最多32项');
  for (const raw of s.actions) {
    const a = obj(raw);
    if (a.type === 'media' || a.type === 'pagePopup') {
      keys(a, ['type', 'assetId', 'pageId', 'popup']);
      name(a.type === 'media' ? a.assetId : a.pageId);
      if (a.popup) validatePopup(a.popup);
    } else if (a.type === 'set') {
      keys(a, ['type', 'variable', 'value']);
      name(a.variable);
      number(a.value);
    } else if (a.type === 'show' || a.type === 'hide') {
      keys(a, ['type', 'targetId']);
      name(a.targetId);
    } else if (a.type === 'reset') keys(a, ['type']);
    else throw Error('不支持的教学动作');
  }
  if (s.actions.some((a: TeachingAction) => a.type === 'reset') && s.actions.length !== 1)
    throw Error('重置必须单独使用');
}
