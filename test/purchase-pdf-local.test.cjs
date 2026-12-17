'use strict';
const {test,after}=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const {analyze}=require('../js/modules/purchase-pdf-import.js'),pdf=require('./helpers/purchase-example-pdf.cjs');
let requests=0;
const original=global.fetch;
global.fetch=async()=>{requests++;throw Error('Sin servicio');};
after(()=>{global.fetch=original;a.equal(requests,0);});
function file(bytes){return {name:'precios.pdf',size:bytes.length,arrayBuffer:async()=>new Uint8Array(bytes).buffer};}
test('PDF local original y renombrado, sin convertir montos ni escribir',async()=>{
 const bytes=pdf(['P1 - Precio unitario 12 ARS','P2 Unit price USD 3,25','P30 Precio unitario 40 ARS']);
 const items=[{code:'P2'},{code:'P1'},{code:'P3'}],before=structuredClone(items),input=file(bytes);
 const result=await analyze(input,items);
 a.deepEqual(result.results.map(r=>[r.id,r.currency,r.unit,r.quantity]),[[1,'ARS',12,null],[0,'USD',3.25,null]]);
 a.equal(result.document.id,crypto.createHash('sha256').update(bytes).digest('hex'));
 a.equal((await analyze({...input,name:'copia.pdf'},items)).document.id,result.document.id);
 a.deepEqual(items,before);
});
for(const line of ['P1 total 12 ARS','P1 Precio unitario 1.000 ARS','P1 Precio unitario 0 USD','P1 Precio unitario 500','P1 Precio unitario ARS 12 USD','P10 Precio unitario 12 USD','P1 Precio unitario 12 USD descuento 10%','']){
 test('sin inferir '+line,async()=>a.deepEqual((await analyze(file(pdf([line])),[{code:'P1'}])).results,[]));
}
test('código repetido en catálogo o en documento exige revisión',async()=>{
 const row='P1 Precio unitario 500 ARS',item={code:'P1'};
 a.deepEqual((await analyze(file(pdf([row,row])),[item])).results,[]);
 a.deepEqual((await analyze(file(pdf([row])),[item,item])).results,[]);
});
test('cancelación y formato dañado sin envío externo',async()=>{
 const ctrl=new AbortController();ctrl.abort();
 await a.rejects(analyze(file(pdf()),[{code:'P1'}],{signal:ctrl.signal}),{name:'AbortError'});
 await a.rejects(analyze(file(Buffer.from('%PDF-1.4 invalid')),[]),/localmente/);
 await a.rejects(analyze(file(Buffer.from([255,216,255,4])),[]),/válido/);
});test('imagen con tipo PDF discordante nunca sale al servicio',async()=>{
 await a.rejects(analyze({...file(Buffer.from([255,216,255,4])),name:'f.jpg',type:'application/pdf'},[{code:'P1'}]),/válido/);
});
