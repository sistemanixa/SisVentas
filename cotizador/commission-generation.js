'use strict';
const crypto=require('node:crypto'),M=require('./commission-generation-model');
const {description:commissionDescription}=require('./commission-public-response');
const CollectionProof=require('./commission-collection-proof'),PaymentIndex=require('./payment-membership-index'),Matcher=require('./payment-membership-matcher'),{pool}=require('./payment-snapshot');
const MAX_PAYMENT_CANDIDATES=10000,MAX_PAYMENT_BYTES=16*1024*1024,MAX_PAYMENT_TOTAL_BYTES=64*1024*1024;
const fail=(statusCode,message)=>Object.assign(Error(message),{statusCode});
const validKey=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const leaseMs=120000;
async function tx(ref,update){
 let listener;try{await new Promise((resolve,reject)=>{listener=()=>resolve();ref.on('value',listener,reject);});return await ref.transaction(update,undefined,false);}finally{if(listener)ref.off('value',listener);}
}
function createCommissionGeneration({db,commercial,enabled=false,from=0,now=Date.now,beforeCommit}){
 const read=async path=>(await db.ref(path).get()).val();
 const jobId=id=>'srv_'+M.hash(id).slice(0,40);
 async function readEmployees(sale){
  const first=sale.comisionadoPrincipalFbKey||sale.empleadoFbKey,second=sale.comisionado2FbKey||sale.empleado2FbKey;
  const ids=[first,second].filter(Boolean);
  if(ids.some(id=>!validKey(id)))return {};
  // Preserve legacy name/ambiguity checks. Current sales with canonical keys
  // never need to download every employee, their profile images or history.
  if((!first&&(sale.comisionadoPrincipal||sale.empleado))||(!second&&(sale.comisionado2||sale.empleado2)))return await read('sisventas/empleados')||{};
  const records=await Promise.all([...new Set(ids)].map(async id=>[id,await read('sisventas/empleados/'+id)]));
  return Object.fromEntries(records.filter(([,value])=>value));
 }
 async function authorize(req){if(!enabled)throw fail(503,'Generación de comisiones pendiente de habilitación');return commercial.authorize(req,'ventas');}
 async function readPayments(sale){
  // The maintained membership index enumerates candidates; original payments
  // remain authoritative. This internal reader does not invent user claims or
  // widen a browser's access. Each load owns its evidence and bounded workers.
  const observed=new Map(),cache=new Map(),readOne=path=>{if(!cache.has(path))cache.set(path,Promise.resolve().then(()=>read(path)).then(value=>{observed.set(path,M.hash(value));return value;}));return cache.get(path);};
  const coverage=PaymentIndex.validateCoverage(await readOne(PaymentIndex.COVERAGE_PATH)),paths=PaymentIndex.queryPaths(sale),members=new Map();
  await pool(paths,async path=>{const bucket=await readOne(path);if(bucket===null)return;if(!bucket||typeof bucket!=='object')throw fail(409,'El índice de cobros requiere revisión.');for(const [id,present]of Object.entries(bucket)){if(Array.isArray(bucket)&&present===null)continue;PaymentIndex.recordKey(id);if(present!==true)throw fail(409,'El índice de cobros requiere revisión.');if(!members.has(id))members.set(id,new Set());members.get(id).add(path);if(members.size>MAX_PAYMENT_CANDIDATES)throw fail(413,'La venta tiene demasiados cobros candidatos; requiere una revisión específica.');}},6);
  let bytes=0;const technical=new Set(Matcher.saleReferences(sale).technical),payments=await pool([...members].sort(([a],[b])=>a<b?-1:a>b?1:0),async([id,observedPaths])=>{
   const payment=await readOne('sisventas/pagos/'+id);
   if(!payment||typeof payment!=='object'||Array.isArray(payment)||payment._svListSummary||payment._svPagedSummary||payment.fbKey!=null&&payment.fbKey!==id)throw fail(409,'Un cobro del índice cambió o no está disponible.');
   const size=Buffer.byteLength(JSON.stringify(payment));bytes+=size;if(size>MAX_PAYMENT_BYTES||bytes>MAX_PAYMENT_TOTAL_BYTES)throw fail(413,'El historial de cobros requiere una revisión específica por su tamaño.');
   const entries=PaymentIndex.indexEntries(id,payment),expected=paths.filter(path=>Object.hasOwn(entries,path+'/'+id));if(!expected.length||expected.length!==observedPaths.size||expected.some(path=>!observedPaths.has(path)))throw fail(409,'La pertenencia de un cobro cambió; revisá el historial.');
   const refs=Matcher.paymentReferences(payment);if(refs.hasTechnicalRefs&&refs.technical.some(ref=>!technical.has(ref)))throw fail(409,'Un cobro tiene referencias técnicas contradictorias; requiere revisión.');
   return {...payment,fbKey:id};
  },6);
  const after=PaymentIndex.validateCoverage(await read(PaymentIndex.COVERAGE_PATH));if(M.hash(after)!==M.hash(coverage))throw fail(409,'El historial de cobros cambió durante la revisión.');
  return {payments:payments.filter(payment=>Matcher.belongsToSale(payment,sale)),observed};
 }
 function verifyPayments(evidence){
  if(typeof beforeCommit!=='function')throw fail(503,'Falta la verificación final del historial de cobros.');
  beforeCommit(async({readFresh})=>{
   if(typeof readFresh!=='function')throw fail(503,'Falta la lectura fresca del historial de cobros.');
   const coveragePath=PaymentIndex.COVERAGE_PATH,expected=evidence.observed.get(coveragePath);
   async function checkCoverage(){
    const current=PaymentIndex.validateCoverage(await readFresh(coveragePath));
    if(M.hash(current)!==expected)throw fail(409,'La cobertura de cobros cambió antes de confirmar.');
   }
   await checkCoverage();
   const originals=[...evidence.observed].filter(([path])=>path!==coveragePath);
   await pool(originals,async([path,hash])=>{
    if(M.hash(await readFresh(path))!==hash)throw fail(409,'Un cobro o su pertenencia cambió antes de confirmar.');
   },6);
   await checkCoverage();
  });
 }
 async function load(id,ownJob){
  if(!validKey(id))throw fail(400,'Venta inválida');
  const stored=await read('sisventas/ventas/'+id);if(!stored)throw fail(404,'Venta no disponible');const sale={...stored,fbKey:id};
  const [employees,comisiones,comisionesEmpleados,maxComisionPct,cargos]=await Promise.all([readEmployees(sale),...['config/comisiones','config/comisionesEmpleados','config/maxComisionPct','config/cargos'].map(p=>read('sisventas/'+p))]);
  const config={comisiones,comisionesEmpleados,maxComisionPct:maxComisionPct??10,cargos};
  const queries=async(node,field,value)=>(await db.ref('sisventas/'+node).orderByChild(field).equalTo(value).get()).val()||{};
  const aliases=[...new Set([sale.id,String(sale.id||'').replace(/^#/,''),'#'+String(sale.id||'').replace(/^#/,'')].filter(Boolean))];
  const paymentEvidence=await readPayments(sale);
  // Bounded independent lookups. Preserve the previous merge order for aliases.
  const filters=[['ventaFbKey',id],...aliases.flatMap(alias=>[['ventaId',alias],['venta',alias]])];
  const expenses=Object.assign({},...await pool(filters,([field,value])=>queries('gastos',field,value)));
  const payments=paymentEvidence.payments;
  const existing=Object.entries(expenses).filter(([,g])=>M.linked(g,sale)&&['tipoPagable','origen','tipo'].some(k=>/comisi/i.test(g[k]||''))&&(!ownJob||g.generacionServidorId!==ownJob)).map(([key,g])=>({key,empleadoFbKey:g.empleadoFbKey||g.empleadoId||String(g.legacyKey||'').split('/')[1]||'sin-identidad'}));
  // At most two distinct employees. Keep movements before controls per employee
  // and reduce in participant order, irrespective of completion order.
  const checks=await pool(M.employeesFor(sale,employees)||[],async emp=>{
   const found=[],moves=await read('sisventas/ctaemp/'+emp.fbKey)||{};
   for(const [key,m]of Object.entries(moves))if(m.tipo==='comision'&&M.linked(m,sale)&&(!ownJob||m.generacionServidorId!==ownJob))found.push({key,empleadoFbKey:emp.fbKey});
   const controls=await pool([...new Set([id,...aliases])],saleKey=>read('sisventas/comisiones_generacion/'+M.key('comision',[saleKey,emp.fbKey])),3);
   for(const control of controls)if(control&&(!ownJob||control.generacionServidorId!==ownJob))found.push({key:'control',empleadoFbKey:emp.fbKey});
   return found;
  },2);
  for(const group of checks)for(const record of group)existing.push(record);
  const data={sale,payments,employees:employees||{},config:config||{},existing};return {data,preview:M.preview(data),paymentEvidence};
 }
 async function inspect(actor,id){await commercial.assertRecord(actor,'ventas',id);const job=await read('sv_commission_generation/'+id);const p=(await load(id,job?.estado!=='completada'?job?.generacionServidorId:undefined)).preview;return job&&job.estado!=='completada'?{...p,status:'revision',motivo:job.estado==='revision'?'La generación incompleta requiere conciliación':'La generación está en curso o pendiente de reintento'}:p;}
 async function readCollectionProof(reader,actor,body){
  if(typeof reader!=='function')throw fail(503,'Falta verificar el cobro antes de confirmar');
  const [receipt,profile,reset]=await Promise.all([reader('sv_labor_receipts/'+body.cobroOperacionId),reader('sv_chat_roles/'+actor.uid),reader('sv_access_resets/'+actor.uid)]);
  const refs=CollectionProof.collectionProofReferences(receipt,body.ventaFbKey);
  if(!['admin','administrativo','vendedor','tecnico_vendedor','tecnico'].includes(profile?.rol))throw fail(403,'Usuario sin acceso al cobro');
  const [permissions,group,payment]=await Promise.all([reader('sv_permisos/'+profile.rol),reader('sisventas/cobros_grupos/'+refs.groupKey),reader('sisventas/pagos/'+refs.paymentKey)]);
  return CollectionProof.validateCollectionProof({actor,saleKey:body.ventaFbKey,operationId:body.cobroOperacionId,receipt,profile,permissions,group,payment,reset});
 }
 async function generate(actor,body,{system=false}={}){
  if(!enabled)throw fail(503,'Generación automática no habilitada');
  if(!body||Object.keys(body).some(k=>!['ventaFbKey','digest','cobroOperacionId'].includes(k))||!validKey(body.ventaFbKey)||Object.hasOwn(body,'cobroOperacionId')&&(!CollectionProof.validCollectionOperationId(body.cobroOperacionId)||system))throw fail(400,'Enviá únicamente la referencia de la venta');
  const id=body.ventaFbKey;
  if(!system){
   if(Object.hasOwn(body,'cobroOperacionId')){
    if(typeof beforeCommit!=='function')throw fail(503,'Falta verificar el cobro antes de confirmar');
    await readCollectionProof(read,actor,body);
    beforeCommit(async({readFresh})=>{await readCollectionProof(readFresh,actor,body);});
   }else await commercial.assertRecord(actor,'ventas',id);
  }
  const ref=db.ref('sv_commission_generation/'+id),known=(await ref.get()).val();
  if(known?.estado==='completada')return {status:'generada',participantes:known.plan.participantes,reutilizada:true};
  const own=known?.generacionServidorId;
  const initial=await load(id,own),p=initial.preview;
  // El observador nunca hace un backfill de comisiones históricas al activarse.
  if(system&&!known?.plan&&!initial.data.payments.some(v=>Number(v.ts)>=from))return {status:'historica',motivo:'Fuera del corte automático'};
  if(p.status!=='lista')return p;
  if(typeof beforeCommit!=='function')throw fail(503,'Falta la verificación final del historial de cobros.');
  if(body.digest&&body.digest!==p.digest)throw fail(409,'La venta o su configuración cambiaron. Revisá el cálculo otra vez');
  const token=crypto.randomUUID(),stamp=now();let conflict;
  const locked=await tx(ref,current=>{
   conflict=null;
   if(current?.estado==='completada')return;
   if(current?.leaseUntil>stamp)return;
   if(current?.plan&&current.plan.digest!==p.digest){conflict=fail(409,'La base cambió durante una generación incompleta. Requiere revisión');return;}
   return {...current,estado:'procesando',generacionServidorId:jobId(id),plan:current?.plan||p,actor:current?.actor||{uid:actor.uid,nombre:actor.name||'Servidor'},creadoEn:current?.creadoEn||stamp,token,leaseUntil:stamp+leaseMs,intentos:Number(current?.intentos||0)+1};
  });
  if(!locked.committed){if(conflict)throw conflict;const current=(await ref.get()).val();if(current?.estado==='completada')return {status:'generada',reutilizada:true,participantes:current.plan.participantes};throw fail(409,'La comisión se está generando en otra sesión. Reintentá');}
  const job=locked.snapshot.val(),plan=job.plan;
  const finish=async fields=>tx(ref,current=>current?.token===token?{...current,...fields,leaseUntil:0}:undefined);
  // Cada destino es create-only. Una caída entre destinos se retoma desde el plan;
  // jamás se reemplaza un gasto o movimiento existente ni la raíz comercial.
  async function ensure(path,record){let collision=false;const target=db.ref(path);const result=await tx(target,current=>{collision=false;if(current){if(current.generacionServidorId!==job.generacionServidorId||Number(current.monto)!==record.monto||Number(current.pct)!==record.pct)collision=true;return;}return record;});if(!result.committed&&collision)throw fail(409,'Ya existe un registro en el destino. No se sobrescribió');}
  try{
   const fresh=await load(id,job.generacionServidorId);if(fresh.preview.status!=='lista'||fresh.preview.digest!==plan.digest)throw fail(409,'La base de la comisión cambió. No se continuará automáticamente');
   verifyPayments(fresh.paymentEvidence);
   const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(job.creadoEn));
   // Reservar también el control compatible con la carga manual ANTES de crear
   // importes. Así un alta manual concurrente no puede pisar los mismos destinos.
   for(const emp of plan.participantes)await ensure('sisventas/comisiones_generacion/'+M.key('comision',[id,emp.empleadoFbKey]),{generacionServidorId:job.generacionServidorId,estado:'procesando',ts:job.creadoEn,ventaId:plan.ventaId,ventaFbKey:id,empleadoFbKey:emp.empleadoFbKey,monto:emp.monto,pct:emp.pct});
   for(const emp of plan.participantes){
    const movKey=M.key('comision',[id,emp.empleadoFbKey]),gastoKey=M.key('gasto_comision',[id,emp.empleadoFbKey]),legacy='ctaemp/'+emp.empleadoFbKey+'/'+movKey;
    const fields={generacionServidorId:job.generacionServidorId,ventaId:plan.ventaId,ventaFbKey:id,empleadoFbKey:emp.empleadoFbKey,empleadoNombre:emp.nombre,cliente:initial.data.sale.cliente||'',monto:emp.monto,pct:emp.pct,pctOriginal:emp.pctOriginal,gananciaBase:plan.base.ganancia,ajustadoAlTope:emp.pct<emp.pctOriginal,descripcion:commissionDescription(plan.ventaId,initial.data.sale.cliente),fecha:date,ts:job.creadoEn,legacyKey:legacy,origenCarga:'automatica_servidor',usuarioCarga:job.actor.nombre,actorUid:job.actor.uid};
    await ensure('sisventas/ctaemp/'+emp.empleadoFbKey+'/'+movKey,{...fields,fbKey:movKey,tipo:'comision',estado:'pendiente',gastoFbKey:gastoKey});
    await ensure('sisventas/gastos/'+gastoKey,{...fields,tipo:'Comisión',tipoPagable:'comision',origen:'comision',categoria:'Personal',medio:'Transferencia',empleadoId:emp.empleadoFbKey,estado:'pendiente_aprobacion',requiereAprobacion:true,mes:date.slice(0,7),fechaImputacion:date});
    let controlChanged=false;
    await tx(db.ref('sisventas/comisiones_generacion/'+movKey),current=>{controlChanged=false;if(current?.generacionServidorId!==job.generacionServidorId||current.monto!==emp.monto||current.pct!==emp.pct){controlChanged=true;return;}return {...current,estado:'completada'};});
    if(controlChanged)throw fail(409,'El control cambió. No se reemplazó ningún registro');
   }
   const saleRef=db.ref('sisventas/ventas/'+id);let changed=false;
   await tx(saleRef,current=>{changed=false;if(!current||M.hash(M.financialSource(current))!==M.hash(M.financialSource(initial.data.sale))){changed=true;return;}const audit=Object.values(current.audit||{});if(!audit.some(e=>e.generacionServidorId===job.generacionServidorId))audit.push({tipo:'comision_generada',generacionServidorId:job.generacionServidorId,fecha:new Date(job.creadoEn).toISOString(),usuario:job.actor.nombre,actorUid:job.actor.uid,accion:'Comisión automática generada · '+plan.participantes.length+' participante(s) · pendiente de aprobación'});return {...current,comisionesGeneradas:true,audit};});
   if(changed)throw fail(409,'La venta cambió. Las comisiones creadas se conservaron para revisión');
   await finish({estado:'completada',completadaEn:now()});return {status:'generada',participantes:plan.participantes,reutilizada:false};
  }catch(e){await finish({estado:e.statusCode===409?'revision':'error',ultimoError:e.statusCode===409?'Requiere conciliación':'Interrupción de guardado',reintentarEn:now()+60000}).catch(()=>{});throw e;}
 }
 async function systemGenerate(id){if(!enabled||!Number.isFinite(from)||from<=0)throw fail(503,'Falta configurar el corte de generación');return generate({uid:'servidor',name:'Servidor'},{ventaFbKey:id},{system:true});}
 async function retryPending(id){
  // Recuperación explícita de una operación: nunca consultar el historial raíz.
  if(!validKey(id))throw fail(400,'Venta inválida');
  const job=await read('sv_commission_generation/'+id);
  if(!job||!['error','procesando'].includes(job.estado)||!(job.leaseUntil<now())||
    !(Number(job.intentos)<5)||!(Number(job.reintentarEn||0)<=now()))return;
  try{await systemGenerate(id);}
  catch(e){
   await tx(db.ref('sv_commission_generation/'+id),current=>
    current&&current.estado!=='completada'&&current.leaseUntil<=now()
     ?{...current,estado:e.statusCode===409?'revision':current.estado,
       intentos:Math.max(Number(current.intentos),Number(job.intentos)+1),reintentarEn:now()+60000}
     :undefined
   ).catch(()=>{});
  }
 }
 return {authorize,inspect,generate,systemGenerate,retryPending};
}
module.exports={createCommissionGeneration,runCommissionTransaction:tx};
