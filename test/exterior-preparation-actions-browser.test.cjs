'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const source=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
for(const width of [390,1280])test('acciones de preparación ejecutables desde el formulario en '+width,async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>route.abort());
  await page.setContent('<body class="dark-mode"><button id="start">Abrir compra</button></body>');await page.addStyleTag({path:path.join(source,'css/app.css')});
  for(const name of ['commercial-money.v1','purchase-exterior-close-money.v1','purchase-exterior-close-plan.v1'])await page.addScriptTag({path:path.join(source,'js/core/'+name+'.js')});await page.addScriptTag({path:path.join(source,'js/modules/exterior-preparation.js')});
  await page.evaluate(()=>{
   window.currentUserUid='fixture';window.permisoModulo=()=>true;window.confirm=()=>true;window.obtenerDolarReferenciaProducto=()=>({valor:1000});window.calls=[];window.accept=false;window.pending=false;window.svConfirm=async()=>window.accept;
   window.openFixture=kind=>{
    document.querySelector('#start').focus();
    const rows=[{key:'P|0|L',code:'P',productKey:'P',description:'Producto ficticio',sourceLine:0,method:'local',needed:1,qty:1,existing:0,agreed:100,provider:'Local',providerKey:'L',baselineUnit:50,baselinePart:50,sourceQty:1,reference:{amount:100,currency:'ARS'}}],parameters={usd:1000,usdMode:'manual',usdtExchange:'manual',payment:'USD',revenue:200,baseline:50},simulator=SVExteriorPreparation.calculateDraft({rows,parameters,extras:[],chosen:'remote'});
    window.fixtureBusiness={listas_materiales:{L:{estado:'preparacion',origen:'venta',ventaFbKey:'S',items:[{linea:0,productoKey:'P',codigo:'P',cantidadNecesaria:1,descripcion:'Producto ficticio'}]}},ventas:{S:{id:'V-FICTICIA',cliente:'Cliente ficticio',subtotal:200,iva:0,total:200,descuento:0,pagos:[{id:'original'}],comisionados:['original'],items:[{productoKey:'P',cod:'P',qty:1,punit:200,sub:200,costoUnitarioCompra:50,costoTotalCompra:50,costoUnitarioPresupuestado:50,costoTotalPresupuestado:50}]}},inventario_operativo:{P:{general:5,stockFlowRevision:1,enCompra:3,operaciones:{anterior:1}}},ordenes:{}};
    window.fixtureBefore=structuredClone(window.fixtureBusiness);window.fixtureDraft=null;window.consentSnapshot=null;
    const closed=kind==='history';
    return SVExteriorPreparation.open({direct:true,joint:kind==='joint',customer:'Cliente ficticio',rows,available:()=>5,closed,closedLabel:closed?'Histórico de compra · valores conservados':undefined,saved:closed?{...simulator,exteriorAppliedAt:123,exteriorAppliedBy:'original'}:undefined,
     initial:{revenue:200,baseline:50},
     reviewClose:snapshot=>SVPurchaseExteriorClosePlan.countBusinessRecords({listKey:'L',list:fixtureBusiness.listas_materiales.L,simulator:snapshot}),
     saveDraft:async snapshot=>{calls.push('saveDraft');fixtureDraft={schema:1,flow:'exterior-direct',status:'draft',revision:(fixtureDraft?.revision||0)+1,operationId:'draft_fixture',simulator:structuredClone(snapshot)};return structuredClone(snapshot);},
     closeExteriorPurchase:async snapshot=>{
      calls.push('closeExteriorPurchase');window.consentSnapshot=structuredClone(snapshot);
      const input={listKey:'L',list:structuredClone(fixtureBusiness.listas_materiales.L),draft:structuredClone(fixtureDraft),simulator:snapshot,expectedDraftRevision:fixtureDraft?.revision||0,operationId:'close_fixture',actorUid:'fixture',stamp:100,date:'2026-12-05',sales:structuredClone(fixtureBusiness.ventas),inventory:structuredClone(fixtureBusiness.inventario_operativo),providers:{L:{activo:true,nombre:'Local'}}};input.orders=Object.fromEntries(SVPurchaseExteriorClosePlan.orderKeysFor(input).map(key=>[key,null]));const plan=SVPurchaseExteriorClosePlan.plan(input);
      for(const record of plan.records){const [,domain,key]=record.path.split('/');fixtureBusiness[domain]??={};fixtureBusiness[domain][key]=structuredClone(record.after);}fixtureDraft=structuredClone(plan.draftAfter);return{committed:true,projected:true,kind:'exterior-close',listKey:'L',operationId:'close_fixture',draftRevision:fixtureDraft.revision};
     },
     recoveryState:()=>({pending:window.pending}),resolvePending:async()=>{calls.push('resolve');window.pending=false;return{committed:true,projected:true,kind:'exterior-draft-save',listKey:'L',operationId:'recovered_fixture',draftRevision:1,simulator:structuredClone(simulator),documents:{}};}
    });
   };
  });
  await page.evaluate(()=>openFixture('confirm'));assert.equal(await page.locator('[data-save]').isDisabled(),true);await page.locator('[data-field="agreed"]').fill('125');await page.locator('[data-save]').click();assert.deepEqual(await page.evaluate(()=>calls),['saveDraft']);assert.equal(await page.evaluate(()=>JSON.stringify(fixtureBusiness)===JSON.stringify(fixtureBefore)),true);assert.equal(await page.evaluate(()=>fixtureDraft.simulator.exteriorAppliedAt),undefined);assert.equal(await page.evaluate(()=>fixtureDraft.simulator.rows[0].agreed),'125');
  await page.locator('[data-tab="summary"]').click();await page.locator('[data-confirm]').click();assert.deepEqual(await page.evaluate(()=>calls),['saveDraft']);assert.equal(await page.evaluate(()=>JSON.stringify(fixtureBusiness)===JSON.stringify(fixtureBefore)),true);await page.locator('[data-confirm]').waitFor();
  await page.evaluate(()=>{window.accept=true;});await page.locator('[data-confirm]').click();await page.locator('#py-planner').waitFor({state:'detached'});assert.deepEqual(await page.evaluate(()=>calls),['saveDraft','closeExteriorPurchase']);assert.equal(await page.evaluate(()=>document.activeElement.id),'start');
  assert.deepEqual(await page.evaluate(()=>({total:fixtureBusiness.ventas.S.total,punit:fixtureBusiness.ventas.S.items[0].punit,cost:fixtureBusiness.ventas.S.costoTotal,general:fixtureBusiness.inventario_operativo.P.general,legacy:Object.hasOwn(fixtureBusiness.inventario_operativo.P,"reservado"),revision:fixtureBusiness.inventario_operativo.P.stockFlowRevision,enCompra:fixtureBusiness.inventario_operativo.P.enCompra,orders:Object.keys(fixtureBusiness.ordenes).length,status:fixtureDraft.status})),{total:200,punit:200,cost:125,general:6,legacy:false,revision:2,enCompra:3,orders:1,status:'committed'});
  await page.evaluate(()=>{window.calls=[];window.accept=false;return openFixture('joint');});await page.locator('[data-field="agreed"]').fill('125');
  assert.equal(await page.getByRole('button',{name:/separar/i}).count(),0);
  await page.locator('[data-tab="summary"]').click();
  await page.locator('[data-confirm]').click();
  assert.deepEqual(await page.evaluate(()=>calls),[]);
  assert.equal(await page.evaluate(()=>JSON.stringify(fixtureBusiness)===JSON.stringify(fixtureBefore)),true);
  await page.locator('[data-tab="products"]').click();
  assert.equal(await page.locator('[data-field="agreed"]').inputValue(),'125');
  await page.locator('[data-save]').click();
  assert.deepEqual(await page.evaluate(()=>calls),['saveDraft']);
  assert.equal(await page.evaluate(()=>JSON.stringify(fixtureBusiness)===JSON.stringify(fixtureBefore)),true);
  assert.equal(await page.evaluate(()=>fixtureDraft.simulator.exteriorAppliedAt),undefined);
  assert.equal(await page.evaluate(()=>fixtureDraft.simulator.rows[0].agreed),'125');
  await page.evaluate(()=>{window.accept=true;});
  await page.locator('[data-tab="summary"]').click();
  await page.locator('[data-confirm]').click();
  await page.locator('#py-planner').waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>calls),['saveDraft','closeExteriorPurchase']);
  assert.equal(await page.evaluate(()=>consentSnapshot.rows[0].agreed),'125');
  await page.evaluate(()=>{window.calls=[];return openFixture('history');});assert.equal(await page.locator('[data-save],[data-confirm],[data-reconcile]').count(),0);assert.deepEqual(await page.evaluate(()=>calls),[]);await page.locator('[data-close]').click();assert.equal(await page.evaluate(()=>JSON.stringify(fixtureBusiness)===JSON.stringify(fixtureBefore)),true);
  await page.evaluate(()=>{window.calls=[];window.pending=true;return openFixture('joint');});const recovery=page.locator('[data-purchase-recovery]');assert.equal(await recovery.isVisible(),true);assert.equal(await page.getByRole('button',{name:/separar/i}).count(),0);assert.equal(await page.locator('[data-save]').isDisabled(),true);assert.equal(await page.locator('[data-field="agreed"]').isDisabled(),true);await recovery.click();await page.locator('#py-planner [role=status]').getByText(/guardada y verificada/).waitFor();assert.deepEqual(await page.evaluate(()=>calls),['resolve']);assert.equal(await page.locator('[data-field="agreed"]').isDisabled(),false);assert.equal(await page.locator('[data-close]').isVisible(),true);assert.equal(await page.evaluate(()=>JSON.stringify(fixtureBusiness)===JSON.stringify(fixtureBefore)),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
