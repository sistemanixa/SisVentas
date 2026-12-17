'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Chain=require('./helpers/historical-reference-chain.cjs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {coordinate}=require('./helpers/commercial-budget-port.cjs');
const {install}=require('./helpers/f8-client-atomic.cjs');
const F8=require('./helpers/f8-operator.cjs');
const client='sisventas/clientes/',index='sisventas/clientes_unificados_indice/',group='sisventas/clientes_unificados/';
async function open(){
 const data={clientes:{foreign:{id:'C0',nombre:'Otra cuenta'}},ventas:{},pagos:{},presupuestos:{},productos:{},ordenes:{},ordenes_trabajo:{}};
 const b=await createCoordinatedBackend(data);
 coordinate(b);
 const f=await Chain.create({}, {...b,synthetic:{data}});
 const {read}=install(f);
 const first=(await f.root.fbGuardarCliente({id:'C1',nombre:'F8LOCAL PRUEBA',dir:'AVENIDA FICTICIA 17',telefono:'1123456789',activo:true})).cliente.fbKey;
 read();
 const ref=f.get(index+first);
 F8.checkClientCommit(f,first,ref.clienteKey);
 const p=group+ref.clienteKey;
 const attempt={},values={id:'C2',nombre:'F8LOCAL PRUEBA',telefono:'1123456790',sedeCategoria:'SUCURSAL',dir:F8.secondAddress,activo:true,_clienteEstructuraDestinoKey:ref.clienteKey};
 const save=()=>f.root.fbGuardarCliente({...values},{intento:attempt});
 return {f,read,first,p,ref,save};
}
test('F8 · nueva sede, dos pulsaciones y pérdida de respuesta posterior al commit recuperan lo mismo sin reenviar',async()=>{
 const {f,read,first,ref,save,p}=await open();
 const prior=f.get(p),original=f.get(client+first),send=f.root.fetch;
 const values=new Map(),verification=[];
 f.root.sessionStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 f.root.fbDB.app={options:{databaseURL:'https://cliente-f8.invalid'}};
 const Recovery=require('../js/core/labor-write-recovery');
 const recovery=f.root.SVLaborWriteRecovery=Recovery.create(f.root);
 let committed,transmitted;
 const firstResponse=new Promise(resolve=>{transmitted=resolve;});
 f.root.fetch=async(url,options)=>{
  const route=new URL(url).pathname;
  if(route==='/laboral/operacion'){
   const actor=await f.gateway.authorize({method:options.method,url:route,headers:{authorization:options.headers.Authorization}});
   const body=JSON.parse(options.body);verification.push(body);
   return Response.json(await f.gateway.resolve(actor,body));
  }
  const response=await send(url,options);
  a.equal(response.ok,true);
  committed=structuredClone(f.state);
  transmitted();
  throw Error('Respuesta perdida');
 };
 const running=Promise.all([save(),save()]);
 await Promise.race([firstResponse,running.then(()=>a.fail('Sin acuse no hay confirmación'))]);
 await new Promise(resolve=>setImmediate(resolve));
 a.equal(recovery.state().id,f.commands[1].id);a.equal(values.size,1);
 const pending=recovery.state();
 a.equal(pending.status,'unknown');a.equal(verification.length,0);
 a.equal((await recovery.check()).status,'confirmed');
 const results=await running;
 a.deepEqual(results[0],results[1]);
 a.deepEqual(verification,[{id:f.commands[1].id,digest:pending.digest}]);
 a.equal(values.size,0);a.equal((await recovery.check()).status,'none');
 a.ok(committed);a.equal(f.commands.length,2);a.equal(f.commits.length,2);
 f.root.fetch=send;
 read();
 const result=await save();
 const key=result.cliente.fbKey;
 a.equal(results[0].cliente.fbKey,key);
 a.equal(F8.verifySite(f,key).clienteKey,ref.clienteKey);
 F8.checkClientCommit(f,key,ref.clienteKey);
 a.deepEqual(f.get(p+'/sedes/'+ref.sedeKey),prior.sedes[ref.sedeKey]);
 a.deepEqual(f.get(client+first),original);
 a.deepEqual(f.get(client+'foreign'),{id:'C0',nombre:'Otra cuenta'});
 a.deepEqual(f.state,committed);a.equal(f.commands.length,2);a.equal(f.commits.length,2);
 require('./helpers/labor-ui-flow.cjs').apply(f.state,{[p+'/sedes/'+F8.verifySite(f,key).sedeKey+'/direccion']:'CAMBIO POSTERIOR'});
 const changed=structuredClone(f.state);
 await a.rejects(save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
 a.deepEqual(f.state,changed);a.equal(f.commands.length,2);a.equal(f.commits.length,2);
});
for(const clash of ['ficha','índice','grupo'])test('F8 · choque de '+clash+' entre comparación y envío conserva los demás registros',async()=>{
 const {f,p,save}=await open();
 let image;
 const send=f.root.fetch;
 f.root.fetch=async(url,opts)=>{
  const command=JSON.parse(opts.body);
  const id=Object.keys(command.expectedHashes).find(x=>x.startsWith(client)).slice(client.length);
  const entry=clash==='ficha'?[client+id,{nombre:'Otro'}]:clash==='índice'?[index+id,{clienteKey:'otro',sedeKey:'s'}]:[p+'/nombre','Edición concurrente'];
  require('./helpers/labor-ui-flow.cjs').apply(f.state,{[entry[0]]:entry[1]});
  image=structuredClone(f.state.sisventas);
  const response=await send(url,opts);
  a.equal(response.status,409);
  a.equal((await response.json()).code,'SV_CAS_CONFLICT');
  return response;
 };
 await a.rejects(save(),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
 a.ok(image);a.deepEqual(f.state.sisventas,image);
 a.equal(f.commits.length,1);a.equal(f.commands.length,2);
});
test('F8 · baja del actor antes de autorizar el segundo domicilio impide el alta completa',async()=>{
 const {f,save}=await open();
 const send=f.root.fetch,before=f.get('sisventas');
 f.root.fetch=(...args)=>{f.state.sv_chat_roles.u.activo=false;return send(...args);};
 await a.rejects(save(),{statusCode:403});a.equal(f.state.sv_chat_roles.u.activo,false);
 a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,1);
});

async function quickFixture(){
 const {f}=await open(),w=f.root,nodes={},selected=[],messages=[],push=w.fbPush;
 let direct=0;
 const input=id=>nodes[id]??={value:'',dataset:{},focus(){}};
 Object.assign(w,{_ocultarDropGlobal(){},escapeHTML:String,notify:text=>messages.push(text),
  fbPush(...args){if(args.length>1){direct++;throw Error('Alta directa fuera de contrato');}return push(...args);},
  document:{getElementById:id=>id==='modal-alta-rapida-cli'?nodes[id]:input(id),
   createElement:()=>({style:{},addEventListener(){},querySelectorAll(){return [];},remove(){delete nodes[this.id];}}),
   body:{appendChild(node){nodes[node.id]=node;}}},
  _gFilterDropSel:(origin,name,key)=>selected.push({origin,name,key})});
 require('./helpers/app-functions.cjs').load(w,['_abrirAltaRapidaCliente','_guardarAltaRapidaCliente']);
 w._abrirAltaRapidaCliente('pp-cli','Ana Pérez');
 input('arc-nombre').value='Ana';input('arc-apellido').value='Pérez';input('arc-dir').value='Nueva 14';
 return {f,w,selected,messages,direct:()=>direct,save:()=>w._guardarAltaRapidaCliente('pp-cli')};
}
test('alta rápida · doble pulsación vincula una vez ficha, índice y sede con el escritor de Clientes',async()=>{
 const {f,w,selected,messages,direct,save}=await quickFixture();
 await Promise.all([save(),save()]);a.equal(direct(),0);a.equal(f.commands.length,2,messages.join(' '));
 a.equal(f.commits.length,2);a.equal(selected.length,1);
 const {key,name}=selected[0];a.equal(name,'Ana Pérez');a.equal(f.get(client+key).direccion,'Nueva 14');
 F8.checkClientCommit(f,key,f.get(index+key).clienteKey);
 a.equal(w.clientesData.filter(r=>r.fbKey===key).length,1);
});
test('alta rápida · cambio de identidad desde apertura impide escribir o seleccionar',async()=>{
 const {f,w,direct,selected,save}=await quickFixture();
 w.currentUserUid='otro';await save();a.equal(direct(),0);a.equal(f.commands.length,1);a.equal(selected.length,0);
});
test('alta rápida · sin acuse espera el recibo del mismo ID antes de seleccionar, sin otro envío',async()=>{
 const {f,w,direct,selected,save}=await quickFixture();
 const send=w.fetch,store=new Map(),checks=[];
 w.sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 w.fbDB.app={options:{databaseURL:'https://cliente-f8.invalid'}};
 const recovery=w.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(w);
 let lost,after;
 const committed=new Promise(resolve=>{lost=resolve;});
 w.fetch=async(url,options)=>{
  const route=new URL(url).pathname;
  if(route==='/laboral/operacion'){
   const actor=await f.gateway.authorize({method:options.method,url:route,headers:{authorization:options.headers.Authorization}});
   const body=JSON.parse(options.body);checks.push(body);
   return Response.json(await f.gateway.resolve(actor,body));
  }
  const response=await send(url,options);a.equal(response.ok,true);
  after=structuredClone(f.state);lost();throw Error('Respuesta perdida');
 };
 const running=save();
 await Promise.race([committed,running.then(()=>a.fail('Se cerró el alta antes del acuse'))]);
 await new Promise(resolve=>setImmediate(resolve));
 const pending=recovery.state();a.equal(pending.status,'unknown');a.equal(pending.id,f.commands[1].id);
 await save();a.equal(selected.length,0);a.equal(store.size,1);
 a.equal((await recovery.check()).status,'confirmed');await running;
 a.deepEqual(checks,[{id:pending.id,digest:pending.digest}]);a.equal(selected.length,1);
 a.equal(f.commands.length,2);a.equal(f.commits.length,2);a.equal(direct(),0);a.deepEqual(f.state,after);a.equal(store.size,0);
});
