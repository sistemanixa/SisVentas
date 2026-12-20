'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../js/modules/commercial-drafts.js'),'utf8');
const prefix='sv:commercial-draft:v2:demo:https%3A%2F%2Fa.example.test:';
function editor(){
 const storage={},fields=[{id:'pp-titulo-solucion',value:'Igual',dataset:{},closest:()=>null}];
 Object.defineProperties(storage,{getItem:{value:k=>storage[k]??null},setItem:{value:(k,v)=>storage[k]=v},removeItem:{value:k=>delete storage[k]}});
 const rows=['a','b'].map(id=>{
  const qty={value:'1'};
  return {qty,dataset:{productoFbKey:id,itemComercial:JSON.stringify({costoVersion:1,costoTotalCompra:88}),itemOrderHint:'conservar'},
   querySelector:s=>s==='.qty'?qty:s==='.prod-sel-cod'?{textContent:'MISMO'}:null};
 });
 const form={querySelectorAll:()=>fields,closest:()=>({classList:{contains:()=>true}}),getClientRects:()=>[1]};
 const fbApp={options:{databaseURL:'https://a.example.test'}};
 const c={currentUserUid:'demo',currentRole:'admin',fbApp,fbDB:{app:fbApp},navigator:{onLine:false},localStorage:storage,
  document:{hidden:false,getElementById:id=>id==='ppto-form-view'?form:null,querySelectorAll:q=>q==='#pp-body tr'?rows:[],addEventListener(){}},
  _pptoEditandoFbKey:'north',_pptoEditandoId:'PP-1',_pptoEditorBase:{fbKey:'north',id:'PP-1',_svReadRevision:7},
  _pptoConIva:true,_pptoConDetalle:false,_pptoMonedaActual:'ARS',addEventListener(){},setInterval(){},setTimeout(){},clearTimeout(){}};
 c.window=c;vm.runInNewContext(source,c);
 const api=c.svDrafts;
 api.begin('presupuesto');
 const active=()=>Object.keys(storage).filter(k=>k.startsWith(prefix)).map(k=>JSON.parse(storage[k])).filter(x=>!x.deleted);
 return {api,rows,fields,active,storage};
}
for(const key of ['svCardReady','svItemOrderReady','itemOrder'])test('PP ignora sólo la marca visual '+key,()=>{
 const {api,rows,active,storage}=editor();
 rows[0].dataset[key]='1';api.flush();api.leave('presupuesto');
 assert.deepEqual(active(),[]);assert.deepEqual(Object.keys(storage),[]);assert.equal(rows[0].dataset[key],'1');
});
for(const change of ['orden','cantidad','producto','titulo'])test('PP conserva cambio real de '+change+' y versión previa',()=>{
 const {api,rows,active,fields,storage}=editor();
 Object.assign(rows[0].dataset,{svCardReady:'1',svItemOrderReady:'1',itemOrder:'1'});
 if(change==='orden')rows.reverse();
 if(change==='cantidad')rows[0].qty.value='2';
 if(change==='producto')rows[0].dataset.productoFbKey='c';
 if(change==='titulo')fields[0].value='Cambio legítimo';
 api.flush();
 assert.equal(active().length,1);
 const [draft]=active();
 assert.equal(draft.data.edit,'north');assert.equal(draft.original._svReadRevision,7);
 assert.deepEqual(draft.baseData.rows.map(r=>r.data.productoFbKey),['a','b']);
 assert.deepEqual(draft.data.rows.map(r=>r.data.productoFbKey),rows.map(r=>r.dataset.productoFbKey));
 assert.equal(draft.data.fields[0].value,fields[0].value);
 assert.equal(draft.data.rows[0].qty,rows[0].qty.value);
 for(const row of draft.data.rows)assert.deepEqual(Object.keys(row.data).sort(),['itemComercial','itemOrderHint','productoFbKey']);
 const prior=structuredClone(draft);prior.id='old';prior.data.rows[0].data.svCardReady='1';
 const encoded=storage[prefix+prior.id]=JSON.stringify(prior);
 rows[0].dataset.itemOrder='2';api.flush();api.leave('presupuesto');
 assert.equal(storage[prefix+prior.id],encoded);assert.deepEqual(active().find(x=>x.id===draft.id),draft);
});
