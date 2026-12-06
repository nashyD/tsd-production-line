// What was already said about a file before it came up for review here: the reported decisions and the notes recorded with
// the imported evidence, set beside the version they concern. It is for reading only. Nothing here is a decision, nothing
// is ticked from it, and the rule that works out a step's state never reads it. Each item names the exact file it was
// about, so words about one file are never shown as words about another.
export type ReportedKind='reported_decision'|'source_note';
// text is the person's own words when the record holds them (verbatim: true). A reported decision recorded without them is
// given as the criteria it was recorded for, and says so (verbatim: false). said_at is null when the time is not on record.
// by is who was reported to have said it; null means the signed-in account wrote the note itself.
export type ReportedItem={kind:ReportedKind;text:string;said_at:string|null;about:{title:string;sha256:string};by:string|null;verbatim:boolean;scopes?:string[];exclusions?:string;at_ms?:number};
export type ReportedContext={exact:ReportedItem[];related:ReportedItem[]};
export const REPORTED_LIMIT=50;

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown,max=4000):string=>typeof v==='string'&&v.length<=max?v:'';
const sha=(v:unknown):string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)?v:'';
const time=(v:unknown):string|null=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
const own=(o:unknown,key:string):unknown=>isObj(o)&&Object.prototype.hasOwnProperty.call(o,key)?o[key]:undefined;

// exact: the words were about this exact file, by SHA-256. related: they were about another file that stands at the same
// step, a file the candidate names as an input, or a source file recorded as related to this one.
export function reportedContext(snapshot:unknown,version:unknown):ReportedContext{
 const line=obj(obj(snapshot).line),v=obj(version),hash=sha(v.hash),step=str(v.node_id,120),evidence=obj(line.evidence),none:ReportedContext={exact:[],related:[]};
 if(!hash)return none;
 const sources=arr(evidence.records).map(obj).filter(s=>str(s.id,120)&&sha(s.hash)),byId=new Map(sources.map(s=>[str(s.id,120),s]));
 const near=new Set<string>();
 // Other files at the same step.
 if(step)for(const raw of arr(line.versions)){const other=obj(raw),h=sha(other.hash);if(other.node_id===step&&h&&h!==hash)near.add(h);}
 // Files the candidate says it was made from.
 for(const raw of arr(obj(own(line.candidates,str(v.id,120))).inputs)){const h=sha(obj(raw).sha256);if(h&&h!==hash)near.add(h);}
 // Source files recorded as related to this one, or as replacing or replaced by it, in either direction.
 const linked=(s:Obj)=>[...arr(s.related_ids),s.supersedes].filter((id):id is string=>typeof id==='string');
 for(const s of sources){const mine=sha(s.hash)===hash;for(const id of linked(s)){const other=byId.get(id),h=other?sha(other.hash):'';if(!h)continue;if(mine&&h!==hash)near.add(h);if(!mine&&h===hash)near.add(sha(s.hash));}}
 const items:{item:ReportedItem;order:number}[]=[];let order=0;
 for(const raw of arr(evidence.claims)){
  const c=obj(raw),about=sha(c.subject_hash);if(!about)continue;
  const said=str(c.verbatim),scopes=arr(c.scopes).filter((scope):scope is string=>typeof scope==='string'&&scope.length<=120).slice(0,20),exclusions=str(c.exclusions,2000);
  if(!said&&!scopes.length)continue;
  items.push({order:order++,item:{kind:'reported_decision',text:said||'Recorded as approved for '+scopes.join(', '),said_at:time(c.reported_at),about:{title:str(byId.get(str(c.subject_id,120))?.name,240),sha256:about},by:str(c.reported_approver,2000)||null,verbatim:!!said,scopes,exclusions}});
 }
 for(const raw of arr(evidence.notes)){
  const n=obj(raw),about=sha(n.hash),words=str(n.text);if(!about||!words)continue;
  const by=str(n.reported_by,160)||null,at=n.at_ms;
  // A note written here was said when it was written. One recorded on someone's behalf was said when the record says, or at a time that is not on record.
  items.push({order:order++,item:{kind:'source_note',text:words,said_at:by?time(n.reported_at):time(n.reported_at)||time(n.created_at),about:{title:str(byId.get(str(n.source_id,120))?.name,240),sha256:about},by,verbatim:true,...(typeof at==='number'&&Number.isSafeInteger(at)&&at>=0?{at_ms:at}:{})}});
 }
 // Oldest first, with words whose time is not on record after the rest, in the order they were recorded. The newest are kept when there are many.
 const sorted=(list:typeof items)=>list.sort((a,b)=>{const x=a.item.said_at?Date.parse(a.item.said_at):Infinity,y=b.item.said_at?Date.parse(b.item.said_at):Infinity;return x===y?a.order-b.order:x-y;}).map(entry=>entry.item).slice(-REPORTED_LIMIT);
 return {exact:sorted(items.filter(entry=>entry.item.about.sha256===hash)),related:sorted(items.filter(entry=>near.has(entry.item.about.sha256)))};
}
