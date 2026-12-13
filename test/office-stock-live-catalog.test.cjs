'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {create}=require('../cotizador/office-stock');
const adapterCode=fs.readFileSync(path.join(__dirname,'../js/modules/office-stock-adapter.js'),'utf8');
const identity={uid:'demo',claims:{uid:'demo'}},Operational=require('../js/core/operational-read-model');
const profile={'sv_operational_read_config':{schema:1,ready:true},'sv_labor_config/officeStockVersion':1,'sv_chat_roles/demo':{activo:true,rol:'admin'},'sv_permisos/admin':{indiceVersion:2,indiceModulos:{stockoficina:true,productos:true}}};
const data=Object.fromEntries(Array.from({length:103},(_,i)=>['k-'+i,{general:i+1,enCompra:0,stockFlowRevision:1,codigo:'P-'+i}]));
data.zero={general:0,enCompra:0,stockFlowRevision:1};
data.reserve={general:0,reservado:2};
test('compact stock page validates original stock against the live summary and ranks before pagination',async()=>{
 const reads=[];
 const service=create({enabled:true,store:{async read(key){reads.push(key);if(key==='sisventas/compras_resumen/inventario_operativo')return Object.fromEntries(Object.entries(data).map(([id,row])=>[id,Operational.summary('inventario_operativo',row)]));if(key.startsWith('sisventas/inventario_operativo/'))return structuredClone(data[key.split('/').at(-1)]??null);return profile[key]??null;}},queryPage:async()=>assert.fail('No product lookups for compact stock')});
 const first=await service.list(identity,{compact:true,limit:50});
 assert.equal(first.rows.length,100);assert.equal(first.rows[0].key,'k-102');
 assert.equal(reads.filter(k=>k.endsWith('/inventario_operativo')).length,1);
 assert(!reads.some(k=>k.startsWith('sisventas/productos/')));
 const rest=await service.list(identity,{compact:true,limit:50,cursor:first.cursor});
 assert.equal(new Set([...first.rows,...rest.rows].map(r=>r.key)).size,104);
 assert.equal(rest.rows.at(-1).inventory.reservado,2);assert.equal(rest.cursor,null);
});
test('adapter keeps the open list synchronized with catalogue edits and removals',async()=>{
 const eventTarget=new EventTarget();
 const user={uid:'demo'};
 const requests=[];
 const row={key:'k-0',productKey:null,code:'P-0',name:'Bajo revisión',review:true,inventory:{general:1,enCompra:0,stockFlowRevision:1}};
 const sandbox={document:eventTarget,AbortSignal,window:{
  currentUserUid:'demo',currentRole:'admin',fbAuth:{currentUser:user},
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://example.test'},
  SVServiceAuth:{headers:async()=>({})},SVDataReadiness:{status:()=>({ready:true})},
  permisoModulo:()=>true,tienePermiso:()=>true,esProductoManoDeObra:()=>false,
  prodData:{a:{fbKey:'k-0',codigo:'P-0',nombre:'Inicial',imagenUrl:'https://example.test/inicial.jpg',activo:true}},
  fetch:async(url,opts)=>{requests.push(JSON.parse(opts.body));return{ok:true,json:async()=>({ok:true,rows:[row]})};}
 }};
 vm.runInNewContext(adapterCode,sandbox);
 const adapter=sandbox.window.SVOfficeStockAdapter.create();
 const list=await adapter.list({limit:50});
 assert.equal(requests[0].compact,true);assert.equal(list.rows[0].name,'Inicial');
 let updated;
 const off=adapter.onCatalogChange(()=>{updated=adapter.redecorate(list.rows)[0];});
 const catalogue=sandbox.window.prodData;
 Object.assign(catalogue.a,{nombre:'Editado',imagenUrl:'https://example.test/nueva.jpg',activo:false});
 eventTarget.dispatchEvent(new Event('sisventas:stock-catalog-changed'));
 assert.equal(updated.name,'Editado');assert.equal(updated.photo,'https://example.test/nueva.jpg');assert.equal(updated.canZero,true);
 delete catalogue.a;catalogue.b={fbKey:'otro',codigo:'P-0'};
 eventTarget.dispatchEvent(new Event('sisventas:stock-catalog-changed'));
 assert.equal(updated.review,true);assert.equal(updated.productKey,null);assert.equal(updated.inventory.general,1);
 assert.equal(requests.length,1);off();
});

test('published UI and clean stock server agree after a catalog edit and removal',{timeout:30000},async()=>{
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROMIUM||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const records={a:{general:17,enCompra:0,stockFlowRevision:1,codigo:'DEMO-A'},b:{general:4,enCompra:2,stockFlowRevision:1,codigo:'DEMO-B'}};
 const calls=[];
 const server=create({enabled:true,store:{async read(route){
   if(route==='sisventas/compras_resumen/inventario_operativo')return Object.fromEntries(Object.entries(records).map(([id,row])=>[id,Operational.summary('inventario_operativo',row)]));if(route.startsWith('sisventas/inventario_operativo/'))return structuredClone(records[route.split('/').at(-1)]??null);
   if(route.startsWith('sisventas/compras_resumen/inventario_operativo/')){
    const row=records[route.split('/').at(-1)];
    return row?Operational.summary('inventario_operativo',row):null;
   }
   if(route.startsWith('sisventas/productos/'))assert.fail('El listado compacto no debe releer fichas');
   return profile[route]??null;
 }},queryPage:async()=>assert.fail('Consulta no esperada')});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*',async route=>{
   const url=route.request().url();
   if(url==='http://127.0.0.1/stock-check')return route.fulfill({contentType:'text/html',body:'<!doctype html><main id="stock"></main>'});
   if(url==='http://127.0.0.1/stock-oficina/listar'){
    const body=route.request().postDataJSON();calls.push(body);
    return route.fulfill({json:{ok:true,...await server.list(identity,body)}});
   }
   if(url.endsWith('/demo.png')||url.endsWith('/edited.png'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW8sAAAAASUVORK5CYII=','base64')});
   return route.abort();
  });
  await page.goto('http://127.0.0.1/stock-check');
  await page.addScriptTag({content:adapterCode});
  for(const file of ["js/core/commercial-money.v1.js","js/core/inventory-balance.v1.js","js/core/inventory-balance-consumers.v1.js"])await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..',file),'utf8')});
  await page.addScriptTag({path:path.join(__dirname,'../js/modules/office-stock.js')});
  await page.evaluate(()=>{
   const uid='demo';
   Object.assign(window,{currentUserUid:uid,currentRole:'admin',fbAuth:{currentUser:{uid}},
    SISVENTAS_FUNCTIONS:{cotizadorProveedor:location.origin},
    SVServiceAuth:{headers:async()=>({'Content-Type':'application/json'})},
    permisoModulo:()=>true,tienePermiso:()=>true,SVDataReadiness:{status:()=>({ready:true})},
    esProductoManoDeObra:()=>false,prodData:{
      a:{fbKey:'a',codigo:'DEMO-A',nombre:'Producto inicial',unidad:'Unidad',imagenUrl:location.origin+'/demo.png'},
      b:{fbKey:'b',codigo:'DEMO-B',nombre:'Otro producto',unidad:'Unidad'}
    }
   });
   const adapter=SVOfficeStockAdapter.create();
   SVOfficeStock.mount(document.querySelector('#stock'),{adapter,session:adapter.session});
  });
  page.setDefaultTimeout(5000);
  const first=page.locator('article').filter({hasText:/Producto inicial|Producto editado|Stock por revisar/});
  await first.getByText('Producto inicial',{exact:true}).waitFor();
  assert.equal(await first.locator('strong').innerText(),'17 Unidad');
  assert.equal(await first.locator('img').getAttribute('src'),'http://127.0.0.1/demo.png');
  await page.evaluate(()=>{
   Object.assign(prodData.a,{nombre:'Producto editado',imagenUrl:location.origin+'/edited.png',activo:false});
   document.dispatchEvent(new Event('sisventas:stock-catalog-changed'));
  });
  await first.getByText('Producto editado',{exact:true}).waitFor();
  assert.equal(await first.locator('img').getAttribute('src'),'http://127.0.0.1/edited.png');
  assert(await first.getByRole('button',{name:'Editar cantidad de Producto editado'}).isEnabled());
  await page.evaluate(()=>{delete prodData.a;document.dispatchEvent(new Event('sisventas:stock-catalog-changed'));});
  await first.getByText('Stock por revisar',{exact:true}).waitFor();
  assert.equal(await first.locator('strong').innerText(),'Disponible por revisar');
  assert(!(await first.getByRole('button',{name:'Editar cantidad de Stock por revisar'}).isEnabled()));
  assert.equal(calls.length,1);assert.equal(calls[0].compact,true);assert.equal(records.a.general,17);assert.equal(records.a.stockFlowRevision,1);const dto=await server.list(identity,{compact:true,limit:50});assert.equal(dto.rows[0].inventory.general,17);assert.equal(dto.rows[0].inventory.stockFlowRevision,1);assert.equal(Object.hasOwn(dto.rows[0].inventory,'reservado'),false);assert.equal(dto.rows[0].inventoryState,'ready');
 }finally{await browser.close();}
});


test('real stock service keeps legacy balances under review without rewriting or advertising them as available',async()=>{const raw={general:0,reservado:2,consumido:7,asignaciones:{sale:{reservado:2}},rendicionesOT:{previous:{revision:2}}},before=structuredClone(raw),service=create({enabled:true,store:{async read(route){if(route==='sisventas/compras_resumen/inventario_operativo')return {legacy:Operational.summary('inventario_operativo',raw)};if(route==='sisventas/inventario_operativo/legacy')return structuredClone(raw);return profile[route]??null;}},queryPage:async()=>assert.fail('No catalogue scan for legacy compact review')});const result=await service.list(identity,{compact:true,limit:50});assert.equal(result.rows.length,1);assert.equal(result.rows[0].inventoryState,'legacy');assert.equal(result.rows[0].available,null);assert.equal(result.rows[0].review,true);assert.equal(result.rows[0].inventory.reservado,2);assert.deepEqual(raw,before);});
