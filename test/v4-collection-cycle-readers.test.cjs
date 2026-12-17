'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const pages=require('../cotizador/commercial-pages-model'),accounts=require('../cotizador/client-account-projection');
const search=require('../cotizador/commercial-models/collection-search-model'),client=require('../js/core/collection-search-model.v1');
const code=name=>fs.readFileSync(require.resolve('../js/modules/'+name+'-host.v1.js'),'utf8');
const fn=(file,name)=>vm.runInNewContext('('+code(file).split(/\r?\n/).find(l=>l.trim().startsWith('function '+name+'('))+')');
const cycle={conversionId:'89027ef8-94fb-4bca-baba-b6545ee35fb0',presupuestoFbKey:'P'};
const sale={id:'V1',cliente:'Ficticio',fecha:'2026-12-17',total:100,costo:41,margen:59,...cycle};
const row=pages.saleRow('ppto_P',sale,[]);
function check(v){
 a.equal(v.fbKey,'ppto_P');a.equal(v.id,'V1');a.equal(v.conversionId,cycle.conversionId);a.equal(v.presupuestoFbKey,'P');
 a.equal(v.costo,undefined);a.equal(v.margen,undefined);
}
test('La cuenta y ventas retienen ciclo sin agregar detalle de costos',()=>{
 const contribution=accounts.saleContribution(row.key,sale,[],{accountKey:'a',sourceKey:'s',status:'linked',label:'Ficticio'},'u');
 check(fn('client-account','pendingSales')([contribution.public])[0]);check(fn('sales-indexed','legacy')(row));
});
test('Selector comercial paginado y proyecciones de ambos extremos',async()=>{
 const r=search.collection(row);a.deepEqual(client.collection(row),r);
 const root={selVentaCob(){}},box={style:{},appendChild(b){this.b=b;}};
 const source=code('commercial-pages').split(/\r?\n/).find(l=>l.startsWith('async function searchCollection('));
 const open=vm.runInNewContext('('+source+')',{root,document:{getElementById:()=>box,createElement:()=>({style:{}})},projectionAvailable:()=>true,searchEpoch:0,reader:{page:async()=>({rows:[r]})},money:String});
 await open('Fi');box.b.onmousedown({preventDefault(){}});check(root._svPagedCollectionSelected);
 const old=search.collection(pages.saleRow('old',{id:'V0',total:5},[]));
 a.equal('conversionId' in old,false);a.equal('presupuestoFbKey' in old,false);
});
for(const field of ['ok','key','number','presupuestoFbKey','conversionId'])test('Selección puntual sin releer la venta '+field,async()=>{
 const r=search.collection(row),actual={...r};if(field!=='ok')actual[field]='otro';
 const source=code('collections-indexed').split('node.onclick=async()=>').find(v=>v.startsWith('{node.disabled=true;try{const selected=await reader.selection('));
 const root={selVentaCob(){},notify(msg){this.error=msg;}},node={};let calls=0;
 const click=vm.runInNewContext('(async()=>'+source.split(';box.appendChild(node)')[0]+')',{root,node,reader:{selection:async key=>{calls++;a.equal(key,r.key);return{row:actual};}},row:r,version:1,selectionEpoch:1,same:()=>true,context:{},capture:()=>({}),money:String});
 await click();a.equal(calls,1);a.equal(node.disabled,false);
 if(field==='ok')check(root._svPagedCollectionSelected);
 else{a.match(root.error,/cambió/);a.equal(root._svPagedCollectionSelected,undefined);}
});
