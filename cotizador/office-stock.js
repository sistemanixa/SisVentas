'use strict';
const {digest}=require('./labor-guard'),Model=require('./office-stock-model'),isService=require('./ot-lifecycle-model').service,Policy=require('./office-stock-policy'),Read=require('./office-stock-read-model'),Projection=require('./operational-read-model');
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v),fail=(statusCode,message,code)=>Object.assign(Error(message),{statusCode,code,svLaborAttempted:false});
const stockPath=k=>'sisventas/inventario_operativo/'+k,productPath=k=>'sisventas/productos/'+k;
const alias=v=>String(v||'').replace(/[.#$\[\]\/]/g,'_').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,120);
async function resolve(productKey,product,read){
 const legacy=alias(productKey);
 const candidates=[...new Set([productKey,legacy,...[product?.id,product?.codigo,product?.cod].filter(Boolean).map(alias)])].filter(key);
 const values=await Promise.allSettled(candidates.map(async k=>[k,await read(k)]));
 const found=[];
 for(const result of values){
  if(result.status==='rejected')throw result.reason;
  const [k,v]=result.value;
  if(v===undefined)throw fail(503,'No se pudo comprobar el stock. Volvé a intentar.','SV_OFFICE_STOCK_UNVERIFIED');
  if(v!==null)found.push([k,v]);
 }
 if(found.length>1||legacy!==productKey&&found.some(([k])=>k===legacy))
  throw fail(409,'Hay más de una referencia posible de stock para este producto. Revisá las referencias antes de ajustar.','SV_OFFICE_STOCK_AMBIGUOUS');
 return found.length?{inventoryKey:found[0][0],inventory:found[0][1]}:{inventoryKey:productKey,inventory:null};
}
const referenceHash=ref=>digest(ref);
const allowedProfile=profile=>profile?.activo===true&&['admin','administrativo'].includes(profile.rol);
function context(profile,cfg){
 const role=profile?.rol;if(!allowedProfile(profile)||cfg?.indiceVersion!==2||cfg.indiceModulos?.stockoficina!==true||cfg.indiceModulos?.productos!==true||Object.values(cfg.bloqueados||{}).some(v=>['stockoficina','productos'].includes(v))||cfg.acciones?.stock?.ajustar===false)throw fail(403,'No tenés permiso para acceder a Stock de oficina.');
 return{role,permissionRevision:cfg.indiceRevision??null,permissionDigest:digest(cfg)};
}
const summary=inv=>Read.project(inv).inventory;
function create({authorize,store,guard,queryPage,projectedList=false,enabled=false,now=Date.now}){
 async function access(identity,query=false){if(!enabled)throw fail(503,'Stock de oficina todavía no está habilitado.','SV_OFFICE_STOCK_DISABLED');if(!identity?.uid||identity.claims?.uid!==identity.uid)throw fail(401,'Sesión requerida.');
  const config=()=>store.read('sv_operational_read_config'),version=()=>store.read('sv_labor_config/officeStockVersion');
  // Drain both independent readiness reads before checking the current role.
  let ready,revision;
  if(query){
   const pair=await Promise.allSettled([Promise.resolve().then(config),Promise.resolve().then(version)]);
   for(const r of pair)if(r.status==='rejected')throw r.reason;
   [ready,revision]=pair.map(r=>r.value);
  }else{ready=await config();revision=await version();}
  if(revision!==1||ready?.schema!==1||ready.ready!==true)throw fail(503,'Stock de oficina está pendiente de preparar.','SV_OFFICE_STOCK_NOT_READY');const profile=await store.read('sv_chat_roles/'+identity.uid);
  if(!allowedProfile(profile))return context(profile,null);
  return context(profile,await store.read('sv_permisos/'+profile?.rol));}
 async function verify(identity,expected,query=false){const current=await access(identity,query);if(digest(current)!==digest(expected))throw fail(409,'Los permisos cambiaron. Volvé a abrir el módulo.');}
 async function list(identity,body={}){
  const actor=await access(identity,true),cursor=body.cursor;
  if(Object.keys(body).some(k=>!['cursor','limit','compact'].includes(k))||cursor!=null&&(!cursor||typeof cursor!=='object'||Array.isArray(cursor)||Object.keys(cursor).sort().join(',')!=='key,value'||!key(cursor.key)||!['string','number'].includes(typeof cursor.value)||typeof cursor.value==='string'||typeof cursor.value==='number'&&(!Number.isFinite(cursor.value)||cursor.value< -1))||body.limit!==undefined&&![50,100].includes(body.limit))throw fail(400,'Página de stock inválida.');
  const pageSize=100;
  const records=await store.read('sisventas/compras_resumen/inventario_operativo');
  const coverage=records?._svCoverage;
  const projectionReady=coverage?.schema===1&&coverage.ready===true&&coverage.stockReadVersion===1&&Number.isSafeInteger(coverage.baselineCount)&&coverage.baselineCount>=0&&/^[a-f0-9]{64}$/.test(coverage.sourceHash||'');
  const projected=record=>projectionReady?Read.fromProjection(record):Read.pending(record,'projection-coverage-pending');
  const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
  const compareKey=(a,b)=>a<b?-1:a>b?1:0;
  const ordered=Object.entries(records||{}).filter(([k,v])=>k!=='_svCoverage'&&key(k)&&v)
   .map(([k,v])=>({key:k,inventory:v,amount:numeric(v.general)}))
   .filter(r=>(projectedList===true?projected(r.inventory):Read.project(r.inventory)).inventoryState!=='ready'||r.amount>0)
   .sort((a,b)=>(b.amount??-1)-(a.amount??-1)||compareKey(a.key,b.key));
  const cursorAmount=cursor?numeric(cursor.value):null;
  const remaining=cursor?ordered.filter(r=>(r.amount??-1)<(cursorAmount??-1)||(r.amount??-1)===(cursorAmount??-1)&&compareKey(r.key,cursor.key)>0):ordered;
  const hasMore=remaining.length>pageSize;
  const entries=remaining.slice(0,pageSize);
  const rows=[];
  const compact=body.compact===true;
  // Only within this page and authority snapshot. Preserve string vs numeric equality.
  const lookups=new Map();
  function lookup(field,equalTo){
   if(typeof equalTo==='number'&&!Number.isFinite(equalTo))throw fail(409,'Revisá el código de producto.');
   const id=JSON.stringify([field,equalTo]);
   if(!lookups.has(id))lookups.set(id,Promise.resolve().then(()=>queryPage('sisventas/productos',{orderBy:field,equalTo,limit:2})));
   return lookups.get(id);
  }
  async function productFor(inventoryKey,inventory){
   const direct=await store.read(productPath(inventoryKey));if(direct)return{productKey:inventoryKey,product:direct};
   const references=[...new Set([inventory.codigo,inventoryKey].filter(v=>typeof v==='string'||typeof v==='number'))],matches=new Map();
   for(const field of ['codigo','cod','id'])for(const value of references){const variants=field==='id'&&typeof value==='string'&&/^\d+$/.test(value)?[value,Number(value)]:[value];for(const equalTo of variants){const found=await lookup(field,equalTo);for(const[k,p]of Object.entries(found||{}))if(key(k)&&p)matches.set(k,p);if(matches.size>1)return{productKey:null,product:null};}}
   return matches.size===1?{productKey:[...matches.keys()][0],product:[...matches.values()][0]}:{productKey:null,product:null};
  }
  for(let start=0;start<entries.length;start+=12){
   const values=await Promise.all(entries.slice(start,start+12).map(async({key:inventoryKey,inventory})=>{
    const fast=projectedList===true;
    const original=fast?null:await store.read(stockPath(inventoryKey));
    let balance=fast?projected(inventory):Read.project(original);
    if(!fast&&balance.inventoryState==='ready'){
     const mirror=await store.read('sisventas/compras_resumen/inventario_operativo/'+inventoryKey);
     if(digest(mirror)!==digest(inventory)||digest(mirror)!==digest(Projection.summary('inventario_operativo',original)))balance=Read.pending(original,'summary-changed');
    }
    const identity=compact?{productKey:null,product:null}:await productFor(inventoryKey,inventory),{productKey,product}=identity;
    if(!fast&&balance.inventoryState==='ready'&&digest(await store.read(stockPath(inventoryKey)))!==digest(original))balance=Read.pending(original,'source-changed');
    const inactive=product?.activo===false||String(product?.estado||'').toLowerCase()==='inactivo';
    const canZero=balance.inventoryState==='ready'&&inactive&&productKey===inventoryKey&&product.eliminado!==true&&!isService({},product);
    const review=balance.inventoryState!=='ready'||compact||!product||isService({},product)||product.eliminado===true||(inactive&&!canZero);
    return{key:inventoryKey,productKey:review?null:productKey,code:String(product?.codigo||product?.cod||original?.codigo||inventory.codigo||inventoryKey),name:String(product?.nombre||product?.descripcion||original?.descripcion||inventory.descripcion||'Stock por revisar'),unitLabel:String(product?.unidad||original?.unidad||inventory.unidad||'Sin unidad confirmada'),...(compact?{}:{photo:/^(https?:|data:image\/)/i.test(product?.imagenUrl||'')?product.imagenUrl:''}),...balance,review,canZero,invalid:balance.inventoryState==='pending'};

   }));
   rows.push(...values);
  }
  const last=entries.at(-1),next=hasMore&&last?{value:last.amount??-1,key:last.key}:null;
  if(projectedList===true){
   await verify(identity,actor,true);return{rows,cursor:next,ready:projectionReady,inventoryProjectionReady:projectionReady,scanned:entries.length,complete:!hasMore,reviewRequired:!projectionReady||rows.some(row=>row.review),continuation:hasMore};
  }
  await verify(identity,actor,true);return{rows,cursor:next,ready:true,scanned:entries.length,complete:!hasMore,reviewRequired:rows.some(row=>row.review),continuation:hasMore};
 }
 async function detail(identity,{productKey}={}){const actor=await access(identity,true);if(!key(productKey))throw fail(400,'Producto inválido.');const p=await store.read(productPath(productKey));if(!p||isService({},p))throw fail(404,'El producto ya no está disponible.');const ref=await resolve(productKey,p,id=>store.read(stockPath(id))),latestProduct=await store.read(productPath(productKey)),latest=await resolve(productKey,latestProduct,id=>store.read(stockPath(id)));if(digest(latestProduct)!==digest(p)||referenceHash(latest)!==referenceHash(ref))throw fail(409,'El stock o el producto cambió durante la consulta.','SV_OFFICE_STOCK_CONFLICT');await verify(identity,actor,true);return{...Read.project(ref.inventory),expectedHash:referenceHash(ref),productKey};}
 // History only needs alias existence. Detail and adjustment still hash full originals.
 async function historyAlias(id){
  const path=stockPath(id);
  if(typeof store.exists!=='function')return store.read(path);
  const exists=await store.exists(path);
  if(typeof exists!=='boolean')throw fail(503,'No se pudo verificar la referencia de stock.');
  return exists?true:null;
 }
 async function history(identity,{productKey}={}){const actor=await access(identity,true);if(!key(productKey))throw fail(400,'Producto inválido.');const p=await store.read(productPath(productKey));if(!p||isService({},p))throw fail(404,'El producto ya no está disponible.');const ref=await resolve(productKey,p,historyAlias),records=await queryPage(stockPath(ref.inventoryKey)+'/ajustesConteo',{orderBy:'fecha',last:true,limit:50});await verify(identity,actor,true);return{rows:Object.values(records||{}).filter(v=>v.tipo==='conteo_oficina').map(v=>({anterior:v.anteriorDesconocida?null:v.cantidadAnterior,nueva:v.cantidadContada,usuario:v.usuario||'Usuario sin identificar',observacion:v.motivo||'',ts:v.fecha})).sort((a,b)=>b.ts-a.ts).slice(0,50)};}
 async function save(identity,body){
  const actor=await access(identity);if(!body||Object.keys(body).some(k=>!['id','productKey','quantity','reason','expectedHash'].includes(k))||!key(body.id)||body.id.length<8||!key(body.productKey)||!/^[a-f0-9]{64}$/.test(body.expectedHash||''))throw fail(400,'Revisá el ajuste y su observación.');
  const runner={uid:identity.uid,claims:identity.claims,mode:'user',...actor,financialAction:'stock.ajustar',opId:body.id,operation:'office-stock-adjustment',transportDigest:digest(body),input:body};
  return guard.run(runner,async scope=>{const p=await scope.get(productPath(body.productKey));if(!p||p.eliminado===true||isService({},p))throw fail(409,'El producto requiere revisión.');const ref=await resolve(body.productKey,p,id=>scope.get(stockPath(id))),path=stockPath(ref.inventoryKey),inv=ref.inventory;if(referenceHash(ref)!==body.expectedHash)throw fail(409,'El stock cambió. Actualizá la cantidad antes de guardar.','SV_OFFICE_STOCK_CONFLICT');if(inv!==null&&Read.project(inv).inventoryState!=='ready')throw fail(409,'Este stock requiere conversión validada antes de contar.','SV_OFFICE_STOCK_V4_REVIEW');const person={uid:identity.uid,name:(await scope.get('sv_chat_directorio/'+identity.uid))?.nombre||'Usuario',active:true,allowed:true,role:actor.role},plan=(()=>{try{if((p.activo===false||p.estado==='inactivo')&&(ref.inventoryKey!==body.productKey||!inv||Model.quantity(body.quantity)!==0))throw Error('Un producto inactivo con vínculo directo solo admite un conteo a cero.');return Model.plan(inv,{...body,expected:inv},person,now(),p);}catch(e){throw fail(409,e.message);}})();
   scope.beforeCommit(async({readFresh})=>{await verify(identity,actor);const latest=await readFresh(productPath(body.productKey));if(digest(latest)!==digest(p)||referenceHash(await resolve(body.productKey,latest,id=>readFresh(stockPath(id))))!==body.expectedHash)throw fail(409,'El stock o el producto cambió. Revisá antes de guardar.','SV_OFFICE_STOCK_CONFLICT');});Policy.issue(runner,scope.lease,ref.inventoryKey,plan.inventory);await scope.update({[path]:plan.inventory});return{ok:true,committed:true,operationId:body.id,...Read.project({...plan.inventory,_svReadRevision:Number(inv?._svReadRevision??0)+1})};});
 }
 async function authorizeRequest(req){if(req.headers?.['x-sv-view-as']||req.headers?.['x-sisventas-view-as'])throw fail(403,'Volvé a tu cuenta para modificar stock.');return authorize(req);}
 return{authorize:authorizeRequest,list,detail,history,save};
}
module.exports={create,context,summary};
