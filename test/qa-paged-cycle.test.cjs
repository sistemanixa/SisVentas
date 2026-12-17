'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const fixture=fs.readFileSync(require.resolve('./v4-budget-sale-controller-roundtrip.test.cjs'),'utf8');
const {screen,convert,back}=Function('require',fixture.slice(0,fixture.indexOf('for(const estado of'))+';return {screen,convert,back};')(require);
test('Cobranzas paginadas puede cobrar una venta convertida sin inventar identificadores',async()=>{
 const x=await screen('visto'),{f,k,sp}=x;
 const sale=await convert(x);
 const row=require('../cotizador/commercial-pages-model').saleRow(k.sale,sale,[]);
 const src=fs.readFileSync(require.resolve('./payment-entry-idempotency.test.cjs'),'utf8');
 const form=Function('require',src.slice(0,src.indexOf('for(const kind of'))+';return fixture("cobranzas");')(require);
 const {c}=form;
 const box=c.document.getElementById('cob-drop');
 let button;
 Object.assign(box,{style:{},appendChild:b=>button=b});
 Object.assign(c,{_hide(){},_setMontoInput(){},SVCommercialPagesHost:{activeRoute:()=>true}});
 c.document.createElement=()=>({style:{}});
 require('./helpers/app-functions.cjs').load(c,['selVentaCob','_svResolverVentaRegistro']);
 const host=fs.readFileSync(require.resolve('../js/modules/commercial-pages-host.v1.js'),'utf8');
 const source=host.match(/^async function searchCollection\(text\).*$/m)[0];
 const search=Function('root','document','reader','projectionAvailable','money','let searchEpoch=0;'+source+';return searchCollection;')(c,c.document,{page:async()=>({rows:[row]})},()=>true,String);
 await search(sale.id);
 button.onmousedown({preventDefault(){}});
 a.equal(c._svPagedCollectionSelected.fbKey,k.sale);
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const payments=require('../cotizador/payment-commands').createPaymentCommands({authorize:f.gateway.authorize,db,store:f.store,guard:f.guard,enabled:true});
 let request,error;
 c.registrarCobrosCanonicos=async opciones=>{
  request=structuredClone(opciones);
  try{return await payments.execute(f.actor,{id:'fixture-command-one',kind:'registrar',opciones:request})}catch(e){error=e;throw e}
 };
 const before=structuredClone(f.state.sisventas);
 await form.start();
 a.ok(request,form.notices.join(' '));
 const s=request.solicitudes[0];
 a.equal(s.ventaId,sale.id);
 if(error){
  a.deepEqual(f.state.sisventas,before);
  a.fail(JSON.stringify({code:error.code,row:Object.keys(row).filter(k=>['conversionId','presupuestoFbKey'].includes(k)),sent:Object.keys(s)}));
 }
 a.equal(f.get(sp).totalPagado,40);
});
