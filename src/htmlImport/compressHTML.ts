import {transcode,type CompressionLevel} from './mediaTranscode';
export async function compressFidelityHTML(html:string,level:CompressionLevel,signal:AbortSignal,report:(s:string)=>void){
 const sources=[...new Set(html.match(/data:(?:image|audio|video)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g)||[])];
 const replacements=new Map<string,string>();let saved=0,changed=0;const notes:string[]=[];
 for(let i=0;i<sources.length;i++){
  if(signal.aborted)throw Error('已取消压缩');const src=sources[i];report(`正在处理素材 ${i+1}/${sources.length}`);
  const raw=atob(src.slice(src.indexOf(',')+1));
  if(/^data:image\/(gif|svg\+xml)/.test(src)||raw.includes('acTL')||raw.includes('ANIM'))continue;
  try{const result=await transcode(src,level,signal,p=>report(`正在压缩素材 ${i+1}/${sources.length}：${Math.round(p*100)}%`));if(result.length<src.length){replacements.set(src,result);saved+=src.length-result.length;changed++;}}
  catch(e){if(signal.aborted)throw e;notes.push(`素材 ${i+1} 压缩失败，保留原素材：${String(e)}`);}
 }
 // Single pass prevents accidental replacement of duplicate/nested prefixes.
 const output=html.replace(/data:(?:image|audio|video)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g,s=>replacements.get(s)||s);
 report(`压缩完成：${changed}/${sources.length} 项变小，HTML ${(new Blob([html]).size/1048576).toFixed(2)} → ${(new Blob([output]).size/1048576).toFixed(2)} MiB。`+(notes.length?'\n'+notes.join('\n'):''));return output;
}
