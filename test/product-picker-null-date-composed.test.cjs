'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{createRequire}=require('node:module');
const root=process.env.SV_PICKER_SOURCE_ROOT||path.resolve(__dirname,'..'),at=createRequire(path.join(root,'cotizador/index.js'));
const Facts=at('./product-picker-facts'),Quote=at('./commercial-models/product-picker-quote.v1'),Bindings=process.env.SV_PICKER_BINDINGS_FILE?require(process.env.SV_PICKER_BINDINGS_FILE):at('../js/core/product-picker-bindings');
async function fixture(scenario){
 const state=new Map([['sisventas/config/tipoCambio',{oficial:3,dolarConversion:'oficial'}],['sisventas/config/preferencias',{}],['sisventas/proveedores/foreign',{nombre:'Exterior ficticio',activo:true,pais:'Paraguay'}],['sisventas/proveedores/local',{nombre:'Local ficticio',activo:true,pais:'Argentina'}],['sv_catalogo_proveedores/foreign',{nombre:'Público ficticio',activo:true}],['sv_catalogo_publico/p',{nombre:'Publicado ficticio',precioUSD:7.125}]]);
 const product={codigo:'QA-1',nombre:'Ficticio',unidad:'Unidad',activo:true,categoria:'COMPRAS PARAGUAY',ventaARS:10,compraARS:5,venta:4,moneda:'USD',proveedores:[{proveedorKey:'foreign',nombre:'Exterior ficticio',precio:6,precioOriginal:2,monedaOriginal:'USD',pais:'Paraguay',url:'https://supplier.invalid/item',codigo:'SKU',favorito:true},{proveedorKey:'local',nombre:'Local ficticio',precio:9,url:'https://local.invalid/item'}]};
 if(scenario==='local-reference')product.proveedores[0].actualizado='2026-12-09';
 const consumer=scenario==='public-reference'?'distribuidora-lista':'compra-exterior',options=scenario==='public-reference'?{currency:'USD'}:{method:'exterior',productKey:'p',providerKey:'foreign'};
 const input={consumer,options,product,productKey:'p',read:async key=>structuredClone(state.get(key)??null),quoteProduct:Quote.quoteProduct,...(consumer==='compra-exterior'?{offerKey:Facts.offers(product)[0].offerKey}:{})};
 const dto=await Facts.build(input);
 const item={selection:dto.selection,quote:dto.quote,code:product.codigo,name:product.nombre,unit:product.unidad};
 const bind=(detail=dto.incorporation,selected=item)=>consumer==='compra-exterior'?Bindings.exterior(selected,detail):Bindings.distributorList(selected,detail,'USD');
 const dateOwner=detail=>scenario==='local-reference'?detail.localReference:scenario==='public-reference'?detail.providerReference:detail;
 return{dto,item,bind,dateOwner,input};
}
for(const scenario of ['offer','local-reference','public-reference']){
 test('Facts retains null and the purchase draft omits absent dates: '+scenario,async()=>{
  const f=await fixture(scenario),before=structuredClone(f.dto);
  assert.equal(f.dateOwner(f.dto.incorporation).priceDate,null);
  const result=f.bind();assert.deepEqual(f.dto,before);
  if(scenario==='public-reference'){assert.equal(result.providerReference.priceDate,null);assert.equal(result.providerReference.amount,2);assert.equal(result.providerReference.currency,'USD');assert.equal(result.productKey,'p');}
  else{assert.equal(result.productKey,'p');assert.equal(result.providerKey,'foreign');assert.equal(result.agreed,2);assert.equal(result.reference.currency,'USD');assert.equal(result.localReference.amount,9);assert.equal(result.localReference.currency,'ARS');assert.equal(scenario==='offer'?Object.hasOwn(result.reference,'date'):Object.hasOwn(result.localReference,'priceDate'),false);}
 });
 for(const invalid of [42,{unexpected:true},undefined])test('binding rejects noncanonical date '+JSON.stringify(invalid)+': '+scenario,async()=>{
  const f=await fixture(scenario),detail=structuredClone(f.dto.incorporation);f.dateOwner(detail).priceDate=invalid;assert.throws(()=>f.bind(detail));
 });
 test('original supplier and context fences remain enforced: '+scenario,async()=>{
  const f=await fixture(scenario);
  if(scenario!=='public-reference'){
   await assert.rejects(Facts.build({...f.input,options:{...f.input.options,providerKey:'other'}}));
   await assert.rejects(Facts.build({...f.input,options:{...f.input.options,productKey:'other'}}));
   await assert.rejects(Facts.build({...f.input,options:{...f.input.options,method:'local'}}));
   const invalid=structuredClone(f.dto.incorporation);invalid.providerKey='foreign/provider';assert.throws(()=>f.bind(invalid));
   const local=structuredClone(f.dto.incorporation);local.localReference.currency='USD';assert.throws(()=>f.bind(local));
   const cost={...f.item,quote:{...f.item.quote,amount:0}};assert.throws(()=>f.bind(f.dto.incorporation,cost));
  }else{
   const invalid=structuredClone(f.dto.incorporation);invalid.providerReference.providerKey='other/provider';assert.throws(()=>f.bind(invalid));
   const currency=structuredClone(f.dto.incorporation);currency.providerReference.currency='ARS';assert.throws(()=>f.bind(currency));
   assert.throws(()=>f.bind(f.dto.incorporation,{...f.item,quote:{...f.item.quote,currency:'ARS'}}));
  }
 });
}
