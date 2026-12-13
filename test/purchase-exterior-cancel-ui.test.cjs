'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=process.env.SV_STOCK_SOURCE_ROOT||path.resolve(__dirname,'..');
const UI=require('../js/core/purchase-exterior-cancel-ui.v1.js'),Local=require(path.join(root,'js/core/purchase-exterior-local-preparation.v1.js')),Cancel=require(path.join(root,'js/core/purchase-preparation-cancel-clean.v1.js')),Digest=require(path.join(root,'js/core/stock-model-digest.js'));
function fixture(complete=true){const reads=[],list={estado:'preparacion',origen:'stock_paraguay',items:[{costoUnitario:37}],ordenesIds:[]};let coverage=0;const local=Local.create({preparation:{plan(){}},cancellation:Cancel,digest:Digest.sourceDigest,readFresh:async p=>{reads.push(p);return list;},capture:()=>({uid:'actor'}),current:()=>true,orderCoverage:async({listKeys})=>{coverage++;return {complete,listKeys,orders:{}};}}),adapter=UI.create({planner:local,capture:()=>({uid:'actor'}),current:()=>true,operationId:()=>'op',now:()=>1});return {adapter,reads,list,coverage:()=>coverage};}
function scoped(adapter,hostname="localhost",preview=true,previous=()=>assert.fail("No descarte previo ni fallback remoto")){const src=fs.readFileSync(process.env.SV_PURCHASE_UI_PATH||path.join(root,'js/modules/purchase-orders.js'),'utf8'),start=src.indexOf('  async function cancelExteriorPreparationScoped('),end=src.indexOf('  const cancellationsInFlight=',start);assert.ok(start>=0&&end>start);const c={window:{location:{hostname},SVExteriorCancelPreview:preview,currentUserUid:'actor',SVPurchaseExteriorCancellation:adapter},state:{lists:[{fbKey:'l'}]},runExteriorDirect:previous};vm.createContext(c);vm.runInContext(src.slice(start,end),c);return ()=>c.cancelExteriorPreparationScoped('l','actor','Actor',1,()=>{},0);}
test('UI conecta plan real y cobertura; bloquea escritura mientras falta composición',async()=>{const f=fixture(),before=structuredClone(f.list);await assert.rejects(scoped(f.adapter)(),/composición atómica/);assert.equal(f.coverage(),1);assert.deepEqual(f.reads,['sisventas/listas_materiales/l']);assert.deepEqual(f.list,before);});
test('cobertura incompleta impide continuar y no cae al descarte anterior',async()=>{const f=fixture(false);await assert.rejects(scoped(f.adapter)(),/cobertura/);assert.equal(f.coverage(),1);});
test('dependencia ausente falla cerrado antes de cancelar',async()=>{await assert.rejects(scoped(undefined)(),/todavía no está habilitada/);});

test('fuera de la vista previa local se mantiene el contrato previo',async()=>{
 for(const [host,flag] of [['localhost',false],['app.fixture.invalid',true]]){
  const adapter={cancel:assert.fail};
  const previous=(kind,row,extra,revision)=>[kind,row.fbKey,extra,revision];
  assert.deepEqual(await scoped(adapter,host,flag,previous)(),['discardDraft','l',undefined,0]);
 }
});
