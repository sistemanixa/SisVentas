const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {index,source}=require('./helpers/active-app').readActiveApp();
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
function fn(name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  return source.slice(start,source.indexOf('\n}',start)+2);
}
const dispatch=fn('svCargarDatosDePaginaActual');
const show=fn('showPage');
const pages='actualizadorprecios balancecompra equipos kits ordenes ordentrabajo productos proveedores remitos'.split(' ');
for(const id of pages)test('Entrada autorizada y única '+id,()=>{
  const calls=[];
  const ctx={window:{_fbCargaTodoActiva:true},isAuthenticated:true,permisoModulo:()=>true};
  for(const name of dispatch.match(/\b(?:fbCargar\w+|cargarKits|svCargarInicioDashboardDemandado|spCargar)\b/g))ctx[name]=()=>calls.push(name);
  vm.runInNewContext(dispatch+'\n'+fn('svActualizarLecturasPorAccion'),ctx);
  assert.equal(show.split('svActualizarLecturasPorAccion(id);').length,2);
  ctx.svActualizarLecturasPorAccion(id);
  assert.ok(calls.length);
  assert.equal(new Set(calls).size,calls.length);
  for(const name of calls)assert.ok(!new RegExp('\\b'+name+'\\s*\\(').test(show),name);
  assert.equal(index.split('id="page-'+id+'"').length,2);
  for(const path of ['js/core/permission-index.js','js/core/v4/operation-registry.js','js/core/data-readiness.js'])assert.ok(read(path).includes(id),path);
  console.log(id,calls.join(','));
  calls.length=0;
  ctx.permisoModulo=()=>false;
  ctx.svActualizarLecturasPorAccion(id);
  assert.deepEqual(calls,[]);
  ctx.permisoModulo=()=>true;
  ctx.window._fbCargaTodoActiva=false;
  ctx.svActualizarLecturasPorAccion(id);
  assert.deepEqual(calls,[]);
});
for(const [key,name] of [['remitos','fbCargarRemitos'],['kits','cargarKits']])test(key+' conserva una escucha y permite reinicio',()=>{
  let opens=0,stops=0;
  const window={fbDB:{},fbRef:(_,path)=>path,fbOnValue:path=>{
    assert.equal(path,'sisventas/'+key);
    opens++;
    return ()=>stops++;
  }};
  const ctx={window,svPuedeLeerDominio:()=>true};
  vm.runInNewContext(fn('_suscribirModuloUnaVez')+'\n'+fn(name),ctx);
  ctx[name]();ctx[name]();
  assert.equal(opens,1);
  window._svModuleListeners[key]();
  ctx[name]();
  assert.deepEqual([opens,stops],[2,1]);
});
