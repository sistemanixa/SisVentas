'use strict';
const a=require('node:assert/strict');
require('node:test')('F8 · baja independiente tras recepción parcial, devolución y anulación',async t=>{
 for(const [key,value] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'})){
  const old=process.env[key];
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  process.env[key]=value;
 }
 let state=null,writes=0;
 const puts=[0,0],stockCuts=[];
 const connect=i=>async(url,init)=>{
  if(init.method==='PUT'){
   if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(writes)))return Response.json(null,{status:412});
   state=require('../cotizador/payment-membership-index').normalizeRtdb(JSON.parse(init.body));
   writes++;puts[i]++;
   if(state.revision>=5){
    const raw=state.data.sisventas,stock=raw.inventario_operativo.p0;
    const line=Object.values(raw.ordenes)[0].items[0];
    stockCuts.push([state.revision,line.cantidadOrdenada,line.cantidadRecibida,stock.general,stock.enCompra]);
   }
  }else a.equal(init.method??'GET','GET');
  return Response.json(state,{headers:{etag:JSON.stringify(String(writes))}});
 };
 const chain=require('./helpers/f8-clients-chain.cjs');
 const setup=async initial=>{
  const r=initial.sisventas;
  a.ok(!r.clientes_unificados?.linked&&!r.clientes_unificados_indice?.c);
  r.clientes_unificados={...r.clientes_unificados,linked:{esquema:1,principalLegacyFbKey:'c',legacyFbKeys:['c'],nombre:r.clientes.c.nombre,cantidadSedes:1,sedes:{sede_c:{legacyFbKey:'c',legacyId:r.clientes.c.id,direccion:''}}}};
  r.clientes_unificados_indice={...r.clientes_unificados_indice,c:{clienteKey:'linked',sedeKey:'sede_c'}};
  const H=require('../cotizador/client-history-model'),A=require('../cotizador/client-account-projections');
  const customers={clients:r.clientes,structures:r.clientes_unificados,index:r.clientes_unificados_indice};
  const records=Object.fromEntries(H.domains.map(d=>[d,r[d]||{}])),owner=row=>row.responsableUid||'u';
  const history=await H.prepare({records,customers,owner,generation:initial.sv_client_history_config.generation});
  const accounts=await A.prepare({sales:r.ventas,payments:r.pagos,customers,owner,generation:initial.sv_client_accounts_config.generation});
  const next={};require('./helpers/labor-ui-flow.cjs').apply(next,{...history.patch,...accounts.patch});
  initial.sv_client_history=next.sv_client_history;
  initial.sv_client_accounts=next.sv_client_accounts;
  await chain.setup(initial);
 };

 async function blocked({data,revision},ctx){
  const Plan=require('../cotizador/local-admin-delete-plan-v4');
  const {child}=require('../cotizador/labor-guard');
  const raw=Object.fromEntries(Plan.roots.map(p=>[p,child(data,p.split('/'))??{}]));
  const actor=Plan.rights({uid:ctx.current().uid,role:'admin',impersonating:false,
   permissionRevision:data.sv_permisos.admin.indiceRevision,canDeleteClient:true});
  a.equal(data.sisventas.ventas.s.clienteFbKey,'c');
  a.equal(data.sisventas.clientes_unificados_indice.c.clienteKey,'linked');
  for(const target of [{scope:'grupo',groupKey:'linked'},{scope:'domicilio',groupKey:'linked',clientKey:'c'}]){
   const operation={id:'linked-'+target.scope+'-'+revision,target,reverseSales:[]};
   await a.rejects(Plan.build({raw,actor,operation,databaseId:new URL(ctx.lab.databaseURL).searchParams.get('ns'),
    cutId:data.sisventas.config.stockFlow.cutId}),{code:'SV_LOCAL_DELETE_REVIEW',reason:'sale-permission'});
   a.equal(await ctx.lab.recover(operation.id),null);
  }
  a.deepEqual(await ctx.lab.read(),{data,revision});
 }
 const final=async ctx=>{
  const {saved,lab,other}=ctx;
  const before=saved.data,r=before.sisventas;
  const [key]=Object.keys(r.ordenes);
  a.equal(r.ordenes[key].ventaFbKey,'s');
  const readOrigin=async id=>other(()=>lab.recover(id));
  const delivery=await readOrigin('delivery-f8-01');
  a.equal(require('../cotizador/labor-guard').digest(delivery.backup),delivery.receipt.result.backupHash);
  a.equal(delivery.backup.operationId,'delivery-f8-01');
  const returned=(await readOrigin('annul01')).backup;
  {
   const order=returned.sisventas.ordenes[key],line=order.items[0];
   a.equal(line.cantidadOrdenada-line.cantidadRecibida,1);
   const stock=returned.sisventas.inventario_operativo.p0;
   a.deepEqual([stock.general,stock.enCompra],[1,1]);
  }
  a.equal(returned.sisventas.ordenes_trabajo.ot.audit[0].ajusteAnulado,1);
  a.equal(r.ordenes[key].estado,'cancelada');
  a.equal(r.ordenes[key].items[0].cantidadRecibida,1);
  a.equal(before.sv_purchase_receipt_origins.v1.receipt01.reversedBy,'annul01');
  const stock=r.inventario_operativo.p0;
  a.deepEqual([stock.general,stock.enCompra],[0,0]);
  await blocked(saved,ctx);
  const result=await chain.final(ctx);
  a.deepEqual(result,{revision:9,restored:8,credentials:3});
  const end=await other(()=>lab.read());
  await blocked(end,ctx);
  const ids=Object.keys(end.data.sv_labor_receipts).filter(id=>!before.sv_labor_receipts[id]);
  a.equal(ids.length,1);
  const {receipt,backup}=await readOrigin(ids[0]);
  a.equal(receipt.result.operationId,ids[0]);a.deepEqual(backup,before);
  for(const d of [backup,end.data]){
   const sale=d.sv_commercial_pages.v1.records.sales.s;
   a.deepEqual([sale.totalCents,sale.paidCents,sale.balanceCents],[24200,10000,14200]);
   a.equal(d.sv_client_history.v1.sources.ventas.s.row.balanceCents,14200);
   a.deepEqual(d.sisventas.clientes_unificados.linked,r.clientes_unificados.linked);
   a.deepEqual(d.sisventas.clientes_unificados_indice.c,r.clientes_unificados_indice.c);
  }
  const purchase=Object.keys(before).filter(k=>k.startsWith('sv_purchase_')).sort();
  for(const k of ['sv_purchase_head','sv_purchase_changes','sv_purchase_receipt_origins','sv_purchase_receipts'])a.ok(purchase.includes(k));
  for(const k of purchase)a.deepEqual(end.data[k],before[k],k);
  for(const k of ['compras_resumen','listas_materiales','ordenes','inventario_operativo','listados_resumen'])
   a.deepEqual(end.data.sisventas[k],r[k],k);
  a.deepEqual(await readOrigin('annul01').then(x=>x.backup),returned);
  return result;
 };
 const {trace,revision}=await require('./helpers/f2-chain.cjs').run(t,connect(0),connect(1),{partial:true,setup,final});
 a.deepEqual([trace.seeds,trace.commits,trace.conflicts,revision],[1,8,1,9]);
 a.deepEqual(puts,[8,1]);a.equal(writes,9);
 a.deepEqual(stockCuts,[
  [5,2,1,1,1],[6,2,1,0,1],[7,2,1,1,1],
  [8,2,1,0,0],[9,2,1,0,0]
 ]);
});
