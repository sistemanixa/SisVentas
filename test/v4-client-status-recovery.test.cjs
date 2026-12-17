'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function setup(row={activo:true,id:'C',extra:{x:1}},uid='u'){
 const user={uid},notes=[],prompts=[];
 let lose=false,send=0,changes=0,reads=0,stops=0;
 const c={document:new EventTarget(),currentUserUid:user.uid,fbAuth:{currentUser:user},currentRole:'admin',
  PERMISOS_ROLES:{admin:{indiceRevision:1},administrativo:{indiceRevision:1}},
  esAdminOAdministrativo:()=>['admin','administrativo'].includes(c.currentRole),
  tienePermiso:action=>action==='clientes.editar'&&c.esAdminOAdministrativo(),
  fbDB:{},FB_PATHS:{clientes:'sisventas/clientes'},fbRef:(_,path)=>path,
  notify:m=>notes.push(m),svConfirm:async msg=>{prompts.push(msg);return true;},
  fbOnValue:(path,next)=>{a.equal(path,'sisventas/clientes/c');reads++;queueMicrotask(next);return()=>stops++;},
  fbRunTransaction:async(path,transform,opts)=>{
   send++;a.equal(opts.applyLocally,false);a.equal(path,'sisventas/clientes/c');
   const value=transform(structuredClone(row));
   if(value===undefined)return {committed:false};
   changes++;Object.assign(row,value);
   if(lose){lose=false;throw Error('lost ACK');}
   return {committed:true};
  },setTimeout,clearTimeout};
 c.window=c;
 const reopen=()=>{c.clientesData=[{...structuredClone(row),fbKey:'c'}];};
 reopen();
 load(c,['toggleActivoCliente','svCapturarContextoOperacion','svTransaccionConEstadoActual','svPostventaEsperar']);
 return {c,notes,prompts,row,reopen,run:()=>c.toggleActivoCliente('c'),lose:()=>lose=true,counts:()=>[send,changes,reads,stops]};
}
test('Baja aplicada sin acuse, reabrir, perder autorización y reactivar sólo con confirmación nueva',async()=>{
 const t=setup();t.lose();await t.run();
 a.equal(t.row.activo,false);a.deepEqual(t.counts(),[1,1,1,1]);a.equal(t.notes.length,1);a.match(t.notes[0],/No se confirmó/);
 t.reopen();t.c.currentRole='lector';await t.run();
 a.equal(t.prompts.length,1);a.deepEqual(t.counts(),[1,1,1,1]);a.equal(t.row.activo,false);
 t.c.currentRole='administrativo';await t.run();
 a.match(t.prompts[1],/Reactivar/);a.deepEqual(t.counts(),[2,2,2,2]);a.equal(t.row.activo,true);a.deepEqual(t.row.extra,{x:1});
});
test('Cambio entre roles habilitados durante Reactivar invalida incluso con el mismo UID',async()=>{
 const t=setup();t.lose();await t.run();t.reopen();
 t.c.svConfirm=async()=>{t.c.currentRole='administrativo';return true;};
 await t.run();a.equal(t.row.activo,false);a.deepEqual(t.counts(),[1,1,1,1]);a.equal(t.notes.length,1);
});
test('Segundo gesto antes de respuesta no reenvía la baja ni abre otra confirmación',async()=>{
 const t=setup();t.lose();await Promise.all([t.run(),t.run()]);
 a.deepEqual(t.counts(),[1,1,1,1]);a.equal(t.prompts.length,1);a.equal(t.notes.length,1);a.equal(t.row.activo,false);
});
test('Reintento explícito desde una ficha obsoleta no invierte el estado aplicado',async()=>{
 const t=setup();t.lose();await t.run();await t.run();
 a.equal(t.row.activo,false);a.deepEqual(t.counts(),[2,1,2,2]);a.match(t.notes.at(-1),/cambió/);
});

test('Una confirmación retirada no libera la operación de la nueva sesión',async()=>{
 const t=setup();let first,second;
 t.c.svConfirm=()=>new Promise(resolve=>{first=resolve;});
 const old=t.run();t.c.currentRole='administrativo';
 let count=0;t.c.svConfirm=()=>new Promise(resolve=>{count++;second=resolve;});
 const current=t.run();first(true);await old;
 await t.run();a.equal(count,1);second(true);await current;
 a.deepEqual(t.counts(),[1,1,1,1]);a.equal(t.row.activo,false);
});
test('Cancelar libera el intento y permite volver a confirmar',async()=>{
 const t=setup(),confirm=t.c.svConfirm;
 t.c.svConfirm=async()=>false;await t.run();a.deepEqual(t.counts(),[0,0,0,0]);
 t.c.svConfirm=confirm;await t.run();a.deepEqual(t.counts(),[1,1,1,1]);
});
for(const activo of [true,false]){
 test('Dos instancias desde activo='+activo+' aplican un único cambio',async()=>{
  const row={activo,id:'C',historial:['previo']},x=setup(row),y=setup(row,'v');
  await Promise.all([x.run(),y.run()]);
  a.equal(x.counts()[1]+y.counts()[1],1);a.equal(row.activo,!activo);
  a.deepEqual(row.historial,['previo']);a.equal([...x.notes,...y.notes].filter(m=>/cambió/.test(m)).length,1);
 });
 test('Retry de transacción tras dos cambios desde activo='+activo+' no pisa la última decisión',async()=>{
  const row={activo,id:'C',historial:['previo']},x=setup(row),y=setup(row,'v');
  const retry=x.c.fbRunTransaction;
  x.c.fbRunTransaction=async(path,transform,opts)=>{
   a.equal(transform(structuredClone(row)).activo,!activo);
   await y.run();y.reopen();await y.run();
   return retry(path,transform,opts);
  };
  await x.run();a.equal(y.counts()[1],2);a.equal(x.counts()[1],0);a.equal(row.activo,activo);
  a.deepEqual(row.historial,['previo']);a.match(x.notes.at(-1),/cambió/);
 });
}

test('Un identificador de cliente que coincide con la clave de otro nunca elige por orden',async()=>{
 for(const first of [true,false]){
  const f=setup(),other={id:'c',fbKey:'other',activo:true};
  if(first)f.c.clientesData.unshift(other);else f.c.clientesData.push(other);
  await f.run();
  a.equal(f.prompts.length,0);a.deepEqual(f.counts(),[0,0,0,0]);a.equal(f.row.activo,true);
  a.match(f.notes.at(-1),/identificar/i);
 }
});
test('La baja reversible no interpreta un estado mal formado como activo',async()=>{
 for(const invalid of [{activo:'false'},{activo:0},{activo:null},{activo:true,activoRevision:0}]){
  const f=setup({id:'C',...invalid});
  await f.run();a.equal(f.prompts.length,0);a.deepEqual(f.counts(),[0,0,0,0]);
 }
});
test('Una ficha histórica sin activo explícito conserva la secuencia de revisión',async()=>{
 const f=setup({id:'C',activoRevision:2});
 await f.run();a.equal(f.row.activo,false);a.equal(f.row.activoRevision,3);a.equal(f.counts()[1],1);
});
test('Si la revisión o el estado pierden validez entre lectura y decisión no se corrigen al vuelo',async()=>{
 for(const invalid of [{activo:'false'},{activo:0},{activo:null},{activo:true,activoRevision:0}]){
  const f=setup();f.c.svConfirm=async()=>{Object.assign(f.row,invalid);return true;};
  await f.run();a.equal(f.counts()[1],0);a.match(f.notes.at(-1),/cambió/);
 }
});
