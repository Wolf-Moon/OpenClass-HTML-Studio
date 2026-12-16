import {readScore,type Score} from './syntheticMusic';
import { embeddedDocuments } from './embeddedDocuments';
import { queryTemplateDOM } from './templateDOM';
import JSZip from 'jszip';
import { mapLiteralMediaURLs } from './mediaReferences';
import { scriptTextFields, scriptImageFields, scriptVideoFields, scriptAudioFields } from './scriptText';
import {scriptCollections,type ScriptCollection} from './scriptText';
export type Collection = ScriptCollection & {id:string;page:string;index:number};
import { dataURL, LIMITS } from '../projectValidation';
export type WebFile = { external?: boolean; text?: string; src?: string; mime: string; baseUrl?: string };
export type Source = { separatePage?:boolean; name: string; files: Record<string, WebFile>; pages: string[]; savedFidelity?: {entry:string;parts:Part[];values:Record<string,string>;assets:Record<string,string>;deletedElements:any[];collectionValues:Record<string,any>} };
export type Issue = {
  from: string;
  url: string;
  kind: 'missing' | 'external' | 'unsupported';
  message: string;
};
export type Part = {
  key: string;
  page: string;
  marker: string;
  kind: 'text' | 'image' | 'video' | 'audio';
  label: string;
  value: string;
  resource?: string;
  textNode?: number;
  script?: { index: number; start: number; end: number; path?: string; valueType?: 'number' | 'boolean'; imagePrefix?: string; rawMime?:string;score?:Score };
};
export type Analysis = {
  source: Source;
  entry: string;
  issues: Issue[];
  parts: Part[];
  collections?: Collection[];
  warnings: string[];
};
const mimes: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};
export function fileContent(name: string, b: Uint8Array): WebFile {
  let mime = mimes[name.split('.').at(-1)!.toLowerCase()] || 'application/octet-stream';
  const head = new TextDecoder().decode(b.slice(0, 16));
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) mime = 'image/png';
  else if (b[0] === 255 && b[1] === 216 && b[2] === 255) mime = 'image/jpeg';
  else if (head.startsWith('GIF8')) mime = 'image/gif';
  else if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') mime = 'image/webp';
  else if (head.startsWith('RIFF') && head.slice(8, 12) === 'WAVE') mime = 'audio/wav';
  if (
    ['text/html', 'text/css', 'text/javascript', 'application/json', 'image/svg+xml'].includes(mime)
  ) {
    const probe = new TextDecoder().decode(b.slice(0, 4096));
    const encoding =
      probe.match(/(?:charset\s*=\s*["']?|@charset\s+["'])([\w-]+)/i)?.[1] || 'utf-8';
    if (!/^(utf-?8|gb2312|gbk|gb18030|big5|windows-1252|iso-8859-1)$/i.test(encoding))
      throw Error('不支持的编码：' + encoding);
    return {
      mime,
      text: new TextDecoder(/^(gbk|gb2312)$/i.test(encoding) ? 'gb18030' : encoding).decode(b),
    };
  }
  return { mime, src: dataURL(b, mime) };
}
export function validPath(path: string) {
  if (
    !path ||
    /^(\/|[a-z]:)/i.test(path) ||
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').some((p) => p === '..' || p === '.')
  )
    throw Error('网页包路径无效：' + path);
  return path;
}
export async function readSource(input: File[]): Promise<Source> {
  if (!input.length) throw Error('请选择文件');
  const files: Record<string, WebFile> = Object.create(null);
  let total = 0;
  const put = (path: string, b: Uint8Array) => {
    validPath(path);
    if (Object.hasOwn(files, path)) throw Error('重复路径：' + path);
    total += b.length;
    if (total > LIMITS.total) throw Error('解压后超过1024MB');
    files[path] = fileContent(path, b);
  };
  if (input.length === 1 && /\.zip$/i.test(input[0].name)) {
    if (input[0].size > LIMITS.archive) throw Error('网页包超过1024MB');
    const zip = await JSZip.loadAsync(await input[0].arrayBuffer());
    const entries = Object.values(zip.files).filter((f) => !f.dir);
    if (entries.length > LIMITS.entries) throw Error('文件数量过多');
    for (const f of entries) {
      const original = (f as any).unsafeOriginalName ?? f.name;
      validPath(original);
      if (
        original !== f.name ||
        (typeof f.unixPermissions === 'number' && (f.unixPermissions & 0o170000) === 0o120000)
      )
        throw Error('网页包不允许重写路径或符号链接');
      const b = await new Promise<Uint8Array>((resolve, reject) => {
        let size = 0;
        const chunks: Uint8Array[] = [];
        const stream = (f as any).internalStream('uint8array');
        stream.on('data', (chunk: Uint8Array) => {
          size += chunk.length;
          if (total + size > LIMITS.total) {
            stream.pause();
            reject(Error('解压后超过1024MB'));
            return;
          }
          chunks.push(chunk);
        });
        stream.on('error', reject);
        stream.on('end', () => {
          const out = new Uint8Array(size);
          let offset = 0;
          for (const c of chunks) {
            out.set(c, offset);
            offset += c.length;
          }
          resolve(out);
        });
        stream.resume();
      });
      put(f.name, b);
    }
  } else {
    if (input.length > LIMITS.entries) throw Error('文件数量过多');
    for (const f of input) {
      if (total + f.size > LIMITS.total) throw Error('文件总量超过1024MB');
      put(f.webkitRelativePath || f.name, new Uint8Array(await f.arrayBuffer()));
    }
  }
  // Reopen our exported lesson as its source package, not as another nested wrapper.
  // Read JSON only; never run imported scripts to recover editor state.
  if(input.length===1 && /\.html?$/i.test(input[0].name)){
    const original=Object.values(files)[0];
    const doc=new DOMParser().parseFromString(original.text||'', 'text/html');
    const config=doc.querySelector('script#oci-config[type="application/json"]');
    if(config&&doc.querySelector('iframe#oci-frame')){
      const data=JSON.parse(config.textContent||'null');
      if(!data||typeof data.entry!=='string'||!data.files||typeof data.files!=='object'||!Array.isArray(data.parts)||!data.files[data.entry])throw Error('导出的网页配置不完整');
      const restored:Record<string,WebFile>=Object.create(null);
      const assets=Object.fromEntries(Object.entries(data.previewImages||{}).filter((e):e is [string,string]=>typeof e[1]==='string'&&/^data:(image|audio|video)\//.test(e[1])));
      if(Object.keys(data.files).length>LIMITS.entries)throw Error('网页包文件数量过多');
      for(const [key,value]of Object.entries(data.files)){
        const f=value as any;if(!f||typeof f.mime!=='string')throw Error('网页素材配置无效');
        // Compression can change an embedded recording from WAV to WebM.
        const payload=f.src||assets[f.assetRef];
        const audioMime=typeof payload==='string'&&/^audio\//.test(f.mime)?/^data:(audio\/[\w.+-]+);base64,/i.exec(payload)?.[1]:undefined;
        restored[key]={mime:audioMime||f.mime,...(typeof f.text==='string'?{text:f.text}:{}),...(typeof f.src==='string'?{src:f.src}:{}),...(typeof f.baseUrl==='string'?{baseUrl:f.baseUrl}:{}),...(f.external===true?{external:true}:{}),...(typeof f.assetRef==='string'&&assets[f.assetRef]?{src:assets[f.assetRef]}:{})};
      }
      const pages=Object.keys(restored).filter(k=>restored[k].mime==='text/html');
      if(!pages.includes(data.entry))throw Error('导出网页入口无效');
      return {name:input[0].name,files:restored,pages,savedFidelity:{entry:data.entry,parts:data.parts,values:Object.fromEntries(Object.entries({...data.defaults,...data.previewValues}).filter((e):e is [string,string]=>typeof e[1]==='string')),assets,deletedElements:Array.isArray(data.deletedElements)?data.deletedElements:[],collectionValues:Object.fromEntries((Array.isArray(data.collectionEdits)?data.collectionEdits:[]).filter((c:any)=>c&&typeof c.id==='string').map((c:any)=>[c.id,c.value]))}};
    }
  }
  const pages = Object.keys(files).filter((p) => files[p].mime === 'text/html');
  if (!pages.length) throw Error('没有找到 HTML 入口');
  // Separate large embedded resources before parsing scripts or cloning documents.
  // Keep immutable source bytes in one file record and use normal resolvable URLs in text.
  const embedded=new Map<string,string>();
  for(const file of Object.values(files))if(file.text){
    file.text=file.text.replace(/data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+);base64,[A-Za-z0-9+/=]+/g,(src,mime:string)=>{
      if(src.length<262144)return src;
      const known=embedded.get(src);if(known)return known;
      const ext:Record<string,string>={'text/html':'html','text/javascript':'js','text/css':'css','image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm','audio/mpeg':'mp3','audio/wav':'wav','font/woff2':'woff2','font/ttf':'ttf'};
      const url='https://oci-resources.invalid/embedded-'+embedded.size+'.'+(ext[mime]||'bin');embedded.set(src,url);files[url]={mime,src};return url;
    });
  }
  return { name: input[0].name, files, pages };
}
export function reference(url: string, base: string) {
  if (/^(data:|blob:|#)/i.test(url) || !url.trim()) return undefined;
  try {
    const u = new URL(url, /^https?:\/\//i.test(base) ? base : 'https://offline.invalid/' + base);
    return u.origin === 'https://offline.invalid'
      ? decodeURIComponent(u.pathname.slice(1))
      : u.href;
  } catch {
    return url;
  }
}
function analyzeUncached(
  source: Source,
  entry: string,
  replacements: Record<string, WebFile> = {},
): Analysis {
  if (!source.pages.includes(entry)) throw Error('请选择有效入口');
  const issues: Issue[] = [],
    parts: Part[] = [],
    collections: Collection[] = [],
    warnings = new Set<string>();
  const files = Object.fromEntries(Object.entries({...source.files,...replacements}).map(([key,file])=>[key,{...file}]));
  const pages = [...source.pages];
  // Extract literal srcdoc documents before collecting editable fields. Never execute source.
  for (const page of source.separatePage?[]:[...pages]) {
    const f = files[page];
    if (!f?.text) continue;
    for (const [i, child] of embeddedDocuments(f.text).entries()) {
      const path = page + '.oci-embedded-' + i + '.html';

      files[path] = { mime: 'text/html', text: child.html, baseUrl: f.baseUrl || page };
      pages.push(path);
      if (child.raw.startsWith('<iframe')) {
        const doc = new DOMParser().parseFromString(f.text, 'text/html');
        const frame = Array.from(doc.querySelectorAll('iframe[srcdoc]')).find(
          (n) => n.getAttribute('srcdoc') === child.html,
        );
        frame?.setAttribute('srcdoc', '__OCI_EMBEDDED__' + path);
        f.text = '<!doctype html>' + doc.documentElement.outerHTML;
      } else f.text = f.text.replace(child.raw, JSON.stringify('__OCI_EMBEDDED__' + path));
    }
  }
  const scores:Part[]=[];
  const addScript = (text: string, page: string, index: number,json=false) => {
    if(!json&&text.includes('createOscillator')){
      const music=readScore(text);
      if(music){
        const {at,score}=music;
        scores.push({key:'',page,marker:'',kind:'audio',value:'',
          label:'合成背景旋律 · '+score.notes.length+' 个音符 · '+Number(score.seconds.toFixed(2))+' 秒',
          script:{index,start:at,end:at,score}});
      }else if(/\.createOscillator\s*\(/.test(text)){
        warnings.add('检测到网页实时合成声音，未识别出可独立提取的固定旋律。');
      }
    }
    for(const c of scriptCollections(text))collections.push({...c,id:page+'#'+index+':'+c.start,page,index});
    const audioFields=scriptAudioFields(text,json);
    for(const field of scriptImageFields(text)) {
      if(parts.length>=1000){warnings.add('超过1000项可编辑内容，剩余项保留原样；请拆分网页后导入。');break}
      const video=field.prefix.startsWith('data:video/'), audio=field.prefix.startsWith('data:audio/');
      const resource=page+'.oci-media-'+index+'-'+field.start+'.'+(field.prefix.includes('jpeg')?'jpg':field.prefix.match(/\/(\w+)/)![1]);
      files[resource]={mime:field.prefix.slice(5,field.prefix.indexOf(';')),src:field.src};
      const splitPrefix=field.splitPrefix;
      parts.push({key:'part'+parts.length,page,marker:'',kind:audio?'audio':video?'video':'image',label:(audio?field.path+'（脚本音频）':video?field.path+'（脚本视频）':field.label).slice(0,110),value:'',resource,script:{index,start:field.start,end:field.end,path:field.path,...(splitPrefix?{imagePrefix:field.prefix}:{})}});
    }
    for(const field of scriptVideoFields(text)) {
      if(audioFields.some(audio=>audio.start===field.start))continue;
      if(parts.length>=1000){warnings.add('超过1000项可编辑内容，剩余项保留原样；请拆分网页后导入。');break;}
      const inline=field.src.startsWith('data:');
      const resource=inline?page+'.oci-video-'+index+'-'+field.start:reference(field.src,files[page]?.baseUrl||page);
      if(!resource)continue;
      if(inline)files[resource]={mime:field.src.slice(5,field.src.indexOf(';')),src:field.src};
      parts.push({key:'part'+parts.length,page,marker:'',kind:'video',label:'视频 · '+(inline?field.path:field.src.split('/').at(-1))!.slice(0,85),value:'',resource,script:{index,start:field.start,end:field.end,path:field.path}});
    }
    for(const field of audioFields) {
      inspect(field.src,files[page]?.baseUrl||page);
      if(parts.length>=1000){warnings.add('超过1000项可编辑内容，剩余项保留原样；请拆分网页后导入。');break;}
      const inline=field.src.startsWith('data:');
      const resource=inline?page+'.oci-audio-'+index+'-'+field.start:reference(field.src,files[page]?.baseUrl||page);
      if(!resource)continue;
      if(inline)files[resource]={mime:field.src.slice(5,field.src.indexOf(';')),src:field.src};
      parts.push({key:'part'+parts.length,page,marker:'',kind:'audio',label:'音频 · '+(inline?field.path:field.src.split('/').at(-1))!.slice(0,85),value:'',resource,script:{index,start:field.start,end:field.end,path:field.path,rawMime:field.rawMime}});
    }
    for (const field of scriptTextFields(text)) {
      if(parts.some(p=>p.page===page&&p.script?.index===index&&p.script.start===field.start))continue;
      if (parts.length >= 1000) {
        warnings.add('超过1000项可编辑内容，剩余项保留原样；请拆分网页后导入。');
        break;
      }
      parts.push({
        key: 'part' + parts.length,
        page,
        marker: '',
        kind: 'text',
        label: field.label,
        value: field.value,
        script: { index, start: field.start, end: field.end, path: field.path, valueType: field.valueType },
      });
    }
  };
  // Reserve image parameters before text: long lessons otherwise exhaust the cap.
  const pictures = new Map<string, { page: string; label: string }>();
  const picture = (url: string, page: string, label?: string) => {
    const resource = reference(url, files[page]?.baseUrl || page);
    if (
      !resource ||
      !(
        /\.(png|jpe?g|webp|gif|svg|avif|bmp)(?:[?#]|$)/i.test(resource) ||
        files[resource]?.mime.startsWith('image/')
      )
    )
      return;
    if (!pictures.has(resource))
      pictures.set(resource, {
        page,
        label: label || '图片 · ' + resource.split('/').at(-1)!.split('?')[0],
      });
  };
  for (const [page, f] of Object.entries(files)) {
    if (!f.text) continue;
    if (f.mime === 'text/html') {
      const d = new DOMParser().parseFromString(f.text, 'text/html');
      queryTemplateDOM(d, 'img[src],[poster]').forEach((n) =>
        picture(n.getAttribute('poster') || n.getAttribute('src')!, page, n.getAttribute('alt') || undefined),
      );
      for(const n of queryTemplateDOM(d,'svg image'))
        picture(n.getAttribute('href') ?? n.getAttribute('xlink:href') ?? '',page,n.getAttribute('aria-label')||undefined);
    }
    for (const m of f.text.matchAll(
      /name\s*:\s*['"]([^'"]+)['"][^{}]*?img\s*:\s*['"]([^'"]+)['"]/g,
    ))
      picture(m[2], page, m[1] + '（图片）');
    mapLiteralMediaURLs(f.text, (url) => {
      picture(url, page);
      return url;
    });
    for (const m of f.text.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) picture(m[2], page);
  }
  for (const [resource, p] of pictures) {
    if (parts.length >= 1000) {
      warnings.add('超过1000项可编辑内容，剩余项保留原样；请拆分网页后导入。');
      break;
    }
    parts.push({
      key: 'part' + parts.length,
      page: p.page,
      marker: '',
      kind: 'image',
      label: p.label.slice(0, 100),
      value: '',
      resource,
    });
  }
  const inspect = (url: string, from: string) => {
    const path = reference(url, from);
    if (!path || Object.hasOwn(files, path)) return;
    const external = /^[a-z]+:/i.test(path);
    if (!issues.some((i) => i.from === from && i.url === path))
      issues.push({
        from,
        url: path,
        kind: external ? 'external' : 'missing',
        message: external ? '外部依赖：离线无法加载' : '缺少本地资源',
      });
  };
  const css = (text: string, from: string) => {
    for (const m of text.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)|@import\s+['"]([^'"]+)['"]/gi))
      inspect(m[2] ?? m[3], from);
  };
  for (const [path, f] of Object.entries({ ...files, ...replacements })) {
    const base = f.baseUrl || path;
    if (f.mime === 'text/javascript') addScript(f.text || '', path, -1);
    if (f.mime === 'text/css') css(f.text || '', base);
    if (f.mime === 'text/javascript')
      mapLiteralMediaURLs(f.text || '', (url) => {
        inspect(url, base);
        return url;
      });
    if (
      f.mime === 'text/javascript' &&
      /\b(fetch|XMLHttpRequest|WebSocket|import|serviceWorker)\b/.test(f.text || '')
    )
      warnings.add('含动态网络、模块或服务接口；M1 不改写任意 JavaScript 中的地址，需人工验证。');
    if (f.mime !== 'text/html') continue;
    const d = new DOMParser().parseFromString(f.text!, 'text/html');
    for(const n of queryTemplateDOM(d,'video[src],video source[src]')) {
      const src=n.getAttribute('src')!;
      const inlineName='__oci_video_'+parts.length+'.'+(src.startsWith('data:video/webm')?'webm':'mp4');
      const resource=reference(src.startsWith('data:video/')?inlineName:src,base);
      if(!resource){warnings.add('视频来源无法静态识别，请人工核验：'+src.slice(0,100));continue;}
      if(parts.length>=1000){warnings.add('超过1000项可编辑内容，部分视频未生成编辑入口。');break;}
      if(src.startsWith('data:video/')){files[resource]={mime:src.slice(5,src.indexOf(';')),src};n.setAttribute('src',inlineName);}
      if(!parts.some(p=>p.kind==='video' && p.resource===resource))parts.push({key:'part'+parts.length,page:path,marker:'',kind:'video',label:('视频 · '+(n.getAttribute('title')||resource.split('/').at(-1))).slice(0,110),value:'',resource});
    }
    for(const n of queryTemplateDOM(d,'audio[src],audio source[src]')) {
      const src=n.getAttribute('src')!;
      const inlineName='__oci_audio_'+parts.length+'.audio';
      const resource=reference(src.startsWith('data:audio/')?inlineName:src,base);
      if(!resource){warnings.add('音频来源无法静态识别，请人工核验：'+src.slice(0,100));continue;}
      if(parts.length>=1000){warnings.add('超过1000项可编辑内容，部分音频未生成编辑入口。');break;}
      if(src.startsWith('data:audio/')){files[resource]={mime:src.slice(5,src.indexOf(';')),src};n.setAttribute('src',inlineName);}
      if(!parts.some(p=>p.kind==='audio' && p.resource===resource))parts.push({key:'part'+parts.length,page:path,marker:'',kind:'audio',label:('音频 · '+(n.getAttribute('title')||(/^introVoice$/i.test(n.id)?'开场旁白':resource.split('/').at(-1)))).slice(0,110),value:'',resource});
    }
    queryTemplateDOM(d, 'script:not([src])').forEach((n, index) =>
      addScript(n.textContent || '', path, index,/^application\/(?:[\w.-]+\+)?json\b/i.test(n.getAttribute('type')||'')),
    );
    queryTemplateDOM(d, 'script:not([src])').forEach((n) => {
      // This manifest records the original document permalink. It is not an
      // iframe dependency. Keep inspecting media and actual references elsewhere.
      let permalink:unknown;
      if(n.matches('script#fx-resource-config[type="application/json"][data-fx-resource-runtime]')){
        try{permalink=JSON.parse(n.textContent||'').onlineUrl;}catch{/* inspect all */}
      }
      mapLiteralMediaURLs(n.textContent || '', (url) => {
        if(url!==permalink)inspect(url, base);
        return url;
      });
    });
    if (d.querySelector('base')) warnings.add('base 地址会被移除，资源按包内页面路径解析。');
    for(const n of queryTemplateDOM(d,'svg image'))
      inspect(n.getAttribute('href') ?? n.getAttribute('xlink:href') ?? '',base);
    for (const n of queryTemplateDOM(d, '[src],[poster],link[href],object[data],a[href]'))
      for (const attr of [
        'src',
        'poster',
        'data',
        ...(['LINK', 'A'].includes(n.tagName) ? ['href'] : []),
      ])
        if (n.hasAttribute(attr)) inspect(n.getAttribute(attr)!, base);
    for (const n of queryTemplateDOM(d, 'style,[style]'))
      css(n.tagName === 'STYLE' ? n.textContent || '' : n.getAttribute('style')!, base);
    if (d.querySelector('[srcset]'))
      warnings.add('响应式图片 srcset 暂不转换；使用 src 图片，请检查清晰度。');
    if (d.querySelector('iframe,object,embed'))
      warnings.add('嵌套外部页面/插件将被阻止；请检查是否影响内容。');
    if (d.querySelector('script'))
      warnings.add(
        '原页面含脚本：可在隔离预览运行，但动态资源、存储、服务器和业务逻辑需人工验收。',
      );
    if (d.querySelector('canvas'))
      warnings.add('选取元素时可双击画布中的 2D 绘制文字。图片、路径或 WebGL 绘制的文字无法直接选取。');
    // Edit each element's own text without flattening nested emphasis/links/controls.
    for (const n of queryTemplateDOM(d, '*')) {
      const svgImage=n.localName==='image'&&n.namespaceURI==='http://www.w3.org/2000/svg';
      if (n.closest('head,script,style,noscript,math,textarea,select,iframe') || (!svgImage&&n.closest('svg')) || n.tagName === 'TEMPLATE') continue;
      const image = n.tagName === 'IMG'||svgImage;
      if (image) {
        const url=svgImage?n.getAttribute('href')??n.getAttribute('xlink:href'):n.getAttribute('src');
        if(!url || pictures.has(reference(url,base)!))continue;
      }
      const text = n.textContent || '';
      const chunks = image ? [{value:'',index:undefined}] : n.children.length
        ? Array.from(n.childNodes).flatMap((node,index)=>node.nodeType===3 && node.textContent?.trim() ? [{value:node.textContent,index}] : [])
        : text.trim() ? [{value:text,index:undefined}] : [];
      for (const chunk of chunks) {
      if (chunk.value.length > 10000) continue;
      if (parts.length >= 1000) {
        warnings.add('超过1000项可编辑内容，剩余项保留原样；请拆分网页后导入。');
        break;
      }
      const key = 'part' + parts.length,
        marker = n.getAttribute('data-oci-part') || 'oci-' + parts.length;
      n.setAttribute('data-oci-part', marker);
      parts.push({
        key,
        page: path,
        marker,
        kind: image ? 'image' : 'text',
        label: (image ? n.getAttribute('alt') || n.getAttribute('aria-label') || (svgImage?'SVG 图片':'图片') : chunk.value.trim()).slice(0, 45),
        value: chunk.value,
        ...(chunk.index===undefined?{}:{textNode:chunk.index}),
      });
      }
    }
    files[path] = { ...f, text: '<!doctype html>' + d.documentElement.outerHTML };
  }
  // Append new controls without renumbering older part keys.
  for(const p of scores){
    if(parts.length>=1000){warnings.add('超过1000项可编辑内容，部分合成旋律未生成编辑入口。');break;}
    parts.push({...p,key:'part'+parts.length});
  }
  // Every unbound resource parameter must have a repair entry, even when its
  // reference was discovered by a different scanner (e.g. script/template text).
  for (const p of parts) {
    if (!p.resource || Object.hasOwn(files, p.resource) || issues.some((i) => i.url === p.resource))
      continue;
    const external = /^https?:\/\//i.test(p.resource);
    issues.push({
      from: p.page,
      url: p.resource,
      kind: external ? 'external' : 'missing',
      message: external ? '外部依赖：离线无法加载' : '缺少本地资源',
    });
  }
  return { source: { ...source, pages, files }, entry, issues, parts, collections, warnings: [...warnings] };
}

// Import, resource summaries and React renders share the same immutable analysis.
const analysisCache=new WeakMap<Source,{entry:string;replacements:Record<string,WebFile>;result:Analysis}[]>();
export function analyze(source:Source,entry:string,replacements:Record<string,WebFile>={}):Analysis{
 const entries=analysisCache.get(source)||[];
 const keys=Object.keys(replacements);
 const hit=entries.find(c=>c.entry===entry&&keys.length===Object.keys(c.replacements).length&&keys.every(k=>c.replacements[k]===replacements[k]));
 if(hit)return hit.result;
 const result=analyzeUncached(source,entry,replacements);
 analysisCache.set(source,[{entry,replacements:{...replacements},result},...entries].slice(0,2));
 return result;
}
