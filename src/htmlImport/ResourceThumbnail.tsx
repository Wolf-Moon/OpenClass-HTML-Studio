import {useMemo,useState} from 'react';
const icons:Record<string,string>={'图片':'▧','音频':'♫','视频':'▶','字体':'Aa','JS脚本':'JS','CSS样式表':'CSS','其他':'▤'};
export function ResourceThumbnail({type,src,text}:{type:string;src?:string;text?:string}){
 const [failed,setFailed]=useState('');
 const imageSrc=useMemo(()=>src||(type==='图片'&&text?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text):undefined),[src,text,type]);
 const preview=type==='图片'&&imageSrc?.startsWith('data:image/')&&failed!==imageSrc;
 return <span className="oci-resource-thumb" aria-hidden="true">{preview?<img src={imageSrc} alt="" loading="lazy" onError={()=>setFailed(imageSrc||'')}/>:<span>{icons[type]||icons['其他']}</span>}<small>{icons[type]||icons['其他']}</small></span>;
}
