import {useEffect,useState} from 'react';
import {renderScore,type Score} from './syntheticMusic';
export function ScorePreview({score}:{score:Score}){
  const [url,setUrl]=useState('');
  useEffect(()=>{
    let live=true,src='';
    setUrl('');
    renderScore(score).then(data=>{
      if(live)setUrl(src=URL.createObjectURL(new Blob([data],{type:'audio/wav'})));
    }).catch(()=>{if(live)setUrl('error');});
    return ()=>{live=false;if(src)URL.revokeObjectURL(src);};
  },[score]);
  if(!url||url==='error')return <small>{url?'当前环境无法合成试听音频。':'正在生成旋律…'}</small>;
  return <audio src={url} controls preload="metadata"/>;
}
