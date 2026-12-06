'use client';
import {useCallback,useEffect,useState} from 'react';
import {Glyph} from '../stage-rail';
// One row per producer Mac: its name, its commercials, when it was last heard from, and Revoke. A new token is shown once, with the one line the producer
// runs to keep it on that Mac. It reaches the relay's own requests only, for the commercials ticked, and it lasts 30 days.
// A Mac can also ask for its own token (`link.mjs pair`): it waits at the top of this page for one tap, and collects the token itself, so nothing is copied.
type Answer={error?:string;tokens?:Token[];commercials?:string[];secret?:string;pairings?:Pairing[]};
type Pairing={id:string;code:string;label:string;projects:string[];created_at:string;expires_at:string};
type Token={id:string;label:string;projects:string[];created_at:string;expires_at:string;revoked_at:string|null;last_used_at:string|null};
const API='/api/production-line/links';
const when=(iso:string|null)=>iso?new Date(iso).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'never';
const clock=(iso:string)=>new Date(iso).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
const Mac=()=><svg className="lg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/></svg>;
export default function LinksClient(){
 const [tokens,setTokens]=useState<Token[]>([]),[commercials,setCommercials]=useState<string[]>([]),[label,setLabel]=useState(''),[picked,setPicked]=useState<string[]>([]),[secret,setSecret]=useState<{label:string;secret:string;projects:string[]}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(0),[pairings,setPairings]=useState<Pairing[]>([]),[titles,setTitles]=useState<Record<string,string>>({});
 const load=useCallback(async()=>{const r=await fetch(API,{cache:'no-store'});const out=await r.json() as Answer;if(!r.ok){setError(out.error||'Could not read the tokens');return;}setTokens(out.tokens||[]);setCommercials(out.commercials||[]);setPairings(out.pairings||[]);setNow(Date.now());},[]);
 // A Mac's request shows up within a few seconds while this page is open.
 useEffect(()=>{queueMicrotask(()=>{void load();});const t=setInterval(()=>{if(document.visibilityState==='visible')void load();},5000);return ()=>clearInterval(t);},[load]);
 // Commercials are named as the home page names them. An ID stands in for any name that cannot be read.
 useEffect(()=>{void (async()=>{try{const r=await fetch('/api/production-line?overview=1',{cache:'no-store'});if(!r.ok)return;const out=await r.json() as {commercials?:{project_id:string;title?:string}[]};
  setTitles(Object.fromEntries((out.commercials||[]).filter(c=>typeof c.title==='string'&&c.title).map(c=>[c.project_id,String(c.title)])));}catch{/* The IDs stay. */}})();},[]);
 const name=(id:string)=>titles[id]||id,names=(ids:string[])=>ids.map(name).join(' · ');
 const post=async(body:Record<string,unknown>):Promise<Answer|null>=>{setBusy(true);setError('');try{const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const out=await r.json() as Answer;if(!r.ok){setError(out.error||'Not saved');return null;}await load();return out;}finally{setBusy(false);}};
 const live=tokens.filter(t=>!t.revoked_at&&!(now&&Date.parse(t.expires_at)<now)).length;
 return <div className="line-app line-refined lg links-page">
  <div className="lg-ambient" aria-hidden="true"/>
  <header className="lg-top"><nav className="lg-rail lg-rail--home lg-glass" aria-label="Production Line">
   <div className="lg-rail-id"><span className="lg-switch lg-switch--plain"><span>Producer Macs</span></span></div>
   <div className="lg-rail-side"><a className="lg-btn lg-btn--quiet lg-btn--sm" href="/production-line/inbox"><span className="lg-btn-t"><span>Waiting on you</span></span></a></div>
  </nav></header>
  <main className="lg-main"><div className="links-wrap">
   <div className="lg-pagehead"><h1 className="lg-h1">Producer Macs</h1>
    <p className="lg-lede">Each producer&apos;s Mac runs <code className="lg-mono">tsdpl link</code> with its own token. A token sends only what the relay sends, for the commercials you tick. It approves nothing and spends nothing.</p></div>
   {error&&<p className="lg-banner" role="alert"><Glyph name="caution"/><span>{error}</span></p>}
   {pairings.length>0&&<section className="lg-card links-waiting" aria-label="Macs waiting for you"><p className="lg-card-k">Waiting for you</p>
    {pairings.map((q,i)=><div className="links-ask" key={q.id}>
     <span className="links-mac"><Mac/></span>
     <div className="links-ask-t"><p className="links-name">{q.label}</p><p className="links-meta">Asks for a token for {names(q.projects)}</p>
      <p className="links-meta">Code <span className="lg-tag lg-mono">{q.code}</span> · waits until {clock(q.expires_at)}</p></div>
     <div className="links-ask-do"><button type="button" className={'lg-btn lg-btn--sm'+(i===0?' lg-btn--primary':'')} disabled={busy} onClick={()=>{void post({action:'approve_pairing',id:q.id});}}><span className="lg-btn-t"><span>Approve</span></span></button>
      <button type="button" className="lg-btn lg-btn--quiet lg-btn--sm" disabled={busy} onClick={()=>{void post({action:'deny_pairing',id:q.id});}}><span className="lg-btn-t"><span>Deny</span></span></button></div>
    </div>)}
    <p className="links-note">The Mac collects its own token. It is never shown here.</p></section>}
   {secret&&<section className="lg-card links-secret" aria-label="New token"><p className="lg-card-k">Token for {secret.label} · shown once</p><p className="links-meta">Send this to the producer. On that Mac, for each commercial:</p>
    <pre className="links-code">{secret.projects.map(p=>"printf '%s' '"+secret.secret+"' | node scripts/production-line/link.mjs save-token --project "+p).join('\n')}</pre>
    <button type="button" className="lg-btn lg-btn--sm" onClick={()=>setSecret(null)}><span className="lg-btn-t"><span>Done</span></span></button></section>}
   <section className="lg-card links-make" aria-label="Make a token"><p className="lg-card-k">Make a token</p>
    <p className="links-meta" aria-hidden="true">Name of the Mac</p>
    <label className="lg-field"><span className="lg-sr">Name of the Mac</span><input className="lg-input" aria-label="Name of the Mac" placeholder="For example, Studio Mac" value={label} maxLength={60} onChange={e=>setLabel(e.target.value)}/></label>
    <p className="links-meta links-pick-k">Commercials it may send for</p>
    <div className="links-picks">{commercials.map(c=><label key={c} className="links-pick" title={c}><input type="checkbox" checked={picked.includes(c)} onChange={e=>setPicked(was=>e.target.checked?[...was,c]:was.filter(x=>x!==c))}/><span className="links-pick-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 12.5l4 4 8-8.5"/></svg></span><span className="links-pick-t">{name(c)}</span></label>)}</div>
    <button type="button" className="lg-btn lg-btn--sm links-make-go" disabled={busy||!label.trim()||!picked.length} onClick={async()=>{const out=await post({action:'issue',label,projects:picked});if(out?.secret){setSecret({label,secret:out.secret,projects:picked});setLabel('');setPicked([]);}}}><span className="lg-btn-t"><span>Make token</span></span></button></section>
   {tokens.length>0&&<section className="links-tokens" aria-label="Tokens"><p className="links-head">Tokens <span>{live===1?'1 in use':live+' in use'}</span></p>
    {tokens.map(t=>{const state=t.revoked_at?'Revoked':now&&Date.parse(t.expires_at)<now?'Expired':'';return <div key={t.id} className={'lg-card links-token'+(state?' is-off':'')}>
     <span className="links-mac"><Mac/></span>
     <div className="links-ask-t"><p className="links-name">{t.label}{state&&<span className="lg-tag is-quiet">{state}</span>}</p><p className="links-meta">{names(t.projects)}</p>
      <p className="links-meta">Made {when(t.created_at)} · last heard {when(t.last_used_at)} · ends {when(t.expires_at)}</p></div>
     {!t.revoked_at&&<button type="button" className="lg-btn lg-btn--quiet lg-btn--sm" disabled={busy} onClick={()=>{void post({action:'revoke',id:t.id});}}><span className="lg-btn-t"><span>Revoke</span></span></button>}</div>;})}</section>}
  </div></main>
 </div>;
}
