'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {join}=require('node:path');
const {createProductPicker}=require('../js/core/product-picker');
const {exterior}=require('../js/core/product-picker-bindings');
const {functionSource}=require('./helpers/app-functions.cjs');
const {createDocument,Element}=require('./helpers/exterior-tabs-dom.cjs');

function fixture({missing=false}={}){
  const source=fs.readFileSync(join(__dirname,'../js/modules/exterior-preparation.js'),'utf8');
  function slice(from,to){
    const start=source.indexOf(from),end=source.indexOf(to,start+from.length);
    assert(start>=0&&end>start);return source.slice(start,end);
  }
  let focused=0,renders=0,saves=0,reads=0,session;
  const document=createDocument(),opener=document.createElement('button');document.body.appendChild(opener);
  if(!Element.prototype.getBoundingClientRect)Element.prototype.getBoundingClientRect=function(){return{left:10,right:310,top:10,bottom:50,width:300,height:40};};
  if(!Element.prototype.insertAdjacentHTML)Element.prototype.insertAdjacentHTML=function(_,html){const holder=this.doc.createElement('div');holder.innerHTML=html;for(const child of [...holder.children])this.appendChild(child);};
  const returnedFocus={focus(options){assert.deepEqual({...options},{preventScroll:true});focused++;}};
  const rows=[{code:'VENTA',qty:3}],d={rows,extras:[]};
  const stale={key:'P',code:'P-3',description:'Producto ficticio',providers:[{proveedorKey:'S',nombre:'Proveedor ficticio',exterior:false,activo:true,disponible:true,costo:10}]};
  const fresh={...stale,providers:[{...stale.providers[0],costo:294058}]};
  const notices=[];
  const c={owner:'fixture-user',sessionRole:'admin',sessionEpoch:1,sessionPermissionRevision:2,current:()=>true,
    busy:false,frozen:false,readOnly:false,reopenRequired:false,projectionPending:false,projectionError:false,
    dirty:false,status:'',extraSequence:0,extraPicker:null,stockOnly:true,d,ctx:{documentId:'stock-list',catalog:[stale],async readCatalogProduct(key){reads++;assert.equal(key,'P');if(missing)throw Object.assign(Error('El producto no está disponible.'),{code:'SV_PRODUCT_PICKER_UNAVAILABLE'});return structuredClone(fresh);},saveDraft(){saves++;}},
    render(){renders++;},frame:{querySelector:()=>returnedFocus},Date:{now:()=>123},
    document,prodData:{},console,setTimeout,clearTimeout,_svManualClassicContext:null,_svLegacySelection:null,_svLegacyReviewOpen:false,_svProductSelection:null,_prodDropTR:null,_prodDropScrollBaseline:new WeakMap(),_busqAvanzTR:null,_busqAvanzTimer:null,
    escapeHTML:String,imagenProductoItemHTML:()=>'',notify(message){notices.push(message);},num:v=>Number(v)||0,
    root:{prodData:{},innerWidth:1280,innerHeight:900,SVProductSelector:{openClassicSession(){throw Error('El catálogo instantáneo no debe iniciar búsqueda remota.');}}}};
  c.window=c.root;
  vm.createContext(c);
  for(const name of ['_svClassicProducts','_svFinishClassicContext','_svClassicLayerZ','abrirSelectorProductoClasico','_svRunClassicVerification','_svClassicResultHTML','_svRenderClassicResults','_svSelectClassicResult','_crearDropGlobal','abrirSelectorProducto','_renderDropGlobal','cerrarBusquedaAvanzada','_svCancelLegacySelection','_svCloseProductSelection'])vm.runInContext(functionSource(name),c);
  c.root.abrirSelectorProductoClasico=c.abrirSelectorProductoClasico;
  vm.runInContext(slice('  function currentLocalReference(','  function productProviders(')+slice('  function selectProvider(','  function selectExterior('),c);
  vm.runInContext(slice('    const ownRecovery=()=>','    const mayClosePurchase=')+
    slice('    function openExtraSearch(','    frame.addEventListener(\'change\''),c);
  async function add(){
    c.openExtraSearch(opener,false);
    session=c._svManualClassicContext?.session;
    if(!session)return null;
    await new Promise(setImmediate);
    try{const result=await c._svSelectClassicResult(document.getElementById('prod-drop-list').querySelector('[data-classic-result]'));return result;}
    finally{session.close();session=null;}
  }
  return {c,d,rows,add,notices,counts:()=>({focused,renders,saves,reads})};
}
test('seleccionar agrega sólo a stock y devuelve el foco sin guardar ni alterar la venta',async()=>{
  const t=fixture(),before=structuredClone(t.rows);
  assert.equal((await t.add()).status,'added');assert.equal(t.d.rows,t.rows);assert.deepEqual(t.rows,before);
  assert.equal(t.d.extras.length,1);const row=t.d.extras[0];
  assert.equal(row.destination,'stock');assert.equal(row.agreed,294058);assert.equal(row.localReference.amount,294058);
  assert.equal(t.c.ctx.catalog[0].providers[0].costo,294058);assert.equal(row.localReference.capturedAt,123);assert.equal(row.localReference.capturedBy,'fixture-user');assert.equal(t.c.dirty,true);
  assert.deepEqual(t.counts(),{focused:1,renders:1,saves:0,reads:1});
});
test('altas consecutivas en el mismo milisegundo tienen identidad propia sin fusionar cantidades',async()=>{
  const t=fixture();await t.add();await t.add();
  assert.equal(t.d.extras.length,2);assert.notEqual(t.d.extras[0].key,t.d.extras[1].key);
  assert.ok(t.d.extras.every(row=>row.qty===1&&row.destination==='stock'));
  assert.deepEqual(t.counts(),{focused:2,renders:2,saves:0,reads:2});
});
test('compra cerrada, guardado en curso o producto ausente no agregan ni guardan',async()=>{
  for(const mode of ['frozen','busy','missing']){
    const t=fixture({missing:mode==='missing'});
    if(mode==='missing'){assert.equal((await t.add()).status,'error');assert.deepEqual(t.notices,['El producto no está disponible.']);}
    else{t.c[mode]=true;assert.equal(await t.add(),null);}
    assert.equal(t.d.extras.length,0);assert.equal(t.c.dirty,false);
    assert.deepEqual(t.counts(),{focused:0,renders:0,saves:0,reads:mode==='missing'?1:0});
  }
});
test('barreras reales de proyección y recuperación impiden agregar sin efectos',async()=>{
  for(const mode of ['reopenRequired','projectionPending','projectionError','recoveryPending','recoveryUnavailable']){
    const t=fixture();
    if(mode==='recoveryPending'){t.c.ctx.resolvePending=()=>{};t.c.ctx.recoveryState=()=>({pending:true});}
    else if(mode==='recoveryUnavailable'){t.c.ctx.direct=true;t.c.ctx.recoveryState=()=>({unavailable:true});}
    else t.c[mode]=true;
    assert.equal(await t.add(),null);assert.equal(t.d.extras.length,0);assert.equal(t.c.dirty,false);
    assert.deepEqual(t.counts(),{focused:0,renders:0,saves:0,reads:0});
  }
});
test('el buscador abre sin lectura y descarta el precio recibido si cambia la preparación',async()=>{
  const t=fixture();let resolve;
  t.c.ctx.readCatalogProduct=()=>new Promise(done=>{resolve=done;});
  const pending=t.add();await new Promise(setImmediate);
  assert.equal(typeof resolve,'function');assert.equal(t.d.extras.length,0);
  t.c.current=()=>false;
  resolve({key:'P',code:'P-3',description:'Producto ficticio',providers:[{proveedorKey:'S',nombre:'Proveedor ficticio',exterior:false,costo:999}]});
  await pending;assert.equal(t.d.extras.length,0);assert.equal(t.c.dirty,false);
  assert.equal(t.c.ctx.catalog[0].providers[0].costo,10);assert.equal(t.counts().saves,0);
});
