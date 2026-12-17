'use strict';
// Executes the entire real index, with unrelated services and all network sinks
// replaced at constructor boundaries. Target OT adapter/auth/Store are genuine.
const fs=require('node:fs'),vm=require('node:vm'),{Readable}=require('node:stream'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),path=require('node:path'),F=require('./ot-delete-stock-native-capture.cjs');
function generic(id){let p;p=new Proxy(function(){return p;},{get(_,k){if(k==='then')return undefined;if(k===Symbol.toPrimitive)return()=>'';if(k==='PATH')return '/unused/'+id;if(k==='capability')return()=>({enabled:false,version:1});return p;}});return p;}
async function boot({stock=true,original=false,role='admin',capTest=null}={}){
 const f=await F.fixture();if(role!=='admin')F.apply(f.backend.state,{'sv_chat_roles/u':{activo:true,rol:role},['sv_permisos/'+role]:{indiceVersion:2,indiceRevision:1,indiceModulos:{cuentacorriente:true},acciones:{}}});
 let handler,adapterOptions;const db={ref:p=>({get:async()=>({val:()=>f.backend.get(p)}),set(){throw Error('No Admin write');},update(){throw Error('No Admin write');},transaction(){throw Error('No Admin transaction');}})},runtime={...f.runtime,store:f.store,guard:f.guard,db,transaction(){throw Error('No transaction');},capabilities:()=>({schema:1,coordinated:true,readOnly:false,commercialPages:true,clientAccounts:true,clientHistory:false})};
 const gateway={authorize:capTest?.authorize|| (async()=>f.actor)};const requests=[];
 function requireFixture(id){
  if(id==='http')return{createServer(fn){handler=fn;return{listen(){throw Error('No listener');}};}};
  if(['crypto','url','path','fs','stream','util','events'].includes(id))return require(id);
  if(id==='firebase-admin')return{apps:[{}],database:()=>db,credential:{applicationDefault(){throw Error('No credential');}},auth:()=>({})};
  if(id==='./labor-runtime')return{createLaborRuntime:()=>runtime};
  if(id==='./ot-delete-authority')return{createOTDeleteAuthority:()=>f.authority};
  if(id==='./labor-write-gateway')return{createLaborWriteGateway:()=>gateway};
  if(id==='./purchase-gather-runtime'||id==='./product-picker-runtime')return F.req(id);
  if(id==='./employee-resources-http')return{create:()=>async()=>false};
  if(id==='./ot-delete-http-adapter')return{createOTDeleteHttpAdapter(options){adapterOptions??=options;return F.req(id).createOTDeleteHttpAdapter(options);}};
  if(id==='./payment-commands')return{createPaymentCommands:()=>({...gateway,capability:()=>true})};
  if(id==='./admin-expense-create')return{createAdminExpenseCreate:()=>({...gateway,capability:()=>({version:1,enabled:true})})};
  if(id==='./sale-delete-http-adapter')return{createSaleDeleteHttpAdapter:()=>({capability:()=>true})};
  if(id==='./purchase-order-delete')return{createPurchaseOrderDelete:()=>({capability:capTest?.order|| (async()=>false)})};
  if(id==='./sale-return-to-budget')return capTest?F.req(id):{capability:()=>({version:1,enabled:false})};
  return generic(id);
 }
 assert.equal(original,false,'Use explicit legacy expectations; no private baseline');const file=path.join(F.productRoot,'index.js');
 const context={require:requireFixture,module:{exports:{}},exports:{},process:{env:{...capTest?.env,LABOR_SCOPED_ENABLED:'true',OT_DELETE_OPERATIONAL_READY:'true',OT_DELETE_STOCK_READY:stock?'true':'false'}},Buffer,URL,URLSearchParams,console:{log(){},warn(){},error(){}},setTimeout,clearTimeout,AbortController,AbortSignal,fetch(){throw Error('No external fetch');}};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),context,{filename:file});assert.equal(typeof handler,'function');
 async function request(url,body={},method='POST',headers={}){const bytes=typeof body==='string'?body:JSON.stringify(body),req=Readable.from([bytes]);Object.assign(req,{url,method,headers:{authorization:'Bearer fictional-token',...headers}});let status,payload;const responseHeaders={};const res=Object.assign(new EventEmitter(),{writableEnded:false,destroyed:false,setHeader(k,v){responseHeaders[k]=v;},writeHead(s,h){status=s;Object.assign(responseHeaders,h);},end(value){payload=value;this.writableEnded=true;this.emit('finish');}});await handler(req,res);requests.push({url,method,status});return{status,body:payload?JSON.parse(payload):null,headers:responseHeaders};}
 return{f,request,requests,adapterOptions};
}
module.exports={boot};
