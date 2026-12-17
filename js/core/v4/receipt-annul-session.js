(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVReceiptAnnulSessionV4=api;})(typeof globalThis==='object'?globalThis:this,function(root){
'use strict';
const locks=new WeakMap(),copy=v=>structuredClone(v);
const key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const error=(code,committed=false)=>Object.assign(Error(committed?'La anulación está confirmada; falta limpiar el pendiente local.':'No se confirmó la anulación. Revisá el mismo intento antes de repetir.'),{code,...(committed?{committed:true}:{})});
function canonical(v){if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);if(typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v)))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';throw error('SV_OC_ANNUL_INPUT');}
function create({databaseId,cutId,capture,current,storage,operationId,sendIntent,readFresh,digestText,now=Date.now}={}){
 if(!key(databaseId)||!key(cutId)||[capture,current,operationId,sendIntent,readFresh,now].some(f=>typeof f!=='function')||!storage||['getItem','setItem','removeItem'].some(k=>typeof storage[k]!=='function'))throw TypeError('Faltan base, sesión, almacenamiento o puertos de anulación.');
 const digest=digestText||async function(text){if(!root.crypto?.subtle)throw error('SV_OC_ANNUL_DIGEST');const b=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');};
 const busy=locks.get(storage)||new Set();locks.set(storage,busy);
 function actor(){const a=capture();check(a);return a;}
 function check(a){if(!a||!key(a.uid)||a.viewing||current(a)!==true)throw error('SV_OC_ANNUL_SESSION');}
 function slot(a,order){return 'sv.oc.annul.v1:'+databaseId+':'+a.uid+':'+order;}
 function valid(v,a,order){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===9&&v.schema===1&&v.databaseId===databaseId&&v.uid===a.uid&&v.orderKey===order&&key(v.cutId)&&key(v.operationId)&&hash(v.expectedHash)&&hash(v.declarationHash)&&Number.isSafeInteger(v.createdAt)&&v.createdAt>0;}
 function load(a,order){let raw;try{raw=storage.getItem(slot(a,order));}catch{throw error('SV_OC_ANNUL_STORAGE');}if(raw===null)return null;let v;try{v=JSON.parse(raw);}catch{throw error('SV_OC_ANNUL_STORAGE');}if(!valid(v,a,order))throw error('SV_OC_ANNUL_STORAGE');if(v.cutId!==cutId)throw error('SV_OC_ANNUL_SCOPE');return v;}
 function remember(a,order,v){try{const raw=JSON.stringify(v);storage.setItem(slot(a,order),raw);if(storage.getItem(slot(a,order))!==raw)throw Error();}catch{throw error('SV_OC_ANNUL_STORAGE');}}
 function clear(a,order,pending,committed=true){try{const actual=load(a,order);if(!actual||canonical(actual)!==canonical(pending))throw Error();storage.removeItem(slot(a,order));if(storage.getItem(slot(a,order))!==null)throw Error();}catch{throw error('SV_OC_ANNUL_CLEANUP_REQUIRED',committed);}}
 async function read(a,path){check(a);const v=await readFresh(path);check(a);if(v===undefined)throw error('SV_OC_ANNUL_UNCONFIRMED');return v;}
 async function fence(a){const m=await read(a,'sisventas/config/stockFlow');if(m?.schema!==1||m.ready!==true||m.cutId!==cutId)throw error('SV_OC_ANNUL_SCOPE');}
 async function fingerprint(a,v){const h=await digest(canonical(v));check(a);if(!hash(h))throw error('SV_OC_ANNUL_DIGEST');return h;}
 async function submit({orderKey,expectedHash,declaration}={}){
  if(!key(orderKey)||!hash(expectedHash)||!declaration||typeof declaration!=='object'||Array.isArray(declaration))throw error('SV_OC_ANNUL_INPUT');
  const a=actor(),id=slot(a,orderKey);if(busy.has(id))throw error('SV_OC_ANNUL_UNCONFIRMED');busy.add(id);
  try{
   if(load(a,orderKey))throw error('SV_OC_ANNUL_UNCONFIRMED');
   const d=copy(declaration),declarationHash=await fingerprint(a,d);await fence(a);
   const op=operationId(),createdAt=now();if(!key(op)||!Number.isSafeInteger(createdAt)||createdAt<=0)throw error('SV_OC_ANNUL_INPUT');
   const pending={schema:1,databaseId,uid:a.uid,cutId,orderKey,operationId:op,expectedHash,declarationHash,createdAt};
   check(a);remember(a,orderKey,pending);check(a);
   let ack;try{ack=await sendIntent({orderKey,operationId:op,expectedHash,declaration:d});}catch(cause){check(a);if(cause?.code==='SV_OC_RECEIPT_CONFLICT'){clear(a,orderKey,pending,false);throw cause;}throw Object.assign(error('SV_OC_ANNUL_UNCONFIRMED'),{operationId:op,cause});}
   check(a);if(ack?.operationId!==op||!['committed','replay'].includes(ack.status))throw error('SV_OC_ANNUL_UNCONFIRMED');
   clear(a,orderKey,pending);return{status:'committed',operationId:op,orderKey,recovered:ack.status==='replay'};
  }finally{busy.delete(id);}
 }
 async function originsMatch(a,order,pending){
  const ids=order.anulacionRecepcion.declaration.receiptIds,events=order.recepciones;
  if(!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length||
     !Array.isArray(events)||events.length!==ids.length)return false;
  for(const [position,operationId] of ids.entries()){
   const event=events[position];
   if(!key(operationId)||operationId===pending.operationId||event?.id!==operationId||
      !key(event.usuario)||!Number.isSafeInteger(event.ts)||event.ts<=0||
      !Array.isArray(event.items)||!event.items.length||event.items.length>100)return false;
   const products=[],seen=new Set();
   for(const line of event.items){
    const i=line?.index,sku=order.items[i]?.productoKey;
    if(!Number.isSafeInteger(i)||i<0||seen.has(i)||!key(sku)||!Number.isFinite(line.cantidad)||
       line.cantidad<=0||!Number.isFinite(line.costoUnitarioReal)||line.costoUnitarioReal<0)return false;
    seen.add(i);products.push([i,sku]);
   }
   let origin;
   try{origin=await read(a,'sv_purchase_receipt_origins/v1/'+operationId);}
   catch{check(a);return false;}
   if(!origin||origin.reversedBy!==pending.operationId)return false;
   // Same JSON tuple as purchase-receipt-identity-v4. The receiver can differ from the annuller.
   const orderKey=pending.orderKey,eventHash=await fingerprint(a,event);
   const bindingHash=await fingerprint(a,['joint-receipt-v1',orderKey,operationId,event.usuario,eventHash,products]);
   const expected={schema:1,operationId,orderKey,actorUid:event.usuario,stamp:event.ts,eventHash,bindingHash,reversedBy:pending.operationId};
   if(canonical(origin)!==canonical(expected))return false;
  }
  return true;
 }
 async function resolve(orderKey){
  if(!key(orderKey))throw error('SV_OC_ANNUL_INPUT');const a=actor(),id=slot(a,orderKey);
  if(busy.has(id))throw error('SV_OC_ANNUL_UNCONFIRMED');busy.add(id);
  try{
   const p=load(a,orderKey);if(!p)return{status:'none',orderKey};await fence(a);
   const o=await read(a,'sisventas/ordenes/'+orderKey),terminal=o?.anulacionRecepcion;
   const unknown=()=>({status:'unknown',orderKey,operationId:p.operationId});
   if(o?.anulada!==true||terminal?.schema!==1||terminal.sourceKey!==p.operationId||
      terminal.kind!==terminal.declaration?.kind||!Array.isArray(terminal.receiptIds)||
      canonical(terminal.receiptIds)!==canonical(terminal.declaration?.receiptIds??null))return unknown();
   if(o.estado!=='cancelada'||terminal?.operationId!==p.operationId||terminal.actor!==a.uid||terminal.cutId!==cutId||terminal.beforeHash!==p.expectedHash||terminal.evidenceOrigin!=='authorized-responsible-declaration'||!Number.isSafeInteger(terminal.stamp)||terminal.stamp<=0||!terminal.declaration||!Array.isArray(terminal.products)||!terminal.products.length||terminal.products.length>100||!terminal.products.every(key)||new Set(terminal.products).size!==terminal.products.length)return unknown();
   if(!Array.isArray(o.items)||!o.items.length||o.items.length>100)return unknown();const expected=new Set();
   for(const row of o.items){const ordered=row?.cantidadOrdenada??row?.cantidad,received=row?.cantidadRecibida??0;if(!key(row?.productoKey)||typeof ordered!=='number'||!Number.isFinite(ordered)||typeof received!=='number'||!Number.isFinite(received)||received<0||received>ordered)return unknown();if(ordered>0)expected.add(row.productoKey);}
   if(expected.size!==terminal.products.length||terminal.products.some(p=>!expected.has(p)))return unknown();
   if(await fingerprint(a,terminal.declaration)!==p.declarationHash)return unknown();
   for(const product of terminal.products){const stock=await read(a,'sisventas/inventario_operativo/'+product);if(stock?.operaciones?.[p.operationId]!==terminal.stamp)return unknown();}
   if(!await originsMatch(a,o,p))return unknown();
   await fence(a);check(a);clear(a,orderKey,p);return{status:'committed',operationId:p.operationId,orderKey,recovered:true};
  }finally{busy.delete(id);}
 }
 return Object.freeze({submit,resolve});
}
return Object.freeze({create});
});
