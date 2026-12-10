'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Direct=require('../js/core/purchase-gather-direct-source'),snapshot=require('../js/core/purchase-source-snapshot.v1'),draftView=require('../js/core/purchase-gather-draft-view'),simulator=require('../js/core/purchase-simulator-dto.v1'),state=require('../js/core/purchase-gather-list-state.v1'),{compareKeys}=require('../js/core/firebase-key-order.v1');
const fixture=require('./helpers/purchase-gather-fixture.cjs'),Pages=require('../cotizador/commercial-pages-model');
function setup(options={}){
 const f=fixture(),index={schema:1,ready:true,generation:'fixture_pages',revision:1},paths=[],permission={indiceVersion:2,indiceRevision:3,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,presupuesto:true}},app={currentUserUid:'admin_fixture',currentRole:'admin',fbDB:{},fbApp:{options:{databaseURL:'https://synthetic.invalid/'}},PERMISOS_ROLES:{admin:permission},fbAuth:{currentUser:{uid:'admin_fixture',getIdToken:async()=>'synthetic-token'}}};
 let denied=false,id=0;
 const fetchImpl=async(raw,options)=>{const u=new URL(raw),p=u.pathname.slice(1,-5);paths.push(p);assert.equal(options.method,'GET');assert.equal(u.searchParams.get('auth'),'synthetic-token');assert(!p.includes('sv_access_resets'));if(denied)return new Response('null',{status:403});let value;
  if(p==='sv_chat_roles/admin_fixture')value={activo:true,rol:'admin'};else if(p==='sv_permisos/admin')value=permission;else if(p==='sv_commercial_pages_config'||p==='sv_commercial_pages/v1/coverage')value=index;
  else if(p==='sv_commercial_pages/v1/pages/all/sales'){assert.equal(JSON.parse(u.searchParams.get('orderBy')),'$key');const start=u.searchParams.has('startAt')?JSON.parse(u.searchParams.get('startAt')):null;const rows=[...f.data].filter(([p])=>/^sisventas\/ventas\/[^/]+$/.test(p)).map(([p,v])=>{const id=p.split('/').at(-1),row=Pages.saleRow(id,v,[]);return[row.sort,row];}).sort(([a],[b])=>a<b?-1:1).filter(([k])=>start===null||k>=start);value=Object.fromEntries(rows.slice(0,JSON.parse(u.searchParams.get('limitToFirst'))));}
  else if(u.searchParams.has('orderBy')){assert.equal(JSON.parse(u.searchParams.get('orderBy')),'$key');const end=u.searchParams.has('endAt')?JSON.parse(u.searchParams.get('endAt')):null;const entries=[...f.data].filter(([k])=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(([k,v])=>[k.slice(p.length+1),v]).sort(([a],[b])=>compareKeys(a,b)).filter(([k])=>end===null||compareKeys(k,end)<=0);value=Object.fromEntries(entries.slice(-JSON.parse(u.searchParams.get('limitToLast'))));}
  else value=await f.read(p);return new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
 };
 const reader=Direct.create({root:app,fetchImpl,snapshot,draftView,simulator,state,compareKeys,newCursor:()=>`cursor_${++id}`});return{f,app,paths,reader,permission,index,setDenied:()=>{denied=true;}};
}
test('direct reader resolves genuine v6 draft over historical v5 without changing sources or reading private resets',async()=>{
 const s=setup(),list=s.f.data.get('sisventas/listas_materiales/venta_s'),v6=structuredClone(list.simuladorParaguay);list._svReadRevision=1;list.simuladorParaguay.version=5;s.f.data.set('sv_purchase_exterior_drafts/venta_s',{schema:1,flow:'exterior-direct',status:'draft',revision:7,sourceReadRevision:1,simulator:v6});const before=structuredClone([...s.f.data]);
 const result=await s.reader.list({kind:'budget',preparationKey:'venta_s'});assert.equal(result.items.length,1);assert.equal(result.items[0].sourceHash,await snapshot.digest(s.f.data.get('sisventas/presupuestos/b')));assert.deepEqual([...s.f.data],before);assert(s.paths.includes('sv_purchase_exterior_drafts/venta_s/simulator'));
});
test('newest-first RAM pages preserve Firebase numeric ordering without gaps or duplicates',async()=>{
 const s=setup();s.f.data.delete('sisventas/presupuestos/b');const budget={items:[{qty:1}],estado:'aprobado_int'};for(let i=0;i<56;i++)s.f.data.set('sisventas/presupuestos/'+i,{...budget,id:String(i)});const keys=[];let cursor=null;do{const page=await s.reader.list({kind:'budget',cursor});keys.push(...page.items.map(x=>x.source.key));cursor=page.nextCursor;}while(cursor);assert.deepEqual(keys,Array.from({length:56},(_,i)=>String(55-i)));
});
test('sale discovery lists non-installed sales without requiring an individual simulator',async()=>{const s=setup(),list=s.f.data.get('sisventas/listas_materiales/venta_s'),simulator=structuredClone(list.simuladorParaguay);list.simuladorParaguay.version=5;s.f.data.set('sv_purchase_exterior_drafts/venta_s',{schema:1,flow:'exterior-direct',status:'draft',revision:1,sourceReadRevision:0,simulator});const result=await s.reader.list({kind:'sale'});assert.deepEqual(result.items.map(x=>x.source),[{kind:'sale',key:'s'}]);assert.equal(result.items[0].sourceHash,await snapshot.digest(s.f.data.get('sisventas/ventas/s')));});
test('403 never falls back and replaced session invalidates its RAM cursor',async()=>{
 const s=setup();s.setDenied();await assert.rejects(s.reader.list({kind:'budget'}),{code:'SV_PURCHASE_GATHER_FORBIDDEN'});assert(s.paths.every(p=>p.startsWith('sv_chat_roles/')||p==='sv_permisos/admin'));
 const t=setup();for(let i=0;i<28;i++)t.f.data.set('sisventas/presupuestos/b'+i,{items:[{qty:1}]});const page=await t.reader.list({kind:'budget'});assert(page.nextCursor);t.app.fbDB={};await assert.rejects(t.reader.list({kind:'budget',cursor:page.nextCursor}),{code:'SV_PURCHASE_GATHER_REVIEW'});
});
test('append lists budget products from the same bounded response without an additional source read',async()=>{
 const s=setup(),original=s.f.data.get('sisventas/presupuestos/b');
 original.items[0].descripcion='Cámara ficticia';
 const result=await s.reader.list({kind:'budget',preparationKey:'venta_s'});
 assert.deepEqual(result.items[0].products,[{name:'Cámara ficticia',quantity:2}]);
 assert.equal(result.items[0].sourceHash,await snapshot.digest(original));
 assert.equal(s.paths.filter(p=>p==='sisventas/presupuestos').length,1);
 assert(!s.paths.includes('sisventas/presupuestos/b'));
});
test('blocked budget module and changed permission revision have distinct failures and do not load candidates',async()=>{
 const s=setup();s.permission.bloqueados={0:'presupuesto'};
 await assert.rejects(s.reader.list({kind:'budget'}),{code:'SV_PURCHASE_GATHER_FORBIDDEN'});
 assert(!s.paths.includes('sisventas/presupuestos'));
 const t=setup();t.app.PERMISOS_ROLES={admin:{...t.permission,indiceRevision:4}};
 await assert.rejects(t.reader.list({kind:'budget'}),{code:'SV_PURCHASE_GATHER_DENIED'});
 assert(!t.paths.includes('sisventas/presupuestos'));
});
test('historical v5 without canonical draft remains review and pre-abort performs zero reads',async()=>{
 const s=setup();s.f.data.get('sisventas/listas_materiales/venta_s').simuladorParaguay.version=5;await assert.rejects(s.reader.list({kind:'budget',preparationKey:'venta_s'}),{code:'SV_PURCHASE_GATHER_REVIEW'});const t=setup(),controller=new AbortController();controller.abort(Error('cancelled'));await assert.rejects(t.reader.list({kind:'budget',signal:controller.signal}),/cancelled/);assert.equal(t.paths.length,0);
});

 test('unprepared, unquoted and malformed historical preparations never hide a non-installed sale or trigger source writes',async()=>{
 const s=setup(),original=s.f.data.get('sisventas/ventas/s');s.f.data.delete('sisventas/ventas/s');const states=[['new',{}],['legacy',{listaMaterialesId:'unreadable_legacy'}],['missingQuote',{items:[{nombre:'Material sin cotizar',qty:2}]}],['final',{estadoInst:'instalado'}],['warranty',{estadoInst:'con_garantia'}],['deleted',{eliminado:true}],['void',{anulada:true}],['pending',{estadoInst:'pendiente'}]];for(const[k,extra]of states)s.f.data.set('sisventas/ventas/'+k,{...structuredClone(original),...extra});const before=structuredClone([...s.f.data]);const page=await s.reader.list({kind:'sale'});assert.deepEqual(page.items.map(x=>x.source.key).sort(),['legacy','missingQuote','new','pending']);for(const row of page.items)assert.equal(row.sourceHash,await snapshot.digest(s.f.data.get('sisventas/ventas/'+row.source.key)));assert.deepEqual([...s.f.data],before);assert(!s.paths.some(p=>p.startsWith('sisventas/listas_materiales/')||p.startsWith('sv_purchase_exterior_drafts/')||p.includes('productos/')||p.includes('proveedores/')));
 });
 test('sale discovery still validates its current target and excludes sources already in that target',async()=>{const s=setup();const sale=s.f.data.get('sisventas/ventas/s');s.f.data.set('sisventas/ventas/other',{...sale,listaMaterialesId:'missing'});const page=await s.reader.list({kind:'sale',preparationKey:'venta_s'});assert.deepEqual(page.items.map(x=>x.source.key),['other']);assert(s.paths.includes('sisventas/listas_materiales/venta_s'));assert(!s.paths.includes('sisventas/listas_materiales/missing'));});

 test('chronological commercial summaries find current pending sales behind arbitrary legacy raw keys',async()=>{const s=setup();s.f.data.delete('sisventas/ventas/s');for(let i=0;i<160;i++)s.f.data.set('sisventas/ventas/z_old_'+i,{id:'Old',fecha:'2020-01-01',estadoInst:'instalado'});s.f.data.set('sisventas/ventas/000_new',{id:'New',fecha:'2026-12-10',estadoInst:'pendiente_inst',items:[{nombre:'Material',qty:2}]});const page=await s.reader.list({kind:'sale'});assert.deepEqual(page.items.map(x=>x.source.key),['000_new']);assert(!s.paths.includes('sisventas/ventas'));assert(s.paths.includes('sv_commercial_pages/v1/pages/all/sales'));assert.deepEqual(s.paths.filter(p=>/^sisventas\/ventas\//.test(p)),['sisventas/ventas/000_new']);});
 test('commercial generation/revision invalidates the RAM cursor rather than mixing sale pages',async()=>{const s=setup();s.f.data.delete('sisventas/ventas/s');for(let i=0;i<30;i++)s.f.data.set('sisventas/ventas/'+i,{id:String(i),fecha:'2026-12-10',estadoInst:'pendiente_inst'});const page=await s.reader.list({kind:'sale'});assert(page.nextCursor);s.index.revision++;await assert.rejects(s.reader.list({kind:'sale',cursor:page.nextCursor}),{code:'SV_PURCHASE_GATHER_REVIEW'});});
 test('commercial index readiness fails closed before reading sale originals',async()=>{const s=setup();s.index.ready=false;await assert.rejects(s.reader.list({kind:'sale'}),{code:'SV_PURCHASE_GATHER_INDEX'});assert(!s.paths.some(p=>p.startsWith('sisventas/ventas')));});

 test('final installation comparison trims and folds case while missing or unknown states remain visible',async()=>{const s=setup();s.f.data.delete('sisventas/ventas/s');for(const[k,status]of [['installed','  InStAlAdO '],['warranty',' CON_GARANTIA '],['unknown','parcial'],['missing',null]])s.f.data.set('sisventas/ventas/'+k,{id:k,fecha:'2026-12-10',...(status===null?{}:{estadoInst:status})});const page=await s.reader.list({kind:'sale'});assert.deepEqual(page.items.map(x=>x.source.key).sort(),['missing','unknown']);assert(!s.paths.includes('sisventas/ventas/installed'));assert(!s.paths.includes('sisventas/ventas/warranty'));});
