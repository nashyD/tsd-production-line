'use client';
import {useState} from 'react';
import {Glyph} from './stage-rail';

// The shot list as rows. Every shot keeps the ID it was saved with: a row is found by its ID and never by its place in the list,
// so adding, removing or pasting can never hand one shot's reference and clip to another.
export type Shot={id:string;title:string};
const SHOT_ID=/^[a-zA-Z0-9-]{1,100}$/;
export const MAX_SHOTS=40;
export function nextShotId(taken:readonly string[]):string{for(let n=1;;n++)if(!taken.includes('shot-'+n))return 'shot-'+n;}
export const shotListText=(shots:readonly Shot[])=>shots.map(s=>s.id+' | '+s.title).join('\n');
// Every problem with a list, in plain words. An empty answer means it can be saved.
export function shotListErrors(shots:readonly Shot[]):string[]{
 const errors:string[]=[],seen=new Set<string>();if(!shots.length||shots.length>MAX_SHOTS)errors.push('Use 1 to '+MAX_SHOTS+' shots');
 shots.forEach((shot,i)=>{const row='Row '+(i+1);if(!SHOT_ID.test(shot.id))errors.push(row+': an ID uses letters, digits and hyphens only, up to 100');else if(seen.has(shot.id))errors.push(row+' repeats the ID '+shot.id);seen.add(shot.id);if(!shot.title.trim())errors.push(row+' needs a title');else if(shot.title.trim().length>160)errors.push(row+': keep the title to 160 characters');});
 return errors;
}
// A pasted list, one shot per line as "id | title". A line with no ID keeps the ID of the saved shot that has exactly that title,
// and otherwise gets a new one. Nothing is matched by position.
export function parseShotList(text:string,saved:readonly Shot[]):{shots:Shot[];errors:string[]}{
 const lines=text.split('\n').map(l=>l.trim()).filter(Boolean),named=lines.map(l=>l.includes('|')?l.slice(0,l.indexOf('|')).trim():'').filter(Boolean),taken=[...saved.map(s=>s.id),...named],used=new Set<string>(named),shots:Shot[]=[];
 for(const line of lines){
  const cut=line.indexOf('|'),title=(cut<0?line:line.slice(cut+1)).trim();let id=cut<0?'':line.slice(0,cut).trim();
  if(!id){const same=saved.filter(s=>s.title===title&&!used.has(s.id));id=same.length===1?same[0].id:nextShotId(taken);taken.push(id);used.add(id);}
  shots.push({id,title});
 }
 return {shots,errors:shotListErrors(shots)};
}
// Return in a row keeps the plan unsaved. The rows sit inside the form whose button saves the whole plan, and a half-typed title is no plan.
export const keepReturn=(e:{key:string;preventDefault:()=>void})=>{if(e.key==='Enter')e.preventDefault();};
export const removedShots=(saved:readonly Shot[],now:readonly Shot[])=>saved.filter(s=>!now.some(n=>n.id===s.id));

// The rows travel in the form as one field named shots_json, so the page saves them with the owner and the speech setting in one request.
export default function ShotListEditor({saved,disabled=false}:{saved:readonly Shot[];disabled?:boolean}){
 const [rows,setRows]=useState<Shot[]>(()=>saved.map(s=>({id:s.id,title:s.title}))),[pasting,setPasting]=useState(false),[text,setText]=useState(''),[pasteErrors,setPasteErrors]=useState<string[]>([]);
 const fixed=(id:string)=>saved.some(s=>s.id===id),errors=shotListErrors(rows),gone=removedShots(saved,rows);
 const set=(index:number,change:Partial<Shot>)=>setRows(all=>all.map((row,i)=>i===index?{...row,...change}:row));
 return <fieldset className="lg-rv-shots" disabled={disabled}><legend>Shots in sequence</legend>
  <input type="hidden" name="shots_json" value={JSON.stringify(rows.map(r=>({id:r.id,title:r.title.trim()})))}/>
  {!pasting?<>
   {rows.length>0?<ol className="lg-rv-shotrows">{rows.map((row,i)=><li key={i}><span className="lg-rv-shotno lg-num" aria-hidden="true">{i+1}</span>
    {fixed(row.id)?<code className="lg-rv-shotid" title="The ID of a saved shot never changes">{row.id}</code>:<input className="lg-rv-shotid" aria-label={'ID for shot '+(i+1)} value={row.id} maxLength={100} spellCheck={false} autoCapitalize="none" autoCorrect="off" onKeyDown={keepReturn} onChange={e=>set(i,{id:e.currentTarget.value.trim()})}/>}
    <input className="lg-rv-shottitle" aria-label={'Title for shot '+(i+1)} value={row.title} maxLength={160} placeholder="What happens in this shot" onKeyDown={keepReturn} onChange={e=>set(i,{title:e.currentTarget.value})}/>
    <button type="button" className="lg-ibtn" aria-label={'Remove shot '+(i+1)+', '+(row.title.trim()||row.id)} onClick={()=>setRows(all=>all.filter((_,at)=>at!==i))}><Glyph name="close" size={16}/></button></li>)}</ol>:<p className="lg-rv-quiet">No shots yet. Add the first one, or paste a list.</p>}
   <div className="lg-rv-shotactions"><button type="button" className="lg-btn lg-btn--sm" disabled={rows.length>=MAX_SHOTS} onClick={()=>setRows(all=>[...all,{id:nextShotId([...saved.map(s=>s.id),...all.map(r=>r.id)]),title:''}])}><Glyph name="plus" size={16}/><span className="lg-btn-t"><span>Add a shot</span></span></button><button type="button" className="lg-btn lg-btn--quiet lg-btn--sm" onClick={()=>{setText(shotListText(rows));setPasteErrors([]);setPasting(true);}}>Paste a list</button></div>
  </>:<>
   <label className="lg-label" htmlFor="shot-paste">One shot per line, as ID | title. A line with no ID gets a new one.</label>
   <textarea id="shot-paste" className="lg-textarea lg-mono" rows={Math.min(14,Math.max(5,text.split('\n').length+1))} value={text} spellCheck={false} placeholder={'s1 | Opening at the venue\ns2 | The main interaction\ns3 | Closing moment'} onChange={e=>setText(e.currentTarget.value)}/>
   {pasteErrors.length>0&&<ul className="lg-rv-errors" role="alert">{pasteErrors.map(e=><li key={e}>{e}</li>)}</ul>}
   <div className="lg-rv-shotactions"><button type="button" className="lg-btn lg-btn--sm" onClick={()=>{const out=parseShotList(text,saved);if(out.errors.length){setPasteErrors(out.errors);return;}setRows(out.shots);setPasting(false);}}><span className="lg-btn-t"><span>Use this list</span></span></button><button type="button" className="lg-btn lg-btn--quiet lg-btn--sm" onClick={()=>setPasting(false)}>Back to rows</button></div>
  </>}
  {!pasting&&errors.length>0&&rows.length>0&&<ul className="lg-rv-errors" role="alert">{errors.map(e=><li key={e}>{e}</li>)}</ul>}
  {gone.length>0&&<p className="lg-rv-care" role="status">Saving takes {gone.map(s=>s.title||s.id).join(', ')} off the plan, with {gone.length===1?'its':'their'} reference and clip steps. Versions already saved stay in the history.</p>}
  <p className="lg-rv-quiet">A saved shot keeps its ID for good. Changing the list reopens scene, animatic and final approvals.</p>
 </fieldset>;
}
