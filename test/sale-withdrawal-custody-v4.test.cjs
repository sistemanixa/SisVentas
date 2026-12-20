'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/sale-withdrawal-v4.cjs');
const {digest}=require('../cotizador/labor-guard');
test('retiro de una venta, acuse perdido y dos consultas al reabrir sin repetir',async()=>{
 const f=await fixture(),p=await f.preview(),r=p.reference;
 a.equal(p.impact.total,100);a.equal(f.commits.length,0);a.equal(f.slots.size,0);
 const send=f.store.commit;
 f.store.commit=async(...args)=>{await send(...args);throw Error('acuse perdido');};
 await a.rejects(p.confirm(f.context));await a.rejects(p.confirm(f.context));
 a.equal(f.commits.length,1);a.equal(f.slots.size,1);a.equal(f.get('sisventas/ventas/s'),null);
 a.deepEqual(f.get('sisventas/ventas/t'),f.other);
 a.equal(f.get('sv_labor_receipts/'+r.id).digest,digest(r));
 const cut=structuredClone(f.state);
 for(let i=0;i<2;i++)a.equal((await f.open().resolve(f.context,r)).status,'committed');
 const tree=await f.open().restoreCopy(f.context,r);
 a.deepEqual(tree,{sisventas:{ventas:{s:f.sale}}});tree.sisventas.ventas.s.total=0;
 a.equal((await f.open().restoreCopy(f.context,r)).sisventas.ventas.s.total,100);
 f.session.allowed=false;await a.rejects(f.open().restoreCopy(f.context,r));
 f.session.allowed=true;f.slots.clear();await a.rejects(f.open().resolve(f.context,r));
 a.deepEqual(f.state,cut);a.equal(f.commits.length,1);
});
test('dos vistas simultáneas, una decisión y una venta ajena intacta',async()=>{
 const f=await fixture(),one=await f.preview(),two=await f.preview();
 const result=await Promise.allSettled([one.confirm(f.context),two.confirm(f.context)]);
 a.equal(result.filter(r=>r.value?.committed).length,1,JSON.stringify(result));a.equal(f.commits.length,1);
 a.deepEqual(f.get('sisventas/ventas/t'),f.other);
});
for(const mode of ['cancel','revoked','changed','payment','corrupt','late'])test('conserva venta y vínculos ante '+mode,async()=>{
 const f=await fixture(),p=await f.preview(),c=f.context;
 if(mode==='cancel')p.cancel();
 if(mode==='revoked')f.state.sv_permisos.admin.indiceRevision++;
 if(mode==='changed')f.state.sisventas.ventas.s.total=200;
 if(mode==='payment')f.state.sisventas.pagos={p:{ventaFbKey:'s',monto:10,fecha:'2026-11-01'}};
 if(mode==='corrupt')f.storage.lookup=()=>'{';
 if(mode==='late'){
  const put=f.storage.insertOnce;
  f.storage.insertOnce=(k,v)=>{f.state.sisventas.ventas.s.total=250;return put(k,v);};
 }
 const cut=structuredClone(f.state.sisventas);
 await a.rejects(p.confirm(c));
 if(mode==='late'){cut.ventas.s.total=250;a.equal(f.slots.size,1);a.equal((await f.open().resolve(c,p.reference)).status,'pending');await a.rejects(f.open().restoreCopy(c,p.reference));}
 a.deepEqual(f.state.sisventas,cut);a.equal(f.commits.length,0);
});
