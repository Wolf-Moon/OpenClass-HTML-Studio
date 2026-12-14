import type { Project } from './model';
import { resolveComponent } from './components/resolve';

/** Conservative character union: include hidden slides, rich text, data, labels and action literals. */
export function projectCharacters(project:Project):string {
 const chars=new Set<string>(Array.from(' 0123456789.,:;!?+-/%()[]\n'));
 const seen=new WeakSet<object>();
 const visit=(value:unknown,key='')=>{
  if(typeof value==='string'){
   if(/^(?:data:|blob:|https?:\/\/)/i.test(value)||/^(?:src|assetId|id|targetId|definitionId|fontFamily)$/.test(key))return;
   for(const ch of value)chars.add(ch);
  }else if(value&&typeof value==='object'){
   if(seen.has(value))return;seen.add(value);
   for(const [k,v] of Object.entries(value))visit(v,k);
  }
 };
 visit(project.slides);visit(project.variables);
 for(const slide of project.slides)for(const element of slide.elements)if(element.type==='component'){
  const r=resolveComponent(project,element);visit(r.values);visit(r.elements);visit(r.definition.states);visit(r.definition.interactions);
 }
 return [...chars].join('');
}

export async function subsetProjectFonts(project:Project,subset:(request:{src:string;text:string})=>Promise<string>):Promise<Project>{
 const result={...project,assets:{...project.assets},fonts:(project.fonts||[]).map(f=>({...f}))};
 const text=projectCharacters(project),converted=new Map<string,string>();
 for(const font of result.fonts){
  const source=project.assets[font.assetId];if(!source)throw Error('嵌入字体资源缺失：'+font.family);
  let id=converted.get(source);
  if(!id){const src=await subset({src:source,text});id='font-subset-'+crypto.randomUUID();result.assets[id]=src;converted.set(source,id);}
  font.assetId=id;
 }
 return result;
}
