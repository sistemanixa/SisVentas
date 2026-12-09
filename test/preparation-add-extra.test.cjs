'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {join}=require('node:path');
const {createProductPicker}=require('../js/core/product-picker');
const {exterior}=require('../js/core/product-picker-bindings');

function fixture({missing=false}={}){
  const source=fs.readFileSync(join(__dirname,'../js/modules/exterior-preparation.js'),'utf8');
  function slice(from,to){
    const start=source.indexOf(from),end=source.indexOf(to,start+from.length);
    assert(start>=0&&end>start);return source.slice(start,end);
  }
  let focused=0,renders=0,saves=0,reads=0,session;
  const opener={isConnected:true};
  const returnedFocus={focus(options){assert.deepEqual({...options},{preventScroll:true});focused++;}};
  const rows=[{code:'VENTA',qty:3}],d={rows,extras:[]};
  const quote={amount:294058,currency:'ARS',basis:'unit-cost'};
  const product={productKey:'P',offerKey:'offer_S',code:'P-3',name:'Producto ficticio',unit:'Unidad'};
  const verified={selection:{productKey:'P',offerKey:'offer_S'},code:product.code,name:product.name,unit:product.unit,quote,checkedAt:123,
    incorporation:{providerKey:'S',providerName:'Proveedor ficticio',method:'local',priceDate:'',converted:false,offerLink:null,offerCode:null,
      localReference:{amount:294058,currency:'ARS',providerKey:'S',providerName:'Proveedor ficticio',priceDate:''}}};
  const core=createProductPicker({
    quotePolicyByConsumer:{'compra-exterior':{quotePolicy:'required',bases:['unit-cost'],currencies:['ARS']}},
    incorporationByConsumer:{'compra-exterior':exterior},
    source:{
      async search(){reads++;return {items:[{...product,indicativeQuote:quote}]};},
      async verify(request){
        reads++;
        assert.equal(request.productKey,'P');assert.equal(request.offerKey,'offer_S');
        assert.equal(request.context.options.documentId,'stock-list');
        if(missing)throw Object.assign(Error('El producto no está disponible.'),{code:'SV_PRODUCT_PICKER_UNAVAILABLE'});
        return verified;
      }
    }
  });
  const c={owner:'fixture-user',sessionRole:'admin',sessionEpoch:1,sessionPermissionRevision:2,current:()=>true,
    busy:false,frozen:false,readOnly:false,reopenRequired:false,projectionPending:false,projectionError:false,
    dirty:false,status:'',extraSequence:0,extraPicker:null,stockOnly:true,d,ctx:{documentId:'stock-list',saveDraft(){saves++;}},
    render(){renders++;},frame:{querySelector:()=>returnedFocus},Date:{now:()=>123},
    root:{SVProductSelector:{open(options){session=core.openProductPicker(options);return session;}}}};
  vm.createContext(c);
  vm.runInContext(slice('    const ownRecovery=()=>','    const mayClosePurchase=')+
    slice('    function openExtraSearch(','    frame.addEventListener(\'change\''),c);
  async function add(){
    c.openExtraSearch(opener,false);
    if(!session)return null;
    const result=await session.search('producto');
    try{return await session.select(result.items[0].resultRef);}
    finally{session.close();session=null;}
  }
  return {c,d,rows,add,counts:()=>({focused,renders,saves,reads})};
}
test('seleccionar agrega sólo a stock y devuelve el foco sin guardar ni alterar la venta',async()=>{
  const t=fixture(),before=structuredClone(t.rows);
  assert.equal((await t.add()).status,'added');assert.equal(t.d.rows,t.rows);assert.deepEqual(t.rows,before);
  assert.equal(t.d.extras.length,1);const row=t.d.extras[0];
  assert.equal(row.destination,'stock');assert.equal(row.agreed,294058);assert.equal(row.localReference.amount,294058);
  assert.equal(row.localReference.capturedAt,123);assert.equal(row.localReference.capturedBy,'fixture-user');assert.equal(t.c.dirty,true);
  assert.deepEqual(t.counts(),{focused:1,renders:1,saves:0,reads:2});
});
test('altas consecutivas en el mismo milisegundo tienen identidad propia sin fusionar cantidades',async()=>{
  const t=fixture();await t.add();await t.add();
  assert.equal(t.d.extras.length,2);assert.notEqual(t.d.extras[0].key,t.d.extras[1].key);
  assert.ok(t.d.extras.every(row=>row.qty===1&&row.destination==='stock'));
  assert.deepEqual(t.counts(),{focused:2,renders:2,saves:0,reads:4});
});
test('compra cerrada, guardado en curso o producto ausente no agregan ni guardan',async()=>{
  for(const mode of ['frozen','busy','missing']){
    const t=fixture({missing:mode==='missing'});
    if(mode==='missing')await assert.rejects(t.add(),{code:'SV_PRODUCT_PICKER_UNAVAILABLE'});
    else{t.c[mode]=true;assert.equal(await t.add(),null);}
    assert.equal(t.d.extras.length,0);assert.equal(t.c.dirty,false);
    assert.deepEqual(t.counts(),{focused:0,renders:0,saves:0,reads:mode==='missing'?2:0});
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
