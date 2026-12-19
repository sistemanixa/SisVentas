'use strict';
const a=require('node:assert/strict');
const H=require('./f8-operator.cjs'),{purchase}=require('./f8-linked-purchase.cjs');
const F=require('../../cotizador/sale-financial-dependencies-model'),History=require('../../cotizador/sale-payment-history-projection');
module.exports=async function seed(t,paid,sessionId){
 let initial;
 const stop=Error('seed only'),connect=H.connect;
 t.mock.method(H,'connect',async(b,...args)=>{
  await connect(b,...args);
  initial=F.normalizeRtdb(b.state);
  throw stop;
 });
 try{await a.rejects(purchase(t,2,paid,{shared:true}),e=>e===stop);}finally{H.connect.mock.restore();}
 initial.sv_operational_read_config.generation='fixture-op';
 initial.sv_record_list_config.generation='fixture-ot';
 Object.assign(initial.sv_purchase_protocol.config,{schema:2,paymentHistorySession:sessionId});
 const snapshot=History.prepare({sales:initial.sisventas.ventas,payments:initial.sisventas.pagos,index:initial.sv_labor_indexes.paymentRefs_v1});
 require('./labor-ui-flow.cjs').apply(initial,snapshot);
 return initial;
};
