/** Only resources explicitly retained by the fidelity importer grant resource origins. */
export function fidelityOrigins(html:string):string[]{
 try{const config=JSON.parse(html.match(/<script\b[^>]*\bid=["']oci-config["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]||'null');if(!config?.files)return [];return [...new Set(Object.values(config.files).flatMap((f:any)=>{if(!f?.external||typeof f.src!=='string')return [];try{const u=new URL(f.src);return ['https:','http:'].includes(u.protocol)?[u.origin]:[];}catch{return [];}}))];}catch{return [];}
}
