'use strict';
const {test,before,after}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),net=require('node:net'),cp=require('node:child_process'),os=require('node:os');
const source=process.env.SV_OT_FIELDS_SOURCE_ROOT||'C:/SisVentas/.local/ot-checklist-direct-20261201',M=require(path.join(source,'cotizador/ot-fields-model')),Index=require(path.join(source,'cotizador/record-list-model')),{build}=require('../scripts/lib/ot-fields-direct-rules.cjs');
const ns='demo-ot-fields-only';let base,java,exited,fd,baselineRules;let sequence=0;
async function req(p='',method='GET',value,uid=null,query={}){const u=new URL(base+'/'+p+'.json?ns='+ns);for(const[k,v]of Object.entries(query))u.searchParams.set(k,String(v));const headers={'Content-Type':'application/json'};if(uid){const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);u.searchParams.set('auth',enc({alg:'none',typ:'JWT'})+'.'+enc({iss:'https://securetoken.google.com/'+ns,aud:ns,sub:uid,user_id:uid,iat:now,exp:now+300,firebase:{sign_in_provider:'custom'}})+'.');}else headers.Authorization='Bearer owner';return fetch(u,{method,headers,...(value===undefined?{}:{body:JSON.stringify(value)}),signal:AbortSignal.timeout(15000)});}
async function owner(p,value){const r=await req(p,'PUT',value);a.equal(r.status,200,await r.text());}
async function read(p){const r=await req(p);a.equal(r.status,200);return r.json();}
const permissions={indiceVersion:2,indiceModulos:{ordentrabajo:true},acciones:{ot:{editar:true,editarDatosAdministrativos:true}}};
function state(){const ot={id:'OT-FICTICIA',estado:'pendiente',fecha:'2026-12-03',hora:'09:00',horaFin:'10:00',duracion:'1 hora',tecnicoFbKey:'e',tecnico:'Empleado ficticio',dir:'Calle ficticia',direccion:'Calle ficticia',obs:'Anterior',materiales:[{productoKey:'p',vendida:2,entregada:2,instalada:2}],firmaClienteUrl:'FICTITIOUS',_svListRevision:3,_svListOperation:'prior'};return{sisventas:{ordenes_trabajo:{ot},listados_resumen:{ordenes_trabajo:{ot:Index.summary('ordenes_trabajo',ot)}},inventario_operativo:{p:{general:4,consumido:2}},empleados:{e:{nombre:'Empleado ficticio',activo:true}}},sv_chat_roles:{person:{activo:true,rol:'admin'},office:{activo:true,rol:'administrativo'},tech:{activo:true,rol:'tecnico'}},sv_permisos:{admin:permissions,administrativo:permissions,tecnico:permissions},sv_empleado_uid:{tech:{perfilFbKey:'profile'}},sv_usuarios:{profile:{uid:'tech',activo:true,empleadoFbKey:'e'}},sv_ot_checklists:{ot:{schema:1,checks:{preparacion:{0:true}},revision:1}}};}
function patch(ot,group,values,uid='person'){const p=M.plan(ot,group,values,{id:'fictional_operation_'+(++sequence),uid,at:Date.now()});const out=M.wire('ot',p);out['sv_ot_fields_audit/ot/'+p.operation].at={'.sv':'timestamp'};return out;}
before(async()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'sv-fields-emulator-')),server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));base='http://127.0.0.1:'+port;fd=fs.openSync(path.join(out,'java.log'),'w');java=cp.spawn(process.env.SV_TEST_JAVA||'C:/SisVentas/tmp/sales-indexed31719/java/jdk-21.0.13+9-jre/bin/java.exe',['-jar',process.env.SV_RTDB_EMULATOR_JAR||'C:/Users/gon_s/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar','--host','127.0.0.1','--port',String(port),'--single_project_mode','Error'],{windowsHide:true,stdio:['ignore',fd,fd]});exited=new Promise(r=>java.once('exit',r));let ready=false;for(let i=0;i<100&&!ready;i++){try{const r=await req();ready=r.ok;await r.body?.cancel();}catch{}if(!ready)await new Promise(r=>setTimeout(r,100));}a(ready,'own emulator ready');const raw=JSON.parse(fs.readFileSync(process.env.SV_OT_FIELDS_RULES_BASE||'C:/SisVentas/tmp/ot207-addition-diagnosis-20261203/installed-product-candidate-rules.private.json','utf8')),candidate=build(baselineRules=raw),r=await req('.settings/rules','PUT',candidate);a.equal(r.status,200,await r.text());},{timeout:30000});
after(async()=>{if(java?.exitCode===null){java.kill();await exited;}if(fd!==undefined)fs.closeSync(fd);});
async function nativeMerge(patch,uid,claims){const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),now=Math.floor(Date.now()/1000),jwt=enc({alg:'none',typ:'JWT'})+'.'+enc({iss:'https://securetoken.google.com/'+ns,aud:ns,sub:uid,user_id:uid,iat:now,exp:now+300,firebase:{sign_in_provider:'custom'},...claims})+'.';return new Promise((resolve,reject)=>{const socket=new WebSocket(base.replace('http:','ws:')+'/.ws?ns='+ns+'&v=5');let done=false;const finish=(result,error)=>{if(done)return;done=true;clearTimeout(timer);socket.close();error?reject(error):resolve(result);},timer=setTimeout(()=>finish(null,Error('Own native merge timeout')),20000);socket.addEventListener('error',()=>finish(null,Error('Own native socket failed')));socket.addEventListener('message',event=>{if(event.data==='0')return;try{const m=JSON.parse(event.data);if(m.t==='c'&&m.d?.t==='h')socket.send(JSON.stringify({t:'d',d:{r:1,a:'auth',b:{cred:jwt}}}));if(m.t==='d'&&m.d?.r===1){if(m.d.b?.s!=='ok')return finish(401);socket.send(JSON.stringify({t:'d',d:{r:2,a:'m',b:{p:'/',d:patch}}}));}if(m.t==='d'&&m.d?.r===2)finish(m.d.b?.s==='ok'?200:401);}catch(error){finish(null,error);}});});}
test('Agenda fecha index serves only the requested three-day range with actual admin JWT',async()=>{const input=state();input.sv_permisos.admin.indiceModulos.agenda=true;input.sisventas.agenda={before:{fecha:'2026-12-01',descripcion:'OUTSIDE_BEFORE'},day2:{fecha:'2026-12-02',descripcion:'Inside second'},day3:{fecha:'2026-12-03',descripcion:'Inside third'},day4:{fecha:'2026-12-04',descripcion:'Inside fourth'},after:{fecha:'2026-12-05',descripcion:'OUTSIDE_AFTER'},undated:{descripcion:'OUTSIDE_NO_DATE'}};await owner('',input);assertNoFecha();let response=await req('.settings/rules','PUT',baselineRules);a.equal(response.status,200,await response.text());const query={orderBy:JSON.stringify('fecha'),startAt:JSON.stringify('2026-12-02'),endAt:JSON.stringify('2026-12-04')};response=await req('sisventas/agenda','GET',undefined,'person',query);a.equal(response.status,400,'RTDB rejects unindexed REST range: '+await response.text());response=await req('.settings/rules','PUT',build(baselineRules));a.equal(response.status,200,await response.text());response=await req('sisventas/agenda','GET',undefined,'person',query);a.equal(response.status,200,await response.clone().text());const rows=await response.json();a.deepEqual(Object.keys(rows).sort(),['day2','day3','day4']);a.equal(Object.values(rows).length,3);a.doesNotMatch(JSON.stringify(rows),/OUTSIDE/);function assertNoFecha(){a.equal(baselineRules.rules.sisventas.agenda['.indexOn'].includes('fecha'),false,'The exact baseline must demonstrate the missing date index');}},{timeout:30000});
test('existing genuine Guard/Store service commit still removes OT and its summary',async()=>{const f=await require(path.join(source,'test/helpers/sale-delete-native-http-lab.cjs')).create({sourceRoot:source,mode:'targeted'});let capture;try{const result=await f.request(f.body());a.equal(result.status,200,JSON.stringify(result));a.equal(f.commits.length,1);capture=f.commits[0];}finally{await f.close();}a.equal(capture.override.token.svLaborService,true);await owner('',capture.before);a.equal(await nativeMerge(capture.patch,capture.override.uid,capture.override.token),200);a.equal(await read('sisventas/ordenes_trabajo/ot'),null);a.equal(await read('sisventas/listados_resumen/ordenes_trabajo/ot'),null);a.equal(await nativeMerge(capture.patch,capture.override.uid,capture.override.token),401,'old service replay remains denied');},{timeout:30000});
test('lost ACK is resolved by own event point read; history is bounded and never survives OT authorization loss',async()=>{await owner('',state());const ids={};for(const[uid,group,values]of [['person','obs',{obs:'Primera'}],['office','obs',{obs:'Segunda'}],['tech','obsTecnico',{obsTecnico:'Tercera'}]]){const p=patch(await read('sisventas/ordenes_trabajo/ot'),group,values,uid),key=Object.keys(p).find(k=>k.startsWith('sv_ot_fields_audit/'));ids[uid]=key;const ack=await req('','PATCH',p,uid);a.equal(ack.status,200);await ack.body.cancel();const recovered=await req(key,'GET',undefined,uid);a.equal(recovered.status,200);const event=await recovered.json();a.equal(event.uid,uid);a.equal(event.id,key.split('/').at(-1));a.deepEqual(event.values,values);}
 const absent=await req('sv_ot_fields_audit/ot/missing-operation','GET',undefined,'person');a.equal(absent.status,200);a.equal(await absent.json(),null);const auditBefore=await read('sv_ot_fields_audit'),q={orderBy:JSON.stringify('revision'),limitToLast:'2'};for(const uid of ['person','office','tech']){const r=await req('sv_ot_fields_audit/ot','GET',undefined,uid,q);a.equal(r.status,200);const events=Object.values(await r.json());a.equal(events.length,2);a.deepEqual(events.map(v=>v.revision).sort(),[2,3]);}
 for(const[p,uid,query]of [[ids.person,'office',{}],['sv_ot_fields_audit','person',{}],['sv_ot_fields_audit/ot','person',{}],['sv_ot_fields_audit/ot','person',{orderBy:JSON.stringify('revision')}],['sv_ot_fields_audit/ot','person',{orderBy:JSON.stringify('revision'),limitToLast:'51'}],['sv_ot_fields_audit/ot','person',{orderBy:JSON.stringify('revision'),limitToFirst:'2'}],['sv_ot_fields_audit/ot','person',{orderBy:JSON.stringify('uid'),limitToLast:'2'}]]){const r=await req(p,'GET',undefined,uid,query);a.equal(r.status,401,p+': '+await r.text());}
 await owner('sisventas/ordenes_trabajo/ot/tecnicoFbKey','other');for(const[p,query]of [[ids.tech,{}],['sv_ot_fields_audit/ot',q]])a.equal((await req(p,'GET',undefined,'tech',query)).status,401,'changed assignment revokes retained history');
 await owner('sv_permisos/admin/acciones/ot/editar',false);a.equal((await req(ids.person,'GET',undefined,'person')).status,401);await owner('sv_permisos/admin/acciones/ot/editar',true);await owner('sv_chat_roles/person/activo',false);a.equal((await req('sv_ot_fields_audit/ot','GET',undefined,'person',q)).status,401);await owner('sv_chat_roles/person/activo',true);await owner('sisventas/ordenes_trabajo/ot',null);for(const[p,query]of [[ids.person,{}],['sv_ot_fields_audit/ot/missing-operation',{}],['sv_ot_fields_audit/ot',q]])a.equal((await req(p,'GET',undefined,'person',query)).status,401,'retired OT no longer grants audit access');a.deepEqual(await read('sv_ot_fields_audit'),auditBefore,'retiring OT preserves audit RAW');
},{timeout:30000});
function closedState(){const s=state(),row=s.sisventas.ordenes_trabajo.ot;Object.assign(row,{estado:'completada',obsTecnico:'',conformidadCliente:'Conforme',nombreConformidad:'Nombre ficticio',notasTecnico:[{fotoUrl:'https://example.invalid/fictitious-photo.jpg'}]});s.sisventas.listados_resumen.ordenes_trabajo.ot=Index.summary('ordenes_trabajo',row);return s;}
test('closed technical observation updates only its canonical documentary mirror',async()=>{await owner('',closedState());const original=await read('sisventas/ordenes_trabajo/ot'),physical=await read('sv_ot_checklists');for(const value of ['Trabajo documentado','',...([9,10,11,12,13,160,5760,8192,8202,8232,8233,8239,8287,12288,65279].map(c=>String.fromCharCode(c)))]){const row=await read('sisventas/ordenes_trabajo/ot'),p=patch(row,'obsTecnico',{obsTecnico:value}),r=await req('','PATCH',p,'person');a.equal(r.status,200,'chars='+JSON.stringify([...value].map(c=>c.charCodeAt(0)))+': '+await r.text());const saved=await read('sisventas/ordenes_trabajo/ot'),summary=await read('sisventas/listados_resumen/ordenes_trabajo/ot');a.deepEqual(summary._svListDocumental,require(path.join(source,'cotizador/payment-membership-index')).normalizeRtdb(Index.documental(saved)), 'canonical documentary snapshot');a.equal(saved._svListDocumental,undefined);a.deepEqual(saved.notasTecnico,original.notasTecnico);a.equal(saved.firmaClienteUrl,original.firmaClienteUrl);a.deepEqual(saved.materiales,original.materiales);}a.deepEqual(await read('sv_ot_checklists'),physical);});
test('documentary snapshots cannot forge evidence or hide data URI and structured baselines',async()=>{for(const kind of ['photos','signature','complete','missing','extra','original-doc','bad-old-doc','data-uri-new','data-uri-base','object-base']){await owner('',closedState());const row=await read('sisventas/ordenes_trabajo/ot'),p=patch(row,'obsTecnico',{obsTecnico:'Nueva nota'}),doc='sisventas/listados_resumen/ordenes_trabajo/ot/_svListDocumental',audit=Object.keys(p).find(k=>k.startsWith('sv_ot_fields_audit/'));if(kind==='photos')p[doc].fotos=2;if(kind==='signature')p[doc].firma=false;if(kind==='complete')p[doc].completo=!p[doc].completo;if(kind==='missing')p[doc].faltantes=['firma'];if(kind==='extra')p[doc].extra=true;if(kind==='original-doc')p['sisventas/ordenes_trabajo/ot/_svListDocumental']=p[doc];if(kind==='bad-old-doc')await owner(doc+'/fotos','invalid');if(kind==='data-uri-new'){p['sisventas/ordenes_trabajo/ot/obsTecnico']='DaTa:text/plain;base64,abc';p['sisventas/listados_resumen/ordenes_trabajo/ot/obsTecnico']='DaTa:text/plain;base64,abc';p[audit].values.obsTecnico='DaTa:text/plain;base64,abc';}if(kind==='data-uri-base'||kind==='object-base'){const prior=kind==='object-base'?{forged:'structure'}:'data:text/plain;base64,abc';await owner('sisventas/ordenes_trabajo/ot/obsTecnico',prior);p['sisventas/ordenes_trabajo/ot/_svOTFieldsBase'].values.obsTecnico={present:true,value:prior};p['sisventas/listados_resumen/ordenes_trabajo/ot/_svOTFieldsBase'].values.obsTecnico={present:true,value:prior};}const before=await read(''),r=await req('','PATCH',p,'person');a.equal(r.status,401,kind+': '+await r.text());a.deepEqual(await read(''),before,kind);}
},{timeout:30000});
test('direct multipatch updates one group and mirrors/audits it, retaining physical state',async()=>{await owner('',state());const physical=await read('sisventas/inventario_operativo'),checklist=await read('sv_ot_checklists');let row=await read('sisventas/ordenes_trabajo/ot');for(const[group,values]of [['programacion',{fecha:'2026-12-04',hora:'11:30',horaFin:'13:00',duracion:'1,5 horas'}],['obs',{obs:'Nueva observación'}],['prioridad',{prioridad:true}],['direccion',{dir:'Nueva calle',direccion:'Nueva calle',direccionPersonalizada:true}],['tecnico',{tecnico:'Empleado ficticio',tecnicoFbKey:'e'}],['tipoVisita',{tipoVisita:'Mantenimiento'}],['obsTecnico',{obsTecnico:'Observación técnica'}]]){const p=patch(row,group,values),r=await req('','PATCH',p,'person');a.equal(r.status,200,group+': '+await r.text());row=await read('sisventas/ordenes_trabajo/ot');a.deepEqual(row._svOTFieldsBase.values.fecha,{present:true,value:'2026-12-03'});a.equal(row._svOTFieldsBase.listRevision.value,3);a.equal(row._svListRevision,4+Object.keys(await read('sv_ot_fields_audit/ot')).length-1);}a.deepEqual(await read('sisventas/inventario_operativo'),physical);a.deepEqual(await read('sv_ot_checklists'),checklist);a.deepEqual(row.materiales,state().sisventas.ordenes_trabajo.ot.materiales);a.equal(row.firmaClienteUrl,'FICTITIOUS');});
test('assigned technician edits own observation only; office edits open metadata; admin edits closed OT',async()=>{for(const[uid,group,values,closed]of [['tech','obsTecnico',{obsTecnico:'Propia'},false],['office','obs',{obs:'Administración'},false],['person','obs',{obs:'Corrección administrativa'},true]]){await owner('',state());if(closed)await owner('sisventas/ordenes_trabajo/ot/estado','completada');const row=await read('sisventas/ordenes_trabajo/ot'),r=await req('','PATCH',patch(row,group,values,uid),uid);a.equal(r.status,200,uid+': '+await r.text());}});
test('rejects unauthorized, stale, broad, forged and replay writes with no mutation',async()=>{for(const kind of ['missing-audit','bad-date','bad-hour','empty-values','audit-history-edit','material-change','material-delete','ot-delete','summary-delete','audit-delete','base-second','stale-list','extra-stock','sale-link','wrong-summary','wrong-revision','base-forged','base-extra','foreign-uid','wrong-group','lease','role','revoked','module','blocked64','closed-office','unassigned','bad-binding','inactive-employee','postventa-missing','employee-name','audit-extra','date','replay']){await owner('',state());let uid='person',group='obs',values={obs:'Nueva'};if(['unassigned','bad-binding','inactive-employee'].includes(kind)){uid='tech';group='obsTecnico';values={obsTecnico:'Otra'};}if(kind==='closed-office'){uid='office';await owner('sisventas/ordenes_trabajo/ot/estado','completada');}if(kind==='role')await owner('sv_chat_roles/person/rol','vendedor');if(kind==='revoked')await owner('sv_permisos/admin/acciones/ot/editar',false);if(kind==='module')await owner('sv_permisos/admin/indiceModulos/ordentrabajo',false);if(kind==='blocked64')await owner('sv_permisos/admin/bloqueados/63','ordentrabajo');if(kind==='lease')await owner('sv_labor_guard',{expiresAt:Date.now()+60000});if(kind==='unassigned')await owner('sisventas/ordenes_trabajo/ot/tecnicoFbKey','other');if(kind==='bad-binding')await owner('sv_empleado_uid/tech/perfilFbKey','unknown');if(kind==='inactive-employee')await owner('sisventas/empleados/e/activo',false);if(kind==='postventa-missing'){group='tipoVisita';values={tipoVisita:'Reclamo post-venta'};}if(kind==='employee-name'){group='tecnico';values={tecnico:'Falso',tecnicoFbKey:'e'};}
 if(['bad-date','bad-hour'].includes(kind)){group='programacion';values={fecha:'2028-02-29',hora:'09:00',horaFin:'10:00',duracion:'1 hora'};}const row=await read('sisventas/ordenes_trabajo/ot'),p=patch(row,group,values,uid),audit=Object.keys(p).find(k=>k.startsWith('sv_ot_fields_audit/'));if(kind==='missing-audit')delete p[audit];if(kind==='bad-date'){p['sisventas/ordenes_trabajo/ot/fecha']='2026-02-31';p['sisventas/listados_resumen/ordenes_trabajo/ot/fecha']='2026-02-31';p[audit].values.fecha='2026-02-31';}if(kind==='bad-hour'){p['sisventas/ordenes_trabajo/ot/hora']='25:70';p['sisventas/listados_resumen/ordenes_trabajo/ot/hora']='25:70';p[audit].values.hora='25:70';}if(kind==='empty-values'){p[audit].values={};p['sisventas/ordenes_trabajo/ot/obs']=null;p['sisventas/listados_resumen/ordenes_trabajo/ot/obs']=null;}if(kind==='audit-history-edit'){await owner('sv_ot_fields_audit/ot/old',{uid:'person',at:1});p['sv_ot_fields_audit/ot/old/uid']='office';}if(kind==='material-change')p['sisventas/ordenes_trabajo/ot/materiales/0/instalada']=100;if(kind==='material-delete')p['sisventas/ordenes_trabajo/ot/materiales']=null;if(kind==='ot-delete'){for(const k of Object.keys(p))if(k.startsWith('sisventas/ordenes_trabajo/ot/'))delete p[k];p['sisventas/ordenes_trabajo/ot']=null;}if(kind==='summary-delete'){for(const k of Object.keys(p))if(k.startsWith('sisventas/listados_resumen/ordenes_trabajo/ot/'))delete p[k];p['sisventas/listados_resumen/ordenes_trabajo/ot']=null;}if(kind==='audit-delete')p['sv_ot_fields_audit/ot/older']=null;if(kind==='stale-list')await owner('sisventas/ordenes_trabajo/ot/_svListRevision',4);if(kind==='base-second'){const ok=await req('','PATCH',p,uid);a.equal(ok.status,200,await ok.text());const next=patch(await read('sisventas/ordenes_trabajo/ot'),group,values,uid);next['sisventas/ordenes_trabajo/ot/_svOTFieldsBase'].values.obs.value='Forged';for(const k of Object.keys(p))delete p[k];Object.assign(p,next);}if(kind==='extra-stock')p['sisventas/inventario_operativo/p/general']=100;if(kind==='sale-link')p['sisventas/ordenes_trabajo/ot/ventaFbKey']='unrelated';if(kind==='wrong-summary')p['sisventas/listados_resumen/ordenes_trabajo/ot/obs']='Otra';if(kind==='wrong-revision')p['sisventas/ordenes_trabajo/ot/_svListRevision']=100;if(kind==='base-forged')p['sisventas/ordenes_trabajo/ot/_svOTFieldsBase'].values.obs.value='Inventado';if(kind==='base-extra')p['sisventas/ordenes_trabajo/ot/_svOTFieldsBase'].values.materiales={present:false};if(kind==='foreign-uid')p[audit].uid='another';if(kind==='wrong-group')p[audit].group='prioridad';if(kind==='audit-extra')p[audit].extra=true;if(kind==='date'){p[audit].at=1;}if(kind==='replay'){const ok=await req('','PATCH',p,uid);a.equal(ok.status,200,await ok.text());}const before=await read(''),r=await req('','PATCH',p,uid);a.equal(r.status,401,kind+': '+await r.text());a.deepEqual(await read(''),before,kind+' leaves RAW unchanged');}
},{timeout:30000});



test('closed acta corrects only two metadata fields and its documentary summary in one Firebase write',async()=>{
 const f=closedState(),ot=f.sisventas.ordenes_trabajo.ot;
 ot.nombreConformidad='Firma anterior';
 ot.observacionesCierre='Observación anterior';
 f.sisventas.ventas={v:{id:'VENTA-FICTICIA',estadoInst:'instalada'}};
 ot.ventaFbKey='v';
 f.sisventas.listados_resumen.ordenes_trabajo.ot=Index.summary('ordenes_trabajo',ot);
 await owner('',f);
 const before=await read(''),original=before.sisventas.ordenes_trabajo.ot;
 const values={nombreConformidad:'Nombre corregido',observacionesCierre:'Observación corregida'};
 const p=patch(original,'acta',values),audit=Object.keys(p).find(k=>k.startsWith('sv_ot_fields_audit/'));
 for(const [uid,overrides] of [
  ['office',{}],['tech',{}],['person',{[audit+'/previous/nombreConformidad']:'Nombre falso'}],
  ['person',{'sisventas/ordenes_trabajo/ot/firmaClienteUrl':'firma ajena'}]
 ]){
  // Each negative gets a distinct atomic payload. Replace the entire event when testing its fields.
  const payload=structuredClone(p);
  payload[audit].uid=uid;
  for(const [key,value] of Object.entries(overrides)){
   if(key.startsWith(audit+'/previous/'))payload[audit].previous[key.split('/').at(-1)]=value;
   else payload[key]=value;
  }
  const response=await req('','PATCH',payload,uid);
  a.equal(response.status,401,await response.text());
  a.deepEqual(await read(''),before);
 }
 const result=await req('','PATCH',p,'person');a.equal(result.status,200,await result.text());
 const after=await read(''),saved=after.sisventas.ordenes_trabajo.ot;
 a.deepEqual(M.sourceOT(saved),original);
 a.equal(saved.nombreConformidad,values.nombreConformidad);
 a.equal(saved.observacionesCierre,values.observacionesCierre);
 const documentary=after.sisventas.listados_resumen.ordenes_trabajo.ot._svListDocumental;
 a.deepEqual({...documentary,faltantes:documentary.faltantes||[]},Index.documental(saved));
 a.equal(after.sv_ot_fields_audit.ot[p[audit].id].previous.nombreConformidad,original.nombreConformidad);
 a.deepEqual(after.sisventas.ventas,before.sisventas.ventas);
 a.deepEqual(after.sisventas.inventario_operativo,before.sisventas.inventario_operativo);
 a.deepEqual(after.sv_ot_checklists,before.sv_ot_checklists);
 const replay=await req('','PATCH',p,'person');a.equal(replay.status,401,await replay.text());
 a.deepEqual(await read(''),after);
 await owner('',state());
 const open=await read('sisventas/ordenes_trabajo/ot');
 a.throws(()=>patch(open,'acta',values),/cerrada/);
 const forged=await req('','PATCH',p,'person');a.equal(forged.status,401,await forged.text());
},{timeout:30000});

test('open OT appends a native work note with one revision and verified author',async()=>{
 const sample=state(),orig=sample.sisventas.ordenes_trabajo.ot;
 orig.notasTecnico=[{texto:'Nota antigua ficticia',autor:'Nombre anterior'}];
 sample.sv_chat_directorio={tech:{nombre:'Empleado ficticio'}};
 await owner('',sample);
 const before=await read(''),row=before.sisventas.ordenes_trabajo.ot;
 const plan=M.planNote(row,{_firebaseKey:'note_fixture',texto:'Trabajo ficticio'},{id:'note_operation',uid:'tech',at:Date.now(),name:'Empleado ficticio',role:'tecnico'});
 const write=M.wire('ot',plan),event='sv_ot_fields_audit/ot/'+plan.operation,note='sisventas/ordenes_trabajo/ot/notasTecnico/note_fixture';
 write[event].at={'.sv':'timestamp'};write[note].ts={'.sv':'timestamp'};
 for(const bad of [{...write,[note]:{...write[note],autor:'Otro'}},{...write,[note]:{...write[note],fotoUrl:'Foto ajena'}},{...write,['sisventas/ordenes_trabajo/ot/notasTecnico/otra']:write[note]}]){
  const rejection=await req('','PATCH',bad,'tech');a.equal(rejection.status,401,await rejection.text());a.deepEqual(await read(''),before);
 }
 const result=await req('','PATCH',write,'tech');a.equal(result.status,200,await result.text());
 const after=await read(''),saved=after.sisventas.ordenes_trabajo.ot;
 a.equal(saved.notasTecnico.note_fixture.autorUid,'tech');
 a.equal(saved.notasTecnico.note_fixture.ts,after.sv_ot_fields_audit.ot.note_operation.at);
 const F=require('../cotizador/sale-financial-dependencies-model');
 a.equal(F.sourceDigest(M.sourceOT(saved)),F.sourceDigest(row));
 a.deepEqual(after.sisventas.inventario_operativo,before.sisventas.inventario_operativo);
 const replay=await req('','PATCH',write,'tech');a.equal(replay.status,401,await replay.text());a.deepEqual(await read(''),after);
 const draft={_firebaseKey:'photo_fixture',texto:'Foto ficticia',fotoStoragePath:'sisventas/ots/ot/fotos/fixture.jpg',fotoUrl:'https://firebasestorage.googleapis.com/v0/b/nixa-sisventas.firebasestorage.app/o/sisventas%2Fots%2Fot%2Ffotos%2Ffixture.jpg?alt=media&token=fixture-token',fotoNombre:'fixture.jpg',fotoTipo:'image/jpeg',fotoTamano:512,fotoTamanoOriginal:600,fotoOptimizada:true};
 const photo=M.planNote(saved,draft,{id:'photo_operation',uid:'tech',name:'Empleado ficticio',role:'tecnico',otKey:'ot',at:Date.now()});
 const photoWrite=M.wire('ot',photo),photoEvent='sv_ot_fields_audit/ot/'+photo.operation,photoPath='sisventas/ordenes_trabajo/ot/notasTecnico/photo_fixture';
 photoWrite[photoEvent].at={'.sv':'timestamp'};photoWrite[photoPath].ts={'.sv':'timestamp'};
 const otherUrl=draft.fotoUrl.replace('%2Fot%2F','%2Fotra%2F');
 const deny=await req('','PATCH',{...photoWrite,[photoPath]:{...photoWrite[photoPath],fotoUrl:otherUrl}},'tech');a.equal(deny.status,401,await deny.text());a.deepEqual(await read(''),after);
 const photoSaved=await req('','PATCH',photoWrite,'tech');a.equal(photoSaved.status,200,await photoSaved.text());
 const final=await read('sisventas/ordenes_trabajo/ot');a.equal(final.notasTecnico.photo_fixture.fotoStoragePath,draft.fotoStoragePath);a.equal(F.sourceDigest(M.sourceOT(final)),F.sourceDigest(row));
 const editPlan=M.planNoteChange(final,'note_fixture',final.notasTecnico.note_fixture,{texto:'Texto corregido'},{id:'edit_note',uid:'tech',role:'tecnico',at:Date.now()});
 const edit=M.wire('ot',editPlan),editEvent='sv_ot_fields_audit/ot/edit_note';edit[editEvent].at={'.sv':'timestamp'};
 const beforeEdit=await read('');
 for(const invalid of [{...edit,[note]:{...edit[note],autor:'Falsificado'}},{...edit,[editEvent]:{...edit[editEvent],values:{...edit[editEvent].values,expectedText:'Otra versión'}}}]){
  const rejected=await req('','PATCH',invalid,'tech');a.equal(rejected.status,401,await rejected.text());a.deepEqual(await read(''),beforeEdit);
 }
 const edited=await req('','PATCH',edit,'tech');a.equal(edited.status,200,await edited.text());
 const afterEdit=await read('sisventas/ordenes_trabajo/ot');
 a.deepEqual(afterEdit.notasTecnico.note_fixture,{...final.notasTecnico.note_fixture,texto:'Texto corregido'});

 const caption=M.planNoteChange(afterEdit,'photo_fixture',afterEdit.notasTecnico.photo_fixture,{texto:'Descripción actualizada'},{id:'caption_photo',uid:'tech',role:'tecnico',at:Date.now()});
 const cp=M.wire('ot',caption);cp['sv_ot_fields_audit/ot/caption_photo'].at={'.sv':'timestamp'};
 const forgedCaption=await req('','PATCH',{...cp,[photoPath]:{...cp[photoPath],fotoUrl:otherUrl}},'tech');
 a.equal(forgedCaption.status,401,await forgedCaption.text());
 const captionSaved=await req('','PATCH',cp,'tech');a.equal(captionSaved.status,200,await captionSaved.text());
 const afterCaption=await read('sisventas/ordenes_trabajo/ot');
 a.deepEqual(afterCaption.notasTecnico.photo_fixture,{...afterEdit.notasTecnico.photo_fixture,texto:'Descripción actualizada'});
 const deletion=M.planNoteChange(afterCaption,'photo_fixture',afterCaption.notasTecnico.photo_fixture,null,{id:'delete_photo',uid:'tech',role:'tecnico',at:Date.now()});
 const d=M.wire('ot',deletion);d['sv_ot_fields_audit/ot/delete_photo'].at={'.sv':'timestamp'};
 const removed=await req('','PATCH',d,'tech');a.equal(removed.status,200,await removed.text());
 const afterDelete=await read('sisventas/ordenes_trabajo/ot');
 a.equal(afterDelete.notasTecnico.photo_fixture,undefined);
 a.deepEqual(afterDelete.notasTecnico['0'],row.notasTecnico[0]);
 a.equal(F.sourceDigest(M.sourceOT(afterDelete)),F.sourceDigest(row));
 const duplicate=await req('','PATCH',d,'tech');a.equal(duplicate.status,401,await duplicate.text());
 a.deepEqual(await read('sisventas/ordenes_trabajo/ot'),afterDelete);
},{timeout:30000});

test('browser cannot partially commit final OT, linked sale or physical stock in the candidate',async()=>{
 const sample=state(),ot=sample.sisventas.ordenes_trabajo.ot;
 Object.assign(ot,{ventaFbKey:'sale',ventaId:'SALE-FICTICIA'});
 sample.sisventas.ventas={sale:{id:'SALE-FICTICIA',otId:'ot',estadoInst:'en_instalacion'}};
 sample.sisventas.listados_resumen.ordenes_trabajo.ot=Index.summary('ordenes_trabajo',ot);
 await owner('',sample);
 const before=await read('');
 const protectedPaths={
  'sisventas/ordenes_trabajo/ot/estado':'completada',
  'sisventas/listados_resumen/ordenes_trabajo/ot/estado':'completada',
  'sisventas/ventas/sale/estadoInst':'instalado',
  'sisventas/ordenes_trabajo/ot/materiales/0/instalada':1,
  'sisventas/inventario_operativo/p/consumido':1
 };
 for(const p of [protectedPaths,{'sisventas/ventas/sale/estadoInst':'instalado'}]){
  const denied=await req('','PATCH',p,'person');a.equal(denied.status,401,await denied.text());
  a.deepEqual(await read(''),before);
 }
},{timeout:30000});

test('historical note and photo text are edited directly with their original data preserved',async()=>{
 const input=state(),ot=input.sisventas.ordenes_trabajo.ot;
 ot.notasTecnico=[{texto:'Histórica',autor:'Operador',ts:100},{texto:'Foto anterior',autor:'Operador',ts:200,fotoUrl:'https://example.invalid/photo',fotoStoragePath:'sisventas/ots/ot/fotos/old.jpg'}];
 await owner('',input);
 const original=await read('sisventas/ordenes_trabajo/ot'),root='sisventas/ordenes_trabajo/ot';
 const F=require('../cotizador/sale-financial-dependencies-model');
 for(const[key,text]of [['0','Nota corregida'],['1','Descripción corregida'],['0','Nota revisada']]){
  const before=await read(''),current=before.sisventas.ordenes_trabajo.ot;
  const p=M.planLegacyNoteEdit(current,key,current.notasTecnico[key],{texto:text},{id:'legacy_event_'+(++sequence),uid:'office',role:'administrativo',at:Date.now()});
  const write=M.wire('ot',p),audit='sv_ot_fields_audit/ot/'+p.operation;
  write[audit].at={'.sv':'timestamp'};
  const baseline=root+'/_svOTLegacyNoteText/'+key;
  const forged={...write,[baseline]:{...write[baseline],texto:'Otro original'}};
  let response=await req('','PATCH',forged,'office');a.equal(response.status,401,await response.text());
  const sibling={...write,[root+'/notasTecnico/'+key+'/autor']:'Otro autor'};
  response=await req('','PATCH',sibling,'office');a.equal(response.status,401,await response.text());
  a.deepEqual(await read(''),before);
  response=await req('','PATCH',write,'office');a.equal(response.status,200,await response.text());
  const updated=await read(root);
  a.deepEqual(updated.notasTecnico[key],{...original.notasTecnico[key],texto:text});
  a.equal(F.sourceDigest(M.sourceOT(updated)),F.sourceDigest(original));
  a.equal(Index.summary('ordenes_trabajo',updated)._svOTLegacyNoteText,undefined);
 }
 const saved=await read(root);
 a.equal(saved._svOTLegacyNoteText['0'].texto,'Histórica');
},{timeout:60000});

test('authorized staff remove a historical note and photo from the active OT list with immutable audit',async()=>{
 const f=state(),ot=f.sisventas.ordenes_trabajo.ot;
 ot.notasTecnico=[{texto:'Nota histórica',autor:'Operador',ts:100},{texto:'Foto histórica',autor:'Operador',ts:200,fotoUrl:'https://example.invalid/p',fotoStoragePath:'sisventas/ots/ot/fotos/old.jpg'}];
 await owner('',f);
 const base='sisventas/ordenes_trabajo/ot',original=await read(base),F=require('../cotizador/sale-financial-dependencies-model');
 for(const noteKey of ['0','1']){
  const prior=await read(base);
  const p=M.planLegacyNoteEdit(prior,noteKey,prior.notasTecnico[noteKey],null,{id:'remove_legacy_'+noteKey,uid:'office',role:'administrativo',at:Date.now()});
  const write=M.wire('ot',p),audit='sv_ot_fields_audit/ot/'+p.operation;
  write[audit].at={'.sv':'timestamp'};
  let result=await req('','PATCH',{...write,[base+'/notasTecnico/'+noteKey]:null},'office');
  a.equal(result.status,401,await result.text());a.deepEqual(await read(base),prior);
  result=await req('','PATCH',write,'office');a.equal(result.status,200,await result.text());
  const resultRow=await read(base);
  a.equal(Index.legacyWorkNoteHidden(resultRow,noteKey,resultRow.notasTecnico[noteKey]),true);
  a.equal(F.sourceDigest(M.sourceOT(resultRow)),F.sourceDigest(original));
  a.deepEqual(resultRow.notasTecnico,original.notasTecnico);
  const replay=await req('','PATCH',write,'office');a.equal(replay.status,401,await replay.text());
  a.deepEqual(await read(base),resultRow);
 }
 const visibleClosed=Index.documental({...await read(base),estado:'completada'});
 a.equal(visibleClosed.fotos,0);
},{timeout:60000});

test('manual OT without linked stock closes once directly under fresh Firebase checklist',async()=>{
 const f=state(),ot=f.sisventas.ordenes_trabajo.ot,base='sisventas/ordenes_trabajo/ot';
 Object.assign(ot,{origen:'manual',cliente:'Cliente ficticio',estado:'en_progreso'});
 delete ot.materiales;delete ot.firmaClienteUrl;
 f.sisventas.listados_resumen.ordenes_trabajo.ot=Index.summary('ordenes_trabajo',ot);
 const checks=Object.fromEntries(Object.entries(require('../js/core/ot-checklist-model').counts).map(([phase,n])=>[phase,Array(n).fill(true)]));
 f.sv_ot_checklists.ot.checks=checks;
 await owner('',f);
 const added=M.planNote(ot,{_firebaseKey:'fixture_note',texto:'Trabajo verificado'},{id:'manual_note_one',uid:'tech',name:'Usuario',role:'tecnico',at:Date.now()});
 const notePath=base+'/notasTecnico/fixture_note',addedWire=M.wire('ot',added);
 addedWire['sv_ot_fields_audit/ot/manual_note_one'].at={'.sv':'timestamp'};
 addedWire[notePath].ts={'.sv':'timestamp'};
 const accepted=await req('','PATCH',addedWire,'tech');a.equal(accepted.status,200,await accepted.text());
 const withNote=await read(base);
 const remove=M.planNoteChange(withNote,'fixture_note',withNote.notasTecnico.fixture_note,null,{id:'manual_note_two',uid:'tech',role:'tecnico',at:Date.now()});
 const removed=M.wire('ot',remove);removed['sv_ot_fields_audit/ot/manual_note_two'].at={'.sv':'timestamp'};
 const confirmed=await req('','PATCH',removed,'tech');a.equal(confirmed.status,200,await confirmed.text());
 const before=await read(''),row=before.sisventas.ordenes_trabajo.ot;
 const values={estado:'completada',progreso:100,cierreConObservaciones:false,conformidadCliente:'conforme',nombreConformidad:'Cliente ficticio',observacionesCierre:'Verificado',fechaCierre:'2026-12-04',fechaCompletada:'2026-12-04'};
 const p=patch(row,'cierreManual',values,'tech'),event=Object.keys(p).find(k=>k.startsWith('sv_ot_fields_audit/'));
 await owner('sv_ot_checklists/ot/checks/preparacion/0',false);
 let r=await req('','PATCH',p,'tech');a.equal(r.status,401,await r.text());
 a.deepEqual(await read(base),row);
 await owner('sv_ot_checklists/ot/checks/preparacion/0',true);
 await owner(base+'/ventaFbKey','sale');
 r=await req('','PATCH',p,'tech');a.equal(r.status,401,await r.text());
 await owner(base+'/ventaFbKey',null);
 r=await req('','PATCH',p,'tech');a.equal(r.status,200,await r.text());
 const closed=await read(''),after=closed.sisventas.ordenes_trabajo.ot;
 a.equal(after.estado,'completada');
 a.equal(closed.sisventas.listados_resumen.ordenes_trabajo.ot.estado,'completada');
 a.deepEqual(M.sourceOT(after),M.sourceOT(row));
 a.deepEqual(closed.sisventas.inventario_operativo,before.sisventas.inventario_operativo);
 const receipt=await req(event,'GET',undefined,'tech');a.equal(receipt.status,200,await receipt.clone().text());
 a.equal((await receipt.json()).group,'cierreManual');
 r=await req('','PATCH',p,'tech');a.equal(r.status,401,await r.text());
 a.deepEqual(await read(''),closed);
},{timeout:60000});

test('valid 2 of 3 stock and receipt changes still require the coordinator under Firebase rules',async()=>{
 const {fixture}=require('./helpers/ot-material-state-fixture.cjs');
 const f=await fixture({singleOT:true}),initial=structuredClone(f.state),command=f.body();
 await f.api.execute(f.identity,command);
 a.equal(f.commits.length,1);
 const valid=f.commits[0],raw=valid['sisventas/ordenes_trabajo/ot'];
 a.equal(raw.materiales[0].entregada,2);
 a.equal(Object.keys(raw.remitosEntrega).length,1);
 a(valid['sisventas/inventario_operativo/p']);
 await owner('',initial);
 const before=await read('');
 const result=await req('','PATCH',valid,'u');a.equal(result.status,401,await result.text());
 const after=await read('');
 a.deepEqual(after,before);
 a.equal(after.sisventas.ordenes_trabajo.ot.remitosEntrega,undefined);
},{timeout:60000});


test('Firebase SDK directly commits 2 + 1, one installation and a linked close, with safe replay',async()=>{
 const {build:lab,paths}=require('../scripts/lib/ot-linked-direct-lab-rules.cjs');
 const {connect}=require('../js/modules/ot-linked-direct-local');
 const deps=require('node:module').createRequire(path.join(process.env.SV_SECURITY_TOOLS||'C:/SisVentas/tmp/firebase-security-tools','package.json'));
 const sdk=deps('firebase/database'),{initializeTestEnvironment}=deps('@firebase/rules-unit-testing');
 let install=await req('.settings/rules','PUT',lab());
 a.equal(install.status,200,await install.text());
 const current={id:'OT-FICTICIA',ventaFbKey:'sale',estado:'en_progreso',progreso:0,conformidadCliente:'',
  _svListRevision:1,_svListOperation:'opening_0001',materiales:[{productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,custodiaActiva:false}]};
 const check=require('../js/core/ot-checklist-model');
 const checks=Object.fromEntries(Object.entries(check.counts).map(([k,n])=>[k,Array(n).fill(true)]));
 const stock={general:8,reservado:7,consumido:2,_svReadRevision:5,_svReadOperation:'stock_opening',
  asignaciones:{sale:{reservado:3,consumido:0},foreign:{reservado:4,consumido:2}}};
 await owner('',{sisventas:{ordenes_trabajo:{ot:current},listados_resumen:{ordenes_trabajo:{ot:structuredClone(current)}},
  inventario_operativo:{p:stock},ventas:{sale:{id:'SALE-FICTICIA',otId:'ot',estadoInst:'en_instalacion',total:1234}}},
  sv_commercial_pages:{v1:{records:{sales:{sale:{installation:'en_instalacion',totalCents:123400}}}}},
  sv_chat_roles:{person:{rol:'admin',activo:true}},
  sv_permisos:{admin:{indiceVersion:2,indiceRevision:12,indiceModulos:{ordentrabajo:true},acciones:{ot:{editar:true,entregarMateriales:true,rendirMateriales:true}}}},
  sv_ot_checklists:{ot:{checks}},sv_ot_direct_lab:{ot:{authorized:true,allocation:'sale'}}});
 const port=Number(new URL(base).port);
 const env=await initializeTestEnvironment({projectId:ns,database:{host:'127.0.0.1',port}});
 try{
  const db=env.authenticatedContext('person').database();
  let writes=0,lost=false;
  const client=connect({uid:'person',permissionRevision:12,db,sdk:{...sdk,update:async(ref,patch)=>{
   writes++;await sdk.update(ref,patch);
   if(lost){lost=false;throw Error('Respuesta ficticia perdida después del commit');}
  }}});
  const untouched=await read(''),first={id:'delivery_0001',kind:'delivery',qty:2};
  const over=await client.plan({...first,qty:4});
  const ref=sdk.ref(db);
  await a.rejects(sdk.update(ref,over),/permission/i);
  const altered={...await client.plan(first),[paths.stock+'/consumido']:99};
  await a.rejects(sdk.update(ref,altered),/permission/i);
  const partial=await client.plan(first);delete partial[paths.summary+'/materiales/0/entregada'];
  await a.rejects(sdk.update(ref,partial),/permission/i);
  const wrongReserve={...await client.plan(first),[paths.stock+'/asignaciones/foreign/reservado']:0};
  await a.rejects(sdk.update(ref,wrongReserve),/permission/i);
  a.deepEqual(await read(''),untouched);
  const planned=await client.plan(first);
  await owner('sv_permisos/admin/acciones/ot/entregarMateriales',false);
  await a.rejects(sdk.update(ref,planned),/permission/i);
  await owner('sv_permisos/admin/acciones/ot/entregarMateriales',true);
  a.deepEqual(await read(''),untouched);
  async function commitAndRepeat(command){
   const previous=writes;lost=true;
   a.deepEqual(await client.execute(command),{confirmed:true,replayed:true});
   const after=await read('');
   a.equal(writes,previous+1);
   a.deepEqual(await client.execute(command),{confirmed:true,replayed:true});
   a.equal(writes,previous+1);
   a.deepEqual(await read(''),after);
  }
  await commitAndRepeat(first);
  await a.rejects(client.execute({...first,qty:1}),/otro resultado/);
  let row=await read(paths.ot);a.equal(row.materiales[0].entregada,2);a.equal(Object.keys(row.remitosEntrega).length,1);
  const early=await client.plan({id:'too_early_01',kind:'close',qty:0});
  await a.rejects(sdk.update(ref,early),/permission/i);
  await commitAndRepeat({id:'delivery_0002',kind:'delivery',qty:1});
  a.deepEqual(await read(paths.stock),stock,'Delivery records custody and does not consume inventory.');
  await commitAndRepeat({id:'installed_001',kind:'installation',qty:3});
  await commitAndRepeat({id:'close_000001',kind:'close',qty:0});
  row=await read(paths.ot);
  const end=await read(paths.stock),sale=await read(paths.sale);
  a.equal(row.estado,'completada');a.equal(row.materiales[0].instalada,3);
  a.deepEqual(Object.values(row.remitosEntrega).map(r=>r.items[0].cantidad),[2,1]);
  a.equal(end.consumido,5);a.equal(end.reservado,4);a.equal(end.general,8);
  a.deepEqual(end.asignaciones.foreign,stock.asignaciones.foreign);
  a.equal(sale.estadoInst,'instalado');a.equal(sale.total,1234);
  a.equal((await read(paths.saleView)).installation,'instalado');
  a.equal(writes,4);
 }finally{
  await env.cleanup();
  install=await req('.settings/rules','PUT',build(baselineRules));
  a.equal(install.status,200,await install.text());
 }
},{timeout:90000});


test('existing OT actions use Firebase emulator directly across two OTs sharing one sale reservation',async()=>{
 const {build:lab,pathsFor}=require('../scripts/lib/ot-linked-direct-lab-rules.cjs');
 const local=require('../js/modules/ot-linked-direct-local'),lifecycle=require('../js/modules/ot-lifecycle');
 const {functionSource}=require('./helpers/app-functions.cjs');
 const vm=require('node:vm'),deps=require('node:module').createRequire(path.join(process.env.SV_SECURITY_TOOLS||'C:/SisVentas/tmp/firebase-security-tools','package.json'));
 const sdk=deps('firebase/database'),{initializeTestEnvironment}=deps('@firebase/rules-unit-testing');
 let rules=await req('.settings/rules','PUT',lab({orders:{ot:3,ot2:2}}));a.equal(rules.status,200,await rules.text());
 const fixture=(key,qty)=>({id:'OT-'+key,ventaFbKey:'sale',ventaId:'SALE-FICTICIA',tecnico:'Técnico ficticio',cliente:'Cliente ficticio',
  estado:'en_progreso',progreso:0,conformidadCliente:'',_svListRevision:1,_svListOperation:'opening_'+key,
  custodiaIniciada:false,custodiaRendida:false,materiales:[{productoKey:'p',cod:'P',desc:'Producto ficticio',vendida:qty,entregada:0,instalada:0,devuelta:0,custodiaActiva:false,custodiaClasificada:false}]});
 const ot=fixture('ot',3),ot2=fixture('ot2',2),rows={ot,ot2};
 const checks=Object.fromEntries(Object.entries(require('../js/core/ot-checklist-model').counts).map(([k,n])=>[k,Array(n).fill(true)]));
 const stock={general:8,reservado:9,consumido:2,_svReadRevision:5,_svReadOperation:'stock_opening',asignaciones:{sale:{reservado:5,consumido:0},foreign:{reservado:4,consumido:2}}};
 await owner('',{sisventas:{ordenes_trabajo:rows,listados_resumen:{ordenes_trabajo:structuredClone(rows)},inventario_operativo:{p:stock},
  ventas:{sale:{id:'SALE-FICTICIA',otId:'ot',otDirecCompartida:true,estadoInst:'en_instalacion',total:1234}}},
  sv_commercial_pages:{v1:{records:{sales:{sale:{installation:'en_instalacion',totalCents:123400}}}}},
  sv_chat_roles:{person:{rol:'admin',activo:true}},
  sv_permisos:{admin:{indiceVersion:2,indiceRevision:12,indiceModulos:{ordentrabajo:true},acciones:{ot:{editar:true,entregarMateriales:true,rendirMateriales:true}}}},
  sv_ot_checklists:{ot:{checks},ot2:{checks}},
  sv_ot_direct_lab:{ot:{authorized:true,allocation:'sale'},ot2:{authorized:true,allocation:'sale'}}});
 const env=await initializeTestEnvironment({projectId:ns,database:{host:'127.0.0.1',port:Number(new URL(base).port)}});
 try{
  const db=env.authenticatedContext('person').database(),user={uid:'person'},messages=[];
  let choice,seq=0;
  const sent=[];
  const wrapped={...sdk,update:async(ref,patch)=>{
   await sdk.update(ref,patch);sent.push(patch);
   throw Error('ACK perdido después de confirmar en Firebase');
  }};
  const inputs={'ot-acta-conf':{value:'conforme'},'ot-acta-firma':{value:'Cliente ficticio'},'ot-acta-obs':{value:'Prueba local'}};
  const root={fbDB:db,fbAuth:{currentUser:user},currentUserUid:'person',currentUser:'Administración ficticia',currentRole:'admin',
   PERMISOS_ROLES:{admin:{indiceRevision:12}},crypto:{randomUUID:()=>('browser_ot_'+(++seq))},
   document:{getElementById:id=>inputs[id]||null,documentElement:{},body:{},addEventListener(){}},
   notify:text=>messages.push(text),scrollTo(){},requestAnimationFrame(){},
   SVCommercialMoney:require('../js/core/commercial-money.v1.js'),SVOTDeliverySelection:{choose:async({rows})=>{
    a(rows[0].pending>=choice);return [{index:0,cantidad:choice}];
   }},
   otEstaCerrada:o=>o.estado==='completada',
   tienePermiso:()=>true,svConfirm:async()=>true,normalizarChecklistOT(){},auditarIntegridadOT:()=>({bloqueos:[]}),
   _firmaGuardando:false,otNotasNormalizadas:()=>[],svFechaLocalISO:()=> '2026-12-04',
   svCrearProgresoBoton:()=>({actualizar(){},finalizar(){}}),volverListaOT(){},
   _svResolverVentaRegistro:()=>null,fbGuardarOT:()=>a.fail('Vía genérica no permitida en esta prueba'),
   SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://example.invalid'},fetch:()=>a.fail('No debe contactar al coordinador')
  };
  root.window=root;root.SVOTLinkedDirectLocal=local.create(root);root.SVOTLinkedDirectLocal.install(wrapped,db);
  root.SVOTLifecycle=lifecycle.create(root);
  vm.createContext(root);
  vm.runInContext(fs.readFileSync(path.join(source,'js/modules/ot-material-custody.js'),'utf8'),root);
  vm.runInContext(functionSource('completarOT'),root);
  const open=async key=>{
   root.otActualId=key;
   root.otData=[{...await read(pathsFor(key).ot),fbKey:key,checks}];
   a.equal(root.SVOTLinkedDirectLocal.active(root.otData[0]),true,'The SDK must point to the fictitious loopback namespace.');
  };
  async function step(action){
   const previous=sent.length;await action();
   a.equal(sent.length,previous+1,messages.at(-1));
   const before=await read('');
   await a.rejects(sdk.update(sdk.ref(db),sent.at(-1)),/permission/i);
   a.deepEqual(await read(''),before);
  }
  const ports={sdk,db,uid:'person',permissionRevision:12};
  const aPlan=await local.connect({...ports,otKey:'ot'}).plan({id:'parallel_ot_a',kind:'delivery',qty:2});
  const bPlan=await local.connect({...ports,otKey:'ot2'}).plan({id:'parallel_ot_b',kind:'delivery',qty:2});
  const initial=await read('');
  await a.rejects(sdk.update(sdk.ref(db),{...aPlan,...bPlan}),/permission/i);
  a.deepEqual(await read(''),initial);
  await open('ot');choice=2;await step(()=>root.otCustodiaEntregar());
  await open('ot2');choice=2;await step(()=>root.otCustodiaEntregar());
  await open('ot');choice=1;
  await owner('sisventas/inventario_operativo/p/asignaciones/sale/reservado',4);
  const beforeConflict=await read('');await root.otCustodiaEntregar();
  a.match(messages.at(-1),/No se pudo confirmar/);a.deepEqual(await read(''),beforeConflict);
  await owner('sisventas/inventario_operativo/p/asignaciones/sale/reservado',5);
  await step(()=>root.otCustodiaEntregar());
  await step(()=>root.otCustodiaInstalarItem(0));
  await step(()=>root.completarOT());
  a.equal((await read(pathsFor('ot').sale)).estadoInst,'en_instalacion');
  a.equal((await read(pathsFor('ot2').ot)).estado,'en_progreso');
  await open('ot2');await step(()=>root.otCustodiaInstalarItem(0));
  await step(()=>root.completarOT());
  const final=await read('');
  a.deepEqual(Object.values(final.sisventas.ordenes_trabajo.ot.remitosEntrega).map(r=>r.items[0].cantidad),[2,1]);
  a.deepEqual(Object.values(final.sisventas.ordenes_trabajo.ot2.remitosEntrega).map(r=>r.items[0].cantidad),[2]);
  a.equal(final.sisventas.inventario_operativo.p.consumido,7);
  a.equal(final.sisventas.inventario_operativo.p.reservado,4);
  a.equal(final.sisventas.inventario_operativo.p.general,8);
  a.deepEqual(final.sisventas.inventario_operativo.p.asignaciones.foreign,stock.asignaciones.foreign);
  a.equal(final.sisventas.ventas.sale.estadoInst,'instalado');
  a.equal(final.sv_commercial_pages.v1.records.sales.sale.installation,'instalado');
  a.equal(final.sisventas.ventas.sale.total,1234);
  a.equal(final.sisventas.ordenes_trabajo.ot.nombreConformidad,'Cliente ficticio');
  a.equal(final.sisventas.ordenes_trabajo.ot2.observacionesCierre,'Prueba local');
  a.equal(sent.length,7);
 }finally{
  await env.cleanup();rules=await req('.settings/rules','PUT',build(baselineRules));a.equal(rules.status,200,await rules.text());
 }
},{timeout:90000});
