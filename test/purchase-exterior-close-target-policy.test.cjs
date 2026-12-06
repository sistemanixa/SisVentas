'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),Policy=require('../scripts/lib/purchase-exterior-close-target-policy.cjs');
class Snapshot{constructor(v){this.v=v??null;}child(path){let v=this.v;for(const k of String(path).split('/').filter(Boolean))v=v?.[k];return new Snapshot(v);}val(){return this.v;}exists(){return this.v!==null;}isString(){return typeof this.v==='string';}isNumber(){return typeof this.v==='number'&&Number.isFinite(this.v);}isBoolean(){return typeof this.v==='boolean';}}
const get=(o,p)=>p.split('/').reduce((v,k)=>v?.[k],o),put=(o,p,v)=>{const parts=p.split('/');let n=o;for(const k of parts.slice(0,-1))n=n[k]??={};n[parts.at(-1)]=v;};
function fixture(domain='ventas',summary=false,path='_svReadRevision'){
 const id='fixture_sale',before={_svReadRevision:1,_svReadOperation:'old',_svPurchaseOperation:'old'},after={...before,_svReadRevision:2,_svReadOperation:'operation_fixture',_svPurchaseOperation:'operation_fixture'};
 const root={},post={};put(root,'sisventas/'+domain+'/'+id,before);put(post,'sisventas/'+domain+'/'+id,after);if(summary){put(root,'sisventas/compras_resumen/'+domain+'/'+id,{_svReadRevision:1});put(post,'sisventas/compras_resumen/'+domain+'/'+id,{_svReadRevision:2});}
 const base=summary?'sisventas/compras_resumen/'+domain+'/'+id:'sisventas/'+domain+'/'+id,old=get(root,base+'/'+path),next=get(post,base+'/'+path);
 return{root,post,intent:{operationId:'operation_fixture'},receipt:{},record:{domain,key:id,path:'sisventas/'+domain+'/'+id,beforePresent:true,beforeRevision:1,afterRevision:2},target:{path,summary,oldPresent:old!=null,present:next!=null,...(old!=null?{oldValue:old}:{}),...(next!=null?{value:next}:{})}};
}
const expressions={post:'P',intent:'I',receipt:'R',record:'D',target:'T'};
function evaluate(f,policy=Policy){const code=policy.predicate(expressions).replace(/\.matches\(/g,'.match(');return !!vm.runInNewContext(code,{root:new Snapshot(f.root),P:new Snapshot(f.post),I:new Snapshot(f.intent),R:new Snapshot(f.receipt),D:new Snapshot(f.record),T:new Snapshot(f.target)},{timeout:100});}
test('metadata source and operational mirror require original old leaf, revision and operation',()=>{assert(evaluate(fixture()));assert(evaluate(fixture('inventario_operativo',true)));for(const mutate of [f=>f.target.oldValue=3,f=>f.target.oldPresent=false,f=>f.record.afterRevision=3,f=>f.record.path='sisventas/ventas/foreign',f=>put(f.post,'sisventas/ventas/fixture_sale/_svReadOperation','other')]){const f=fixture();mutate(f);assert.equal(evaluate(f),false);}});
test('unbound financial leaves, parent paths, dangerous segments and other domains fail closed',()=>{for(const path of ['','items','items/0/precio','items/0/qty','items/0/costoTotalCompra','pagos/x/monto','total','iva','comisiones/0/monto','constructor','items/0/__proto__'])assert.equal(evaluate(fixture('ventas',false,path)),false,path);assert.equal(evaluate(fixture('clientes')),false);assert.equal(evaluate(fixture('ventas',true)),false);});
test('inventory compiler cannot authorize enCompra or consumed ledger through wildcard',()=>{const policy=Policy.create({inventory:c=>c.sourceNew+".child('general').val() === "+c.sourceOld+".child('general').val()"});for(const path of ['enCompra','consumido','asignaciones/sale/consumido'])assert.equal(evaluate(fixture('inventario_operativo',false,path),policy),false);});
test('mirror metadata cannot smuggle excluded fields or different values',()=>{const f=fixture('inventario_operativo',true);put(f.post,'sisventas/compras_resumen/inventario_operativo/fixture_sale/_svReadRevision',3);f.target.value=3;assert.equal(evaluate(f),false);for(const path of ['operaciones/id','asignaciones/sale/reservado','items/0/imagen','_svPurchaseOperation'])assert.equal(evaluate(fixture('ordenes',true,path)),false);});
test('compiler ports are build-time explicit and never receipt boolean capabilities',()=>{assert.throws(()=>Policy.create({unknown:()=>''}));assert.throws(()=>Policy.create({saleLine:'true'}));assert.throws(()=>Policy.create({saleLine:()=> 'true'}).predicate(expressions));assert.throws(()=>Policy.predicate({...expressions,record:null}));const text=Policy.predicate(expressions);assert(!text.includes("child('proofs')"));assert(!text.includes('lotCents'));});

test('bound offline line compiler composes historical 8x100 plus received lot600 =1400; PVP and aliases remain denied',()=>{
 const f=fixture('ventas',false,'items/0/costoTotalCompra'),base='sisventas/ventas/fixture_sale';
 put(f.root,base+'/items/0',{costoUnitarioAntesPreparacion:100,qty:10,precio:999});put(f.post,base+'/items/0',{costoUnitarioAntesPreparacion:100,qty:10,precio:999,costoTotalCompra:1400});f.target.present=true;f.target.value=1400;
 f.receipt={closingPrices:{0:{ventaKey:'fixture_sale',lineIndex:0,existing:8,lotCents:60000}}};
 const policy=Policy.create({saleLine:c=>[
 c.relative+" === 'items/' + "+c.receipt+".child('closingPrices/0/lineIndex').val() + '/costoTotalCompra'",
 c.receipt+".child('closingPrices/0/ventaKey').val() === "+c.key,
 c.sourceNew+".child('items/0/costoTotalCompra').val() === "+c.sourceOld+".child('items/0/costoUnitarioAntesPreparacion').val() * "+c.receipt+".child('closingPrices/0/existing').val() + "+c.receipt+".child('closingPrices/0/lotCents').val() / 100"
 ].join(' && ')});
 assert(evaluate(f,policy));f.target.value=600;put(f.post,base+'/items/0/costoTotalCompra',600);assert.equal(evaluate(f,policy),false);
 for(const path of ['items/0/precio','items/0/qty','items/0/PVP','items/0/cantidad']){const other=fixture('ventas',false,path);assert.equal(evaluate(other,policy),false);}
 f.receipt.closingPrices[0].ventaKey='foreign';assert.equal(evaluate(f,policy),false);
});
test('new orders need absent original even for metadata',()=>{assert.equal(evaluate(fixture('ordenes')),false);});

test('new close list metadata mirrors stay bound to actual source and compiler',()=>{const policy=Policy.create({listLinks:c=>c.sourceNew+".child('estado').val() === 'cerrada'"});for(const [field,value]of [['exteriorCloseOperationId','operation_fixture'],['cerradaEn',123],['cerradaPor','fixture_admin']]){const f=fixture('listas_materiales',true,field),base='sisventas/listas_materiales/fixture_sale',mirror='sisventas/compras_resumen/listas_materiales/fixture_sale';put(f.post,base+'/estado','cerrada');put(f.post,base+'/'+field,value);put(f.post,mirror+'/'+field,value);f.target.present=true;f.target.value=value;assert(evaluate(f,policy));f.target.value=field==='cerradaEn'?124:'other';put(f.post,mirror+'/'+field,f.target.value);assert.equal(evaluate(f,policy),false);}});
