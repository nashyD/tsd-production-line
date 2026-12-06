// Side by side: which stills the compare view offers and in what order, the pairs of neighbours it steps through, where it opens, how
// each side is named, when flicker and wipe are offered, and the one request a note made there sends. Pure: no server, no browser, no network.
import assert from 'node:assert/strict';
import {importTs} from '../scripts/production-line/load-ts.mjs';
const K=await importTs('lib/production-line/compare.ts');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),sha=n=>String(n).repeat(64).slice(0,64);
// Five shots in his edit order. Shot 3 has no still yet; shot 4 has three versions (one earlier, one held back beside it, the current); shot 5's bytes are not stored.
const version=(n,shot,number,mime='image/png')=>({id:id(n),node_id:shot+':reference',number,asset_id:'asset-'+n,hash:sha(n%10),mime,name:'v'+number+'.png'});
const versions=[version(1,'A',1),version(2,'B',1),version(3,'D',1),version(4,'D',2),version(5,'D',3),version(6,'E',1),version(7,'A',2,'video/mp4')];
const snapshot={line:{shots:[{id:'A',title:'Opening'},{id:'B',title:'Desk'},{id:'C',title:'Hallway'},{id:'D',title:'Kitchen'},{id:'E',title:'Door'}],versions,
 current:{'A:reference':id(1),'B:reference':id(2),'D:reference':id(5),'E:reference':id(6)},candidates:{[id(4)]:{beside:'held_back'}}},
 assets:versions.filter(v=>v.id!==id(6)).map(v=>({id:v.asset_id,available:true,playback_url:'/media/'+v.asset_id})),
 steps:[{id:'A:reference',state:'approved'},{id:'B:reference',state:'review'},{id:'C:reference',state:'ready'},{id:'D:reference',state:'changes_requested'},{id:'E:reference',state:'review'}]};
const shots=K.compareShots(snapshot);
assert.deepEqual(shots.map(s=>[s.number,s.shot_id,s.state,s.current?.version_id||null,s.versions.map(v=>v.number)]),[[1,'A','approved',id(1),[1]],[2,'B','review',id(2),[1]],[3,'C','ready',null,[]],[4,'D','changes_requested',id(5),[1,2,3]],[5,'E','review',null,[]]],'Edit order, only stored images, oldest first');
assert.deepEqual(shots[3].versions.map(v=>[v.number,v.current,v.beside]),[[1,false,null],[2,false,'held_back'],[3,true,null]]);
assert.equal(shots[0].current.url,'/media/asset-1');

// The pairs of neighbours that both have a still: 1→2, then 2→4 (shot 3 has none yet), and shot 5's bytes are not stored.
const side=(shot,n)=>({step_id:shot+':reference',version_id:id(n)});
assert.deepEqual(K.comparePairs(shots),[[side('A',1),side('B',2)],[side('B',2),side('D',5)]]);
// Where it opens: a still beside the shot before it, the first shot beside the one after it, a shot with no neighbour beside its own earlier version.
assert.deepEqual(K.openingPair(shots,'B:reference'),[side('A',1),side('B',2)]);
assert.deepEqual(K.openingPair(shots,'A:reference'),[side('A',1),side('B',2)]);
assert.deepEqual(K.openingPair(shots,'D:reference',id(3)),[side('B',2),side('D',3)],'An earlier version being looked at opens beside the shot before it');
assert.equal(K.openingPair(shots,'C:reference'),null);
{const lone=K.compareShots({...snapshot,line:{...snapshot.line,shots:[{id:'D',title:'Kitchen'}]}});assert.deepEqual(K.openingPair(lone,'D:reference'),[side('D',3),side('D',5)],'Alone, beside its last earlier version that stood at the step');}
// Stepping: on through the pairs and back, nothing past either end, and from a pair he set by hand, the neighbours around its right side.
const [first,second]=K.comparePairs(shots);
assert.deepEqual(K.stepPair(shots,...first,1),second);assert.equal(K.stepPair(shots,...second,1),null);assert.deepEqual(K.stepPair(shots,...second,-1),first);assert.equal(K.stepPair(shots,...first,-1),null);
assert.equal(K.pairIndex(K.comparePairs(shots),side('D',3),side('B',2)),-1);assert.deepEqual(K.stepPair(shots,side('D',3),side('B',2),1),first);
// Each side in his words.
assert.equal(K.sideWords(shots,side('D',5)),'Shot 4 · Kitchen v3');assert.equal(K.sideWords(shots,side('D',4)),'Shot 4 · Kitchen v2 (held back)');assert.equal(K.sideWords(shots,side('D',3)),'Shot 4 · Kitchen v1 (earlier)');assert.equal(K.sideWords(shots,side('E',6)),'Nothing chosen');
// Flicker and wipe only for the same shape.
assert.equal(K.sameAspect({w:1920,h:1080},{w:1280,h:720}),true);assert.equal(K.sameAspect({w:1920,h:1080},{w:1080,h:1920}),false);assert.equal(K.sameAspect({w:1920,h:1080},{w:1920,h:1090}),false);assert.equal(K.sameAspect(null,{w:1,h:1}),false);
// A note from the compare view: his own review action on the version at that step, pinned where he tapped, saying what it was seen beside.
const asked=K.compareRequest(shots,side('D',5),side('B',2),'  The mug moved to the left side  ',{x:.25,y:.6},true);
assert.deepEqual(asked,{action:'review',version_id:id(5),hash:sha(5),decision:'changes_requested',scopes:[],note:'The mug moved to the left side Seen beside Shot 2 · Desk v1.',watched_entire:false,heard_audio:false,marks:[{text:'The mug moved to the left side Seen beside Shot 2 · Desk v1.',blocking:true,x:.25,y:.6}]});
assert.equal(K.compareRequest(shots,side('D',5),side('B',2),'No pin, just words',null,true).marks,undefined);
assert.equal(K.compareRequest(shots,side('D',3),side('B',2),'An earlier version takes no request',null,true),null,'Only the version at its step can be sent back');
assert.equal(K.compareRequest(shots,side('D',5),side('B',2),'   ',null,true),null);
assert.equal(K.compareRequest(shots,side('D',5),side('B',2),'x'.repeat(5000),null,true).note.length<=4000,true);
console.log('PASS: compare. Stills in edit order, stored images only, versions oldest first with what stands beside the step; pairs of neighbours that both have a still; it opens beside the shot before, the first beside the one after, a lone shot beside its earlier version; arrows step through the pairs and stop at the ends; each side named in his words; flicker and wipe only for the same shape; a note sends his own review action on the version at that step, pinned, saying what it was seen beside');
