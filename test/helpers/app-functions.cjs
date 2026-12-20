const vm=require('node:vm');
const {source}=require('./active-app').readActiveApp();
function functionSource(name){
 const start=source.search(new RegExp('^(?:async )?function '+name+'\\(','m'));
 if(start<0)throw new Error('Falta función activa '+name);
 const firstLine=source.slice(start,source.indexOf('\n',start)).trimEnd();
 if(firstLine.endsWith('}')){try{new vm.Script(firstLine);return firstLine;}catch(_){}}
 const ends=/^\}/gm;ends.lastIndex=start;
 for(let m;(m=ends.exec(source));){const text=source.slice(start,m.index+1);try{new vm.Script(text);return text;}catch(_){}}
 throw new Error('Función incompleta '+name);
}
function load(context,names){if(!vm.isContext(context))vm.createContext(context);
 if(names.some(n=>['_cobroPrepararIntento','verReciboDesdeHistorial'].includes(n)))for(const helper of ['_cobroObservarContexto','_cobroLimpiarIntentosSesion'])if(!names.includes(helper))vm.runInContext(functionSource(helper),context);
 if(source.includes('var _svManualClassicContext=null;')&&!Object.prototype.hasOwnProperty.call(context,'_svManualClassicContext'))vm.runInContext('var _svManualClassicContext=null;',context);
 if(names.some(name=>['confirmarVenta','guardarPresupuesto'].includes(name))){
  if(!Object.prototype.hasOwnProperty.call(context,'_svProductContinuationEpoch'))vm.runInContext('var _svProductContinuationEpoch = 0, _svProductSelection = null, _prodDropTR = null;',context);
  for(const [name,value]of [['_svLegacySelection',null],['_svLegacyReviewOpen',false],['_busqAvanzTR',null],['_busqAvanzTimer',null]])if(!Object.prototype.hasOwnProperty.call(context,name))context[name]=value;
  if(typeof context.clearTimeout!=='function')context.clearTimeout=clearTimeout;
  for(const name of ['_svCancelLegacySelection','cerrarBusquedaAvanzada'])if(!names.includes(name))vm.runInContext(functionSource(name),context);
  if(!names.includes('_svCloseProductSelection'))vm.runInContext(functionSource('_svCloseProductSelection'),context);
 }
 if(names.includes('guardarEquipo'))for(const helper of ['equipoSerieNormalizada','equipoSerieDuplicada','persistirEquipoConSerie','actualizarRecuperacionAltaEquipo','verificarAltaEquipoConSerie'])if(!names.includes(helper))vm.runInContext(functionSource(helper),context);
 context.SVCommercialMoney=require('../../js/core/commercial-money.v1.js');if(!context.window)context.window=context;context.window.SVCommercialMoney=context.SVCommercialMoney;
 // Las funciones extraídas conservan las utilidades canónicas de fecha del arranque real.
 for(const helper of ['svFechaLocalISO','svMesLocalISO','svEsComisionMovimiento','svDescripcionMovimientoVisible','_svCostoGuardadoItem','_svDatosItemFila'])if(!names.includes(helper)&&typeof context[helper]!=='function')vm.runInContext(functionSource(helper),context);
 // Render extraction includes its real loading-state dependency when declared by the active app.
 if(names.includes('renderTablaGastos')&&!names.includes('_svBusquedaListaTerminar')&&source.includes('function _svBusquedaListaTerminar('))vm.runInContext(functionSource('_svBusquedaListaTerminar'),context);
 for(const name of names)vm.runInContext(functionSource(name),context);return context;}
module.exports={functionSource,load};
