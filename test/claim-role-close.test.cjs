'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const ROOT=require('node:path').resolve(__dirname,'..'),load=p=>require(ROOT+'/'+p);
for(const mode of ['close-keep-ot','delete-support'])test(mode,async()=>{
 const original={id:'R-FAKE',estado:'ot_activa',ventaKey:'sale',otKey:'ot',historial:[{texto:'Alta'},{texto:'Cierre original'}]};
 const input={ventas:{sale:{id:'SP-FAKE',total:100,origen:'reclamo',reclamoKey:'claim',otId:'ot',responsableUid:'u',clienteFbKey:'client'}},
  reclamos:{claim:original},pagos:{},presupuestos:{},
  ordenes_trabajo:{ot:{id:'OT-FAKE',origen:'reclamo',reclamoKey:'claim',ventaFbKey:'sale',clienteFbKey:'client'}},
  agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otFbKey:'ot',ventaFbKey:'sale',fecha:'2026-12-02'}}};
 const f=await load('test/helpers/sale-delete-native-http-lab.cjs').create({sourceRoot:ROOT,mode:'targeted',claimDelete:true,input});
 try{
  f.set('sv_permisos/admin/indiceModulos/soporte',true);f.set('sv_permisos/admin/acciones/soporte/eliminar',true);

  const p=structuredClone(f.get('sv_permisos/admin'));
  p.acciones={soporte:{resolver:mode==='close-keep-ot',eliminar:mode==='delete-support'},ventas:{eliminar:false},ot:{eliminar:false}};
  f.set('sv_permisos/administrativo',p); f.set('sv_chat_roles/u/rol','administrativo');
  const body={id:'support-fictitious-001',mode,reclamoKey:'claim',expectedHash:load('cotizador/labor-guard').digest(f.get('sisventas/reclamos/claim'))};
  const denied=await f.request({...body,id:'denied-support-001',mode:mode==='close-keep-ot'?'delete-support':'close-keep-ot'});
  assert.equal(denied.status,403);assert.equal(f.commits.length,0);
  const reply=await f.request(body);assert.equal(reply.status,200,JSON.stringify(reply));

  assert.equal(f.get('sisventas/ventas/sale'),null);
  if(mode==='close-keep-ot'){
   assert.equal(f.get('sisventas/reclamos/claim').otKey,'ot');
   assert.deepEqual(f.get('sisventas/ordenes_trabajo/ot'),input.ordenes_trabajo.ot);
   assert.deepEqual(f.get('sisventas/agenda/event'),input.agenda.event);
  } else assert.equal(f.get('sisventas/reclamos/claim'),null);
  assert.equal((await f.request(body)).status,200);assert.equal(f.commits.length,1);
 }finally{await f.close()}
});
test('Administrativo puede cancelar el cierre con OT sin ejecutar el comando',async()=>{
 const {functionSource}=require('./helpers/app-functions.cjs');
 const claim={estado:'ot_activa',ventaKey:'s',otKey:'o'},questions=[];
 const c={SP_DATA:{c:claim},SP_MODAL_KEY:'c',currentRole:'administrativo',notify:m=>assert.fail(m),
 window:{fbDB:{},fbRef:()=>1,fbGet:async()=>({val:()=>claim}),svCapturarContextoOperacion:()=>()=>true,
 tienePermiso:k=>k==='soporte.resolver',SVFinancialCommands:{closeKeepingOT:()=>assert.fail('cancelada')}},
 svConfirm:async m=>{questions.push(m);return false}};
 vm.createContext(c);
 for(const name of ['spTieneDerivadosCierre','spCerrarSinResolver'])vm.runInContext(functionSource(name),c);
 await c.spCerrarSinResolver();assert.equal(questions.length,1);assert.match(questions[0],/conservarán la OT/);
});
