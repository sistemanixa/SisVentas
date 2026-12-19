'use strict';
const {test,after}=require('node:test'),a=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {setup,final,open}=require('./helpers/client-shared-tree.cjs');
for(const name of ['FIREBASE_DATABASE_EMULATOR_HOST','SV_JOINT_EXCLUSIVE']){
 const previous=process.env[name];
 after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});
}
async function fixture(sites=false,linked=null){
 const sale={id:'V1',clienteFbKey:'c',total:242,responsableUid:'u',fecha:'2026-11-04'};
 const input={ventas:{s:sale}};
 if(sites){
  input.pagos={p:{ventaFbKey:'s',monto:12,comprobanteRef:'shared'},q:{ventaFbKey:'s',monto:30,comprobanteAdjunto:{refKey:'shared'}}};
  input.cobros_adjuntos={shared:{archivo:'ficticio'}};
  const keys=['demoMain','demoSecond','demoKeep'];
  input.clientes={c:{id:'C',nombre:'Otro'}};
  input.clientes_unificados_indice={};
  const group={esquema:1,nombre:'Grupo',principalLegacyFbKey:keys[0],legacyFbKeys:keys,cantidadSedes:3,sedes:{}};
  input.clientes_unificados={demoSites:group};
  for(const k of keys){
   const sedeKey='sede_'+k;
   input.clientes[k]={id:k,nombre:'Grupo',dir:k,direccion:k,...(k===keys[0]?{}:{clientePrincipalFbKey:keys[0]})};
   input.clientes_unificados_indice[k]={clienteKey:'demoSites',sedeKey};
   group.sedes[sedeKey]={legacyFbKey:k,legacyId:k,direccion:k};
  }
 }
 if(linked){
  input.ventas.linked={...sale,id:'V2',clienteFbKey:linked};
  input.pagos.q.ventaFbKey='linked';
 }
 const {state:s}=await createCoordinatedBackend(input);
 s.sv_permisos={admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,presupuesto:true,clientes:true,ordentrabajo:true},
  acciones:{clientes:{editar:true,eliminar:true},ot:{editar:true,editarDatosAdministrativos:true},ventas:{crear:true},presupuestos:{editar:true}}}};
 s.sisventas.config.stockFlow={ready:true,cutId:'fixture-cut'};
 s.sv_record_list_config={schema:1,ready:true};
 s.sv_access_resets={u:{version:1}};
 const financial=await require('../cotizador/sale-financial-dependencies-model').prepare({
  ventas:s.sisventas.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo'});
 apply(s,financial.patch);
 await setup(s);
 if(linked){
  const I=require('../cotizador/payment-membership-index');
  const H=require('../cotizador/sale-payment-history-projection');
  const {ventas:sales,pagos:payments}=s.sisventas;
  apply(s,I.buildIndex(payments,{generation:'demo-shared-history',ready:true}).patch);
  apply(s,H.prepare({sales,payments,index:s.sv_labor_indexes.paymentRefs_v1}));
 }
 const current=()=>({uid:'u',svAccessVersion:1});
 const keys=Object.fromEntries(['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete'].map(k=>[k,generateKeyPairSync('ed25519')]));
 const publicKeys=Object.fromEntries(Object.entries(keys).map(([p,k])=>[p,k.publicKey]));
 let state=null,count=0;
 const request=async(url,init)=>{
  if(init.method==='PUT'){
   a.equal(init.headers['If-Match'],String(count));
   state=JSON.parse(init.body);count++;
  }
  return Response.json(state,{headers:{etag:String(count)}});
 };
 process.env.FIREBASE_DATABASE_EMULATOR_HOST='127.0.0.1:9909';
 process.env.SV_JOINT_EXCLUSIVE='demo-joint-00000000-0000';
 const lab=require('./helpers/shared-rtdb-lab.cjs').createLab({request,current,publicKeys});
 await lab.seed(s);
 return {lab,current,keys,count:()=>count};
}
test('secuencia Clientes sin nueva semilla',async()=>{
 const f=await fixture();
 await final(f);
 a.equal(f.count(),3);
});
function operator(f,lab=f.lab){
 const session=()=>({uid:'u',authUid:'u',sessionId:'sess',accessVersion:f.current().svAccessVersion});
 return open({kind:'v4-fictional',lab,current:f.current,pairs:f.keys,session});
}
for(const kind of ['domicilio','baja']){
 const prepare=api=>kind==='baja'?api.prepareDelete({clientKey:'demoDelete'}):api.prepareAddress({clientKey:'demoAddr',address:'Nueva'});
 test(kind+' acuse perdido, reapertura y respaldo íntegro',async()=>{
  const f=await fixture(),original=(await f.lab.read()).data;
  const api=operator(f,{...f.lab,commit:async p=>{await f.lab.commit(p);throw Error('acuse perdido');}});
  const ticket=await prepare(api),receipt=await api.confirm(ticket);
  a.equal(receipt.status,'committed');
  const fresh=operator(f);
  a.deepEqual(await fresh.confirm(ticket),receipt);
  a.deepEqual(await fresh.backup(ticket),original);
  a.deepEqual((await f.lab.read()).data.sisventas.ventas,original.sisventas.ventas);
  await a.rejects(fresh.recover({...ticket,hash:'0'.repeat(64)}));
  const bad=operator(f,{...f.lab,recover:async id=>{
   const proof=await f.lab.recover(id);proof.backup.sisventas.ventas.s.total=0;return proof;
  }});
  await a.rejects(bad.backup(ticket));a.equal(f.count(),2);
 });
 test(kind+' autoridad o revisión obsoleta, sin escritura',async()=>{
  const f=await fixture();let alterRead=x=>{};
  const api=operator(f,{...f.lab,read:async()=>{const x=await f.lab.read();alterRead(x);return x;}});
  const ticket=await prepare(api);
  for(const alter of [x=>x.revision++,x=>x.data.sv_permisos.admin.indiceRevision++,
    x=>x.data.sv_permisos.admin.acciones.clientes[kind==='baja'?'eliminar':'editar']=false,
    x=>x.data.sv_chat_roles.u.activo=false,x=>x.data.sv_access_resets.u.version++,
    x=>x.data.sv_sale_financial_dependencies.v1.coverage.ready=false,x=>x.data.sv_client_history.v1.state.ready=false]){
   alterRead=alter;await a.rejects(api.confirm(ticket));
  }
  alterRead=x=>{};
  await a.rejects(api.confirm({...ticket,clientKey:'c'}));
  a.equal(f.count(),1);
 });
}
test('dos revisiones preparadas compiten y sólo se confirma una',async()=>{
 const f=await fixture(),api=operator(f);
 const d=await api.prepareDelete({clientKey:'demoDelete'});
 const t=await api.prepareAddress({clientKey:'demoAddr',address:'Nueva'});
 await api.confirm(t);
 await a.rejects(api.confirm(d));
 a.ok((await f.lab.read()).data.sisventas.clientes.demoDelete);
 a.equal(f.count(),2);
});
test('venta activa vinculada al grupo bloquea la baja',async()=>{
 const f=await fixture(),api=operator(f,{...f.lab,read:async()=>{
  const x=await f.lab.read();x.data.sisventas.ventas.s.clienteFbKey='demoDelete';return x;
 }});
 await a.rejects(api.prepareDelete({clientKey:'demoDelete'}));
 a.equal(f.count(),1);
});
test('baja preparada contra revisión previa no admite escritura después de domicilio',async()=>{
 const f=await fixture(),other=operator(f);
 const change=await other.prepareAddress({clientKey:'demoAddr',address:'Nueva'});
 const api=operator(f,{...f.lab,commit:async packet=>{
  await other.confirm(change);
  return f.lab.commit(packet);
 }});
 const removal=await api.prepareDelete({clientKey:'demoDelete'});
 await a.rejects(api.confirm(removal));
 const {data}=await f.lab.read();
 a.equal(data.sisventas.clientes.demoAddr.dir,'Nueva');
 a.ok(data.sisventas.clientes.demoDelete);
 a.equal(await f.lab.recover(removal.id),null);
 a.equal(f.count(),2);
});
test('sin respaldo coherente no se atribuye el resultado al operador',async()=>{
 const f=await fixture();
 const api=operator(f,{...f.lab,recover:async()=>null});
 const removal=await api.prepareDelete({clientKey:'demoDelete'});
 await a.rejects(api.confirm(removal));
 a.equal((await operator(f).recover(removal)).status,'committed');
 a.equal(f.count(),2);
});
test('resumen de OT conserva adjuntos después de leer las claves ordenadas',async()=>{
 const f=await fixture(),{data}=await f.lab.read(),raw=data.sisventas;
 const order=Object.fromEntries(Object.entries(raw.ordenes_trabajo.demoOrder).sort(([x],[y])=>x<y?-1:x>y?1:0));
 const expected=require('../cotizador/record-list-model').summary('ordenes_trabajo',order);
 const {summaryDigest}=require('../cotizador/ot-summary-digest');
 const stored=raw.listados_resumen.ordenes_trabajo.demoOrder;
 a.notDeepEqual(stored._svListAttachments,expected._svListAttachments);
 a.equal(summaryDigest(stored),summaryDigest(expected));
 expected._svListAttachments.pop();
 a.notEqual(summaryDigest(stored),summaryDigest(expected));
});
for(const order of [['demoMain','demoSecond'],['demoSecond','demoMain']])test('árbol único de domicilios '+order.join(' → '),async()=>{
 const f=await fixture(true),initial=await f.lab.read();
 const api=operator(f);
 const stale=await api.prepareDelete({clientKey:order[1]});
 for(const clientKey of order){
  const before=await f.lab.read(),ticket=await api.prepareDelete({clientKey});
  a.equal(ticket.counts.domicilios,1);
  await api.confirm(ticket);
  const fresh=operator(f);
  a.equal((await fresh.confirm(ticket)).status,'committed');
  a.deepEqual(await fresh.backup(ticket),before.data);
  const {revision,data}=await f.lab.read(),raw=data.sisventas;
  a.equal(revision,before.revision+1);
  for(const name of ['ventas','pagos','cobros_adjuntos','ordenes_trabajo'])a.deepEqual(raw[name],initial.data.sisventas[name]);
  for(const name of ['sv_client_history','sv_sale_delete_relations','sv_sale_financial_dependencies','sv_labor_indexes'])
   a.deepEqual(data[name],initial.data[name]);
  const group=raw.clientes_unificados.demoSites;
  a.equal(group.principalLegacyFbKey,'demoMain');
  a.equal(group.cantidadSedes,4-revision);
  a.equal(group.sedes['sede_'+clientKey],undefined);
  a.deepEqual(raw.clientes.demoKeep,initial.data.sisventas.clientes.demoKeep);
  if(clientKey==='demoMain'){
   a.equal(raw.clientes.demoMain.dir,undefined);
   a.deepEqual(raw.clientes_unificados_indice.demoMain,{clienteKey:'demoSites',sinDomicilio:true});
  }else{
   a.equal(raw.clientes.demoSecond,undefined);
   a.equal(raw.clientes_unificados_indice.demoSecond,undefined);
  }
  if(revision===2)await a.rejects(api.confirm(stale));
 }
 a.equal(f.count(),3);
});

for(const linked of ['demoMain','demoSecond','demoDelete']){
 test('árbol compartido rechaza baja de venta alcanzada por '+linked+' sin perder historial',async()=>{
  const f=await fixture(true,linked),before=await f.lab.read(),api=operator(f);
  const {sisventas:raw,sv_sale_payment_history:{v1:h}}=before.data;
  a.equal(raw.ventas.linked.clienteFbKey,linked);
  a.equal(raw.pagos.q.comprobanteAdjunto.refKey,raw.pagos.p.comprobanteRef);
  a.equal(h.coverage.ready,true);
  a.deepEqual(h.records.linked.paymentHistory.payments.map(p=>p.fbKey),['q']);
  a.deepEqual(h.records.s.paymentHistory.payments.map(p=>p.fbKey),['p']);
  a.equal(before.data.sv_permisos.admin.acciones.ventas.eliminar,undefined);
  await a.rejects(api.prepareDelete({clientKey:linked}),{code:'SV_LOCAL_DELETE_REVIEW',reason:'sale-permission'});
  a.deepEqual(await f.lab.read(),before);
  a.equal(f.count(),1);
 });
}
test('baja independiente con acuse perdido y conflicto conserva las dos ventas con su archivo común',async()=>{
 const f=await fixture(true,'demoSecond'),before=await f.lab.read();
 let sends=0;
 const api=operator(f,{...f.lab,commit:async req=>{
  sends++;await f.lab.commit(req);throw Error('sin acuse');
 }});
 const stale=await api.prepareDelete({clientKey:'demoDelete'});
 const ticket=await api.prepareDelete({clientKey:'demoDelete'});
 a.equal((await api.confirm(ticket)).status,'committed');
 const fresh=operator(f);
 a.equal((await fresh.confirm(ticket)).status,'committed');
 a.deepEqual(await fresh.backup(ticket),before.data);
 await a.rejects(api.confirm(stale));
 a.equal(await f.lab.recover(stale.id),null);
 await a.rejects(fresh.prepareDelete({clientKey:'demoSecond'}),{reason:'sale-permission'});
 const after=await f.lab.read();
 a.equal(after.revision,before.revision+1);
 a.equal(sends,1);a.equal(f.count(),2);
 a.equal(after.data.sisventas.clientes.demoDelete,undefined);
 for(const k of ['ventas','pagos','cobros_adjuntos'])a.deepEqual(after.data.sisventas[k],before.data.sisventas[k]);
 for(const k of ['sv_sale_payment_history','sv_labor_indexes','sv_sale_financial_dependencies','sv_sale_delete_relations'])
  a.deepEqual(after.data[k],before.data[k]);
});
