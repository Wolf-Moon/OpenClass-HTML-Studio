import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {EditHistory} from './editHistory';
export function useEditHistory<T extends Record<string,unknown>>(value:T, session:unknown, restore:(value:T)=>void){
  const ref=useRef(new EditHistory(value)), previous=useRef(session), group=useRef(''), serial=useRef(0);
  const [,render]=useState(0),[revision,setRevision]=useState(0);
  const equal=(a:T,b:T)=>Object.keys(a).every(k=>a[k]===b[k]);
  useLayoutEffect(()=>{
    if(previous.current!==session){previous.current=session;ref.current=new EditHistory(value);group.current='';render(n=>n+1);return;}
    if(!equal(value,ref.current.current)){ref.current.record(value,group.current||String(++serial.current));render(n=>n+1);}
  });
  const undo=()=>{const next=ref.current.undo();if(next){group.current='';restore(next);setRevision(n=>n+1);}};
  const redo=()=>{const next=ref.current.redo();if(next){group.current='';restore(next);setRevision(n=>n+1);}};
  useEffect(()=>{
    const boundary=()=>{group.current='input-'+(++serial.current);};
    const key=(e:KeyboardEvent)=>{if(['Enter',' '].includes(e.key)&&(e.target as HTMLElement)?.tagName==='BUTTON')boundary();};
    document.addEventListener('keydown',key,true);
    document.addEventListener('focusin',boundary,true);
    document.addEventListener('pointerdown',boundary,true);
    return()=>{document.removeEventListener('keydown',key,true);document.removeEventListener('focusin',boundary,true);document.removeEventListener('pointerdown',boundary,true);};
  },[]);
  return {undo,redo,undoCount:ref.current.past.length,redoCount:ref.current.future.length,revision,
    setGroup:(id:string)=>{group.current=id;}};
}
