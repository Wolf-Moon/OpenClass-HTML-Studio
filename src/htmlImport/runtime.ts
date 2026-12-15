import { queryTemplateDOM } from './templateDOM';
import { mapLiteralMediaURLs } from './mediaReferences';
/** Host-owned wrapper. Imported documents run in a second opaque iframe, with NO host API bridge. */
export function importedPageRuntime(
  applyImportedEdits: Function,
  mapMedia: typeof mapLiteralMediaURLs,
  queryTemplateDOM: (root: ParentNode, selector: string) => Element[],
  editStyles: Function, directTextEdits: Function, packageConfig?:any,
) {
  const config = packageConfig ?? JSON.parse(document.getElementById('oci-config')!.textContent!),
    frame = document.getElementById('oci-frame') as HTMLIFrameElement,
    status = document.getElementById('oci-status')!,
    back = document.getElementById('oci-back') as HTMLButtonElement;
  const files = config.files,
    cache = new Map<string, string>(),
    busy = new Set<string>(),
    stack: string[] = [];
  let current = config.entry,
    picking = !!config.previewToken,
    token = '',
    values = { ...config.defaults, ...config.previewValues },
    images: Record<string, string> = config.previewImages || {};
  // Each opaque content frame creates its own media URLs; cross-frame blob URLs are blocked.
  const mediaURLs=new Map<string,string>();
  const localKeys=new Set<string>();
  for(const item of config.deletedElements||[])for(const k of Object.keys(item.textStyle?.localImages||{}))localKeys.add(k);
  function mediaURL(src:string):string {
    if(packageConfig)return src;
    if(!/^data:[^;,]+;base64,/i.test(src||'')&&!src.startsWith('oci-host:'))return src;
    let key=mediaURLs.get(src);if(!key){key='oci-media:'+mediaURLs.size+':end';mediaURLs.set(src,key);}return key;
  }
  async function openMediaDocument(html:string,media:[string,string][],pageToken:string){
    let host=new Map<string,Blob>();
    if(media.some(([,src])=>src.startsWith('oci-host:'))){
      const id=Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      host=await new Promise(resolve=>{
        const receive=(e:MessageEvent)=>{
          if(e.source!==parent || e.data?.kind!=='oci-host-result' || e.data.id!==id)return;
          clearTimeout(timer);
          window.removeEventListener('message',receive);
          resolve(new Map(e.data.entries));
        };
        const timer=setTimeout(()=>{
          window.removeEventListener('message',receive);
          resolve(new Map());
        },15000);
        window.addEventListener('message',receive);
        parent.postMessage({kind:'oci-host-request',id,token:pageToken},'*');
      });
      if(media.some(([,src])=>src.startsWith('oci-host:') && !host.has(src))){
        document.body.append('内嵌页面未收到预览素材，请重新打开编辑预览。');
        return;
      }
    }
    const urls:string[]=[],resolved=new Map<string,string>();
    const blobs=new Map<string,Blob>();(window as any).__ociBlobResources=blobs;
    for(const [key,src] of media){const comma=src.indexOf(','),mime=src.slice(5,src.indexOf(';'));const chunks:Uint8Array[]=[];
      for(let offset=comma+1;!src.startsWith('oci-host:')&&offset<src.length;offset+=65536){const raw=atob(src.slice(offset,offset+65536));chunks.push(Uint8Array.from(raw,c=>c.charCodeAt(0)));}
      let blob=host.get(src)||new Blob(chunks as BlobPart[],{type:mime});
      if(/^(text\/|application\/(javascript|json))/.test(mime)){
        const length=chunks.reduce((n,c)=>n+c.length,0),bytes=new Uint8Array(length);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
        let text=new TextDecoder().decode(bytes);for(const [token,url] of resolved)text=text.split(token).join(url);
        blob=new Blob([text],{type:mime});
      }
      const url=URL.createObjectURL(blob);urls.push(url);blobs.set(url,blob);resolved.set(key,url);html=html.split(key).join(url);
    }
    (window as any).__ociMediaURLs=Object.fromEntries(resolved);
    document.open();
    // A rendered srcdoc may itself contain a media bootstrap. It asks its
    // immediate parent for Blobs, and must create URLs in its own origin.
    // document.open() clears listeners, so register before writing the page.
    if(host.size)window.addEventListener('message', (event) => {
      const request = event.data;
      if(request?.kind !== 'oci-host-request' || request.token !== pageToken || typeof request.id !== 'string') return;
      const child = Array.from(document.querySelectorAll('iframe'))
        .find(frame => frame.contentWindow && frame.contentWindow === event.source);
      child?.contentWindow?.postMessage({kind:'oci-host-result', id:request.id, entries:[...host]}, '*');
    });
    document.write(html);document.close();
    window.addEventListener('pagehide',e=>{if(!e.persisted)urls.forEach(url=>URL.revokeObjectURL(url));});
  }
  const editScript = (text: string, page: string, index: number) => {
    const collections=(config.collectionEdits||[]).filter((c:any)=>c.page===page&&c.index===index);
    const mediaData=(v:any):any=>{
      if(Array.isArray(v))return v.map(mediaData);
      if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,mediaData(x)]));
      if(typeof v==='string'){
        const path=resolve(v,files[page]?.baseUrl||page),f=files[path];
        if(f&&/^(image|audio|video)\//.test(f.mime))return asset(v,files[page]?.baseUrl||page);
      }
      return v;
    };
    const patches:{start:number;end:number;value:unknown}[]=collections.map((c:any)=>({start:c.start,end:c.end,value:mediaData(c.value)}));
    const edits = config.parts
      .filter(
        (p: any) => p.page === page && p.script?.index === index && !(p.resource && files[p.resource]?.external) && config.enabled.includes(p.key) && !collections.some((c:any)=>p.script.start>=c.start&&p.script.end<=c.end),
      )
      .sort((a: any, b: any) => b.script.start - a.script.start);
    // Equal inline literals share one preview URL even when the script has several fields.
    // Resolve every copy of a locally edited source to that same URL in standalone playback.
    const localSources=new Set([...localKeys].map(k=>images[values[k]]).filter(Boolean));
    let adaptPrefix=false;
    for (const p of edits) {
      // Preview must use the same local URL for the script and its pickable parameter.
      const bindMedia=!packageConfig && p.kind!=='text' && (config.previewToken || localKeys.has(p.key) || localSources.has(images[values[p.key]]) || p.kind!=='image');
      if (typeof values[p.key] === 'string' && (values[p.key] !== config.defaults[p.key] ||
          (bindMedia && images[String(values[p.key])]))) {
        if(p.script.imagePrefix)adaptPrefix=true;
        let value: string | number | boolean = values[p.key];
        if(p.kind!=='text')value=mediaURL(images[String(value)]||'');
        if (p.script.valueType === 'number') {
          if (!String(value).trim() || !Number.isFinite(Number(value))) throw Error('动态数据须填写有效数字：'+p.label);
          value = Number(value);
        } else if (p.script.valueType === 'boolean') {
          if (!['true','false'].includes(String(value))) throw Error('动态数据须为true或false：'+p.label);
          value = value === 'true';
        }
        patches.push({start:p.script.start,end:p.script.end,value});
      }
    }
    if(patches.length){
      const chunks:string[]=[];
      let cursor=0;
      for(const p of patches.sort((a,b)=>a.start-b.start)){
        chunks.push(text.slice(cursor,p.start),JSON.stringify(p.value).replace(/</g,'\\u003c'));
        cursor=p.end;
      }
      chunks.push(text.slice(cursor));
      text=chunks.join('');
    }
    if(adaptPrefix)
      text=text.replace(/(['"])(data:(?:image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm)|audio\/(?:mpeg|mp3|wav|x-wav|ogg|mp4|aac|flac));base64,)\1\s*\+\s*([A-Za-z_$][\w$]*\[[^\]\n]+\])/g,
        (_m:string,_q:string,prefix:string,lookup:string)=>`((v)=>/^(data:|blob:|oci-media:)/.test(v)?v:${JSON.stringify(prefix)}+v)(${lookup})`);
    if(packageConfig)return text;
    return text.replace(/"__OCI_EMBEDDED__([^"\\]+)"/g, (_m, path: string) =>
      files[path]?.mime === 'text/html'
        ? JSON.stringify(render(path)).replace(/</g, '\\u003c')
        : '""',
    );
  };
  const encode = (text: string, mime: string) => {
    const b = new TextEncoder().encode(text);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return 'data:' + mime + ';base64,' + btoa(s);
  };
  const resolve = (url: string, base: string) => {
    try {
      const u = new URL(url, /^https?:\/\//i.test(base) ? base : 'https://offline.invalid/' + base);
      return u.origin === 'https://offline.invalid'
        ? decodeURIComponent(u.pathname.slice(1))
        : u.href;
    } catch {
      return url;
    }
  };
  const css = (text: string, base: string, seen = new Set<string>()): string =>
    text
      .replace(
        /@import\s+(?:url\(\s*(['"]?)(.*?)\1\s*\)|(['"])(.*?)\3)\s*([^;]*);/gi,
        (_: string, _q: string, u: string, _q2: string, u2: string, media: string) => {
          const path = resolve(u || u2, base);
          const f = Object.hasOwn(files, path) ? files[path] : undefined;
          if (f?.external) return '@import url('+JSON.stringify(f.src)+') '+media+';';
          if (!f || f.mime !== 'text/css' || seen.has(path)) return '';
          const next = new Set(seen);
          next.add(path);
          const content = css(f.text, f.baseUrl || path, next);
          return media.trim() ? '@media ' + media + '{' + content + '}' : content;
        },
      )
      .replace(
        /url\(\s*(['"]?)(.*?)\1\s*\)/gi,
        (_: string, _q: string, u: string) => 'url("' + asset(u, base) + '")',
      )
      .replace(
        /@import\s+(['"])(.*?)\1/gi,
        (_: string, _q: string, u: string) => '@import "' + asset(u, base) + '"',
      );
  const asset = (url: string, base: string): string => {
    if (!url.trim()) return '';
    if (/^(data:|blob:|#)/i.test(url)) return mediaURL(url);
    const path = resolve(url, base);
    const external = Object.hasOwn(files,path) && files[path]?.external;
    if(external && /^https?:\/\//i.test(files[path].src||'')) return files[path].src;
    const parameter = config.parts.find(
      (p: any) => p.resource === path && config.enabled.includes(p.key),
    );
    const replacement = parameter && images[String(values[parameter.key])];
    if (replacement) return mediaURL(replacement);
    if(packageConfig)return files[path]?.src || images[files[path]?.assetRef] || url;
    if (cache.has(path)) return cache.get(path)!;
    const f = Object.hasOwn(files, path) ? files[path] : undefined;
    if (f?.external && /^https?:\/\//i.test(f.src || '')) return f.src;
    if (!f || busy.has(path)) return 'data:application/octet-stream;base64,';
    busy.add(path);
    try {
      const text =
        f.mime === 'text/css'
          ? css(f.text, f.baseUrl || path)
          : f.mime === 'text/javascript'
            ? mapMedia(editScript(f.text, path, -1), (url) =>
                Object.hasOwn(files, resolve(url, path)) ? asset(url, path) : url,
              )
            : f.text;
      const result = mediaURL((f.assetRef && images[f.assetRef]) || f.src || encode(text || '', f.mime));
      cache.set(path, result);
      return result;
    } finally {
      busy.delete(path);
    }
  };
  function render(path: string): string {
    const base = files[path].baseUrl || path;
    const d = new DOMParser().parseFromString(files[path].text, 'text/html');
    queryTemplateDOM(d, 'script:not([src])').forEach((n, index) => {
      n.textContent = mapMedia(editScript(n.textContent || '', path, index), (url) =>
        Object.hasOwn(files, resolve(url, base)) ? asset(url, base) : url,
      );
    });
    if(!packageConfig){
    queryTemplateDOM(d, 'base,meta[http-equiv],object,embed').forEach((n) => n.remove());
    queryTemplateDOM(d, 'iframe').forEach((n) => {
      const path = n.getAttribute('srcdoc')?.replace(/^__OCI_EMBEDDED__/, '');
      if (path && files[path]?.mime === 'text/html') {
        n.setAttribute('srcdoc', render(path));
        n.setAttribute('sandbox', 'allow-scripts');
        n.removeAttribute('src');
      } else n.remove();
    });
    // Exported lessons inherit an inline-only stylesheet policy. Inline packaged CSS,
    // including imports, instead of weakening the lesson's security policy.
    queryTemplateDOM(d, 'link[rel~="stylesheet"]').forEach((link) => {
      const key = resolve(link.getAttribute('href') || '', base);
      const f = Object.hasOwn(files, key) ? files[key] : undefined;
      if (f?.external) { link.setAttribute('href', f.src); return; }
      if (!f || f.mime !== 'text/css') {
        link.remove();
        return;
      }
      const style = d.createElement('style');
      style.textContent = css(f.text, f.baseUrl || key, new Set([key]));
      if (link.hasAttribute('media')) style.setAttribute('media', link.getAttribute('media')!);
      link.replaceWith(style);
    });
    }
    const originalImages = new Map<string,string>();
    for (const n of queryTemplateDOM(d, '[src],link[href],[poster],svg image'))
      for (const attr of n.localName==='image' ? [n.hasAttribute('href')?'href':'xlink:href'] : ['src', 'poster', ...(n.tagName === 'LINK' ? ['href'] : [])])
        if (n.hasAttribute(attr)) {
          const original=n.getAttribute(attr)!;
          if(!original.trim()){if(!packageConfig)n.removeAttribute(attr);continue;}
          const resolved=asset(original,base);n.setAttribute(attr,resolved);
          const marker=n.getAttribute('data-oci-part');
          if(config.previewToken && marker)originalImages.set(marker,resolved);
          if(n.tagName==='SOURCE' && attr==='src'){const file=files[resolve(original,base)];const part=config.parts.find((p:any)=>p.resource===resolve(original,base)&&config.enabled.includes(p.key));const raw=(part&&images[String(values[part.key])])||(file?.assetRef&&images[file.assetRef])||file?.src||resolved;if(/^data:(video|audio)\//.test(raw))n.setAttribute('type',raw.slice(5,raw.indexOf(';')));}
        }
    if(!packageConfig)queryTemplateDOM(d, '[srcset]').forEach((n) => n.removeAttribute('srcset'));
    const pageCSS=(text:string)=>packageConfig
      ?text.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi,(raw,_q,url)=>{const v=asset(url,base);return url===v?raw:'url('+JSON.stringify(v)+')';})
      :css(text,base);
    queryTemplateDOM(d, 'style').forEach((n) => (n.textContent = pageCSS(n.textContent || '')));
    queryTemplateDOM(d, '[style]').forEach((n) =>
      n.setAttribute('style', pageCSS(n.getAttribute('style')!)),
    );
    const edits = config.parts
      .filter(
        (p: any) =>
          !p.resource &&
          !p.script &&
          p.page === path &&
          config.enabled.includes(p.key) &&
          values[p.key] !== config.defaults[p.key],
      )
      .map((p: any) => ({
        ...p,
        value: p.kind !== 'text' ? mediaURL(images[String(values[p.key])] || '') : values[p.key],
      }));
    // Apply static edits inside inert templates before the source copies their HTML.
    for (const p of edits) {
      const n = queryTemplateDOM(d, '[data-oci-part="' + p.marker + '"]')[0];
      if (!n) continue;
      if (p.kind !== 'text') {
        const attr=n.localName==='image'?(n.hasAttribute('href')?'href':'xlink:href'):'src';
        if (p.value) n.setAttribute(attr, p.value);
      } else if (p.textNode !== undefined && n.childNodes[p.textNode]?.nodeType === 3) n.childNodes[p.textNode].textContent = p.value;
      else if (typeof p.value === 'string' && !n.children.length) n.textContent = p.value;
    }

    const settings = {
      edits,
      page: path,
      deletedElements: (config.deletedElements || []).filter((p: any) => p.page === path),
      token,
      staticIds:config.previewScripts ? [...d.querySelectorAll('[id]')].map(n=>n.id) : undefined,
      pick: picking,
      parts: config.previewToken||localKeys.size
        ? config.parts
            .filter((p: any) => (config.previewToken||localKeys.has(p.key))&&(p.page === path || p.resource || (p.script && files[p.page]?.mime === 'text/javascript')))
            .map((p: any) => ({
              key: p.key,
              marker: p.marker,
              textNode: p.textNode,
              kind: p.kind,
              originalImage:originalImages.get(p.marker),
              value: values[p.key] ?? p.value,
              image:
                p.kind !== 'text'
                  ? mediaURL(images[String(values[p.key])] || (p.resource ? asset(p.resource, base) : ''))
                  : '',
              script: !!p.script,
            }))
        : [],
      background: values.pageBackground,
      color: values.pageColor,
      fontSize: values.pageFontSize,
      override: values.overrideAppearance,
    };

    const canvasItems=settings.deletedElements.filter((item:any)=>item.canvasText);
    if(config.canvasRuntime && (config.previewToken||canvasItems.length)){
      const canvasScript=d.createElement('script');
      canvasScript.setAttribute('data-openclass-canvas-text','');
      const input={page:path,token,preview:!!config.previewToken,pick:picking,items:canvasItems};
      canvasScript.textContent='('+config.canvasRuntime+')('+JSON.stringify(input).replace(/</g,'\\u003c')+');';
      d.head.prepend(canvasScript);
    }
    if(packageConfig){
      if(settings.deletedElements.length){
        const tag=d.createElement('style');
        tag.setAttribute('data-openclass-visual-edits',JSON.stringify(settings.deletedElements));
        tag.textContent=String(editStyles(settings)).replace(/</g,'\\3c ');
        d.head.append(tag);
        if(localKeys.size){
          const {imageStamp}=directTextEdits({});
          tag.setAttribute('data-openclass-image-sources',JSON.stringify(settings.parts.map((p:any)=>({key:p.key,stamp:imageStamp(p.image)}))));
        }
        if(settings.deletedElements.some((e:any)=>e.textEdits?.length||e.textStyle?.localImages)){
          const script=d.createElement('script');
          script.setAttribute('data-openclass-visual-text','');
          script.textContent='(()=>{const tag=document.querySelector("style[data-openclass-visual-edits]");const {applyDirectText:update}=('+directTextEdits.toString()+')({deletedElements:JSON.parse(tag.dataset.openclassVisualEdits),parts:JSON.parse(tag.dataset.openclassImageSources||"[]")});update();new MutationObserver(update).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["src","href","xlink:href"]});})();';
          d.body.append(script);
        }
      }
      return '<!doctype html>'+d.documentElement.outerHTML;
    }
    const script = d.createElement('script');
    script.textContent =
      '(' +
      applyImportedEdits.toString() +
      ')(' +
      JSON.stringify(settings).replace(/</g, '\\u003c') + ',' + editStyles.toString() + ',' + directTextEdits.toString() + ');';
    d.head.prepend(script);
    if(config.previewToken && config.previewScripts){
      const helpers=d.createElement('script');
      helpers.textContent='('+config.previewScripts+')('+JSON.stringify(token)+');';
      d.head.prepend(helpers);
    }
    const policy = d.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    const externalOrigins = [...new Set(Object.values(files).filter((f:any)=>f.external && /^https?:\/\//i.test(f.src||'')).map((f:any)=>new URL(f.src).origin))].join(' ');
    policy.content =
      `default-src 'none'; script-src data: blob: 'unsafe-inline' 'unsafe-eval' ${externalOrigins}; style-src data: blob: 'unsafe-inline' ${externalOrigins}; img-src data: blob: ${externalOrigins}; font-src data: blob: ${externalOrigins}; media-src data: blob: ${externalOrigins}; connect-src blob: data:; worker-src 'none'; frame-src about: blob: data:; form-action 'none'; base-uri 'none'`;
    d.head.prepend(policy);
    const html='<!doctype html>'+d.documentElement.outerHTML;
    const media:[string,string][]=[...mediaURLs].map(([src,key])=>[key,src]);
    if(!media.length)return html;
    return '<!doctype html><meta charset="utf-8"><script>('+openMediaDocument.toString()+')('+JSON.stringify(html).replace(/</g,'\\u003c')+','+JSON.stringify(media).replace(/</g,'\\u003c')+','+JSON.stringify(token)+');<\/script>';
  }
  if(packageConfig)return render(config.entry);
  frame.addEventListener('load',()=>{if(config.previewToken)frame.contentWindow?.postMessage({kind:'oci-pick-mode',token,enabled:picking},'*');});
  function show(path: string, remember = true) {
    if (!files[path] || files[path].mime !== 'text/html') {
      status.textContent = '此链接未包含在网页包内';
      return;
    }
    if (remember && path !== current) stack.push(current);
    current = path;
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('');
    frame.srcdoc = render(path);
    back.disabled = !stack.length;
    status.textContent = config.incomplete ? '不完整导入：部分依赖缺失，请核验内容' : '';
  }
  window.addEventListener('message', (e) => {
    if(config.previewToken && config.previewScripts){
      if(e.source===frame.contentWindow && e.data?.token===token && ['oci-classroom-request','oci-data-route'].includes(e.data.kind)){
        parent.postMessage({...e.data,token:config.previewToken,frameToken:token},'*');return;
      }
      if(e.source===parent && e.data?.token===config.previewToken && e.data.kind==='oci-classroom-result' && e.data.frameToken===token){
        frame.contentWindow?.postMessage({...e.data,token},'*');return;
      }
    }

    if(e.source===frame.contentWindow && config.previewToken && e.data?.token===token && e.data.kind==='oci-canvas'){
      if(typeof e.data.page==='string' && Object.hasOwn(files,e.data.page)){
        parent.postMessage({...e.data,token:config.previewToken},'*');
      }
      return;
    }
    if(e.source===parent && config.previewToken && ['oci-select-parent','oci-layout','oci-layers'].includes(e.data?.kind) && e.data.token===config.previewToken){
      frame.contentWindow?.postMessage({...e.data,token},'*');return;
    }
    if(e.source===frame.contentWindow && config.previewToken && e.data?.kind==='oci-layer-list' && e.data.token===token){
      parent.postMessage({...e.data,token:config.previewToken},'*');return;
    }
    if(e.source===parent && config.previewToken && e.data?.kind==='oci-live-values' && e.data.token===config.previewToken) {
      const next=e.data.values || {}, nextImages=e.data.images || {};
      const patches=config.parts.filter((p:any)=>config.enabled.includes(p.key)&&typeof next[p.key]==='string').map((p:any)=>({
        key:p.key,page:p.page,external:files[p.page]?.mime==='text/javascript',marker:p.marker,textNode:p.textNode,script:!!p.script,
        kind:p.kind,numeric:!!p.script?.valueType,ambiguous:config.parts.filter((q:any)=>q.page===p.page&&q.value===p.value).length>1,from:[p.value,values[p.key]??p.value],value:next[p.key],
        beforeImage:p.kind!=='text'?(images[String(values[p.key])]||(p.resource?asset(p.resource,files[p.page]?.baseUrl||p.page):'')):'',
        image:p.kind!=='text'?nextImages[next[p.key]]||images[next[p.key]]||mediaURL(images[config.defaults[p.key]]||''):'',
      }));
      for(const p of patches)values[p.key]=p.value;
      images={...images,...nextImages};cache.clear();
      frame.contentWindow?.postMessage({kind:'oci-live-values',token,patches},'*');
      return;
    }
    if (
      e.source === parent &&
      config.previewToken &&
      e.data?.kind === 'oci-delete' &&
      e.data.token === config.previewToken &&
      Array.isArray(e.data.items)
    ) {
      config.deletedElements = e.data.items;
      frame.contentWindow?.postMessage(
        {
          kind: 'oci-delete',
          token,
          items: config.deletedElements,
        },
        '*',
      );
      return;
    }
    if (
      e.source === parent &&
      config.previewToken &&
      e.data?.kind === 'oci-pick-mode' &&
      e.data.token === config.previewToken
    ) {
      picking = !!e.data.enabled;

      frame.contentWindow?.postMessage(
        { kind: 'oci-pick-mode', token, enabled: !!e.data.enabled },
        '*',
      );
      return;
    }
    if (
      e.source === frame.contentWindow &&
      e.data?.token === token &&
      ['oci-pick', 'oci-move', 'oci-resize', 'oci-history'].includes(e.data?.kind) &&
      config.previewToken
    ) {
      const keys = Array.isArray(e.data.keys)
        ? e.data.keys
            .filter(
              (k: unknown) => typeof k === 'string' && config.parts.some((p: any) => p.key === k),
            )
            .slice(0, 30)
        : [];
      const target = e.data.target;
      parent.postMessage(
        {
          kind: e.data.kind,
          gesture: typeof e.data.gesture==='string'?e.data.gesture.slice(0,100):undefined,
          redo: e.data.redo===true,
          additive: e.data.additive===true,
          edit: ['image','video','text'].includes(e.data.edit)?e.data.edit:undefined,
          carried: Array.isArray(e.data.carried)?e.data.carried.filter((s:unknown)=>typeof s==='string'&&s.length<4096):[],
          token: config.previewToken,
          keys,
          target:
            target && typeof target.selector === 'string' && target.selector.length < 4096
              ? {
                  page:
                    typeof e.data.page === 'string' && files[e.data.page] ? e.data.page : current,
                  x: Number.isFinite(target.x) ? target.x : 0,
                  y: Number.isFinite(target.y) ? target.y : 0,
                  boxWidth:Number.isFinite(target.boxWidth)?target.boxWidth:undefined,
                  boxHeight:Number.isFinite(target.boxHeight)?target.boxHeight:undefined,
                  inline:target.inline===true,
                  baseTranslate:typeof target.baseTranslate==='string'&&CSS.supports('translate',target.baseTranslate)?target.baseTranslate:undefined,
                  left: Number.isFinite(target.left) ? target.left : 0,
                  top: Number.isFinite(target.top) ? target.top : 0,
                  ...(Number.isFinite(target.width) && target.width > 0 ? {width:target.width} : {}),
                  ...(Number.isFinite(target.height) && target.height > 0 ? {height:target.height} : {}),
                  ...(Number.isFinite(target.fontSize) && target.fontSize > 0 ? {fontSize:target.fontSize} : {}),
                  ...(Number.isInteger(target.layer?.z)?{layer:{z:target.layer.z,relative:target.layer.relative===true}}:{}),
                  isText: target.isText === true,
                  ...(typeof target.plainText==='string'&&target.plainText.length<=10000?{plainText:target.plainText}:{}),
                  ...(typeof target.originalText==='string'&&target.originalText.length<=10000?{originalText:target.originalText}:{}),
                  textEdits:Array.isArray(target.textEdits)?target.textEdits.filter((v:any)=>typeof v?.before==='string'&&typeof v?.after==='string'&&v.before.length<=10000&&v.after.length<=10000):[],
                  layoutPeers: Array.isArray(target.layoutPeers)?target.layoutPeers.filter((p:any)=>typeof p.selector==='string'&&p.selector.length<4096&&Number.isFinite(p.width)&&p.width>0&&Number.isFinite(p.height)&&p.height>0):undefined,
                  textStyle: target.textStyle,
                  textAppearance: target.textAppearance,
                  selector: target.selector,
                  label: String(target.label || '').slice(0, 120),
                }
              : null,
        },
        '*',
      );
      return;
    }
    if (
      e.source !== frame.contentWindow ||
      e.data?.token !== token ||
      e.data?.kind !== 'oci-nav' ||
      typeof e.data.url !== 'string'
    )
      return;
    const u = resolve(e.data.url, files[current].baseUrl || current);
    if (files[u]?.mime === 'text/html') show(u);
    else status.textContent = '仅允许打开网页包内的页面';
  });
  back.onclick = () => {
    const path = stack.pop();
    if (path) show(path, false);
  };
  document.getElementById('oci-home')!.onclick = () => show(config.entry);
  const sdk = (window as any).OpenClass;
  if (sdk)
    Promise.resolve()
      .then(() => sdk.request('context'))
      .then((c: any) => {
        for (const key of Object.keys(config.defaults))
          if (Object.hasOwn(c.parameters || {}, key) && (c.parameters[key] || !config.previewImages?.[config.previewValues?.[key]])) values[key] = c.parameters[key];
        images = {...images,...c.assets};
        show(config.entry, false);
      })
      .catch(() => show(config.entry, false));
  else if(config.previewToken){
    let started=false;const host=new Map<string,Blob>();
    window.addEventListener('message',e=>{
      if(e.source===parent&&e.data?.kind==='oci-preview-assets'&&e.data.token===config.previewToken&&!started){for(const [key,blob]of e.data.entries)if(blob instanceof Blob)host.set(key,blob);started=true;show(config.entry,false);}
      if(e.source===frame.contentWindow&&e.data?.kind==='oci-host-request'&&e.data.token===token)frame.contentWindow?.postMessage({kind:'oci-host-result',id:e.data.id,entries:[...host]},'*');
    });
    parent.postMessage({kind:'oci-preview-ready',token:config.previewToken},'*');
  }else show(config.entry, false);
}
/** Used by the interactive preview and by raw component-page exports. */
export function editStyles(settings:any){
  const textCSS = (style:any) => {
    if(!style || typeof style!=='object')return '';
    let css='';
    for(const [key,property] of [['fontFamily','font-family'],['color','color'],['backgroundColor','background-color'],['borderColor','border-color']]) {
      const value=style[key];
      if(typeof value==='string' && value.length<=200 && !/[;{}<>]/.test(value) && CSS.supports(property,value))css+=property+':'+value+'!important;';
    }
    if(typeof style.bold==='boolean')css+='font-weight:'+(style.bold?'700':'400')+'!important;';
    if(typeof style.italic==='boolean')css+='font-style:'+(style.italic?'italic':'normal')+'!important;';
    if(typeof style.underline==='boolean')css+='text-decoration:'+(style.underline?'underline':'none')+'!important;';
    if(typeof style.backgroundColor==='string'&&CSS.supports('color',style.backgroundColor))css+='background-image:none!important;';
    if(typeof style.backgroundImage==='string'&&/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(style.backgroundImage))css+='background-image:url("'+style.backgroundImage+'")!important;background-size:cover!important;background-position:center!important;background-repeat:no-repeat!important;';
    for(const [key,property] of [['borderWidth','border-width'],['borderRadius','border-radius']])if(Number.isFinite(style[key])&&style[key]>=0)css+=property+':'+style[key]+'px!important;';
    if(Number.isFinite(style.borderWidth))css+='border-style:solid!important;';
    return css;
  };
  const translation=(p:any)=>{
    if(!p.x&&!p.y)return '';
    const base=typeof p.baseTranslate==='string'&&p.baseTranslate!=='none'&&CSS.supports('translate',p.baseTranslate)?p.baseTranslate.match(/(?:calc\([^)]*\)|[^\s]+)/g):null;
    const offset=(v:string|undefined,n:number)=>v?'calc('+v+' + '+n+'px)':n+'px';
    return 'translate:'+ [offset(base?.[0],p.x),offset(base?.[1],p.y),base?.[2]].filter(Boolean).join(' ')+'!important;'+(p.inline?'display:inline-block!important;':'');
  };
  const rules=(settings.deletedElements || []).filter((p:any)=>!p.canvasText)
      .map(
        (p: any) =>
          p.selector +
          (Number.isFinite(p.x) && Number.isFinite(p.y)
            ? '{' + translation(p) +
              (Number.isFinite(p.width) && p.width > 0 ? 'box-sizing:border-box!important;width:'+p.width+'px!important;min-width:0!important;max-width:none!important;' : '') +
              (Number.isFinite(p.height) && p.height > 0 ? 'height:'+p.height+'px!important;min-height:0!important;max-height:none!important;' : '') +
              (Number.isFinite(p.fontSize) && p.fontSize > 0 ? 'font-size:'+p.fontSize+'px!important;line-height:normal!important;' : '') +
              (Number.isFinite(p.width) && !p.textAppearance?.panorama ? 'display:inline-block!important;' : '') + textCSS(p.textStyle) + '}'
            : '{display:none!important}'),
      )
      .join('\n');
    // Layout snapshots are defaults only: explicit edits always win. Deduplicate
    // shared groups so enabling two siblings cannot pin each other's edited size.
    const frozen=new Map<string,any>();
    for(const edit of settings.deletedElements||[])for(const peer of edit.layoutPeers||[])if(!frozen.has(peer.selector))frozen.set(peer.selector,peer);
    let layoutCSS='';const parents=new Set<string>();
    for(const peer of frozen.values()){
      if(peer.parent&&!parents.has(peer.parent)){parents.add(peer.parent);layoutCSS+=peer.parent+'{position:'+peer.position+'!important;box-sizing:border-box!important;width:'+peer.parentWidth+'px!important;height:'+peer.parentHeight+'px!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;}';}
      layoutCSS+=peer.selector+'{box-sizing:border-box!important;flex:none!important;align-self:start!important;justify-self:start!important;width:'+peer.width+'px!important;height:'+peer.height+'px!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;'+(peer.parent?'position:absolute!important;left:'+peer.left+'px!important;top:'+peer.top+'px!important;right:auto!important;bottom:auto!important;margin:0!important;':'')+'}';
    }
  let svgColors='';
  for(const p of settings.deletedElements||[]){
    // Mask only the original artwork. The SVG and its enclosing button keep
    // their viewBox, layout, event handlers, accessible names and hit area.
    const icon=p.textStyle?.iconImage;
    if(!p.canvasText && typeof icon==='string' && /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+=*$/i.test(icon)){
      svgColors+=p.selector+':is(svg){background:url("'+icon+'") center / contain no-repeat!important;}'+
        p.selector+':is(svg)>*{opacity:0!important;}';
    }
    const color=p.textStyle?.color;
    if(!p.canvasText&&typeof color==='string'&&color.length<=200&&!/[;{}<>]/.test(color)&&CSS.supports('color',color))
      svgColors+=p.selector+':is(text,tspan,textPath){fill:'+color+'!important;}';
  }
  // Apply after layout snapshots. Never change DOM order: selectors, scripts and
  // keyboard navigation all depend on the original sibling order.
  let layers='';
  for(const p of settings.deletedElements||[]){
    if(!p.canvasText && Number.isInteger(p.layer?.z)){
      const relative=p.layer.relative===true && !frozen.get(p.selector)?.parent;
      layers+=p.selector+'{'+(relative?'position:relative!important;inset:auto!important;':'')+'z-index:'+p.layer.z+'!important;}';
    }
  }
  return layoutCSS+rules+svgColors+layers;
}
export function directTextEdits(settings:any){

  // Rich edits store plain text and a limited set of typography properties.
  // This function is also embedded in exported files and component stage players.
  const richContent=(lines:any[],editing=false,owner?:Element)=>{
    const root=document.createElement('span');
    root.dataset.ociRich='1';
    root.style.cssText='pointer-events:none!important;white-space:normal!important;display:inline!important;color:inherit!important;font:inherit!important;';
    const style=(el:HTMLElement|SVGElement,values:any,allowed:string[])=>{
      for(const key of allowed){
        const v=values?.[key];
        if(typeof v==='string' && v.length<=256 && CSS.supports(key,v))el.style.setProperty(key,v,'important');
      }
    };
    const characters=['font-family','font-size','color','font-weight','font-style','text-decoration-line','letter-spacing','background-color'];
    const paragraphs=['text-align','line-height','text-indent','padding-left','margin-top','margin-bottom'];
    if(owner?.namespaceURI==='http://www.w3.org/2000/svg'){
      // Keep the original text/tspan, its transform, anchor, listeners and siblings.
      // SVG only paints text runs in its own namespace.
      const makeSpan=()=>{
        const span=document.createElementNS('http://www.w3.org/2000/svg','tspan');
        span.style.cssText='font:inherit!important;fill:inherit!important;color:inherit!important;letter-spacing:inherit!important;';
        return span;
      };
      const rich=makeSpan();
      rich.dataset.ociRich='1';
      const x=owner.getAttribute('x')||owner.closest('text')?.getAttribute('x')||'0';
      let gap=0;
      for(const [i,line] of lines.entries()){
        const row=makeSpan(), p=line?.style;
        if(i){
          rich.append('\n');
          row.setAttribute('x',x);
          const height=p?.['line-height'];
          const advance=typeof height==='string'&&/^\d+(?:\.\d+)?(?:px)?$/.test(height)?height:'1.2';
          gap+=parseFloat(advance)*(advance.endsWith('px')?1:parseFloat(getComputedStyle(owner).fontSize)||16);
        }
        const align=p?.['text-align'];
        if(['left','right','center'].includes(align))row.style.setProperty('text-anchor',align==='center'?'middle':align==='right'?'end':'start','important');
        if(Array.isArray(line?.runs))for(const run of line.runs){
          if(typeof run?.text!=='string'||!run.text)continue;
          const span=makeSpan();
          style(span,run.style,characters);
          if(span.style.color)span.style.setProperty('fill',span.style.color,'important');
          span.style.setProperty('white-space','pre','important');
          span.textContent=run.text;
          row.append(span);
        }
        if(row.hasChildNodes()){
          if(gap)row.setAttribute('dy',String(gap));
          gap=0;
          rich.append(row);
        }
      }
      return rich;
    }
    for(const line of lines){
      const row=document.createElement(editing?'div':'span');
      if(!editing){
        row.style.cssText='white-space:pre-wrap!important;color:inherit!important;font:inherit!important;pointer-events:none!important;';
        row.style.setProperty('display',lines.length>1||paragraphs.some(k=>line?.style?.[k])?'block':'inline','important');
        if(root.childNodes.length)root.append('\n');
      }
      style(row,line?.style,paragraphs);
      if(Array.isArray(line?.runs))for(const run of line.runs){
        if(typeof run?.text!=='string'||!run.text)continue;
        const span=document.createElement('span');
        if(!editing)span.style.cssText='font:inherit!important;color:inherit!important;display:inline!important;pointer-events:none!important;';
        style(span,run.style,characters);
        span.textContent=run.text;
        row.append(span);
      }
      if(!row.hasChildNodes())row.append(document.createElement('br'));
      root.append(row);
    }
    return root;
  };
  const directText=new Map<Element,{before:string;after:string;node:Node;format?:unknown[];original?:Node[]}>();
  const textValue=(node:Node)=>{
    if(node instanceof HTMLElement && node.childElementCount && Array.from(node.children).every(c=>c.localName==='br')){
      return Array.from(node.childNodes,c=>c.nodeType===3?c.textContent:c instanceof HTMLBRElement?'\n':'').join('');
    }
    return node.textContent??'';
  };
  // A label may sit beside a live status, badge or icon. Never replace the
  // parent's textContent in that case, or we would remove its child elements.
  const textTarget=(n:Element):Node|undefined=>{
    if(n.matches('textarea[placeholder],input[placeholder]:not([type=password])'))return n.getAttributeNode('placeholder')??undefined;
    if(n.closest('script,style,textarea,select,math,iframe,canvas,input,audio,video'))return;
    if(n.namespaceURI==='http://www.w3.org/2000/svg'&&!n.matches('text,tspan,textPath'))return;

    const prior=directText.get(n)?.node;
    if(prior?.parentNode===n && prior instanceof Element && prior.hasAttribute('data-oci-rich'))return prior;
    if(!n.children.length||Array.from(n.children).every(c=>c.localName==='br'))return n;
    const nodes=Array.from(n.childNodes).filter(c=>c.nodeType===3&&(c===prior||c.textContent?.trim()));
    return nodes.length===1?nodes[0]:undefined;
  };
  // For mixed lines (plain text + emphasis + plain text), edit only the
  // clicked text node. Keep the original emphasis, line breaks and events.
  const wrapFragment=(child:Node,index:number)=>{
    const span=document.createElement('span');
    span.dataset.ociFragment=String(index);
    child.parentNode!.replaceChild(span,child);
    span.append(child);
    return span;
  };
  // A script may reuse one img for several slides, or draw the same asset
  // at several sites. Only override the selected (site, original asset) pair.
  // Component HTML keeps a compact stamp instead of another copy of the source.
  const imageStamp=(src:string)=>{
    if(!src)return '';
    let hash=2166136261;
    for(let i=0;i<src.length;i++)hash=Math.imul(hash^src.charCodeAt(i),16777619);
    return src.length+'-'+(hash>>>0);
  };
  const localImages=new Map<Element,{attr:string;key:string;before:string;after:string}>();
  const applyImages=()=>{
    const keep=new Set<Element>();
    for(const item of settings.deletedElements||[]){
      const overrides=item.textStyle?.localImages;
      if(!overrides)continue;
      let node:Element|null=null;
      try{node=document.querySelector(item.selector);}catch{continue;}
      if(node?.hasAttribute('data-pano-hotspot'))node=node.querySelector('img');
      if(!node?.matches('img,svg image'))continue;
      const attr=node.localName==='image'?(node.hasAttribute('href')?'href':'xlink:href'):'src';
      const current=node.getAttribute(attr)||'',old=localImages.get(node);
      const original=old&&old.after===current?old.before:current;
      if(!original)continue;
      for(const key of Object.keys(overrides)){
        const src=overrides[key],part=settings.parts?.find((p:any)=>p.key===key);
        if(!part||typeof src!=='string'||!/^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,/i.test(src))continue;
        const pinned=old?.key===key&&old.after===current;
        if(!pinned && !(part.stamp?part.stamp===imageStamp(original):part.image===original))continue;
        keep.add(node);
        localImages.set(node,{attr,key,before:pinned&&part.image?part.image:original,after:src});
        if(current!==src)node.setAttribute(attr,src);
        break;
      }
    }
    for(const [n,old] of localImages)if(!keep.has(n)){
      if(n.isConnected&&n.getAttribute(old.attr)===old.after)n.setAttribute(old.attr,old.before);
      localImages.delete(n);
    }
  };
  const applyDirectText=()=>{
    applyImages();
    const active=new Set<Element>();
    for(const item of settings.deletedElements||[]){
      if(!Array.isArray(item.textEdits)||!item.textEdits.length)continue;
      let n:Element|null=null;
      try{
        n=document.querySelector(item.selector);
        if(!n){
          const part=/ > \[data-oci-fragment="(\d+)"\]$/.exec(item.selector);
          if(part){
            const parent=document.querySelector(item.selector.slice(0,part.index));
            const child=parent?.childNodes[Number(part[1])];
            if(parent instanceof HTMLElement && child?.nodeType===3 && !parent.closest('script,style,textarea,select,template,noscript') &&
              item.textEdits.some((e:any)=>e.before===child.textContent))n=wrapFragment(child,Number(part[1]));
          }
        }
      }catch{continue;}
      if(!n)continue;
      const node=textTarget(n);
      if(!node)continue;
      const prior=directText.get(n),current=textValue(node);
      const before=prior?.node===node&&current===prior.after?prior.before:current;
      const change=item.textEdits.find((p:any)=>p.before===before&&typeof p.after==='string');
      if(!change)continue;

      active.add(n);
      const original=prior?.node===node&&current===prior.after?prior.original:
        node===n&&n.childElementCount?Array.from(n.childNodes):undefined;
      const lines=change.lines;
      if(node.nodeType!==2&&Array.isArray(lines)&&lines.length && lines.length<=10001){
        const format=lines;
        if(prior?.node===node && prior.format===format && current===change.after)continue;
        const rich=richContent(lines,false,n);
        if(rich.textContent===change.after){
          if(node===n)n.replaceChildren(rich);else node.parentNode!.replaceChild(rich,node);
          directText.set(n,{before,after:change.after,node:rich,format,original});
          continue;
        }
      }
      if(prior?.format && node===prior.node){
        const text=document.createTextNode(change.after);
        n.replaceChild(text,node);
        directText.set(n,{before,after:change.after,node:n.children.length?text:n,original});
      }else{
        directText.set(n,{before,after:change.after,node,original});
        if(current!==change.after)node.textContent=change.after;
      }
    }
    for(const [n,prior] of directText)if(!active.has(n)){
      if(n.isConnected&&textTarget(n)===prior.node&&prior.node.textContent===prior.after){
        if(prior.original)n.replaceChildren(...prior.original);
        else if(prior.format)n.replaceChild(document.createTextNode(prior.before),prior.node);
        else prior.node.textContent=prior.before;
      }
      directText.delete(n);
    }
  };
  return {textTarget,textValue,directText,applyDirectText,richContent,wrapFragment,localImages,imageStamp};
}
export function applyImportedEdits(settings: any, editStyles:(s:any)=>string,directTextEdits:typeof import("./runtime").directTextEdits) {
  // Avoid self-triggering observer loops when a lesson repeatedly writes the same CSS value.
  // Install in dynamically generated srcdoc pages too, before their own scripts run.
  function stableStyleWrites(install:string){
    const proto=CSSStyleDeclaration.prototype as any;
    if(proto.__ociStableWrites)return;
    Object.defineProperty(proto,'__ociStableWrites',{value:true});
    const set=proto.setProperty;
    proto.setProperty=function(name:string,value:string|null,priority?:string){
      if(typeof name==='string'&&typeof value==='string'&&this.getPropertyValue(name)===value&&this.getPropertyPriority(name)===(priority||''))return;
      return set.call(this,name,value,priority);
    };
    window.addEventListener('message',e=>{
      if(e.data?.kind!=='oci-frame-resources'||typeof e.data.token!=='string'||!Array.from(document.querySelectorAll('iframe')).some(f=>f.contentWindow===e.source))return;
      const registry=(window as any).__ociBlobResources as Map<string,Blob>|undefined;
      (e.source as Window)?.postMessage({kind:'oci-frame-resources-result',token:e.data.token,entries:registry?[...registry]:[],mediaURLs:(window as any).__ociMediaURLs||{}},'*');
    });
    function hydrate(html:string,token:string){
      const receive=async(e:MessageEvent)=>{
        if(e.source!==parent||e.data?.kind!=='oci-frame-resources-result'||e.data.token!==token)return;
        window.removeEventListener('message',receive);
        const registry=new Map<string,Blob>(),mapped=new Map<string,string>();
        for(const [old,blob]of e.data.entries){
          if(!(blob instanceof Blob))continue;
          let copy=blob;
          if(/^(text\/|application\/(javascript|json))/.test(blob.type)){let text=await blob.text();for(const [a,b] of mapped)text=text.split(a).join(b);copy=new Blob([text],{type:blob.type});}
          const url=URL.createObjectURL(copy);registry.set(url,copy);mapped.set(old,url);html=html.split(old).join(url);
        }
        (window as any).__ociBlobResources=registry;
        (window as any).__ociMediaURLs=Object.fromEntries(Object.entries(e.data.mediaURLs||{}).map(([key,url])=>[key,mapped.get(String(url))||url]));
        document.open();document.write(html);document.close();
        window.addEventListener('pagehide',e=>{if(!e.persisted)for(const url of registry.keys())URL.revokeObjectURL(url);});
      };
      window.addEventListener('message',receive);parent.postMessage({kind:'oci-frame-resources',token},'*');
    }
    const descriptor=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'srcdoc');
    const inject=(html:string)=>{
      if(!html||html.includes('data-oci-stable-writes'))return html;
      const script='<script data-oci-stable-writes>'+install.replace(/<\/script/gi,'<\\/script')+'<\/script>';
      html=/<head(?:\s[^>]*)?>/i.test(html)?html.replace(/<head(?:\s[^>]*)?>/i,m=>m+script):script+html;
      const registry=(window as any).__ociBlobResources as Map<string,Blob>|undefined;
      if(registry?.size&&[...registry.keys()].some(url=>html.includes(url)))return '<!doctype html><script>('+hydrate.toString()+')('+JSON.stringify(html).replace(/</g,'\\u003c')+','+JSON.stringify(Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''))+');<\/script>';
      return html;
    };
    const pending=new WeakMap<HTMLIFrameElement,string>();
    const visible=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){const frame=entry.target as HTMLIFrameElement;const value=pending.get(frame);if(value!==undefined){pending.delete(frame);descriptor?.set?.call(frame,inject(value));}visible.unobserve(frame);}},{rootMargin:'80px'});
    if(descriptor?.set)Object.defineProperty(HTMLIFrameElement.prototype,'srcdoc',{...descriptor,get(){return pending.get(this)??descriptor.get?.call(this);},set(value:string){
      pending.set(this,String(value));
      queueMicrotask(()=>{const html=pending.get(this);if(html===undefined)return;
        // Non-interactive thumbnail frames need not execute until they enter view.
        if(this.isConnected&&getComputedStyle(this).pointerEvents==='none'){visible.observe(this);return;}
        pending.delete(this);descriptor.set!.call(this,inject(html));
      });
    }});
    const attr=HTMLIFrameElement.prototype.setAttribute;
    HTMLIFrameElement.prototype.setAttribute=function(name:string,value:string){return attr.call(this,name,name.toLowerCase()==='srcdoc'?inject(String(value)):value);};
  }
  stableStyleWrites('('+applyImportedEdits.toString()+')('+JSON.stringify(settings).replace(/</g,'\\u003c')+','+editStyles.toString()+','+directTextEdits.toString()+');');
  let picking = !!settings.pick;
  // Source pages often disable image hit-testing so a parent card handles dragging.
  // Let the browser hit-test the actual media in edit mode, including dynamically
  // inserted images; removing the override restores the original interaction CSS.
  const pickStyle = document.createElement('style');
  // Target only nodes with real text. Enabling pointer events on a full-page
  // overlay would prevent picking the canvas or images visible through it.
  function markPickText(root:Node){
    if(!picking||!root.isConnected)return;
    const mark=(t:Node)=>{
      const el=t.parentElement?.closest('[data-oci-rich]')?.parentElement??t.parentElement;
      if(!(el instanceof HTMLElement)||!t.textContent?.trim()||el.hasAttribute('data-oci-hit-text')||
         el.closest('script,style,template,noscript,textarea,select,[data-oci-rich],[data-oci-editor]'))return;
      if(getComputedStyle(el).pointerEvents==='none')el.setAttribute('data-oci-hit-text','');
    };
    if(root.nodeType===3){mark(root);return;}
    if(root.nodeType!==1)return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(walker.nextNode())mark(walker.currentNode);
  }
  const updatePickStyle = () => {
    // Chromium's native controls otherwise consume clicks before the picker sees them.
    pickStyle.textContent = picking
      ? 'html body [data-oci-hit-text],html body button svg,html body [role="button"] svg,html body canvas,html body img,html body svg image,html body svg text,html body svg tspan,html body svg textPath,html body video,html body audio,html body :disabled,html body [aria-disabled="true"]{pointer-events:auto!important}' +
        'audio::-webkit-media-controls,video::-webkit-media-controls{pointer-events:none!important}'
      : '';
    if(document.body&&picking)markPickText(document.body);
  };
  document.head.append(pickStyle);
  updatePickStyle();
  const live = new Map<string,any>();
  const forwarded = new Map<string,any>();
  // Match a complete data value with optional presentation quotes, not arbitrary substrings.
  const textRange=(text:string,value:unknown):[number,number]|null=>{
    if(typeof value!=='string'||!value.trim())return null;
    const v=value.trim(),start=text.indexOf(v);
    if(start<0||text.indexOf(v,start+v.length)!==-1)return null;
    const before=text.slice(0,start),after=text.slice(start+v.length);
    if(before.trim().length+after.trim().length>16||!/^[\s"'“”‘’«»「」『』]*$/.test(before+after))return null;
    return [start,start+v.length];
  };
  const renderedText=new WeakMap<Node,{key:string;value:string;text:string}>();
  const applyLive = (root:Node = document.body) => {
    if(!root || !live.size)return;
    const texts=[...live.values()].filter(p=>p.kind==='text'&&p.script&&!p.numeric&&!p.ambiguous);
    const replace=(node:Node)=>{
      if(node.nodeType!==3 || node.parentElement?.closest('[data-oci-rich]') || /^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(node.parentElement?.tagName||''))return;
      const old=node.textContent||'';
      for(const p of texts){
        const previous=renderedText.get(node);
        if(previous&&previous.key===p.key&&previous.value===p.value&&previous.text===old)break;
        const candidates=previous?.text===old?[previous.value,...p.from]:p.from;
        const range=candidates.map((v:string)=>textRange(old,v)).find(Boolean);
        if(!range)continue;
        const next=old.slice(0,range[0])+p.value+old.slice(range[1]);
        renderedText.set(node,{key:p.key,value:p.value,text:next});
        if(old!==next)node.textContent=next;
        break;
      }
    };
    if(root.nodeType===3)replace(root);
    else { const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);while(walker.nextNode())replace(walker.currentNode); }
    for(const p of live.values())if(p.kind!=='text'&&!p.marker&&p.beforeImage&&p.image){
      const matches=(src:string|null)=>!!src && src!==p.image && (src===p.beforeImage||src===p.initialImage);
      document.querySelectorAll<HTMLVideoElement>('video[poster]').forEach(n=>{if(matches(n.poster))n.poster=p.image;});
      if(p.kind==='image')document.querySelectorAll('svg image').forEach(n=>{
        const attr=n.hasAttribute('href')?'href':'xlink:href';
        if(localImages.get(n)?.after!==n.getAttribute(attr)&&matches(n.getAttribute(attr)))n.setAttribute(attr,p.image);
      });
      document.querySelectorAll<HTMLImageElement|HTMLMediaElement|HTMLSourceElement>('img,video,video source,audio,audio source').forEach(n=>{
        if(localImages.get(n)?.after===n.src||!matches(n.src))return;
        const video=n instanceof HTMLMediaElement?n:n.parentElement instanceof HTMLMediaElement?n.parentElement:null;
        video?.pause();n.src=p.image;
        if(n instanceof HTMLSourceElement){n.type=p.image.slice(5,p.image.indexOf(';'));}
        video?.load();
      });
      document.querySelectorAll<HTMLElement>('[style]').forEach(n=>{if(n.style.backgroundImage.includes(p.beforeImage))n.style.backgroundImage=n.style.backgroundImage.replaceAll(p.beforeImage,p.image);});
    }
  };
  const deletionStyle = document.createElement('style');
  document.head.append(deletionStyle);
  const {textTarget,textValue,directText,applyDirectText,wrapFragment,localImages}=directTextEdits(settings);
  const updateDeleted = () => {
    deletionStyle.textContent=editStyles(settings);
    applyDirectText();
  };
  updateDeleted();
  window.addEventListener('message', (e) => {
    if (e.data?.token !== settings.token) return;
    if (e.source === parent && ['oci-pick-mode', 'oci-delete', 'oci-live-values', 'oci-select-parent', 'oci-layout','oci-layers'].includes(e.data.kind))
      document.querySelectorAll('iframe').forEach((f) => f.contentWindow?.postMessage(e.data, '*'));
    if(e.source===parent && e.data.kind==='oci-layers' && e.data.page===settings.page && picking){
      let node:Element|null;
      try{node=document.querySelector(e.data.selector);}catch{return;}
      if(!node || node===document.body || !node.parentElement)return;
      const container=node.parentElement;
      const flexGrid=/flex|grid/.test(getComputedStyle(container).display);
      const peers=[];
      for(const child of Array.from(container.children)){
        if(child.hasAttribute('data-oci-editor') || !(child instanceof HTMLElement || child instanceof SVGSVGElement))continue;
        const cs=getComputedStyle(child);
        if(!child.getClientRects().length || cs.visibility!=='visible')continue;
        const selector=selectorFor(child);
        if(!selector || selector.length>=4096)continue;
        if(e.data.pick===selector){pickElement(child,false,false,true);return;}
        const relative=cs.position==='static' && !flexGrid;
        const z=relative?0:Number(cs.zIndex)||0;
        const raised=cs.position!=='static'||cs.transform!=='none'||cs.translate!=='none'||Number(cs.opacity)<1||cs.filter!=='none'||cs.isolation==='isolate'||(!relative&&cs.zIndex!=='auto');
        const name=child.getAttribute('aria-label')||child.getAttribute('alt')||child.getAttribute('title')||child.textContent?.trim()||child.localName;
        peers.push({selector,label:(name.slice(0,42)+(child.id?' · #'+child.id:'')).slice(0,100),z,relative,raised,order:flexGrid?Number(cs.order):0});
      }
      if(e.data.pick)return;
      peers.sort((a,b)=>a.order-b.order);
      parent.postMessage({kind:'oci-layer-list',token:settings.token,id:e.data.id,peers},'*');
      return;
    }
    if(e.source===parent && e.data.kind==='oci-layout' && e.data.page===settings.page && picking){
      let node:HTMLElement|null=null;try{node=document.querySelector(e.data.selector);}catch{return;}
      if(!(node instanceof HTMLElement)||node!==selectedNode)return;
      const target:any=targetFor(node);
      if(e.data.enabled){
        const container=node.parentElement!;
        const existing=(settings.deletedElements||[]).flatMap((p:any)=>p.layoutPeers||[]).find((p:any)=>p.parent===selectorFor(container));
        if(existing)target.layoutPeers=(settings.deletedElements||[]).flatMap((p:any)=>p.layoutPeers||[]).filter((p:any)=>p.parent===existing.parent);
        else{
          const rect=container.getBoundingClientRect(),cs=getComputedStyle(container),scaleX=rect.width/(container.offsetWidth||rect.width)||1,scaleY=rect.height/(container.offsetHeight||rect.height)||1;
          target.layoutPeers=Array.from(container.children).filter((n)=>n instanceof HTMLElement&&!n.hasAttribute('data-oci-editor')&&getComputedStyle(n).display!=='none').map(n=>{
            const r=n.getBoundingClientRect(),edit=(settings.deletedElements||[]).find((p:any)=>p.selector===selectorFor(n));
            return {selector:selectorFor(n),width:(n as HTMLElement).offsetWidth,height:(n as HTMLElement).offsetHeight,left:(r.left-rect.left)/scaleX-container.clientLeft+container.scrollLeft-(edit?.x||0),top:(r.top-rect.top)/scaleY-container.clientTop+container.scrollTop-(edit?.y||0),parent:selectorFor(container),position:cs.position==='static'?'relative':cs.position,parentWidth:container.offsetWidth,parentHeight:container.offsetHeight};
          }).filter(p=>p.selector&&p.width>0&&p.height>0);
        }
      }else delete target.layoutPeers;
      storeResize(target);return;
    }
    if(e.source===parent && e.data.kind==='oci-select-parent' && e.data.page===settings.page && picking){
      try {
        const n=document.querySelector(e.data.selector)?.parentElement;
        if(n && n!==document.documentElement){selectedNodes.clear();selectedNodes.add(n);selectForResize(n);parent.postMessage({kind:'oci-pick',page:settings.page,token:settings.token,keys:[],target:targetFor(n)},'*');}
      } catch {}
    }
    if(e.source===parent && e.data.kind==='oci-live-values' && Array.isArray(e.data.patches)) {
      for(const original of e.data.patches){
        const urls=(window as any).__ociMediaURLs||{};const p={...original,beforeImage:urls[original.beforeImage]||original.beforeImage,image:urls[original.image]||original.image};
        forwarded.set(p.key,p);
        if(p.page!==settings.page&&!p.external&&p.kind==='text')continue;
        const known=settings.parts?.find((v:any)=>v.key===p.key);if(!known)continue;
        const old=live.get(p.key);
        if(p.kind!=='text'){
          p.beforeImage=known.image||p.beforeImage;
          p.image=p.image||known.originalImage;
        }
        live.set(p.key,{...p,initialImage:old?.initialImage||p.beforeImage,from:[...new Set([...(old?.from||[]),...p.from]) ]});
        known.value=p.value;if(p.kind!=='text')known.image=p.image;
        if(p.marker){
          settings.edits=settings.edits.filter((v:any)=>v.marker!==p.marker||v.textNode!==p.textNode);
          settings.edits.push({...p,value:p.kind!=='text'?p.image:p.value});
        }
      }
      apply();applyLive();
    }
    if (
      ['oci-pick', 'oci-move', 'oci-resize', 'oci-history','oci-canvas','oci-layer-list'].includes(e.data.kind) &&
      Array.from(document.querySelectorAll('iframe')).some((f) => f.contentWindow === e.source)
    ) {
      parent.postMessage(e.data, '*');
      return;
    }
    if (e.source === parent && e.data?.kind === 'oci-pick-mode' && e.data.token === settings.token) {
      picking = !!e.data.enabled;
      updatePickStyle();
      if (!picking) { selectedNode = null; selectedNodes.clear(); resizing = null; for(const box of selectionBoxes.values())box.remove();selectionBoxes.clear(); if (handles) handles.style.display = 'none'; }
    }
    if (
      e.source === parent &&
      e.data?.kind === 'oci-delete' &&
      e.data.token === settings.token &&
      Array.isArray(e.data.items)
    ) {
      settings.deletedElements = e.data.items.filter((p: any) => p.page === settings.page);
      updateDeleted();
    }
  });
  const staticIds=settings.staticIds?new Set(settings.staticIds):null;
  const selectorFor = (n: Element) => {
    if(n===document.body)return 'body';
    let node: Element | null = n;
    const segments: string[] = [];
    while (node && node !== document.body && node !== document.documentElement) {
      const hotspot=node.getAttribute('data-pano-hotspot');
      if(hotspot){segments.unshift('[data-pano-hotspot="'+CSS.escape(hotspot)+'"]');break;}
      if (node.id && (!staticIds||staticIds.has(node.id))) {
        segments.unshift('#' + CSS.escape(node.id));
        break;
      }
      const fragment=node.getAttribute('data-oci-fragment');
      if(fragment!==null&&/^\d+$/.test(fragment)){
        segments.unshift('[data-oci-fragment="'+fragment+'"]');
        node=node.parentElement;continue;
      }
      const marker = node.getAttribute('data-oci-part');
      if (marker) {
        segments.unshift('[data-oci-part=' + CSS.escape(marker) + ']');
        break;
      }
      const tag = node.localName;
      const siblings: Element[] = node.parentElement
        ? Array.from(node.parentElement.children).filter((x) => x.localName === tag)
        : [];
      segments.unshift(tag + ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')');
      node = node.parentElement;
    }
    if (segments.length && node === document.body) segments.unshift('body');
    return segments.join(' > ');
  };
  const isIcon=(n:Element)=>n instanceof SVGSVGElement&&!n.querySelector('text,image,foreignObject,svg')&&
    (!!n.closest('button,[role=button]')||n.matches('[role=img]')||Math.max(n.getBoundingClientRect().width,n.getBoundingClientRect().height)<=160);
  const targetFor = (n: Element) => {
    const selector = selectorFor(n),
      rect = n.getBoundingClientRect();
    const edit = (settings.deletedElements || []).find((p: any) => p.selector === selector);
    const panorama=n instanceof HTMLElement && n.hasAttribute('data-pano-hotspot');
    const box=panorama?{width:n.offsetWidth,height:n.offsetHeight}:n instanceof SVGImageElement ? n.getBBox() : rect;
    const svgText=n.namespaceURI==='http://www.w3.org/2000/svg'&&n.matches('text,tspan,textPath');
    const icon=isIcon(n);
    const isText=!icon&&!!n.textContent?.trim() && !/^(AUDIO|VIDEO|SCRIPT|STYLE|IFRAME|CANVAS|INPUT|SELECT)$/.test(n.tagName);
    const node=textTarget(n), prior=directText.get(n);
    const plainText=node?textValue(node):'';
    const computed=getComputedStyle(n);
    return {
      selector,
      label: icon?((n.closest('button,[role=button]')?.getAttribute('aria-label')||n.getAttribute('aria-label')||'SVG')+' 图标').slice(0,80):(n.textContent?.trim() || n.getAttribute('alt') || n.getAttribute('aria-label') || n.localName).slice(0, 80),
      x: edit?.x || 0,
      y: edit?.y || 0,
      left: rect.left,
      top: rect.top,
      boxWidth:box.width,boxHeight:box.height,inline:edit?.inline??(n instanceof HTMLElement&&computed.display==='inline'),baseTranslate:edit?.baseTranslate??computed.translate,
      ...(edit?.layoutPeers ? {layoutPeers:edit.layoutPeers} : {}),
      ...(edit?.layer ? {layer:edit.layer} : {}),
      ...(edit?.width ? {width:edit.width} : {}),
      ...(edit?.height ? {height:edit.height} : {}),
      ...(edit?.fontSize ? {fontSize:edit.fontSize} : {}),
      isText,
      ...(node&&(plainText.trim()||prior?.node===node)?{plainText,originalText:prior?.node===node&&plainText===prior.after?prior.before:plainText}:{}),
      ...(edit?.textEdits?{textEdits:edit.textEdits}:{}),
      ...(edit?.textStyle ? {textStyle:edit.textStyle} : {}),
      textAppearance:{...(panorama?{panorama:true,imageSite:true}:n.matches('img,svg image')?{imageSite:true}:{}),...(icon?{svgIcon:true}:{}),...(node?.nodeType===2?{placeholder:true}:{}),...(n instanceof SVGElement?{svg:true}:{}),...(svgText?{svgText:true}:{}),textAlign:svgText?({middle:'center',end:'right'}[computed.textAnchor]||'start'):computed.textAlign,lineHeight:computed.lineHeight,letterSpacing:computed.letterSpacing,fontSize:parseFloat(computed.fontSize),fontFamily:computed.fontFamily,color:svgText&&CSS.supports('color',computed.fill)?computed.fill:computed.color,bold:parseInt(computed.fontWeight)>=600,italic:computed.fontStyle==='italic',underline:computed.textDecorationLine.includes('underline'),backgroundColor:computed.backgroundColor,borderColor:computed.borderTopColor,borderWidth:parseFloat(computed.borderTopWidth)||0,borderRadius:parseFloat(computed.borderTopLeftRadius)||0},
    };
  };
  type Resizable=HTMLElement|SVGImageElement|SVGTextElement;
  // CSS translate is in the parent SVG's user space. The pointer reports
  // viewport pixels, including any viewBox and enclosing group transforms.
  function localDelta(node:Element,x:number,y:number){
    if(node instanceof SVGGraphicsElement && node.parentElement instanceof SVGGraphicsElement){
      const m=node.parentElement.getScreenCTM()?.inverse();
      if(m && [m.a,m.b,m.c,m.d].every(Number.isFinite))return {x:m.a*x+m.c*y,y:m.b*x+m.d*y};
    }
    return {x,y};
  }
  let selectedNode: Resizable | null = null;
  let handles: HTMLDivElement | null = null;
  const selectedNodes=new Set<Element>();
  const selectionBoxes=new Map<Element,HTMLDivElement>();
  let handleFrame = 0, suppressClick = false;
  let resizing: {n:Resizable; px:number; py:number; rect:DOMRect; width:number; height:number; font:number; target:ReturnType<typeof targetFor>; previous:any; direction:string; moved:boolean} | null = null;
  const positionHandles = () => {
    handleFrame = 0;
    for(const [node,box] of selectionBoxes){
      if(!picking||!node.isConnected||!selectedNodes.has(node)){box.remove();selectionBoxes.delete(node);continue;}
      const r=node.getBoundingClientRect();Object.assign(box.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    }
    if (!handles) return;
    if (!picking || !selectedNode?.isConnected) {handles.style.display='none';return;}
    const r=selectedNode.getBoundingClientRect();
    // On small labels, the first click used to put both handles directly
    // under the pointer, swallowing the second half of the double click.
    handles.style.setProperty('--oci-gap-x',r.width<30?'9px':'0px');
    handles.style.setProperty('--oci-gap-y',r.height<30?'9px':'0px');
    handles.style.display=r.width&&r.height?'block':'none';
    handles.style.left=r.left+'px';handles.style.top=r.top+'px';
    handles.style.width=r.width+'px';handles.style.height=r.height+'px';
    handleFrame=requestAnimationFrame(positionHandles);
  };
  const selectForResize = (n:Element) => {
    selectedNode=(n instanceof HTMLElement && !['HTML','BODY'].includes(n.tagName)) || n instanceof SVGImageElement || n instanceof SVGTextElement ? n : null;
    if (!handles && selectedNode) {
      handles=document.createElement('div');handles.dataset.ociEditor='resize';
      handles.style.cssText='position:fixed;pointer-events:none;border:2px solid #2563eb;box-sizing:border-box;z-index:2147483647;margin:0;padding:0;';
      for(const [direction,x,y,cursor] of [['nw',0,0,'nwse'],['n',50,0,'ns'],['ne',100,0,'nesw'],['e',100,50,'ew'],['se',100,100,'nwse'],['s',50,100,'ns'],['sw',0,100,'nesw'],['w',0,50,'ew']]){
        const handle=document.createElement('button');handle.type='button';handle.dataset.ociResize=String(direction);
        handle.setAttribute('aria-label','调整大小 '+direction);handle.title='拖动调整大小；按住 Shift 保持比例';
        handle.style.cssText=`position:absolute;left:${x}%;top:${y}%;transform:translate(calc(-50% + ${Number(x)/50-1} * var(--oci-gap-x)),calc(-50% + ${Number(y)/50-1} * var(--oci-gap-y)));width:12px;height:12px;min-width:0;min-height:0;padding:0;margin:0;border:2px solid white;border-radius:2px;background:#2563eb;pointer-events:auto;cursor:${cursor}-resize;`;
        handles.append(handle);
      }
      document.documentElement.append(handles);
    }
    if(handleFrame)cancelAnimationFrame(handleFrame);
    positionHandles();
  };
  let gesture='';
  document.addEventListener('keydown',e=>{if(picking&&(e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();e.stopImmediatePropagation();parent.postMessage({kind:'oci-history',token:settings.token,redo:e.shiftKey||e.key.toLowerCase()==='y'},'*');}},true);
  let resizeSaveFrame=0, pendingResize:any=null;
  const notifyResize = (target:any) => {
    pendingResize=target;
    if(!resizeSaveFrame)resizeSaveFrame=requestAnimationFrame(()=>{
      resizeSaveFrame=0;
      parent.postMessage({kind:'oci-resize',gesture,page:settings.page,token:settings.token,keys:[],target:pendingResize},'*');
    });
  };
  const storeResize = (target:any) => {
    settings.deletedElements=(settings.deletedElements||[]).filter((p:any)=>p.selector!==target.selector);
    settings.deletedElements.push(target);updateDeleted();notifyResize(target);
  };
  let disabledTap:{node:Element;time:number;x:number;y:number}|undefined;
  const pickOwner=(node:Element)=>{
    // The panorama projects the hotspot box. Keep its clipping layer and hit area with the bitmap.
    const hotspot=node.closest('[data-pano-hotspot]');
    if(hotspot&&hotspot.querySelector('img')&&(node.localName==='img'||node===hotspot||node.parentElement===hotspot))return hotspot;
    const owner=node.closest('[data-oci-rich]')?.parentElement;
    if(owner)return owner;
    // A click inside or between the strokes, or on the padding of an
    // icon-only button, should always select the same illustration.
    const svg=node.closest('svg')??(node.childElementCount===1&&!node.textContent?.trim()?node.querySelector(':scope > svg'):null);
    return svg&&isIcon(svg)?svg:node;
  };
  let drag: {
    n: Element;
    px: number;
    py: number;
    target: ReturnType<typeof targetFor>;
    moved: boolean;
    group: {node:HTMLElement; target:ReturnType<typeof targetFor>}[];
    carried:string[];
  } | null = null;
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!picking || e.button !== 0) return;
      gesture=settings.page+'-'+Date.now()+'-'+Math.random();
      const n = pickOwner(e.target as Element);
      if(n.closest('[data-oci-resize]') && selectedNode){
        e.preventDefault();e.stopImmediatePropagation();
        const rect=selectedNode.getBoundingClientRect(), target=targetFor(selectedNode);
        resizing={n:selectedNode,px:e.clientX,py:e.clientY,rect,width:selectedNode instanceof HTMLElement?selectedNode.offsetWidth||rect.width:target.boxWidth,height:selectedNode instanceof HTMLElement?selectedNode.offsetHeight||rect.height:target.boxHeight,font:parseFloat(getComputedStyle(selectedNode).fontSize)||16,target,direction:(n.closest('[data-oci-resize]') as HTMLElement).dataset.ociResize||'se',previous:(settings.deletedElements||[]).find((p:any)=>p.selector===target.selector),moved:false};
        (n as HTMLElement).setPointerCapture?.(e.pointerId);return;
      }
      if(n.closest('[data-oci-editor]'))return;
      if (!selectorFor(n)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const groupNodes=selectedNodes.has(n)?Array.from(selectedNodes).filter(node=>node.isConnected):[n];
      const roots=groupNodes.filter(node=>!groupNodes.some(other=>other!==node&&other.contains(node)));
      const group=roots.map(node=>({node:node as HTMLElement,target:targetFor(node)}));
      drag = { n, group, carried:groupNodes.filter(node=>!roots.includes(node)).map(selectorFor), px: e.clientX, py: e.clientY, target: targetFor(n), moved: false };
      (n as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    true,
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if(resizing && picking){
        // A pointer release outside a nested frame may not reach its document.
        if(!(e.buttons & 1)){notifyResize(targetFor(resizing.n));resizing=null;return;}
        const d=resizing, dx=e.clientX-d.px,dy=e.clientY-d.py;
        e.preventDefault();e.stopImmediatePropagation();
        if(!d.moved && Math.hypot(dx,dy)<3)return;
        d.moved=true;
        const west=d.direction.includes('w'),east=d.direction.includes('e'),north=d.direction.includes('n'),south=d.direction.includes('s');
        let sx=Math.max(.02,1+(west?-dx:east?dx:0)/Math.max(1,d.rect.width));
        let sy=Math.max(.02,1+(north?-dy:south?dy:0)/Math.max(1,d.rect.height));
        if(e.shiftKey||d.n instanceof SVGTextElement){const scale=!(west||east)?sy:!(north||south)?sx:Math.abs(sx-1)>Math.abs(sy-1)?sx:sy;sx=sy=scale;}
        const width=Math.max(1,d.width*sx),height=Math.max(1,d.height*sy);
        if(d.n instanceof SVGImageElement||d.n instanceof SVGTextElement||d.n.hasAttribute('data-pano-hotspot')){
          const next={...d.target,...(!(d.n instanceof SVGTextElement)?{width,height}:{fontSize:Math.max(1,d.font*sy)})};
          // Measure the projected bounds, including panorama perspective or the SVG text anchor.
          storeResize(next);
          const after=d.n.getBoundingClientRect();
          const delta=localDelta(d.n,d.rect.left-after.left+(d.rect.width-after.width)*(west?1:east?0:.5),
            d.rect.top-after.top+(d.rect.height-after.height)*(north?1:south?0:.5));
          if(delta.x||delta.y)storeResize({...next,x:d.target.x+delta.x,y:d.target.y+delta.y});
          return;
        }
        storeResize({...d.target,width,height,x:d.target.x+(west?d.width-width:!(west||east)?(d.width-width)/2:0),y:d.target.y+(north?d.height-height:!(north||south)?(d.height-height)/2:0),...(d.n.tagName==='IMG'?{}:{fontSize:Math.max(1,d.font*sy)})});return;
      }
      if (!drag || !picking) return;
      const dx = e.clientX - drag.px,
        dy = e.clientY - drag.py;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      e.preventDefault();
      e.stopImmediatePropagation();
      const delta=localDelta(drag.n,dx,dy);
      for(const {node,target} of drag.group)node.style.setProperty(
        'translate',
        `${target.x + delta.x}px ${target.y + delta.y}px`,
        'important',
      );
    },
    true,
  );
  document.addEventListener(
    'pointerup',
    (e) => {
      if(resizing){
        const d=resizing;resizing=null;suppressClick=true;
        setTimeout(()=>{suppressClick=false;},0);
        e.preventDefault();e.stopImmediatePropagation();
        if(d.moved)parent.postMessage({kind:'oci-resize',gesture,page:settings.page,token:settings.token,keys:[],target:targetFor(d.n)},'*');
        return;
      }
      if (!drag) return;
      const d = drag;
      drag = null;
      // Disabled form controls receive pointer events but may never fire click.
      // Select directly, without enabling the control or dispatching a page event.
      if(!d.moved && picking && d.n.closest(':disabled')){
        e.preventDefault();e.stopImmediatePropagation();
        suppressClick=true;setTimeout(()=>{suppressClick=false;},0);
        const twice=disabledTap?.node===d.n && e.timeStamp-disabledTap.time<500 &&
          Math.hypot(e.clientX-disabledTap.x,e.clientY-disabledTap.y)<6 && !e.shiftKey;
        disabledTap=twice?undefined:{node:d.n,time:e.timeStamp,x:e.clientX,y:e.clientY};
        pickElement(d.n,e.shiftKey,twice);
        return;
      }
      if (!d.moved) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      suppressClick=true;setTimeout(()=>{suppressClick=false},0);
      for(const {node} of d.group)node.style.removeProperty('translate');
      const delta=localDelta(d.n,e.clientX-d.px,e.clientY-d.py);
      const target = {
        ...d.target,
        x: d.target.x + delta.x,
        y: d.target.y + delta.y,
      };
      settings.deletedElements = (settings.deletedElements || []).filter(
        (p: any) => p.selector !== target.selector,
      );
      settings.deletedElements.push(target);
      updateDeleted();
      parent.postMessage(
        { kind: 'oci-move', gesture, carried:d.carried, page: settings.page, token: settings.token, keys: [], target },
        '*',
      );
    },
    true,
  );
  document.addEventListener(
    'pointercancel',
    () => {
      if(resizing){const d=resizing;resizing=null;settings.deletedElements=(settings.deletedElements||[]).filter((p:any)=>p.selector!==d.target.selector);if(d.previous)settings.deletedElements.push(d.previous);updateDeleted();notifyResize(d.target);}
      if (drag) (drag.n as HTMLElement).style.removeProperty('translate');
      drag = null;
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      if (!picking) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const n = e.target as Element;
      if(suppressClick){suppressClick=false;return;}
      pickElement(n,e.shiftKey);
    },
    true,
  );

  document.addEventListener('dblclick',e=>{
    if(!picking || e.shiftKey || !(e.target instanceof Element))return;
    e.preventDefault();e.stopImmediatePropagation();
    let hit=pickOwner(e.target);
    if(hit instanceof HTMLElement && hit.children.length &&
        hit.matches('h1,h2,h3,h4,h5,h6,p,div,span,label,button,li,td,th,figcaption') &&
        !hit.closest('[data-oci-editor],[data-oci-rich]') &&
        (!textTarget(hit)||hit.querySelector(':scope > [data-oci-fragment]'))){
      const range=document.createRange();
      for(const [index,child] of Array.from(hit.childNodes).entries()){
        if(child.nodeType!==3||!child.textContent?.trim())continue;
        range.selectNodeContents(child);
        if(Array.from(range.getClientRects()).some(r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom)){
          hit=wrapFragment(child,index);
          break;
        }
      }
    }
    pickElement(hit,false,true);
  },true);
  function pickElement(n:Element,additive:boolean,edit=false,exact=false){
      if(!exact)n=pickOwner(n);
      if(n.closest('[data-oci-editor]'))return;
      if(!additive)selectedNodes.clear();
      if(additive&&selectedNodes.has(n))selectedNodes.delete(n);else selectedNodes.add(n);
      for(const node of selectedNodes)if(!selectionBoxes.has(node)){
        const box=document.createElement('div');box.dataset.ociEditor='selection';box.style.cssText='position:fixed;pointer-events:none;border:2px solid #2563eb;box-sizing:border-box;z-index:2147483646;';document.documentElement.append(box);selectionBoxes.set(node,box);
      }
      selectForResize(n);
      const media=n.hasAttribute('data-pano-hotspot')?n.querySelector('img')??n:n;
      const pinned=localImages.get(media);
      const marked = media.getAttribute('data-oci-part');
      const dynamicMatches=(settings.parts||[]).filter((p:any)=>p.kind==='text'&&p.script&&textRange(n.textContent||'',p.value));
      const keys = pinned?[pinned.key]:(marked?(settings.parts||[]).filter((p:any)=>p.marker===marked):dynamicMatches.length?dynamicMatches:(settings.parts || []))
        .filter(
          (p: any) =>
            (marked && p.marker === marked) ||
            (p.kind === 'text' && p.script && textRange(n.textContent||'',p.value)) ||
            (p.kind !== 'text' &&
              p.image &&
              ((media as HTMLImageElement).src === p.image || (n instanceof HTMLMediaElement && (n.currentSrc === p.image || (!n.currentSrc && n.querySelector('source')?.src===p.image))) ||
                (n.localName==='image' && (n.getAttribute('href')??n.getAttribute('xlink:href'))===p.image) ||
                getComputedStyle(n).backgroundImage.includes(p.image))),
        )
        .map((p: any) => p.key);
      (n as HTMLElement).animate?.(
        [{ outline: '3px solid #2563eb' }, { outline: '3px solid transparent' }],
        { duration: 800 },
      );
      const selector = selectorFor(n);
      parent.postMessage(
        {
          kind: 'oci-pick',
          edit:edit?(isIcon(n)?'image':n.localName==='video'?'video':media.matches('img,svg image')?'image':'text'):undefined,
          additive,
          page: settings.page,
          token: settings.token,
          keys,
          target: selector ? targetFor(n) : null,
        },
        '*',
      );
  }
  const apply = () => {
    for (const p of settings.edits) {
      const n = document.querySelector('[data-oci-part="' + p.marker + '"]');
      if (!n) continue;
      const direct=directText.get(n);
      if(direct && direct.node===textTarget(n) && direct.node.textContent===direct.after)continue;
      if (p.kind !== 'text') {
        if (p.value) {
          const attr=n.localName==='image'?(n.hasAttribute('href')?'href':'xlink:href'):'src';
          if(n.getAttribute(attr)!==p.value)n.setAttribute(attr, p.value);
          n.removeAttribute('srcset');
        }
      } else if (p.textNode !== undefined && n.childNodes[p.textNode]?.nodeType === 3) {
        if(n.childNodes[p.textNode].textContent!==p.value)n.childNodes[p.textNode].textContent=p.value;
      } else if (typeof p.value === 'string' && n.textContent !== p.value && !n.children.length)
        n.textContent = p.value;
    }
    applyDirectText();
    if (settings.override) {
      document.body.style.backgroundColor = settings.background;
      document.body.style.color = settings.color;
      document.body.style.fontSize = settings.fontSize + 'px';
    }
  };
  const start = () => {
    const syncFrames = () =>
      document.querySelectorAll('iframe').forEach((f) => {
        if (f.dataset.ociModeHook) return;
        f.dataset.ociModeHook = '1';
        f.setAttribute('sandbox', 'allow-scripts');
        f.addEventListener('load', () => {
          f.contentWindow?.postMessage({kind:'oci-pick-mode',token:settings.token,enabled:picking},'*');
          if(forwarded.size)f.contentWindow?.postMessage({kind:'oci-live-values',token:settings.token,patches:[...forwarded.values()]},'*');
        });
      });
    syncFrames();
    apply();
    markPickText(document.body);
    const observer = new MutationObserver((records) => {
      if (records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1))) {
        syncFrames();
        apply();
      }
      for(const r of records) {
        if(picking){
          if(r.type==='characterData')markPickText(r.target);
          else if(r.type==='childList')for(const n of r.addedNodes)markPickText(n);
        }
        if(r.type==='characterData'||r.type==='attributes')applyLive(r.target);
        else for(const n of r.addedNodes)applyLive(n);
      }
      applyDirectText();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData:true,attributes:true,attributeFilter:['src','poster','href','xlink:href'] });
  };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element).closest?.('a[href]');
      if (!a || a.getAttribute('href')!.startsWith('#')) return;
      e.preventDefault();
      e.stopPropagation();
      parent.postMessage(
        { kind: 'oci-nav', token: settings.token, url: a.getAttribute('href') },
        '*',
      );
    },
    true,
  );
  document.addEventListener('submit', (e) => e.preventDefault(), true);
}
export const importedRuntimeSource =
  '(' +
  importedPageRuntime.toString() +
  ')(' +
  applyImportedEdits.toString() +
  ',' +
  mapLiteralMediaURLs.toString() +
  ',' +
  queryTemplateDOM.toString() + ',' + editStyles.toString() + ',' + directTextEdits.toString() + ');';
