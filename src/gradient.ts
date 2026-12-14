import type { CanvasElement } from './model.js';
export interface Gradient {version?:2;type?:'linear'|'radial'|'conic';start:string;end:string;angle:number;centerX?:number;centerY?:number;stops?:{color:string;position:number}[]}
export const gradientStops=(g:Gradient)=>[...(g.stops??[{color:g.start,position:0},{color:g.end,position:1}])].sort((a,b)=>a.position-b.position);
export function validateGradient(g:Gradient){
 const color=(v:unknown)=>typeof v==='string'&&/^(?:#[0-9a-f]{6}|transparent)$/i.test(v);
 if(!g||!color(g.start)||!color(g.end)||!Number.isFinite(g.angle)||g.angle<0||g.angle>360)throw Error('渐变颜色或角度无效');
 if(g.type!==undefined&&!['linear','radial','conic'].includes(g.type))throw Error('渐变方式无效');
 if(g.version!==undefined&&g.version!==2)throw Error('渐变版本无效');
 for(const v of [g.centerX,g.centerY])if(v!==undefined&&(!Number.isFinite(v)||v<0||v>1))throw Error('渐变中心无效');
 if(g.stops!==undefined&&(!Array.isArray(g.stops)||g.stops.length<2||g.stops.length>32||g.stops.some(s=>!s||!color(s.color)||!Number.isFinite(s.position)||s.position<0||s.position>1)))throw Error('渐变色标无效（2至32个，位置0至1）');
}
export function gradientCSS(e:CanvasElement){
 const g=e.props.gradient;if(!g)return e.props.fill;
 const stops=gradientStops(g).map(s=>`${s.color} ${s.position*100}%`).join(',');const center=`${(g.centerX??.5)*100}% ${(g.centerY??.5)*100}%`;
 if(g.type==='radial')return `radial-gradient(ellipse farthest-corner at ${center},${stops})`;
 if(g.type==='conic')return `conic-gradient(from ${g.angle}deg at ${center},${stops})`;
 return `linear-gradient(${g.angle}deg,${stops})`;
}
export function gradientSVG(e:CanvasElement){
 const g=e.props.gradient;if(!g)return {defs:'',fill:e.props.fill};
 const id='g'+Array.from(e.id).map(c=>c.charCodeAt(0).toString(16)).join('-');
 const stops=gradientStops(g),markup=stops.flatMap((s,i)=>s.color==='transparent'?[{...s,color:stops.slice(0,i).reverse().find(x=>x.color!=='transparent')?.color??'#000000',transparent:true},{...s,color:stops.slice(i+1).find(x=>x.color!=='transparent')?.color??'#000000',transparent:true}]:[{...s,transparent:false}]).map(s=>`<stop offset="${s.position}" stop-color="${s.color==='transparent'?'#000000':s.color}" stop-opacity="${s.transparent?0:1}"/>`).join('');
 if(g.type==='radial'){
  const cx=g.centerX??.5,cy=g.centerY??.5,rx=Math.max(cx,1-cx)*Math.SQRT2,ry=Math.max(cy,1-cy)*Math.SQRT2;
  return {fill:`url(#${id})`,defs:`<defs><radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rx}" gradientTransform="translate(0 ${cy*(1-ry/rx)}) scale(1 ${ry/rx})">${markup}</radialGradient></defs>`};
 }
 // SVG has no conic gradient; outline.ts paints CSS through a clipped foreignObject.
 if(g.type==='conic')return {fill:'none',defs:''};

 const a=g.angle*Math.PI/180,dx=Math.sin(a),dy=-Math.cos(a),length=Math.abs(e.width*dx)+Math.abs(e.height*dy);
 return {fill:`url(#${id})`,defs:`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${e.width/2-dx*length/2}" y1="${e.height/2-dy*length/2}" x2="${e.width/2+dx*length/2}" y2="${e.height/2+dy*length/2}">${markup}</linearGradient></defs>`};
}
