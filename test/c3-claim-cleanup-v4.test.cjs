'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {digest}=require('../cotizador/labor-guard');
const {functionSource}=require('./helpers/app-functions.cjs');
function notices(list,ahora){
 const source=functionSource('generarNotificaciones');
 const from=source.indexOf("if (typeof otData !== 'undefined')"),end=source.indexOf("\n  }",from);
 a.ok(from>0&&end>from);
 const todasNotifs=[],enabled={activo:true};
 vm.runInNewContext(source.slice(from,end+4),{ahora,todasNotifs,otData:Object.values(list||{}),
  NOTIF_CONFIG:{ot_sin_tecnico:enabled,ot_hoy:enabled},
  ...require('./helpers/app-functions.cjs').load({},['_fechaEsDia','_fechaCalendarioLocal'])});
 return todasNotifs.map(n=>n.id);
}
async function fixture(ahora,change=()=>{}){
 const fecha=[ahora.getFullYear(),String(ahora.getMonth()+1).padStart(2,'0'),String(ahora.getDate()).padStart(2,'0')].join('-');
 const ids={origen:'reclamo',reclamoKey:'claim',clienteFbKey:'client'};
 const input={pagos:{},presupuestos:{},comprobantesVenta:{},
  ventas:{sale:{...ids,id:'SP-C3',otId:'ot',total:100,responsableUid:'u',items:[]}},
  reclamos:{claim:{id:'R-C3',clienteFbKey:'client',estado:'ot_activa',ventaKey:'sale',ventaFbKey:'sale',ventaId:'SP-C3',
   otKey:'ot',otId:'OT-C3',descripcion:'Visita',historial:[{texto:'Alta'}]}},
  ordenes_trabajo:{ot:{...ids,id:'OT-C3',ventaFbKey:'sale',estado:'pendiente',tecnico:'Demo',materiales:[],fecha},
   other:{id:'OT-OTRA',estado:'pendiente',tecnico:'Otro',clienteFbKey:'client',fecha}},
  agenda:{event:{...ids,tipo:'reclamo',otKey:'ot',ventaFbKey:'sale',fecha},other:{otKey:'other',fecha}}};
 change(input);
 const f=await create({mode:'targeted',input,claimDelete:true,offlineClaim:true});
 f.set('sv_permisos/admin/indiceModulos/soporte',true);
 f.set('sv_permisos/admin/acciones/soporte/eliminar',true);
 const get=k=>f.get('sisventas/'+k);
 const command=(id,mode)=>({id,reclamoKey:'claim',expectedHash:digest(get('reclamos/claim')),...(mode?{mode}:{})});
 return {...f,read:get,command};
}
for(const close of [true,false])test('C3 sin cobro ni instalación · '+(close?'cerrar y luego eliminar':'eliminar directo'),async()=>{
 const now=new Date(),f=await fixture(now),get=f.read;
 const retained=['clientes/client','agenda/other','ordenes_trabajo/other','comisiones','comisiones_generacion','gastos','ctaemp','pagos','stock'];
 const before=retained.map(get);
 a.ok(before[0]&&before[1]&&before[2]&&before[3]);
 a.deepEqual(notices(get('ordenes_trabajo'),now).sort(),['ot_hoy_OT-C3','ot_hoy_OT-OTRA']);
 const body=f.command('c3-claim-visit',close?'close-unresolved':null);
 const result=await f.request(body);
 a.equal(result.statusCode,200);a.equal(result.body.ventaKey,'sale');
 a.deepEqual(await f.request(body),result);a.equal(f.commits.length,1);
 const receipt=f.get('sv_labor_receipts/'+body.id);
 a.equal(receipt.digest,digest(body));a.equal(receipt.actorUid,'u');
 for(const key of ['ventas/sale','ordenes_trabajo/ot','agenda/event']){
  a.equal(get(key),null);a.equal(f.commits[0].patch['sisventas/'+key],null);
 }
 a.deepEqual(notices(get('ordenes_trabajo'),now),['ot_hoy_OT-OTRA']);
 if(close){
  const claim=get('reclamos/claim');
  a.equal(claim.resolucion,'sin_resolver');a.equal(claim.estado,'cerrado');
  a.equal(claim.historial[0].texto,'Alta');a.equal(claim.historial.at(-1).actorUid,'u');
  for(const field of ['otKey','otId','ventaKey','ventaFbKey','ventaId'])a.equal(claim[field],undefined);
  await a.rejects(f.request({...body,expectedHash:digest(claim)}),{statusCode:409});
  a.equal(f.commits.length,1);
  const final=f.command('c3-claim-final');
  a.equal((await f.request(final)).statusCode,200);
  a.equal(f.commits.length,2);
 }
 a.equal(get('reclamos/claim'),null);
 a.deepEqual(retained.map(get),before);
});

for(const domain of ['gastos','ctaemp','comisiones_generacion'])test('C3 · conservar comisión vinculada en '+domain,async()=>{
 const f=await fixture(new Date(),input=>{
  const row={tipo:'comision',ventaFbKey:'sale',monto:7,estado:'pendiente'};
  input[domain]=domain==='ctaemp'?{empleado:{mov:row}}:{mov:row};
 });
 const original=f.get('sisventas');
 for(const mode of ['close-unresolved',null]){
  await a.rejects(f.request(f.command('c3-commission',mode)),{statusCode:409,code:'SV_SALE_DELETE_FINANCIAL_DEPENDENCY'});
  a.equal(f.commits.length,0);
  a.deepEqual(f.get('sisventas'),original);
 }
});
test('C3 · revisión previa vencida impide retirar la visita',async()=>{
 const f=await fixture(new Date()),body=f.command('c3-claim-stale','close-unresolved');
 f.set('sisventas/reclamos/claim/descripcion','Revisado');
 const before=f.get('sisventas');
 await a.rejects(f.request(body),{statusCode:409});
 a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,0);
});
test('C3 · cancelar el diálogo libera el botón sin invocar el comando',async()=>{
 const f=await fixture(new Date()),before=f.get('sisventas'),prompts=[],calls=[];
 const window={fbDB:{},tienePermiso:()=>true,svCapturarContextoOperacion:()=>()=>true,
  fbRef:(_,p)=>p,fbGet:async path=>({val:()=>f.get(path)}),
  SVFinancialCommands:{closeUnresolvedClaim:()=>calls.push('write')}};
 const btn={innerHTML:'Cerrar',setAttribute(){},removeAttribute(){}};
 const c=require('./helpers/app-functions.cjs').load({window,currentRole:'admin',SP_MODAL_KEY:'claim',
  SP_DATA:{claim:f.read('reclamos/claim')},notify:a.fail,svConfirm:async msg=>{prompts.push(msg);return false;}},
  ['spTieneDerivadosCierre','spCerrarSinResolver']);
 await c.spCerrarSinResolver(btn);
 a.equal(prompts.length,1);a.match(prompts[0],/Agenda/);
 a.deepEqual(calls,[]);a.equal(f.commits.length,0);
 a.equal(window._spEliminacionesEnCurso.size,0);
 a.equal(btn.disabled,false);a.equal(btn.innerHTML,'Cerrar');
 a.deepEqual(f.get('sisventas'),before);
});
test('C3 · una visita de agenda con procedencia incompatible bloquea el cierre',async()=>{
 const f=await fixture(new Date(),i=>{i.agenda.event.origen='manual';});
 const before=f.get('sisventas');
 await a.rejects(f.request(f.command('c3-claim-agenda','close-unresolved')),{statusCode:409,code:'SV_CLAIM_DELETE_AGENDA'});
 a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,0);
});
