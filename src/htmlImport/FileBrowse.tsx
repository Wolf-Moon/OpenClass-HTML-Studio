import {useRef,useState,type InputHTMLAttributes} from 'react';
/** Keep the native picker and cancellation behavior; only replace its presentation. */
export function FileBrowse(props:InputHTMLAttributes<HTMLInputElement>){
 const input=useRef<HTMLInputElement>(null);const [label,setLabel]=useState('');
 return <span className="oci-file-browse"><input className="oci-file-name" aria-label={String(props['aria-label'])+'：已选文件'} readOnly value={label} placeholder={props.multiple?'尚未选择文件夹':'尚未选择文件'} title={label}/><button type="button" disabled={props.disabled} onClick={()=>input.current?.click()}>浏览…</button><input {...props} ref={input} className="oci-file-native" onChange={e=>{const files=Array.from(e.target.files||[]);if(files.length)setLabel(props.multiple?(files[0].webkitRelativePath.split('/')[0]||files[0].name)+'（'+files.length+' 个文件）':files[0].name);props.onChange?.(e);}}/></span>;
}
