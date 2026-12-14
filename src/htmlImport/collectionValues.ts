import type {Analysis,Collection} from './source';
import {scriptCollections,type LiteralData} from './scriptText';
import {queryTemplateDOM} from './templateDOM';
/** Carry existing scalar edits into the form before its first whole-table edit. */
export function collectionInitial(a:Analysis,c:Collection,values:Record<string,string>,assets:Record<string,string>):LiteralData{
 const parts=a.parts.filter(p=>p.page===c.page&&p.script?.index===c.index&&p.script.start>=c.start&&p.script.end<=c.end&&Object.hasOwn(values,p.key));
 if(!parts.length)return c.value;
 const file=a.source.files[c.page];
 const script=c.index===-1?file.text||'':queryTemplateDOM(new DOMParser().parseFromString(file.text||'','text/html'),'script:not([src])')[c.index]?.textContent||'';
 let text=script.slice(c.start,c.end);
 for(const p of parts.sort((a,b)=>b.script!.start-a.script!.start)){
  let v:LiteralData=values[p.key];
  if(p.kind!=='text')v=assets[String(v)]||p.value;
  else if(p.script!.valueType==='number'){if(!String(v).trim()||!Number.isFinite(Number(v)))throw Error('请先修正数字：'+p.label);v=Number(v);}
  else if(p.script!.valueType==='boolean')v=v==='true';
  text=text.slice(0,p.script!.start-c.start)+JSON.stringify(v)+text.slice(p.script!.end-c.start);
 }
 // Parser intentionally rejects large embedded media. Preserve edits via positional paths instead.
 const parsed=scriptCollections('const data='+text+';')[0];
 if(!parsed)throw Error('此数据表包含单独修改的媒体或超长内容，请先恢复该项，再使用数据表编辑。');
 return parsed.value;
}
export function validateCollection(value:LiteralData, original:LiteralData){
 let nodes=0;
 const visit=(v:LiteralData,depth:number)=>{
  if(++nodes>20000||depth>16)throw Error('数据表过于复杂，请减少条目或嵌套层级');
  if(typeof v==='number'&&!Number.isFinite(v))throw Error('数据表中包含无效数字');
  if(v&&typeof v==='object')for(const [key,x] of Object.entries(v)){if(['__proto__','prototype','constructor'].includes(key))throw Error('数据表包含不支持的字段');visit(x,depth+1);}
 };
 if(value===null||typeof value!=='object'||Array.isArray(value)!==Array.isArray(original))throw Error('请保留原数据表类型');
 visit(value,0);
 if(JSON.stringify(value).length>2_000_000)throw Error('数据表内容过大，请减少文字或条目');
}
