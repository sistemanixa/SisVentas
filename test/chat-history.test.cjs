'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{create}=require('../js/core/chat-history');
function setup(){
 let data=Object.fromEntries(Array.from({length:9},(_,i)=>['m'+i,{ts:i<3?1:i,texto:'texto '+i}])),queries=[],subscriptions=[],requests=[],events=[],reads=0;
 const snapshot=value=>({val:()=>structuredClone(value)}),resolve=q=>{if(typeof q==='string')return data[q.split('/').at(-1)]??null;let rows=Object.entries(data).sort((a,b)=>a[1].ts-b[1].ts||a[0].localeCompare(b[0]));const cursor=q.parts.find(p=>p.kind==='end');if(cursor)rows=rows.filter(([key,row])=>row.ts<cursor.ts||row.ts===cursor.ts&&key<cursor.key);return Object.fromEntries(rows.slice(-q.parts.find(p=>p.kind==='limit').size));};
 const user={uid:'u'},root={fbDB:{},currentUserUid:'u',fbAuth:{currentUser:user},SVChatReadModel:{paths:c=>({body:'sv_chat/'+c})},fbRef:(_,p)=>p,fbQuery:(ref,...parts)=>({ref,parts}),fbOrderByChild:f=>({kind:'order',field:f}),fbEndBefore:(ts,key)=>({kind:'end',ts,key}),fbLimitToLast:size=>({kind:'limit',size}),fbGet:async q=>{requests.push(q);return snapshot(resolve(q));},fbOnValue:(q,next)=>{queries.push(q);const sub={q,next,active:true};subscriptions.push(sub);next(snapshot(resolve(q)));return ()=>{sub.active=false;};},SVDataReadiness:{begin:()=>({ready:()=>reads++,cancel:()=>{},error:()=>{}})}};
 const api=create(root),watch=api.watch('general',(snap,state)=>events.push({data:snap.val(),...state}),e=>{throw e;},3);
 return {root,user,watch,queries,subscriptions,requests,events,get data(){return data;},get reads(){return reads;},notify(){for(const s of subscriptions.slice())if(s.active)s.next(snapshot(resolve(s.q)));},replace(next){data=next;}};
}
test('opening loads a bounded latest page, never the unbounded root',()=>{const f=setup();assert.equal(Object.keys(f.events.at(-1).data).length,3);assert.equal(f.queries.length,1);assert.deepEqual(f.queries[0].parts,[{kind:'order',field:'ts'},{kind:'limit',size:3}]);assert.equal(f.requests.length,0);f.watch.stop();});
test('older pages use timestamp and key cursor, preserve equal timestamps and exhaust exactly',async()=>{const f=setup();await f.watch.older();await f.watch.older();await f.watch.older();assert.equal(Object.keys(f.events.at(-1).data).length,9);assert.equal(f.events.at(-1).hasOlder,false);assert.equal(f.reads,3);assert.deepEqual(f.requests[1].parts.find(p=>p.kind==='end'),{kind:'end',ts:3,key:'m3'});assert.equal(f.events.at(-1).older,true);f.watch.stop();});
test('messages leaving the latest window retain live point updates; deletion is not confused with pagination',()=>{const f=setup();f.data.m9={ts:9,texto:'nuevo'};f.notify();assert.ok(f.events.at(-1).data.m6);f.data.m6.texto='editado';f.notify();assert.equal(f.events.at(-1).data.m6.texto,'editado');delete f.data.m6;f.notify();assert.equal(f.events.at(-1).data.m6,undefined);f.watch.stop();assert.ok(f.subscriptions.every(s=>!s.active));});
test('session change and cancellation ignore late results and remove every listener',async()=>{const f=setup();let finish;f.root.fbGet=()=>new Promise(r=>finish=r);const pending=f.watch.older();f.watch.stop();const count=f.events.length;finish({val:()=>({secret:{ts:0}})});await pending;assert.equal(f.events.length,count);assert.ok(f.subscriptions.every(s=>!s.active));});
for(const reason of ['base','permiso','vista'])test('historial descarta páginas tardías al cambiar '+reason,async()=>{
 const f=setup(),older=f.watch.older(),events=f.events.length;
 if(reason==='base')f.root.fbDB={};
 if(reason==='permiso')f.root.chatPuedeAccederCanal=()=>false;
 if(reason==='vista')f.root._impersonacionOriginal={};
 await older;f.notify();await f.watch.older();
 assert.equal(f.requests.length,1);assert.equal(f.events.length,events);
 assert.equal(f.queries.length,1);assert.equal(f.reads,0);f.watch.stop();
});
