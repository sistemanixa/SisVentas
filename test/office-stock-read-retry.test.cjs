'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {createDocument,Element}=require('./helpers/exterior-tabs-dom.cjs');
const Consumers=require('../js/core/inventory-balance-consumers.v1');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(...answers){
 const document=createDocument(),host=document.createElement('div'),calls=[];
 document.body.append(host);
 Element.prototype.replaceChildren??=function(...nodes){this.textContent='';this.append(...nodes)};
 const c={document,AbortSignal,structuredClone,Intl,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},
  SVInventoryBalanceConsumers:Consumers,permisoModulo:k=>k==='stockoficina',tienePermiso:k=>k==='stock.ajustar',
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async h=>h},
  fetch:async(url,opt)=>{calls.push({url,...JSON.parse(opt.body)});return answers.shift()()}};
 c.window=c;vm.createContext(c);
 for(const file of ['office-stock-adapter','office-stock'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/modules/'+file+'.js'),'utf8'),c);
 const adapter=c.SVOfficeStockAdapter.create(),q=k=>host.querySelector('[data-'+k+']');
 return {adapter,c,calls,q,mount:()=>c.SVOfficeStock.mount(host,{adapter,session:adapter.session})};
}
const page=cursor=>()=>Response.json({ok:true,cursor,rows:[{key:'P',productKey:'P',name:'Cable',code:'P',inventory:{general:7,stockFlowRevision:1}}]});
for(const [name,answer,expected] of [
 ['vacía',()=>new Response(''),/respuesta.*incompleta/i],
 ['truncada',()=>new Response('{"ok":'),/respuesta.*incompleta/i],
 ['sin filas',()=>Response.json({ok:true}),/respuesta.*incompleta/i],
 ['sin permiso',()=>new Response('',{status:403}),/permiso/i],
 ['sin sesión',()=>new Response('',{status:401}),/sesión/i],
 ['caída del servicio',()=>new Response('<html>',{status:503}),/servicio/i],
 ['error genérico del servidor al leer',()=>Response.json({ok:false,mensaje:'No se pudo confirmar el ajuste.',code:'SV_SERVER'},{status:503}),/servicio/i],
 ['sin conexión',()=>{throw TypeError('Failed to fetch')},/conexión/i],
 ['demora',()=>{throw new DOMException('timed out','TimeoutError')},/demor/i],
 ['mensaje de negocio',()=>Response.json({ok:false,mensaje:'Revisá el depósito.'},{status:409}),/Revisá el depósito/]
])test('Oficina recupera la lectura '+name,async()=>{
 const {mount,q,calls}=fixture(answer,page(null));mount();await tick();
 assert.match(q('status').textContent,expected);assert.doesNotMatch(q('status').textContent,/json|Failed|Sin stock disponible/i);
 assert.equal(q('retry').hidden,false);assert.equal(q('retry').textContent,'Reintentar');
 const first=q('retry').onclick();q('retry').onclick();await first;await tick();
 assert.equal(calls.length,2);assert(calls.every(x=>x.url.endsWith('/stock-oficina/listar')));
 assert.equal(q('retry').hidden,true);assert.match(q('list').textContent,/Cable/);assert.equal(q('status').textContent,'');
});
test('Reintentar conserva el cursor y descarta la respuesta de otra sesión',async()=>{
 const f=fixture(page('p2'),()=>new Response(''),()=>{f.c.currentUserUid='otro';return new Response('')});
 f.mount();await tick();await f.q('more').onclick();assert.equal(f.q('retry').hidden,false);
 await f.q('retry').onclick();assert.deepEqual(f.calls.map(x=>x.cursor),[null,'p2','p2']);
 assert.doesNotMatch(f.q('status').textContent,/json/i);assert.equal(f.q('retry').hidden,true);
});
test('un ajuste con respuesta vacía sigue incierto y no se reenvía',async()=>{
 const f=fixture(()=>new Response(''));f.c.SVLaborWrites={hash:async()=> 'hash'};
 f.c.SVLaborWriteRecovery={assertAvailable(){},execute:({id},submit)=>submit()};
 await assert.rejects(f.adapter.save({id:'id'}),e=>e instanceof SyntaxError&&e.svLaborAttempted!==false);
 assert.equal(f.calls.length,1);assert.match(f.calls[0].url,/ajustar$/);
});

test('Conserva causa técnica, estado y código del servicio fuera del mensaje visible',async()=>{
 const {adapter}=fixture(()=>new Response(''),()=>Response.json({ok:false,code:'SV_SERVER'},{status:503}));
 await assert.rejects(adapter.list({}),e=>e.cause instanceof SyntaxError&&e.status===200&&e.code==='SV_OFFICE_READ');
 await assert.rejects(adapter.list({}),e=>e.status===503&&e.code==='SV_SERVER');
});
