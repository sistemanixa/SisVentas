'use strict';
const crypto=require('node:crypto'),M=require('./product-picker-search-model'),Auth=require('./product-picker-authority'),Facts=require('./product-picker-facts'),Identity=require('./product-picker-identity');
const fail=(code,message,statusCode=409)=>Object.assign(Error(message),{code,statusCode});
const {compareKeys}=require('./commercial-models/firebase-key-order.v1');
const MAX_CANDIDATES=50,MAX_PAGE_BYTES=256*1024;
const PUBLIC_ROOT='sv_product_picker_public_search/v1';
function create({read,readAsUser,queryIndex,queryProductsAsUser,verifyActor,quoteProduct,cursorKey,now=Date.now,metrics=()=>{}}={}){
 if([read,readAsUser,queryIndex,verifyActor].some(f=>typeof f!=='function')||!Buffer.isBuffer(cursorKey)||cursorKey.length<32)throw TypeError('Faltan puertos autorizados del selector.');
 function token(last,bind,offset=0,roster=''){const p=Buffer.from(JSON.stringify([last,Math.floor(now()/1000)+300,offset,roster])).toString('base64url'),mac=crypto.createHmac('sha256',cursorKey).update(p+'|'+bind).digest().subarray(0,16).toString('base64url'),out=p+'.'+mac;if(out.length>256)throw fail('SV_PRODUCT_PICKER_CURSOR','El cursor supera el límite.');return out;}
 function decode(cursor,bind){if(cursor==null)return null;if(typeof cursor!=='string'||cursor.length>256||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]{22}$/.test(cursor))throw fail('SV_PRODUCT_PICKER_CURSOR','Volvé a iniciar la búsqueda.');const [p,mac]=cursor.split('.'),expected=crypto.createHmac('sha256',cursorKey).update(p+'|'+bind).digest().subarray(0,16);if(!crypto.timingSafeEqual(Buffer.from(mac,'base64url'),expected))throw fail('SV_PRODUCT_PICKER_CURSOR','El cursor pertenece a otra búsqueda.');const v=JSON.parse(Buffer.from(p,'base64url'));if(!Array.isArray(v)||v.length!==4||!M.key(v[0])||!Number.isSafeInteger(v[1])||v[1]<=Math.floor(now()/1000)||v[1]>Math.floor(now()/1000)+300||!Number.isSafeInteger(v[2])||v[2]<0||v[2]>32||typeof v[3]!=='string'||(v[2]===0?v[3]!=='':!/^[a-f0-9]{16}$/.test(v[3])))throw fail('SV_PRODUCT_PICKER_CURSOR','La búsqueda venció.');return{last:v[0],offset:v[2],roster:v[3]};}
 async function begin(actor,consumer,options){return Auth.capture({actor,consumer,options,read,verifyActor});}
 async function current(actor,scope){const after=await begin(actor,scope.consumer,scope.options);if(M.digest(after)!==M.digest(scope))throw Auth.fail();}
 function eligible(row,scope){return row?.active===true&&(!scope.options.kind||row.survey?.[scope.options.kind]===true)&&(!Auth.CONSUMERS[scope.consumer].physical&&scope.consumer!=='relevamientos'||row.labor===false)&&(scope.options.itemType==null||scope.options.itemType==='all'||scope.options.itemType===(row.labor?'labor':'product'));}
 async function search(actor,body){if(!M.plain(body)||Object.keys(body).some(k=>!['consumer','context','query','cursor','limit'].includes(k))||!Number.isInteger(body.limit)||body.limit<1||body.limit>50)throw fail('SV_PRODUCT_PICKER_INPUT','Búsqueda inválida.',400);
 const scope=await begin(actor,body.consumer,body.context),lane=Auth.CONSUMERS[scope.consumer].distributor?PUBLIC_ROOT:M.ROOT,target=scope.options.productKey??null;
 if(target&&(typeof body.query!=='string'||body.query.length>160||/[\u0000-\u001f\u007f]/.test(body.query)))throw fail('SV_PRODUCT_PICKER_INPUT','Búsqueda inválida.',400);
 const q=target?{terms:M.normalize(body.query).split(' ').filter(t=>t&&!/^(de|del|la|las|el|los|con|y|para|un|una)$/.test(t)),gram:null}:M.query(body.query),limit=q.terms.length||target?body.limit:Math.min(body.limit,25),config=await read(lane+'/config');
 if(config?.schema!==1||config.ready!==true||!M.key(config.generation)||config.modelHash!==M.digest({schema:1,fields:M.FIELDS,normalization:lane===PUBLIC_ROOT?'v16-distributor-public-substring-stopwords-ngram3':'v16-all-substring-stopwords-ngram3'}))throw fail('SV_PRODUCT_PICKER_NOT_READY','La búsqueda remota todavía no está lista.',503);
 const bind=M.digest([scope,body.query,lane,config.generation]),decoded=decode(body.cursor,bind),last=decoded?.last??null,path=q.gram?lane+'/grams/'+q.gram:lane+'/rows';
 if(decoded?.offset&&!Auth.CONSUMERS[scope.consumer].exterior)throw fail('SV_PRODUCT_PICKER_CURSOR','El cursor no corresponde al consumidor.');
 if(target&&last&&last!==target)throw fail('SV_PRODUCT_PICKER_CURSOR','El cursor apunta a otro producto.');
 const queryLimit=target?0:MAX_CANDIDATES+1+(last?1:0),targetOriginal=target?await readAsUser('sisventas/productos/'+target,actor):null,block=target?{[target]:M.project(target,targetOriginal)}:await queryIndex(path,{orderBy:'$key',limitToFirst:queryLimit,...(last?{startAt:last}:{})});
 if(block!==null&&!M.plain(block)||Buffer.byteLength(M.canonical(block))>MAX_PAGE_BYTES)throw fail('SV_PRODUCT_PICKER_LIMIT','La respuesta del índice excede su límite.',503);
 if(!target&&Object.keys(block||{}).length>queryLimit)throw fail('SV_PRODUCT_PICKER_LIMIT','El servidor devolvió demasiados candidatos.',503);
 const pairs=Object.entries(block||{}).sort(([a],[b])=>compareKeys(a,b)).filter(([k])=>!last||compareKeys(k,last)>0||decoded?.offset&&k===last).slice(0,MAX_CANDIDATES+1);
 const candidates=pairs.slice(0,MAX_CANDIDATES),items=[],fetched=new Map(),masters=new Map();let scanned=0,lastScanned=last,offerContinuation=null,offerProductReads=target?1:0,masterBytes=0;
 async function captureMasters(choices){const ids=[...new Set(choices.map(c=>c.providerKey))].filter(k=>!masters.has(k));if(ids.length+masters.size>64)return false;let position=0;await Promise.all(Array.from({length:Math.min(6,ids.length)},async()=>{while(position<ids.length){const id=ids[position++],value=await read('sisventas/proveedores/'+id);masterBytes+=Buffer.byteLength(M.canonical(value));if(masterBytes>MAX_PAGE_BYTES)throw fail('SV_PRODUCT_PICKER_REVIEW','Los proveedores exceden el límite de respuesta.');masters.set(id,value);}}));return true;}
 // Leer primero una página. Si el filtro descarta filas, completar con el mismo tope global.
 let position=0,bytes=0;
 async function fetchThrough(end){
  await Promise.all(Array.from({length:Math.min(6,end-position)},async()=>{while(position<end){const [k,v]=candidates[position++];if(!M.key(k)||v!==true)throw fail('SV_PRODUCT_PICKER_INDEX','El índice requiere revisión.',503);const r=await read(lane+'/rows/'+k);bytes+=Buffer.byteLength(M.canonical(r));if(bytes>MAX_PAGE_BYTES)throw fail('SV_PRODUCT_PICKER_LIMIT','Los candidatos exceden el límite de bytes.',503);fetched.set(k,r);}}));}
 if(q.gram){
  for(const [key,entry] of candidates)if(!M.key(key)||entry!==true)throw fail('SV_PRODUCT_PICKER_INDEX','El índice requiere revisión.',503);
  bytes=Buffer.byteLength(M.canonical(block));await fetchThrough(Math.min(limit,candidates.length));}
 for(const [k,indexValue]of candidates){
 const previous=lastScanned;
 if(q.gram&&scanned===position)await fetchThrough(candidates.length);
 if(!M.key(k)||q.gram&&indexValue!==true)throw fail('SV_PRODUCT_PICKER_INDEX','El índice requiere revisión.',503);scanned++;lastScanned=k;
 const row=q.gram?fetched.get(k):indexValue;if(row==null)continue;if(row.productKey!==k||row.schema!==1)throw fail('SV_PRODUCT_PICKER_INDEX','Identidad de índice inválida.',503);
 const searchable=scope.identityOnly?{...row,fields:{...row.fields,principales:M.normalize(row.code+' '+row.name),codigo:M.normalize(row.code),nombre:M.normalize(row.name)}}:row;
 if(!eligible(row,scope)||!M.matches(searchable,q,scope.options))continue;
 if(Auth.CONSUMERS[scope.consumer].manual||Auth.CONSUMERS[scope.consumer].exterior){const product=target?targetOriginal:await readAsUser('sisventas/productos/'+k,actor);if(!target)offerProductReads++;if(!M.active(product))continue;let choices=Facts.offers(product).filter(x=>x.providerKey&&x.offer.disponibilidadProveedor!=='sin_stock'&&(!Auth.CONSUMERS[scope.consumer].manual||x.providerKey===scope.options.providerKey)&&(!scope.options.providerKey||x.providerKey===scope.options.providerKey));if(!await captureMasters(choices)){
  // Never consume a partial product. The signed cursor resumes before it.
  if(!previous||previous===k)throw fail('SV_PRODUCT_PICKER_REVIEW','No se pudieron validar las ofertas del producto.');
  scanned--;lastScanned=previous;break;
 }
 choices=choices.filter(x=>{const master=masters.get(x.providerKey);return master&&master.activo!==false&&(!scope.options.method||Facts.method(x.offer,master)===scope.options.method);});
 if(Auth.CONSUMERS[scope.consumer].manual){if(choices.length!==1)continue;items.push({productKey:k,code:row.code,name:row.name,unit:row.unit});}
 else{const roster=M.digest(choices.map(x=>x.offerKey)).slice(0,16),start=k===last?decoded.offset:0;if(start&&(decoded.roster!==roster||start>=choices.length))throw fail('SV_PRODUCT_PICKER_CHANGED','Las ofertas cambiaron; volvé a buscar.');for(let i=start;i<choices.length;i++){const choice=choices[i],master=masters.get(choice.providerKey),providerName=String(master.nombre||'');if(!providerName||providerName.length>160)throw fail('SV_PRODUCT_PICKER_REVIEW','El proveedor requiere revisión.');const name=row.name+' · '+providerName+' · '+(Facts.method(choice.offer,master)==='exterior'?'Exterior':'Local');if(name.length>512)throw fail('SV_PRODUCT_PICKER_REVIEW','El nombre de oferta excede el límite.');items.push({productKey:k,offerKey:choice.offerKey,code:row.code,name,unit:row.unit});if(items.length===limit){if(i+1<choices.length)offerContinuation={last:k,offset:i+1,roster};break;}}}
 if(items.length===limit)break;continue;}
 items.push({productKey:k,code:row.code,name:row.name,unit:row.unit});if(items.length===limit)break;
 }
 await current(actor,scope);if(M.digest(await read(lane+'/config'))!==M.digest(config))throw fail('SV_PRODUCT_PICKER_CHANGED','La búsqueda cambió; volvé a abrirla.');
 const hasMore=!!offerContinuation||scanned<candidates.length||pairs.length>MAX_CANDIDATES;metrics({operation:'search',candidates:scanned,items:items.length,indexQueryLimit:queryLimit,indexRowsRead:fetched.size,offerProductReads,providerReads:masters.size,bytes:Buffer.byteLength(M.canonical(block))+Buffer.byteLength(M.canonical([...fetched.values()]))+masterBytes});
 return{ok:true,items,nextCursor:offerContinuation?token(offerContinuation.last,bind,offerContinuation.offset,offerContinuation.roster):hasMore&&lastScanned?token(lastScanned,bind):null};
 }
 async function verify(actor,body){if(!M.plain(body)||Object.keys(body).some(k=>!['consumer','context','productKey','offerKey'].includes(k))||!M.key(body.productKey)||body.offerKey!=null&&(!M.key(body.offerKey)||body.consumer!=='compra-exterior'))throw fail('SV_PRODUCT_PICKER_INPUT','Selección inválida.',400);
 const scope=await begin(actor,body.consumer,body.context),path='sisventas/productos/'+body.productKey;if(scope.consumer==='compra-exterior'&&(!M.key(body.offerKey)||scope.options.productKey&&scope.options.productKey!==body.productKey))throw fail('SV_PRODUCT_PICKER_INPUT','Elegí una oferta del producto y método previstos.',400);
 // Identity-only consumers have an explicitly authorized, reduced server DTO;
 // their module never gains permission to read the raw catalog in Rules.
 const fetchOriginal=()=>scope.identityOnly||scope.serverProjection?read(path):readAsUser(path,actor),original=await fetchOriginal(),row=M.project(body.productKey,original);
 if(!eligible(row,scope))throw fail('SV_PRODUCT_PICKER_UNAVAILABLE','El producto ya no está disponible.');
 const publicOnly=Auth.CONSUMERS[scope.consumer].distributor===true,reducedIdentity=scope.consumer==='relevamientos',identityLane=publicOnly?PUBLIC_ROOT:M.ROOT;
 const canonicalKey=await Identity.resolve({productKey:body.productKey,product:original,actor,queryProductsAsUser,publicOnly,reducedIdentity,queryIdentity:hash=>queryIndex(identityLane+'/identities/'+hash,{orderBy:'$key',limitToFirst:3}),readAlias:async k=>{if(publicOnly){const [p,c]=await Promise.all([read('sisventas/productos/'+k),read('sv_catalogo_publico/'+k)]);return Facts.publicEligible(p,c)?p:null;}return reducedIdentity?read('sisventas/productos/'+k):readAsUser('sisventas/productos/'+k,actor);}});
 if(canonicalKey!==body.productKey)throw fail('SV_PRODUCT_PICKER_REVIEW','Elegí la referencia canónica; no se incorporó el alias legacy.');
 const facts=scope.identityOnly?{selection:{productKey:body.productKey},quote:null}:await Facts.build({consumer:scope.consumer,options:scope.options,product:original,productKey:body.productKey,offerKey:body.offerKey,read,quoteProduct});
 if(M.digest(await fetchOriginal())!==M.digest(original))throw fail('SV_PRODUCT_PICKER_CHANGED','El producto cambió; volvé a seleccionarlo.');await current(actor,scope);
 const checkedAt=now();if(!Number.isSafeInteger(checkedAt)||checkedAt<=0)throw fail('SV_PRODUCT_PICKER_CLOCK','No se pudo fechar la verificación.',503);
 metrics({operation:'verify',productReads:2,quoted:facts.quote!==null});
 return{ok:true,selection:facts.selection,code:facts.display?.code??row.code,name:facts.display?.name??row.name,unit:facts.display?.unit??row.unit,quote:facts.quote,checkedAt,...(facts.incorporation?{incorporation:facts.incorporation}:{})};
 }
 return Object.freeze({search,verify});
}
module.exports=Object.freeze({create,MAX_CANDIDATES,MAX_PAGE_BYTES});
