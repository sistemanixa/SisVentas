'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openLocalHost}=require('../cotizador/local-admin-delete-host-v4');
const Provider=require('../cotizador/local-admin-delete-sqlite-v4');
const {fixture}=require('./helpers/scoped-client-fixture.cjs');
const {mount}=require('./helpers/v4-admin-delete-panel.cjs');
const entries=[{scope:'venta',saleKey:'s'},{scope:'domicilio',clientKey:'segunda',groupKey:'grupo1'},
 {scope:'grupo',groupKey:'grupo1'}];
async function setup(t,lose=false){
 const f=fixture(),directory=fs.mkdtempSync(path.join(os.tmpdir(),'f8-panel-'));
 const actor={...f.context.actor,canDeleteSale:true,canDeleteOT:true},session={};
 f.row('ventas').s={id:'V-222',total:90.85,clienteFbKey:'segunda'};
 f.row('pagos').p={ventaFbKey:'s',monto:11.05};
 f.row('ventas').other={id:'V-333',total:12.35,clienteFbKey:'otro'};
 const originals=Object.fromEntries(Provider.roots.map(k=>[k,f.context.snapshot.originals[k]||{}]));
 const options={directory,mode:'v4-fictional',authority:()=>actor,session:()=>session};
 let host=await openLocalHost({...options,seed:{kind:'v4-fictional',originals}});
 const observer=await Provider.open(options),calls=[],map=new Map(),listeners=new Set();
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const container={ownerDocument:{createElement:()=>({dataset:{},setAttribute(){}})},
  replaceChildren(...children){this.children=children;}};
 const start=()=>mount({mode:options.mode,container,entries,storage,
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
  host:{transport:{...host.transport,async send(action,payload){
   calls.push([action,structuredClone(payload)]);
   const result=await host.transport.send(action,payload);
   if(lose&&action==='confirm')throw Error('Acuse perdido');
   return result;
  }}}});
 let ui=start();
 t.after(()=>{ui.dispose();observer.close();host.close();fs.rmSync(directory,{recursive:true,force:true});});
 return {calls,container,map,read:()=>observer.inspect(),button:key=>container.children.find(n=>n.dataset.action===key)?.onclick,
  message:()=>container.children[0]?.textContent,
  revoke(){actor.permissionRevision++;listeners.forEach(fn=>fn());assert.equal(listeners.size,0);},
  async reload(){ui.dispose();assert.equal(listeners.size,0);host.close();host=await openLocalHost(options);ui=start();}};
}
test('sin anfitrión explícito no hay entrada',()=>{
 assert.throws(()=>mount(),/ficticio/);
 assert.throws(()=>mount({mode:'normal',host:{transport:{}}}),/ficticio/);
});
for(const [i,target] of entries.entries()){
 for(const action of ['cancel','confirm','lost'])test(target.scope+' '+action+' y consulta tras recarga',async t=>{
  const f=await setup(t,action==='lost'),before=f.read();
  assert.equal(f.button('confirm'),undefined);
  await f.button('preview-'+i)();
  assert.deepEqual(f.calls,[['preview',{target,reverseSales:[]}]]);
  assert.match(f.message(),/Ventas 1/);
  assert.match(f.message(),new RegExp('Clientes '+[0,1,2][i]));
  assert.match(f.message(),new RegExp('Domicilios '+[0,1,2][i]));
  assert.deepEqual(f.read(),before);
  const op=action==='cancel'?'cancel':'confirm',click=f.button(op);
  await Promise.all([click(),click()]);
  assert.match(f.message(),action==='lost'?/pendiente/:action==='cancel'?/Cancelada/:/Confirmada/);
  const after=f.read();
  if(action==='cancel')assert.deepEqual(after,before);
  else{
   assert.equal(after.parent,before.hash);
   assert.equal(after.raw['sisventas/ventas'].s,undefined);
   assert.deepEqual(after.raw['sisventas/ventas'].other,before.raw['sisventas/ventas'].other);
  }
  assert.equal(f.map.size,1);
  assert.deepEqual(Object.keys(JSON.parse([...f.map.values()][0])).sort(),['id','reviewHash']);
  await f.reload();
  if(action==='lost')assert.equal(f.button('preview-0'),undefined);
  assert.equal(f.button('confirm'),undefined);
  await f.button('resolve')();
  assert.match(f.message(),action==='cancel'?/Cancelada/:/Confirmada con respaldo verificado/);
  assert.deepEqual(f.calls.map(x=>x[0]),['preview',op,'resolve']);
  assert.deepEqual(f.calls[2][1],f.calls[1][1]);
  assert.deepEqual(f.read(),after);
 });
}
test('retiro de permiso borra el impacto y desactiva la confirmación anterior',async t=>{
 const f=await setup(t),before=f.read();
 await f.button('preview-2')();
 const click=f.button('confirm');
 f.revoke();await click();
 assert.equal(f.container.children.length,0);assert.equal(f.calls.length,1);assert.deepEqual(f.read(),before);
});
