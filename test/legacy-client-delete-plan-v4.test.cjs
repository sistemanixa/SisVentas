'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {roots,prepare,revalidate}=require('../cotizador/legacy-client-delete-plan-v4');
function fixture(){
 const originals=Object.fromEntries(roots.map(path=>[path,{}]));
 Object.assign(originals,{
  'sisventas/clientes':{c1:{nombre:'Caso ficticio',id:'0009'},c2:{nombre:'Caso ficticio',id:'0020'}},
  'sisventas/ventas':{v1:{clienteFbKey:'c1',total:100,id:'V123'},v2:{clienteFbKey:'c2',cliente:'Caso ficticio',total:50}},
  'sisventas/presupuestos':{p1:{clienteKey:'c1',total:30}},
  'sisventas/ordenes_trabajo':{ot1:{ventaFbKey:'v1'},ot2:{clienteFbKey:'c1'}},
  'sisventas/pagos':{pago1:{clienteKey:'c1',ventaKey:'v1',monto:100},pago2:{clienteFbKey:'c1',monto:20}}
 });
 return {actor:{uid:'admin1',role:'admin',impersonating:false,permissionRevision:4,canDeleteClient:true},
  clientKey:'c1',snapshot:{databaseId:'synthetic',cutId:'fixture1',exhaustive:true,originals}};
}
const rejected={code:'SV_CLIENT_DELETE_REVIEW'};
test('exact technical ownership, deduplication and detached OLD',()=>{
 const input=fixture(),before=structuredClone(input),proposal=prepare(input);
 a.deepEqual(input,before);
 a.deepEqual(proposal.counts,{clientes:1,ventas:1,presupuestos:1,ordenes_trabajo:2,pagos:2});
 const patch=revalidate({...input,proposal});
 a.deepEqual(Object.keys(patch).sort(),['clientes/c1','ventas/v1','presupuestos/p1','ordenes_trabajo/ot1','ordenes_trabajo/ot2','pagos/pago1','pagos/pago2'].sort().map(x=>'sisventas/'+x));
 a.ok(Object.values(patch).every(v=>v===null));
 input.snapshot.originals['sisventas/ventas'].v1.total=2;
 a.deepEqual(proposal.preconditions,before.snapshot);
});
const cases={
 admin:x=>x.actor.role='administrativo',view:x=>x.actor.impersonating=true,action:x=>delete x.actor.canDeleteClient,
 incomplete:x=>delete x.snapshot.originals['sisventas/pagos'],coverage:x=>x.snapshot.exhaustive=false,
 fiscal:(_,r)=>r.ventas.v1.factura={cae:'ficticio'},emission:(x)=>x.snapshot.originals.sv_fiscal_emissions.e={ventaKey:'v1'},
 commission:(_,r)=>r.ventas.v1.comisionTotal=8,stock:(_,r)=>r.inventario_operativo.sku={asignaciones:{v1:2}},
 cost:(_,r)=>r.ventas.v1.costoTotal=9,delivered:(_,r)=>r.ordenes_trabajo.ot1.materiales=[{entregada:1}],
 linked:(_,r)=>r.clientes.c2.clientePrincipalFbKey='c1',unified:(_,r)=>r.clientes_unificados_indice.c1={sedeKey:'abc'},
 unifiedReverse:(_,r)=>r.clientes_unificados.a={sedes:{s:{legacyFbKey:'c1'}}},
 shared:(_,r)=>r.pagos.pago1.clienteFbKey='c2',otherSale:(_,r)=>r.pagos.pago1.ventaFbKey='v2',
 numeric:(_,r)=>r.pagos.p3={clienteId:9},name:(_,r)=>r.presupuestos.old={cliente:' CASO FICTÍCIO '},
 human:(_,r)=>r.ordenes_trabajo.legacy={venta:'123'},orphan:(_,r)=>r.pagos.p3={clienteKey:'c1',ventaKey:'missing'},
 contradiction:(_,r)=>r.ventas.v1.fbKey='v2',claim:(_,r)=>r.reclamos.r={pptoFbKey:'p1'},
 rows:(_,r)=>r.pagos.pago1.imputaciones=[{ventaKey:'v2'}],alias:(_,r)=>r.clientes.c2.id=9
};
for(const [label,change] of Object.entries(cases))test('review without partial changes: '+label,()=>{
 const input=fixture(),r=Object.fromEntries(Object.entries(input.snapshot.originals).map(([p,v])=>[p.split('/').pop(),v]));
 change(input,r);const prior=structuredClone(input);a.throws(()=>prepare(input),rejected);a.deepEqual(input,prior);
});
for(const mutation of [
 x=>x.snapshot.originals['sisventas/pagos'].nuevo={clienteKey:'c1'},
 x=>x.snapshot.originals['sisventas/ventas'].v1.total++,
 x=>x.snapshot.databaseId='other',x=>x.actor.permissionRevision++,x=>x.snapshot.cutId='other',
 x=>x.proposal.patch['sisventas/clientes/c2']=null,x=>delete x.proposal.patch['sisventas/pagos/pago2']
])test('stale or changed proposal: '+mutation.toString(),()=>{
 const input=fixture(),proposal=prepare(input),req={...input,proposal};mutation(req);
 const prior=structuredClone(req);a.throws(()=>revalidate(req),rejected);a.deepEqual(req,prior);
});
test('a legacy external sale reference is a veto only',()=>{
 const input=fixture();input.snapshot.originals['sisventas/ordenes'].oc={ventaId:'#123'};
 a.throws(()=>prepare(input),rejected);
});
test('unknown structure cannot stand in for original rows',()=>{
 const input=fixture();input.snapshot.originals.sv_fiscal_emissions={invoice:null};
 a.throws(()=>prepare(input),rejected);
});
test('client without business records produces exactly one controlled target',()=>{
 const input=fixture();input.clientKey='solo';
 input.snapshot.originals['sisventas/clientes'].solo={nombre:'Otro ficticio'};
 a.deepEqual(prepare(input).patch,{'sisventas/clientes/solo':null});
});
