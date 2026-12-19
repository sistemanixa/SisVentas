'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {digest}=require('../cotizador/labor-guard');
const Checklist=require('../cotizador/ot-checklist-model');

async function setup(mode='targeted'){
 const link={origen:'reclamo',reclamoKey:'claim',clienteFbKey:'client'};
 const ot={...link,id:'OT-C3',estado:'completada',ventaFbKey:'sale',materiales:[],progreso:100,
  checks:{preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)}};
 const input={comprobantesVenta:{},pagos:{},presupuestos:{},
  reclamos:{claim:{id:'R-C3',estado:'ot_activa',clienteFbKey:'client',otKey:'ot',otId:ot.id,ventaKey:'sale',historial:[{texto:'Alta'}]}},
  ventas:{foreign:{id:'V-OTRA',clienteFbKey:'client',total:300,responsableUid:'u',items:[]},sale:{...link,id:'SP-C3',otId:'ot',total:100,responsableUid:'u',items:[]}},
  ordenes_trabajo:{ot,other:{id:'OT-2',estado:'pendiente',clienteFbKey:'client'}},
  agenda:{event:{...link,tipo:'reclamo',otKey:'ot',ventaFbKey:'sale'},other:{otKey:'other'}}};
 const f=await create({mode,input,claimDelete:true,offlineClaim:true});
 f.set('sv_permisos/admin/indiceModulos/soporte',true);
 f.set('sv_permisos/admin/acciones/soporte/eliminar',true);
 for(const key of ['ot','other'])f.set('sv_ot_checklists/'+key,Checklist.plan(null,input.ordenes_trabajo[key],
  {phase:'preparacion',index:0,value:true,id:'checklist-'+key,uid:'u',at:1}));
 const read=k=>f.get('sisventas/'+k);
 function command(kind){
  const body={id:'documentary-'+kind,reclamoKey:'claim',expectedHash:digest(read('reclamos/claim'))};
  if(kind==='all')return body;
  const isOT=kind==='ot';
  return {...body,mode:'detach-'+kind,targetKey:isOT?'ot':'sale',targetHash:digest(read(isOT?'ordenes_trabajo/ot':'ventas/sale'))};
 }
 return {...f,read,command};
}

const Relations=require('../cotizador/sale-delete-target-index');
// Sólo diagnóstico del expediente entregado al ensayo. Nunca autoriza borrar.
function classify({key,number,actor,command,receipt,raw,claim,order}){
 if(order)return order.id===number?'vigente':'identidad-incompatible';
 if(!raw)return 'falta-original';
 try{Checklist.validate(raw);}catch{return 'original-invalido';}
 if(!receipt)return 'sin-recibo-verificable';
 const r=receipt.result;
 if(receipt.actorUid!==actor||receipt.digest!==digest(command)||r?.committed!==true||!r.ok||
    r.reclamoKey!==command.reclamoKey||r.targetKey!==command.targetKey||
    command.mode!=='detach-'+r.detachedKind||!['ot','sale'].includes(r.detachedKind)||
    (r.detachedKind==='ot'?r.targetKey!==key:r.targetKey!==r.ventaKey))return 'intento-ajeno';
 const expected={otKey:key,numero:number,checklist:{revision:raw.revision,sha256:digest(raw)}};
 if(!Array.isArray(r.evidenciaOTRetirada)||r.evidenciaOTRetirada.length!==1||
    digest(r.evidenciaOTRetirada[0])!==digest(expected))return 'referencia-incompatible';
 if(claim&&!Object.values(claim.historial||{}).some(e=>e.actorUid===actor&&
    Array.isArray(e.evidenciaOTRetirada)&&digest(e.evidenciaOTRetirada)===digest([expected])))return 'falta-traza';
 return 'evidencia-retenida';
}
function verifyBranches(f,mode,kind,final){
 for(const p of ['ordenes_trabajo/ot','agenda/event',...(final?['reclamos/claim']:[]),
  ...(kind==='sale'||final?['ventas/sale']:[])]){
  a.equal(f.read(p),null,p);
  a.equal(f.get(Relations.recordPath('sisventas/'+p)),null,p);
 }
 a.equal(f.read('listados_resumen/ordenes_trabajo/ot'),null);
 a.ok(f.read('listados_resumen/ordenes_trabajo/other'));
 if(mode==='indexed'){
  a.equal(f.get('sv_client_history/v1/sources/ordenes_trabajo/ot'),null);
  a.ok(f.get('sv_client_history/v1/sources/ordenes_trabajo/other'));
  a.equal(!!f.get('sv_client_history/v1/sources/reclamos/claim'),!final);
 }
 const keepSale=kind==='ot'&&!final;
 a.equal(f.get('sv_client_accounts/v1/coverage/all/salesRecords'),keepSale?2:1);
 a.equal(!!f.read('ventas/sale'),keepSale);
 if(keepSale)a.equal(f.read('ventas/sale').otId,undefined);
 a.equal(!!f.read('listados_resumen/reclamos/claim'),!final);
}
for(const [mode,kind] of [['targeted','ot'],['targeted','sale'],['indexed','sale']])test('C3 · retiro documental '+mode+' '+kind,async()=>{
 const f=await setup(mode),command=f.command(kind),raw=f.get('sv_ot_checklists');
 const other=()=>['ventas/foreign','ordenes_trabajo/other','agenda/other','clientes/client'].map(f.read);
 const before=other(),result=await f.request(command);
 a.equal(result.statusCode,200);a.equal(result.body.operationId,command.id);
 a.deepEqual(await f.request(command),result);a.equal(f.commits.length,1);
 const receipt=f.get('sv_labor_receipts/'+command.id),claim=f.read('reclamos/claim');
 a.equal(claim.estado,'visita');a.equal(claim.otKey,undefined);
 a.deepEqual(f.get('sv_ot_checklists'),raw);
 const record={key:'ot',number:'OT-C3',actor:'u',command,receipt,claim,raw:raw.ot,order:f.read('ordenes_trabajo/ot')};
 a.equal(classify(record),'evidencia-retenida');
 verifyBranches(f,mode,kind,false);
 const trace=structuredClone(receipt);
 const final=f.command('all');
 a.equal((await f.request(final)).statusCode,200);
 verifyBranches(f,mode,kind,true);
 a.deepEqual(f.get('sv_labor_receipts/'+command.id),trace);
 a.equal(classify({...record,claim:f.read('reclamos/claim'),receipt:f.get('sv_labor_receipts/'+command.id)}),'evidencia-retenida');
 a.deepEqual(f.get('sv_ot_checklists'),raw);
 a.deepEqual(other(),before);
 for(const {patch}of f.commits)a.ok(!Object.keys(patch).some(p=>p==='sv_ot_checklists'||p.startsWith('sv_ot_checklists/')));
 a.equal(f.commits.length,2);
});
test('C3 · denuncias sobre copias de evidencia nunca cambian el archivo',async()=>{
 const f=await setup(),command=f.command('ot');
 await f.request(command);
 const receipt=f.get('sv_labor_receipts/'+command.id),raw=f.get('sv_ot_checklists/ot');
 const record={key:'ot',number:'OT-C3',actor:'u',command,receipt,raw,claim:f.read('reclamos/claim')};
 const modified=structuredClone(raw);modified.checks.preparacion[0]=false;
 for(const [fields,reason]of [
  [{receipt:null},'sin-recibo-verificable'],[{actor:'otro'},'intento-ajeno'],
  [{command:{...command,id:'operacion-ajena'}},'intento-ajeno'],
  [{claim:{historial:[]}},'falta-traza'],[{number:'OT-2'},'referencia-incompatible'],
  [{raw:null},'falta-original'],[{raw:{...raw,revision:99}},'original-invalido'],
  [{raw:modified},'referencia-incompatible'],[{order:f.read('ordenes_trabajo/other')},'identidad-incompatible']
 ])a.equal(classify({...record,...fields}),reason);
 a.deepEqual(f.get('sv_ot_checklists/ot'),raw);a.equal(f.commits.length,1);
});
test('C3 · retiro OT sin proveedor targeted conserva el expediente',async()=>{
 const f=await setup('indexed'),before=f.get('sv_ot_checklists');
 await a.rejects(f.request(f.command('ot')),{statusCode:409,code:'SV_CLAIM_DELETE_BLOCKED'});
 a.equal(f.commits.length,0);a.deepEqual(f.get('sv_ot_checklists'),before);
});

test('C3 · retiro general con checklist independiente no adquiere facultad documental',async()=>{
 const f=await setup(),before=f.get('sv_ot_checklists'),original=f.get('sisventas');
 await a.rejects(f.request(f.command('all')),{statusCode:409});
 a.equal(f.commits.length,0);
 a.deepEqual(f.get('sisventas'),original);a.deepEqual(f.get('sv_ot_checklists'),before);
});
