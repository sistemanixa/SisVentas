'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
const script=fs.readFileSync(require.resolve('../js/core/image-attachment-standard.js'),'utf8');
function fixture(){
 const original={estado:'operativo',serie:'EQ-X',descripcion:'Ficticio',intervenciones:{A:{trabajo:'anterior'}},fotos:{a:{url:'foto'}}};
 const store={row:structuredClone(original),commits:0,keys:0,reads:0,stops:0,history:null,notices:[]};
 const nodes={},doc=Object.assign(new EventTarget(),{getElementById:id=>nodes[id]??={style:{}},querySelectorAll:()=>[]});
 const c={document:doc,structuredClone,setTimeout,clearTimeout,console,fbDB:{},fbAuth:{currentUser:{uid:'actor'}},currentUserUid:'actor',currentRole:'tecnico',currentUser:'Ficticio',permisoModulo:m=>m==='equipos',equipoActual:'E1',equiposData:[{...structuredClone(original),fbKey:'E1'}],notify:m=>store.notices.push(m),
  renderHistorialEquipo:h=>store.history=h,fbRef:(_,p)=>p,fbPush:(p,...data)=>{assert.equal(data.length,0);assert.equal(p,'sisventas/equipos/E1/intervenciones');store.keys++;return {key:'B'};},
  fbOnValue:(path,fn)=>{assert.equal(path,'sisventas/equipos/E1');store.reads++;queueMicrotask(fn);return ()=>store.stops++;},
  fbRunTransaction:async(path,fn,opts)=>{
   assert.equal(path,'sisventas/equipos/E1');assert.equal(opts.applyLocally,false);
   store.interleave?.();const next=fn(structuredClone(store.row));
   if(next!==undefined){store.commits++;store.row=structuredClone(next);if(store.lost)throw Error('acuse perdido');}
   return {committed:next!==undefined,snapshot:{val:()=>structuredClone(store.row)}};
  }};
 c.window=c;load(c,['svCapturarContextoOperacion','svTransaccionConEstadoActual','svPostventaEsperar','abrirRelevamiento','cerrarRelevamiento']);vm.runInContext(script,c);
 c.abrirRelevamiento();c.relTipoSel='revision';c.relEstadoSel='alerta';nodes['rel-trabajo'].value='Trabajo nuevo';
 return {c,store,nodes,save:c.guardarRelevamiento};
}
test('Estado e intervención, reinicio del intento tras acuse perdido sin reescribir el equipo',async()=>{
 const {store,save,nodes}=fixture();store.lost=true;const first=save();assert.equal(first,save());assert.equal(await first,false);
 const saved=structuredClone(store.row);assert.equal(saved.estado,'alerta');assert.equal(saved.intervenciones.B.trabajo,'Trabajo nuevo');
 assert.equal(saved.intervenciones.A.trabajo,'anterior');assert.equal(saved.fotos.a.url,'foto');assert.equal(nodes['rel-trabajo'].value,'Trabajo nuevo');
 store.lost=false;assert.equal(await save(),true);assert.deepEqual(store.row,saved);assert.equal(store.keys,1);assert.equal(store.commits,1);
 assert.deepEqual(store.history,saved.intervenciones);assert.equal(store.reads,store.stops);
});
for(const [name,change] of Object.entries({eliminado:s=>s.row=null,estado:s=>s.row.estado='baja',historial:s=>s.row.intervenciones.C={trabajo:'otro'},revocado:(s,c)=>c.permisoModulo=()=>false,base:(s,c)=>c.fbDB={}})){
 test('Intervención rechazada sin efectos parciales por '+name,async()=>{
  const {store,c,save}=fixture();let before;store.interleave=()=>{change(store,c);before=structuredClone(store.row);};
  await save();assert.deepEqual(store.row,before);assert.equal(store.commits,0);assert.equal(store.history,null);assert.equal(store.stops,1);
 });
}
