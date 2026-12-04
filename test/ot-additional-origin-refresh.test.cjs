'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
test('adicionales de reclamo revalidan origen retirado al abrir sin borrar el carrito',async()=>{
 let resolve,calls=0,updates=0;const ot={fbKey:'ot-fiction',origen:'reclamo',ventaFbKey:'sale-fiction'},modal={style:{display:'flex'}};
 const c=load({otActualId:ot.fbKey,document:{getElementById:()=>modal},SVOTSaleOrigin:{open:actual=>{assert.equal(actual,ot);calls++;return new Promise(r=>resolve=r);}},otActualizarAccionesDestinoAdicional:()=>updates++},['otCargarVentaDestinoAdicional']);
 const task=c.otCargarVentaDestinoAdicional(ot);assert.equal(calls,1);assert.equal(updates,0);resolve();await task;assert.equal(updates,1);
 const late=c.otCargarVentaDestinoAdicional(ot);c.otActualId='other';resolve();await late;assert.equal(updates,1);
});
test('destino pendiente o denegado no se presenta como venta inexistente',()=>{
 for(const status of ['unrequested','loading','error','restricted','missing']){
 const button={},ot={fbKey:'ot-fiction'};const c=load({otData:[ot],otActualId:ot.fbKey,_otGuardandoDestinoAdicional:false,otBuscarVentaOrigen:()=>null,_buscarVentaCanonicaReclamo:()=>null,SVOTSaleOrigin:{state:()=>({status})},document:{getElementById:id=>id==='ot-btn-venta-original'?button:null},otEstaCerrada:()=>false},['otActualizarAccionesDestinoAdicional']);
 c.otActualizarAccionesDestinoAdicional();assert.equal(button.disabled,true);assert.equal(button.title.includes('no tiene'),status==='missing');
 }
});
