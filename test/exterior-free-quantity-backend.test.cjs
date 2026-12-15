'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Plan=require('../js/core/purchase-exterior-close-plan.v1');
function fixture(general=10){
 const material={linea:0,productoKey:'P',codigo:'P',cantidadNecesaria:3,descripcion:'Ficticio'},sale=id=>({id,cliente:'Ficticio',items:[{productoKey:'P',cod:'P',qty:3,punit:100,sub:300,costoUnitarioPresupuestado:7,costoTotalPresupuestado:21}],total:300,subtotal:300,iva:0,pagos:[{id:'keep',monto:40}],comisionados:['keep'],comisionTotal:8});
 const children={a:{fbKey:'a',estado:'preparacion',origen:'venta',ventaFbKey:'s1',compraConjuntaId:'joint',items:[material]},b:{fbKey:'b',estado:'preparacion',origen:'venta',ventaFbKey:'s2',compraConjuntaId:'joint',items:[structuredClone(material)]}};
 const row=id=>({productKey:'P',code:'P',sourceListId:id,sourceLine:id+':0',method:'exterior',providerKey:'provider',provider:'Ficticio',needed:3,existing:1,qty:2,agreed:'10'});
 const simulator={version:6,chosen:'remote',complete:true,rows:[row('a'),row('b')],extras:[{productKey:'P',code:'P',description:'Ficticio',qty:1,agreed:'10',method:'exterior',providerKey:'provider',provider:'Ficticio'},{productKey:'NEW',code:'NEW',description:'Ficticio',qty:2,agreed:'10',method:'exterior',providerKey:'provider',provider:'Ficticio'}],parameters:{payment:'USD',usd:'1000',remoteTotalARS:'60000',extraLogisticsUSD:'0'}};
 const input={listKey:'joint',operationId:'finalize_joint',expectedDraftRevision:2,actorUid:'actor',stamp:123,date:'2026-12-13',list:{fbKey:'joint',estado:'preparacion',origen:'conjunta',sources:[{listId:'a',ventaFbKey:'s1'},{listId:'b',ventaFbKey:'s2'}],items:[]},children,sales:{s1:sale('V1'),s2:sale('V2')},simulator,draft:{schema:1,flow:'exterior-direct',status:'draft',revision:2,operationId:'draft-id',simulator},providers:{provider:{activo:true,nombre:'Ficticio'}},inventory:{P:{general,enCompra:3,stockFlowRevision:4,operaciones:{old:50}},NEW:null}};
 input.orders=Object.fromEntries(Plan.orderKeysFor(input).map(k=>[k,null]));return input;
}
const Wire=require('../js/core/purchase-exterior-direct-wire.v1'),Graph=require('../cotizador/sale-delete-target-index'),Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections'),Operational=require('../cotizador/operational-read-model'),Project=require('../cotizador/purchase-exterior-close-projections'),F=require('../cotizador/sale-financial-dependencies-model');
function put(t,p,v){const ks=p.split('/');let n=t;for(const k of ks.slice(0,-1))n=n[k]??={};if(v===null)delete n[ks.at(-1)];else n[ks.at(-1)]=structuredClone(v);}
function timestamps(v,now){if(v&&typeof v==='object'){if(v['.sv']==='timestamp')return now;return Array.isArray(v)?v.map(x=>timestamps(x,now)):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,timestamps(x,now)]));}return v;}
for(const qty of [1,4])test('cantidad libre '+qty+' Wire real→Before/Projection sin repetir ingreso',async()=>{
 const x=fixture();for(const row of x.simulator.rows)row.qty=qty;x.orders=Object.fromEntries(Plan.orderKeysFor(x).map(k=>[k,null]));
 x.list.items=[...structuredClone(x.children.a.items),...structuredClone(x.children.b.items)];
 x.list._svReadRevision=3;x.draft.sourceReadRevision=3;
 const tree={sisventas:{listas_materiales:{joint:x.list,...x.children},ventas:x.sales,inventario_operativo:x.inventory,proveedores:x.providers,pagos:{}}};
 const get=p=>structuredClone(p.split('/').reduce((n,k)=>n?.[k],tree)??null),read=async p=>get(p),generation='free-quantity-projection';
 for(const domain of ['listas_materiales','inventario_operativo'])for(const[k,v]of Object.entries(tree.sisventas[domain]))if(v)put(tree,'sisventas/compras_resumen/'+domain+'/'+k,Operational.summary(domain,v));
 put(tree,'sv_purchase_exterior_drafts/joint',x.draft);
 const built=await Promise.all([Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(p)])),{generation}),Pages.prepare({sales:x.sales,payments:{},owner:()=> 'actor',generation,nativeCollections:true}),Accounts.prepare({sales:x.sales,payments:{},customers:{clients:{},index:{},structures:{}},budgets:{},owner:()=> 'actor',generation})]);for(const b of built)for(const[p,v]of Object.entries(b.patch))put(tree,p,v);
 for(const p of ['sv_commercial_pages_config','sv_client_accounts_config'])put(tree,p,{schema:1,generation,ready:true,nativeCollectionsReady:true,nativeCollectionsSchema:1});
 const before=structuredClone(tree),wire=await Wire.build({kind:'exterior-close',operationId:x.operationId,inputHash:'a'.repeat(64),actor:{uid:'actor',role:'admin',permissionRevision:1},input:{listKey:'joint',expectedRevision:2,snapshot:x.simulator},read,query:async()=>null});
 const resolvedAt=Date.now();for(const[p,v]of Object.entries(wire.patch))put(tree,p,timestamps(v,resolvedAt));
 a.equal(get('sisventas/inventario_operativo/P/general'),10+2*qty+1);a.equal(get('sisventas/inventario_operativo/P/stockFlowRevision'),5);a.equal(get('sisventas/inventario_operativo/NEW/general'),2);
 const actualGeneral=get('sisventas/inventario_operativo/P/general');put(tree,'sisventas/inventario_operativo/P/general',actualGeneral+1);
 await a.rejects(()=>Project.prepare({operationId:x.operationId,read}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});
 a.equal(get('sv_client_accounts_config/ready'),false);put(tree,'sisventas/inventario_operativo/P/general',actualGeneral);
 const business=structuredClone(tree.sisventas),projected=await Project.prepare({operationId:x.operationId,read});a.equal(projected.alreadyProcessed,false);a.ok(!Object.keys(projected.patch).some(p=>p.startsWith('sisventas/')));
 for(const[p,v]of Object.entries(projected.patch))put(tree,p,v);
 a.deepEqual(tree.sisventas,business);a.equal((await Project.prepare({operationId:x.operationId,read})).alreadyProcessed,true);
 for(const id of ['s1','s2']){a.equal(get('sisventas/ventas/'+id+'/items/0/qty'),3);a.deepEqual(get('sisventas/ventas/'+id+'/pagos'),before.sisventas.ventas[id].pagos);a.equal(get('sisventas/ventas/'+id+'/comisionTotal'),8);}
 a.equal(get('sv_purchase_pending/'+x.operationId),null);a.equal(get('sv_client_accounts_config/ready'),true);
});
