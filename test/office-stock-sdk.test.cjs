'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('Stock por SDK: un update, historial y espejo sin sobrescribir reservas',async()=>{
 const state={'sisventas/productos/p':{codigo:'P-1',unidad:'unidad'},'sisventas/inventario_operativo/p':{general:5,reservado:3,_svReadRevision:4}};
 const writes=[];
 const window={currentRole:'administrativo',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},permisoModulo:()=>true,tienePermiso:()=>true,esProductoManoDeObra:()=>false,
  SISVENTAS_FUNCTIONS:{officeStockSDK:1},SVOfficeStockAdjustment:require('../js/core/office-stock-adjustment.js'),crypto:require('node:crypto'),fbRef:(_,k)=>k,
  fbGet:async k=>({val:()=>state[k]??null}),fbUpdate:async(_,patch)=>writes.push(patch)};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/office-stock-adapter.js'),'utf8'),{window});
 const init=fs.readFileSync(require.resolve('../js/core/firebase.js'),'utf8');
 const hook=init.match(/window\.SVOfficeStockAdapter\?\.install\([^;]+;/)[0];
 assert.ok(init.indexOf(hook)<init.indexOf('window.SVLaborWrites.install('));
 vm.runInNewContext(hook,{window,ref:window.fbRef});
 window.fbUpdate=()=>{throw Error('No usar el adaptador laboral para este conteo')};
 const svc=window.SVOfficeStockAdapter.create(),d=await svc.detail('p');
 const cmd={id:window.crypto.randomUUID(),productKey:'p',quantity:'6',reason:'Ingreso',expectedHash:d.expectedHash};
 const out=await svc.save(cmd);
 assert.equal(out.inventory.general,6);assert.equal(out.inventory.reservado,3);
 await assert.rejects(svc.save(cmd));assert.equal(writes.length,1);
 const change=writes[0],base='sisventas/inventario_operativo/p/';
 assert.equal(change[base+'general'],6);assert.equal(change[base+'_svReadRevision'],5);
 assert.equal(change['sisventas/compras_resumen/inventario_operativo/p/general'],6);
 assert.equal(change[base+'ajustesConteo/'+cmd.id].cantidadAnterior,5);
 assert.equal(Object.keys(change).length,7);assert.ok(!Object.hasOwn(change,base+'reservado'));
});
