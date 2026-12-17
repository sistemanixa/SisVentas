'use strict';
// V4 local: un único cálculo para el laboratorio y el proveedor persistente.
const assert=require('node:assert/strict');
const {digest:hash}=require('./labor-guard');
const Graph=require('./sale-delete-target-index');
const Payments=require('./payment-membership-index');
const Accounts=require('./client-account-projections');
const AccountModel=require('./client-account-projection');
const Pages=require('./commercial-pages-model');
const History=require('./client-history-model');
const Ownership=require('./commercial-ownership');

async function commercial(originals,generation){
 const sales=originals['sisventas/ventas'],payments=originals['sisventas/pagos'];
 const customers={clients:originals['sisventas/clientes'],index:originals['sisventas/clientes_unificados_indice'],
  structures:originals['sisventas/clientes_unificados']};
 const budgets=originals['sisventas/presupuestos'];
 // The synthetic directory has no aliases. Keep unassigned sales unassigned.
 // Reject unresolved attribution rather than assigning the deleting administrator.
 function responsible(sale,domain){
  const source=Ownership.ownerSource(sale,domain,budgets);
  if(domain==='ventas'&&sale.presupuestoFbKey)assert.ok(budgets[sale.presupuestoFbKey]);
  const uid=Ownership.owner(source.record,source.domain,[]);
  if(!uid)for(const field of ['responsableUid','creadaPorUid','creadoPorUid','usuarioUid','empleadoUid',
   'creadaPor','creadoPor','createdBy','usuario','empleado'])assert.ok(!Object.hasOwn(source.record,field));
  return uid||'';
 }
 const input={sales,payments,customers,budgets,owner:r=>responsible(r,'ventas'),generation,nativeCollections:true};
 const {patch:accounts}=await Accounts.prepare(input);
 const {patch:pages}=await Pages.build(input);
 const sources=AccountModel.ROOT+'/sources/';
 for(const kind of ['sales','payments']){
  for(const key of Object.keys(input[kind])){
   const account=accounts[sources+kind+'/'+key],page=pages[Pages.ROOT+'/records/'+kind+'/'+key];
   assert.equal(account.identity.status,'linked');
   assert.ok(Object.hasOwn(customers.clients,account.identity.recordKey));
   assert.ok(accounts[AccountModel.ROOT+'/ledgers/all/'+account.accountId]);
   if(kind==='payments'){
    const parent=accounts[sources+'sales/'+page.saleKey];
    assert.ok(page.saleKey&&parent);
    assert.equal(parent.accountId,account.accountId);
   }else{
    assert.equal(account.identity.sourceKey,customers.index[page.clientRecordKey]?.clienteKey||page.clientRecordKey);
   }
   for(const field of kind==='sales'?['totalCents','paidCents','balanceCents','ownerUid','cancelled']:
    ['saleKey','amountCents','cancelled']){
    assert.equal(account.public[field],page[field]);
   }
  }
 }
 const records=Object.fromEntries(History.domains.map(domain=>[domain,originals['sisventas/'+domain]]));
 const {patch:history}=await History.prepare({records,customers,generation,owner:responsible});
 for(const [domain,kind] of [['ventas','sales'],['pagos','payments']]){
  for(const id of Object.keys(records[domain])){
   const item=history[History.ROOT+'/sources/'+domain+'/'+id],account=accounts[sources+kind+'/'+id];
   assert.equal(item.row.accountId,account.accountId);
   assert.equal(item.ownerUid,account.ownerUid);
   for(const field of domain==='ventas'?['totalCents','paidCents','balanceCents']:['amountCents','saleKey']){
    assert.equal(item.row[field],account.public[field]);
   }
  }
 }
 return {...accounts,...pages,...history};
}
async function derive(originals){
 const sources=Object.fromEntries(Graph.roots.map(r=>[r,originals[r]]));
 // Immutable test image per complete cut. Never install this rebuild on live indexes.
 const generation=hash(originals);
 const graph=await Graph.prepare(sources,{generation});
 const payments=Payments.buildIndex(originals['sisventas/pagos'],{generation,ready:true});
 return JSON.parse(JSON.stringify({...graph.patch,...payments.patch,...await commercial(originals,generation)}));
}
module.exports={derive};
