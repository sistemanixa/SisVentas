'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Overlay=require('../scripts/lib/employee-resources-runtime-overlay.cjs');
const inject="Object.assign(override.token,require('./employee-resources-policy').reserved(actor?.claims));if(actor?.employeeResources||actor.operation?.startsWith('employee-resources-')){Object.assign(override.token,require('./employee-resources-policy').validate(actor,lease,patch));}";
const fixture=api=>"function commit(){const override=service('commit',lease,actor);return override;}\nconst api={"+api+",acquire,commit,abort,query};";
test('native and Accounts-derived stores are the only two accepted API anchors',()=>{
 for(const name of ['read','read,readQuery']){const source=fixture(name),out=Overlay.store(source);assert.ok(out.includes('employeeResourcesCommitVersion:1,'+name));assert.equal(out.replace('employeeResourcesCommitVersion:1,','').replace(inject,''),source);assert.throws(()=>Overlay.store(out));}
 for(const source of [fixture('read,query'),fixture('read')+'\n'+fixture('read,readQuery'),fixture('read')+'\nconst api={read,acquire,commit,abort,',fixture('read').replace('const api=','const api =')])assert.throws(()=>Overlay.store(source));
});
test('real reviewed Accounts assembly preserves readQuery, writer claims and all unrelated native bytes',{skip:!process.env.SV_CLIENT_ACCOUNTS_ASSEMBLY},()=>{
 const root=process.env.SV_CLIENT_ACCOUNTS_ASSEMBLY,source=fs.readFileSync(path.join(root,'labor-rtdb-store.js'),'utf8'),out=Overlay.store(source);
 assert.ok(source.includes('const api={read,readQuery,acquire,commit,abort,'));assert.equal(out.replace('employeeResourcesCommitVersion:1,','').replace(inject,''),source);new vm.Script(out,{filename:'combined-labor-rtdb-store.js'});
 const originalIndex=fs.readFileSync(path.join(root,'index.js'),'utf8'),index=Overlay.index(originalIndex);
 assert.equal((index.match(/await employeeResourcesHTTP\(req,res\)/g)||[]).length,1);assert.ok(index.includes("if(req.method!=='OPTIONS'&&await employeeResourcesHTTP(req,res))return;"));new vm.Script(index,{filename:'combined-index.js'});assert.throws(()=>Overlay.index(index));
});

const source=n=>fs.readFileSync(path.resolve(__dirname,'../cotizador',n),'utf8').replace(/\r\n/g,'\n');
test('V4 verifies the complete current account and clothing package independently of the older assembly',()=>{
 const {files,activation}=Overlay.assembleV4(source);
 assert.equal(activation,false);
 assert.equal(Object.keys(files).length,30);
 for(const [name,text] of Object.entries(files)){
  new vm.Script(require('node:module').wrap(text),{filename:name});
  if(!['index.js','labor-rtdb-store.js'].includes(name))assert.equal(text,source(name));
  assert.throws(()=>Overlay.assembleV4(n=>source(n)+(name===n?' ':'')),/sin verificar/);
 }
 const store=files['labor-rtdb-store.js'];
 assert.equal(store.split(inject).length,2);
 assert.equal(store.replace(inject,'').replace('employeeResourcesCommitVersion:1,',''),source('labor-rtdb-store.js'));
 assert.equal(files['index.js'].split('await employeeResourcesHTTP(req,res)').length,2);
 assert.throws(()=>Overlay.store(source('labor-rtdb-store.js')),/incompatible/);
});
test('V4 isolated routes keep authorization and remain disabled without the exact flag',async()=>{
 const js=Overlay.assembleV4(source).files['index.js'];
 const start=js.indexOf('const employeeResources='),end=js.indexOf('const employeeAvailability =',start);
 assert.ok(start>0&&end>start);
 const make=new Function('require','laborWriteGateway','laborRuntime','laborScopedEnabled','process','readBody','send',
  js.slice(start,end)+'return employeeResourcesHTTP;');
 const local=require('node:module').createRequire(path.resolve(__dirname,'../cotizador/index.js'));
 for(const [scoped,flag,deny] of [[true,undefined,false],[false,'true',false],[true,'true',true]]){
  let calls=0;
  const gateway={async authorize(){calls++;if(deny)throw Object.assign(Error('denegado'),{statusCode:403});return {uid:'fixture'};}};
  const noWrite=()=>assert.fail('unexpected access');
  const handle=make(local,gateway,{store:{employeeResourcesCommitVersion:1,read:noWrite},guard:{run:noWrite}},scoped,
    {env:{EMPLOYEE_RESOURCES_ENABLED:flag}},noWrite,(res,status,value)=>Object.assign(res,{status,value}));
  for(const domain of ['indumentaria','categorias']){
   const response={setHeader(){}};
   assert.equal(await handle({method:'GET',url:'/recursos-empleados/'+domain,headers:{}},response),true);
   assert.equal(response.status,deny?403:503);
   if(!deny)assert.equal(response.value.code,'SV_EMPLOYEE_RESOURCES_NOT_READY');
  }
  assert.equal(await handle({url:'/otras'},{}),false);
  assert.equal(calls,2);
 }
});
