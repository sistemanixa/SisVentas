'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 const calls=[],messages=[],rows=[{fbKey:'one',dir:'Anterior'},{fbKey:'two',dir:'Otra'}];
 const page={id:'page-clientes'},button={innerHTML:'Guardar',disabled:false,setAttribute(){},removeAttribute(){}};
 const modal={classList:{contains:()=>open},querySelectorAll:()=>[button],querySelector:()=>button};
 let open=false;
 const w={clientesData:rows,clienteActualId:'',currentRole:'admin',currentUserUid:'a',fbAuth:{currentUser:{uid:'a'}},fbDB:{},tienePermiso:()=>true,
  FORMS_CFG:{cliente:{fields:[]}},location:{hash:'#/clientes'},_modalTipo:'cliente',
  document:{getElementById:id=>id==='modal-nuevo'?modal:null,querySelector:q=>q==='.page.active'?page:null},
  cerrarModalNuevoGenerico(){open=false},notify:m=>messages.push(m),
  fbGuardarCliente(data,options){
   let resolve,reject;const promise=new Promise((ok,bad)=>{resolve=ok;reject=bad});
   calls.push({options,resolve:()=>resolve({cliente:data,pendientes:[]}),reject});return promise;
  }};
 w.window=w;load(w,['_clienteContextoPersistencia','guardarClienteDesdeModal']);
 function edit(i){
  open=false;modal._clienteSaving?.liberar();modal._svFormToken={};
  modal._svClienteEditBase={token:modal._svFormToken,record:rows[i]};
  w._editingClienteId=rows[i].fbKey;open=true;
 }
 edit(0);
 return {w,rows,calls,messages,button,edit,isOpen:()=>open,save:()=>w.guardarClienteDesdeModal({fbKey:w._editingClienteId,dir:'Cambio'})};
}
for(const [code,statusCode,pattern] of [
 ['SV_LABOR_UNCONFIRMED',503,/No recibimos la confirmación.*mismos datos/i],
 ['SV_CAS_CONFLICT',409,/cambió.*abrir/i],
 ['SV_V4_CLIENT_ADDRESS_CONFLICT',undefined,/revisá.*ficha/i],
 ['PERMISSION_DENIED',403,/permiso.*denegado/i],
 ['SV_LABOR_AUTH',401,/sesión/i]
])test('domicilio sin cierre ni reenvío ante '+code,async()=>{
 const f=fixture(),p=f.save();assert.equal(f.save(),p);await Promise.resolve();
 f.calls[0].reject(Object.assign(Error('dato interno ficticio'),{code,statusCode}));
 assert.equal(await p,false);assert.equal(f.calls.length,1);assert.equal(f.messages.length,1);
 assert.match(f.messages[0],pattern);assert.doesNotMatch(f.messages[0],/dato interno/);
 assert.ok(f.isOpen());assert.equal(f.button.disabled,false);assert.equal(f.rows[0].dir,'Anterior');
});
for(const mode of ['ack','error'])test('nueva ficha permanece ocupada ante '+mode+' anterior',async()=>{
 const f=fixture(),first=f.save();await Promise.resolve();f.edit(1);const second=f.save();await Promise.resolve();
 assert.equal(f.calls[1].options.baseEdicion.fbKey,'two');
 if(mode==='ack')f.calls[0].resolve();else f.calls[0].reject(Error('anterior'));
 await first;assert.equal(f.messages.length,0);assert.ok(f.isOpen());assert.equal(f.button.disabled,true);
 assert.equal(f.w._editingClienteId,'two');assert.equal(f.rows[0].dir,'Anterior');
 f.calls[1].resolve();assert.equal(await second,true);assert.equal(f.messages.length,1);
 assert.equal(f.rows[1].dir,'Cambio');assert.equal(f.isOpen(),false);assert.equal(f.calls.length,2);
});
test('cambiar de base antes del envío no alcanza el puerto de guardado',async()=>{
 const f=fixture(),p=f.save();f.w.fbDB={};await Promise.resolve();assert.equal(f.calls.length,0);
 assert.equal(await p,false);assert.equal(f.messages.length,0);
});
test('un acuse en otra base no actualiza el cliente visible ni cierra la ficha',async()=>{
 const f=fixture(),p=f.save();await Promise.resolve();f.w.fbDB={};
 assert.equal(f.calls[0].options.vigente(),false);f.calls[0].resolve();await p;
 assert.equal(f.calls.length,1);assert.equal(f.messages.length,0);
 assert.ok(f.isOpen());assert.equal(f.rows[0].dir,'Anterior');
});
