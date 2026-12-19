'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {digest}=require('../cotizador/labor-guard');
const Checklist=require('../cotizador/ot-checklist-model');

async function setup(mode='targeted',offlinePaymentHistory=false){
 const link={origen:'reclamo',reclamoKey:'claim',clienteFbKey:'client'};
 const ot={...link,id:'OT-C3',estado:'completada',ventaFbKey:'sale',materiales:[],progreso:100,
  checks:{preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)}};
 const input={comprobantesVenta:{},pagos:{},presupuestos:{},
  reclamos:{claim:{id:'R-C3',estado:'ot_activa',clienteFbKey:'client',otKey:'ot',otId:ot.id,ventaKey:'sale',historial:[{texto:'Alta'}]}},
  ventas:{foreign:{id:'V-OTRA',clienteFbKey:'client',total:300,responsableUid:'u',items:[]},sale:{...link,id:'SP-C3',otId:'ot',total:100,responsableUid:'u',items:[]}},
  ordenes_trabajo:{ot,other:{id:'OT-2',estado:'pendiente',clienteFbKey:'client'}},
  agenda:{event:{...link,tipo:'reclamo',otKey:'ot',ventaFbKey:'sale'},other:{otKey:'other'}}};
 const f=await create({mode,input,claimDelete:true,offlineClaim:true,offlinePaymentHistory});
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

async function readHistory(f,key){
 const app={},detail={style:{}};
 const api=require('../js/core/sale-payment-history.v1').create({
  SVSalePaymentHistorySDK:true,fbDB:{app},fbAuth:{app,currentUser:{uid:'u'}},currentRole:'admin',currentUserUid:'u',
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,location:{hash:'#/detalle'},
  document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>detail}),
  fbRef:(_,path)=>path,fbGet:async path=>{return {val:()=>f.get(path)};}
 });
 try{return await api.opening(()=>true).read(key);}
 finally{api.dispose();}
}
for(const [mode,kind]of [['indexed','sale'],['targeted','ot']])test('C3 · conciliación de checklist e historial de cobros · '+kind,async()=>{
 const f=await setup(mode,true);
 const H=require('../cotizador/sale-payment-history-projection');
 const I=require('../cotizador/payment-membership-index');
 const Shape=require('../cotizador/purchase-exterior-source-shape');
 const shape=Shape.recordPath('sisventas/ventas/sale');
 const before=f.get(H.ROOT),raw=f.get('sv_ot_checklists/ot');
 const original=f.read('ventas/sale');
 a.equal((await readHistory(f,'sale')).id,original.id);
 const other=await readHistory(f,'foreign');
 const command=f.command(kind);
 const response=await f.request(command);
 a.equal(response.statusCode,200);
 const after=f.get(H.ROOT);
 a.equal(after.current.sale.complete,false);
 a.equal(f.commits[0].patch[H.ROOT+'/current/sale/complete'],false);
 a.deepEqual(after.records.sale,before.records.sale);
 a.deepEqual(after.current.foreign,before.current.foreign);
 a.deepEqual(after.records.foreign,before.records.foreign);
 await a.rejects(readHistory(f,'sale'),/requiere actualización/);
 a.deepEqual(await readHistory(f,'foreign'),other);
 a.deepEqual(f.get(shape),Shape.image('sisventas/ventas/sale',f.read('ventas/sale')));
 const final=f.command('all');
 a.equal((await f.request(final)).statusCode,200);
 a.equal(f.get(shape),null);
 a.equal(f.get(H.ROOT+'/current/sale/complete'),false);
 a.deepEqual(await readHistory(f,'foreign'),other);
 const receipt=f.get('sv_labor_receipts/'+command.id);
 a.equal(classify({key:'ot',number:'OT-C3',actor:'u',command,receipt,raw:f.get('sv_ot_checklists/ot'),
  order:f.read('ordenes_trabajo/ot'),claim:f.read('reclamos/claim')}),'evidencia-retenida');
 a.deepEqual(f.get('sv_ot_checklists/ot'),raw);
 const stored=f.get(H.ROOT),rebuilt=H.prepare({sales:f.read('ventas'),payments:f.read('pagos')||{},
  index:f.get(I.INDEX_ROOT),previous:stored})[H.ROOT];
 a.deepEqual(Object.keys(rebuilt.records),['foreign']);
 a.deepEqual(Object.keys(rebuilt.current),['foreign']);
 a.equal(rebuilt.coverage.saleCount,1);
 a.deepEqual(rebuilt.records.foreign.paymentHistory,before.records.foreign.paymentHistory);
 a.deepEqual(f.get(H.ROOT),stored);
 a.equal(f.commits.length,2);
});

// Operación exclusiva de la fixture en memoria. No es un adaptador RTDB.
// Una única llamada síncrona decide y sustituye sólo la proyección auxiliar.
function prepareLocalReconciliation(f,command,removal){
 const H=require('../cotizador/sale-payment-history-projection');
 const I=require('../cotizador/payment-membership-index');
 const certificate=()=>{
  const read=id=>f.get('sv_labor_receipts/'+id);
  const receipt=read(command.id),last=read(removal.id);
  a.equal(f.get('sv_labor_guard'),null);
  a.equal(f.get('sv_chat_roles/u/activo'),true);
  a.equal(f.get('sv_chat_roles/u/rol'),'admin');
  a.equal(f.get('sv_permisos/admin/acciones/soporte/eliminar'),true);
  a.equal(f.get('sv_permisos/admin/acciones/ventas/eliminar'),true);
  a.equal(f.get('sv_access_resets/u/required'),false);
  a.equal(f.read('ventas/sale'),null);
  a.equal(f.read('reclamos/claim'),null);
  a.equal(f.read('agenda/event'),null);
  a.equal(last.actorUid,'u');a.equal(last.digest,digest(removal));
  a.equal(last.result.committed,true);a.equal(last.result.reclamoKey,command.reclamoKey);
  const raw=f.get('sv_ot_checklists/ot');
  a.equal(classify({key:'ot',number:'OT-C3',actor:'u',command,receipt,raw,
   order:f.read('ordenes_trabajo/ot'),claim:f.read('reclamos/claim')}),'evidencia-retenida');
  return {raw,receipt,last,session:f.get('sv_access_resets/u'),profile:f.get('sv_chat_roles/u'),
   permissions:f.get('sv_permisos/admin'),commits:f.commits.length,sales:f.read('ventas'),
   payments:f.read('pagos')||{},index:f.get(I.INDEX_ROOT),previous:f.get(H.ROOT)};
 };
 const captured=certificate();
 a.equal(captured.previous.current.sale.complete,false);
 const next=H.prepare(captured)[H.ROOT];
 a.deepEqual(Object.keys(next.records).sort(),Object.keys(captured.sales).sort());
 a.deepEqual(Object.keys(next.current).sort(),Object.keys(captured.sales).sort());
 a.equal(next.coverage.revision,captured.previous.coverage.revision+1);
 return ()=>{
  const fresh=certificate();
  a.deepEqual(fresh,captured,'corte modificado');
  f.set(H.ROOT,next);
 };
}
test('C3 · sustituir sólo la proyección de cobros de la fixture sin afectar evidencia',async()=>{
 const f=await setup('indexed',true),H=require('../cotizador/sale-payment-history-projection');
 const other=await readHistory(f,'foreign');
 const command=f.command('sale');await f.request(command);
 const removal=f.command('all');await f.request(removal);
 const protectedRows=()=>['sisventas','sv_labor_receipts','sv_ot_checklists','sv_sale_delete_relations','sv_client_accounts',
  'sv_client_history','sv_sale_financial_dependencies','sv_commercial_pages','sv_labor_indexes'].map(f.get);
 const immutable=protectedRows(),revision=f.get(H.ROOT+'/coverage/revision');
 const one=prepareLocalReconciliation(f,command,removal),two=prepareLocalReconciliation(f,command,removal);
 one();
 a.throws(two);
 const rebuilt=f.get(H.ROOT);
 a.equal(rebuilt.coverage.revision,revision+1);
 a.equal(rebuilt.coverage.saleCount,1);
 a.deepEqual(Object.keys(rebuilt.current),['foreign']);
 a.deepEqual(Object.keys(rebuilt.records),['foreign']);
 await a.rejects(readHistory(f,'sale'),/Falta el historial/);
 a.deepEqual(await readHistory(f,'foreign'),other);
 a.deepEqual(protectedRows(),immutable);
 a.equal(f.commits.length,2);
});
test('C3 · una edición concurrente impide sustituir la proyección preparada',async()=>{
 const f=await setup('indexed',true),H=require('../cotizador/sale-payment-history-projection');
 const command=f.command('sale');await f.request(command);
 const removal=f.command('all');await f.request(removal);
 const publish=prepareLocalReconciliation(f,command,removal);
 f.set('sisventas/ventas/foreign/obs','edición de control');
 const prior=f.get(H.ROOT),proof=f.get('sv_ot_checklists');
 a.throws(publish,/corte modificado/);
 a.deepEqual(f.get(H.ROOT),prior);a.deepEqual(f.get('sv_ot_checklists'),proof);
 a.equal(f.read('ventas/foreign/obs'),'edición de control');
 a.throws(()=>prepareLocalReconciliation(f,{...command,id:removal.id},removal));
});

const coordinator=require('../cotizador/sale-delete-history-coordinator-v4');
const fs=require('node:fs'),path=require('node:path');
async function demoCut(t){
 const f=await setup('indexed',true),command=f.command('sale');
 const original=f.read('ventas/sale');
 await f.request(command);
 const removal=f.command('all');
 await f.request(removal);
 const seed={command,removal,original,receipt:f.get('sv_labor_receipts/'+command.id),
  last:f.get('sv_labor_receipts/'+removal.id),claim:f.read('reclamos/claim'),event:f.read('agenda/event'),
  order:f.read('ordenes_trabajo/ot'),checklist:f.get('sv_ot_checklists/ot'),guard:f.get('sv_labor_guard'),
  profile:f.get('sv_chat_roles/u'),permissions:f.get('sv_permisos/admin'),reset:f.get('sv_access_resets/u'),
  sales:f.read('ventas'),payments:f.read('pagos')||{},index:f.get(require('../cotizador/payment-membership-index').INDEX_ROOT),
  previous:f.get(require('../cotizador/sale-payment-history-projection').ROOT)};
 const directory=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'demo-c3-'));
 const user={uid:'u',sessionId:'demo',version:'lab-v1',active:true,permissionRevision:1};
 const options={directory,mode:'fictional-c3',current:()=>user};
 const opened=[];
 function open(extra={}){
  const db=coordinator.open({...options,...extra});
  opened.push(db);return db;
 }
 t.after(()=>{for(const db of opened)db.close();fs.rmSync(directory,{recursive:true,force:true});});
 return {open,user,seed,directory};
}
test('C3 · arranque limpio tras caída antes y después del commit de historial',async t=>{
 const {open,user,seed,directory}=await demoCut(t),db=open({seed});
 const original=db.inspect(),ticket=db.prepare(),other=db.prepare();
 for(const stage of ['staged','committed']){
  const run=require('node:child_process').spawnSync(process.execPath,['-e',`
   const db=require('./cotizador/sale-delete-history-coordinator-v4').open({
    mode:'fictional-c3',directory:${JSON.stringify(directory)},current:()=>(${JSON.stringify(user)}),
    checkpoint:phase=>{if(phase==='${stage}')process.exit(77)}
   });
   db.confirm(${JSON.stringify(ticket)});
  `],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:15000});
  a.equal(run.status,77,run.stderr);
  if(stage==='staged'){a.equal(open().recover(ticket),null);a.deepEqual(db.inspect(),original);}
 }
 const fresh=open(),result=fresh.recover(ticket),after=fresh.inspect();
 a.equal(result.committed,true);a.equal(result.newRevision,original.rev+1);
 a.deepEqual(fresh.confirm(ticket),result);a.throws(()=>db.confirm(other));
 a.deepEqual(after.source,original.source);
 a.deepEqual(Object.keys(after.history.records),['foreign']);
 a.deepEqual(Object.keys(after.history.current),['foreign']);
 a.deepEqual(after.history.records.foreign.paymentHistory,original.history.records.foreign.paymentHistory);
 a.deepEqual(db.inspect(),after);
 user.sessionId='otro';a.throws(()=>db.recover(ticket));
});
test('C3 · exclusión entre conexiones y cambio de sesión al confirmar',async t=>{
 const {open,user,seed}=await demoCut(t);
 let second,other,locked=false;
 const db=open({seed,checkpoint:phase=>{
  if(phase==='staged'){
   a.throws(()=>second.confirm(other),/locked/);locked=true;user.active=false;
  }
 }});
 second=open();other=second.prepare();
 const ticket=db.prepare(),before=db.inspect();
 a.throws(()=>db.confirm(ticket),/incompatible/);a.ok(locked);
 user.active=true;a.deepEqual(db.inspect(),before);a.equal(second.recover(ticket),null);
});
test('C3 · deriva del origen sin avance de revisión bloquea el plan pendiente',async t=>{
 const {open,seed,directory}=await demoCut(t),db=open({seed});
 const ticket=db.prepare(),{source,history}=db.inspect();
 source.sales.foreign.total++;
 const other=new (require('node:sqlite').DatabaseSync)(path.join(directory,'sale-delete-history.sqlite'));
 try{other.prepare('UPDATE cut SET source=?').run(JSON.stringify(source));}finally{other.close();}
 a.throws(()=>db.confirm(ticket),/incompatible/);a.deepEqual(db.inspect().history,history);
});
for(const [name,mutate] of [
 ['venta reaparecida',s=>s.sales.sale=s.original],
 ['recibo ajeno',s=>s.receipt.actorUid='otro'],
 ['otra invalidación',s=>s.previous.current.foreign.complete=false],
 ['evidencia incompleta',s=>s.checklist.revision++],
 ['deriva de índice',s=>s.index.coverage.sequence++]
])test('C3 · impedir sustitución por '+name,async t=>{
 const {open,seed}=await demoCut(t);mutate(seed);
 const db=open({seed});a.throws(()=>db.prepare());a.deepEqual(db.inspect().history,seed.previous);
});
test('C3 · reapertura independiente y rechazo de recibo alterado',async t=>{
 const {open,seed,directory,user}=await demoCut(t),db=open({seed});
 const ticket=db.prepare(),receipt=db.confirm(ticket);
 const run=require('node:child_process').spawnSync(process.execPath,['-e',`
  const db=require('./cotizador/sale-delete-history-coordinator-v4').open({
   mode:'fictional-c3',directory:${JSON.stringify(directory)},current:()=>(${JSON.stringify(user)})
  });
  require('node:assert/strict').deepEqual(db.recover(${JSON.stringify(ticket)}),${JSON.stringify(receipt)});
  db.close();
 `],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:15000});
 a.equal(run.status,0,run.stderr);
 const other=new (require('node:sqlite').DatabaseSync)(path.join(directory,'sale-delete-history.sqlite'));
 try{other.prepare('UPDATE journal SET receipt=? WHERE id=?').run(JSON.stringify({...receipt,committed:false}),ticket.id);}
 finally{other.close();}
 a.throws(()=>db.recover(ticket),/incompatible/);a.throws(()=>db.confirm(ticket),/incompatible/);
});
