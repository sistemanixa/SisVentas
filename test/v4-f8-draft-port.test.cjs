'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {createBackend}=require('./helpers/labor-ui-flow.cjs');
const Port=require('./helpers/f8-draft-port.cjs');
const path='sv_borradores/u/1234-abc';
function fixture(){
 const b=createBackend(),port=Port.create(b);
 const user={uid:'u'},c={fbDB:{},currentUserUid:'u',fbAuth:{currentUser:user},structuredClone,
  snapshot:value=>({val:()=>structuredClone(value)}),f8DraftCompare:port.compare,
  fbGet:async ref=>c.snapshot(b.get(ref.path))};
 const run=()=>vm.runInNewContext(Port.install('({runTransaction:async(ref,transform)=>{throw Error("counter only")}})'),c).runTransaction;
 return {b,c,port,run};
}
const draft={schema:1,updated:Date.now(),kind:'presupuesto',id:'1234-abc',data:{rows:[],title:'Prueba'}};
const deleted={id:draft.id,updated:draft.updated+1,deleted:true};
test('F8 · sólo la rama de borradores usa el árbol de lectura común y conserva la baja tras recrear el transporte',async()=>{
 const {b,run,port}=fixture(),tx=run();
 const result=await tx({path},v=>{a.equal(v,null);return draft;},{applyLocally:false});
 a.equal(result.committed,true);a.equal(result.snapshot.val().data.title,'Prueba');
 a.equal(b.get(path+'/data/rows'),null);
 const second=await run()({path},v=>{a.deepEqual(v,b.get(path));return deleted;},{applyLocally:false});
 a.equal(second.committed,true);a.deepEqual(b.get(path),deleted);
 const same=await run()({path},()=>undefined,{applyLocally:false});
 a.equal(same.committed,false);a.deepEqual(same.snapshot.val(),deleted);a.equal(port.commits.length,2);
 await a.rejects(tx({path:'sisventas/contadores/venta'},()=>1),/counter only/);
});
test('F8 · otra sesión o ruta no autorizada no escribe y una carrera conserva el borrador posterior',async()=>{
 const {b,run,port,c}=fixture(),tx=run(),input={path,uid:'u',actual:null,next:draft};
 await a.rejects(port.compare({...input,uid:'other'}));
 await a.rejects(port.compare({...input,path:'sv_borradores/other/'+draft.id}));
 await a.rejects(port.compare({...input,path:'sisventas/ventas/1234-abc'}));
 await a.rejects(port.compare({...input,next:{...deleted,data:{title:'x'}}}));
 const pending=tx({path},()=>draft,{applyLocally:false});c.fbAuth.currentUser={uid:'u'};
 await a.rejects(pending,/session changed/);a.equal(port.commits.length,0);
 const first=await port.compare(input);a.equal(first.committed,true);
 const race=await port.compare({...input,next:deleted});a.equal(race.committed,false);
 a.deepEqual(race.value,first.value);a.equal(port.commits.length,1);a.deepEqual(b.get(path),first.value);
});
