'use strict';
const assert=require('node:assert/strict');
const {createBackend}=require('./labor-ui-flow.cjs'),Recovery=require('../../js/core/labor-write-recovery'),Bonus=require('../../js/core/bonus-payment.v1');
function fixture(){
 const f=createBackend({gastos:{},ctaemp:{e:{}},pagos:{preserved:{ventaFbKey:'v',monto:7.31}},inventario_operativo:{p:{general:7,stockFlowRevision:1}}});
 f.state.sv_permisos=require('../../js/core/permission-index').build({admin:{acciones:{gastos:{administrar:true,pagar:true,corregirPago:true,eliminar:true},empleados:{gestionarAdelantos:true}}}});
 const p=f.page(),c=p.context,storage=new Map(),traffic=[];let loss=false;
 p.load(['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','_esGastoAdelanto','_gastoTieneHistoriaLiquidada','_gastoEstaRetirado','_gastoIdentidad','_crearGastoSinDuplicar','_gastoBaseEdicion','_gastoEmpleadosVinculados','_gastoMovimientosDesdeValores','_guardarGastoCompletoAtomico','_eliminarGastoAtomico','_eliminarAdelantoGastoVinculado']);
 c.PERMISOS_ROLES=structuredClone(f.state.sv_permisos);c.navigator={onLine:true};c.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 c.SVLaborWriteRecovery=Recovery.create(c);c.SVBonusPayments=Bonus.create(c);c._gastosAltasEnCurso=new Set();
 const db={ref:path=>({get:async()=>({val:()=>f.get(path)})})},refund=require('../../cotizador/bonus-payment').createBonusPayment({authorize:f.gateway.authorize,db,guard:f.guard,store:f.store,enabled:true,reimbursement:true});
 const fetch=c.fetch;c.fetch=async(url,options)=>{const body=JSON.parse(options.body),path=new URL(url).pathname;traffic.push({path,body:structuredClone(body)});
  if(path==='/laboral/operacion'||path==='/laboral/gastos/reembolsar'){
   const actor=await f.gateway.authorize({method:'POST',url:path,headers:{authorization:options.headers.Authorization}});
   try{const result=path==='/laboral/operacion'?await f.gateway.resolve(actor,body):await refund.execute(actor,body);return{ok:true,status:200,json:async()=>structuredClone(result)};}catch(error){return{ok:false,status:error.statusCode||503,json:async()=>({ok:false,code:error.code,mensaje:error.message})};}
  }
  const response=await fetch(url,options);if(loss&&path==='/laboral/gastos/pagar'&&response.ok){loss=false;throw Error('Synthetic ACK lost after genuine payment commit');}return response;
 };
 return {f,p,c,storage,traffic,losePaymentAck:()=>loss=true,reload(){const page=f.page();page.refresh();return page;}};
}
const data=()=>({fecha:'2026-12-13',tipo:'Variable',categoria:'Materiales',descripcion:'Material ficticio combinado',monto:100.15,montoPagado:0,estado:'pendiente',medio:'Transferencia',proveedor:'Proveedor ficticio',comprobante:'',vencimiento:'',empleadoId:'e',empleadoNombre:'Persona ficticia',reembolsado:false,esFijoBase:false,usuario:'Titular ficticio',ts:1797163200000});
async function until(check){const end=Date.now()+2500;while(Date.now()<end){if(check())return;await new Promise(setImmediate);}assert.fail('Expected real recovery state not reached');}
module.exports={fixture,data,until};
