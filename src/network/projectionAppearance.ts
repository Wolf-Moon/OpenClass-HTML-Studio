import type { ComponentDefinition } from '../components/model.js';
/** Upgrade old projection definitions in memory, preserving their parameter and asset IDs. */
export function withProjectionParts(d: ComponentDefinition): ComponentDefinition {
  if(!d.requiredCapabilities?.includes('network.htmlProjection.v1'))return d;
  if(d.elements.some(e=>e.id==='projectionStart'))return d;
  const area=d.elements.find(e=>e.id==='messages');if(!area)return d;
  const copy=structuredClone(d), body=copy.elements.find(e=>e.id==='messages')!;
  const height=Math.min(52,area.height/3);
  body.name='嵌入网页区域';body.y+=height+8;body.height=Math.max(40,area.height-height-8);
  for(const [id,text,i] of [['projectionStart','开始投射',0],['projectionStop','结束投射',1]] as const){
    const part=structuredClone(area);Object.assign(part,{id,name:text,y:area.y,x:area.x+i*160,width:150,height});
    part.props={...part.props,text,fill:'#e5edff',stroke:'#9eb5cf',strokeWidth:1,align:'center',fontSize:20};
    delete part.props.paragraphs;copy.elements.push(part);
  }
  return copy;
}
