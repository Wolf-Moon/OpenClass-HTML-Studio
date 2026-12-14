import type {LiteralData} from './scriptText';

/** Imported dictionaries have no prototype. Never coerce containers to strings. */
export function dataLabel(value:LiteralData,index:number):string {
  let remaining=30;
  const text=(v:LiteralData,depth:number):string=>{
    if(depth>6||--remaining<0||v===null)return '';
    if(typeof v==='string')return v.slice(0,120);
    if(typeof v==='number')return String(v);
    if(typeof v==='boolean')return v?'是':'否';
    if(Array.isArray(v))return v.slice(0,3).map(x=>text(x,depth+1)).filter(Boolean).join(' · ');
    for(const key of ['stem','question','prompt','title','name','label','text','content']){
      if(!Object.hasOwn(v,key))continue;
      const result=text(v[key],depth+1);if(result)return result;
    }
    return Object.entries(v).slice(0,3).map(([key,x])=>{
      const result=text(x,depth+1);return result?key+'：'+result:'';
    }).filter(Boolean).join(' · ');
  };
  return text(value,0).trim().slice(0,120)||`第 ${index+1} 项`;
}
