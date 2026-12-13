'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const Bridge=require('../cloud-functions/emitir-factura/labor-bridge.cjs');
function setup(){
 const file=require.resolve('./fiscal-labor-bridge.test.cjs'),text=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),end=text.indexOf("\ntest('Fiscal preflight");if(end<0)throw Error('Missing explicit fiscal fixture boundary');
 // Expose only the existing synthetic handler ports, preserving its genuine setup.
 const prefix=text.slice(0,end).replace('return {...f,db,bridge,send,logs,','return {...f,handlerContext:context,db,bridge,send,logs,');
 const definitions=vm.runInNewContext(prefix+';({fixture,request});',{require:createRequire(file),structuredClone,console});
 const f=definitions.fixture();
 function recreate(){
  const bridge=Bridge.createFiscalLaborBridge({db:f.db,guard:f.guard,now:()=>1792497600000,uuid:()=>'new-process-fixture'}),previous=f.handlerContext.require;
  const context={...f.handlerContext,exports:{},require:name=>name==='./labor-bridge.cjs'?{runtime:()=>bridge}:previous(name)};
  vm.runInNewContext(fs.readFileSync(require.resolve('../cloud-functions/emitir-factura/index.js'),'utf8'),context);
  return async(body=definitions.request())=>{
   const response={code:0,body:null,set(){},status(code){this.code=code;return this;},json(value){this.body=structuredClone(value);return this;},send(){return this;}};
   await context.exports.emitirFactura({method:'POST',body:structuredClone(body),get:name=>name==='Authorization'?'Bearer fixture-token':name==='Origin'?'https://ventas.sistemanixa.com':''},response);return response;
  };
 }
 return {f,recreate,request:definitions.request};
}
test('V4-29 CAE autorizado y ACK HTTP perdido: proceso nuevo recupera número/PDF y vincula una vez',async()=>{
 const {f,recreate}=setup(),sale=f.state.sisventas.ventas.v;Object.assign(sale,{pagos:{p:{monto:20.15}},comisionTotal:8.27,costoTotal:7.13});
 const before=structuredClone(sale),stockBefore=structuredClone(f.state.sisventas.inventario_operativo??null);
 f.setRejectPatch(patch=>{if(Object.keys(patch).some(p=>p.startsWith('sisventas/ventas/')))throw Error('Synthetic temporary attachment failure');});
 const lost=await f.send();assert.equal(lost.code,200);assert.equal(lost.body.persistenciaPendiente,true);assert.equal(lost.body.vinculacionDisponible,true);assert.equal(f.providerCalls,1);
 // Drop this completed HTTP response; recovery receives no RAM receipt from the old handler.
 const operationId=Object.keys(f.get('sv_fiscal_emissions'))[0],durable=structuredClone(f.get('sv_fiscal_emissions/'+operationId));
 const send=recreate();f.setRejectPatch(null);const recovered=await send();
 assert.equal(recovered.code,200);assert.equal(recovered.body.persistenciaPendiente,false);assert.equal(recovered.body.emisionOperacionId,operationId);
 for(const key of ['cae','numero','punto_venta','pdf_url','comprobante_pdf_url'])assert.equal(recovered.body[key],durable.resultado[key],key);
 assert.ok(recovered.body.numero);assert.ok(recovered.body.pdf_url);assert.equal(f.providerCalls,1);
 const record=f.get('sisventas/ventas/v');assert.equal(record.factura.numero,durable.resultado.numero);assert.equal(record.factura.pdf_url,durable.resultado.pdf_url);
 for(const key of ['pagos','comisionTotal','costoTotal','items','total'])assert.deepEqual(record[key],before[key],key);
 assert.deepEqual(f.state.sisventas.inventario_operativo??null,stockBefore);assert.equal(Object.keys(record.emisionesFiscales).length,1);
 const snapshot=structuredClone(record);await send();assert.equal(f.providerCalls,1);assert.deepEqual(f.get('sisventas/ventas/v'),snapshot);assert.equal(Object.keys(f.get('sv_fiscal_emissions')).length,1);
});
test('V4-29 respuesta del proveedor desconocida sobrevive proceso nuevo y bloquea reemisión automática',async()=>{
 const {f,recreate,request}=setup(),before=structuredClone(f.state.sisventas);f.setProvider(()=>{throw Error('Synthetic uncertain provider response');});
 assert.equal((await f.send()).code,409);const send=recreate();assert.equal((await send()).code,409);
 const changed=request();changed.venta.items[0].desc='Otra descripción ficticia';assert.equal((await send(changed)).code,409);
 assert.equal(f.providerCalls,1);assert.equal(Object.keys(f.get('sv_fiscal_emissions')).length,1);assert.deepEqual(f.state.sisventas,before);
});
