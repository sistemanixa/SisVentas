'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const Demand=require('../js/core/postventa-demand-proposal');
const moduleSource=fs.readFileSync(require.resolve('../js/modules/garantia-circuito.js'),'utf8');
function setup(){
 const rows=new Map(),calls=[],messages=[],nodes={},events=new EventTarget();
 const sale={fbKey:'v',clienteFbKey:'c',cliente:'Cliente ficticio',items:[{productoFbKey:'p',desc:'Unidad',qty:1,garantiaLinea:'linea',garantiaConfig:{estado:'si',meses:6,inicio:'venta',serie:true}}]};
 const r={fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUser:'Persona ficticia',currentUserUid:'u',currentRole:'admin',allowed:true,
  document:Object.assign(events,{querySelector:()=>({id:'page-garantias'}),getElementById:id=>nodes[id],createElement:()=>({style:{},remove(){delete nodes[this.id];}}),body:{appendChild:n=>nodes[n.id]=n}}),
  SVCommercialOwnership:{request:async()=>({record:structuredClone(sale)})},notify:m=>messages.push(m),tienePermiso:()=>r.allowed,escapeHTML:String,
  fbRef:(_,p)=>p,
  fbRunTransaction:async(path,fn)=>{
   calls.push(path);const proposed=fn(rows.get(path)??null);
   if(proposed!==undefined)rows.set(path,structuredClone(proposed));
   return {committed:proposed!==undefined,snapshot:{val:()=>rows.get(path)??null}};
  }};
 r.window=r;r.SVPostventaDemand=Demand.create(r);require('./helpers/app-functions.cjs').load(r,['ventaEstaAnulada','_garantiaFechaLocal','_garantiaVencimientoEquipo']);vm.runInContext(moduleSource,r);
 function open(){
  r.garantiaAbrirUnidades(structuredClone(sale),null);
  for(const [key,value] of Object.entries({fecha:'2024-08-31','s-0':'TEST-1','l-0':'Local'}))nodes['garantia-'+key]={value};
  nodes['garantia-u-0']={checked:true};nodes['garantia-confirmar']={disabled:false};
 }
 open();return {r,rows,calls,nodes,messages,sale,open,save:r.garantiaConfirmarUnidades};
}
test('Dos pulsaciones, una sola transacción con vínculo y vencimiento de fin de mes',async()=>{
 const f=setup();await Promise.all([f.save(),f.save()]);assert.equal(f.calls.length,1);
 const row=f.rows.get('sisventas/garantias/unidad_v_linea_0');
 assert.equal(row.fechaVenc,'2025-02-28');assert.equal(row.clienteFbKey,'c');assert.equal(row.productoFbKey,'p');assert.equal(row.ventaFbKey,'v');
});
test('Rechazo sin registro no anuncia éxito ni cierra',async()=>{
 const f=setup();f.r.fbRunTransaction=async()=>({committed:false,snapshot:{val:()=>null}});await f.save();
 assert.ok(f.nodes['garantia-unidades-modal']);assert.match(f.messages.at(-1),/No se completó/);
});
for(const [key,change] of Object.entries({
 producto:f=>f.sale.items[0].productoFbKey='otro',cliente:f=>f.sale.clienteFbKey='otro',duplicada:f=>f.sale.items.push(f.sale.items[0]),
 cantidad:f=>f.sale.items[0].qty=0,serie:f=>f.nodes['garantia-s-0'].value='otra',anulada:f=>f.sale.anulada=true
}))test('Frena antes de escribir al cambiar '+key,async()=>{
 const f=setup();change(f);if(key==='serie'){f.nodes['garantia-s-0'].value='TEST-1';const p=f.save();change(f);await p;}else await f.save();
 assert.equal(f.calls.length,0);assert.ok(f.nodes['garantia-unidades-modal']);
});
test('Permiso revocado al decidir no propone registro',async()=>{
 const f=setup(),tx=f.r.fbRunTransaction;f.r.fbRunTransaction=(...args)=>{f.r.allowed=false;return tx(...args);};await f.save();assert.equal(f.rows.size,0);
});
test('Pérdida de acuse, repetición idéntica sin escribir y serie discordante sin éxito',async()=>{
 const f=setup(),tx=f.r.fbRunTransaction;let writes=0;
 f.r.fbRunTransaction=async(...args)=>{const result=await tx(...args);if(result.committed&&++writes===1)throw Error('corte');return result;};
 await f.save();const before=structuredClone(f.rows);assert.equal(before.size,1);await f.save();
 assert.equal(writes,1);assert.deepEqual(f.rows,before);assert.ok(!f.nodes['garantia-unidades-modal']);
 f.open();f.nodes['garantia-s-0'].value='OTRA';await f.save();assert.ok(f.nodes['garantia-unidades-modal']);assert.deepEqual(f.rows,before);assert.equal(writes,1);
});
test('Revocación retira modal y datos antes de otra sesión',async()=>{
 const f=setup();f.r.document.dispatchEvent(new Event('sisventas:permissions-changed'));
 assert.ok(!f.nodes['garantia-unidades-modal']);await f.save();assert.equal(f.calls.length,0);
});
test('Lote de dos unidades con interrupción en la segunda retoma sin reescribir la primera',async()=>{
 const f=setup();f.sale.items[0].qty=2;f.open();
 f.nodes['garantia-u-1']={checked:true};f.nodes['garantia-s-1']={value:'TEST-2'};f.nodes['garantia-l-1']={value:'Local'};
 const tx=f.r.fbRunTransaction,writes=[];let fail=true;
 f.r.fbRunTransaction=async (path,fn)=>{
  if(fail&&path.endsWith('_1')){fail=false;throw Error('interrupción');}
  const result=await tx(path,fn);if(result.committed)writes.push(path);return result;
 };
 await f.save();assert.equal(writes.length,1);const first=structuredClone(f.rows.get(writes[0]));
 assert.ok(f.nodes['garantia-unidades-modal']);await f.save();
 assert.deepEqual(writes,['sisventas/garantias/unidad_v_linea_0','sisventas/garantias/unidad_v_linea_1']);
 assert.deepEqual(f.rows.get(writes[0]),first);assert.equal(f.rows.get(writes[1]).serie,'TEST-2');
 assert.ok(!f.nodes['garantia-unidades-modal']);
});
test('Instalación desde OT asienta una ficha con venta, técnico y cliente sin duplicar garantía',async()=>{
 const f=setup();f.sale.items[0].garantiaConfig.equipo=true;
 f.r.garantiaAbrirUnidades(structuredClone(f.sale),{fbKey:'ot',tecnico:'Técnico ficticio'});
 await f.save();assert.deepEqual(f.calls,['sisventas/equipos/unidad_v_linea_0']);
 const row=f.rows.get(f.calls[0]);assert.deepEqual([row.estado,row.otFbKey,row.ventaFbKey,row.clienteFbKey,row.tecnico,row.fechaVenc],
 ['Instalado','ot','v','c','Técnico ficticio','2025-02-28']);
});
test('Unidades con misma serie en el mismo envío se revisan antes de la primera escritura',async()=>{
 const f=setup();f.sale.items[0].qty=2;f.open();
 f.nodes['garantia-u-1']={checked:true};f.nodes['garantia-s-1']={value:' test-1 '};f.nodes['garantia-l-1']={value:'Local'};
 await f.save();assert.equal(f.calls.length,0);assert.ok(f.nodes['garantia-unidades-modal']);
});
