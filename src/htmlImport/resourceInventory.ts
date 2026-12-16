import type { Analysis, WebFile } from './source';
import { resourceType } from './resourceOptions';
import { queryTemplateDOM } from './templateDOM';
import type {Score} from './syntheticMusic';
import { rawAudioMime } from './scriptText';

const suffix:Record<string,string>={
 'image/jpeg':'jpg','image/svg+xml':'svg','image/x-icon':'ico','audio/mpeg':'mp3','audio/mp4':'m4a',
 'audio/x-wav':'wav','video/quicktime':'mov','font/ttf':'ttf','font/otf':'otf','application/font-woff':'woff',
 'application/x-font-ttf':'ttf','application/vnd.ms-fontobject':'eot','application/zip':'zip',
 'application/json':'json','application/pdf':'pdf','text/css':'css','application/wasm':'wasm',
 'text/javascript':'js.txt','application/javascript':'js.txt','text/html':'html.txt','text/plain':'txt',
 'text/vtt':'vtt','model/gltf-binary':'glb','model/gltf+json':'gltf'
};
function extension(mime:string,filename:string){
 if(Object.hasOwn(suffix,mime))return suffix[mime];
 const ext=mime.split('/')[1]||'';
 if(/^(png|apng|jpeg|jpg|webp|gif|avif|bmp|mp3|aac|wav|ogg|flac|mp4|webm|woff2?|m4a|av1|opus|tiff|ico|heic)$/.test(ext))return ext;
 return filename.match(/\.(glb|gltf|fbx|obj|stl|bin|vtt|srt|csv|pdf|woff2?|otf|ttf|zip|sb3|webm|mov|mp4|mp3|ogg|png|gif|jpg|webp|avif)$/i)?.[1]?.toLowerCase()||'bin';
}
export function safeBase(name:string){
 const base=name.replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/^\.+/,'').trim().slice(0,100).replace(/[. ]+$/,'');
 return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)?'_'+base:base||'素材';
}
export type Embedded = {score?:Score;name:string;kind:string;from:string;file:WebFile;aliases:string[]};
export function bytesFor(file:WebFile){
 if(file.text!==undefined)return new TextEncoder().encode(file.text);
 const src=file.src!;
 const comma=src.indexOf(',');
 if(comma<0||!/^data:/i.test(src))throw Error('资源数据不完整');
 const value=src.slice(comma+1);
 if(/;base64$/i.test(src.slice(0,comma))){
   const clean=value.replace(/\s+/g,'');
   const out=new Uint8Array(Math.floor((clean.length-(clean.endsWith('==')?2:clean.endsWith('=')?1:0))*3/4));
   for(let pos=0;pos<clean.length;pos+=65536){
     const chunk=atob(clean.slice(pos,pos+65536));
     for(let j=0;j<chunk.length;j++)out[pos*3/4+j]=chunk.charCodeAt(j);
   }
   return out;
 }
 // Percent-encoded binary data need not be valid UTF-8.
 const raw=new TextEncoder().encode(value);
 let end=0;
 for(let i=0;i<raw.length;i++){
   if(raw[i]===37&&i+2<raw.length){
     const hex=String.fromCharCode(raw[i+1],raw[i+2]);
     if(/^[0-9a-f]{2}$/i.test(hex)){raw[end++]=parseInt(hex,16);i+=2;continue;}
   }
   raw[end++]=raw[i];
 }
 return raw.subarray(0,end);
}

export function inventory(analysis:Analysis,values:Record<string,string>,assets:Record<string,string>,edits:unknown[],collections:Record<string,unknown>){
 const files=analysis.source.files;
 const rows=new Map<string,Embedded>(),names=new Set<string>();
 function add(file:WebFile|undefined,label:string,from:string){
   if(!file||file.external)return;
   const key=file.src??file.text;
   if(!key||file.src&&!/^data:/i.test(file.src))return;
   const previous=rows.get(key);
   if(previous){
     if(label&&!previous.aliases.includes(label))previous.aliases.push(label);
     return;
   }
   const mime=file.mime.toLowerCase(),ext=extension(mime,label);
   const kind=mime.startsWith('audio/')?'音频':ext==='json'?'数据':/^(woff2?|ttf|otf|eot)$/.test(ext)?'字体':resourceType('file.'+ext,undefined,file);
   const base=safeBase(label.replace(/\.[a-z0-9]{1,7}$/i,'')||kind);
   let name=base+'.'+ext;
   for(let i=2;names.has(name.toLowerCase());i++)name=base+'-'+i+'.'+ext;
   names.add(name.toLowerCase());
   rows.set(key,{name,kind,from,file,aliases:label?[label]:[]});
 }
 function url(src:string|undefined,label:string,from:string){
   if(!src)return;
   const m=/^data:([\w.+-]+\/[\w.+-]+)(?:;[^,]*)?,/i.exec(src);
   if(m)add({mime:m[1].toLowerCase(),src},label,from);
 }
 function scanBank(text:string,from:string){
   // The inventory also covers JSON files and items past the editor's field limit.
   try{
     const stack:unknown[]=[JSON.parse(text)];
     while(stack.length){
       const item=stack.pop();
       if(item&&typeof item==='object')for(const [k,v] of Object.entries(item)){
         if(typeof v==='string'){
           const mime=rawAudioMime(v);
           if(mime)url('data:'+mime+';base64,'+v,k,from);
           else if(v.startsWith('data:'))url(v,k,from);
         }else if(v&&typeof v==='object')stack.push(v);
       }
     }
   }catch{/* Still offer the original text. */}
 }
 function scan(text:string,from:string){
   for(const m of text.matchAll(/data:[\w.+-]+\/[\w.+-]+(?:;[\w.+-]+=[\w.+-]+)*;base64,[A-Za-z0-9+/]+={0,2}/gi))url(m[0],'',from);
   for(const m of text.matchAll(/data:[\w.+-]+\/[\w.+-]+(?:;charset=[\w-]+)?,[^'"\s)<>]+/gi))url(m[0],'',from);
 }
 function nested(value:unknown,from:string){
   if(typeof value==='string'){if(value.startsWith('data:'))url(value,'修改后素材',from);}
   else if(value&&typeof value==='object')for(const item of Object.values(value))nested(item,from);
 }
 // Keep originals and active replacements, never abandoned undo assets.
 for(const p of analysis.parts){
   if(p.kind==='text')continue;
   const path=p.resource||'';
   const label=p.script?.rawMime?p.script.path!:path&&!/\.oci-|__oci_|oci-resources\.invalid/.test(path)?
    path.split(/[?#]/)[0].split('/').pop()!:p.label.replace(/^(音频|视频|图片) · /,'');
   if(path)add(files[path],label,p.page);
   if(p.script?.score){
     const {pauseAt,...music}=p.script.score;
     const key='score:'+JSON.stringify(music);
     if(!rows.has(key)){
       const base=safeBase(p.label);
       let name=base+'.wav';
       for(let i=2;names.has(name.toLowerCase());i++)name=base+'-'+i+'.wav';
       names.add(name.toLowerCase());
       rows.set(key,{name,kind:'音频',from:p.page,aliases:['合成背景音乐','BGM'],file:{mime:'audio/wav'},score:p.script.score});
     }
   }
   url(assets[values[p.key]],label+'-替换后','当前修改 · '+p.page);
 }
 const restore=(s:string)=>s.replace(/https:\/\/oci-resources\.invalid\/embedded-\d+\.\w+/g,k=>files[k]?.src||k);
 for(const [path,f] of Object.entries(files)){
   if(f.external)continue;
   const fileName=path.split(/[?#]/)[0].split('/').pop()||'';
   if(f.mime!=='text/html'){
     // Unknown neighbours in an imported folder (such as .env) are not attachments.
     if(f.mime!=='application/octet-stream'||extension(f.mime,fileName)!=='bin'||path.startsWith('https://oci-resources.invalid/'))
       add(f.text?.includes('https://oci-resources.invalid/')?{...f,text:restore(f.text)}:f,fileName,path);
   }
   if(!f.text)continue;
   if(f.mime==='application/json')scanBank(f.text,path);
   if(f.mime!=='text/html'){scan(f.text,path);continue;}
   const doc=new DOMParser().parseFromString(f.text,'text/html');
   for(const n of queryTemplateDOM(doc,'img[src],audio[src],video[src],source[src],image,[poster],script:not([src]),style,svg')){
     const tag=n.localName;
     const title=n.id||n.getAttribute('alt')||n.getAttribute('aria-label')||'';
     if(tag==='script'||tag==='style'){
       const json=/json/i.test(n.getAttribute('type')||'');
       const text=restore(n.textContent||'');
       if(!text.trim())continue;
       if(json)scanBank(text,path);
       add({text,mime:tag==='style'?'text/css':json?'application/json':'text/javascript'},title,path);
     }else if(tag==='svg'&&!n.parentElement?.closest('svg')){
       const copy=n.cloneNode(true) as Element;
       for(const el of [copy,...copy.querySelectorAll('[data-oci-part]')])el.removeAttribute('data-oci-part');
       add({mime:'image/svg+xml',text:restore(new XMLSerializer().serializeToString(copy))},title||'矢量图',path);
     }else{
       for(const attr of ['src','href','xlink:href','poster'])url(n.getAttribute(attr)||'',title,path);
     }
   }
   scan(f.text,path);
 }
 nested(edits,'元素修改');nested(collections,'题库修改');
 return [...rows.values()];
}
