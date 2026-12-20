'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const render=new vm.Script('('+functionSource('imprimirRecibo')+')()');
function receipt(delta={},sale=null){
 const payment=Object.freeze({fbKey:'payment0',ventaId:'V-FIXTURE-0',ventaFbKey:'fixture0',monto:20,fecha:'2026-12-20',...delta});
 const window={_ultimoPago:payment,_ultimoPagoVigente:()=>true,_ultimoPagoVenta:sale,fbAuth:{}};
 let html='';
 render.runInNewContext({window,document:{getElementById:()=>null},logoImpresionActualUrl:()=>'',escapeHTML:v=>String(v??'').replaceAll('<','&lt;'),nombreClienteVigente:()=> 'Demo',formatoMedioPago:String,_cobroAbrirRecibo:h=>{html=h}});
 assert.equal(window._ultimoPago,payment);
 return {label:html.match(/<label>Venta vinculada<\/label><strong>(.*?)<\/strong>/)[1],summary:html.match(/<section class="resumen">.*?<\/section>/s)[0]};
}
for(const data of [{},{totalVenta:100,saldoAnterior:100,saldoRestante:80}]){
 test('Etiqueta del pago con clave y número, total '+(data.totalVenta||'ausente'),()=>{
  const sale=Object.freeze({fbKey:'fixture0',id:'V-FIXTURE-0',total:731,totalPagado:20});
  const withLabel=receipt({...data,venta:'V-FIXTURE-0'},sale);
  assert.equal(withLabel.label,'V-FIXTURE-0');
  assert.deepEqual(receipt(data,sale),withLabel);assert.deepEqual(receipt(data),withLabel);
  assert.doesNotMatch(withLabel.summary,/731|711/);
  assert.match(withLabel.summary,data.totalVenta?/\$80,00/:/Saldo pendiente <strong>No registrado/);
 });
}
test('Conserva texto histórico y escapa el número',()=>{
 assert.equal(receipt({venta:'Histórica'}).label,'Histórica');
 assert.equal(receipt({ventaId:'<demo>'}).label,'&lt;demo>');
});
for(const [name,delta,sale] of [
 ['sin número',{ventaId:null}],['sin clave',{ventaFbKey:''}],['clave ambigua',{ventaKey:'otra'}],
 ['número ambiguo',{idVenta:'otro'}],['objeto',{ventaId:{}}],['venta distinta',{}, {fbKey:'fixture1',id:'V-FIXTURE-0'}],
 ['número distinto',{}, {fbKey:'fixture0',id:'V2'}],['otro ciclo',{conversionId:'c1'},{fbKey:'fixture0',id:'V-FIXTURE-0',conversionId:'c2'}]
])test('No completa etiqueta · '+name,()=>assert.equal(receipt(delta,sale).label,''));
