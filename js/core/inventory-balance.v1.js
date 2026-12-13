(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1'):root.SVCommercialMoney);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVInventoryBalance=api;})(globalThis,function(Money){
 'use strict';
 const legacy=['reservado','consumido','asignaciones','rendicionesOT'];
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const quantity=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 const view=(status,reason,values={})=>Object.freeze({status,reason,known:status==='known',general:null,enCompra:null,stockFlowRevision:null,...values});
 function productKey(product){if(typeof product==='string')return key(product)?product:null;const ids=['fbKey','productKey'].filter(k=>product?.[k]!=null).map(k=>product[k]);return ids.length&&ids.every(id=>key(id)&&id===ids[0])?ids[0]:null;}
 function inspect({productKey:id,record,phase='pending',complete=false}){
  if(!key(id))return view('review','product-identity');
  if(phase==='denied')return view('denied','source-denied');
  if(phase==='error')return view('error','source-error');
  if(phase==='pending'||phase==='idle')return view('pending','source-pending');
  if(phase!=='ready')return view('review','source-state');
  if(record===undefined)return view('pending','record-not-loaded');
  if(record===null)return view(complete?'absent':'pending',complete?'record-absent':'partial-source');
  if(typeof record!=='object'||Array.isArray(record)||record.invalid===true||record.fbKey!=null&&record.fbKey!==id||record.productKey!=null&&record.productKey!==id)return view('review','record-identity');
  if(legacy.some(field=>Object.hasOwn(record,field)))return view('review','legacy-stock');
  if(!quantity(record.general)||!Number.isSafeInteger(record.stockFlowRevision)||record.stockFlowRevision<0)return view('review','physical-balance');
  if(record.enCompra!=null&&!quantity(record.enCompra))return view('review','ordered-quantity');
  return view('known',null,{general:record.general,enCompra:record.enCompra??null,stockFlowRevision:record.stockFlowRevision});
 }
 function create({capture,current,allowed,getSnapshot}){
  if([capture,current,allowed,getSnapshot].some(fn=>typeof fn!=='function'))throw TypeError('Faltan el contexto y la fuente de inventario.');
  const context=capture();let retired=false;
  function live(){try{if(!retired&&current(context))return true;}catch(_){}retired=true;return false;}
  function snapshot(){if(!live())return {phase:'stale'};if(allowed(context)!==true)return {phase:'denied'};let source;try{source=getSnapshot(context);}catch{return {phase:'error'};}if(!live())return {phase:'stale'};if(allowed(context)!==true)return {phase:'denied'};return source||{phase:'pending'};}
  function readFrom(source,product){const id=productKey(product);if(!id)return view('review','product-identity');if(source.phase==='stale')return view('stale','retired-context');const records=source.records;const record=records&&Object.hasOwn(records,id)?records[id]:null;return inspect({productKey:id,record,phase:source.phase,complete:source.complete===true});}
  function read(product){return readFrom(snapshot(),product);}
  function readMany(products){if(!Array.isArray(products))throw TypeError('Falta la lista de productos.');const source=snapshot();return Object.freeze(products.map(p=>readFrom(source,p)));}
  function total(products){if(!Money?.quantitySum)throw TypeError('Falta aritmética de cantidades.');const source=snapshot(),ids=[...new Set(products.map(productKey))];if(ids.includes(null))return Object.freeze({complete:false,general:null,reason:'product-identity'});const values=ids.map(id=>readFrom(source,id));if(values.some(v=>!v.known))return Object.freeze({complete:false,general:null,reason:'incomplete-stock'});try{return Object.freeze({complete:true,general:Money.quantitySum(values.map(v=>v.general)),reason:null});}catch{return Object.freeze({complete:false,general:null,reason:'quantity-review'});}}
  return Object.freeze({read,readMany,total,retire(){retired=true;}});
 }
 function limitInput(input,whole=false){
  const valid=whole?/^\d*$/:/^\d*(?:[,.]\d{0,2})?$/;
  let last=input.value;
  input.addEventListener('beforeinput',event=>{
   last=input.value;
   if(event.data==null||event.isComposing||!event.inputType?.startsWith('insert'))return;
   const value=input.value.slice(0,input.selectionStart)+event.data+input.value.slice(input.selectionEnd);
   if(!valid.test(value)&&event.inputType==='insertText')event.preventDefault();
  });
  input.addEventListener('input',()=>{
   const value=input.value;
   if(valid.test(value)){last=value;return;}
   const match=!whole&&/^(\d*[,.]\d{2})\d+$/.exec(value);
   input.value=match?match[1]:last;
   last=input.value;
  });
 }
 return Object.freeze({create,inspect,productKey,limitInput});
});
