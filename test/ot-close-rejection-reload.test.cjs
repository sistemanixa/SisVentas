'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const {digest}=require('../cotizador/labor-guard');
const Recovery=require('../js/core/labor-write-recovery'),OT=require('../js/modules/ot-lifecycle');
const generic='El intento no se guardó. Podés volver a intentarlo.';
function setup(){
 const messages=[],calls=[],memory=new Map(),user={uid:'u'};
 const root={currentUserUid:user.uid,currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:2},tecnico:{indiceRevision:2}},
  fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbAuth:{currentUser:user},crypto:webcrypto,
  fbRef:(_,p)=>p,fbGet:async()=>({val:()=>({_svListRevision:1})}),
  SVLaborWrites:{hash:async value=>digest(value)},SVServiceAuth:{headers:async()=>({})},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},notify:m=>messages.push(m),
  sessionStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}};
 const f={root,messages,calls,memory,status:'rejected',error:{code:'SV_OT_STOCK_CONFIRMATION',mensaje:'Texto privado 123'}};
 root.fetch=async(url,opts)=>{
  const request=JSON.parse(opts.body);
  calls.push(url);
  if(url==='memory/ot/ciclo'){
   f.request=request;
   return {ok:false,status:409,json:async()=>f.error};
  }
  a.equal(url,'memory/laboral/operacion');
  a.deepEqual(Object.keys(request).sort(),['digest','id']);
  return {ok:true,status:200,json:async()=>({ok:true,status:f.status})};
 };
 root.SVLaborWriteRecovery=Recovery.create(root);
 f.start=async()=>{
  const api=OT.create(root),local={fbKey:'ot',_svListRevision:1,estado:'en_curso'};
  const draft={...local,observacionesCierre:'Texto privado 456'};
  f.pending=api.save(local,draft,{kind:'close'}).catch(e=>e);
  await new Promise(done=>setImmediate(done));
  a.equal(root.SVLaborWriteRecovery.state().status,'unknown');
  a.equal(local.estado,'en_curso');a.equal(draft.observacionesCierre,'Texto privado 456');
  a.equal(messages.length,0);
  a.doesNotMatch([...memory.values()].join(''),/privado|observacionesCierre|SV_OT_STOCK_CONFIRMATION/);
  f.key=root.SVLaborWriteRecovery.STORAGE_KEY;
  return JSON.parse(memory.get(f.key))[0];
 };
 return f;
}
for(const code of ['stock','changed'])test('cierre OT · causa acotada tras recarga y rechazo '+code,async()=>{
 const f=setup();
 if(code==='changed')f.error={mensaje:'La OT cambió. Volvé a abrirla.'};
 const item=await f.start();
 a.equal(item.otReason.code,code);a.equal(item.digest,digest(f.request));
 const api=Recovery.create(f.root);
 f.status='pending';a.equal((await api.check()).status,'pending');a.equal(f.messages.length,0);
 a.throws(()=>api.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 f.status='rejected';a.equal((await api.check()).status,'rejected');
 a.deepEqual(f.messages,['El intento no se guardó. '+(code==='stock'?'Revisá la confirmación de stock de la OT.':f.error.mensaje)]);
 a.equal(f.memory.size,0);a.equal(f.calls.filter(url=>url.endsWith('/ciclo')).length,1);
});
for(const kind of ['revision','rol','id','digest','codigo','vigencia','futuro','huella','libre','sesion'])test('cierre OT · omite pista por '+kind,async()=>{
 const f=setup();
 if(kind==='libre')f.error={mensaje:'Texto privado 123',code:'SV_OT_CUSTOM'};
 const item=await f.start();
 if(kind==='revision')f.root.PERMISOS_ROLES.admin.indiceRevision++;
 if(kind==='rol')f.root.currentRole='tecnico';
 if(kind==='id')item.id='otro-intento';
 if(kind==='digest')item.digest='a'.repeat(64);
 if(kind==='codigo')item.otReason.code='checks';
 if(kind==='vigencia')item.otReason.at=Date.now()-1800001;
 if(kind==='futuro')item.otReason.at=Date.now()+60000;
 if(kind==='huella')item.otReason.binding='b'.repeat(64);
 f.memory.set(f.key,JSON.stringify([item]));
 if(kind==='sesion')f.root.SVLaborWriteRecovery.clear();
 const api=Recovery.create(f.root);await api.check();
 a.deepEqual(f.messages,[generic]);a.equal(f.memory.size,0);
});
for(const kind of ['uid','base','suplantacion'])test('cierre OT · sin consulta ajena por '+kind,async()=>{
 const f=setup();await f.start();
 if(kind==='uid'){f.root.currentUserUid='v';f.root.fbAuth.currentUser={uid:'v'};}
 if(kind==='base')f.root.fbDB.app.options.databaseURL='https://otra.invalid';
 if(kind==='suplantacion')f.root._impersonacionOriginal={};
 const api=Recovery.create(f.root);
 a.equal((await api.check()).status,'none');a.deepEqual(f.messages,[]);
 a.equal(f.calls.length,1);a.ok(f.memory.has(f.key));
});
test('cierre OT · confirmado prevalece sobre el 409 provisional',async()=>{
 const f=setup();await f.start();f.status='confirmed';
 const api=Recovery.create(f.root);await api.check();
 a.deepEqual(f.messages,['Guardado confirmado.']);a.equal(f.memory.size,0);
});
test('cierre OT · misma sesión conserva error original sólo tras rechazo',async()=>{
 const f=setup();await f.start();
 await f.root.SVLaborWriteRecovery.check();
 const error=await f.pending;
 a.equal(error.code,f.error.code);a.equal(error.message,f.error.mensaje);a.equal(f.memory.size,0);
});
test('cierre OT · cambio de revisión durante la consulta conserva el intento',async()=>{
 const f=setup();await f.start();
 const api=Recovery.create(f.root),previous=f.root.fetch;
 f.root.fetch=async(...args)=>{
  const response=await previous(...args);
  f.root.PERMISOS_ROLES.admin.indiceRevision++;
  return response;
 };
 await a.rejects(api.check(),{code:'SV_LABOR_SESSION'});
 a.deepEqual(f.messages,[]);a.ok(f.memory.has(f.key));
});
test('cierre OT · código de stock distingue causa conocida sin almacenar descripción',async()=>{
 const f=setup();f.error.mensaje='El inventario requiere conciliación';
 const item=await f.start();a.equal(item.otReason.code,'inventory');
 a.ok(!f.memory.get(f.key).includes(f.error.mensaje));
 await Recovery.create(f.root).check();
 a.deepEqual(f.messages,['El intento no se guardó. '+f.error.mensaje]);
});
test('cierre OT · fallo de consulta permite volver a consultar el mismo intento',async()=>{
 const f=setup();await f.start();
 const api=Recovery.create(f.root),previous=f.root.fetch;
 f.root.fetch=async()=>{throw Error('consulta no disponible');};
 await a.rejects(api.check(),/consulta no disponible/);
 a.deepEqual(f.messages,[]);a.ok(f.memory.has(f.key));
 f.root.fetch=previous;await api.check();
 a.match(f.messages[0],/stock/);a.equal(f.memory.size,0);
});
