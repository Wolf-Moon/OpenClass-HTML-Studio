import JSZip from 'jszip';
import {stageOptions,type StageSource} from './stageOptions';
import { inspectArchive, readEntry } from './packageArchive';
import { dataURL, LIMITS, sha256, safeAssetPath, assertJson } from '../projectValidation';
import { literalDocuments } from './scriptText';

const decoder = new TextDecoder('utf-8', {fatal:true});
const encoder = new TextEncoder();
const fullHTML = /^\s*(?:<!doctype\s+html\b|<html[\s>])/i;
type Part = { id:string; label:string; html:string; asset?:string; file?:string; keys?:string[] };
type Asset = {id?:string; path:string; mimeType:string; size?:number; byteLength?:number; sha256:string};
export type CoursePackage = Awaited<ReturnType<typeof openCoursePackage>>;

export function parseHTML(html:string){return new DOMParser().parseFromString(html,'text/html');}
export function serialize(doc:Document){
  const serializer = new XMLSerializer();
  return Array.from(doc.childNodes,n=>n===doc.documentElement?doc.documentElement.outerHTML:serializer.serializeToString(n)).join('');
}
export function embeddedPages(html:string){
  const doc=parseHTML(html);
  const out:{html:string; replace:(value:string)=>string}[]=[];
  for(const frame of doc.querySelectorAll('iframe[srcdoc]')){
    out.push({html:frame.getAttribute('srcdoc')!,replace(value){frame.setAttribute('srcdoc',value);return serialize(doc);}});
  }
  for(const script of doc.querySelectorAll('script:not([src])')){
    if(script.matches('[data-openclass-stages],[data-openclass-stage-player],[data-openclass-visual-text]'))continue;
    const source=script.textContent||'';
    if(/^text\/(?:html|template)$/i.test(script.getAttribute('type')||'')){
      out.push({html:source,replace(value){
        if(/<\/script[\s>]/i.test(value))throw Error('此模板位于脚本标签内，内容不能包含结束脚本标签。');
        script.textContent=value;return serialize(doc);
      }});
      continue;
    }
    for(const item of literalDocuments(source)){
      out.push({html:item.html,replace(value){
        const literal=JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
        script.textContent=source.slice(0,item.start)+literal+source.slice(item.end);
        return serialize(doc);
      }});
    }
  }
  return out;
}
export function pageTitle(html:string){
  const doc=parseHTML(html);
  return (doc.title||doc.querySelector('h1,h2')?.textContent||'').trim().slice(0,80);
}
function walk(value:unknown,visit:(value:string,keys:string[])=>void,keys:string[]=[]){
  if(typeof value==='string'){visit(value,keys);return;}
  if(value && typeof value==='object'){
    for(const [key,item] of Object.entries(value))walk(item,visit,[...keys,key]);
  }
}
function assetRows(manifest:any,component:boolean):[string,Asset][]{
  return component?manifest.assets.map((a:Asset)=>[a.id,a]):Object.entries(manifest.assets);
}
export async function openCoursePackage(file:File){
  if(file.size>LIMITS.archive)throw Error('文件超过 OpenClass 工程大小上限。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const component=/\.occomp$/i.test(file.name);
  const entries=inspectArchive(bytes,component?'component':'project');
  const zip=await JSZip.loadAsync(bytes,{createFolders:false});
  async function read(path:string){
    const entry=entries.get(path);
    if(!entry)throw Error('缺少文件 '+path);
    return readEntry(zip,path,entry);
  }
  const manifest=JSON.parse(decoder.decode(await read('manifest.json')));
  assertJson(manifest);
  if(component?manifest.packageFormatVersion!=='1.0.0'||manifest.entry!=='definition.json'||!Array.isArray(manifest.assets):manifest.format!=='OpenClass Studio'||!manifest.assets)throw Error('文件与 OpenClass 清单格式不一致。');
  const fileName=component?'definition.json':'slides.json';
  const content=JSON.parse(decoder.decode(await read(fileName)));
  assertJson(content);
  const files:Record<string,any>={'manifest.json':manifest,[fileName]:content};
  const parts:Part[]=[];
  const rows=assetRows(manifest,component);
  const uses=new Map<string,Set<string>>();
  for(const [id,a] of rows)if(/^text\/html(?:;|$)/i.test(a.mimeType))uses.set(id,new Set());
  const mark=(object:unknown,label:string)=>walk(object,value=>uses.get(value)?.add(label));
  if(!component){
    for(const [i,slide] of content.entries()){
      for(const el of slide.elements||[]){
        const label='第 '+(i+1)+' 页 · '+(el.name||slide.name);
        mark(el.props,label);
        const def=manifest.componentDefinitions?.[el.props?.component?.definitionId];
        if(def)mark(def,label);
      }
    }
  }
  for(const [asset,a] of rows){
    if(!uses.has(asset))continue;
    safeAssetPath(a.path);
    const data=await read(a.path);
    if(data.length!==(component?a.size:a.byteLength)||await sha256(data)!==a.sha256)throw Error('网页资源校验失败：'+asset);
    const html=decoder.decode(data);
    const label=[...uses.get(asset)!].join('、')||pageTitle(html)||manifest.name||asset;
    parts.push({id:'asset:'+asset,asset,html,label});
  }
  for(const [path,value] of Object.entries(files)){
    walk(value,(html,keys)=>{
      const keyed=/^(?:html|studentHtml|teacherHtml|srcdoc)$/i.test(keys.at(-1)||'');
      if(!fullHTML.test(html)&&!(keyed&&/^\s*<[a-z]/i.test(html)))return;
      parts.push({id:JSON.stringify([path,...keys]),html,file:path,keys,label:pageTitle(html)||keys.slice(-2).join(' / ')});
    });
  }
  if(!parts.length)throw Error('文件中没有内置 HTML 页面。仅引用网址的网页和纯原生组件没有可编辑的网页源码。');
  const declarationMismatch=component&&JSON.stringify(manifest.requiredCapabilities??[])!==JSON.stringify(content.requiredCapabilities??[]);
  function previewContext(part:Part){
    const definitions=component?[content]:Object.values(manifest.componentDefinitions??{});
    const sources:StageSource[]=[];
    function add(def:any,el?:any,label='组件预览'){
      const fields=def?.parameters??[];
      const parameters={...Object.fromEntries(fields.map((p:any)=>[p.key,p.default])),...el?.props?.component?.overrides};
      sources.push({id:el?.id??'preview-instance',fields,parameters,label});
    }
    const owns=(obj:unknown)=>{let found=false;walk(obj,v=>{if(v===part.asset||v===part.html)found=true;});return found;};
    if(!component){
      for(const [i,slide] of content.entries()){
        for(const [j,el] of (slide.elements??[]).entries()){
          const def=manifest.componentDefinitions?.[el.props?.component?.definitionId];
          if(owns(el.props)||owns(def))add(def,el,'第 '+(i+1)+' 页 · '+(el.name||def?.name||slide.name)+'（对象 '+(j+1)+'）');
        }
      }
    }
    if(!sources.length)add(component?content:definitions.find(owns));
    return stageOptions(sources,component);
  }
  function previewAssets(parameters:Record<string,unknown>){
    const ids=new Set<string>();walk(parameters,v=>ids.add(v));
    let cached:Promise<Record<string,string>>|undefined;
    const assets=()=>cached??=(async()=>{
      const out:Record<string,string>=Object.create(null);
      for(const [id,a] of rows)if(ids.has(id)&&/^(image|video|audio)\//.test(a.mimeType)){
        safeAssetPath(a.path);const data=await read(a.path);
        if(await sha256(data)!==a.sha256)throw Error('组件素材校验失败：'+id);
        out[id]=dataURL(data,a.mimeType);
      }
      return out;
    })();
    return assets;
  }
  return {file,component,bytes,files,parts,declarationMismatch,previewContext,previewAssets};
}

export async function saveCoursePackage(pkg:CoursePackage,drafts:Record<string,string>,alignCapabilities=false){
  const changed=pkg.parts.filter(p=>Object.hasOwn(drafts,p.id)&&drafts[p.id]!==p.html);
  const align=pkg.declarationMismatch&&alignCapabilities;
  if(!changed.length&&!align)return pkg.bytes;
  const zip=await JSZip.loadAsync(pkg.bytes,{createFolders:false});
  const files=structuredClone(pkg.files),manifest=files['manifest.json'];
  const dirty=new Set<string>(),oldPaths=new Set<string>();
  const assets=new Map(assetRows(manifest,pkg.component));
  if(align){
    manifest.requiredCapabilities=files['definition.json'].requiredCapabilities??[];
    dirty.add('manifest.json');
  }
  for(const p of changed){
    const html=drafts[p.id];
    if(p.asset){
      const a=assets.get(p.asset)!,bytes=encoder.encode(html),hash=await sha256(bytes);
      if(pkg.component){oldPaths.add(a.path);a.path='assets/'+hash+'.bin';a.size=bytes.length;}
      else a.byteLength=bytes.length;
      a.sha256=hash;
      zip.file(a.path,bytes,{createFolders:false,compression:'STORE'});
      dirty.add('manifest.json');
    }else{
      const keys=p.keys!,parent=keys.slice(0,-1).reduce((v,k)=>v[k],files[p.file!]);
      parent[keys[keys.length-1]]=html;
      dirty.add(p.file!);
    }
  }
  const used=new Set(Array.from(assets.values(),a=>a.path));
  for(const path of oldPaths)if(!used.has(path))zip.remove(path);
  for(const path of dirty)zip.file(path,JSON.stringify(files[path]),{createFolders:false,compression:'STORE'});
  const out=await zip.generateAsync({type:'uint8array'});
  inspectArchive(out,pkg.component?'component':'project');
  return out;
}
