const test=require('node:test'),assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs');
{const v='v3';
const s=fs.readFileSync(__dirname+'/../'+fs.readFileSync(__dirname+'/../index.html','utf8').match(/js\/app\.v[\d.]+\.js/)[0],'utf8').replaceAll('\r','');
const start=s.indexOf('async function _svCargaOperacion_otConfirmarProductosAdicionales()'),code=s.slice(start,s.indexOf('\n}',start)+2);
for(const [origin,enabled,expected] of [['reclamo',true,true],['reclamo',false,false],['venta',true,false]]) test(v+' '+origin+' '+enabled,async()=>{
let calls=0,old=0,refresh=0;
const ot={fbKey:'key',id:'OT-999',materiales:[]},ctx={otActualId:ot.id,otData:[ot],_otCarritoAdicional:[{}],_otGuardandoDestinoAdicional:false,document:{getElementById:()=>({checked:true})},fbDB:{},otPuedeCorregirProductos:()=>true,otBuscarVentaOrigen:()=>({fbKey:'v'}),otEstaCerrada:()=>false,tienePermiso:()=>true,otResolverOrigen:()=>origin,otMaterialesConAdicionales:()=>[{cod:'a',qty:1},{cod:'b',qty:20}],otDetalleCarritoAdicional:()=>'',otActualizarAccionesDestinoAdicional(){},SISVENTAS_FUNCTIONS:{otAdditionalInstalled:enabled},otCustodiaEsMaterialControlable:()=>true,otGuardarCorreccionProductos:async(...args)=>{calls++;assert.equal(args[4].instalar,expected)},otCustodiaRegistrarAdicionalesInstalados:async()=>old++,fbRef:(_,p)=>p,fbGet:async()=>{refresh++;return{val:()=>({id:ot.id,materiales:[{instalada:1},{instalada:20}]})}},otFinalizarCargaAdicional(){},notify:assert.fail};ctx.window=ctx;
await vm.runInNewContext(code+'\n_svCargaOperacion_otConfirmarProductosAdicionales()',ctx);
assert.deepEqual([calls,old,refresh],[1,+!expected,+expected]);if(expected)assert.equal(ot.materiales[1].instalada,20);
});
}
