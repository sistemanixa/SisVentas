'use strict';
const {test,after}=require('node:test'), a=require('node:assert/strict');
const pdf=require('./helpers/purchase-example-pdf.cjs');
const prep=require('../js/modules/exterior-preparation.js');
require('../js/modules/purchase-pdf-import.js');
const old=global.fetch;
let requests=0;
global.fetch=()=>{requests++;throw Error('sin red');};
after(()=>{global.fetch=old;delete global.document;a.equal(requests,0);});
class Element extends EventTarget{
 constructor(){super();this.nodes=new Map();this.children=[];this.style={};this.classList={add(){},remove(){},toggle(){},contains(){return false;}};this.isConnected=true;}
 querySelector(k){if(!this.nodes.has(k))this.nodes.set(k,new Element());return this.nodes.get(k);}
 appendChild(c){this.children.push(c);}
 setAttribute(){}
 remove(){this.isConnected=false;}
 showModal(){this.open=true;}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
}
async function fixture(currency='USD'){
 global.document=Object.assign(new Element(),{createElement:()=>new Element()});
 const host=new Element(),row={code:'P1',key:'line',productKey:'SKU',providerKey:'A',method:'exterior',qty:1,needed:1,agreed:4.25,usd:4.25,currency:'USD'};
 const draft={rows:[row],extras:[]},writes=[];
 let active=true;
 const box=global.SVPurchasePDF.mount({host,currencyAware:true,isCurrent:()=>active,rows:()=>draft.rows,apply:async changes=>writes.push(prep.revisePDF(draft,changes))});
 const dialog=host.children[0],review=box.querySelector('[data-pdf-review]');
 const choose=file=>box.querySelector('[data-pdf-file]').onchange({target:{files:[file]}});
 const file=new File([pdf(['P1 Unit price '+currency+' 12,35'])],'supplier.pdf',{type:'application/pdf'});
 box.open();await choose(file);await box.querySelector('[data-pdf-analyze]').onclick();
 a.match(review.innerHTML,/P1/);
 const apply=review.querySelector('[data-pdf-apply]');
 review.querySelector('[data-pdf-check="0"]').checked=true;
 review.querySelector('[data-pdf-price="0"]').value='12.35';
 return {row,draft,dialog,review,writes,choose,box,submit:()=>apply.onclick({target:apply}),retire(){active=false;document.dispatchEvent(new Event('sisventas:role-changed'));}};
}
test('USD conserva centavos sin recotizar ni duplicar el guardado',async()=>{
 const f=await fixture();a.match(f.review.innerHTML,/value="12.35"/);
 await Promise.all([f.submit(),f.submit()]);a.equal(f.writes.length,1);a.equal(f.writes[0].rows[0].agreed,12.35);a.equal(f.row.agreed,4.25);
});
test('ARS no completa el campo USD ni calcula IVA',async()=>{
 const f=await fixture('ARS');a.match(f.review.innerHTML,/value=""/);a.match(f.review.innerHTML,/Moneda diferente/);a.equal(f.writes.length,0);
});
for(const [name,change] of Object.entries({
 proveedor:f=>f.row.providerKey='B',producto:f=>f.row.productKey='otro',
 duplicada:f=>f.draft.extras.push({...f.row}),archivo:f=>f.choose(new File(['x'],'bad.txt')),
 cerrar:f=>{f.dialog.close();f.box.open();},rol:f=>f.retire()
}))test('retira propuesta ante cambio de '+name,async()=>{
 const f=await fixture();await change(f);await f.submit();a.equal(f.writes.length,0);
 if(['archivo','cerrar','rol'].includes(name))a.equal(f.review.innerHTML,'');
});
test('cierre de sesión durante lectura impide publicar resultados posteriores',async()=>{
 const f=await fixture(),read=Promise.withResolvers(),bytes=pdf(['P1 Unit price USD 5']);
 await f.choose({name:'nuevo.pdf',type:'application/pdf',size:bytes.length,arrayBuffer:()=>read.promise});
 const loading=f.box.querySelector('[data-pdf-analyze]').onclick();
 document.dispatchEvent(new Event('sisventas:session-ended'));
 a.equal(f.dialog.open,false);
 read.resolve(Uint8Array.from(bytes).buffer);await loading;
 a.equal(f.review.innerHTML,'');a.equal(f.writes.length,0);
});
test('Productos conserva USD de proveedor y aplica IVA según su oferta una sola vez',()=>{
 const vm=require('node:vm'),fields={'pf-iva':{value:'21'},'pf-compra':{},'pf-precio-gremio':{}};
 const offer={url:'https://example.invalid/b',precio:19740,precioUsdReferencia:12,dolarUsado:1645,sinIva:true,ivaAlicuota:10.5};
 fields['pf-cod-web']={value:offer.url};
 const c=vm.createContext({URL,document:{getElementById:k=>fields[k]},prodProveedoresActuales:[offer],
 _pfMonedaVisualActual:'USD',obtenerDolarReferenciaProducto:()=>({valor:1645}),metrosPorPresentacionFormulario:()=>1,
 _setMontoInput:(e,v)=>e.value=v,asegurarMargenProductoDefaultEnForm(){},actualizarPresentacionProducto(){}});
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['urlFavoritaProducto','proveedorProductoEsFavorito','factorIvaProveedorProducto','alicuotaIvaProveedorProducto','costoEnvioProveedorProducto','_pfValorVisualDesdeARS','_pfTipoCambioVisual','recalcularCompraDesdeProveedores']);
 for(const [sinIva,ivaAlicuota,usd] of [[true,10.5,13.26],[true,0,12],[false,21,12],[true,21,14.52]]){
   Object.assign(offer,{sinIva,ivaAlicuota});
   const before=structuredClone(offer);
   c.recalcularCompraDesdeProveedores({recalcularVenta:false});
   a.equal(fields['pf-compra'].value.toFixed(2),usd.toFixed(2));
   a.ok(Math.abs(fields['pf-compra'].value-usd)<=Number.EPSILON*usd);a.deepEqual(offer,before);
 }
});
