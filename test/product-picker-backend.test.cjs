'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../cotizador/product-picker-search-model'),Source=require('../cotizador/product-picker-source'),Quote=require('../cotizador/commercial-models/product-picker-quote.v1'),Reader=require('../cotizador/product-picker-rtdb-reader'),HTTP=require('../cotizador/product-picker-http');
const {compareKeys}=require('../cotizador/commercial-models/firebase-key-order.v1');
function fixture(){const state=new Map(),calls=[],stats=[];let stamp=100000,hook=null;
 const permissions={indiceVersion:2,indiceRevision:3,indiceModulos:{venta:true,presupuesto:true,detalle:true,productos:true,stockoficina:true,relevamientos:true},acciones:{ventas:{crear:true,editar:true},presupuestos:{crear:true,editar:true},stock:{ajustar:true}}};
 state.set('sv_chat_roles/u',{activo:true,rol:'admin'});state.set('sv_permisos/admin',permissions);state.set('sisventas/config/tipoCambio',{oficial:3,dolarConversion:'oficial'});state.set('sisventas/config/preferencias',{});state.set(M.ROOT+'/config',{schema:1,ready:true,generation:'g1',modelHash:M.digest({schema:1,fields:M.FIELDS,normalization:'v16-all-substring-stopwords-ngram3'})});
 const read=async p=>{calls.push(p);await hook?.(p);return structuredClone(state.get(p)??null);};
 function add(k,p){state.set('sisventas/productos/'+k,p);const row=M.project(k,p);if(row?.active){state.set(M.ROOT+'/rows/'+k,row);for(const g of M.grams(row))state.set(M.ROOT+'/grams/'+g+'/'+k,true);}}
 const queryIndex=async(p,q)=>{calls.push({path:p,query:q});const rows=Object.fromEntries([...state].filter(([k])=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(([k,v])=>[k.slice(p.length+1),v]).filter(([k])=>!q.startAt||compareKeys(k,q.startAt)>=0).sort(([a],[b])=>compareKeys(a,b)).slice(0,q.limitToFirst));return Object.keys(rows).length?structuredClone(rows):null;};
 const source=Source.create({read,readAsUser:async(p,a)=>{assert.equal(a.uid,'u');return read(p);},queryIndex,queryProductsAsUser:async(field,value,actual,limit)=>{assert.equal(actual.uid,'u');return Object.fromEntries([...state].filter(([k,v])=>k.startsWith('sisventas/productos/')&&v[field]===value).map(([k,v])=>[k.split('/').pop(),structuredClone(v)]).slice(0,limit));},verifyActor:async a=>{assert.equal(a.uid,'u');},quoteProduct:Quote.quoteProduct,cursorKey:Buffer.alloc(32,7),now:()=>stamp,metrics:s=>stats.push(s)});
 const actor={uid:'u',claims:{uid:'u'}},context={documentId:'draft',currency:'ARS',operation:'create'},search=(query='',extra={})=>source.search(actor,{consumer:'venta',context,query,cursor:null,limit:25,...extra}),verify=(k,extra={})=>source.verify(actor,{consumer:'venta',context,productKey:k,...extra});
 return {state,calls,stats,add,search,verify,source,actor,context,read,permissions,setHook:fn=>hook=fn,setTime:v=>stamp=v};}
const product=(extra={})=>({codigo:'CAM-1',nombre:'Cámara Hikvision 4MP',marca:'HIKVISION',categoria:'CÁMARAS',unidad:'Unidad',activo:true,ventaARS:10,compraARS:5,...extra});
test('index and canonical matcher preserve accent/case/all substring terms/stopwords and fields',()=>{const row=M.project('p',product());assert(M.matches(row,M.query('VIsIÓn con 4mp')));assert(!M.matches(row,M.query('vision 8mp')));assert(M.matches(row,M.query('hik'),{field:'marca',category:'cámaras',brand:'hikvision'}));assert(!M.matches(row,M.query('hik'),{field:'codigo'}));assert(M.grams(row).includes(M.query('visión').gram));assert.throws(()=>M.query('ip'),/3 caracteres/);assert.throws(()=>M.project('p',product({descripcion:'x'.repeat(20000)}))); });
test('bounded search returns original technical keys, no raw product/cost/provider fields',async()=>{const f=fixture();for(let i=0;i<70;i++)f.add('p'+String(i).padStart(3,'0'),product({codigo:'C'+i,proveedores:[{nombre:'Privado',precio:100,password:'never'}]}));const a=await f.search('vision'),b=await f.search('vision',{cursor:a.nextCursor});assert.equal(a.items.length,25);assert.equal(b.items.length,25);assert.equal(new Set([...a.items,...b.items].map(r=>r.productKey)).size,50);assert(a.nextCursor.length<=256);for(const r of a.items)assert.deepEqual(Object.keys(r).sort(),['code','name','productKey','unit']);assert(f.calls.filter(p=>typeof p==='object').every(c=>c.query.limitToFirst<=52));assert(f.stats.every(s=>s.candidates<=50&&s.indexRowsRead<=50));assert(!f.calls.includes('sisventas/productos'));});
test('cursor binds query/filter/consumer and role revision, filters cannot silently change',async()=>{const f=fixture();for(let i=0;i<30;i++)f.add('p'+i,product());const page=await f.search('vision');await assert.rejects(f.search('camera',{cursor:page.nextCursor}));await assert.rejects(f.search('vision',{cursor:page.nextCursor,context:{...f.context,brand:'other'}}));f.permissions.indiceRevision++;await assert.rejects(f.search('vision',{cursor:page.nextCursor}));});
test('all 130 candidates can be traversed without duplicate/lost page after inclusive anchor',async()=>{const f=fixture();for(let i=0;i<130;i++)f.add('p'+String(i).padStart(3,'0'),product());let cursor=null,keys=[];do{const p=await f.search('vision',{cursor});keys.push(...p.items.map(r=>r.productKey));cursor=p.nextCursor;}while(cursor);assert.equal(keys.length,130);assert.equal(new Set(keys).size,130);});
test('final canonical filtering can return empty candidate page with a continuation',async()=>{const f=fixture();for(let i=0;i<60;i++)f.add('p'+String(i).padStart(3,'0'),product({nombre:i<50?'Hikvision 2MP':'Hikvision 8MP'}));const a=await f.search('vision 8mp');assert.equal(a.items.length,0);assert(a.nextCursor);const b=await f.search('vision 8mp',{cursor:a.nextCursor});assert.equal(b.items.length,10);});
test('empty opening query is bounded to 25 and missing ready marker fails closed',async()=>{const f=fixture();for(let i=0;i<40;i++)f.add('p'+i,product());assert.equal((await f.search()).items.length,25);f.state.get(M.ROOT+'/config').ready=false;await assert.rejects(f.search(),{code:'SV_PRODUCT_PICKER_NOT_READY'});});
test('verify reads current original twice and canonical USD is NOT reconstructed from rounded ARS',async()=>{const f=fixture();f.add('p',product({ventaARS:0,venta:1.234567,moneda:'USD',compraARS:1}));const v=await f.verify('p',{context:{...f.context,currency:'USD'}});assert.equal(v.quote.currency,'USD');assert.equal(v.quote.amount,1.234567);assert.equal(v.quote.basis,'unit-sale');assert.deepEqual(Object.keys(v).sort(),['checkedAt','code','incorporation','name','ok','quote','selection','unit']);assert.equal(f.calls.filter(p=>p==='sisventas/productos/p').length,2);});
test('quote keeps corrected ARS markers as ARS, and identity-only never reads quote context',async()=>{const f=fixture();f.add('p',product());const v=await f.verify('p');assert.equal(v.quote.amount,10);const before=f.calls.length;const identity=await f.source.verify(f.actor,{consumer:'stock-oficina',context:{documentId:'office-stock'},productKey:'p'});assert.equal(identity.quote,null);assert(!f.calls.slice(before).some(p=>typeof p==='string'&&p.startsWith('sisventas/config/')));});
test('stock authority exactly retains required products module and missing/false/true action semantics',async()=>{for(const value of [undefined,false,true]){const f=fixture();f.add('p',product());if(value===undefined)delete f.permissions.acciones.stock.ajustar;else f.permissions.acciones.stock.ajustar=value;const act=()=>f.source.verify(f.actor,{consumer:'stock-oficina',context:{documentId:'office-stock'},productKey:'p'});if(value===false)await assert.rejects(act(),{code:'SV_PRODUCT_PICKER_DENIED'});else assert.equal((await act()).quote,null);}const f=fixture();f.add('p',product());f.permissions.indiceModulos.productos=false;await assert.rejects(f.source.verify(f.actor,{consumer:'stock-oficina',context:{documentId:'office-stock'},productKey:'p'}));});
test('price consumer veto/action/session impersonation is enforced before any product read',async()=>{const f=fixture();f.add('p',product());f.permissions.acciones.ventas.crear=false;await assert.rejects(f.verify('p'),{code:'SV_PRODUCT_PICKER_DENIED'});assert(!f.calls.includes('sisventas/productos/p'));f.permissions.acciones.ventas.crear=true;f.actor.viewing=true;await assert.rejects(f.verify('p'));});
test('revocation and changed original during verify reject rather than add a stale price',async()=>{const f=fixture();f.add('p',product());let n=0;f.setHook(p=>{if(p==='sisventas/productos/p'&&++n===2)f.state.get(p).ventaARS=20;});await assert.rejects(f.verify('p'),{code:'SV_PRODUCT_PICKER_CHANGED'});});
test('identity search cannot reveal products from private provider text and rejects unknown survey kind',async()=>{const f=fixture();f.add('p',product({proveedor:'vendor-secret'}));const r=await f.source.search(f.actor,{consumer:'stock-oficina',context:{documentId:'office-stock'},query:'vendor',cursor:null,limit:25});assert.equal(r.items.length,0);await assert.rejects(f.source.verify(f.actor,{consumer:'relevamientos',context:{documentId:'draft',kind:'other'},productKey:'p'}));});
test('survey predicate matches canonical central exclusions and no labor',async()=>{const f=fixture();f.add('good',product({nombre:'Central Alonso'}));f.add('bad',product({nombre:'Fuente para central Alonso'}));const body={consumer:'relevamientos',context:{documentId:'draft',kind:'central'}};assert.equal((await f.source.verify(f.actor,{...body,productKey:'good'})).quote,null);await assert.rejects(f.source.verify(f.actor,{...body,productKey:'bad'}));});
test('REST reader bounds query/body, propagates user Rules denial, and never falls back to Admin',async()=>{const calls=[];const r=Reader.create({databaseURL:'https://fixture.invalid/',accessToken:async()=>'not-real',fetchImpl:async(url,o)=>{calls.push([new URL(url),o]);return Response.json({error:'denied'},{status:403});}});await assert.rejects(r.readAsUser('sisventas/productos/p',{uid:'u',claims:{uid:'u'}}),{code:'SV_PRODUCT_PICKER_REMOTE'});assert.equal(calls.length,1);assert.equal(JSON.parse(calls[0][0].searchParams.get('auth_variable_override')).uid,'u');await assert.rejects(r.read('sisventas/productos'));await assert.rejects(r.queryIndex(M.ROOT+'/rows',{orderBy:'$key',limitToFirst:53}));assert.equal(calls.length,1);});
test('HTTP rejects unknown routes/method/query and uses authenticated actor only',async()=>{let called=0;const h=HTTP.create({authorize:async()=>({uid:'real'}),source:{search:async a=>{assert.equal(a.uid,'real');called++;return{ok:true,items:[],nextCursor:null};},verify:async()=>{throw Error('unused');}}});await assert.rejects(h.handle({method:'GET',url:HTTP.SEARCH},{}),{statusCode:405});await assert.rejects(h.handle({method:'POST',url:HTTP.SEARCH+'?x=1'},{}),{statusCode:400});await h.handle({method:'POST',url:HTTP.SEARCH},{});assert.equal(called,1);});

test('Firebase numeric key pagination preserves SDK order across inclusive cursors',async()=>{const f=fixture();for(const k of ['A','3','02','-3','2'])f.add(k,product());let cursor=null,out=[];do{const page=await f.search('vision',{limit:2,cursor});out.push(...page.items.map(r=>r.productKey));cursor=page.nextCursor;}while(cursor);assert.deepEqual(out,['-3','2','02','3','A']);});
test('lectura progresiva: límite, reintento fresco y revocación',async()=>{
 const f=fixture();
 for(let i=0;i<50;i++)f.add('p'+i,product());
 let active=0,peak=0;
 f.setHook(async path=>{
  if(!path.includes('/rows/'))return;
  peak=Math.max(peak,++active);
  await new Promise(resolve=>setImmediate(resolve));active--;
 });
 const first=await f.search('vision',{limit:12});
 assert.equal(first.items.length,12);
 assert.equal(f.stats[0].indexRowsRead,12);
 assert.equal(peak,6);
 const second=await f.search('vision',{limit:12,cursor:first.nextCursor});
 assert.equal(new Set([...first.items,...second.items].map(i=>i.productKey)).size,24);
 f.setHook(path=>{if(path.includes('/rows/'))throw Error('offline')});
 await assert.rejects(f.search('vision'),/offline/);
 f.setHook(null);
 assert.equal((await f.search('vision')).items.length,25);
 f.setHook(path=>{if(path.includes('/rows/'))f.permissions.indiceRevision=8});
 await assert.rejects(f.search('vision'));
});
test('Exterior pagina proveedores sin truncar productos ni superar 64 lecturas por página',async()=>{
 const f=fixture();
 Object.assign(f.permissions.indiceModulos,{ordenes:true,balancecompra:true});
 f.permissions.acciones.productos={verProveedoresExterior:true};
 for(let n=0;n<5;n++){
  const proveedores=Array.from({length:20},(_,i)=>{
   const id='prov'+n+'x'+i;
   f.state.set('sisventas/proveedores/'+id,{nombre:id,activo:i===0});
   return {proveedorKey:id,nombre:id,activo:true};
  });
  f.add('cam'+n,product({codigo:'C'+n,proveedores}));
 }
 const seen=[];let cursor=null;
 do{
  const page=await f.search('camara',{consumer:'compra-exterior',context:{documentId:'lista'},cursor});
  assert.ok(f.stats.at(-1).providerReads<=64);
  seen.push(...page.items.map(x=>x.productKey));cursor=page.nextCursor;
  assert.ok(f.stats.length<=3);
 }while(cursor);
 assert.deepEqual(seen,['cam0','cam1','cam2','cam3','cam4']);
 assert.equal(f.stats.length,2);
});
