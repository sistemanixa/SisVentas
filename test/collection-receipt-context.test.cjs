'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const host=fs.readFileSync(require.resolve('../js/modules/collections-indexed-host.v1.js'),'utf8');
function fixture(){
 const row={key:'p',saleKey:'s',saleNumber:'V1',amountCents:2000,cancelled:false};
 const page={revision:1,rows:[row]},detail={summary:{...row},record:{fbKey:'p',ventaFbKey:'s',ventaId:'V1',venta:'V1',monto:20,totalVenta:100,fecha:'2026-12-20'}};
 let previews=0,reads=0,html='';
 const notes=[],node={isConnected:true,setAttribute(){},removeAttribute(){}};
 const document={hidden:false,getElementById:()=>null,querySelectorAll:()=>[],addEventListener(){}};
 const root={document,SVCommercialPagesHost:{},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},_svPaginaDesdeRuta:()=> 'cobranzas',permisoModulo:()=>true,svPuedeLeerDominio:()=>true,notify:m=>notes.push(m),svCapturarContextoOperacion:()=>()=>true};
 const sdk={detail:async()=>{reads++;return detail},selection:async()=>({row:{key:'s',number:'V1',paidCents:2000,totalCents:10000}})};
 const c={window:root,document,page,sdk,notify:root.notify,logoImpresionActualUrl:()=>'',escapeHTML:String,nombreClienteVigente:()=> 'Demo',formatoMedioPago:String,_cobroAbrirRecibo:value=>{html=value;previews++;},clearTimeout};
 root.imprimirRecibo=vm.runInNewContext('('+functionSource('imprimirRecibo')+')',c);
 const api=vm.runInNewContext(host.slice(0,host.indexOf('root.SVCollectionsIndexedHost='))+'bootReady=enabled=true;bootContext=capture();state=page;reader=sdk;return {action};})(window);',c);
 return {node,root,row,page,sdk,detail,notes,c,html:()=>html,run:()=>api.action('receipt','p',node),count:()=>previews,reads:()=>reads};
}
test('Cobro vigente abre sólo la vista previa y reemplaza contexto previo',async()=>{
 const f=fixture();f.root._ultimoPagoVigente=()=>false;await f.run();
 a.equal(f.count(),1,JSON.stringify(f.notes));a.equal(f.reads(),1);a.equal(f.root._ultimoPagoId,'p');a.equal(f.root._ultimoPagoVigente(),true);
});
const changes={
 base:f=>f.root.fbDB.app.options.databaseURL='https://other.invalid',
 sesion:f=>f.root._svOperacionesSesionEpoch=2,
 usuario:f=>f.root.fbAuth.currentUser={uid:'u'},
 rol:f=>f.root.currentRole='otro',
 permiso:f=>f.root.svPuedeLeerDominio=()=>false,
 revision:f=>f.root.PERMISOS_ROLES.admin.indiceRevision++,
 sede:f=>f.root._histDomicilioSeleccionado='otra',
 vinculo:f=>f.row.saleKey='otra',
 anulado:f=>f.row.cancelled=true,
 fila:f=>f.page.rows=[],
 baja:f=>f.detail.record.anulado=true,
 original:f=>f.detail.record.ventaFbKey='otra'
};
for(const [name,change] of Object.entries(changes)){
 test('Respuesta tardía · '+name,async()=>{
  const f=fixture();const promise=f.run();change(f);await promise;
  a.equal(f.count(),0);a.equal(f.root._ultimoPago,undefined);a.equal(f.root._svPagedPaymentDetail,undefined);
 });
 test('Callback de recibo abierto · '+name,async()=>{
  const f=fixture();await f.run();a.equal(f.count(),1,JSON.stringify(f.notes));const valid=f.root._ultimoPagoVigente;change(f);a.equal(valid(),false);
 });
}
test('Cambio durante lectura de venta complementaria',async()=>{
 const f=fixture();delete f.detail.record.totalVenta;f.sdk.selection=async()=>{changes.base(f);return {row:{key:'s',number:'V1'}}};
 await f.run();a.equal(f.count(),0);a.equal(f.root._ultimoPago,undefined);
});
test('Fila desconectada no consulta',async()=>{const f=fixture();f.node.isConnected=false;await f.run();a.equal(f.reads(),0)});
test('Venta complementaria concordante y callback reemplazado',async()=>{
 const f=fixture();delete f.detail.record.totalVenta;await f.run();
 a.equal(f.count(),1);a.equal(f.root._ultimoPagoVenta.fbKey,'s');a.deepEqual(Object.keys(f.root._ultimoPagoVenta).sort(),['_svPagedCollectionRecord','fbKey','id']);const valid=f.root._ultimoPagoVigente;
 f.root._ultimoPago={...f.detail.record};a.equal(valid(),false);
});
for(const delta of [{key:'s2'},{number:'V2'},{conversionId:'nuevo'},{presupuestoFbKey:'b'}])test('Venta complementaria incompatible '+Object.keys(delta)[0],async()=>{
 const f=fixture();delete f.detail.record.totalVenta;
 Object.assign(f.detail.record,{conversionId:'previo',presupuestoFbKey:'a'});
 f.sdk.selection=async()=>({row:{key:'s',number:'V1',conversionId:'previo',presupuestoFbKey:'a',...delta}});
 await f.run();a.equal(f.count(),0);a.equal(f.root._ultimoPago,undefined);
});
test('Consulta rechazada tras cambio de cuenta no propaga mensaje previo',async()=>{
 const f=fixture();f.sdk.detail=async()=>{changes.usuario(f);throw Error('Mensaje previo')};
 await f.run();a.equal(f.count(),0);a.deepEqual(f.notes,[]);
});

test('Sede actual sólo con directorio vigente y claves concordantes',async()=>{
 const f=fixture();
 Object.assign(f.root,{_clientesListenerActivo:true,_clientesSnapshotToken:2,_clientesSnapshotProcesadoToken:2});
 Object.assign(f.c,{svPuedeLeerDominio:()=>true,spSedeExacta:()=>({vinculo:{direccion:'Norte 123'}})});
 f.detail.record.clienteFbKey=f.row.clientRecordKey=f.detail.summary.clientRecordKey='norte';
 await f.run();a.match(f.html(),/Sede actual · Norte 123/);
 f.row.clientRecordKey='sur';await f.run();a.doesNotMatch(f.html(),/Norte 123/);
 f.row.clientRecordKey='norte';f.root._clientesSnapshotToken++;await f.run();a.doesNotMatch(f.html(),/Norte 123/);
 a.equal(f.count(),3);a.equal(f.reads(),3);
});
