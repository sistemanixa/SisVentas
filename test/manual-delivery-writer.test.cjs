'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/core/manual-delivery-writer.v1.js');
function fixture(){
 const stored=new Map();let sequence=0,lost=false,denied=false,writes=0;
 const root={fbDB:{},fbAuth:{currentUser:{uid:'fiction'}},currentUserUid:'fiction',currentRole:'admin',currentUser:'Ficticio',permisoModulo:()=>true,fbRef:(_,path)=>path,fbPush:()=>({key:'key-'+(++sequence)}),fbRunTransaction:async(path,update,options)=>{assert.equal(options.applyLocally,false);if(denied)throw Error('PERMISSION_DENIED');const next=update(stored.get(path)??null);if(next!==undefined){stored.set(path,next);writes++;}if(lost){lost=false;throw Error('ACK lost');}return {snapshot:{val:()=>stored.get(path)??null}};}};
 return {root,writer:create(root),stored,writes:()=>writes,lose:()=>{lost=true;},deny:()=>{denied=true;}};
}
test('persistió y perdió ACK: reintento confirma la misma clave sin repetir',async()=>{const f=fixture(),form={};f.lose();await assert.rejects(f.writer.save(form,{numero:'R'}),{code:'SV_REMITO_UNCERTAIN'});assert.equal(f.writer.status(form).state,'uncertain');await f.writer.save(form,{numero:'R'});assert.equal(f.writes(),1);assert.equal(f.writer.status(form).state,'confirmed');});
test('dos formularios intencionales crean documentos distintos',async()=>{const f=fixture();await f.writer.save({},{numero:'R'});await f.writer.save({},{numero:'R'});assert.equal(f.stored.size,2);});
test('acceso rechazado falla cerrado sin fallback',async()=>{const f=fixture();f.deny();await assert.rejects(f.writer.save({},{numero:'R'}),{code:'SV_REMITO_UNCERTAIN'});assert.equal(f.writes(),0);});
test('payload cambiado no reutiliza el intento incierto',async()=>{const f=fixture(),form={};f.lose();await assert.rejects(f.writer.save(form,{numero:'R'}));await assert.rejects(f.writer.save(form,{numero:'S'}),{code:'SV_REMITO_CHANGED'});assert.equal(f.writes(),1);});
test('identidad distinta no reclama un intento anterior',async()=>{const f=fixture(),form={};await f.writer.save(form,{numero:'R'});f.root.currentUserUid='other';f.root.fbAuth.currentUser={uid:'other'};await assert.rejects(f.writer.save(form,{numero:'R'}),{code:'SV_REMITO_CHANGED'});assert.equal(f.writes(),1);});
test('revocación antes de enviar impide escribir',async()=>{const f=fixture(),form={};const pending=f.writer.save(form,{numero:'R'});f.root.permisoModulo=()=>false;await assert.rejects(pending,{code:'SV_REMITO_UNCERTAIN'});assert.equal(f.writes(),0);});
function durable(f){const values=new Map();f.root.sessionStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};f.root.fbGet=async path=>({val:()=>f.stored.get(path)??null});return values;}
test('recarga recupera ACK perdido mediante clave y UID sin replay del cuerpo',async()=>{const f=fixture(),values=durable(f);f.lose();await assert.rejects(f.writer.save({},{numero:'R',descripcion:'Privado ficticio'}));assert.equal(values.size,1);const metadata=JSON.parse([...values.values()][0]);assert.deepEqual(Object.keys(metadata).sort(),['key','uid']);assert.ok(![...values.values()][0].includes('Privado'));const reload=create(f.root),form={};await assert.rejects(reload.save(form,{numero:'R'}),{code:'SV_REMITO_RECOVERY_REQUIRED'});assert.equal((await reload.recover(form)).state,'confirmed');assert.equal(f.writes(),1);assert.equal(values.size,0);});
test('recuperación con UID diferente no consulta ni crea',async()=>{const f=fixture();durable(f);f.lose();await assert.rejects(f.writer.save({},{numero:'R'}));f.root.currentUserUid='other';f.root.fbAuth.currentUser={uid:'other'};f.root.fbGet=()=>{throw Error('No consultar');};assert.equal(await create(f.root).recover({}),null);assert.equal(f.writes(),1);});
test('documento ausente después de recarga no se reconstruye',async()=>{const f=fixture(),values=durable(f);f.deny();await assert.rejects(f.writer.save({},{numero:'R'}));await assert.rejects(create(f.root).recover({}),{code:'SV_REMITO_RECOVERY_UNRESOLVED'});assert.equal(f.writes(),0);assert.equal(values.size,1);});
test('storage noop impide envío en lugar de prometer recuperación',async()=>{const f=fixture();f.root.sessionStorage={getItem:()=>null,setItem(){}};await assert.rejects(f.writer.save({},{numero:'R'}),{code:'SV_REMITO_RECOVERY_STORAGE'});assert.equal(f.writes(),0);});
test('storage ausente informa explícitamente que el intento sólo vive en memoria',async()=>{const f=fixture(),form={};const result=await f.writer.save(form,{numero:'R'});assert.equal(result.recoverable,false);assert.equal(f.writer.status(form).recoverable,false);assert.equal(f.writer.pending(),null);});
test('dos UID conservan pendientes independientes y recuperan sólo el propio',async()=>{const f=fixture(),values=durable(f);f.lose();await assert.rejects(f.writer.save({},{numero:'R1'}));const first=[...values.keys()][0];f.root.currentUserUid='other';f.root.fbAuth.currentUser={uid:'other'};const other=create(f.root);assert.equal(other.pending(),null);f.lose();await assert.rejects(other.save({},{numero:'R2'}));assert.equal(values.size,2);await create(f.root).recover({});assert.equal(values.size,1);assert.ok(values.has(first));f.root.currentUserUid='fiction';f.root.fbAuth.currentUser={uid:'fiction'};assert.equal((await create(f.root).recover({})).state,'confirmed');assert.equal(values.size,0);assert.equal(f.writes(),2);});
test('mismo UID en otra base no descubre ni reemplaza el pendiente',async()=>{const f=fixture(),values=durable(f);f.root.fbDB.app={options:{databaseURL:'https://fiction-one.invalid'}};f.lose();await assert.rejects(f.writer.save({},{numero:'R'}));f.root.fbDB.app.options.databaseURL='https://fiction-two.invalid';assert.equal(create(f.root).pending(),null);assert.equal(await create(f.root).recover({}),null);assert.equal(values.size,1);assert.equal(f.writes(),1);});
test('permission_denied tipado inicial libera referencia sin simular guardado',async()=>{const f=fixture(),values=durable(f);f.root.fbRunTransaction=async()=>{throw Object.assign(Error('Denegado'),{code:'PERMISSION_DENIED'});};await assert.rejects(f.writer.save({},{numero:'R'}),{code:'SV_REMITO_REJECTED'});assert.equal(values.size,0);assert.equal(f.writes(),0);});
test('denegación posterior a ACK perdido nunca descarta referencia incierta',async()=>{const f=fixture(),values=durable(f),form={};f.lose();await assert.rejects(f.writer.save(form,{numero:'R'}));let reads=0;f.root.fbRunTransaction=assert.fail;f.root.fbGet=async()=>{reads++;throw Object.assign(Error('Denegado'),{code:'PERMISSION_DENIED'});};await assert.rejects(f.writer.save(form,{numero:'R'}),{code:'SV_REMITO_UNCERTAIN'});assert.equal(reads,1);assert.equal(values.size,1);assert.equal(f.writes(),1);});

test('ACK de otra base conserva ambos pendientes y no confirma el formulario nuevo',async()=>{
 const f=fixture(),values=durable(f),dbA={app:{options:{databaseURL:'https://fiction-a.invalid'}}};f.root.fbDB=dbA;
 let finish,entered;const started=new Promise(resolve=>entered=resolve),original=f.root.fbRunTransaction;
 f.root.fbRunTransaction=async(...args)=>{const result=await original(...args);entered();return new Promise(resolve=>finish=()=>resolve(result));};
 const formA={},pending=f.writer.save(formA,{numero:'A'});await started;const slotA=[...values.keys()][0];
 f.root.fbDB={app:{options:{databaseURL:'https://fiction-b.invalid'}}};const slotB='sv.manualDelivery.pending.v2:'+encodeURIComponent('https://fiction-b.invalid')+':fiction';values.set(slotB,JSON.stringify({key:'pending-b',uid:'fiction'}));finish();
 await assert.rejects(pending,{code:'SV_REMITO_UNCERTAIN'});assert.equal(f.writer.status(formA).state,'uncertain');assert.equal(values.size,2);assert.ok(values.has(slotA));assert.ok(values.has(slotB));assert.equal(f.writes(),1);
 f.root.fbDB=dbA;f.root.fbRunTransaction=original;assert.equal((await create(f.root).recover({})).state,'confirmed');assert.ok(!values.has(slotA));assert.ok(values.has(slotB));assert.equal(f.writes(),1);
});

test('cambiar URL de la misma instancia antes del envío no escribe ni borra el pendiente',async()=>{
 const f=fixture(),values=durable(f);f.root.fbDB.app={options:{databaseURL:'https://fiction-a.invalid'}};
 const pending=f.writer.save({},{numero:'A'});f.root.fbDB.app.options.databaseURL='https://fiction-b.invalid';await assert.rejects(pending,{code:'SV_REMITO_UNCERTAIN'});assert.equal(f.writes(),0);assert.equal(values.size,1);
});

test('el acuse de lectura no elimina una referencia posterior',async()=>{
 const f=fixture(),values=durable(f),form={};f.lose();
 await assert.rejects(f.writer.save(form,{numero:'R'}));
 const slot=[...values.keys()][0],next=JSON.stringify({key:'otra',uid:'fiction'}),read=f.root.fbGet;
 f.root.fbGet=path=>{values.set(slot,next);return read(path);};
 const a=f.writer.save(form,{numero:'R'}),b=f.writer.save(form,{numero:'R'});
 assert.equal(a,b);assert.equal((await a).recovered,true);
 assert.equal(values.get(slot),next);assert.equal(f.writes(),1);
});
