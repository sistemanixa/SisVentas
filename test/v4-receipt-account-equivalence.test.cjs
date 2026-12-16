'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');

for(const aligned of [true,false]){
 test('Recepción vinculada '+(aligned?'conserva cuenta idéntica persistida':'actualiza nombre de cliente pendiente'),async()=>{
  const f=await create({cleanStock:true,history:true,aligned});
  const send=f.receive();
  try{
   await Promise.race([send,f.reached]);
   const root='sv_client_accounts/v1',before=structuredClone(f.get(root)),pivot=f.requests.length;
   assert.equal(f.get('sv_client_accounts_config/ready'),false);
   assert.equal(before.sources.sales.s.public.client,aligned?'Cliente ficticio':'Sin cliente');
   await f.project();await send;
   const after=f.get(root),paths=f.requests.slice(pivot).filter(r=>r.method==='GET'&&r.path.startsWith(root+'/')).map(r=>r.path);
   assert.equal(after.sources.sales.s.public.client,'Cliente ficticio');
   assert.equal(after.sources.sales.s.public.balanceCents,10000);
   assert.equal(f.get('sv_client_accounts_config/ready'),true);
   assert.equal(f.get('sisventas/inventario_operativo/P/general'),11);
   assert.equal(f.get('sisventas/ventas/s/items/0/costoUnitarioCompra'),20);
   assert.equal(paths.filter(p=>p===root+'/sources/sales/s').length,2);
   if(aligned){
    assert.equal(paths.some(p=>p.startsWith(root+'/members/')),false);
    assert.deepEqual(after,before);
   }else{
    assert.equal(after.coverage.all.revision,before.coverage.all.revision+1);
    assert.ok(paths.some(p=>p.startsWith(root+'/members/')));
   }
   await f.replay();
  }finally{await f.close();await send.catch(()=>{});}
 });
}
