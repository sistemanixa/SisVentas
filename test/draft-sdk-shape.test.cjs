'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('Borrador de venta no envía checked indefinido al SDK y conserva ambas casillas',async()=>{
 const select={id:'venta-empleado',type:'select-one',value:'A'};
 const inputs=[{id:'cli-inp',type:'text',value:'',checked:false},select,
  {id:'check-a',type:'checkbox',checked:false},{id:'check-b',type:'checkbox',checked:true}];
 const fields=inputs.map(f=>({dataset:{},value:'',closest:()=>null,...f}));
 const scope={querySelectorAll:()=>fields,getClientRects:()=>[{}],closest:()=>({classList:{contains:()=>true}})};
 const storage=Object.create({removeItem(k){delete this[k]},setItem(k,v){this[k]=v},getItem(k){return this[k]??null}});
 let send,batch,ready;
 const c={document:{getElementById:id=>id==='page-venta'?scope:null,querySelectorAll:()=>[],addEventListener(k,fn){if(k==='sisventas:session-ready')ready=fn}},currentUserUid:'demo',currentRole:'admin',localStorage:storage,
  fbDB:{},fbRef:(_,p)=>p,fbOnValue:(_,fn)=>{fn({val:()=>null});return ()=>{}},fbUpdate:async(p,v)=>{a.equal(p,'sv_borradores/demo');batch=v},
  setInterval(){},setTimeout:fn=>{send=fn;return 1},clearTimeout(){},notify:a.fail,addEventListener(){},
  _ventaConIva:false,_ventaImpConDetalle:false,_ventaMonedaActual:'ARS'};
 require('./helpers/draft-transaction.cjs')(c);
 c.fbApp={options:{databaseURL:'https://a.example.test'}};c.fbDB={app:c.fbApp};c.window=c;vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/commercial-drafts.js'),'utf8'),c);
 ready();c.svDrafts.begin('venta');fields[0].value='Cliente ficticio';c.svDrafts.flush();send();
 const [row]=Object.values(batch);
 for(const part of [row.data,row.baseData]){
  a.equal(Object.hasOwn(part.fields[1],'checked'),false);
  a.equal(part.fields[2].checked,false);a.equal(part.fields[3].checked,true);
  a.equal(part.fields[1].value,'A');
 }
 a.deepEqual(structuredClone(row),JSON.parse(storage[Object.keys(storage).find(k=>k.startsWith('sv:commercial-draft:'))]));
});
