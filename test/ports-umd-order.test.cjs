'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const files=['record-list-model','operational-read-model','commercial-money.v1','stock-clean.v1','stock-clean-commit.v1',
 'stock-clean-ot-patch.v1','stock-clean-ot-adapter.v1','stock-clean-ot-lifecycle-bridge.v1','stock-clean-ot-session.v1',
 'purchase-order-models.v1','purchase-order-receipt-adapter.v1','stock-model-digest',
 'purchase-canonical-projections.v1','purchase-order-sale-projection.v1','purchase-order-receipt-session.v1',
 'ot-material-rows-model','ot-close-domain-model','claim-delete-policy','claim-business-model.v1','claim-derived-coverage.v1',
 'claim-derived-coverage-browser.v1','claim-document-adapter.v1','purchase-preparation-cancel-clean.v1','ot-firebase-read.v1',
 'purchase-exterior-order-coverage.v1','purchase-exterior-cancel-projection.v1','purchase-exterior-ports.v1',
 '../modules/ot-lifecycle','ot-direct-host.v1','ot-direct-bootstrap.v1'].map(name=>path.posix.normalize('js/core/'+name+'.js'));
function browser(){
 const context=vm.createContext({crypto:globalThis.crypto,TextEncoder,TextDecoder,URL,AbortController,document:new EventTarget(),
  fetch:assert.fail,fbGet:assert.fail,fbUpdate:assert.fail},{codeGeneration:{strings:false,wasm:false}});
 vm.runInContext('window=globalThis;structuredClone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x))',context);
 const html=read('index.html'),sw=read('sw.js');
 const scriptList=Array.from(html.matchAll(/<script[^>]+src=["'](?:\.\/)?([^"']+)/g),m=>m[1]);
 let prev=-1;
 for(const file of files){
  const matches=scriptList.filter(x=>x.split('?')[0]===file);
  assert.equal(matches.length,1,file);
  const index=scriptList.indexOf(matches[0]);
  assert.ok(index>prev,file);prev=index;
  assert.ok(sw.includes("'./"+matches[0]+"'"),file);
  vm.runInContext(read(file),context,{filename:file});
 }
 return context;
}
test('carga UMD en el orden real, sin red ni escrituras y con las mismas versiones en SHELL',()=>{
 const c=browser();
 for(const [name,method] of Object.entries({SVOTDirectBootstrap:'bind',SVOTDirectHost:'install',SVOTLifecycle:'resolve',
  SVPurchaseOrderSaleProjection:'create',SVPurchaseOrderReceiptSession:'create',SVClaimDocumentAdapter:'create',
  SVClaimDerivedCoverageBrowser:'verify',SVPurchaseExteriorOrderCoverage:'create',SVPurchaseExteriorPorts:'create'})){
  assert.equal(typeof c[name]?.[method],'function',name);
 }
 assert.equal(typeof c.SVPurchaseOrderSaleProjection.create(),'function');
 assert.equal(c.SVOTLifecycle.route('return'),'service');
 assert.equal(c.SVOTDirectBootstrap.bind(c).check(),false);
 assert.equal(c.SVOTDirectConfig,undefined);
});
test('la cobertura de Exterior consulta por lista, detecta órdenes ocultas y devuelve sólo un plan',async()=>{
 const c=browser();
 await vm.runInContext(`(async()=>{
  const graph=SVPurchaseCanonicalProjections.graph;
  const prepared=await graph.prepare(Object.fromEntries(graph.roots.map(k=>[k,null])),{generation:'coverage-fixture'});
  const list={estado:'preparacion',items:[{costoUnitario:37}],_svReadRevision:2};
  const data={...prepared.patch,'sisventas/listas_materiales/L':list,
   'sisventas/compras_resumen/listas_materiales/L':SVOperationalReadModel.summary('listas_materiales',list)};
  queries=[];let hidden=null;
  const sdk={fbDB:{},fbRef:(_,path)=>path,fbOrderByChild:k=>k,fbEqualTo:v=>v,fbLimitToFirst:n=>n,
   fbQuery:(...args)=>{queries.push(args);return args;},
   fbGet:async ref=>({val:()=>Array.isArray(ref)?hidden:data[ref]})};
  const port=SVPurchaseExteriorPorts.create(sdk,{capture:()=>({uid:'actor'}),current:()=>true,canCancel:()=>true});
  const input={listKey:'L',expectedHashes:{L:SVPurchaseCanonicalProjections.financial.sourceDigest(list)},operationId:'op',at:10};
  plan=await port.plan(input);
  hidden={other:{listaMaterialesId:'L'}};
  try{await port.plan(input);}catch(e){denied=e.code;}
 })()`,c);
 assert.equal(c.plan.readyToCommit,false);
 assert.equal(c.plan.physicalDelta,0);
 assert.equal(c.plan.patch['sisventas/listas_materiales/L/estado'],'cancelada');
 assert.deepEqual(Array.from(c.queries[0]),['sisventas/ordenes','listaMaterialesId','L',1]);
 assert.equal(c.queries.length,2);
 assert.equal(c.denied,'SV_PURCHASE_ORDER_COVERAGE_REVIEW');
});
test('el adaptador de navegador exige las ocho consultas inversas y entrega el cierre al puerto condicional',async()=>{
 const c=browser(),links=require('../cotizador/claim-delete-links'),images=require('../js/core/stock-model-digest');
 const claim={estado:'nuevo',creadorUid:'u',cliente:'Cliente',_svListRevision:1,_svListOperation:'old'};
 const evidence=await links.resolve({claimKey:'key',expectedHash:images.digest(claim),read:()=>claim,query:()=>null});
 c.evidenceText=JSON.stringify(evidence);
 await vm.runInContext(`(async()=>{
  const evidence=JSON.parse(evidenceText),row=evidence.claim,summary=SVRecordListModel.summary('reclamos',row);
  const actor={uid:'u',name:'Operador'};
  const api=SVClaimDocumentAdapter.create({readFresh:async path=>path.includes('listados_resumen')?summary:row,
   operationId:()=> 'decision',capture:()=>actor,current:a=>a===actor,allowed:()=>true,now:()=>123,
   compareAndUpdate:()=>{throw Error('puerto incorrecto');},readDerived:async()=>evidence,
   compareWithCoverage:async request=>{batch=request;return {committed:false,operationId:request.operationId};}});
  const request={kind:'close-unresolved',expectedHash:await SVStockImages.sourceDigest(row),claimKey:'key'};
  result=await api.commit(await api.prepare(request));
  delete evidence.snapshot.queries[Object.keys(evidence.snapshot.queries)[0]];
  try{await api.prepare(request);}catch(e){missing=e.code;}
 })()`,c);
 assert.equal(Object.keys(c.batch.coverage.queries).length,8);
 assert.equal(c.batch.patch['sisventas/reclamos/key/estado'],'cerrado');
 assert.equal(c.result.status,'rejected');
 assert.equal(c.missing,'SV_CLAIM_DERIVED_COVERAGE');
});
test('las 38 fuentes del módulo canónico coinciden con las revisiones verificadas',()=>{
 const pins=JSON.parse(read('scripts/lib/purchase-canonical-projections.sources.json'));
 assert.equal(new Set(pins.map(p=>p.path)).size,38);
 const crypto=require('node:crypto');
 for(const pin of pins){
  const body=read(pin.path).replace(/\r\n/g,'\n');
  assert.equal(crypto.createHash('sha256').update(body).digest('hex'),pin.sha256,pin.path);
 }
});

test('las proyecciones de compras solo incluyen las utilidades compartidas del guard',()=>{
 const server=read('cotizador/labor-guard.js').replace(/\r\n/g,'\n');
 const client=read('js/core/purchase-canonical-projections.v1.js').replace(/\r\n/g,'\n');
 const functions=server.slice(server.indexOf('const failure='),server.indexOf('\n',server.indexOf('function put(')));
 assert.equal(functions.split('\n').length,7);
 const block=client.split('"cotizador/labor-guard.js":function(module,exports,require){\n')[1].split('\n},')[0];
 assert.equal(block.trim(),"const crypto=require('node:crypto');\n"+functions+"\n\nmodule.exports={failure,copy,canonical,digest,parts,child,put};");
});

test('el navegador incluye exactamente la versión vigente de modelos de órdenes',()=>{
 const normalize=file=>read(file).replace(/\r\n/g,'\n');
 assert.equal(normalize('js/core/purchase-canonical-projections.v1.js').split(normalize('js/core/purchase-order-models.v1.js')).length,2);
});
