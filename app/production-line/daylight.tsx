'use client';
import {useEffect,useState,type RefObject} from 'react';

// The margin beside the film on a desk: the shot's numeral in the display face, its name, where it stands in the stage, and five
// colours read from the still on screen. It is drawn for the eye only (the step's title and its facts are in the column beside the
// film, where a screen reader finds them) and it records nothing. The look is in sky.css.

type Rgb={r:number;g:number;b:number;n:number};
const far=(a:Rgb,b:Rgb)=>Math.hypot(a.r-b.r,a.g-b.g,a.b-b.b),light=(c:Rgb)=>.2126*c.r+.7152*c.g+.0722*c.b;
const hex=(c:Rgb)=>'#'+[c.r,c.g,c.b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');

// The colours that cover the most of the picture, kept apart from one another so five near-blacks never stand for a frame.
// The still is drawn small, sorted into coarse bins, and the fullest bins are taken, lightest first. A file the canvas may not
// read gives no colours, and the margin then shows none.
export function paletteOf(px:ArrayLike<number>,count=5):string[]{
 const bins=new Map<number,Rgb>();
 for(let i=0;i+3<px.length;i+=4){if(px[i+3]<128)continue;const key=(px[i]>>4)<<8|(px[i+1]>>4)<<4|(px[i+2]>>4),bin=bins.get(key)||{r:0,g:0,b:0,n:0};bin.r+=px[i];bin.g+=px[i+1];bin.b+=px[i+2];bin.n++;bins.set(key,bin);}
 const ranked=[...bins.values()].map(b=>({r:b.r/b.n,g:b.g/b.n,b:b.b/b.n,n:b.n})).sort((a,b)=>b.n-a.n),picked:Rgb[]=[];
 for(const apart of [80,52,30,14]){for(const c of ranked){if(picked.length>=count)break;if(picked.every(p=>far(p,c)>=apart))picked.push(c);}if(picked.length>=count)break;}
 return picked.sort((a,b)=>light(b)-light(a)).map(hex);
}
function read(img:HTMLImageElement):string[]{
 if(!img.naturalWidth||!img.naturalHeight)return [];
 try{
  const w=64,h=Math.max(1,Math.round(w*img.naturalHeight/img.naturalWidth)),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const pen=canvas.getContext('2d',{willReadFrequently:true});if(!pen)return [];
  pen.drawImage(img,0,0,w,h);return paletteOf(pen.getImageData(0,0,w,h).data);
 }catch{return [];}
}

export function StageMargin({mark,name,place,still,ready,file}:{mark:string;name?:string;place?:string;still?:RefObject<HTMLImageElement|null>;ready?:boolean;file?:string}){
 const [chips,setChips]=useState<{file:string;list:string[]}>({file:'',list:[]});
 useEffect(()=>{
  if(!ready||!file||!still?.current)return;
  const img=still.current,turn=requestAnimationFrame(()=>setChips({file,list:read(img)}));
  return()=>cancelAnimationFrame(turn);
 },[ready,file,still]);
 const shown=ready&&chips.file===file?chips.list:[];
 return <div className={'lg-sky-margin'+(mark.length>1?' is-wide':'')} aria-hidden="true">
  <span className="lg-sky-num">{mark}</span>
  {(name||place)&&<p className="lg-sky-cap">{name&&<em>{name}</em>}{place&&<span>{place}</span>}</p>}
  {shown.length>0&&<ul className="lg-sky-chips">{shown.map(c=><li key={c}><i style={{background:c}}/>{c}</li>)}</ul>}
 </div>;
}
