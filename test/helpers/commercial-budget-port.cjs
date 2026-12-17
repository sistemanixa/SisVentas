'use strict';
const Transaction=require('./commercial-budget-transaction.cjs');

function create({backend,enabled,writes}){
 const transactions=Transaction.create({backend,enabled,writes});
 return async function handle(name,req,res){
  if(name!=='fixture-budget-sdk-transaction'||req.method!=='POST')return false;
  res.setHeader('Content-Type','application/json');
  try{
   const chunks=[];let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>2*262144+1024)throw Object.assign(Error('Budget transaction size'),{statusCode:413});
    chunks.push(chunk);
   }
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(Object.keys(body).sort().join(',')!=='actual,next,path')throw Error('Unexpected budget transaction body');
   const result=transactions.commit({...body,authorization:req.headers.authorization});
   res.end(JSON.stringify(result));
  }catch(error){
   res.statusCode=error.statusCode||400;res.end(JSON.stringify({message:'Budget fixture transaction rejected'}));
  }
  return true;
 };
}

// Runs inside the local fixture. A lock is conditional on the complete budget.
function browserPort({get,snapshot,post,onCommit,runTransaction}){
 return async(ref,transform)=>{
  const match=/^(sisventas\/presupuestos\/[A-Za-z0-9_-]{1,128})\/conversionEnCurso$/.exec(ref.path);
  if(!match)return runTransaction({ref,transform,get,post,snapshot,onCommit});
  const path=match[1],actual=(await get({path})).val();
  if(!actual)throw Error('Unknown budget');
  const current=actual.conversionEnCurso??null;
  const lock=transform(structuredClone(current));
  if(lock===undefined||JSON.stringify(current)===JSON.stringify(lock)){
   return {committed:false,snapshot:snapshot(current)};
  }
  const next=structuredClone(actual);
  if(lock===null)delete next.conversionEnCurso;
  else next.conversionEnCurso=lock;
  const reply=await post({path,actual,next});
  if(reply.committed===true)onCommit(ref,lock);
  return {committed:reply.committed===true,snapshot:snapshot(reply.value?.conversionEnCurso??null)};
 };
}
function script(){
 return '('+browserPort.toString()+')({get:fbGet,snapshot,runTransaction:'+Transaction.runTransaction.toString()+`,
  async post(body){
   const response=await realFetch('/fixture-budget-sdk-transaction',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer fixture-token'},body:JSON.stringify(body)});
   if(!response.ok)throw Error('Budget fixture transaction rejected');
   return response.json();
  },
  onCommit(ref,value){
   __moduleAudit.writes.push({path:ref.path,value:structuredClone(value)});
   for(const row of fixtureLive)if(row.active){row.waiting=true;queueMicrotask(row.deliver);}
  }
 })`;
}
function coordinate(backend){
 const {schema,generation}=backend.get('sv_client_accounts_config');
 const proof={schema,generation,writerMode:'coordinated-v1',scopeBootstrapVersion:1};
 backend.state.sv_commercial_pages_config.accountWriter=proof;
 Object.assign(backend.state.sv_client_accounts_config,proof);
}
function isConversion(command){
 if(command?.kind!=='atomic')return false;
 const patch=command.value||{};
 return Object.keys(patch).some(key=>{
  const match=/^sisventas\/ventas\/ppto_([A-Za-z0-9_-]+)$/.exec(key);
  return match&&patch['sisventas/presupuestos/'+match[1]+'/estado']==='convertido';
 });
}
module.exports={create,script,coordinate,isConversion};
