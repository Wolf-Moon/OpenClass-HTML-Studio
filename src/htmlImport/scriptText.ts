/** Extract literal data without executing source. Expressions remain untouched. */
export type ScriptTextField = { start:number; end:number; value:string; label:string; path?:string; valueType?:'number'|'boolean' };
export type LiteralData = string|number|boolean|null|LiteralData[]|{[key:string]:LiteralData};
export type ScriptCollection = {name:string;start:number;end:number;value:LiteralData[]|{[key:string]:LiteralData}};
type Token={start:number;end:number;raw:string;value?:string|number|boolean;literal?:boolean;dynamic?:boolean};
const labels:Record<string,string>={name:'名称',desc:'说明',description:'说明',originalText:'原文',text:'文字',summary:'线索标题',quote:'引文',analysis:'分析',label:'标签',title:'标题',behavior:'行为',stem:'题干',question:'题目',prompt:'题目',o:'选项',options:'选项',choices:'选项',e:'解析',explanation:'解析',answer:'答案',a:'正确答案索引（从0开始）',correctIndex:'正确答案索引（从0开始）',feedback:'反馈',message:'提示',content:'内容'};
function decode(raw:string){
  if(raw[0]==='"')try{return JSON.parse(raw) as string;}catch{/* JS strings also accept hexadecimal escapes. */}
  return raw.slice(1,-1).replace(/\\(u\{[0-9a-f]+\}|u[0-9a-f]{4}|x[0-9a-f]{2}|\r?\n|[^])/gi,(_,e:string)=>{
    if(e.startsWith('u{'))return String.fromCodePoint(parseInt(e.slice(2,-1),16));
    if(e[0]==='u'||e[0]==='x')return String.fromCharCode(parseInt(e.slice(1),16));
    if(e==='\n'||e==='\r\n')return '';
    return ({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v','0':'\0'} as Record<string,string>)[e]??e;
  });
}
function tokens(s:string){
  const out:Token[]=[];
  for(let i=0;i<s.length;){
    if(/\s/.test(s[i])){i++;continue}
    if(s.startsWith('//',i)){const end=s.indexOf('\n',i+2);i=end<0?s.length:end+1;continue}
    if(s.startsWith('/*',i)){const end=s.indexOf('*/',i+2);i=end<0?s.length:end+2;continue}
    const start=i,c=s[i];
    if(c==='"'||c==="'"||c==='`'){
      i++;let dynamic=false;
      while(i<s.length){if(s[i]==='\\'){i+=2;continue}if(c==='`'&&s.startsWith('${',i))dynamic=true;if(s[i++]===c)break}
      const raw=s.slice(start,i);let value:string|undefined;
      if(!dynamic&&raw.at(-1)===c)try{value=decode(raw)}catch{}
      out.push({start,end:i,raw,value,literal:value!==undefined,dynamic});continue;
    }
    // Ignore regular expression contents, including quote-like characters.
    if(c==='/'&&(!out.length||/[=(:,!\[;{?]$/.test(out.at(-1)!.raw)||out.at(-1)!.raw==='return')){
      i++;let bracket=false;while(i<s.length){if(s[i]==='\\'){i+=2;continue}if(s[i]==='[')bracket=true;if(s[i]===']')bracket=false;if(s[i++]==='/'&&!bracket)break}while(/[a-z]/i.test(s[i]||'')&&i<s.length)i++;out.push({start,end:i,raw:s.slice(start,i)});continue;
    }
    const m=/^(?:[A-Za-z_$][\w$]*|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(s.slice(i));
    if(m){i+=m[0].length;const raw=m[0];out.push({start,end:i,raw,...(/^\d/.test(raw)?{literal:true,value:Number(raw)}:raw==='true'||raw==='false'?{literal:true,value:raw==='true'}:{})});continue}
    out.push({start,end:++i,raw:c});
  }
  return out;
}
export function literalDocuments(source:string){
  if(!/(?:doctype|html|srcdoc)/i.test(source))return [];
  const parsed=tokens(source);
  return parsed.flatMap((t,i)=>{
    if(typeof t.value!=='string')return [];
    const property=parsed[i-2]?.value??parsed[i-2]?.raw;
    const viewField=typeof property==='string'&&/^(html|studentHtml|teacherHtml|srcdoc)$/i.test(property)&&[':', '='].includes(parsed[i-1]?.raw);
    const page=/^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(t.value);
    return page||(viewField&&/^\s*<[a-z]/i.test(t.value))?[{start:t.start,end:t.end,html:t.value}]:[];
  });
}
export function scriptTextFields(source:string):ScriptTextField[]{
  const ts=tokens(source),found=new Map<number,ScriptTextField>();
  const add=(t:Token,path:string,key:string)=>{
    if(!t.literal)return;
    if(['id','key','type','kp','className','selector','url','src','endpoint','token','password','apiKey'].includes(key))return;
    if(typeof t.value==='string'){
      if(!t.value.trim()||t.value.length>10000||/<(?:html|body|div|span|script|!doctype)\b/i.test(t.value)||/^__OCI_EMBEDDED__/.test(t.value))return;
      if(!/[\u3400-\u9fff]/.test(t.value)&&!labels[key])return;
    }else if(!['a','answer','correctIndex','questionCount','drawCount','quizSize','duration','count','limit'].includes(key))return;
    const value=String(t.value);
    found.set(t.start,{start:t.start,end:t.end,value,path,label:((labels[key]||key)+' · '+path+' · '+value.slice(0,45)).slice(0,110),...(typeof t.value==='number'?{valueType:'number' as const}:typeof t.value==='boolean'?{valueType:'boolean' as const}:{})});
  };
  // Literal object/array trees in declarations: retain field paths and array indexes.
  const parse=(at:number,path:string,key:string,depth:number,pending:[Token,string,string][]):number=>{
    if(depth>18||pending.length>5000)return -1;
    const t=ts[at];if(!t)return -1;
    if(t.literal){pending.push([t,path,key]);return at+1}
    if(t.raw==='['){let i=at+1,n=0;while(ts[i]&&ts[i].raw!==']'){const next=parse(i,path+'['+n+++']',key,depth+1,pending);if(next<0)return -1;i=next;if(ts[i]?.raw===',')i++;else if(ts[i]?.raw!==']')return -1}return ts[i]?i+1:-1}
    if(t.raw==='{'){let i=at+1;while(ts[i]&&ts[i].raw!=='}'){const k=String(ts[i].value??ts[i].raw);if(ts[i+1]?.raw!==':')return -1;const next=parse(i+2,path+'.'+k,k,depth+1,pending);if(next<0)return -1;i=next;if(ts[i]?.raw===',')i++;else if(ts[i]?.raw!=='}')return -1}return ts[i]?i+1:-1}
    return -1;
  };
  for(let i=0;i<ts.length;i++){
    if(['const','let','var'].includes(ts[i].raw)&&ts[i+2]?.raw==='='){
      const pending:[Token,string,string][]=[];const key=ts[i+1].raw;
      if(parse(i+3,key,key,0,pending)>0)for(const [t,path,k]of pending)add(t,path,k);
    }
    // Also support literal fields in mixed objects (with computed members/functions).
    const key=String(ts[i].value??ts[i].raw);
    if(labels[key]&&ts[i+1]?.raw===':'){
      const pending:[Token,string,string][]=[];
      if(parse(i+2,key,key,0,pending)>0)for(const [t,path,k]of pending)if(!found.has(t.start))add(t,path,k);
    }
    if(['textContent','innerText','message'].includes(key)&&ts[i+1]?.raw==='='&&ts[i+2]?.literal)add(ts[i+2],key,key==='message'?key:'text');
  }
  return [...found.values()].sort((a,b)=>a.start-b.start);
}

/** Parse only literal data, never evaluate imported code, functions, spreads or getters. */
export function scriptCollections(source:string):ScriptCollection[]{
 const ts=tokens(source),result:ScriptCollection[]=[];
 let count=0;
 const parse=(i:number,depth:number):{value:LiteralData;next:number}|null=>{
  if(depth>16||++count>10000)return null;
  const t=ts[i];if(!t)return null;
  if(t.literal){if(typeof t.value==='string'&&(t.value.length>10000||/^data:|__OCI_EMBEDDED__|<(?:!doctype|html|script)\b/i.test(t.value)))return null;return {value:t.value!,next:i+1};}
  if(t.raw==='null')return {value:null,next:i+1};
  if(t.raw==='-'&&typeof ts[i+1]?.value==='number')return {value:-Number(ts[i+1].value),next:i+2};
  if(t.raw==='['){const value:LiteralData[]=[];let j=i+1;while(ts[j]&&ts[j].raw!==']'){const p=parse(j,depth+1);if(!p)return null;value.push(p.value);j=p.next;if(ts[j]?.raw===',')j++;else if(ts[j]?.raw!==']')return null;}return ts[j]?{value,next:j+1}:null;}
  if(t.raw==='{'){const value:Record<string,LiteralData>=Object.create(null);let j=i+1;while(ts[j]&&ts[j].raw!=='}'){const key=String(ts[j].value??ts[j].raw);if(!/^(?:[A-Za-z_$][\w$]*|\d+)$/.test(ts[j].raw)&&typeof ts[j].value!=='string')return null;if(['__proto__','prototype','constructor'].includes(key)||Object.hasOwn(value,key)||ts[j+1]?.raw!==':')return null;const p=parse(j+2,depth+1);if(!p)return null;value[key]=p.value;j=p.next;if(ts[j]?.raw===',')j++;else if(ts[j]?.raw!=='}')return null;}return ts[j]?{value,next:j+1}:null;}
  return null;
 };
 for(let i=0;i<ts.length-3;i++){
  if(!['const','let','var'].includes(ts[i].raw))continue;
  let j=i+1;
  while(ts[j+1]?.raw==='='&&['[','{'].includes(ts[j+2]?.raw)){
   count=0;const p=parse(j+2,0);if(!p)break;
   const next=ts[p.next],end=ts[p.next-1].end;
   const asi=next&&/[\r\n]/.test(source.slice(end,next.start))&&/^[A-Za-z_$]/.test(next.raw)&&!['in','instanceof'].includes(next.raw);
   if(![';',',',undefined].includes(next?.raw)&&!asi)break;
   if(typeof p.value==='object'&&p.value!==null&&Object.keys(p.value).length)result.push({name:ts[j].raw,start:ts[j+2].start,end,value:p.value});
   i=p.next-1;if(next?.raw!==',')break;j=p.next+1;
  }
 }
 return result;
}

/** Complete image literals and base64 arrays/dictionaries read via prefix + media[key]. */
export function scriptImageFields(source:string){
 const ts=tokens(source),prefixes=new Map<string,string>();
 for(let i=0;i<ts.length-3;i++){
  const prefix=ts[i].value;
  if(typeof prefix!=='string'||!/^data:(?:image\/(png|jpeg|webp|gif)|video\/(mp4|webm)|audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|aac|flac));base64,$/i.test(prefix)||ts[i+1].raw!=='+')continue;
  if(ts[i+3].raw==='[')prefixes.set(ts[i+2].raw,prefix);
  // Reopened component pages may already contain the player's mixed URL/base64 lookup.
  else if(ts[i+2].raw==='v'&&ts[i+3].raw===')'&&ts[i+4]?.raw==='('&&ts[i+6]?.raw==='['&&
          source.slice(Math.max(0,ts[i].start-60),ts[i].start).endsWith('((v)=>/^(data:|blob:|oci-media:)/.test(v)?v:'))
    prefixes.set(ts[i+5].raw,prefix);
 }
 const fields:{start:number;end:number;src:string;prefix:string;path:string;label:string;splitPrefix?:boolean}[]=[];
 // A full data URL is already self-contained. Keep each literal's own offsets
 // so changing one slide of a gallery doesn't fix the <img> to a single src.
 let arrayName='',arrayIndex=0;
 for(let i=0;i<ts.length;i++){
  const t=ts[i];
  if(t.raw==='['&&ts[i-1]?.raw==='='){arrayName=ts[i-2]?.raw||'';arrayIndex=0;continue;}
  if(t.raw===']')arrayName='';
  if(t.raw===','&&arrayName)arrayIndex++;
  if(typeof t.value!=='string'||ts[i+1]?.raw===':'||ts[i-1]?.raw==='+'||
     (ts[i-1]?.raw==='['&&/[\w\]\)]$/.test(ts[i-2]?.raw||'')))continue;
  const header=/^data:image\/(?:png|jpe?g|webp|gif|avif|svg\+xml);base64,/i.exec(t.value)?.[0];
  if(!header)continue;
  let src=t.value,j=i;
  while(ts[j+1]?.raw==='+'&&typeof ts[j+2]?.value==='string'){src+=ts[j+2].value;j+=2;}
  if(ts[j+1]?.raw==='+'||!/^[A-Za-z0-9+/]+={0,2}$/.test(src.slice(header.length)))continue;
  const path=arrayName?arrayName+'['+arrayIndex+']':ts[i-1]?.raw==='='||ts[i-1]?.raw===':'?String(ts[i-2]?.value??ts[i-2]?.raw):'image@'+t.start;
  fields.push({start:t.start,end:ts[j].end,src,prefix:header,path,label:path+'（脚本图片）'});
  i=j;
 }
 for(let i=0;i<ts.length-3;i++){
  const prefix=prefixes.get(ts[i].raw);if(!prefix||ts[i+1]?.raw!=='='||!['{','['].includes(ts[i+2]?.raw))continue;
  const name=ts[i].raw;let j=i+3;
  const array=ts[i+2].raw==='[';
  let index=0;
  while(ts[j]&&ts[j].raw!==(array?']':'}')){
   const key=array?String(index++):String(ts[j].value??ts[j].raw),v=ts[array?j:j+2];
   if((!array&&ts[j+1]?.raw!==':')||typeof v?.value!=='string'||![',','}',']'].includes(ts[array?j+1:j+3]?.raw))break;
   if(v.value.length>32&&/^[A-Za-z0-9+/]+={0,2}$/.test(v.value)){
    const item=array?-1:ts.findIndex((t,k)=>t.raw==='f'&&ts[k+1]?.raw===':'&&ts[k+2]?.value===key);
    let label=array?name+'['+key+']':key;
    if(item>=0)for(let k=item+3;k<Math.min(item+12,ts.length);k++)if(ts[k].raw==='name'&&typeof ts[k+2]?.value==='string'){label=String(ts[k+2].value);break}
    fields.push({start:v.start,end:v.end,src:prefix+v.value,prefix,splitPrefix:true,path:array?label:name+'['+JSON.stringify(key)+']',label:label+'（脚本图片）'});
   }
   j+=array?1:3;if(ts[j]?.raw===',')j++;else break;
  }
 }
 return fields;
}

/** Complete static video literals, including relative paths and data URLs. Never evaluate scripts. */
export function scriptVideoFields(source:string) {
 const ts=tokens(source);
 const result:{start:number;end:number;src:string;path:string}[]=[];
 for(let i=0;i<ts.length;i++){
  const t=ts[i];
  if(typeof t.value!=='string'||ts[i-1]?.raw==='+'||ts[i+1]?.raw===':'|| (ts[i-1]?.raw==='['&&/[\w\]\)]$/.test(ts[i-2]?.raw||'')))continue;
  let value=t.value,j=i;
  while(ts[j+1]?.raw==='+'&&typeof ts[j+2]?.value==='string'){value+=ts[j+2].value;j+=2;}
  if(ts[j+1]?.raw==='+')continue;
  if(/^data:video\/(mp4|webm);base64,[A-Za-z0-9+/]+=*$/i.test(value) ||
     (!/[\r\n<>]/.test(value)&&value.length<2048&&/\.(mp4|webm)(?:[?#].*)?$/i.test(value)))
   result.push({start:t.start,end:ts[j].end,src:value,path:'video@'+t.start});
  i=j;
 }
 return result;
}

// JSON audio banks often store only the bytes consumed by atob(). A long
// string alone isn't evidence of audio. Check the codec signature too.
export function rawAudioMime(value:string){
  if(value.length<64||value.length%4||!/^(?:SUQz|\/[+/]|UklG|T2dn|Zkxh)/.test(value)||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value))return;
  const h=atob(value.slice(0,64));
  if(h.startsWith('RIFF')&&h.slice(8,12)==='WAVE')return 'audio/wav';
  if(h.startsWith('fLaC'))return 'audio/flac';
  if(h.startsWith('OggS')&&/OpusHead|vorbis/.test(h))return 'audio/ogg';
  if(h.startsWith('ID3'))return 'audio/mpeg';
  const b=h.charCodeAt(1),c=h.charCodeAt(2);
  if(h.charCodeAt(0)===255 && [0xfa,0xf2,0xe2].includes(b&254) && (c>>4)>0 && (c>>4)<15 && (c&12)!==12)return 'audio/mpeg';
}
/** Literal audio sources only; never execute the imported script. */
export function scriptAudioFields(source:string,json=false) {
 const ts=tokens(source);
 const result:{start:number;end:number;src:string;path:string;rawMime?:string}[]=[];
 for(let i=0;i<ts.length;i++){
  const t=ts[i];
  if(typeof t.value!=='string'||ts[i-1]?.raw==='+'||ts[i+1]?.raw===':'|| (ts[i-1]?.raw==='['&&/[\w\]\)]$/.test(ts[i-2]?.raw||'')))continue;
  let value=t.value,end=t.end,j=i;
  while(ts[j+1]?.raw==='+'&&typeof ts[j+2]?.value==='string'){value+=ts[j+2].value;end=ts[j+2].end;j+=2;}
  if(ts[j+1]?.raw==='+')continue; // Do not replace a fragment of a dynamic expression.
  const constructor=ts[i-1]?.raw==='('&&ts[i-2]?.raw==='Audio'&&ts[i-3]?.raw==='new';
  const rawMime=json&&rawAudioMime(value);
  if(rawMime){
    const path=ts[i-1]?.raw===':'?String(ts[i-2]?.value||'').slice(0,100):'音频-'+(result.length+1);
    result.push({start:t.start,end,src:'data:'+rawMime+';base64,'+value,path,rawMime});
    continue;
  }
  if(/^data:audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|aac|flac);base64,[A-Za-z0-9+/]+=*$/i.test(value)||
    (value.length>0&&value.length<2048&&!/[\r\n<>]/.test(value)&&(/\.(mp3|wav|ogg|m4a|aac|flac)(?:[?#].*)?$/i.test(value)||(constructor&&!/^(?:javascript|blob):/i.test(value)))))
    result.push({start:t.start,end,src:value,path:'audio@'+t.start});
  i=j;
 }
 return result;
}
