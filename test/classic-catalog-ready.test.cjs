'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=process.env.SV_CLASSIC_MODULE_ROOT||path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'js/app.v3.24.2.js'),'utf8').replace(/\r\n/g,'\n');
const start=app.indexOf('function svEsperarCatalogoSelectorAnterior(');
const end=app.indexOf('function abrirSelectorProductoKit()',start);
assert(start>=0&&end>start);
function fixture(){
 const document=new EventTarget(),input={value:'cámara'},list={},modal={style:{display:'flex'}};
 const rendered=[];let reads=0,ready=false,allowed=true;
 document.getElementById=id=>id==='kit-sel-buscar'?input:list;
 const context={document,AbortController,svCapturarContextoOperacion:()=>()=>allowed,svPuedeLeerDominio:key=>allowed&&key==='productos',
  fbCargarProductos(){reads++;},window:{SVDataReadiness:{status:()=>({ready,errors:[]})}}};
 vm.runInNewContext(app.slice(start,end),context);
 return {modal,list,rendered,render:()=>context._svCargarCatalogoSelectorAnterior(modal,'kit-sel-buscar',value=>rendered.push(value)),
  get reads(){return reads;},complete(){ready=true;document.dispatchEvent(new Event('sisventas:data-state-changed'));},revoke(){allowed=false;document.dispatchEvent(new Event('sisventas:role-changed'));}};
}
test('un catálogo frío espera el evento real, conserva el filtro y reutiliza el catálogo listo',async()=>{
 const f=fixture();f.render();assert.equal(f.list.textContent,'Cargando productos…');assert.equal(f.reads,1);
 assert.deepEqual(f.rendered,[]);f.complete();await Promise.resolve();assert.deepEqual(f.rendered,['cámara']);
 f.render();assert.equal(f.reads,1);assert.deepEqual(f.rendered,['cámara','cámara']);
});
test('perder el permiso antes del evento impide renderizar un catálogo tardío',async()=>{
 const f=fixture();f.render();f.revoke();f.complete();await Promise.resolve();assert.deepEqual(f.rendered,[]);
 const denied=fixture();denied.revoke();denied.render();await Promise.resolve();assert.equal(denied.reads,0);assert.deepEqual(denied.rendered,[]);
});
