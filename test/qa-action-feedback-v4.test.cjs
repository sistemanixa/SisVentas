'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');

for(const change of ['none','session','permission','database','view','revision','rejection','denied']){
 test('Empresa conserva campos ajenos y acuse vinculado al contexto '+change,async()=>{
  const record={extra:'conservar'},notices=[],writes=[],inputs={'cfg-empresa-cuit':{value:'001'},'cfg-empresa-dir':{value:'Demo'},'af-cuit':{value:'001'},'af-dir':{value:''}};
  const ack=Promise.withResolvers();
  let allowed=change!=='denied';
  const c={currentRole:'admin',currentUserUid:'demo',fbAuth:{currentUser:{uid:'demo'}},fbDB:{},
   PERMISOS_ROLES:{admin:{indiceRevision:1}},tienePermiso:key=>key==='configuracion.editar'&&allowed,
   document:{getElementById:key=>inputs[key]},notify:message=>notices.push(message),
   fbRef:(db,p)=>{assert.equal(db,c.fbDB);return p;},
   fbUpdate:(p,data)=>{writes.push(p);return ack.promise.then(()=>Object.assign(record,data));}};
  c.window=c;
  load(c,['svCapturarContextoOperacion','svVigenciaLecturaConfig','svAf','svAfId','guardarDatosEmpresa']);
  const result=c.guardarDatosEmpresa();
  if(change==='denied'){assert.equal(await result,false);assert.deepEqual(writes,[]);return;}
  assert.deepEqual(writes,['sisventas/config/empresa']);
  assert.equal(typeof result.then,'function');
  assert.deepEqual(notices,[]);
  if(change==='session')c.fbAuth.currentUser={uid:'demo'};
  if(change==='permission')allowed=false;
  if(change==='database')c.fbDB={};
  if(change==='view')c._svCicloConfiguracion=1;
  if(change==='revision')c.PERMISOS_ROLES.admin.indiceRevision++;
  if(change==='rejection'){
   ack.reject(Error('fallo local'));await assert.rejects(result,/fallo local/);
   assert.deepEqual(record,{extra:'conservar'});
  }else{
   ack.resolve();await result;
   assert.deepEqual(record,{extra:'conservar',nombre:'',dir:'Demo',cuit:'001',tel:'',email:'',web:''});
  }
  assert.equal(inputs['af-dir'].value,change==='none'?'Demo':'');
  assert.deepEqual(notices,change==='none'?['Datos de la empresa guardados']:[]);
  assert.equal(writes.length,1);
 });
}

for(const group of [false,true])test('Historial entrega exactamente el acuse de la ruta elegida, grupo='+group,()=>{
 const button={_svHistorialVigente:()=>true,dataset:group?{alcance:'grupo',cid:'demo'}:{cid:'demo'}},calls=[],pending=Promise.resolve('acuse');
 const c={clienteActualId:'demo',document:{getElementById:id=>{assert.equal(id,'hc-eliminar-cliente');return button;}},
  revisarBorradoClienteV4:b=>{assert.equal(b,button);calls.push('grupo');return pending;},
  eliminarCliente:b=>{assert.equal(b.dataset.cid,'demo');calls.push('individual');return pending;}};
 c.window=c;load(c,['eliminarClienteDesdeHistorial']);
 assert.equal(c.eliminarClienteDesdeHistorial(),pending);
 assert.deepEqual(calls,[group?'grupo':'individual']);
});

for(const mode of ['local','detalle','nota','otra','simple'])test('Selección local de impresión sin emitir ni abrir archivos '+mode,()=>{
 const sale={fbKey:'clave',id:'numero'},calls=[],pending=Promise.resolve('acuse');
 if(mode!=='simple')sale.factura={cae:'ficticio',fuente:mode==='otra'?'otra':'arca'};
 const c={_ventaDetalleActual:{fbKey:'otra'},_ventaImpConDetalle:mode==='detalle',
  ventaTieneNotaCreditoActiva:v=>{assert.equal(v,sale);return mode==='nota';},
  imprimirVentaActual:(...args)=>{calls.push(args);return pending;},
  verComprobanteFacturaVenta:key=>{calls.push([key]);return pending;}};
 c.window=c;load(c,['imprimirComprobanteVentaActual']);
 assert.equal(c.imprimirComprobanteVentaActual(sale),pending);
 assert.deepEqual(calls,[mode==='local'?[false,null,sale,true]:mode==='simple'?[false,null,sale]:['clave']]);
});

test('Empresa y selección local de impresión conservan los cuerpos revisados en V4',()=>{
 const {source}=require('./helpers/active-app').readActiveApp();
 const {extract}=require('../scripts/lib/active-action-feedback-overlay.cjs');
 const pins={
  guardarDatosEmpresa:'0169482888a456608f9ec1642ed9c6f3d9d4c7d3e8375d55408fcfb08117a0f8',
  imprimirComprobanteVentaActual:'7a09d3d5540034059765fd9e2960dc713901e9912f4ab253005f0cbe62b11d7e'
 };
 for(const [name,pin] of Object.entries(pins)){
  assert.equal(require('node:crypto').createHash('sha256').update(extract(source,name).text).digest('hex'),pin,name);
 }
});
