'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const dto=require('../cotizador/commercial-models/purchase-simulator-dto.v1');
function extract(module,start,end,context,expression){
  const source=readFileSync(join(__dirname,'../js/modules',module),'utf8');
  const from=source.indexOf(start),to=source.indexOf(end,from);
  assert.ok(from>=0&&to>from);
  return vm.runInNewContext(source.slice(from,to)+'\n'+expression,context);
}
test('cambiar ARS a USD y volver conserva el precio base de 129 aunque el catálogo tenga 139',()=>{
  const {changeCurrency,capturePrice}=extract('distributor-documents.js','  const agreedPrices=','  function closeProductPicker(',{
    options:{get products(){assert.fail('El cambio de moneda consulta el catálogo');}}
  },'({changeCurrency,capturePrice})');
  const line={unitPrice:129,qty:2},record={currency:'ARS',items:[line]};
  capturePrice(line,'ARS',1000);
  changeCurrency(record,'USD',1200);
  assert.equal(line.unitPrice,0.129);
  assert.equal(record.currency,'USD');
  changeCurrency(record,'ARS',1250);
  assert.equal(line.unitPrice,129);
  assert.deepEqual(JSON.parse(JSON.stringify(record)),{currency:'ARS',items:[{unitPrice:129,qty:2}]});
  const noRate={currency:'USD',items:[{unitPrice:15}]};
  assert.throws(()=>changeCurrency(noRate,'ARS',0),/cotización/);
  assert.deepEqual(noRate,{currency:'USD',items:[{unitPrice:15}]});
});
test('Exterior conserva la oferta actual hasta recibir una verificada para el mismo producto y destino',()=>{
  const row={productKey:'p',code:'P',method:'local',agreed:37,providerKey:'old',qty:3};
  let picker;
  const open=extract('exterior-preparation.js','    function openExtraSearch(','    frame.addEventListener(\'change\'',{
    current:()=>true,busy:false,frozen:false,blocked:()=>false,extraPicker:null,stockOnly:false,owner:'actor',sessionEpoch:1,
    sessionRole:'admin',sessionPermissionRevision:1,ctx:{documentId:'list'},dirty:false,status:'',render(){},
    frame:{querySelector:()=>null},root:{abrirSelectorProductoClasico(options){picker=options;return {};}}
  },'openExtraSearch');
  open({isConnected:true},true,row,'exterior');
  assert.deepEqual({...picker.getContext()},{documentId:'list',productKey:'p',method:'exterior'});
  assert.equal(row.agreed,37);
  const changed={productKey:'p',method:'exterior',include:true,provider:'PY',providerKey:'py',agreed:25,manualPrice:false,
    offerKey:'offer',offerLink:'https://fixture.invalid/p',offerCode:'PY-4',reference:{amount:25,currency:'USD',providerKey:'py'},localReference:null};
  assert.throws(()=>picker.onAdd({}, {...changed,productKey:'other'}),/mismo producto/);
  assert.throws(()=>picker.onAdd({}, {...changed,method:'local'}),/mismo producto/);
  assert.throws(()=>picker.onAdd({}, {...changed,offerKey:''}),/mismo producto/);
  assert.equal(row.agreed,37);
  picker.onAdd({},changed);
  assert.equal(row.agreed,25);
  assert.equal(row.qty,3);
  assert.equal(row.offerCode,'PY-4');
  dto.validate({version:6,parameters:{},complete:false,rows:[row]});
});
