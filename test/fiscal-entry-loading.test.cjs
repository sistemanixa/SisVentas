'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');

test('ARCA sólo centra la espera real de la solapa visible y conserva errores y vacíos',()=>{
 const page={classList:{contains:()=>true}},labels={cf:{},fv:{}},visible=new Map();
 const c={FACT_TAB_ACTIVA:'fv',FACT_ESTADOS:{cf:'pending',fv:'pending'},factEstado:kind=>c.FACT_ESTADOS[kind],factEtiquetaPeriodo:()=> 'noviembre',
  document:{getElementById:id=>id==='page-creditofiscal'?page:labels[id.split('-')[1]]},
  _svModuleListeners:{comprobantesCompra(){},comprobantesVenta(){}},
  SVScreenLoading:{setPending(host,name,owner,pending){
   assert.equal(host,page);assert.equal(name,'creditofiscal');assert.equal(owner,c.FACT_ESTADOS);
   if(pending)visible.set(host,owner);else visible.delete(host);
   return pending;
  }}};
 load(c,['factRenderEstado']);
 c.factRenderEstado('cf',[]);assert.equal(visible.size,0);
 c.factRenderEstado('fv',[]);assert.equal(visible.size,1);assert.equal(labels.fv.textContent,'');
 c.FACT_TAB_ACTIVA='cf';c.FACT_ESTADOS.cf='error';
 c.factRenderEstado('cf',[]);c.factRenderEstado('fv',[]);
 assert.equal(visible.size,0);assert.match(labels.cf.textContent,/Volvé a abrir/);
 c.FACT_ESTADOS.cf='ready';c.factRenderEstado('cf',[]);
 assert.match(labels.cf.textContent,/Sin comprobantes cargados/);
 c.FACT_ESTADOS.cf='pending';delete c._svModuleListeners.comprobantesCompra;
 c.factRenderEstado('cf',[]);assert.equal(visible.size,0);
});
