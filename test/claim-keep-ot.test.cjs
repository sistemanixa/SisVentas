'use strict';
const {test}=require('node:test'), a=require('node:assert/strict');
const {requireSupportAction,planUnresolvedKeepingOT}=require('../cotizador/claim-delete-policy');
const row=()=>({cod:'SERVICE-FAKE',desc:'Ficticio',vendida:1,qty:1,esManoDeObra:true,punit:100,sub:100,costoUnitarioCompra:20,entregada:0,instalada:0,devueltaPendiente:0,devuelta:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false});
const input=()=>({ventas:{sale:{id:'SP-FICTICIO',origen:'reclamo',reclamoKey:'claim',otId:'ot',total:100,responsableUid:'u',clienteFbKey:'client',items:[]}},reclamos:{claim:{id:'R-FICTICIO',ventaKey:'sale',otKey:'ot',descripcion:'Ficticio'}},ordenes_trabajo:{ot:{id:'OT-FICTICIA',origen:'reclamo',reclamoKey:'claim',ventaFbKey:'sale',clienteFbKey:'client',materiales:[row()],fecha:'2026-12-02'}},agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otKey:'ot',ventaFbKey:'sale',fecha:'2026-12-02',descripcion:'Ficticio'}}});

const profile={rol:'administrativo',activo:true};
const permissions={indiceVersion:2,indiceModulos:{soporte:true},acciones:{soporte:{resolver:true,eliminar:false}}};
test('Resolver y Eliminar son permisos independientes',()=>{
  requireSupportAction(profile,permissions,'resolver');
  a.throws(()=>requireSupportAction(profile,permissions,'eliminar'),{statusCode:403});
  const inverse=structuredClone(permissions);
  inverse.acciones.soporte={resolver:false,eliminar:true};
  requireSupportAction(profile,inverse,'eliminar');
  a.throws(()=>requireSupportAction(profile,inverse,'resolver'),{statusCode:403});
});
test('Cierre mantiene OT con notas, Agenda e historial y retira sólo la venta propia',()=>{
  const i=input();
  i.ordenes_trabajo.ot.notasTecnico={n:{texto:'Visita'}};
  i.reclamos.claim.historial=[{texto:'Alta'}];
  const graph={claim:i.reclamos.claim,claimKey:'claim',orders:i.ordenes_trabajo,agenda:i.agenda,sale:i.ventas.sale,saleKey:'sale'};
  const before=structuredClone(i);
  const plan=Object.fromEntries(Object.entries(i).map(([k,v])=>['sisventas/'+k+'/'+Object.keys(v)[0],null]));
  const run=()=>planUnresolvedKeepingOT(graph,plan,{uid:'a',at:123,profile,permissions});
  const result=run();
  a.deepEqual(i,before);
  a.deepEqual(Object.keys(result).sort(),['sisventas/reclamos/claim','sisventas/ventas/sale']);
  a.equal(result['sisventas/ventas/sale'],null);
  const claim=result['sisventas/reclamos/claim'];
  a.equal(claim.otKey,'ot');a.equal(claim.ventaKey,undefined);
  a.equal(claim.resolucion,'sin_resolver');a.equal(claim.historial[0].texto,'Alta');
  plan['sisventas/pagos/otro']=null;
  a.throws(run,{code:'SV_CLAIM_CLOSE_SCOPE'});
  delete plan['sisventas/pagos/otro'];
  i.ordenes_trabajo.ot.materiales[0].entregada=1;
  a.throws(run);
});
