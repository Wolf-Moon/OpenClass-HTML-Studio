export interface CommonUIStyle {
 version:1; buttonColor:string; textColor:string; buttonSize:number; radius:number;
 buttonShape?:'custom'|'square'|'round'|'pill'; closeImage?:string; maximizeImage?:string; minimizeImage?:string;
 borderColor?:string; borderWidth?:number; borderStyle?:'solid'|'dashed'|'dotted'|'double'|'none';
 shadow?:{color:string;x:number;y:number;blur:number;spread:number};
 maximizeSymbol?:string; minimizeSymbol?:string; closePosition:'left'|'right'; closeSymbol:string; actionAlign:'left'|'center'|'right';
}
export const defaultCommonUI:CommonUIStyle={version:1,buttonColor:'#ffffff',textColor:'#23324b',buttonSize:36,radius:8,closePosition:'right',closeSymbol:'×',actionAlign:'right'};
export const defaultPopupUI:CommonUIStyle={...defaultCommonUI,buttonSize:44};
export function validateCommonUI(value:unknown):asserts value is CommonUIStyle{
 const v=value as CommonUIStyle;
 const color=(c:unknown)=>typeof c==='string'&&/^(#[a-f0-9]{6}|transparent)$/i.test(c);
 if(v?.borderColor!==undefined&&!color(v.borderColor))throw Error('边框颜色无效');
 if(v?.borderWidth!==undefined&&(!Number.isFinite(v.borderWidth)||v.borderWidth<0))throw Error('边框宽度无效');
 if(v?.borderStyle!==undefined&&!['solid','dashed','dotted','double','none'].includes(v.borderStyle))throw Error('边框线型无效');
 if(v?.shadow&&(!color(v.shadow.color)||![v.shadow.x,v.shadow.y,v.shadow.blur,v.shadow.spread].every(Number.isFinite)||v.shadow.blur<0))throw Error('阴影无效');
 if(v?.buttonShape!==undefined&&!['custom','square','round','pill'].includes(v.buttonShape))throw Error('按钮外形无效');
 if([v?.closeImage,v?.maximizeImage,v?.minimizeImage].some(image=>image!==undefined&&(typeof image!=='string'||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(image))))throw Error('按钮图片格式无效');
 for(const symbol of [v?.maximizeSymbol,v?.minimizeSymbol])if(symbol!==undefined&&(typeof symbol!=='string'||!symbol.trim()||Array.from(symbol).length>4||/[<>"'{};\\\r\n]/.test(symbol)))throw Error('弹窗按钮符号无效');
 if(!v||v.version!==1||![v.buttonColor,v.textColor].every(c=>typeof c==='string'&&/^(#[a-f0-9]{6}|transparent)$/i.test(c))||!Number.isFinite(v.buttonSize)||!Number.isFinite(v.radius)||!['left','right'].includes(v.closePosition)||!['left','center','right'].includes(v.actionAlign)||typeof v.closeSymbol!=='string'||!v.closeSymbol.trim()||Array.from(v.closeSymbol).length>4||/[<>"'{};\\\r\n]/.test(v.closeSymbol))throw Error('通用界面样式无效');
}
export function commonUIVariables(v:CommonUIStyle,scope:'editor'|'popup'){
 validateCommonUI(v);const p='--oc-'+scope+'-';
 const radius=v.buttonShape==='square'?'0px':['round','pill'].includes(v.buttonShape??'')?'999999px':`${Math.max(0,v.radius)}px`;
 const image=v.closeImage?`url("${v.closeImage}")`:'none';
 return `${p}width:${Math.max(0,v.buttonSize)*(v.buttonShape==='pill'?1.8:1)}px;${p}border:${v.borderWidth??1}px ${v.borderStyle??'solid'} ${v.borderColor??'#c6d3e4'};${p}shadow:${v.shadow?`${v.shadow.x}px ${v.shadow.y}px ${v.shadow.blur}px ${v.shadow.spread}px ${v.shadow.color}`:'none'};${p}background:${v.buttonColor};${p}color:${v.textColor};${p}size:${Math.max(0,v.buttonSize)}px;${p}radius:${radius};${p}close-image:${image};${p}maximize-image:${v.maximizeImage?`url("${v.maximizeImage}")`:"none"};${p}minimize-image:${v.minimizeImage?`url("${v.minimizeImage}")`:"none"};${p}close-symbol-display:${v.closeImage?'none':'block'};${p}side:${v.closePosition};${p}symbol:${v.closeSymbol};${p}maximize:${v.maximizeSymbol??'□'};${p}minimize:${v.minimizeSymbol??'−'};${p}align:${v.actionAlign==='left'?'flex-start':v.actionAlign==='right'?'flex-end':'center'};`;
}
export function popupUICSS(value?:CommonUIStyle){return value?`:root{${commonUIVariables(value,'popup')}}`:'';}
