'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('../js/core/purchase-exterior-direct');
const {Wire,Snapshot,create:fixture}=require('./helpers/purchase-exterior-volume-fixture.cjs')(require('node:path').resolve(__dirname,'..'));
const Op=require('../js/core/operational-read-model');
const Before=require('../cotizador/purchase-exterior-close-before');
const inv='sisventas/inventario_operativo/product_0',mirror='sisventas/compras_resumen/inventario_operativo/product_0';
async function command(){
 const {list,sale,inventory,provider,sim,draft}=fixture({rows:1});
 Object.assign(inventory.product_0,{general:8,enCompra:7});
 Object.assign(sim.rows[0],{existing:8,needed:10,qty:2});
 list.items[0].cantidadNecesaria=10;
 Object.assign(sale.items[0],{qty:10,sub:5000,costoTotalCompra:1000});
 Object.assign(sale,{subtotal:5000,total:6050,iva:1050,costoTotal:1000});
 const records=new Map([['sisventas/ventas/S',sale],['sisventas/listas_materiales/L',list],[inv,inventory.product_0],
  ['sisventas/proveedores/pv',provider],['sv_purchase_exterior_drafts/L',draft],
  ['sv_purchase_protocol/config',{schema:1,ready:true,exteriorDirectSchema:1}]]);
 for(const [path,value] of [...records]){
  const [,domain,id]=path.split('/');
  if(Op.domains.includes(domain))records.set('sisventas/compras_resumen/'+domain+'/'+id,Op.summary(domain,value));
  if(domain==='listas_materiales'||domain==='ventas')records.set('sv_sale_delete_relations/v1/records/'+await Snapshot.digest(path)+'/sourceHash',await Snapshot.digest(value));
 }
 const uid='fixture_admin',storage=new Map(),calls=[];
 const root={fbAuth:{currentUser:{uid,getIdTokenResult:async()=>({claims:{}})}},fbDB:{app:{options:{databaseURL:'https://qa.invalid'}}},
  currentUserUid:uid,currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1,
  crypto:{randomUUID:()=> 'qa_exterior_001'},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 const api=create(root,{plan:Wire,snapshot:Snapshot});
 const same=x=>x;
 api.install({ref:(_,p='')=>p,query:same,orderByChild:same,equalTo:same,limitToFirst:same,
  get:async p=>({val:()=>structuredClone(records.get(p)??null)}),onValue:a.fail,
  async update(_,patch){
   calls.push(structuredClone(patch));
   // Capture the actual proposal at the SDK boundary. Never simulate admission.
   throw Object.assign(Error('Solo captura'),{code:'PERMISSION_DENIED'});
  }});
 const input={listKey:'L',expectedRevision:1,expectedSourceRevision:2,snapshot:structuredClone(sim)};
 return {input,records,calls,storage,run:()=>api.closeExteriorPurchase(input)};
}
for(const [name,change] of [
 ['venta obsoleta antes de construir con hash previo',f=>f.records.get('sisventas/ventas/S')._svReadRevision++],
 ['lista obsoleta',f=>f.records.get('sisventas/listas_materiales/L')._svReadRevision++],
 ['borrador obsoleto',f=>f.records.get('sv_purchase_exterior_drafts/L').revision++],
 ['revisión de stock desfasada',f=>f.records.get(inv).stockFlowRevision++],
 ['saldo inyectado en espejo',f=>f.records.get(mirror).general=99],
 ['saldo inyectado en original',f=>f.records.get(inv).general=99]
])test('Exterior previo al envío · '+name,async()=>{
 const f=await command();change(f);const before=structuredClone(f.records);
 await a.rejects(f.run(),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
 a.equal(f.calls.length,0);a.equal(f.storage.size,0);a.deepEqual(f.records,before);
});
test('Exterior emitido · revisión y saldo vinculados al comprobante',async()=>{
 const f=await command(),before=structuredClone(f.records);
 Object.assign(f.input,{general:99,stockFlowRevision:77});
 await a.rejects(f.run(),{code:'PERMISSION_DENIED'});
 a.equal(f.calls.length,1);a.deepEqual(f.records,before);a.equal(f.storage.size,0);
 const [patch]=f.calls,id=patch.sv_purchase_commercial_active,receipt=patch['sv_purchase_exterior_receipts/'+id];
 a.equal(patch['sv_purchase_changes/'+id].accessVersion,null);
 a.deepEqual(receipt.targetsByPath.sisventas.ventas.S._svReadRevision,{recordSlot:2,targetSlot:0});
 a.deepEqual([receipt.inventory[0].beforeStockFlowRevision,receipt.inventory[0].afterStockFlowRevision],[1,2]);
 const record=receipt.records.find(r=>r.path===inv),current=structuredClone(f.records.get(inv));
 for(const [p,v] of Object.entries(patch))if(p.startsWith(inv+'/'))current[p.slice(inv.length+1)]=v;
 a.deepEqual([current.general,current.stockFlowRevision,current.enCompra],[10,2,7]);
 a.deepEqual([patch[mirror+'/general'],patch[mirror+'/stockFlowRevision']],[10,2]);
 const undo=value=>Before.reconstruct({operationId:id,record,current:value,graph:null});
 a.deepEqual(undo(current),f.records.get(inv));
 for(const delta of [{general:99},{stockFlowRevision:1},{_svReadRevision:1}]){
  a.throws(()=>undo({...current,...delta}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});
 }
});
