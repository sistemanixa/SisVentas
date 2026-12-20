'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const Point=require('./helpers/f4-point.cjs');
const {open}=require('./helpers/f4-controller-port.cjs');
const {resume}=require('./helpers/f4-point-resume.cjs');
const {restore}=require('./helpers/f4-point-restore.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const {target}=require('./helpers/f4-group-contract.cjs');
const DB=require('./helpers/oc-integral-sqlite.cjs');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f4-port-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const child=spawnSync(process.execPath,[require.resolve('./f4-point-restart.integration.cjs'),'writer','ready'],{
  windowsHide:true,encoding:'utf8',env:{...process.env,TMP:dir,TEMP:dir,TMPDIR:dir,NODE_TEST_CONTEXT:''}});
 a.equal(child.status,76,child.stderr+child.stdout);
 const {file,review}=JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1));
 a.equal(path.dirname(path.dirname(file)),dir);
 const user={uid:'u',authUid:'u',sessionId:'demo-pagos123',accessVersion:1};
 const options={file,kind:'v4-fictional',session:()=>({...user})};
 const restarted=resume(options);
 a.notEqual(restarted.id,review.id);
 const rows=new Map(),actions=[];
 const storage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
 const view={target,primary:"demoMain",keys:["demoMain","demoKeep","demoSecond"]};
 const connect=checkpoint=>open({...options,selection:()=>view,storage,checkpoint,observe:action=>actions.push(action)});
 const inspect=fn=>{const db=DB.open(file);try{return fn(db);}finally{db.close();}};
 return {options,view,user,rows,actions,connect,inspect,restarted,old:Controller.ticket(review)};
}
function review(port,ask,report=a.fail){
 const ctx={SVAdminDeleteControllerV4:Controller};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),ctx);
 const keys=['demoMain','demoSecond','demoKeep'];
 return ctx.SVClientGroupReview.review({port,current:port.current,target,title:'Grupo',keys,names:keys.map(k=>'Domicilio · '+k),ask,report});
}
test('F4 controlador de grupo, acuse perdido, reapertura y sólo consulta del ID',async t=>{
 const f=fixture(t),before=f.inspect(db=>db.count());
 const first=f.connect(p=>{if(p==='committed')throw Error('Acuse perdido');});
 const ref=Controller.ticket(f.restarted);
 try{
  const result=await review(first.port,async message=>{
   a.match(message,/grupo completo/);a.match(message,/Credenciales a eliminar: 3/);
   for(const k of ['demoMain','demoSecond','demoKeep'])a.ok(message.includes(k));
   return true;
  });
  a.equal(result.status,'unknown');
  a.deepEqual(JSON.parse([...f.rows.values()][0]),ref);
  a.deepEqual(f.actions,['preview','confirm']);
 }finally{first.close();}
 a.equal(f.inspect(db=>db.count()),before+1);
 const wrong=f.connect();
 try{
  await a.rejects(wrong.port.send('resolve',{...ref,reviewHash:'0'.repeat(64)}));
  a.deepEqual(JSON.parse([...f.rows.values()][0]),ref);
 }finally{wrong.close();}
 const again=f.connect();
 try{
  const reports=[];
  await review(again.port,async message=>{a.ok(message.includes(ref.id));return true;},m=>reports.push(m));
  a.equal(reports.length,1);a.match(reports[0],/confirmada/);
  a.equal(f.rows.size,0);
  a.deepEqual(f.actions,['preview','confirm','resolve','resolve']);
  const api=Controller.create(again.port);
  const ack=await api.backup(ref);
  a.equal(ack.status,'committed');a.equal(ack.id,ref.id);
  const copy=restore({...f.options,receipt:ack});
  try{a.equal(copy.paths.length,20);}finally{copy.close();}
  a.equal(f.inspect(db=>db.count()),before+1);
  await a.rejects(api.backup({...ack,backupHash:'0'.repeat(64)}));
  api.dispose();
 }finally{again.close();}
});
test('F4 grupo exacto, cancelación y confirmación única del nuevo ticket',async t=>{
 const f=fixture(t),host=f.connect(),{port}=host;
 try{
  const before=f.inspect(db=>db.count());
  for(const other of [{scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'},{scope:'grupo',groupKey:'otro'},{scope:'venta',saleKey:'s'}])
   await a.rejects(port.send('preview',{target:other,reverseSales:[]}));
  await a.rejects(port.send('preview',{target,reverseSales:['s']}));
  await a.rejects(port.send('confirm',f.old));
  f.view.keys[1]='c';
  await a.rejects(port.send('preview',{target,reverseSales:[]}));
  f.view.keys[1]='demoKeep';
  const previewed=await port.send('preview',{target,reverseSales:[]});
  f.view.primary='demoSecond';
  await a.rejects(port.send('confirm',Controller.ticket(previewed)));
  f.view.primary='demoMain';
  const cancelled=await review(port,async()=>false);
  a.equal(cancelled.status,'cancelled');
  const writer=Point.open(f.options);
  try{a.throws(()=>writer.confirm(f.restarted));}finally{writer.close();}
  a.equal(f.inspect(db=>db.count()),before);
  const api=Controller.create(port),preview=await api.preview(api.request(target));
  a.notEqual(preview.id,cancelled.id);
  const [one,two]=await Promise.all([api.confirm(preview),api.confirm(preview)]);
  a.deepEqual(one,two);a.equal(one.status,'committed');
  a.deepEqual(await api.backup(one),one);
  a.equal(f.inspect(db=>db.count()),before+1);
  api.dispose();
 }finally{host.close();}
});
test('F4 cambio de sesión y revocación antes de confirmar conservan el grupo',async t=>{
 const f=fixture(t),host=f.connect(),api=Controller.create(host.port);
 try{
  const preview=await api.preview(api.request(target));
  f.user.authUid='other';
  a.throws(()=>api.confirm(preview),{code:'SV_DELETE_SESSION'});
  f.user.authUid='u';
  const authorized=f.connect(),prepared=await authorized.port.send('preview',{target,reverseSales:[]});
  f.inspect(db=>db.mutate('sv_permisos/admin/acciones/clientes/eliminar',false));
  try{await a.rejects(authorized.port.send('confirm',Controller.ticket(prepared)));}finally{authorized.close();}
  const fresh=f.connect();
  try{await a.rejects(fresh.port.send('preview',{target,reverseSales:[]}));}finally{fresh.close();}
  f.inspect(db=>{a.ok(db.point('sisventas/clientes/demoMain'));a.equal(db.one(preview.id),null);});
 }finally{api.dispose();host.close();}
});
test('F4 · revocar el rol con UID y sesión iguales oculta la revisión y conserva el diario',async t=>{
 const f=fixture(t),first=f.connect(p=>{if(p==='committed')throw Error('acuse perdido');});
 try{
  const result=await review(first.port,async()=>true);
  a.equal(result.status,'unknown');
 }finally{first.close();}
 const entries=[...f.rows],calls=f.actions.slice(),next=f.connect(),messages=[];
 try{
  const api=Controller.create(next.port);
  f.inspect(db=>db.mutate('sv_chat_roles/u/rol','tecnico'));
  a.equal(next.port.current(),true);
  await review(next.port,m=>{messages.push(m);return false;},m=>messages.push(m));
  a.deepEqual(messages,[]);
  a.throws(()=>api.pending(),{code:'SV_DELETE_SESSION'});
  a.deepEqual([...f.rows],entries);a.deepEqual(f.actions,calls);
 }finally{next.close();}
});
