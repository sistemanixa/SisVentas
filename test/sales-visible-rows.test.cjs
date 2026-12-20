'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Reader=require('../js/core/commercial-pages-reader.v1'),History=require('../js/core/sale-payment-history.v1');
const Search=require('../js/core/sales-search-model.v1');
async function run(){
 const root=Reader.ROOT,ctx={role:'vendedor',uid:'u',permissionRevision:3,auth:{uid:'u'},db:{},route:'detalle'};
 const scope='u_u',rows={},index={},config={schema:1,ready:true,generation:'v',searchReady:true,searchSchema:1};
 const data={sv_commercial_pages_config:config,[root+'/coverage']:{...config,revision:4},[root+'/pages/'+scope+'/sales']:rows,
  [root+'/search/'+scope+'/'+Search.query('torres').term]:index};
 for(let i=0;i<20;i++){
  const key='s'+i,sort='20261201_'+i.toString(16).padStart(4,'0');
  rows[sort]=data[root+'/records/sales/'+key]={key,sort,ownerUid:'u',number:'V'+i,client:'Torres',totalCents:10000,paidCents:2000,balanceCents:8000,netCents:10000,ivaCents:0};
  index[sort]=key;
 }
 const calls=[],requests=[];
 const sdk={ref:(db,path)=>({path}),query:ref=>ref,orderByKey:()=>({}),limitToFirst:()=>({}),get:async({path})=>{
  calls.push(path);assert.ok(data[path],path);return {val:()=>structuredClone(data[path])};
 }};
 const host=require('node:fs').readFileSync(require.resolve('../js/modules/sales-indexed-host.v1.js'),'utf8');
 const envHost={stop:true,liveCoverage:true,activeRoute:()=>true,route:()=>ctx.route,capture:()=>ctx,
  metaContext:{...ctx},meta:{revision:4,generation:'v'},liveConfig:config,lastRevision:4,lastGeneration:'v'};
 const predicate=host.match(/liveSales:([^\n]+),\n detailRead:/)?.[1];
 const liveSales=predicate&&require('node:vm').runInNewContext(
  host.slice(host.indexOf('const sameActor='),host.indexOf('const same='))+
  host.slice(host.indexOf('function isLive('),host.indexOf('function remember('))+'('+predicate+')',envHost);
 const options={sdk,capture:()=>ctx,liveSales},reader=Reader.create(options);
 await reader.page('sales');
 reader.reset({retainPages:true});calls.length=0;
 const begin=performance.now(),result=await reader.searchSales({text:'torres',expectedRevision:4,retained:true});
 const search={ms:performance.now()-begin,firebase:calls.length,server:requests.length};
 assert.equal(result.rows.length,20);assert.equal(result.rows[0].balanceCents,8000);
 const env={fbAuth:{currentUser:ctx.auth},fbDB:ctx.db,currentUserUid:'u',currentRole:ctx.role,PERMISOS_ROLES:{vendedor:{indiceRevision:3}},permisoModulo:()=>true,location:{hash:'#/detalle'},document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>({style:{}})}),
 SVCommercialOwnership:{async request(domain,path){requests.push(path);assert.equal(path,'registro/s0?para=pagos');return {ok:true,record:{fbKey:'s0',id:'V0',responsableUid:'u',total:100,totalPagado:20},paymentHistory:{schema:1,source:'global',complete:true,paidAmount:20,payments:[{fbKey:'p',monto:20,hasReceipt:true}]}}}}};
 const history=History.create(env);calls.length=0;
 const start=performance.now(),opening=history.opening(()=>true);
 const started=opening.read('s0'),detailReader=Reader.create({sdk,capture:()=>ctx,detailRead:()=>started});
 const {record}=await detailReader.detail('sales','s0');opening.commit(record);env._ventaDetalleActual=record;
 const payment=history.state(record);
 const detail={ms:performance.now()-start,firebase:calls.length,server:requests.length};
 assert.equal(payment.paidAmount,20);assert.equal(payment.status,'ready');history.dispose();
 return {search,detail,reader,ctx,calls,data};
}
test('Búsqueda personal vigente y apertura original con pagos en una solicitud',async()=>{
 const {search,detail,reader,ctx,calls}=await run();
 console.log({search,detail});assert.equal(detail.server,1);
 assert.equal(search.firebase,4);
 ctx.permissionRevision++;calls.length=0;
 await reader.searchSales({text:'torres',expectedRevision:4,retained:true});
 assert.equal(calls.filter(p=>p.includes('/records/sales/')).length,20);
});
