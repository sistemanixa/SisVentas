'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const error={code:'SV_CLIENT_DELETE_REVIEW'};
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
for(const k of ['principal','segunda','grupo'])test('Alcance único '+k,()=>{
 const {context,service,backup}=fixture(k),saved=structuredClone(context),h=service.prepare(context);
 const patch=service.decide(h,context,backup(h));
 a.deepEqual(saved,context);a.throws(()=>service.decide(h,context,backup(h)),error);
 a.equal(h.counts.credenciales,k==='grupo'?8:4);
 a.equal(h.counts.domicilios,k==='grupo'?2:1);
 a.equal(h.counts.clientes,k==='grupo'?2:k==='segunda'?1:0);
 a.ok(!JSON.stringify(h).includes('telefono'));
 a.ok(!Object.keys(patch).some(path=>path.includes('otro')));
 const path='sisventas/clientes_unificados/grupo1';
 if(k==='grupo'){
  a.equal(patch[path],null);a.equal(patch['sisventas/clientes/principal'],null);a.equal(patch['sisventas/clientes/segunda'],null);
 }else{
  a.equal(patch[path+'/sedes/sede_'+k],null);
  a.equal(patch[path+'/cantidadSedes'],1);
  a.equal(patch['sisventas/credencialesPorCliente/'+k],null);
  a.equal(patch['sisventas/credenciales/'+(k==='principal'?101:102)],null);
  a.equal(patch['sisventas/clientes/principal'],undefined);
  a.equal(patch['sisventas/clientes/principal/dir'],k==='principal'?null:undefined);
  a.equal(patch['sisventas/clientes/segunda'],k==='segunda'?null:undefined);
  a.equal(patch['sisventas/credenciales/'+(k==='principal'?102:101)],undefined);
 }
});
const changes={
 'otra sede':f=>f.context.target.clientKey='otro',
 'operador':f=>f.context.actor.role='vendedor',
 'compartida':f=>f.row('credenciales')['101'].exclusive=false,
 'histórico ambiguo':f=>f.row('clientes').otro.id='101',
 'referencia externa':f=>f.row('remitos').r={sedeFbKey:'sede_principal'},
 'orden vinculada':f=>f.row('ordenes_trabajo').ot={clienteFbKey:'principal'},
 'cliente ajeno':f=>f.row('clientes').otro.clientePrincipalFbKey='principal',
 'grupo incompleto':f=>delete f.group.sedes.sede_segunda,
 'índice divergente':f=>f.row('clientes_unificados_indice').segunda.sedeKey='sede_principal',
 'falta fuente':f=>delete f.context.snapshot.originals['sisventas/credenciales'],
 'propietario ajeno':f=>f.row('credencialesPorCliente').principal.owner='otro',
 'otro grupo':f=>f.row('clientes_unificados').extra=structuredClone(f.group),
 'domicilio distinto':f=>f.group.sedes.sede_principal.direccion='otra'
};
for(const [label,change]of Object.entries(changes))test('Revisión sin efecto por '+label,()=>{
 const f=fixture();change(f);const saved=structuredClone(f.context);
 a.throws(()=>f.service.prepare(f.context),error);a.deepEqual(f.context,saved);
});
for(const [label,change]of Object.entries({
 'venta nueva':f=>f.row('ventas').v={clienteFbKey:'principal',total:10},
 'otra base':f=>f.context.snapshot.databaseId='otra',
 'revisión posterior':f=>f.context.actor.permissionRevision++,
 'sin respaldo':(_,b)=>b.verified=false,
 'respaldo de otro corte':(_,b)=>b.cutId='different',
 'credenciales actualizadas':f=>f.row('credencialesPorCliente').principal.revision='b'.repeat(64)
}))test('Confirmación aborta por '+label,()=>{
 const f=fixture(),h=f.service.prepare(f.context),b=f.backup(h);change(f,b);
 const saved=structuredClone(f.context);a.throws(()=>f.service.decide(h,f.context,b),error);a.deepEqual(f.context,saved);
});

test('El cliente sin sede conserva identidad y admite revisión del grupo vacío',()=>{
 const f=fixture('grupo');
 delete f.row('clientes').segunda;delete f.row('clientes_unificados_indice').segunda;
 delete f.row('clientes').principal.dir;
 f.row('clientes_unificados_indice').principal={clienteKey:'grupo1',sinDomicilio:true};
 f.group.legacyFbKeys=['principal'];f.group.cantidadSedes=0;delete f.group.sedes;
 for(const path of ['credenciales','credencialesPorCliente'])for(const k of Object.keys(f.row(path)))delete f.row(path)[k];
 const h=f.service.prepare(f.context);
 a.deepEqual(h.counts,{clientes:1,domicilios:0,credenciales:0});
 a.equal(f.service.decide(h,f.context,f.backup(h))['sisventas/clientes/principal'],null);
});
test('Una dependencia desconocida en la cabecera requiere revisión',()=>{
 const f=fixture('grupo');f.group.adjuntos=['documento'];a.throws(()=>f.service.prepare(f.context),error);
});
