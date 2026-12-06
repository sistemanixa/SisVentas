const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../js/modules/purchase-orders.js'),'utf8');
test('reunir excluye instaladas, garantía y ventas ausentes conservando bloqueos',()=>{
  let sale={estadoInst:'pendiente_inst'};
  const context={exteriorDraftStatus:()=>null,saleRef:()=>sale,materialListLocked:list=>!!list.locked,balanceFinalizado:list=>!!list.finished};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('  function jointEligible('),source.indexOf('  function jointSaleFingerprint(')),context);
  const list={ventaFbKey:'sale'};
  assert.equal(context.jointEligible(list),true);
  for(const status of ['instalado','con_garantia',' Instalado ']){sale={estadoInst:status};assert.equal(context.jointEligible(list),false);}
  sale={estadoInst:'en_instalacion'};
  assert.equal(context.jointEligible(list),true);
  for(const property of ['locked','finished','compraConjuntaId','stockExistenteReservado','splitBase','splitManifest'])assert.equal(context.jointEligible({...list,[property]:true}),false);
  sale=null;
  assert.equal(context.jointEligible(list),false);
});

test('una preparación descartada vuelve a reunir sólo si sigue pendiente y sin movimientos',()=>{
  const c={exteriorDraftStatus:()=> 'discarded',saleRef:()=>({estadoInst:'pendiente_inst'}),materialListLocked:l=>!!l.compraConfirmacion,balanceFinalizado:()=>true};vm.createContext(c);vm.runInContext(source.slice(source.indexOf('  function jointEligible('),source.indexOf('  function jointSaleFingerprint(')),c);const list={ventaFbKey:'sale',estado:'preparacion'};assert.equal(c.jointEligible(list),true);for(const delta of [{estado:'cerrada'},{estado:'recibida'},{compraConfirmacion:{}},{compraConjuntaId:'active'},{splitBase:{}}])assert.equal(c.jointEligible({...list,...delta}),false);
});
