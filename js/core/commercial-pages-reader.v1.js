(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVCommercialPagesReader=api;})(typeof window==='object'?window:globalThis,function(){
'use strict';const ROOT='sv_commercial_pages/v1',LIMIT=50;
const copy=v=>v==null?null:JSON.parse(JSON.stringify(v));
const abort=()=>Object.assign(Error('La pantalla o la sesión cambió.'),{name:'AbortError'});
function key(k){return typeof k==='string'&&k&&k.length<=768&&!/[.#$\[\]\/\x00-\x1f\x7f]/.test(k)&&!['__proto__','constructor','prototype'].includes(k);}
// ownerUid de página puede provenir del autor histórico. Sólo el administrador
// acredita acceso al original sin resolver primero esa atribución en el servicio.
async function saleOriginal(root,id,actor,current){
 if(!key(id))throw Error('Referencia de venta inválida.');
 const auth=root.fbAuth,session=root._svOperacionesSesionEpoch,app=actor.db?.app;
 const valid=()=>current()&&actor.role==='admin'&&root.currentRole===actor.role&&
  actor.uid&&actor.uid===root.currentUserUid&&actor.auth===auth?.currentUser&&actor.auth?.uid===actor.uid&&
  root.fbAuth===auth&&app&&app===auth?.app&&actor.db===root.fbDB&&actor.db.app===app&&
  root.SISVENTAS_FUNCTIONS?.saleOriginalSDK===true&&session===root._svOperacionesSesionEpoch&&
  Number.isSafeInteger(actor.permissionRevision)&&actor.permissionRevision>0&&
  actor.permissionRevision===root.PERMISOS_ROLES?.[actor.role]?.indiceRevision&&
  !root._impersonacionOriginal&&!root.document?.hidden&&root.navigator?.onLine!==false&&
  root.SVConnectionMonitor?.canSync?.()!==false&&root.permisoModulo?.('detalle')===true&&
  root.svPuedeLeerDominio?.('ventas')===true;
 if(!valid())throw Error('No se pudo verificar el acceso a la venta.');
 const snapshot=await root.fbGet(root.fbRef(actor.db,'sisventas/ventas/'+id));
 if(!valid())throw abort();
 const record=snapshot.val();
 if(!record||typeof record!=='object'||Array.isArray(record)||record.fbKey!=null&&record.fbKey!==id)
  throw Error('No se pudo verificar la venta.');
 return {...record,fbKey:id};
}
const sharedPages=new Map();
// A cross-view summary must match the verified Firebase snapshot and the exact audience.
let sharedYear=null,yearEpoch=0;
function forgetYear(){yearEpoch++;sharedYear=null;}
if(typeof document!=='undefined'){
 for(const event of ['sisventas:session-ended','sisventas:role-changed','sisventas:permissions-changed','sisventas:commercial-write-confirmed'])
  document.addEventListener(event,forgetYear);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)yearEpoch++;});
}
if(typeof window!=='undefined')for(const event of ['offline','sisventas:connection-lost','pagehide'])window.addEventListener?.(event,forgetYear);
function matchingYear(c,coverage){
 const hit=sharedYear;
 if(!hit||!c.auth||!c.db||hit.uid!==c.uid||hit.role!==c.role||hit.auth!==c.auth||hit.db!==c.db||
    hit.permissionRevision!==c.permissionRevision||c.hidden||c.viewing||c.online===false)return null;
 if(hit.data.generation!==coverage.generation||hit.data.revision!==coverage.revision)return null;
 return hit.data;
}
function create({sdk,capture,readiness,detailRead,pageCache,liveSales,onEvent=()=>{}}){let generation=0,pending=new Map();const details=new Map(),preflight=new Map(),pages=pageCache||new Map(),aggregates=new Map(),trackedSources=new Set();
 function scope(){const captured=capture(),c=captured?{...captured}:null;if(!c||!key(c.uid)||!c.role||!c.db||c.hidden||c.viewing||c.online===false)throw abort();const epoch=generation;return{...c,epoch,valid(){const n=capture();return !!n&&!n.hidden&&!n.viewing&&epoch===generation&&n.uid===c.uid&&n.role===c.role&&n.auth===c.auth&&n.db===c.db&&n.permissionRevision===c.permissionRevision&&n.canReadPayments===c.canReadPayments&&n.route===c.route&&n.online!==false;}};}
 function check(c){if(!c.valid())throw abort();}
 async function get(c,path,initial=false){check(c);let task;if(initial){const k=JSON.stringify([c.epoch,c.uid,c.role,c.route,c.permissionRevision,path]),old=preflight.get(k);if(old&&old.auth===c.auth&&old.db===c.db)task=old.task;else{task=Promise.resolve().then(()=>sdk.get(sdk.ref(c.db,path))).then(s=>s.val());const entry={task,auth:c.auth,db:c.db};preflight.set(k,entry);const clear=()=>{if(preflight.get(k)===entry)preflight.delete(k);};task.then(clear,clear);}}else task=Promise.resolve().then(()=>sdk.get(sdk.ref(c.db,path))).then(s=>s.val());const value=await task;check(c);return value;}
 async function consistent(c,work){for(let i=0;i<2;i++){const [cfg,before]=await Promise.all([get(c,'sv_commercial_pages_config',true),get(c,ROOT+'/coverage',true)]);if(cfg?.ready!==true||cfg.schema!==1)throw Error('Los listados todavía no están preparados.');if(before?.ready!==true||before.schema!==1||before.generation!==cfg.generation)throw Error('La cobertura del listado requiere revisión.');const result=await work(before,cfg);const after=await get(c,ROOT+'/coverage');if(after?.ready===true&&after.schema===1&&before.generation===after.generation&&before.revision===after.revision)return{...result,revision:after.revision,generation:after.generation};}throw Error('Los datos cambiaron mientras se cargaban. Volvé a actualizar.');}
 // A retained sales query has its own readiness; it cannot certify financial totals.
 function sameTrackedScope(a,b){return a.epoch===b.epoch&&a.uid===b.uid&&a.role===b.role&&a.auth===b.auth&&a.db===b.db&&a.route===b.route&&a.permissionRevision===b.permissionRevision&&a.canReadPayments===b.canReadPayments;}
 function tracked(name,work,retained=false){let c;try{c=scope();}catch(e){return Promise.reject(e);}const cacheKey=name+'|'+(retained===true?'retained':'initial')+'|'+c.uid+'|'+c.role+'|'+c.route+'|'+c.permissionRevision,old=pending.get(cacheKey);if(old&&sameTrackedScope(old.context,c))return old.task;const names=retained===true&&(name.startsWith('sales/')||name.startsWith('sales-search/'))?['sales-query']:name==='totals'?['ventas','pagos']:[name.startsWith('payments')||name==='collectionTotals'?'pagos':'ventas'];const entry={cacheKey,context:c,states:names.map(key=>readiness?.beginSource(key,'commercial-pages/'+name)),phase:'pending',active:true};trackedSources.add(entry);
  function cancel(source){if(!source.active)return;source.active=false;source.states.forEach(s=>s?.cancel());trackedSources.delete(source);}
  const state={ready(){if(!entry.active)return;
   // A fresh verified retry replaces only this exact logical source. Resolve
   // its previous error before retiring that handle; unrelated failures stay.
   for(const previous of trackedSources)if(previous!==entry&&previous.cacheKey===cacheKey&&sameTrackedScope(previous.context,c)){if(previous.phase==='error')previous.states.forEach(s=>s?.ready());cancel(previous);}
   entry.phase='ready';entry.states.forEach(s=>s?.ready());
  },error(){if(entry.active){entry.phase='error';entry.states.forEach(s=>s?.error());}},cancel(){cancel(entry);}};
  const task=Promise.resolve().then(()=>work(c)).then(r=>{check(c);state.ready();return r;}).catch(e=>{if(e.name==='AbortError'||!c.valid()){state.cancel();throw abort();}state.error();throw e;}).finally(()=>{if(pending.get(cacheKey)?.task===task)pending.delete(cacheKey)});pending.set(cacheKey,{task,context:c});return task;}
 const bucket=c=>c.role==='admin'?'all':'u_'+c.uid;
 function filters(row,f){if(f.month&&row.date.slice(0,7)!==f.month)return false;if(f.day&&row.date!==f.day)return false;if(f.status&&![row.status,row.installation].includes(f.status))return false;if(f.cancelled!==undefined&&row.cancelled!==f.cancelled)return false;if(f.invoiced&&!row.invoiced)return false;if(f.installPending&&!['pendiente_inst','en_instalacion'].includes(row.installation))return false;if(f.medium&&row.medium!==f.medium)return false;if(f.pending&&!(row.balanceCents>0&&!row.cancelled))return false;if(f.text){const joined=String([row.number,row.saleNumber,row.client,row.notes,row.reference].join(' '));if(!(globalThis.SVSmartSearch?.contains(joined,String(f.text)) ?? joined.toLocaleLowerCase('es').includes(String(f.text).toLocaleLowerCase('es'))))return false;}return true;}
 function page(kind,{cursor=null,filters:f={},expectedRevision=null,scopeName,take=LIMIT,native=false,retained=false}={}){if(!['sales','payments','collection'].includes(kind)||!Number.isInteger(take)||take<1||take>LIMIT)return Promise.reject(Error('Listado inválido.'));if(cursor!==null&&!/^[0-9]{8}_[a-f0-9]+$/.test(cursor))return Promise.reject(Error('Página inválida.'));return tracked(kind+'/'+JSON.stringify({cursor,f,scopeName,expectedRevision,take,native}),c=>consistent(c,async(coverage,cfg)=>{if(native)nativeReady(c,cfg,coverage);if(expectedRevision!==null&&coverage.revision!==expectedRevision)throw Object.assign(Error('El listado cambió. Actualizá para continuar desde la primera página.'),{code:'SV_PAGE_CHANGED'});return readPage(c,coverage,kind,cursor,f,scopeName,take,native);}),retained);}
 async function readPage(c,coverage,kind,cursor,f,scopeName,take,native){const selected=scopeName||bucket(c);if(selected!==bucket(c)&&!(['payments','collection'].includes(kind)&&selected==='all'&&c.canReadPayments))throw Error('Listado fuera de tu acceso.');if(kind==='sales'&&!native&&!f.text&&take<=LIMIT){
  const hit=matchingYear(c,coverage);
  if(hit){const local=localSales(hit,f,cursor,take);if(local.conclusive)return local;}
 }
 const normalized=Object.fromEntries(Object.entries(f).filter(([,v])=>v!==undefined&&v!==null&&v!=='').sort(([a],[b])=>a.localeCompare(b))),cacheKey=JSON.stringify([c.uid,c.role,c.permissionRevision,kind,selected,normalized]),cached=cursor===null?pages.get(cacheKey):null;if(cached&&cached.auth===c.auth&&cached.db===c.db&&cached.revision===coverage.revision&&cached.generation===coverage.generation&&(cached.result.limit>=take||!cached.result.hasMore)&&(!native||cached.result.rows.every(row=>row.nativeSchema===1))){const result=copy(cached.result),cut=result.rows.length>take;result.rows=result.rows.slice(0,take).map(row=>native?nativeRow(row,kind):row);result.limit=take;if(cut){result.cursor=result.rows.at(-1).sort;result.hasMore=true;}return result;}let at=cursor,scanned=0,rows=[],hasMore=false;for(let batch=0;batch<5&&rows.length<take;batch++){const count=take-rows.length,ref=sdk.ref(c.db,ROOT+'/pages/'+selected+'/'+kind),query=sdk.query(ref,sdk.orderByKey(),...(at?[sdk.startAt(at+' ')]:[]),sdk.limitToFirst(count));check(c);const snap=await sdk.get(query);check(c);const entries=Object.entries(snap.val()||{}).sort(([a],[b])=>a.localeCompare(b));if(entries.length>count)throw Error('La página supera el límite autorizado.');for(const[k,row]of entries){if(!row||row.sort!==k||!key(row.key)||!Number.isSafeInteger(row[kind!=='payments'?'totalCents':'amountCents']))throw Error('La página tiene un registro inválido.');if(kind==='sales'&&selected!=='all'&&row.ownerUid!==c.uid)throw Error('El listado contiene una venta ajena.');const verified=native?nativeRow(row,kind):row;at=k;scanned++;if(filters(row,f))rows.push(copy(verified));}hasMore=entries.length===count;if(!hasMore)break;}const result={rows,cursor:at,hasMore,scanned,limit:take};if(cursor===null){if(pages.size>=16&&!pages.has(cacheKey))pages.delete(pages.keys().next().value);const old=pages.get(cacheKey);if(!old||old.result.limit<=take||old.revision!==coverage.revision||old.generation!==coverage.generation)pages.set(cacheKey,{result:copy(result),auth:c.auth,db:c.db,revision:coverage.revision,generation:coverage.generation});}return result;}
 // Read authoritatively ordered summaries in bounded queries, one verification per series.
 function yearSales(year,revision,onBatch){
  const context=capture(),stamp=generation,sessionEpoch=yearEpoch;
  if(!/^[0-9]{4}$/.test(year))return Promise.reject(Error('Año inválido'));
  return tracked('annual/'+year+'/'+revision,c=>consistent(c,async coverage=>{
   if(coverage.revision!==revision)throw abort();
   const prior=matchingYear(c,coverage);if(prior?.year===year)return copy(prior);
   let cursor=null;const rows=[];
   do{
    const page=await readPage(c,coverage,'sales',cursor,{},undefined,LIMIT,false);
    check(c);
    for(const row of page.rows){
     if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||row.sort.slice(0,8)!==String(99999999-Number(row.date.replace(/-/g,''))).padStart(8,'0'))throw Error('Orden inválido');
     if(row.date.slice(0,4)<year)return {rows,all:false,year};
     rows.push(row);
    }
    onBatch?.(rows.length);
    if(!page.hasMore)return {rows,all:true,year};
    if(!page.cursor||page.cursor<=cursor||rows.length>=15000)throw abort();
    cursor=page.cursor;
   }while(true);
  }),true).then(data=>{
   const now=capture();
   if(stamp!==generation||sessionEpoch!==yearEpoch||!now||now.hidden||now.viewing||now.online===false||
      ['auth','db','uid','role','permissionRevision'].some(k=>now[k]!==context[k]))throw abort();
   if(context.auth&&context.db)sharedYear={uid:context.uid,role:context.role,auth:context.auth,db:context.db,
     permissionRevision:context.permissionRevision,data:copy(data)};
   return data;
  });
 }
 function localSales(annual,f,cursor,take=LIMIT){
  const Search=typeof module==='object'?require('./sales-search-model.v1'):window.SVSalesSearchModel;
  const q=f.text?Search.query(f.text).text:'',criteria={...f,text:''},rows=[];
  for(const row of annual.rows){
   if(cursor&&row.sort<=cursor||!filters(row,criteria)||q&&!Search.matches(row,q))continue;
   rows.push(row);if(rows.length===take)break;
  }
  const conclusive=annual.all||rows.length===take||[f.day,f.month].some(v=>v&&v.slice(0,4)>=annual.year);
  return {rows:copy(rows),cursor:rows.at(-1)?.sort||null,hasMore:rows.length===take,limit:take,scanned:rows.length,conclusive,revision:annual.revision,generation:annual.generation};
 }


 // The same text always uses the same posting list during pagination.
 // Samples come exclusively from this actor's verified pages for this revision.
 const searchPlans=new Map();
 function planTerm(kind,q,cursor,c,coverage,model){
  const smart=globalThis.SVSmartSearch;
  if(!smart||q.text.length<=3||!coverage.generation||!Number.isSafeInteger(coverage.revision))return q.term;
  const key=JSON.stringify([kind,c.uid,c.role,c.permissionRevision,c.route,c.canReadPayments,coverage.generation,coverage.revision,q.text]);
  const last=searchPlans.get(key);
  if(last&&last.auth===c.auth&&last.db===c.db)return last.term;
  if(cursor)return q.term;
  const seen=new Set(),sample=[];
  if(kind==='sales'){
   for(const r of matchingYear(c,coverage)?.rows||[]){
    if(seen.size>=512)break;
    seen.add(r.key);sample.push([r.number,r.client,r.notes].map(field=>model.normalize(field).slice(0,2000)).join('|'));
   }
  }
  for(const [pageKey,entry] of pages){
   if(entry.auth!==c.auth||entry.db!==c.db||entry.revision!==coverage.revision||entry.generation!==coverage.generation)continue;
   const [uid,role,revision,domain,access]=JSON.parse(pageKey);
   if(uid!==c.uid||role!==c.role||revision!==c.permissionRevision||domain!==kind||access!==(kind==='sales'?bucket(c):'all'))continue;
   for(const r of entry.result?.rows||[]){
    if(seen.has(r.key))continue;
    seen.add(r.key);
    const fields=kind==='payments'?[r.saleNumber,r.client,r.medium]:kind==='collection'?[r.number,r.client]:[r.number,r.client,r.notes];
    sample.push(fields.map(field=>model.normalize(field).slice(0,2000)).join('|'));
   }
  }
  const term=smart.choose(q.text,q.term,sample);
  if(searchPlans.size>=32)searchPlans.delete(searchPlans.keys().next().value);
  searchPlans.set(key,{term,auth:c.auth,db:c.db});
  return term;
 }
 function searchSales({text='',cursor=null,filters:f={},expectedRevision=null,take=LIMIT,retained=false}={}){
 const Search=typeof module==='object'?require('./sales-search-model.v1'):window.SVSalesSearchModel;
 let q;try{q=Search.query(text);}catch(e){return Promise.reject(e);}if(!q.term)return page('sales',{cursor,filters:f,expectedRevision,take,retained});
 if(!Number.isInteger(take)||take<1||take>LIMIT||cursor!==null&&!/^[0-9]{8}_[a-f0-9]+$/.test(cursor))return Promise.reject(Error('Página inválida.'));
 return tracked('sales-search/'+JSON.stringify({text,cursor,f,expectedRevision,take}),c=>consistent(c,async(coverage,cfg)=>{
 if(cfg.searchReady!==true||cfg.searchSchema!==1)throw Error('La búsqueda indexada todavía no está preparada.');
 if(expectedRevision!==null&&coverage.revision!==expectedRevision)throw Object.assign(Error('El listado cambió. Actualizá desde la primera página.'),{code:'SV_PAGE_CHANGED'});
 const shared=matchingYear(c,coverage);
 const local=shared&&localSales(shared,{...f,text},cursor,take);
 if(local?.conclusive)return local;
 // Resume after the last verified annual row. Keep older search pages and their cache separate.
 const boundary=shared?.rows.at(-1)?.sort;
 const useAnnual=!!boundary&&(!cursor||cursor<boundary);
 const recent=useAnnual?local.rows:[];
 q.term=planTerm('sales',q,cursor,c,coverage,Search);
 const cacheKey=JSON.stringify(['search',c.uid,c.role,c.permissionRevision,q.term,useAnnual?boundary:null]),cached=cursor===null?pages.get(cacheKey):null;if(c.role==='admin'&&cached&&cached.auth===c.auth&&cached.db===c.db&&cached.revision===coverage.revision&&cached.generation===coverage.generation&&cached.candidates){const rows=recent.concat(copy(cached.candidates).filter(row=>Search.matches(row,q.text)&&filters(row,{...f,text:''})));if(rows.length<=take)return{rows,cursor:cached.cursor,hasMore:false,scanned:cached.candidates.length,limit:take};}
 // Only reuse sales already authorized for this exact index snapshot.
 const visible=new Map();
 const ownLive=()=>retained===true&&c.route==='detalle'&&c.auth?.uid===c.uid&&
  Number.isSafeInteger(c.permissionRevision)&&c.permissionRevision>0&&coverage.revision>0&&
  expectedRevision===coverage.revision&&liveSales?.(c,coverage.revision,coverage.generation)===true;
 if(Number.isSafeInteger(coverage.revision)&&coverage.generation&&(c.role==='admin'||ownLive())){
  for(const [k,p] of pages){
   if(!p.result||p.auth!==c.auth||p.db!==c.db||p.generation!==coverage.generation||p.revision!==coverage.revision)continue;
   const [uid,role,revision,domain,scope]=JSON.parse(k);
   if(uid!==c.uid||role!==c.role||revision!==c.permissionRevision||domain!=='sales'||scope!==bucket(c))continue;
   for(const row of p.result.rows){
    if(c.role==='admin'||row.ownerUid===c.uid)visible.set(row.key,row);
   }
  }
 }
 let at=useAnnual?boundary:cursor,rows=recent.slice(),candidates=[],scanned=0,hasMore=false;
 for(let batch=0;batch<5&&rows.length<take;batch++){
 const count=useAnnual?LIMIT:take-rows.length,ref=sdk.ref(c.db,ROOT+'/search/'+bucket(c)+'/'+q.term),query=sdk.query(ref,sdk.orderByKey(),...(at?[sdk.startAt(at+' ')]:[]),sdk.limitToFirst(count));check(c);const snap=await sdk.get(query);check(c);const entries=Object.entries(snap.val()||{}).sort(([a],[b])=>a.localeCompare(b));if(entries.length>count)throw Error('La página supera el límite autorizado.');
 const useVisible=visible.size>0&&(c.role==='admin'||ownLive());
 const values=await Promise.all(entries.map(async([sort,id])=>{if(!key(id))throw Error('Referencia de búsqueda inválida.');const prior=useVisible&&visible.get(id);const row=prior?.sort===sort?prior:await get(c,ROOT+'/records/sales/'+id);if(!row||row.key!==id||row.sort!==sort||!['totalCents','paidCents','balanceCents','netCents','ivaCents'].every(k=>Number.isSafeInteger(row[k]))||c.role!=='admin'&&row.ownerUid!==c.uid)throw Error('El índice de búsqueda requiere revisión.');return[sort,row];}));
 let consumed=0;
 for(const[sort,row]of values){at=sort;scanned++;consumed++;if(candidates.length<=LIMIT)candidates.push(copy(row));if(Search.matches(row,q.text)&&filters(row,{...f,text:''}))rows.push(copy(row));if(rows.length===take)break;}
 hasMore=consumed<values.length||entries.length===count;if(!hasMore)break;
 }if(c.role==='admin'&&cursor===null&&!hasMore&&candidates.length<=LIMIT){if(pages.size>=16&&!pages.has(cacheKey))pages.delete(pages.keys().next().value);pages.set(cacheKey,{candidates,cursor:at,auth:c.auth,db:c.db,revision:coverage.revision,generation:coverage.generation});}return{rows,cursor:at,hasMore,scanned,limit:take};}),retained);
 }
 function nativeReady(c,cfg,coverage){if(!c.canReadPayments)throw Error('Sin acceso a Cobranzas.');if(cfg.nativeCollectionsReady!==true||cfg.nativeCollectionsSchema!==1||coverage.nativeCollectionsSchema!==1)throw Error('La búsqueda de Cobranzas todavía no está preparada.');}
 function nativeRow(row,kind){if(!row||!key(row.key)||row.nativeSchema!==1||!Number.isSafeInteger(row[kind==='payments'?'amountCents':'totalCents'])||kind==='payments'&&row.balanceAfterCents!=null&&!Number.isSafeInteger(row.balanceAfterCents))throw Error('El resumen de Cobranzas requiere revisión.');return kind==='payments'?{...row,balanceAfterCents:row.balanceAfterCents??null}:row;}
 function selection(id){if(!key(id))return Promise.reject(Error('Venta inválida.'));return tracked('collection-selection/'+id,c=>consistent(c,async(coverage,cfg)=>{nativeReady(c,cfg,coverage);const row=await get(c,ROOT+'/records/collection/'+id);if(!row)throw Error('La venta ya no está disponible.');return{row:copy(nativeRow(row,'collection'))};}));}
 function searchCollections(kind,{text='',cursor=null,filters:f={},expectedRevision=null,take=LIMIT}={}){const Search=typeof module==='object'?require('./collection-search-model.v1'):window.SVCollectionSearchModel;let q;try{q=Search.query(text);}catch(error){return Promise.reject(error);}if(!['payments','collection'].includes(kind)||!Number.isInteger(take)||take<1||take>LIMIT||cursor!==null&&!/^[0-9]{8}_[a-f0-9]+$/.test(cursor))return Promise.reject(Error('Consulta inválida.'));if(!q.term)return page(kind,{cursor,filters:f,take,scopeName:'all',expectedRevision,native:true});return tracked('native-search-'+kind+'/'+JSON.stringify({text,cursor,f,take,expectedRevision}),c=>consistent(c,async(coverage,cfg)=>{nativeReady(c,cfg,coverage);if(expectedRevision!==null&&coverage.revision!==expectedRevision)throw Object.assign(Error('El listado cambió. Actualizá para continuar.'),{code:'SV_PAGE_CHANGED'});q.term=planTerm(kind,q,cursor,c,coverage,Search);let at=cursor,rows=[],scanned=0,hasMore=false;for(let batch=0;batch<5&&rows.length<take;batch++){const count=take-rows.length,query=sdk.query(sdk.ref(c.db,ROOT+'/search/'+kind+'/'+q.term),sdk.orderByKey(),...(at?[sdk.startAt(at+' ')]:[]),sdk.limitToFirst(count));check(c);const snap=await sdk.get(query);check(c);const entries=Object.entries(snap.val()||{}).sort(([a],[b])=>a.localeCompare(b));if(entries.length>count)throw Error('La consulta supera el límite autorizado.');const values=await Promise.all(entries.map(async([sort,id])=>{if(!key(id))throw Error('Referencia inválida.');const row=nativeRow(await get(c,ROOT+'/records/'+kind+'/'+id),kind);if(row.key!==id||row.sort!==sort)throw Error('La búsqueda de Cobranzas requiere revisión.');return[sort,row];}));for(const [sort,row]of values){at=sort;scanned++;if(Search.matches(row,q.text,kind)&&filters(row,{...f,text:''}))rows.push(copy(row));}hasMore=entries.length===count;if(!hasMore)break;}return{rows,cursor:at,hasMore,scanned,limit:take};}));}
 function totals({collection=false}={}){return tracked(collection?'collectionTotals':'totals',c=>consistent(c,coverage=>readTotals(c,coverage,collection)));}
 // Primer listado de Cobranzas y sus métricas, bajo la misma revisión final.
 function paymentPage(filters){
  return tracked('payments/first/'+JSON.stringify(filters),c=>consistent(c,async(coverage,cfg)=>{
   nativeReady(c,cfg,coverage);
   const [summary,page]=await Promise.all([readTotals(c,coverage,true),readPage(c,coverage,'payments',null,filters,'all',LIMIT,true)]);
   return {...page,totals:summary.totals};
  }));
 }
 async function readTotals(c,coverage,collection){if(collection&&!c.canReadPayments)throw Error('Sin acceso a cobranzas.');const cacheKey=JSON.stringify([c.uid,c.role,c.permissionRevision,collection]),cached=aggregates.get(cacheKey);if(cached&&cached.auth===c.auth&&cached.db===c.db&&cached.generation===coverage.generation&&cached.revision===coverage.revision)return copy(cached.value);const m=await get(c,collection?ROOT+'/collectionTotals':ROOT+'/totals/'+bucket(c));if(!m){if(coverage.scopes?.[bucket(c)])throw Error('Falta el resumen completo de esta cuenta.');return{totals:{schema:1,generation:coverage.generation,revision:coverage.revision,sales:0,payments:0,activeSales:0,activePayments:0,debtCents:0,debtorCount:0,days:{}}};}if(m.schema!==1||m.generation!==coverage.generation||!Number.isSafeInteger(m.debtCents)||(m.days!=null&&typeof m.days!=='object')||(!m.days&&(m.activeSales>0||m.activePayments>0))||!['sales','payments','activeSales','activePayments','debtorCount'].every(k=>Number.isSafeInteger(m[k])&&m[k]>=0))throw Error('El resumen está incompleto.');const value={totals:{...copy(m),days:copy(m.days)||{}}};if(aggregates.size>=16&&!aggregates.has(cacheKey))aggregates.delete(aggregates.keys().next().value);if(m.activeSales>0||m.activePayments>0)aggregates.set(cacheKey,{value:copy(value),auth:c.auth,db:c.db,generation:coverage.generation,revision:coverage.revision});return value;}
 async function lookupInCut(c,hash){const value=await get(c,ROOT+'/lookup/'+bucket(c)+'/'+hash);const ids=Object.keys(value||{}).filter(k=>value[k]===true);if(ids.length!==1)throw Error(ids.length?'La referencia es ambigua. Abrí la venta desde el listado.':'No se encontró la venta.');return{id:ids[0]};}
 function lookup(reference,hash){return tracked('lookup/'+reference,c=>consistent(c,()=>lookupInCut(c,hash)));}
 function groupKeys(group){if(typeof group!=='string'||!group||group.length>768)return Promise.reject(Error('Grupo de cobros inválido.'));return tracked('collection-group/'+group,c=>consistent(c,async(coverage,cfg)=>{nativeReady(c,cfg,coverage);const hash=typeof module==='object'?require('node:crypto').createHash('sha256').update(group).digest('hex'):Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(group))),b=>b.toString(16).padStart(2,'0')).join('');const members=await get(c,ROOT+'/paymentGroups/'+hash),ids=Object.keys(members||{});if(!ids.length||ids.length>10000||ids.some(id=>!key(id)||members[id]!==true))throw Error('El grupo de cobros requiere revisión.');return{keys:ids};}));}
 function selectedPayments(ids,{cursor=null,filters:f={},expectedRevision=null,take=LIMIT}={}){if(!Array.isArray(ids)||ids.length>10000||ids.some(id=>!key(id))||!Number.isInteger(take)||take<1||take>LIMIT||cursor!==null&&!/^selection:[0-9]+$/.test(cursor))return Promise.reject(Error('Selección de cobros inválida.'));const keys=[...new Set(ids)],offset=cursor===null?0:Number(cursor.slice(10));if(offset>keys.length)return Promise.reject(Error('Página de selección inválida.'));return tracked('selected-payments/'+JSON.stringify({keys,offset,f,take,expectedRevision}),c=>consistent(c,async(coverage,cfg)=>{nativeReady(c,cfg,coverage);if(expectedRevision!==null&&coverage.revision!==expectedRevision)throw Object.assign(Error('El listado cambió. Actualizá para continuar.'),{code:'SV_PAGE_CHANGED'});const selected=keys.slice(offset,offset+take),rows=await Promise.all(selected.map(async id=>{const row=nativeRow(await get(c,ROOT+'/records/payments/'+id),'payments');if(row.key!==id)throw Error('La selección de cobros requiere revisión.');return copy(row);}));return{rows:rows.filter(row=>filters(row,f)),cursor:'selection:'+(offset+selected.length),hasMore:offset+selected.length<keys.length,scanned:selected.length,limit:take,selection:true};}));}
 async function detailInCut(c,kind,id){const jobs=await Promise.allSettled([detailRead?Promise.resolve().then(()=>{check(c);return detailRead(kind,id,c);}):get(c,'sisventas/'+(kind==='sales'?'ventas':'pagos')+'/'+id),get(c,ROOT+'/records/'+kind+'/'+id)]);const rejected=jobs.find(job=>job.status==='rejected');if(rejected)throw rejected.reason;const [record,summary]=jobs.map(job=>job.value);if(!record)throw Error('El registro ya no está disponible.');if(!summary||summary.key!==id)throw Error('El detalle no tiene un resumen vigente.');check(c);if(kind==='sales'&&c.role!=='admin'&&(summary.ownerUid!==c.uid||(Object.hasOwn(record,'responsableUid')&&record.responsableUid!==c.uid)))throw Error('Esta venta no está disponible para tu cuenta.');if(kind==='payments'&&record.fbKey!=null&&record.fbKey!==''&&record.fbKey!==id)throw Error('La clave del cobro no coincide con el original.');const authorized=kind==='sales'?{...copy(record),_svOwnerUid:summary.ownerUid||''}:copy(record);details.set(kind+'/'+id,{value:authorized,scope:c});return{record:{...authorized,fbKey:id},summary:copy(summary)};}
 function detail(kind,id){
  if(!['sales','payments'].includes(kind)||!key(id))return Promise.reject(Error('Registro inválido.'));
  return tracked('detail/'+kind+'/'+id,c=>consistent(c,()=>detailInCut(c,kind,id)));
 }
 // La referencia unívoca y su ficha deben pertenecer a la misma revisión.
 function saleByReference(reference,hash){
  if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))return Promise.reject(Error('Referencia inválida.'));
  return tracked('sale-reference/'+hash,c=>consistent(c,async()=>{
   const {id}=await lookupInCut(c,hash);
   if(!key(id))throw Error('Registro inválido.');
   check(c);
   return detailInCut(c,'sales',id);
  }));
 }
 function reset({retainPages=false}={}){generation++;pending.clear();for(const entry of trackedSources){entry.active=false;entry.states.forEach(s=>s?.cancel());}trackedSources.clear();details.clear();preflight.clear();if(!retainPages){searchPlans.clear();pages.clear();aggregates.clear();}onEvent('reset');}
 return Object.freeze({page,yearSales,cachedYear(year,coverage){const hit=matchingYear(scope(),coverage);return hit?.year===year?copy(hit):null;},localSales,searchSales,searchCollections,paymentPage,selectedPayments,groupKeys,selection,totals,detail,lookup,saleByReference,reset,limit:LIMIT});}
return Object.freeze({create,saleOriginal,forgetYear,createShared:options=>create({...options,pageCache:sharedPages}),ROOT,LIMIT,key});});
