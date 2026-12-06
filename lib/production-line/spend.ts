import {nodes,setAside,type Line,type Node} from './model';
// Credits spent on one commercial, worked out on read from what its record already holds: the job a session reported on
// each candidate, and the provider observations imported as evidence. Nothing here reserves credits, opens work or records
// a decision, and the rule that works out a step's state never reads it. Every amount is a whole number of minor units at
// a scale, never a float. The unit is Higgsfield credits, written HF: a charge in any other unit is named and never added.
//
// One job is counted once. A job reported on a candidate and seen again in an observation is joined by provider and job id,
// and a charge a receipt confirmed replaces the charge the session reported. A job two files name under two spellings of the provider is joined by its job id,
// and one output read once with its job id and once without is one job. A job that more than one file names is still one
// charge: the largest amount reported for it, shown at the step it was first placed at, with every placement remembered.
// Each counted charge falls under exactly one of five headings (kept; not kept; at risk; before the loop; tied to no step)
// and under exactly one of reported and confirmed.
// A charge with no file to offer, such as a job that failed, is tied to a step only when its observation names one this commercial has.
export const SPEND_UNIT='HF';
export type Amount={amount_minor:number;scale:number};
// attempts counts the paid jobs tied to the step: a job that cost nothing is no attempt, here and under a cap. bought_before_approval is the part of spent whose job was submitted before everything the step waits on was approved.
export type StepSpend={spent:Amount;kept:Amount;not_kept:Amount;at_risk:Amount;bought_before_approval:Amount;attempts:number};
export type ShotSpend={spent:Amount;kept:Amount};
export type SpendTotals={spent:Amount;reported:Amount;confirmed:Amount;kept:Amount;not_kept:Amount;at_risk:Amount;before_loop:Amount;untied:Amount};
// What stands against one spending cap: the jobs sessions reported at the steps it covers whose files were placed while it was in force,
// and the charges with no file whose observation names one of those steps and was recorded while it was in force.
export type AllocationSpend={id:string;cap:Amount;spent:Amount;remaining:Amount;attempts_used:number};
// by_step and by_shot name only steps and shots that have a counted job, so a missing entry means nothing was reported there. other_units is present only when a charge in another unit was left out.
export type Spend={unit:typeof SPEND_UNIT;by_step:Record<string,StepSpend>;by_shot:Record<string,ShotSpend>;totals:SpendTotals;allocations:AllocationSpend[];other_units?:string[]};

type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==='string'?v:'';
const own=(o:unknown,key:string):unknown=>isObj(o)&&Object.prototype.hasOwnProperty.call(o,key)?o[key]:undefined;
// Sums are kept in millionths of a credit, as whole numbers of any size.
const SCALE=6,TEN=[1,10,100,1000,10000,100000,1000000].map(n=>BigInt(n)),ZERO=BigInt(0),MOST=BigInt(Number.MAX_SAFE_INTEGER);
// An amount in millionths, or null when it is not a whole number of minor units at a scale from 0 to 6.
export function microOf(raw:unknown):bigint|null{const a=obj(raw),minor=a.amount_minor,scale=a.scale;return typeof minor==='number'&&Number.isSafeInteger(minor)&&minor>=0&&typeof scale==='number'&&Number.isInteger(scale)&&scale>=0&&scale<=SCALE?BigInt(minor)*TEN[SCALE-scale]:null;}
// Back to the shortest exact form with at least two places, the way credits are written.
export function amountOf(value:bigint):Amount{let scale=SCALE;while(scale>2&&value%TEN[1]===ZERO){value=value/TEN[1];scale--;}return {amount_minor:Number(value>MOST?MOST:value),scale};}
// 12.5 for {1250, 2}: digits only, for a sentence or a terminal line.
export function shownAmount(raw:unknown):string{const a=obj(raw),value=microOf(a);if(value===null)return '?';const {amount_minor,scale}=amountOf(value),digits=String(amount_minor).padStart(scale+1,'0'),cut=digits.length-scale;return (digits.slice(0,cut)+'.'+digits.slice(cut)).replace(/\.?0+$/,'');}

type Outcome='kept'|'at_risk'|'not_kept';
// One charge. step is where it is shown: the step its file was first placed at, or failing a file the step its observation names. hashes are the exact files that name it.
// A placement is a moment the job began to stand against a cap, on the server's clock: each time a file that names it was placed, and when an observation that names its step was recorded.
type Job={step:string|null;hashes:string[];amount:bigint;confirmed:boolean;historic:boolean;early:boolean;placements:{step:string;at:number}[]};
const RANK:Record<Outcome,number>={not_kept:0,at_risk:1,kept:2};

// sent_back is the part of not kept that he sent back himself: a job none of whose files was kept or still waits, where he asked for changes on at least one of them.
// A file its session withdrew, or one replaced before he decided, is not kept and was never sent back.
function counted(snapshot:unknown):{spend:Spend;sent_back:Amount}{
 const line=obj(obj(snapshot).line),versions=arr(line.versions).map(obj).filter(v=>str(v.id)&&str(v.node_id)&&str(v.hash)),other=new Set<string>();
 let plan:Node[]=[];try{plan=nodes(line as unknown as Line);}catch{plan=[];}
 const scopes=new Map(plan.map(node=>[node.id,node.scopes])),shotOf=new Map(plan.map(node=>[node.id,node.shot_id||null]));
 // What became of each exact file. He approved it: kept. It is the current version of its step and was neither withdrawn nor sent back: at risk, waiting on him.
 // Anything else was sent back, withdrawn or replaced without his approval: not kept. Bytes he approved anywhere in this commercial are kept wherever they were bought.
 // A file at a step the commercial no longer has, as after its shot left the shot list, is judged by its own decisions: kept when he decided on it and every
 // criterion he decided reads approved, otherwise not kept. Nothing can wait on him there, so it never reads at risk.
 // A version beside its step was never the current one: a take held back under his likeness gate is not kept from the moment it is placed. An option that is not
 // the lead waits with its set: it reads at risk while the current version of its step is of the same set and still waits on him, and is not kept otherwise.
 const fate=new Map<string,Outcome>(),back=new Set<string>(),mine=new Map<string,Outcome>(),setOf=(id:unknown)=>{const record=obj(own(line.candidates,str(id))),set=obj(record.option).set;return typeof set==='string'?set:'';};
 for(const v of versions){
  const latest=new Map<string,string>();for(const raw of arr(line.decisions)){const d=obj(raw);if(d.version_id===v.id&&d.hash===v.hash&&!setAside(raw))for(const scope of arr(d.scopes))if(typeof scope==='string')latest.set(scope,str(d.decision));}
  const wanted=scopes.get(str(v.node_id)),said=[...latest.values()],approved=wanted?wanted.length>0&&wanted.every(scope=>latest.get(scope)==='approved'):said.length>0&&said.every(word=>word==='approved'),rejected=said.includes('changes_requested');
  const withdrawn=str(obj(own(line.candidates,str(v.id))).withdrawn_at).length>0,current=own(line.current,str(v.node_id))===v.id;
  const outcome:Outcome=approved?'kept':wanted&&current&&!rejected&&!withdrawn?'at_risk':'not_kept',hash=str(v.hash);mine.set(str(v.id),outcome);
  if(RANK[outcome]>=RANK[fate.get(hash)||'not_kept'])fate.set(hash,outcome);if(rejected)back.add(hash);
 }
 for(const v of versions){
  const record=obj(own(line.candidates,str(v.id))),lead=own(line.current,str(v.node_id)),set=setOf(v.id);
  if(record.beside==='alternate'&&!str(record.withdrawn_at)&&set&&lead!==v.id&&setOf(lead)===set&&mine.get(str(lead))==='at_risk'&&RANK.at_risk>RANK[fate.get(str(v.hash))||'not_kept'])fate.set(str(v.hash),'at_risk');
 }
 const charge=(raw:unknown):bigint|null=>{const c=obj(raw),unit=str(c.unit),value=microOf(c);if(value===null)return null;if(unit!==SPEND_UNIT){if(/^[A-Z][A-Z0-9_]{1,19}$/.test(unit))other.add(unit);return null;}return value;};
 // The jobs sessions reported, one per provider and job id. A later file that names a job already reported, as when one generation gives two stills or a
 // file is withdrawn and offered again, adds a placement and its own bytes to that job and can only raise the charge. The job stays at the step it was
 // first placed at, and it was made before the loop only if every file that names it says so.
 // Every charge counted here is in HF, the credits of one provider, and a provider's name is typed freely. So a later file that names a job id already
 // reported under another spelling of the provider is that job: it is found by its job id when exactly one reported job carries it, and the spelling is
 // remembered as another name of the same job for the readings below.
 const jobs=new Map<string,Job>(),alias=new Map<string,Job>(),loose:Job[]=[];
 const idOf=(key:string)=>key.slice(key.indexOf('\n')+1),sameId=(id:string):Job|undefined=>{const found=[...jobs].filter(([at])=>idOf(at)===id);return found.length===1?found[0][1]:undefined;};
 for(const v of versions){
  const record=obj(own(line.candidates,str(v.id))),job=obj(record.job),provider=str(job.provider),id=str(job.job_id);if(!isObj(record.job)||!provider||!id)continue;
  const amount=charge(job.charge);if(amount===null)continue;
  const key=provider+'\n'+id,had=jobs.get(key)||alias.get(key)||sameId(id),step=str(v.node_id),placed={step,at:Date.parse(str(v.created_at))},early=record.bought_before_approval===true;
  if(!had){jobs.set(key,{step,hashes:[str(v.hash)],amount,confirmed:false,historic:job.historic===true,early,placements:[placed]});continue;}
  if(!jobs.has(key))alias.set(key,had);
  had.hashes.push(str(v.hash));had.placements.push(placed);if(amount>had.amount)had.amount=amount;had.historic=had.historic&&job.historic===true;had.early=had.early||(early&&step===had.step);
 }
 // A paid file a session recorded as superseded, never placed (relayed-records.ts): its job, at the step it was bought for, from the moment it was recorded. A
 // job a placed file already names takes it as one more file of that job, so one job is never counted twice.
 for(const raw of arr(line.superseded)){
  const r=obj(raw),job=obj(r.job),provider=str(job.provider),id=str(job.job_id),step=str(r.step),hash=str(obj(r.file).sha256);if(!provider||!id||!step)continue;
  const amount=charge(job.charge);if(amount===null)continue;
  const key=provider+'\n'+id,had=jobs.get(key)||alias.get(key)||sameId(id),placed={step,at:Date.parse(str(r.at))};
  if(!had){jobs.set(key,{step,hashes:hash?[hash]:[],amount,confirmed:false,historic:false,early:false,placements:[placed]});continue;}
  if(hash)had.hashes.push(hash);had.placements.push(placed);if(amount>had.amount)had.amount=amount;
 }
 // What the provider's own receipts showed. For a job named more than once, a confirmed charge is taken first and then the newest reading.
 // A reading with no job id is known by the exact file it made, one reading for each provider and file. One that names neither a job nor a file stands alone.
 // Newer is judged by the moment itself, whatever zone each time was written in. A time that cannot be read never displaces one that can.
 const seen=new Map<string,Obj>(),sure=(x:Obj)=>obj(x.charge).confirmed===true,when=(x:Obj)=>Date.parse(str(x.observed_at));
 const better=(o:Obj,had:Obj)=>(sure(o)&&!sure(had))||(sure(o)===sure(had)&&(when(o)>when(had)||(Number.isNaN(when(had))&&!Number.isNaN(when(o)))));
 for(const raw of arr(obj(line.evidence).provider_observations)){
  // A reading that carries no charge in credits says nothing about one, so it never stands in for a reading that does.
  const o=obj(raw),provider=str(o.provider),id=str(o.job_id),made=str(o.output_hash),amount=charge(o.charge);if(!provider||amount===null)continue;
  if(!id&&!made){loose.push(observed(o,amount));continue;}
  const key=provider+'\n'+(id||'\n'+made),had=seen.get(key);
  if(!had||better(o,had))seen.set(key,o);
 }
 // An observation is tied to the step of the exact file its job made. With no such file it is tied to the step it names, when the plan has that step.
 // Only one that names its step stands against a cap, from the moment it was recorded here.
 function observed(o:Obj,amount:bigint):Job{const hash=str(o.output_hash),at=[...versions].reverse().find(v=>hash&&v.hash===hash),named=scopes.has(str(o.node_id))?str(o.node_id):null,step=at?str(at.node_id):named;return {step,hashes:hash?[hash]:[],amount,confirmed:obj(o.charge).confirmed===true,historic:false,early:false,placements:step&&named?[{step,at:Date.parse(str(o.created_at))}]:[]};}
 // The job a session reported that a reading belongs to: the one with its provider and job id. Failing that, the exact file the reading names settles it.
 // A provider's name is typed freely on both sides, so a reading whose job id a session reported on that file under another spelling is that job. A reading
 // with no job id is the one job of its provider that a session reported on that file. Where no single job answers, the reading is a job of its own.
 const reportedFor=(key:string,o:Obj):Job|undefined=>{
  const named=jobs.get(key)||alias.get(key),provider=str(o.provider),id=str(o.job_id),made=str(o.output_hash);if(named||!made)return named;
  const on=[...new Set([...jobs,...alias].filter(([at,job])=>job.hashes.includes(made)&&(id?at.endsWith('\n'+id):at.startsWith(provider+'\n'))).map(([,job])=>job))];return on.length===1?on[0]:undefined;
 };
 // Readings that carry a job id are settled first, each remembered with the job it turned out to be. A reading with no job id that no reported job answers
 // is then the job of the one reading of its provider that names the same file and does carry a job id: one output read twice is one job and one try.
 // Its charge is taken only where it outranks that reading: a confirmed charge over an unconfirmed one, and failing that the newer. Where no single reading answers, it is a job of its own.
 const settled:{reading:Obj;job:Job;reported:boolean}[]=[],waiting:[Obj,bigint][]=[];
 for(const [key,o] of seen){
  const reported=reportedFor(key,o),amount=charge(o.charge);if(amount===null)continue;
  // A receipt outranks what the session reported. An unconfirmed reading of a job the session already reported changes no amount.
  // Where the reading stood against a cap before a file was offered for the job, it still does.
  if(reported){if(sure(o)){reported.amount=amount;reported.confirmed=true;}reported.placements.push(...observed(o,amount).placements);if(str(o.job_id))settled.push({reading:o,job:reported,reported:true});}
  else if(str(o.job_id)){const job=observed(o,amount);loose.push(job);settled.push({reading:o,job,reported:false});}
  else waiting.push([o,amount]);
 }
 for(const [o,amount] of waiting){
  const same=settled.filter(x=>str(x.reading.provider)===str(o.provider)&&str(x.reading.output_hash)===str(o.output_hash)),at=same.length===1?same[0]:null;
  if(!at){loose.push(observed(o,amount));continue;}
  if(better(o,at.reading)&&(sure(o)||!at.reported)){at.job.amount=amount;at.job.confirmed=sure(o);}
  at.job.placements.push(...observed(o,amount).placements);
 }
 // What became of a job is the best that became of any file that names it: one file sent back and another approved is credits kept.
 const outcomeOf=(job:Job):Outcome=>job.hashes.reduce<Outcome>((best,hash)=>{const one=fate.get(hash)||'not_kept';return RANK[one]>RANK[best]?one:best;},'not_kept');
 const zero=():Record<'spent'|'kept'|'not_kept'|'at_risk'|'early',bigint>=>({spent:ZERO,kept:ZERO,not_kept:ZERO,at_risk:ZERO,early:ZERO});
 const steps=new Map<string,ReturnType<typeof zero>&{attempts:number}>(),total={spent:ZERO,reported:ZERO,confirmed:ZERO,kept:ZERO,not_kept:ZERO,at_risk:ZERO,before_loop:ZERO,untied:ZERO};
 let sent=ZERO;
 for(const job of [...jobs.values(),...loose]){
  total.spent+=job.amount;if(job.confirmed)total.confirmed+=job.amount;else total.reported+=job.amount;
  // Work made before the commercial entered review, and a charge no file of this commercial answers for, each stand apart.
  if(job.historic){total.before_loop+=job.amount;continue;}
  if(!job.step){total.untied+=job.amount;continue;}
  const outcome=outcomeOf(job),at=steps.get(job.step)||{...zero(),attempts:0};steps.set(job.step,at);
  at.spent+=job.amount;at[outcome]+=job.amount;total[outcome]+=job.amount;if(job.amount>ZERO)at.attempts++;if(job.early)at.early+=job.amount;
  if(outcome==='not_kept'&&job.hashes.some(hash=>back.has(hash)))sent+=job.amount;
 }
 const by_step:Spend['by_step']={},shots=new Map<string,{spent:bigint;kept:bigint}>();
 for(const [id,at] of steps){
  by_step[id]={spent:amountOf(at.spent),kept:amountOf(at.kept),not_kept:amountOf(at.not_kept),at_risk:amountOf(at.at_risk),bought_before_approval:amountOf(at.early),attempts:at.attempts};
  const shot=shotOf.has(id)?shotOf.get(id):id.includes(':')?id.slice(0,id.lastIndexOf(':')):null;
  if(shot){const sum=shots.get(shot)||{spent:ZERO,kept:ZERO};sum.spent+=at.spent;sum.kept+=at.kept;shots.set(shot,sum);}
 }
 // A cap counts the jobs sessions reported at its steps whose files were placed from the moment it was set until it ended, and the charges with no file
 // that name one of its steps and were recorded in that time. A job is counted once, in full, while any placement of it is at a step the cap covers
 // inside that time, so a second file that names the job elsewhere never takes it out of a cap. Work made before the loop is outside it, and so is a charge that names no step.
 const allocations:AllocationSpend[]=[];
 for(const raw of arr(line.allocations)){
  const a=obj(raw),id=str(a.id),cap=obj(a.cap).unit===SPEND_UNIT?microOf(a.cap):null,from=Date.parse(str(a.set_at)),until=a.ended_at===null?Infinity:Date.parse(str(a.ended_at)),named=a.steps==='all'?null:arr(a.steps);
  if(!id||cap===null||!Number.isFinite(from)||Number.isNaN(until)||(a.steps!=='all'&&!Array.isArray(a.steps)))continue;
  let spent=ZERO,attempts_used=0;
  for(const job of [...jobs.values(),...loose])if(!job.historic&&job.placements.some(placed=>(named===null||named.includes(placed.step))&&placed.at>=from&&placed.at<until)){spent+=job.amount;if(job.amount>ZERO)attempts_used++;}
  allocations.push({id,cap:amountOf(cap),spent:amountOf(spent),remaining:amountOf(cap>spent?cap-spent:ZERO),attempts_used});
 }
 return {spend:{
  unit:SPEND_UNIT,by_step,by_shot:Object.fromEntries([...shots].map(([id,sum])=>[id,{spent:amountOf(sum.spent),kept:amountOf(sum.kept)}])),
  totals:{spent:amountOf(total.spent),reported:amountOf(total.reported),confirmed:amountOf(total.confirmed),kept:amountOf(total.kept),not_kept:amountOf(total.not_kept),at_risk:amountOf(total.at_risk),before_loop:amountOf(total.before_loop),untied:amountOf(total.untied)},
  allocations,...(other.size?{other_units:[...other].sort()}:{})
 },sent_back:amountOf(sent)};
}
export const spendFor=(snapshot:unknown):Spend=>counted(snapshot).spend;
// The same figures with what he sent back beside them, for the line under the bar. The shape of spendFor is left as it was.
export const spendWithSentBack=(snapshot:unknown):{spend:Spend;sent_back:Amount}=>counted(snapshot);
