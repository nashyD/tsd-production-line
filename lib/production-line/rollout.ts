// Per-project rollout of the production line. This file is the source-controlled
// ceiling: a project that is not listed here can never open the new workflow,
// whatever the database says. The current stage lives in D1 and only moves by an
// explicit, audited owner action, one step at a time.
import type {RegistrationDraft} from './registrations';
export const rolloutStages=['disabled','intake','review'] as const;
export type RolloutStage=typeof rolloutStages[number];
// legacy_ids: the request IDs of the line that predates per-commercial prefixes (the test suite's pilot alone). Every other commercial's IDs carry its own
// prefix, whatever stage it starts in, so no two commercials can ever share a request ID.
// title: given for a commercial registered without a workbench record; the line makes that record itself on first use (registered-project.ts).
// setup: owner, speech and the first shot list for a commercial registered with them, saved once as his Settings save (registered-setup.ts), with the
// words he said them in. A commercial without it waits for his Settings form as before.
export type RegisteredSetup={owner:string;speech_required:boolean;shots:readonly {id:string;title:string}[];his_words:string;said_at:string};
// one_animatic: the commercial is on the one-Animatic layout, saved once on its first read with the words he asked for it in.
export type OneAnimaticWords={his_words:string;said_at:string};
// review_since: when a commercial registered straight into review went on the line, so a job made before that is work from before the
// loop. It stands for the stage row a stage move writes, and only while the commercial has none: the time its release went live for one in this list, his
// approval for one registered on the Site. A stage row, once written, is the time that counts.
export type ProjectPolicy={ceiling:RolloutStage;default_stage:RolloutStage;validation:boolean;legacy_ids?:true;title?:string;setup?:RegisteredSetup;one_animatic?:OneAnimaticWords;review_since?:string};
// The words the one-Animatic layout is recorded with when a commercial is put on it: the scene and voice steps are folded into the Animatic step, so
// the whole sequence is reviewed in one place. Every commercial registered from here on starts on this layout.
export const ONE_ANIMATIC_WORDS:OneAnimaticWords={his_words:'Put the scene and voice steps onto the Animatic stage, so the whole sequence is reviewed in one place.',said_at:'2026-10-26T17:17:49Z'};
// THE COMMERCIALS THIS COPY KNOWS. A commercial is listed here, or registered on the site: a producing session drafts it through the paired link of a
// commercial its token already holds, and the owner approves the draft with one tap (lib/production-line/registrations.ts), with no release needed.
// The demo below is the commercial a fresh copy starts with, so there is a commercial to review, a link to pair and a commercial to register others through.
// Add a commercial of your own here (as a release) or register it on the site.
export const DEMO_POLICY:Readonly<Record<string,ProjectPolicy>>={
  'demo':{ceiling:'review',default_stage:'review',validation:false,title:'Demo · Coffee shop · Morning Pour',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Demo producer',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-11-07T12:00:00Z',shots:[
    {id:'S1',title:'Wide, main street before dawn'},{id:'S2',title:'The corner shop, lights on'},{id:'S3',title:'The block opens up'},{id:'S4',title:'End card'}]}},
};
// THE TEST SUITE'S COMMERCIALS. Synthetic records the suites under tests/ read, listed only where TSDPL_FIXTURE_COMMERCIALS=1 is set on a server that is not
// on Vercel (npm test sets it). "pilot" is the commercial a link with no project_id opens, and keeps its review media in the shared assets table.
const FIXTURE_POLICY:Readonly<Record<string,ProjectPolicy>>={
  'pilot':{ceiling:'review',default_stage:'review',validation:true,legacy_ids:true,title:'Dr. Reed · Fourth concept'},
  'sample-a':{ceiling:'review',default_stage:'disabled',validation:false,title:'Sample A'},
  'cove':{ceiling:'review',default_stage:'disabled',validation:false,title:'Sample B commercial'},
  'c7dfe77f-7cd4-4ff1-90c5-07e8dc1e97fd':{ceiling:'review',default_stage:'disabled',validation:false},
  '0c33b0da-bb8d-401b-b2b3-94fa86ca1cbf':{ceiling:'review',default_stage:'disabled',validation:false},
  '11f5fc01-acb5-4b0d-a9e4-dd67e4fe309f':{ceiling:'review',default_stage:'disabled',validation:false},
  'f70a89f5-1884-4a58-8ee3-2dbaf44b4e39':{ceiling:'review',default_stage:'review',validation:false,title:'Sample · Series A · Episode 2',
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-10-20T02:31:48Z',shots:[
    {id:'S01',title:'Shot 1'},{id:'S02',title:'Shot 2'},{id:'S03',title:'Shot 3'},{id:'S04',title:'Shot 4'},
    {id:'S05',title:'Shot 5'},{id:'S06',title:'Shot 6'},{id:'S07',title:'Shot 7'},{id:'S08',title:'Shot 8'},
    {id:'S09',title:'Shot 9'},{id:'S10',title:'Shot 10'},{id:'S11',title:'Shot 11'}]}},
  '6141ea81-07b3-4e7b-841d-c2b415fac700':{ceiling:'review',default_stage:'review',validation:false,title:'Sample · Series B · Episode 10',
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-10-22T21:59:00Z',shots:[
    {id:'S01',title:'Shot 1'},{id:'S02',title:'Shot 2'},{id:'S03',title:'Shot 3'},{id:'S04',title:'Shot 4'},
    {id:'S05',title:'Shot 5'},{id:'S06',title:'Shot 6'}]}},
  'b90b987b-3dd4-4787-9baa-7aa68c6c8c51':{ceiling:'review',default_stage:'review',validation:false,title:'Sample · Series A · Episode 3',
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-10-22T23:00:00Z',shots:[
    {id:'S1',title:'Shot 1'},{id:'S2',title:'Shot 2'},{id:'S3',title:'Shot 3'},{id:'S4',title:'Shot 4'},
    {id:'S5',title:'Shot 5'},{id:'S6',title:'Shot 6'}]}},
  '715b3745-ffdf-4635-a5cd-a906dcda20dd':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-10-25T18:17:00-04:00',title:'Sample · Website spot · The Walk',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-10-25T21:19:27Z',shots:[
    {id:'S1-wide',title:'Shot 1, wide'},{id:'S1-tall',title:'Shot 1, tall'},{id:'S2-wide',title:'Shot 2, wide'},{id:'S2-tall',title:'Shot 2, tall'},
    {id:'S3-wide',title:'Shot 3, wide'},{id:'S3-tall',title:'Shot 3, tall'}]}},
  'b3c0aa4a-1da1-4ef6-a1c7-648c6283c589':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-10-26T10:48:00-04:00',title:'Sample · Office spot · Thirty Seconds',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-10-26T14:02:27Z',shots:[
    {id:'S01-wide',title:'Shot 1, wide'},{id:'S01-tall',title:'Shot 1, tall'},{id:'S02-wide',title:'Shot 2, wide'},{id:'S02-tall',title:'Shot 2, tall'},
    {id:'S03-wide',title:'Shot 3, wide'},{id:'S03-tall',title:'Shot 3, tall'},{id:'S04-wide',title:'Shot 4, wide'},{id:'S04-tall',title:'Shot 4, tall'},
    {id:'S05-wide',title:'Shot 5, wide'},{id:'S05-tall',title:'Shot 5, tall'},{id:'S06-wide',title:'Shot 6, wide'},{id:'S06-tall',title:'Shot 6, tall'},
    {id:'S07-wide',title:'Shot 7, wide'},{id:'S07-tall',title:'Shot 7, tall'},{id:'S08-wide',title:'Shot 8, wide'},{id:'S08-tall',title:'Shot 8, tall'},
    {id:'S09-wide',title:'Shot 9, wide'},{id:'S09-tall',title:'Shot 9, tall'},{id:'S10-wide',title:'Shot 10, wide'},{id:'S10-tall',title:'Shot 10, tall'}]}},
  '6a51e856-2b55-492f-9f02-bee5665aadc6':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-10-27T16:52:00-04:00',title:'Sample · Founder ad · One at a Time',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-10-27T19:38:03Z',shots:[
    {id:'T1',title:'Take 1'},{id:'T2',title:'Take 2'},{id:'T3',title:'Take 3'},{id:'T4',title:'Take 4'}]}},
  '745abb9a-6845-4a8b-8dd0-c68cd081cc7f':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-11-03T14:00:00-05:00',title:'Sample · Holiday tip · The Fryer',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-11-03T18:12:26Z',shots:[
    {id:'S1',title:'Shot 1'},{id:'S2',title:'Shot 2'},{id:'S3',title:'Shot 3'},{id:'S4',title:'Shot 4'},
    {id:'S5',title:'Shot 5'},{id:'S6',title:'Shot 6'},{id:'S7a',title:'Shot S7a'},{id:'S7b',title:'Shot S7b'},
    {id:'S8',title:'Shot 8'},{id:'S9',title:'Shot 9'}]}},
  '8b01db37-0a9c-40eb-b1f4-384698e04978':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-11-04T10:24:00-05:00',title:'Sample · Around Town · Lights',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-11-04T13:24:30Z',shots:[
    {id:'S1',title:'Shot 1'},{id:'S2a',title:'Shot S2a'},{id:'S2b',title:'Shot S2b'},{id:'S3',title:'Shot 3'},
    {id:'S4',title:'Shot 4'},{id:'S5',title:'Shot 5'},{id:'S6a',title:'Shot S6a'},{id:'S6b',title:'Shot S6b'},
    {id:'S7',title:'Shot 7'}]}},
  '2409c27a-1033-4605-93be-247e186b208c':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-11-04T10:24:00-05:00',title:'Sample · Around Town · The Dog',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-11-04T13:24:30Z',shots:[
    {id:'S1',title:'Shot 1'},{id:'S2',title:'Shot 2'},{id:'S3',title:'Shot 3'},{id:'S4',title:'Shot 4'},
    {id:'S5',title:'Shot 5'},{id:'S6a',title:'Shot S6a'},{id:'S6b',title:'Shot S6b'},{id:'S7',title:'Shot 7'}]}},
  'c9750533-652a-43e2-9205-08a213938195':{ceiling:'review',default_stage:'review',validation:false,review_since:'2026-11-04T10:24:00-05:00',title:'Sample · Around Town · The Car Wash',one_animatic:ONE_ANIMATIC_WORDS,
   setup:{owner:'Sam Rivera',speech_required:true,his_words:'Yes to the shot list as listed.',said_at:'2026-11-04T13:24:30Z',shots:[
    {id:'S1',title:'Shot 1'},{id:'S2',title:'Shot 2'},{id:'S3',title:'Shot 3'},{id:'S4',title:'Shot 4'},
    {id:'S5',title:'Shot 5'},{id:'S6',title:'Shot 6'},{id:'S7a',title:'Shot S7a'},{id:'S7b',title:'Shot S7b'},
    {id:'S8',title:'Shot 8'}]}},
};
const fixturesOn=typeof process!=='undefined'&&!!process.env&&process.env.TSDPL_FIXTURE_COMMERCIALS==='1'&&!process.env.VERCEL;
export const PROJECT_POLICY:Readonly<Record<string,ProjectPolicy>>=fixturesOn?{...DEMO_POLICY,...FIXTURE_POLICY}:DEMO_POLICY;
// DELIVERED. A delivered commercial is off review for good: the line reads it as not open, so no producer's gate opens; every write to it is refused;
// and its page shows every step, file, note and decision to read, marked Delivered. Nothing is deleted. Reopening one is a release on the owner's word.
// Commercials registered on the site are marked Delivered with the owner's own tap instead (see deliveredOnSite below).
export type Delivered={on:string;his_words:string};
const DELIVERED_ON:Delivered={on:'2026-10-25T15:37:00-04:00',his_words:'Mark these commercials Delivered, read only with their history readable.'};
const FIXTURE_DELIVERED:Readonly<Record<string,Delivered>>={
  'pilot':DELIVERED_ON,'sample-a':DELIVERED_ON,'cove':DELIVERED_ON,'c7dfe77f-7cd4-4ff1-90c5-07e8dc1e97fd':DELIVERED_ON,'0c33b0da-bb8d-401b-b2b3-94fa86ca1cbf':DELIVERED_ON,'11f5fc01-acb5-4b0d-a9e4-dd67e4fe309f':DELIVERED_ON,'f70a89f5-1884-4a58-8ee3-2dbaf44b4e39':DELIVERED_ON,'6141ea81-07b3-4e7b-841d-c2b415fac700':DELIVERED_ON,'b90b987b-3dd4-4787-9baa-7aa68c6c8c51':{on:'2026-10-26T11:52:00-04:00',his_words:'Mark it Delivered.'},
};
export const DELIVERED:Readonly<Record<string,Delivered>>=fixturesOn?FIXTURE_DELIVERED:{};
export const deliveredOf=(projectId:string):Delivered|null=>Object.prototype.hasOwnProperty.call(DELIVERED,projectId)?DELIVERED[projectId]:Object.prototype.hasOwnProperty.call(deliveredOnSite,projectId)?deliveredOnSite[projectId]:null;
// What a Delivered tap of his on a commercial registered on the Site records as its words: the tap is his, and it carries no sentence of its own.
export const DELIVERED_TAP_WORDS='Marked Delivered with his own tap on the commercial\'s page';
export const DELIVERED_SAYS='Delivered. This commercial is read only: every step, file, note and decision stays here to read, and nothing is changed or added. Reopening it is a release on the owner\'s word.';
// REGISTERED ON THE SITE. A commercial a session drafted on the owner's words and he approved on his own page, read beside the list above with
// the same fields, so registering one needs no release. The server sets them from one read before it answers (server/production-line/registration-store.ts);
// a page in the browser holds none here and is told of them by the server. A registered row never stands in for a commercial named above.
// delivered: those of them he marked Delivered with his own tap, read exactly as the delivered commercials below are.
let registered:Readonly<Record<string,ProjectPolicy>>=Object.freeze({}),deliveredOnSite:Readonly<Record<string,Delivered>>=Object.freeze({});
const notListed=([id]:[string,unknown])=>!Object.prototype.hasOwnProperty.call(PROJECT_POLICY,id);
export const useRegistered=(policies:Readonly<Record<string,ProjectPolicy>>,delivered:Readonly<Record<string,Delivered>>={}):void=>{registered=Object.freeze(Object.fromEntries(Object.entries(policies).filter(notListed)));deliveredOnSite=Object.freeze(Object.fromEntries(Object.entries(delivered).filter(notListed).filter(([id])=>Object.prototype.hasOwnProperty.call(registered,id))));};
// The policy an approved registration gives: opened in review on one Animatic, with its setup saved once on the first signed-in read, as releases W and Y did.
export const registeredPolicy=(draft:RegistrationDraft,his_words:string,said_at:string,approved_at:string|null):ProjectPolicy=>({ceiling:'review',default_stage:'review',validation:false,title:draft.title,one_animatic:ONE_ANIMATIC_WORDS,...(approved_at?{review_since:approved_at}:{}),
 setup:{owner:draft.owner,speech_required:draft.speech_required,his_words,said_at,shots:draft.shots.map(shot=>({id:shot.id,title:shot.title}))}});
export const policyFor=(projectId:string):ProjectPolicy|null=>Object.prototype.hasOwnProperty.call(PROJECT_POLICY,projectId)?PROJECT_POLICY[projectId]:Object.prototype.hasOwnProperty.call(registered,projectId)?registered[projectId]:null;
// Every commercial the line knows: the list above, then those registered on the Site.
export const listedIds=():string[]=>[...Object.keys(PROJECT_POLICY),...Object.keys(registered)];
// Whether a commercial is listed by its approved registration on the Site rather than by the list above.
export const registeredOnSite=(projectId:string):boolean=>!Object.prototype.hasOwnProperty.call(PROJECT_POLICY,projectId)&&Object.prototype.hasOwnProperty.call(registered,projectId);
export const stageRank=(stage:RolloutStage)=>rolloutStages.indexOf(stage);
export const isStage=(value:unknown):value is RolloutStage=>typeof value==='string'&&(rolloutStages as readonly string[]).includes(value);
export const lowerStage=(a:RolloutStage,b:RolloutStage)=>stageRank(a)<=stageRank(b)?a:b;
// Evidence intake records what already exists. It cannot create a review
// version, a decision, an assembly, a release, a reservation or a job.
// An account reading is a report of what a Higgsfield account showed. It belongs to the account and touches no commercial's record, so it is taken whenever a line is open.
export const intakeActions:ReadonlySet<string>=new Set(['record_source','record_source_claim','source_note','record_provider_observation','cancel_request','record_account_reading','relay_account_reading']);
export function actionAllowed(stage:RolloutStage,mode:'pilot'|'validation',action:string) {
  if(stage==='disabled') return false;
  if(mode==='validation'||stage==='review') return true;
  return intakeActions.has(action);
}
// Request IDs are one global key space in storage. Binding every non-default
// project's IDs to its own prefix makes a cross-project collision, replay or
// existence probe impossible by construction.
export const eventPrefix=(projectId:string)=>projectId+':';
export function eventIdAllowed(projectId:string,eventId:string) {
  const own=eventPrefix(projectId);
  if(policyFor(projectId)?.legacy_ids!==true) return eventId.startsWith(own)&&eventId.length>own.length;
  return !listedIds().some(other=>other!==projectId&&eventId.startsWith(eventPrefix(other)))&&!eventId.startsWith('rollout:');
}
// The one place a client mints request IDs, so they always satisfy eventIdAllowed.
export const newEventId=(projectId:string)=>(policyFor(projectId)?.legacy_ids===true?'':eventPrefix(projectId))+crypto.randomUUID();
export const rolloutEventPrefix=(projectId:string)=>'rollout:'+projectId+':';
export const newRolloutEventId=(projectId:string)=>rolloutEventPrefix(projectId)+crypto.randomUUID();
export const stageLabel:Record<RolloutStage,string>={disabled:'Not enabled',intake:'Evidence intake',review:'Review'};
