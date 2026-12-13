'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {fixture,until}=require('./helpers/v4-sale-advance.fixture.cjs'),{load}=require('./helpers/app-functions.cjs');
function fullForm(root,{clock=1000000}={}){
 const original=fs.readFileSync(require.resolve('./consumer-final-sale-editor.test.cjs'),'utf8').replace(/\r\n/g,'\n'),start=original.indexOf('function fixture('),end=original.indexOf('\n}\n',start)+2;
 assert(start>=0&&end>start);
 const nativeRequire=require,form=vm.runInNewContext(original.slice(start,end)+';fixture({editing:false});',{load,require:nativeRequire,clone:structuredClone}),notices=[],saved=[],timers=[];let reservations=0;
 const attempted=[];const keep={fbGuardarVenta:root.fbGuardarVenta,SVSaleCosts:root.SVSaleCosts,SVCommercialDocument:root.SVCommercialDocument},document=root.document;
 for(const [key,value]of Object.entries(form.c))if(!['window','fbGuardarVenta','SVCommercialDocument'].includes(key))root[key]=value;
 root.window=root;Object.assign(root,keep);root.fbGuardarVenta=(record,...args)=>{attempted.push(structuredClone(record));return keep.fbGuardarVenta(record,...args);};root.document.addEventListener=document.addEventListener.bind(document);root.document.dispatchEvent=document.dispatchEvent?.bind(document)||(()=>true);root.document.removeEventListener=document.removeEventListener?.bind(document);
 root.currentUserUid='u';root.currentRole='admin';root.currentUser='Administrador ficticio';root.ventasList=[];
 root.notify=m=>notices.push(m);root.setTimeout=fn=>(timers.push(fn),timers.length);root.clearTimeout=()=>{};
 const RealDate=Date;root.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}};
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/commercial-document-controls.js'),'utf8'),root);root.SVCommercialDocument.dateChoice=async()=>({value:'2026-12-13'});
 root.reservarSiguienteVentaId=async()=>{reservations++;return 'V-RESERVED-'+clock;};
 root.mostrarConfirmacionVenta=(record,key)=>saved.push({record:structuredClone(record),key});
 root.iniciarNuevaVenta=()=>{};root.registrarActividad=()=>{};root.svDrafts={complete(){}};
 const row=root.document.querySelectorAll('#det-body tr')[0];row.dataset.itemComercial=JSON.stringify({productoFbKey:'fixture-product',cod:'P-TEST',costoUnitarioCompra:40,costoTotalCompra:80,costoUnitarioPresupuestado:40,costoVersion:1,costoOrigen:'catalogo_verificado',costoCapturadoEn:1000});
 load(root,['_ventaEsConsumidorFinalGenerico','fechaVentaTimestamp','fechaVentaOrdenISO','confirmarVenta']);require('./helpers/sale-save-points-fixture.cjs')(root,{products:[{fbKey:'fixture-product',codigo:'P-TEST',activo:true,unidad:'Unidad'}]});return{root,notices,saved,timers,attempted,reservations:()=>reservations,runConfirmation(){timers.at(-1)?.();}};
}
test('complete new-sale confirmation rebuild after reload keeps creation identity and economics',async()=>{
 const f=await fixture(),one=f.host(),a=fullForm(one.root,{clock:1000000});f.lose('/laboral/escritura');const sending=a.root.confirmarVenta();const pending=await until(a.root,()=>{if(a.notices.some(n=>n.startsWith('No se pudo guardar')))throw Error(a.notices.join('|'));return a.root.SVLaborWriteRecovery.state();});a.root.SVLaborWriteRecovery.clear();await sending;
 const first=Object.entries(f.backend.get('sisventas/ventas')).find(([key])=>key!=='historic');assert(first,'first full form really committed');assert.equal(a.reservations(),1);
 const two=f.host(),b=fullForm(two.root,{clock:2000000});await two.root.SVLaborWriteRecovery.check(pending.id);await b.root.confirmarVenta();b.runConfirmation();
 assert.equal(a.attempted[0].ts,1000000);assert.equal(b.attempted[0].ts,2000000);assert.equal(b.attempted[0].id,'');assert.equal(b.attempted[0].fbKey,undefined);assert.equal(b.reservations(),0,'recovery reserves no second number');assert.equal(f.backend.commits.length,1,b.notices.join('|'));assert.equal(Object.keys(f.backend.get('sisventas/ventas')).length,2);assert.equal(b.saved.length,1,b.notices.join('|'));assert.equal(b.saved[0].key,first[0]);assert.equal(b.saved[0].record.id,first[1].id);assert.equal(b.saved[0].record.ts,first[1].ts);assert.equal(b.saved[0].record.items[0].costoTotalCompra,80);assert.deepEqual(f.backend.get('sisventas/inventario_operativo/product'),{general:7.25,enCompra:2,stockFlowRevision:3,costoReferenciaStock:{unit:37}});await b.root.SVFinancialCommands.register(f.advance(first[0]));assert.equal(f.backend.commits.length,2);assert.equal(f.backend.get('sisventas/ventas/'+first[0]+'/totalPagado'),100.25);assert.equal(Object.keys(f.backend.get('sisventas/pagos')).length,1);
});




test('two completed full forms with identical commercial fields create distinct legitimate sales',async()=>{const f=await fixture(),a=fullForm(f.host().root,{clock:3000000});await a.root.confirmarVenta();a.runConfirmation();assert.equal(a.saved.length,1,a.notices.join('|'));const b=fullForm(f.host().root,{clock:4000000});await b.root.confirmarVenta();b.runConfirmation();assert.equal(b.saved.length,1,b.notices.join('|'));assert.notEqual(a.saved[0].key,b.saved[0].key);assert.notEqual(a.saved[0].record.id,b.saved[0].record.id);assert.equal(f.backend.commits.length,2);assert.equal(Object.keys(f.backend.get('sisventas/ventas')).length,3);assert.equal(a.saved[0].record.items[0].costoTotalCompra,80);assert.equal(b.saved[0].record.items[0].costoTotalCompra,80);assert.equal(f.backend.get('sisventas/inventario_operativo/product/general'),7.25);});
