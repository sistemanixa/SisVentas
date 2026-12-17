'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.resolve(__dirname,file),'utf8').replaceAll('\r','');
function setup(){
 const data={'sv_chat_roles/u':{activo:true,rol:'vendedor'},'sv_permisos/vendedor':{indiceVersion:2,indiceModulos:{productos:true}},'sisventas/proveedores':{p:{nombre:'Demo',password:'PRIVATE'}}};
 const calls=[],db={ref:p=>({get:async()=>{calls.push(p);return{val:()=>data[p]??null};}})};
 const employee=require('../cotizador/employee-directory').createEmployeeDirectory({db,auth:{verifyIdToken:async(t,r)=>{a.equal(r,true);return{uid:'u'};}}});
 const api=require('../cotizador/supplier-directory').createSupplierDirectory({db,authorize:employee.authorizeSupplier});
 return {data,calls,api,identify:()=>api.authorize({headers:{authorization:'Bearer fake'}})};
}
test('proveedores consulta permisos una vez al leer y conserva ambos controles de perfil',async()=>{
 const f=setup(),who=await f.identify();a.deepEqual(who,{uid:'u'});
 a.deepEqual(await f.api.read(who),{p:{nombre:'Demo'}});
 a.deepEqual(f.calls,['sv_chat_roles/u','sv_access_resets/u','sv_chat_roles/u','sv_permisos/vendedor','sisventas/proveedores']);
});
for(const kind of ['role','modules','reset'])test('proveedores bloquea '+kind+' sin listar',async()=>{
 const f=setup();
 if(kind==='reset')f.data['sv_access_resets/u']={required:true};
 await a.rejects(async()=>{const who=await f.identify();if(kind==='role')f.data['sv_chat_roles/u'].activo=false;
 if(kind==='modules')f.data['sv_permisos/vendedor'].indiceModulos={};
 await f.api.read(who);},{statusCode:403});
 a(!f.calls.includes('sisventas/proveedores'));
});
test('comisiones espera al segundo participante y falla antes de tomar el trabajo si una lectura falla',async()=>{
 const setup=new Function('require',read('commission-generation.test.cjs').split("test('")[0]+';return setup')(require);
 const s=setup({sale:{comisionado2FbKey:'e2'}}),data=s.db.root.sisventas;
 data.empleados.e2={nombre:'Demo'};data.config.comisionesEmpleados.e2={pct:20};
 const ref=s.db.ref.bind(s.db);let second=false;
 s.db.ref=p=>{const r=ref(p);if(p==='sisventas/ctaemp/e')r.get=async()=>{throw Error('denied');};
 if(p==='sisventas/ctaemp/e2')r.get=async()=>{await new Promise(resolve=>setImmediate(resolve));second=true;return {val:()=>null};};return r;};
 const actor=await s.actor();await a.rejects(s.svc.generate(actor,{ventaFbKey:'sale'}),/denied/);
 a(second);a.deepEqual(data.gastos,{});a(!s.db.root.sv_commission_generation?.sale);
});
test('reclamos vuelve a verificar los originales y deniega ante un cambio final sin borrar',async()=>{
 const source=read('helpers/sale-delete-native-http-lab.cjs').split(' const server=http.createServer')[0];
 a(!source.includes('.listen('));
 const create=new Function('require','__dirname',source+'\nreturn {get,set,commits,adapter,runtime}}\nreturn create')(require,path.resolve(__dirname,'helpers'));
 const fixture=new Function('require','make',read('claim-delete-http-flow.test.cjs').split('function completedDocumentaryOrder')[0].replace("require('./helpers/sale-delete-native-http-lab.cjs').create",'make')+';return fixture')(require,create);
 const f=await fixture(),store=f.runtime.store,old=store.readAsUser.bind(store);
 let count=0;
 store.readAsUser=async(p,actor)=>{const x=await old(p,actor);if(p==='sisventas/reclamos/claim'&&++count===2)return null;return x;};
 const before=structuredClone(f.get('sisventas'));
 const r=await f.adapter.handle({method:'POST',url:'/comerciales/reclamos/eliminar',headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}},f.claimBody()).catch(e=>e);
 a.equal(r.statusCode,403);a.equal(count,2);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);
});
