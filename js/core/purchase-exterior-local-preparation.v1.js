(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory();else root.SVPurchaseExteriorLocalPreparation=factory();})(globalThis,function(){
 'use strict';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const fail=(message,code='SV_PURCHASE_LOCAL_NOT_READY')=>Object.assign(Error(message),{code});
 function create({preparation,cancellation,digest,readFresh,capture,current,prepareInputs,orderCoverage}){
  if([preparation?.plan,cancellation?.plan,digest,readFresh,capture,current].some(fn=>typeof fn!=='function'))throw TypeError('Faltan componentes locales de Compras.');
  let busy=false;
  async function run(fn){if(busy)throw fail('Ya se está verificando esta preparación.');busy=true;try{const actor=capture();const check=()=>{if(!current(actor))throw fail('La sesión cambió.','SV_PURCHASE_SESSION');};check();const read=async path=>{check();const row=await readFresh(path);check();return structuredClone(row);};return await fn({actor,check,read});}finally{busy=false;}}
  async function prepare({saleKey}){if(!key(saleKey))throw fail('Venta inválida.');return run(async({actor,check,read})=>{
   if(typeof prepareInputs!=='function')throw fail('Falta verificar productos y numeración de la preparación.');
   const sale=await read('sisventas/ventas/'+saleKey);if(!sale||sale.listaMaterialesId)throw fail('La venta ya tiene una preparación o requiere revisión.');
   const input=await prepareInputs({saleKey,sale:structuredClone(sale),actor});check();
   const listKey='venta_'+saleKey;if(await read('sisventas/listas_materiales/'+listKey)!==null)throw fail('La preparación ya existe.');
   const plan=preparation.plan({saleKey,sale,listKey,items:input.items,context:input.context});check();
   return Object.freeze({plan,conditions:[{path:'sisventas/ventas/'+saleKey,expectedHash:await digest(sale)},{path:'sisventas/listas_materiales/'+listKey,expectedValue:null}],readyToCommit:false,missing:['atomic-projections','rules-coupled-commit','confirmed-readback']});
  });}
  async function cancel({listKey,operationId,at}){if(!key(listKey)||!key(operationId)||!Number.isSafeInteger(at)||at<=0)throw fail('Preparación inválida.');return run(async({actor,check,read})=>{
   if(typeof orderCoverage!=='function')throw fail('Falta verificar todas las órdenes vinculadas.');
   const list=await read('sisventas/listas_materiales/'+listKey),children={},childHashes={};
   const sources=list?.origen==='conjunta'?list.sources:[];if(!Array.isArray(sources)||sources.length>20)throw fail('Fuentes inválidas.');
   const keys=[listKey];for(const source of sources){if(!key(source?.listId)||keys.includes(source.listId)&&source.listId!==listKey)throw fail('Fuente inválida.');if(source.listId!==listKey){keys.push(source.listId);children[source.listId]=await read('sisventas/listas_materiales/'+source.listId);childHashes[source.listId]=await digest(children[source.listId]);}}
   const coverage=await orderCoverage({listKeys:[...keys],actor});check();if(coverage?.complete!==true||JSON.stringify([...(coverage.listKeys||[])].sort())!==JSON.stringify([...keys].sort())||!coverage.orders)throw fail('La cobertura de órdenes está incompleta.');
   const plan=cancellation.plan({listKey,list,expectedHash:await digest(list),children,childHashes,orders:coverage.orders,operationId,actor:actor.uid,at});check();
   return Object.freeze({plan,readyToCommit:false,missing:['atomic-projections','rules-coupled-commit','confirmed-readback']});
  });}
  return Object.freeze({prepare,cancel});
 }
 return Object.freeze({create});
});
