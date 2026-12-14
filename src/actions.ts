import { objectLabel } from './displayNames.js';
import { regionsOf, dropIssues } from './teaching/dropRegions.js';
import { validateDataSource, widgetOf } from './dataWidgets/model.js';
import { mediaEndProblems } from './mediaEnd.js';
import { resolveComponent } from './components/resolve.js';
import { isPanorama, tourAssets, type Tour } from './panorama/model.js';
import { textFonts } from './textRuns.js';
import type { CanvasElement, Project } from './model.js';
import { interactionProblem } from './interactions.js';
export type ObjectAction =
  | { type: 'none' | 'previous' | 'next' | 'back' }
  | { type: 'page'; target: string }
  | { type: 'url'; url: string }
  | { type: 'media'; assetId: string; popup?: import('./popup').PopupOptions }
  | { type: 'pagePopup'; target: string; popup?: import('./popup').PopupOptions };
export function validURL(value: string): string {
  const text = value.trim();
  const u = new URL(text);
  if (!['https:', 'http:'].includes(u.protocol) || !/^https?:\/\//i.test(text))
    throw Error('链接必须是完整的 http:// 或 https:// 网页地址');
  return text;
}
export interface ProjectIssue {
  slideId?: string;
  objectIds: string[];
  message: string;
}
export function exportProblems(project: Project): {
  errors: string[];
  warnings: string[];
  issues: ProjectIssue[];
} {
  const issues: ProjectIssue[] = dropIssues(project);
  const errors: string[] = [
      ...issues.map((p) => p.message),
      ...mediaEndProblems(project, (slideId, objectId, message) =>
        issues.push({ slideId, objectIds: [objectId], message }),
      ),
    ],
    warnings: string[] = [];
  if (project.slides.every((s) => s.hidden)) errors.push('至少需要一张未隐藏的幻灯片');
  let links = 0;
  for (const [i, s] of project.slides.entries())
    for (const e of s.elements) {
      const start = errors.length;
      const dw = widgetOf(project, e);
      if (dw?.kind === 'table' || dw?.kind === 'chart') {
        try {
          validateDataSource(dw, project);
        } catch (err) {
          errors.push(String(err));
        }
      }
      if (e.type === 'teaching') {
        const w = e.props.teachingWidget!;
        if (
          w.speechModelAssetId &&
          !project.assets[w.speechModelAssetId]?.startsWith('data:application/gzip;')
        )
          errors.push(`第${i + 1}页中文识别模型缺失或类型错误`);
        if (w.assetId && !project.assets[w.assetId]) errors.push(`第${i + 1}页教学组件素材已失效`);
        const src = w.assetId ? (project.assets[w.assetId] ?? '') : '';
        if (w.assetId && w.kind === 'web' && !src.startsWith('data:text/html;'))
          errors.push('嵌入网页需使用HTML资源');
        if (w.assetId && w.kind === 'media' && !/^data:(audio|video|image)\//.test(src))
          errors.push('媒体弹窗需使用图片或音视频');
        if (w.url) warnings.push('嵌入外部网页需要网络，无法保证离线显示。');
      }
      if (e.teachingState) {
        const state = e.teachingState;
        const managed = [
          e,
          ...state.actions.flatMap((a) =>
            'targetId' in a ? s.elements.filter((t) => t.id === a.targetId) : [],
          ),
        ];
        if (
          state.actions.some(
            (a) => 'targetId' in a && !s.elements.some((t) => t.id === a.targetId && t.visible),
          )
        )
          errors.push(`第${i + 1}页教学动作目标不存在或在编辑器中已隐藏`);
        const managedIds = new Set(managed.map((t) => t.id));
        if (
          s.elements.some(
            (source) =>
              source.textInteractions?.some((b) => managedIds.has(b.targetId)) ||
              (source.clickBehavior && managedIds.has(source.clickBehavior.targetId)),
          )
        )
          errors.push(`第${i + 1}页教学状态目标不能同时受词语交互控制`);
        if (
          managed.some(
            (t) =>
              !t.visible ||
              t.groupId ||
              t.type === 'component' ||
              t.animations?.length ||
              t.reveal ||
              t.textInteractions?.length ||
              t.clickBehavior ||
              (t.action && t.action.type !== 'none'),
          )
        )
          errors.push(
            `第${i + 1}页教学状态对象暂不支持组合、组件或叠加动画/点击交互；请使用独立普通对象`,
          );
        if (state.event === 'drop' && (!e.playbackDrag || e.playbackDrag.action !== 'none'))
          errors.push(`第${i + 1}页教学投放动作需要开启拖放且投放成功动作设为保持位置`);
        if (state.event === 'click' && ['audio', 'video'].includes(e.type))
          errors.push(`第${i + 1}页教学点击请使用非媒体的普通对象`);
        if (state.event !== 'none' && !state.actions.length)
          errors.push(`第${i + 1}页教学触发未配置动作`);
      }
      for (const a of [
        ...(e.teachingState?.actions ?? []),
        ...regionsOf(e).map((r) => ({ type: r.action, ...r })),
      ]) {
        if (
          a.type === 'media' &&
          (!('assetId' in a) ||
            !/^data:(image|audio|video)\//.test(project.assets[a.assetId ?? ''] ?? ''))
        )
          errors.push('触发弹窗素材缺失');
        if (
          a.type === 'pagePopup' &&
          (!('pageId' in a) || !project.slides.some((s) => s.id === a.pageId))
        )
          errors.push('触发弹窗页面缺失');
      }
      if (e.playbackDrag) {
        const d = e.playbackDrag;
        if (
          regionsOf(e).some(
            (r) =>
              (r.action === 'page' || r.action === 'pagePopup') &&
              !project.slides.some((t) => t.id === r.pageId),
          )
        )
          errors.push(`第${i + 1}页拖放跳转页面不存在`);
        if (['audio', 'video', 'component'].includes(e.type) || e.groupId || e.rotation !== 0)
          errors.push(`第${i + 1}页拖放源请使用未分组、未旋转的普通对象`);
      }
      if (e.type === 'component')
        try {
          const r = resolveComponent(project, e, undefined, true);
          if (isPanorama(r.definition)) {
            const bytes = tourAssets(r.values.tour as Tour).reduce(
              (n, id) => n + (project.assets[id]?.length ?? 0),
              0,
            );
            if (bytes > 50 * 1024 * 1024)
              warnings.push('全景内嵌资源预计超过50MB，建议在内部编辑器压缩后导出。');
          }
        } catch (error) {
          errors.push('第 ' + (i + 1) + ' 页组件：' + String(error));
        }
      const problem = interactionProblem(e, s, project);
      if (problem) errors.push(`第 ${i + 1} 页「${objectLabel(e, s.elements)}」：${problem}`);
      for (const a of [e.action, e.groupAction]) {
        if (
          (a?.type === 'page' || a?.type === 'pagePopup') &&
          !project.slides.some((s) => s.id === a.target)
        )
          errors.push(`第 ${i + 1} 页「${objectLabel(e, s.elements)}」的跳转目标已删除`);
        if (
          a?.type === 'media' &&
          !/^data:(audio|video|image)\//.test(project.assets[a.assetId] ?? '')
        )
          errors.push('对象弹窗媒体资源不存在或类型错误');
        if (a?.type === 'url') links++;
      }
      if (
        e.type === 'text' &&
        textFonts(e).some((family) => !project.fonts?.some((f) => f.family === family))
      )
        warnings.push(`第 ${i + 1} 页使用系统字体；其他电脑可能回退，断行可能变化。`);
      for (const message of errors.slice(start))
        issues.push({ slideId: s.id, objectIds: [e.id], message });
    }
  if (links) warnings.push(`有 ${links} 个外部网页链接；课件自身离线运行，外部网页需要网络。`);
  for (const message of errors)
    if (!issues.some((p) => p.message === message)) issues.push({ message, objectIds: [] });
  for (const issue of issues) {
    const index = project.slides.findIndex((s) => s.id === issue.slideId);
    if (index >= 0 && !/^第\s*\d+\s*页/.test(issue.message)) {
      const slide = project.slides[index],
        element = slide.elements.find((e) => e.id === issue.objectIds[0]);
      issue.message = `第 ${index + 1} 页「${slide.name}」${element ? ' / ' + objectLabel(element, slide.elements) : ''}：${issue.message}`;
    }
  }
  issues.sort((a, b) => {
    const index = (id?: string) => (id ? project.slides.findIndex((s) => s.id === id) : Infinity);
    return index(a.slideId) - index(b.slideId);
  });
  return { errors, warnings: [...new Set(warnings)], issues };
}
export function effectiveAction(e: CanvasElement): ObjectAction | undefined {
  return e.groupId && e.groupAction ? e.groupAction : e.action;
}
