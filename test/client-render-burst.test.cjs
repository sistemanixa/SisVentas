const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
async function measure(){
 let painted;const events={},frames=[],renders=[],stats=[],input={value:'Norte'};
 const r={performance,console,Promise,queueMicrotask,setTimeout,fbDB:{},currentRole:'admin',FB_PATHS:{clientes:'clientes'},
  fbRef:(_,p)=>p,fbOnValue:(p,fn)=>{events[p]=fn;return ()=>{}},_suscribirModuloUnaVez:(k,p,fn)=>{events[k]=fn},
  _clientesRenderProgramado:0,svPuedeLeerDominio:()=>true,svCapturarContextoOperacion:()=>()=>true,
  _svEsPaginaActiva:p=>p==='clientes',svMarcarDatoInicialListo(){},mostrarEstadoCargaClientes(){},invalidarCacheClientes(){},
  requestAnimationFrame:f=>frames.push(f),requestIdleCallback:f=>f(),_svBusquedaListaEsperar(){},CustomEvent:class{},
  document:{querySelector:()=>input,getElementById:()=>null,dispatchEvent(){}},
  actualizarStatClientes:()=>stats.push(1)};
 r.window=r;vm.createContext(r);
 for(const [name,end]of [['fbCargarClientes','// Actualiza el historial conservando'],['fbCargarClientesUnificados','function _svAgregarPagoIndice'],['programarRenderTablaClientes','\n}']]){
 const pos=source.indexOf('function '+name+'(');
 vm.runInContext(source.slice(pos,source.indexOf(end,pos)+(end==='\n}'?2:0)),r);
 }
 r.fbCargarClientes();r.fbCargarClientesUnificados();
 const burst=async name=>{
  const t=performance.now();
  events.clientesUnificados({val:()=>({g:{nombre:name}})});
  events.clientesUnificadosIndice({val:()=>({c:{sedeKey:'s'}})});
  events.clientes({val:()=>({c:{nombre:name}})});
  await Promise.resolve();
  while(frames.length){frames.shift()();await Promise.resolve();}
  await new Promise(resolve=>setTimeout(resolve,0));
  while(frames.length)frames.shift()();
  return painted-t;
 };
 r.clientesData=[];r.renderTablaClientes=f=>{painted=performance.now();renders.push([f,r.clientesData[0]?.nombre,r.clientesUnificadosData.g.nombre,r.clientesUnificadosIndice?.c?.sedeKey]);};
 r.clientesUnificadosIndice={};
 await burst('Original');renders.length=stats.length=0;
 const ms=await burst('Norte');
 return {ms,renders,stats:stats.length};
}
test('Clientes agrupa las tres fuentes después de editar',async()=>{
 const result=await measure();console.log(result);
 a.deepEqual(result.renders,[['Norte','Norte','Norte','s']]);a.equal(result.stats,1);
});
