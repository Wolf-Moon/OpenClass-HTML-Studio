import {useMemo,useState} from 'react';
import {analyze,type Source,type WebFile,type Issue} from './source';
export const resourceTypes=['全部','JS脚本','CSS样式表','图片','音频','视频','字体','其他'];
export function resourceType(url:string,source?:Source,file?:WebFile):string {
 const mime=file?.mime||''; const path=url.split(/[?#]/)[0].toLowerCase();
 if(/javascript/.test(mime)||/\.(m?js|cjs)$/.test(path))return 'JS脚本';
 if(mime==='text/css'||/\.css$/.test(path)||/fonts.googleapis.com\/css/.test(url))return 'CSS样式表';
 for(const [kind,pattern] of [['图片',/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/],['音频',/\.(mp3|wav|ogg|aac|flac|m4a)$/],['视频',/\.(mp4|webm|mov|m4v)$/],['字体',/\.(woff2?|ttf|otf|eot)$/]] as const)if(pattern.test(path))return kind;
 for(const [prefix,kind] of [['image/','图片'],['audio/','音频'],['video/','视频'],['font/','字体']])if(mime.startsWith(prefix))return kind;
 for(const f of Object.values(source?.files||{}))if(f.mime==='text/html'&&f.text){const d=new DOMParser().parseFromString(f.text,'text/html');for(const n of d.querySelectorAll('script[src],link[href],img[src],audio[src],video[src]')){const raw=n.getAttribute('src')||n.getAttribute('href');if(raw!==url)continue;if(n.tagName==='SCRIPT')return 'JS脚本';if(n.tagName==='LINK'&&n.getAttribute('rel')==='stylesheet')return 'CSS样式表';if(n.tagName==='IMG')return '图片';if(n.tagName==='AUDIO')return '音频';if(n.tagName==='VIDEO')return '视频';}}
 return '其他';
}
export function externalFile(url:string):WebFile {if(!/^https?:\/\//i.test(url))throw Error('仅HTTP/HTTPS资源可保持外链');return {external:true,src:url,mime:'application/octet-stream'};}
export function useResourceRows(source:Source|undefined,entry:string,replacements:Record<string,WebFile>,issues:Issue[]){
 const [filter,setFilter]=useState('全部');
 const initialIssues=useMemo(()=>source&&entry?analyze(source,entry).issues:[],[source,entry]);
 const rows=useMemo(()=>{const map=new Map<string,Issue>();for(const i of [...initialIssues,...issues])map.set(i.url,i);for(const url of Object.keys(replacements))if(!map.has(url))map.set(url,{url,from:'补齐资源',kind:'external',message:'资源'});return [...map.values()].map(i=>({...i,type:resourceType(i.url,source,replacements[i.url]),external:!!replacements[i.url]?.external,embedded:!!replacements[i.url]&&!replacements[i.url].external}));},[source,initialIssues,replacements,issues]);
 return {filter,setFilter,allRows:rows,rows:rows.filter(i=>filter==='全部'||i.type===filter)};
}

export function resourceSize(file?:WebFile):string {
 if(!file||file.external)return '未获取（不额外联网）';
 let size:number|undefined;
 if(typeof file.text==='string')size=new TextEncoder().encode(file.text).length;
 else if(file.src?.startsWith('data:')){const comma=file.src.indexOf(',');const raw=file.src.slice(comma+1);if(/;base64$/i.test(file.src.slice(0,comma)))size=Math.max(0,Math.floor(raw.length*3/4)-(raw.endsWith('==')?2:raw.endsWith('=')?1:0));else try{size=new TextEncoder().encode(decodeURIComponent(raw)).length;}catch{}}
 if(size===undefined)return '未知';if(size<1024)return size+' B';if(size<1024*1024)return (size/1024).toFixed(1)+' KB';return (size/1024/1024).toFixed(2)+' MB';
}
