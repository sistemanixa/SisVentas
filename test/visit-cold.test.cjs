const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('./helpers/active-app').readActiveApp().source;
const body=src.slice(src.indexOf('async function spLeerProductoVisita('),src.indexOf('function spProductoVisitaTecnicaConfigurado()'));
function run(key,product,local,limit=Infinity){
 const calls=[],notices=[];
 const ctx={spProductoVisitaTecnicaConfigurado:()=>local,notify:t=>notices.push(t),window:{fbRef:(_,path)=>path,fbGet:async path=>{calls.push(path);return {val:()=>calls.length===1?key:product}}}};
 vm.runInNewContext(body,ctx);
 const result=ctx.spLeerProductoVisita({assertCurrent(){if(calls.length>=limit)throw Error('sesión cambiada')}});
 return {calls,notices,result};
}
test('visita en memoria no consulta Firebase',async()=>{const f=run(null,null,{venta:1});assert.equal((await f.result).venta,1);assert.equal(f.calls.length,0)});
test('visita en frío usa sólo preferencia y ficha',async()=>{const f=run('abc',{codigo:'P',venta:123});assert.equal((await f.result).fbKey,'abc');assert.deepEqual(f.calls,['sisventas/config/preferencias/productoVisitaTecnicaFbKey','sisventas/productos/abc'])});
test('configuración ausente se distingue de ficha eliminada o inactiva',async()=>{assert.equal(await run('',{}).result,null);for(const p of [null,{activo:false},{eliminado:true}]){const f=run('abc',p);assert.equal(await f.result,false);assert.equal(f.notices.length,1)}});
test('no sigue con sesión distinta ni clave inválida',async()=>{for(const i of [1,2]){const f=run('abc',{},null,i);await assert.rejects(f.result,/sesión/);assert.equal(f.calls.length,i)}const f=run('x/y',{});await assert.rejects(f.result,/inválida/);assert.equal(f.calls.length,1)});
test('generar OT con catálogo frío llega al selector y cancelar no escribe',async()=>{
 const code=src.slice(src.indexOf('async function spGenerarOT('),src.indexOf('function spVerOT('));
 const paths=[],msgs=[];
 const ctx={SP_MODAL_KEY:'c',SP_DATA:{c:{}},_buscarOTCanonicaPorClave:()=>null,_candidatasOTReclamo:()=>[],_candidatasVentaReclamo:()=>[],_elegirCandidataVinculo:async()=>null,spProductoVisitaTecnicaConfigurado:()=>null,notify:t=>msgs.push(t),empData:{uno:{nombre:'Ensayo'}},spEmpleadoEsTecnico:()=>true,svPrompt:async (t,v,o)=>{assert.equal(o.centrado,true);assert.equal(msgs[0],'fin');msgs.push(t);return null},window:{SVPostventaDemand:{perform:fn=>fn({complete:async()=>[],assertCurrent(){}})},fbRef:(_,p)=>p,fbGet:async p=>{paths.push(p);return {val:()=>paths.length===1?'abc':{codigo:'P'}}}}};
 vm.runInNewContext(body+code,ctx);
 assert.equal(await ctx.spGenerarOT('c',()=>msgs.push('fin')),false);
 assert.equal(paths.length,2);assert.equal(msgs.length,2);assert.match(msgs[1],/Ensayo/);
});
