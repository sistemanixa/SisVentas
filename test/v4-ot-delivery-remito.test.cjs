'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1'),Manual=require('../js/core/manual-delivery-writer.v1');
const base='sisventas/ordenes_trabajo/',stock='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p';
const parts=path=>path.split('/');
const get=(tree,path)=>parts(path).reduce((row,key)=>row?.[key],tree);
function put(tree,path,value){const keys=parts(path),leaf=keys.pop();let row=tree;for(const key of keys)row=row[key]??={};row[leaf]=structuredClone(value);}
test('two genuine OT adapters compete for the last unit; a lost ACK recovers the same remito',async()=>{
 const inventory={general:1,stockFlowRevision:1,_svReadRevision:1},state={};
 for(const [p,v] of [[stock,inventory],[mirror,inventory],['sisventas/productos/p',{unidad:'Unidad'}],
  ['sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'}]])put(state,p,v);
 for(const id of ['a','b'])put(state,base+id,{id:'OT-'+id,stockFlowRevision:1,materiales:[{productoKey:'p',vendida:1,entregada:0,instalada:0}]});
 const commits=[],attempts=[];
 let release;const both=new Promise(resolve=>{release=resolve;});
 const update=async patch=>{
  attempts.push(patch);if(attempts.length===2)release();
  await both;
  // This boundary simulates a conditional write and rejects the whole patch.
  if(get(state,stock).stockFlowRevision!==patch[stock+'/stockFlowRevision']-1)
   throw Object.assign(Error('Stale stock'),{code:'PERMISSION_DENIED'});
  for(const [path,value] of Object.entries(patch))put(state,path,value);
  commits.push(patch);throw Error('Network ACK lost');
 };
 const slots=new Map(),pendingStorage={getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v),removeItem:k=>slots.delete(k)};
 const adapter=id=>Adapter.create({pendingStorage,databaseId:'demo',capture:()=>({uid:'user',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'}),
  current:()=>true,operationId:()=> 'remito-'+id,isService:()=>false,now:()=>1000,
  readFresh:async path=>structuredClone(get(state,path)??null),update});
 const a1=adapter('a'),a2=adapter('b'),request=id=>({otKey:id,kind:'delivery',expectedRevision:1});
 const [one,two]=await Promise.all([a1.prepare(request('a')),a2.prepare(request('b'))]);
 const line=[{rowKey:'0',productKey:'p',quantity:1}];
 const settled=await Promise.allSettled([a1.save(one,line),a2.save(two,line)]);
 a.deepEqual(settled.map(result=>result.reason.code).sort(),['SV_STOCK_WRITE_REJECTED','SV_STOCK_WRITE_UNCONFIRMED']);
 a.equal(commits.length,1);a.equal(get(state,stock).general,0);a.equal(get(state,mirror).general,0);
 a.equal(get(state,stock).stockFlowRevision,2);a.equal(get(state,mirror).stockFlowRevision,2);
 const winner=['a','b'].find(id=>get(state,base+id).remitosEntrega),loser=winner==='a'?'b':'a';
 const receipt=get(state,base+winner+'/remitosEntrega/remito-'+winner);
 a.equal(receipt.items[0].cantidad,1);a.equal(get(state,base+loser).materiales[0].entregada,0);
 a.deepEqual(await adapter(winner).resolve({otKey:winner}),{status:'committed',operationId:'remito-'+winner});
 put(state,base+winner+'/eliminado',true);
 const archived={...get(state,base+winner),fbKey:winner};let content='';
 const window={otData:[archived],otActualId:winner,currentUserUid:'user',fbAuth:{currentUser:{uid:'user'}},
  open:()=>({document:{open(){},write(html){content=html;},close(){}}})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8'),{window,document:{}});
 window.otCustodiaVerRemito(receipt.id);
 a.match(content,new RegExp(receipt.numero));
 await a.rejects(adapter(winner).prepare({...request(winner),expectedRevision:archived.stockFlowRevision}));
 a.equal(attempts.length,2);a.equal(commits.length,1);a.equal(get(state,stock).general,0);
});

test('manual remito confirmation after lost ACK only checks the same document',async()=>{
 const rows=new Map(),storage=new Map(),form={},payload={numero:'R-1',descripcion:'Entrega manual'};
 let writes=0,reads=0,reserved=0;
 const root={fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',permisoModulo:()=>true,
  fbRef:(_,path)=>path,fbPush:()=>{reserved++;return {key:'remito'};},
  sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  fbGet:async path=>{reads++;return {val:()=>rows.get(path)};},
  fbRunTransaction:async(path,apply)=>{writes++;rows.set(path,apply(null));throw Error('Lost ACK');}};
 const writer=Manual.create(root);
 await a.rejects(writer.save(form,payload),{code:'SV_REMITO_UNCERTAIN'});
 a.deepEqual(await writer.save(form,payload),{key:'remito',state:'confirmed',recovered:true});
 a.deepEqual([writes,reads,reserved,storage.size],[1,1,1,0]);
 a.deepEqual([...rows.keys()],['sisventas/remitos/remito']);
});
