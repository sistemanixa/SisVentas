'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),{createRequire}=require('node:module'),{chromium}=require('playwright');
const sourceRoot=path.resolve(process.env.SV_OT_ORIGINAL_PRODUCT_SOURCE_ROOT||path.join(__dirname,'..'));
const fromSource=createRequire(path.join(sourceRoot,'index.js'));
const Picker=require('./helpers/ot-shared-picker-native.cjs');
const {start}=fromSource('./test/fixtures/commercial-full-app.cjs');
const {apply}=fromSource('./test/helpers/labor-ui-flow.cjs');
const {digest}=fromSource('./cotizador/labor-guard');
const State=fromSource('./cotizador/ot-material-state');
const otKey='legacy-207',saleKey='fixture0',rootOT='sisventas/ordenes_trabajo/'+otKey;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

async function prepareIndexes(backend){
  const sources=Object.fromEntries(fromSource('./cotizador/sale-delete-target-index').roots.map(root=>[root,backend.get(root)]));
  apply(backend.state,(await fromSource('./cotizador/sale-delete-target-index').prepare(sources,{generation:'fixture-correction-relations'})).patch);
  const lists=await fromSource('./scripts/lib/record-list-activation.cjs').scan(async reference=>backend.get(reference));
  apply(backend.state,{'sisventas/listados_resumen':lists.indexes,sv_record_list_config:{schema:1,ready:true}});
  const Operations=fromSource('./cotizador/operational-read-model'),operational={};
  for(const domain of Operations.domains){const originals=backend.get('sisventas/'+domain)||{},rows=Object.fromEntries(Object.entries(originals).map(([key,row])=>[key,Operations.summary(domain,row)]));rows._svCoverage={schema:1,ready:true,baselineCount:Object.keys(originals).length,sourceHash:digest(originals)};Operations.parseIndex(domain,rows);operational[domain]=rows;}
  apply(backend.state,{'sisventas/compras_resumen':operational,sv_operational_read_config:{schema:1,ready:true}});
  const History=fromSource('./cotizador/client-history-model');
  const records=Object.fromEntries(History.domains.map(domain=>[domain,backend.get('sisventas/'+domain)||{}]));
  const customers={clients:backend.get('sisventas/clientes'),structures:backend.get('sisventas/clientes_unificados')||{},index:backend.get('sisventas/clientes_unificados_indice')||{}};
  const owner=row=>row.responsableUid||'u';
  apply(backend.state,{...(await History.prepare({records,customers,owner,generation:'fixture-original-history'})).patch,
    ...(await fromSource('./cotizador/client-account-projections').prepare({sales:records.ventas,payments:records.pagos,customers,owner,generation:'fixture-original-account'})).patch,
    ...(await fromSource('./cotizador/commercial-pages-projections').prepare({sales:records.ventas,payments:records.pagos,owner,generation:'fixture-original-commercial',nativeCollections:true})).patch,
    sv_client_history_config:{schema:1,ready:true,writerSchema:1,generation:'fixture-original-history'},
    sv_client_accounts_config:{schema:1,ready:true,generation:'fixture-original-account'},
    sv_commercial_pages_config:{schema:1,ready:true,generation:'fixture-original-commercial',searchReady:true,searchSchema:1,nativeCollectionsReady:true,nativeCollectionsSchema:1}});
}

function seed(backend){
  const sale=backend.get('sisventas/ventas/'+saleKey);
  Object.assign(sale,{otId:otKey,otFbKey:otKey,audit:[{fecha:'2026-12-02',usuario:'Administrativo ficticio',accion:'Venta original'}]});
  const row={cod:'P-0',desc:'Producto 0',qty:1,vendida:1,cantidad:1,punit:100,sub:100,entregada:1,instalada:1,custodiaActiva:true,custodiaClasificada:true,stockPendiente:false,adicionalOT:true,origen:'adicional_ot',destinoVenta:'original',ventaDestinoFbKey:saleKey,ventaDestinoId:sale.id,agregadoEn:'2026-12-02',agregadoPor:'Administrativo ficticio'};
  const receipt=State.legacyReceiptIdentity({otKey,rowKey:'0',productKey:'p0',row});
  Object.assign(row,{stockRegistro:receipt,stockRevision:1});
  const ot={id:'OT-LEGACY-207',cliente:'Cliente ficticio',clienteFbKey:'c',ventaFbKey:saleKey,ventaId:sale.id,estado:'completada',custodiaIniciada:true,custodiaRendida:true,fechaCierre:'2026-12-02',fechaCompletada:'2026-12-02',firmaClienteUrl:'firma-ficticia-conservar',conformidadCliente:'conforme',materiales:[row],audit:[{fecha:'2026-12-02',usuario:'Administrativo ficticio',accion:'Finalizada'}]};
  const oldStock={general:1,reservado:0,consumido:3,asignaciones:{fixture0:{reservado:0,consumido:1,liberado:0},other:{reservado:0,consumido:2,liberado:0}},rendicionesOT:{[receipt]:{revision:1,instalada:1,deReserva:0,deGeneral:1,enReserva:0,ot:otKey,venta:saleKey}},custom:'inventario anterior intacto'};
  const newStock={general:5,reservado:2,consumido:0,asignaciones:{other:{reservado:2,consumido:0,liberado:0}},custom:'reservas ajenas intactas'};
  const target={...backend.get('sisventas/productos/p1'),fbKey:'p17',codigo:'P-17',nombre:'Producto 17',compraARS:37,ventaARS:150,pventa:150};
  delete target.fbKey; // UI loaders attach this decoration; the stored original has no fbKey.
  const Checklist=fromSource('./js/core/ot-checklist-model');let checklist=null;
  for(const phase of ['preparacion','instalacion','verificacion'])for(let index=0;index<({preparacion:5,instalacion:3,verificacion:6})[phase];index++)checklist=Checklist.plan(checklist,{checks:Checklist.checks({})},{phase,index,value:true,id:'fixture-check-'+phase+'-'+index,uid:'u',at:1000+index});
  apply(backend.state,{['sisventas/ventas/'+saleKey]:sale,[rootOT]:ot,'sisventas/inventario_operativo/p0':oldStock,'sisventas/inventario_operativo/p17':newStock,'sisventas/productos/p17':target,'sisventas/config/tipoCambio':{oficial:1500},'sisventas/config/preferencias':{margenProductoDefault:30},['sv_ot_checklists/'+otKey]:checklist,
    'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true,venta:true,detalle:true,productos:true},acciones:{ot:{corregirMateriales:true},ventas:{editar:true}}}});
  return {sale,ot,oldStock,newStock,receipt,checklist,target};
}

function installCommand(local){
  const {PATH,create}=fromSource('./cotizador/ot-installed-product-command');
  assert.equal(PATH,'/operaciones/ot/corregir-producto-instalado');
  const command=create({guard:local.backend.guard,store:local.backend.store,stockPlan:fromSource('./cotizador/ot-material-correction-stock-model').plan,quoteProduct:fromSource('./cotizador/commercial-models/ot-product-quote.v1').quoteProduct,enabled:true});
  const requests=[],responses=[],previous=local.server.listeners('request');
  local.server.removeAllListeners('request');
  local.server.on('request',async(req,res)=>{
    if(new URL(req.url,'http://fixture').pathname!==PATH){for(const listener of previous)listener.call(local.server,req,res);return;}
    try{
      if(req.method!=='POST')throw Object.assign(Error('Método no admitido'),{statusCode:405});
      let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)throw Object.assign(Error('Solicitud demasiado extensa'),{statusCode:400});}
      const body=JSON.parse(raw);requests.push(structuredClone(body));
      const actor=await local.backend.gateway.authorize(req),result=await command.execute(actor,body);
      responses.push({status:200,body:structuredClone(result)});res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.writeHead(200).end(JSON.stringify(result));
    }catch(error){const status=error.statusCode||503,body={ok:false,mensaje:error.message,code:error.code,...(error.svLaborAttempted===false?{svLaborAttempted:false}:{})};responses.push({status,body});res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.writeHead(status).end(JSON.stringify(body));}
  });
  return {PATH,requests,responses};
}

async function openCorrection(page){
  const button=page.getByRole('button',{name:'Cambiar producto',exact:true});await button.waitFor({state:'visible'});await button.click();await page.locator('dialog.sv-ot-original-product-correction').waitFor({state:'visible'});
}
async function choose(page,code,quantity){
  const dialog=page.locator('dialog.sv-ot-original-product-correction');await Picker.pickCorrection(page,code);await dialog.getByLabel('Cantidad correcta').fill(String(quantity));return dialog;
}
async function acknowledgedView(page,count,quantity){
  await page.waitForFunction(expected=>__moduleAudit.notes.filter(note=>note==='Producto corregido en la OT, la venta y el stock').length>=expected,count);
  await page.waitForFunction(expected=>{const row=document.querySelector('#ot-materiales tr'),cells=row?.querySelectorAll('td');return cells?.[0]?.textContent.trim()==='P-17'&&cells?.[2]?.textContent.trim()===String(expected);},quantity);
  assert.equal(await page.evaluate(()=>__moduleAudit.notes.some(note=>/not defined|ReferenceError|TypeError/.test(note))),false);
  assert.equal(await page.locator('#ot-productos-adicionales-box').isVisible(),false);
  assert.equal(await page.locator('#ot-materiales tr').count(),1);
  assert.match(await page.locator('#ot-materiales details').textContent(),/Adicional.*Agregado por.*Venta original/);
  assert.equal(await page.locator('#ot-materiales details summary').evaluate(node=>node.style.color),'var(--red)');
}

for(const width of [390,1280])test('admin corrects original installed OT product and quantity with the real command '+width,{timeout:45000},async t=>{
  const local=await start({count:1}),original=seed(local.backend);let browser,http;
  try{
    // The command adapter may not exist until the integration is frozen. This
    // test intentionally fails instead of accepting writes with a fake handler.
    http=installCommand(local);await prepareIndexes(local.backend);
    const read=async key=>local.backend.get(key)??null,Policy=fromSource('./cotizador/ot-installed-product-policy'),Quote=fromSource('./cotizador/commercial-models/ot-product-quote.v1');
    const identity={uid:'u',claims:{uid:'u'}},ref=fromSource('./cotizador/product-picker-ot-reference').create({read,readAsUser:read,queryProductsAsUser:async(field,value)=>{const products=await read('sisventas/productos');return Object.fromEntries(Object.entries(products).filter(([,product])=>product[field]===value).slice(0,2));},authorizeCorrection:actor=>Policy.authority(read,actor),quoteProduct:Quote.quoteProduct});
    const pickerReads=Picker.installRoutes(local.server,sourceRoot,{consumer:'ot-correccion',products:async()=>[{key:'p17',code:'P-17',name:'Producto 17',amount:150}],reference:body=>ref.reference(identity,body)});
    const writer=await fetch(local.url+'/js/core/sale-writer.v1.js?v=original-correction');assert.equal(writer.status,200);assert.equal(sha(Buffer.from(await writer.arrayBuffer())),sha(fs.readFileSync(path.join(sourceRoot,'js/core/sale-writer.v1.js'))));
    browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await context.newPage();page.setDefaultTimeout(7000);await page.addInitScript(()=>localStorage.setItem('nixa_dark','1'));
    await page.route('**/*',route=>route.request().url().startsWith(local.url)?route.continue():route.abort());await page.goto(local.url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);await require('./helpers/ot-point-reader-setup.cjs').installOTPointReader(page);
    await page.evaluate(()=>{__moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');fbCargarProductos();fbCargarEmpleados();showPage('ordentrabajo');svCargarDatosDePaginaActual('ordentrabajo');});
    await page.waitForFunction(()=>window._otsDatosCargados&&otData.length===1&&Object.keys(prodData||{}).length>=16&&!document.querySelector('#page-ordentrabajo.sv-data-pending'));
    await Picker.bindPicker(page);
    await page.locator('#ot-filtro-estado').selectOption({label:'Todos los estados'});await page.getByRole('button',{name:'Abrir orden de trabajo',exact:true}).click();await page.locator('#ot-wizard-301').waitFor({state:'visible'});
    await page.getByRole('button',{name:/^[✓\s]*2 Materiales$/}).click();await openCorrection(page);
    const beforeFirst=local.backend.commits.length;let dialog=await choose(page,'P-17',2);assert.deepEqual(pickerReads.slice(0,3).map(r=>r.route),['referencia-ot','verificar','verificar']);assert.equal(pickerReads[2].command.productKey,'p17');const at=performance.now();await dialog.getByRole('button',{name:'Confirmar corrección',exact:true}).click();await dialog.waitFor({state:'detached'});await acknowledgedView(page,1,2);await page.getByRole('button',{name:'Cambiar producto',exact:true}).waitFor({state:'visible'});
    t.diagnostic('Fictitious replacement ACK '+Math.round(performance.now()-at)+' ms');assert.equal(http.responses.at(-1).status,200);assert.equal(local.backend.commits.length,beforeFirst+1);
    let saved=local.backend.get(rootOT),sale=local.backend.get('sisventas/ventas/'+saleKey),oldStock=local.backend.get('sisventas/inventario_operativo/p0'),newStock=local.backend.get('sisventas/inventario_operativo/p17');
    assert.equal(saved.materiales[0].productoKey,'p17');assert.equal(saved.materiales[0].qty,2);assert.equal(saved.materiales[0].entregada,2);assert.equal(saved.materiales[0].instalada,2);assert.equal(sale.items[0].qty,2);assert.equal(sale.items[0].punit,150);assert.equal(sale.items[0].costoUnitarioCompra,37);assert.equal(sale.total,1800);assert.deepEqual(sale.items.slice(1),original.sale.items.slice(1));
    assert.equal(oldStock.general,2);assert.equal(oldStock.consumido,2);assert.equal(newStock.general,3);assert.equal(newStock.consumido,2);assert.equal(newStock.reservado,2);assert.deepEqual(oldStock.asignaciones.other,original.oldStock.asignaciones.other);assert.deepEqual(newStock.asignaciones.other,original.newStock.asignaciones.other);assert.equal(newStock.asignaciones.fixture0.reservado,0);
    assert.equal(saved.estado,'completada');for(const field of ['firmaClienteUrl','fechaCierre','fechaCompletada','custodiaIniciada','custodiaRendida'])assert.deepEqual(saved[field],original.ot[field]);assert.deepEqual(local.backend.get('sv_ot_checklists/'+otKey),original.checklist);
    await page.locator('#ot-materiales').scrollIntoViewIfNeeded();await page.screenshot({path:'C:/SisVentas/tmp/ot-original-product-save-'+width+'.png'});
    await openCorrection(page);dialog=page.locator('dialog.sv-ot-original-product-correction');await dialog.getByLabel('Cantidad correcta').fill('3');await dialog.getByRole('button',{name:'Confirmar corrección',exact:true}).click();await dialog.waitFor({state:'detached'});await acknowledgedView(page,2,3);await page.getByRole('button',{name:'Cambiar producto',exact:true}).waitFor({state:'visible'});
    assert.equal(local.backend.commits.length,beforeFirst+2);saved=local.backend.get(rootOT);sale=local.backend.get('sisventas/ventas/'+saleKey);newStock=local.backend.get('sisventas/inventario_operativo/p17');assert.equal(saved.materiales[0].qty,3);assert.equal(saved.materiales[0].instalada,3);assert.equal(sale.items[0].punit,150);assert.equal(sale.items[0].costoUnitarioCompra,37);assert.equal(sale.items[0].costoTotalCompra,111);assert.equal(sale.total,1950);assert.equal(newStock.general,2);assert.equal(newStock.consumido,3);assert.equal(newStock.reservado,2);assert.equal(newStock.asignaciones.fixture0.reservado,0);assert.deepEqual(sale.items.slice(1),original.sale.items.slice(1));
    assert.deepEqual(Object.keys(local.backend.get('sisventas/ordenes_trabajo')),[otKey]);assert.deepEqual(Object.keys(local.backend.get('sisventas/ventas')),[saleKey]);assert.deepEqual(local.backend.get('sv_ot_checklists/'+otKey),original.checklist);
    const committed=local.backend.commits.length,first=http.requests[0],replay=await fetch(local.url+http.PATH,{method:'POST',headers:{Authorization:'Bearer fixture-token','Content-Type':'application/json'},body:JSON.stringify(first)});assert.equal(replay.status,200);assert.equal((await replay.json()).operationId,first.id);assert.equal(local.backend.commits.length,committed);
    await openCorrection(page);dialog=page.locator('dialog.sv-ot-original-product-correction');await dialog.getByLabel('Cantidad correcta').fill('4');const beforeDenied=local.backend.get('sisventas');local.backend.state.sv_permisos.admin.acciones.ot.corregirMateriales=false;await dialog.getByRole('button',{name:'Confirmar corrección',exact:true}).click();await dialog.getByRole('alert').waitFor({state:'visible'});assert.equal(local.backend.commits.length,committed);assert.deepEqual(local.backend.get('sisventas'),beforeDenied);assert.equal(http.responses.at(-1).status,403);const requestsBeforeRole=http.requests.length;
    await page.evaluate(()=>{currentRole='administrativo';document.dispatchEvent(new CustomEvent('sisventas:role-changed'));});await dialog.waitFor({state:'detached'});assert.equal(http.requests.length,requestsBeforeRole);assert.equal(local.backend.direct.length,0);assert.equal(await page.locator('body').evaluate(element=>element.scrollWidth>innerWidth),false);
    await page.locator('#ot-materiales').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>otActualId),null);
  }catch(error){t.diagnostic(JSON.stringify({commits:local.backend.commits.length,businessKeys:Object.keys(local.backend.get('sisventas/ordenes_trabajo')||{}),responses:http?.responses,requests:http?.requests}));if(browser)t.diagnostic(JSON.stringify(await browser.contexts()[0].pages()[0].evaluate(()=>({notes:__moduleAudit.notes,role:currentRole,uid:currentUserUid,auth:fbAuth.currentUser?.uid,ot:otActualId,alerts:[...document.querySelectorAll('dialog [role=alert]')].map(node=>node.textContent)}))));throw error;
  }finally{await browser?.close();local.server.closeAllConnections();await new Promise(resolve=>local.server.close(resolve));}
});
