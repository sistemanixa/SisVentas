'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.SV_STOCK_SOURCE_ROOT||path.resolve(__dirname,'..');
const Lifecycle=require('../js/modules/ot-lifecycle.js');
const Session=require('../js/core/stock-clean-ot-session.v1.js');
const Money=require(path.join(root,'js/core/commercial-money.v1.js'));
const Record=require(path.join(root,'js/core/record-list-model.js'));
const source='sisventas/ordenes_trabajo/ot',summary='sisventas/listados_resumen/ordenes_trabajo/ot',stock='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
function fixture(){
 const ot={fbKey:'ot',id:'OT-FICTICIA',eliminado:true,estado:'con_observaciones',firmaClienteUrl:'firma-ficticia',fechaCierre:'original',stockFlowRevision:1,materiales:[{productoKey:'p',cod:'P-FIC',vendida:3,entregada:3,instalada:1,devueltaPendiente:2,devuelta:0,custodiaActiva:true,costoUnitario:37}],audit:[]};
 const inv={general:5,stockFlowRevision:2,_svReadRevision:3};
 const state=new Map([[source,structuredClone(ot)],[summary,Record.summary('ordenes_trabajo',ot)],[stock,structuredClone(inv)],[mirror,structuredClone(inv)],['sisventas/productos/p',{unidad:'Unidad'}],['sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'}]]);
 const writes=[],notes=[];let permitted=true;
 const readFresh=async key=>structuredClone(state.get(key)??null);
 function update(patch){writes.push(structuredClone(patch));for(const [key,value]of Object.entries(patch)){const base=[source,stock,mirror,summary].find(prefix=>key.startsWith(prefix+'/'));assert.ok(base,key);const parts=key.slice(base.length+1).split('/'),leaf=parts.pop();const target=parts.reduce((row,p)=>row[p]??={},state.get(base));target[leaf]=structuredClone(value);}}
 function mount(record){const user={uid:'uid'},win={otData:[record],otActualId:'ot',currentUser:'Ficticio',currentUserUid:'uid',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},_svOperacionesSesionEpoch:7,PERMISOS_ROLES:{admin:{indiceRevision:1}},location:{hash:'#ordentrabajo'},tienePermiso:key=>permitted&&key==='ot.entregarMateriales',prodData:{},svConfirm:async()=>true,notify:v=>notes.push(v),SVCommercialMoney:Money,SVStockCleanOTSession:Session,fbApp:{options:{databaseURL:'https://fixture.invalid/'}},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},fbRef:(_db,key)=>key,fbUpdate:(ref,patch)=>{assert.equal(ref,undefined);return update(patch);},crypto:{randomUUID:()=> 'return-op'},fetch:()=>assert.fail('No HTTP'),fbGuardarOT:()=>assert.fail('No segundo guardado OT')};win.SVOTLifecycle=Lifecycle.create(win);win.SVOTLifecycle.installDirect({readFresh,isService:()=>false,accessVersion:()=>null});const context={window:win,document:{getElementById:()=>null,body:{},documentElement:{}},requestAnimationFrame(){}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'js/modules/ot-material-custody.js'),'utf8'),context);return win;}
 return {state,writes,notes,mount,readFresh,initial:structuredClone(ot),revoke:()=>permitted=false};
}
test('UI real recibe devolución archivada; recrear vista desde original persistido no duplica stock',async()=>{
 const f=fixture(),win=f.mount(f.initial);await win.otCustodiaConfirmarRecepcion();
 assert.equal(f.writes.length,1,JSON.stringify(f.notes));assert.equal(f.state.get(stock).general,7);assert.equal(f.state.get(mirror).general,7);
 const persisted=await f.readFresh(source);assert.equal(persisted.eliminado,true);assert.equal(persisted.materiales[0].devuelta,2);assert.equal(persisted.materiales[0].devueltaPendiente,0);assert.equal(persisted.materiales[0].instalada,1);assert.equal(persisted.materiales[0].costoUnitario,37);assert.equal(persisted.firmaClienteUrl,'firma-ficticia');assert.equal(persisted.fechaCierre,'original');
 const reload=f.mount(persisted);await reload.otCustodiaConfirmarRecepcion();assert.equal(f.writes.length,1);assert.equal(f.state.get(stock).general,7);
 assert.equal(f.state.get(summary).materiales[0].devueltaPendiente,0);assert.equal(f.state.get(summary).materiales[0].devuelta,2);
});
test('cancelación o permiso retirado conserva original y disponible al recargar',async()=>{
 const f=fixture(),win=f.mount(f.initial);win.svConfirm=async()=>false;await win.otCustodiaConfirmarRecepcion();assert.equal(f.writes.length,0);
 f.revoke();await win.otCustodiaConfirmarRecepcion();assert.equal(f.writes.length,0);assert.deepEqual(await f.readFresh(source),f.initial);assert.equal(f.state.get(stock).general,5);
});
