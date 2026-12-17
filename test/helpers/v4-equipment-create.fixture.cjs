'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {createCoordinatedBackend}=require('./coordinated-backend.cjs'),{currentFixture}=require('./v4-p1-current-fixture.cjs'),P=require('../../js/core/permission-index');
const Labor=require('../../js/core/labor-writes'),Recovery=require('../../js/core/labor-write-recovery'),Equipment=require('../../js/core/v4/equipment-create-session');
async function fixture(){
 const b=await createCoordinatedBackend({equipos:{},inventario_operativo:{p:{general:7.25,stockFlowRevision:3}},ventas:{sale:{id:'V-FIXTURE',total:100,responsableUid:'u'}},pagos:{keep:{ventaFbKey:'sale',monto:12.34}}});b.state.sv_permisos=P.build({admin:{}});
 let sequence=0,lose=null,denyRead=false;const requests=[],direct=[];
 function attach(f,{storage=new Map(),databaseURL='https://fixture.invalid/',series='ABC',ui=true,coordinated=false}={}){
  const root=f.c,app={options:{databaseURL}},manualTransaction=root.fbRunTransaction;
  Object.assign(root,{isAuthenticated:true,fbApp:app,fbDB:{app},fbAuth:{app,currentUser:{uid:'u',getIdTokenResult:async()=>({token:'fixture-token',claims:{}})}},currentUserUid:'u',currentRole:'admin',_svOperacionesSesionEpoch:1,PERMISOS_ROLES:structuredClone(b.state.sv_permisos),crypto:{subtle:crypto.webcrypto.subtle,randomUUID:()=> 'equipment-operation-'+String(++sequence).padStart(8,'0')},sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)}});
  root.permisoModulo=name=>root.PERMISOS_ROLES[root.currentRole]?.indiceModulos?.[name]===true;
  root.svPuedeLeerDominio=domain=>domain==='equipos'&&root.permisoModulo('equipos');
  root.SVServiceAuth={headers:async headers=>({...headers,Authorization:'Bearer fixture-token'})};
  root.fetch=async(url,options)=>{
   const u=new URL(url),path=u.pathname,method=options.method;requests.push({path,method,body:options.body?JSON.parse(options.body):null});
   if(method==='GET'){
    assert.equal(u.origin,new URL(databaseURL).origin);assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(u.searchParams.get('auth'),'fixture-token');assert.equal([...u.searchParams.keys()].join(','),'auth');
    const match=/^\/sisventas\/equipos\/(eqserie_[a-f0-9]{64})\.json$/.exec(path);assert(match,'exact equipment point only');if(denyRead)return new Response('{"error":"Synthetic denied"}',{status:403});
    const actor=await b.gateway.authorize({method:'POST',url:'/laboral/operacion',headers:{authorization:'Bearer fixture-token'}}),value=await b.store.readAsUser('sisventas/equipos/'+match[1],actor);return new Response(JSON.stringify(value));
   }
   assert.equal(u.origin,'https://gateway.invalid');assert.equal(method,'POST');assert(['/laboral/escritura','/laboral/operacion'].includes(path));
   const body=JSON.parse(options.body),actor=await b.gateway.authorize({method:'POST',url:path,headers:{authorization:options.headers.Authorization}});let status=200,data;
   try{if(path==='/laboral/escritura'){b.commands.push(structuredClone(body));data=await b.gateway.write(actor,body);}else data=await b.gateway.resolve(actor,body);}catch(error){status=error.statusCode||503;data={ok:false,code:error.code,mensaje:error.message};}
   if(lose&&lose({path,status,body})){lose=null;throw Error('Synthetic ACK loss after actual gateway outcome');}
   return new Response(JSON.stringify(data),{status});
  };
  root.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://gateway.invalid'};
  const ref=(_db,path='')=>({path,key:path.split('/').at(-1),toString:()=>new URL(path,databaseURL).href});
  const sdk={ref,get:async r=>({val:()=>b.get(r.path),exists:()=>b.get(r.path)!==null}),push:r=>ref(root.fbDB,r.path+'/random-'+(++sequence))};
  for(const name of ['set','update','remove','runTransaction'])sdk[name]=()=>{direct.push(name);throw Error('Direct SDK write forbidden');};
  root.SVLaborWrites=Labor.create(root);root.SVLaborWrites.install({sdk});
  if(coordinated)root.fbRef=ref;else root.fbRunTransaction=manualTransaction;
  root.SVLaborWriteRecovery=Recovery.create(root);root.SVEquipmentCreateSessionV4=Equipment;
  vm.runInNewContext(fs.readFileSync(require.resolve('../../js/core/data-readiness.js'),'utf8'),{URL,window:{addEventListener(){},set SVDataReadiness(value){root.SVDataReadiness=value;},get SVDataReadiness(){return root.SVDataReadiness;}},document:{addEventListener(){}},requestAnimationFrame(){}});
  root.SVDataReadiness.beginSource('equipos','sisventas/equipos').ready();f.nodes['eq-f-serie'].value=series;
  if(ui){const doc=require('./exterior-tabs-dom.cjs').createDocument(),host=f.nodes['eq-ficha-view'];host.children=[];host.appendChild=node=>{host.children.push(node);node.parentElement=host;f.nodes[node.id]=node;return node;};root.document.createElement=tag=>{const node=doc.createElement(tag);node.remove=()=>{delete f.nodes[node.id];const at=host.children.indexOf(node);if(at>=0)host.children.splice(at,1);node.parentElement=null;};return node;};}
  return Object.assign(f,{storage,session:()=>Equipment.bind(root),databaseURL});
 }
 function host(options){return attach(currentFixture('equipment-report-operations.test.cjs'),options);}
 return{backend:b,requests,direct,host,attach,loseNext:predicate=>lose=predicate||(({path,status})=>path==='/laboral/escritura'&&status===200),denyPoint:value=>denyRead=value};
}
async function until(check){for(let i=0;i<500;i++){const value=check();if(value)return value;await new Promise(setImmediate);}throw Error('Expected fixture phase not reached');}
module.exports={fixture,until};
