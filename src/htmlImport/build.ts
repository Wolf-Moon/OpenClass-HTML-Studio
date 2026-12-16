import {installCanvasText,type CanvasRule} from './canvasText';
import {validateCollection} from './collectionValues';
import type { TextStyle, TextAppearance } from './textAppearance';
import type { Analysis, WebFile } from './source';
import type {LiteralData} from './scriptText';
import { importedRuntimeSource, importedPageRuntime, applyImportedEdits,editStyles,directTextEdits } from './runtime';
import {queryTemplateDOM} from './templateDOM';
import {mapLiteralMediaURLs} from './mediaReferences';
import { teachingDefinitions } from '../teaching/componentDefinitions';
import { instantiate } from '../components/resolve';
import { createProject, type Project } from '../model';
import { dataURL, assertProject } from '../projectValidation';
import type { Parameter } from '../components/model';
function buildImportedContent(
  a: Analysis,
  options: ImportOptions,
  replacements: Record<string, WebFile> = {},
): Project | string {
  // An explicit external choice takes precedence over an older edited media parameter.
  const externalKeys=new Set(a.parts.filter(p=>p.resource&&a.source.files[p.resource]?.external).map(p=>p.key));
  const parameterValues=Object.fromEntries(Object.entries(options.parameterValues||{}).filter(([key])=>!externalKeys.has(key)));
  const usedAssetIds=new Set(Object.values(parameterValues));
  const parameterAssets=Object.fromEntries(Object.entries(options.parameterAssets||{}).filter(([id])=>usedAssetIds.has(id)));
  options={...options,parameterValues,parameterAssets};
  for(const c of a.collections||[])if(Object.hasOwn(options.collectionValues||{},c.id))validateCollection(options.collectionValues![c.id],c.value);
  if (a.issues.length && !options.incomplete) throw Error('请补齐依赖，或明确选择不完整导入');
  for (const p of a.parts.filter(p => options.enabled.includes(p.key))) {
    const value = options.parameterValues?.[p.key] ?? p.value;
    if (p.script?.valueType === 'number' && (!value.trim() || !Number.isFinite(Number(value))))
      throw Error(`动态数据须填写有效数字：${p.label}`);
    if (p.script?.valueType === 'boolean' && !['true','false'].includes(value))
      throw Error(`动态数据须为true或false：${p.label}`);
  }
  if (!options.name.trim() || options.name.length > 120) throw Error('课件名称须为1至120个字符');
  if (![options.width, options.height].every((v) => Number.isInteger(v) && v >= 320 && v <= 7680))
    throw Error('画布尺寸须为320至7680整数');
  // Native image assets accept bitmaps only. Preserve vector replacements in
  // the web document, also when converting it into an OpenClass component.
  const embeddedImages=Object.fromEntries(Object.entries(parameterAssets).filter(([,url])=>url.startsWith('data:image/svg+xml;base64,')));
  const embeddedValues=Object.fromEntries(a.parts.filter(p=>p.kind==='image'&&Object.hasOwn(embeddedImages,parameterValues[p.key])).map(p=>[p.key,parameterValues[p.key]]));
  const parameters: Parameter[] = a.parts
    .filter((p) => options.enabled.includes(p.key))
    .map((p) => ({
      key: p.key,
      label: p.label,
      type: p.kind === 'text' ? 'longText' : (p.kind === 'video' || p.kind === 'audio') ? 'media' : 'image',
      default: p.value,
      required: false,
    }));
  const imageAssets: Record<string, string> = {},
    imageNames: Record<string, string> = {};
  const files: Record<string, any> = Object.fromEntries(Object.entries(a.source.files).map(([k,f])=>[k,{...f}]));
  for (const part of a.parts.filter((p) => p.resource && options.enabled.includes(p.key))) {
    if(Object.hasOwn(embeddedValues,part.key))continue;
    const f = files[part.resource!];
    if (!f) {
      files[part.resource!] = { mime: part.kind==='audio'?'audio/unknown':part.kind==='video'?'video/unknown':'image/unknown', src: '' };
      continue;
    }
    const src =
      (f.assetRef && imageAssets[f.assetRef]) || f.src ||
      (f.text && f.mime.startsWith('image/')
        ? dataURL(new TextEncoder().encode(f.text), f.mime)
        : '');
    if (!/^data:(?:image\/(png|jpeg|webp|gif)|video\/(mp4|webm)|audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|aac|flac));/i.test(src || '')) continue;
    const id =
      Object.keys(imageAssets).find((k) => imageAssets[k] === src) ||
      'html-image-' + crypto.randomUUID();
    imageAssets[id] = src;
    imageNames[id] = part.label;
    parameters.find((p) => p.key === part.key)!.default = id;
    files[part.resource!] = { mime: f.mime, assetRef: id };
  }
  parameters.push(
    { key: 'overrideAppearance', label: '覆盖页面基础外观', type: 'boolean', default: false },
    { key: 'pageBackground', label: '页面底色', type: 'color', default: '#ffffff' },
    { key: 'pageColor', label: '基础文字颜色', type: 'color', default: '#222222' },
    {
      key: 'pageFontSize',
      label: '基础字号（继承生效）',
      type: 'number',
      default: 20,
      min: 8,
      max: 120,
    },
  );
  if(options.prepareMedia){
    // Raw audio dictionaries require base64 bytes, not a temporary preview URL.
    const raw=new Set(a.parts.filter(p=>p.script?.rawMime).map(p=>parameterValues[p.key]));
    for(const file of Object.values(files))if(file.src)file.src=options.prepareMedia(file.src);
    for(const key of Object.keys(imageAssets))imageAssets[key]=options.prepareMedia(imageAssets[key]);
    for(const key of Object.keys(parameterAssets))if(!raw.has(key))parameterAssets[key]=options.prepareMedia(parameterAssets[key]);
  }
  const payload = {
    files,
    ...((options.previewToken||options.deletedElements?.some(item=>item.canvasText))?{canvasRuntime:installCanvasText.toString()}:{}),
    collectionEdits: (a.collections||[]).filter(c=>Object.hasOwn(options.collectionValues||{},c.id)).map(c=>({...c,value:options.collectionValues![c.id]})),
    deletedElements: (options.deletedElements || []).map(({plainText,originalText,label,...edit})=>({...edit,label:edit.selector})),
    entry: a.entry,
    parts: a.parts,
    enabled: options.enabled,
    incomplete: a.issues.length > 0,
    defaults: Object.fromEntries(parameters.map((p) => [p.key, p.default])),
    ...((options.previewToken || options.standalone)
      ? {
          previewToken: options.previewToken,
          ...(options.previewToken && options.previewScripts ? {previewScripts:options.previewScripts} : {}),
          previewValues: options.parameterValues || {},
          previewImages: { ...imageAssets, ...options.parameterAssets },
        }
      : Object.keys(embeddedValues).length ? {previewValues:embeddedValues,previewImages:embeddedImages} : {}),
  };
  if(options.packagePage)return importedPageRuntime(applyImportedEdits,mapLiteralMediaURLs,queryTemplateDOM,editStyles,directTextEdits,payload)!;
  const html =
    '<!doctype html><meta charset="utf-8"><style>html,body{height:100%;margin:0}body{display:flex;flex-direction:column}#oci-frame{width:100%;flex:1;border:0;min-height:0}nav{font:14px sans-serif;background:#edf1f6;padding:4px}button{margin-right:6px}#oci-status{color:#9b3724}</style><nav ' +
    (!options.navigation ? 'hidden' : '') +
    '><button id="oci-back">返回</button><button id="oci-home">首页</button><span id="oci-status" role="status"></span></nav><iframe id="oci-frame" title="导入网页内容" sandbox="allow-scripts"></iframe><script type="application/json" id="oci-config">' +
    JSON.stringify(payload).replace(/</g, '\\u003c') +
    '</script><script>' +
    importedRuntimeSource.replace(/<\/script/gi, '<\\/script') +
    '</script>';
  if(options.previewOnly)return html;
  const definition = structuredClone(
    teachingDefinitions().find((d) => d.componentId.endsWith('.web'))!,
  );
  definition.componentId = 'user.imported-html-' + crypto.randomUUID();
  definition.componentKind = 'composite';
  definition.name = options.name;
  definition.size = { width: options.width, height: options.height };
  definition.requiredCapabilities = [...(definition.requiredCapabilities || []), 'html.bridge.v1'];
  const assetId = 'imported-html-' + crypto.randomUUID();
  const widget = {
    ...(definition.parameters[0].default as any),
    title: options.name,
    showTitle: false,
    showDescription: false,
    assetId,
    url: '',
    allowNavigation: false,
    assetReferences: [],
    appearance: {
      version: 1,
      surface: {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        background: 'transparent',
        borderWidth: 0,
        radius: 0,
      },
      parts: { frame: { x: 0, y: 0, width: 100, height: 100 } },
    },
  };
  definition.parameters[0].default = widget;
  definition.elements[0].props.teachingWidget = widget;
  definition.elements[0].width = options.width;
  definition.elements[0].height = options.height;
  definition.parameters.push(...parameters);
  definition.editor = {
    version: 1,
    title: '导入网页参数',
    tabs: [
      {
        id: 'content',
        label: '文字与多媒体',
        groups: Array.from(
          { length: Math.max(1, Math.ceil((parameters.length - 4) / 50)) },
          (_, i) => ({
            label: `内容 ${i * 50 + 1}–${Math.min((i + 1) * 50, parameters.length - 4)}（图片 / 脚本数据 / 页面文字）`,
            fields: parameters
              .filter((p) => p.key.startsWith('part'))
              .slice(i * 50, (i + 1) * 50)
              .map((p) => ({
                key: p.key,
                label: p.label,
                kind: ['image','media'].includes(p.type) ? ('asset' as const) : ('textarea' as const),
              })),
          }),
        ),
      },
      {
        id: 'style',
        label: '基础外观',
        groups: [
          {
            label: '默认保留原样；显式样式可能覆盖继承字号/颜色',
            fields: [
              { key: 'overrideAppearance', label: '覆盖页面基础外观', kind: 'boolean' },
              { key: 'pageBackground', label: '页面底色', kind: 'color' },
              { key: 'pageColor', label: '基础文字颜色', kind: 'color' },
              { key: 'pageFontSize', label: '基础字号（继承生效）', kind: 'number' },
            ],
          },
        ],
      },
    ],
  };
  const base = createProject();
  base.schemaVersion = 16;
  base.canvas = { width: options.width, height: options.height };
  const nativeValues=Object.fromEntries(Object.entries(parameterValues).filter(([key])=>!Object.hasOwn(embeddedValues,key)));
  const result = instantiate(base, definition, nativeValues, {
    ...imageAssets,
    ...Object.fromEntries(Object.entries(parameterAssets).filter(([id])=>!Object.hasOwn(embeddedImages,id))),
    [assetId]: dataURL(new TextEncoder().encode(html), 'text/html'),
  });
  result.element.x = 0;
  result.element.y = 0;
  result.project.slides[0].name = options.name;
  result.project.slides[0].elements = [result.element];
  result.project.assetNames = { ...imageNames, [assetId]: options.name + '.html' };
  result.project.htmlImportReport = {
    version: 1,
    source: a.source.name,
    entry: a.entry,
    issues: a.issues,
    warnings: a.warnings,
    mode: 'offline-fidelity',
    createdAt: new Date().toISOString(),
  };
  assertProject(result.project);
  return result.project;
}

/** Standalone fidelity document, with edits/assets baked in, without slide-player chrome. */
export function exportModifiedFidelityHTML(project: Project): string {
  const element = project.slides[0]?.elements.find(e => e.type === 'component');
  const instance = element?.props.component as { definitionId:string; overrides:Record<string,unknown> } | undefined;
  const definition = (project.componentDefinitions as Record<string,any>)?.[instance?.definitionId ?? ''];
  const widget = instance?.overrides.widget ?? definition?.parameters.find((p:any)=>p.key==='widget')?.default;
  const assetId = (widget as any)?.assetId;
  const src = project.assets[assetId];
  if (!src?.startsWith('data:text/html;base64,')) throw Error('没有可导出的保真网页');
  const html = new TextDecoder().decode(Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0)));
  const doc = new DOMParser().parseFromString(html,'text/html');
  const config = doc.getElementById('oci-config');
  if (!config) throw Error('此组件不是保真转换网页');
  const data = JSON.parse(config.textContent!);
  delete data.previewToken;
  data.previewValues = { ...data.previewValues, ...instance?.overrides };
  data.previewImages = {...data.previewImages,...Object.fromEntries(Object.entries(project.assets).filter(([,src])=>/^data:(image|video|audio)\//.test(src)))};
  config.textContent = JSON.stringify(data).replace(/</g,'\\u003c');
  return '<!doctype html>\n'+doc.documentElement.outerHTML;
}

type ImportOptions = {
    name: string;
    width: number;
    height: number;
    enabled: string[];
    navigation: boolean;
    incomplete: boolean;
    parameterValues?: Record<string, string>;
    parameterAssets?: Record<string, string>;
    previewToken?: string;
    previewScripts?:string;
    collectionValues?: Record<string,LiteralData>;
    deletedElements?: {
      page: string;
      selector: string;
      label: string;
      x?: number;
      y?: number;
      left?: number;
      top?: number;
    width?: number;
    height?: number;
    fontSize?: number;
    textStyle?: TextStyle;
    textAppearance?: TextAppearance;
    isText?: boolean;
    plainText?: string;
    originalText?: string;
    canvasText?:CanvasRule;
    textEdits?: {before:string;after:string}[];
    }[];
  } & {packagePage?:boolean;previewOnly?:boolean;standalone?:boolean;prepareMedia?:(src:string)=>string};
export function buildImportedProject(a:Analysis,options:ImportOptions,replacements:Record<string,WebFile>={}):Project{return buildImportedContent(a,options,replacements) as Project;}
export function buildImportedPreview(a:Analysis,options:ImportOptions):string{return buildImportedContent(a,{...options,previewOnly:true}) as string;}

export function buildImportedHTML(a:Analysis,options:ImportOptions):string{return buildImportedContent(a,{...options,previewOnly:true,standalone:true,previewToken:undefined}) as string;}

/** Write the edited document into its original OpenClass bridge context. */
export function buildPackagePage(a:Analysis,options:ImportOptions):string{return buildImportedContent(a,{...options,packagePage:true,standalone:true}) as string;}
