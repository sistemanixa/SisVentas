'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-equipment-create.fixture.cjs');
const {load}=require('./helpers/app-functions.cjs');
const {mount,data,photo}=require('./helpers/v4-local-photo.cjs');
const root='sisventas/equipos',ot='OT-7007';
function host(f,storage=new Map()){
 const h=f.host({storage,coordinated:true}),{c,nodes}=h;
 const pending=Promise.withResolvers();
 c.CustomEvent=CustomEvent;
 c.document.dispatchEvent=event=>{if(event.detail?.status==='unknown')pending.resolve(event.detail);};
 h.unknown=saving=>Promise.race([pending.promise,saving.then(()=>a.fail(h.notices.join()))]);
 mount(c);
 for(const id of ['eq-fotos-grid','eq-historial-lista','eq-historial-count','modal-relevamiento','rel-equipo-nombre','rel-equipo-cliente','rel-equipo-serie','rel-trabajo','rel-prox-visita','rel-fotos-grid','rel-checklist']){
  nodes[id]={style:{},querySelectorAll:()=>[],appendChild(){},value:''};
 }
 c.document.querySelectorAll=()=>[];
 c._suscribirModuloUnaVez=(name,path,receive)=>{a.equal(name,'equipos');a.equal(path,root);receive({val:()=>f.backend.get(path)});};
 c.renderEquiposCards=c.actualizarMetricasEquipos=c.refrescarHistorialClienteLectura=()=>{};
 load(c,['fbCargarEquipos','renderFotosEquipo','renderHistorialEquipo','abrirRelevamiento','cerrarRelevamiento']);
 c.fbCargarEquipos();
 return h;
}
async function prepare(h,series='Serie-7007'){
 const {c,nodes}=h;
 c.abrirNuevoEquipo();
 nodes['eq-f-venta'].value=ot;nodes['eq-f-serie'].value=series;
 nodes['eq-f-desc'].value='Cámara de prueba';
 const input=nodes['eq-foto-input']={files:[photo(),photo('instalacion.png')],isConnected:true};
 const first=c.agregarFotosEquipo(input);
 a.equal(first,c.agregarFotosEquipo(input));await first;
 a.equal(c.eqFotosTemp.length,2,h.notices.join());
 a.equal(c.eqFotosTemp[0].data,data);
}
function evidence(f,key){
 const row=f.backend.get(root+'/'+key);
 a.equal(row.serie,'Serie-7007');a.equal(row.venta,ot);
 const files=Object.values(row.fotos||{});
 a.equal(files.length,2,'Al verificar el alta deben estar ambas fotos');
 a.deepEqual(files.map(p=>p.adjunto.nombre).sort(),['instalacion.png','prueba.png']);
 for(const p of files){a.equal(p.url,data);a.equal(p.adjunto.data,data);a.equal(p.metodo,'adjunto_base64');}
 a.equal(Object.keys(f.backend.get(root)).length,1);
 a.equal(f.backend.get('sisventas/pagos/keep/monto'),12.34);
 a.equal(f.backend.get('sisventas/inventario_operativo/p/general'),7.25);
 a.deepEqual(f.direct,[]);return row;
}
for(const loss of [false,true])test('V4-40 · serie, OT y fotos al recargar '+(loss?'tras perder el acuse':'tras confirmar'),async()=>{
 const f=await fixture(),h=host(f);await prepare(h);
 if(loss)f.loseNext();
 const saving=h.c.guardarEquipo();a.equal(saving,h.c.guardarEquipo());
 if(loss){
  await h.unknown(saving);h.emit('sisventas:session-ended');
  a.equal(await saving,false);
  a.doesNotMatch(JSON.stringify([...h.storage]),/prueba\.png|data:image|Serie-7007|OT-7007/);
 }else a.equal(await saving,true,h.notices.join());
 const next=host(f,h.storage),key=Object.keys(f.backend.get(root))[0];
 if(loss){
  next.c.abrirNuevoEquipo();
  const resolved=await next.nodes['eq-verificar-alta'].onclick();
  a.equal(resolved?.status,'committed',next.notices.join());a.equal(resolved.changed,false);
 }else next.c.abrirFichaEquipo(key);
 const row=evidence(f,key);
 a.equal(next.nodes['eq-f-venta'].value,ot);
 a.equal(next.nodes['eq-f-serie'].value,row.serie);
 a.equal(next.nodes['eq-fotos-grid'].innerHTML.split(data).length-1,4);
 a.equal(f.backend.commands.length,1);a.equal(f.backend.commits.length,1);
 const duplicate=host(f);await prepare(duplicate,' serie-7007 ');
 a.equal(await duplicate.c.guardarEquipo(),false);
 a.deepEqual(f.backend.get(root+'/'+key),row);a.equal(f.backend.commands.length,1);
});

test('V4-40 · si otra ficha sustituye un alta en preparación, no toma sus fotos',async()=>{
 const f=await fixture(),h=host(f),{c,nodes}=h;
 c.abrirNuevoEquipo();nodes['eq-f-desc'].value='Primero';nodes['eq-f-serie'].value='P1';
 const input=nodes['eq-foto-input']={files:[photo()],isConnected:true};
 const reading=c.agregarFotosEquipo(input),save=c.guardarEquipo();
 a.equal(await save,false);a.match(h.notices.join(),/prepararse las fotos/);
 c.abrirNuevoEquipo();await reading;
 a.equal(c.eqFotosTemp.length,0);a.equal(f.backend.commands.length,0);a.equal(f.backend.commits.length,0);
});

test('V4-40 · se rechaza evidencia truncada o ajena sin perder la selección',async()=>{
 const f=await fixture(),h=host(f);await prepare(h);
 const file=h.c.eqFotosTemp[1],copy=structuredClone(file);
 for(const diff of [{tamano:1},{metodo:'otro'},{data:'https://example.invalid/demo'},{extra:true}]){
  h.c.eqFotosTemp[1]={...copy,...diff};
  a.equal(await h.c.guardarEquipo(),false);a.equal(h.c.eqFotosTemp.length,2);
  a.equal(h.session().pending(),false);a.equal(f.backend.commands.length,0);
 }
 h.c.eqFotosTemp[1]=file;
 a.equal(await h.c.guardarEquipo(),true);a.equal(f.backend.commits.length,1);
 evidence(f,Object.keys(f.backend.get(root))[0]);
});

test('V4-40 · historial y nueva foto de intervención conservan serie y evidencias originales',async()=>{
 const f=await fixture(),h=host(f);await prepare(h);
 a.equal(await h.c.guardarEquipo(),true);
 const key=Object.keys(f.backend.get(root))[0],row=evidence(f,key);
 const next=host(f),{c,nodes}=next;
 c.abrirFichaEquipo(key);c.abrirRelevamiento();
 c.relTipoSel='mantenimiento';c.relEstadoSel='alerta';nodes['rel-trabajo'].value='Revisión en sitio';
 await c.agregarFotosRel({files:[photo('visita.png')]});
 f.loseNext();const sending=c.guardarRelevamiento();
 a.equal(c.guardarRelevamiento(),sending);
 await next.unknown(sending);
 a.equal((await c.SVLaborWriteRecovery.check()).status,'confirmed');
 a.equal(await sending,true,next.notices.join());
 const after=evidence(f,key),visits=Object.values(after.intervenciones);
 a.deepEqual(after.fotos,row.fotos);a.equal(visits.length,1);
 a.equal(visits[0].fotos.foto_0.adjunto.nombre,'visita.png');a.equal(visits[0].fotos.foto_0.url,data);
 a.equal(after.estado,'alerta');a.equal(f.backend.commits.length,2);
 const last=host(f);last.c.abrirFichaEquipo(key);
 a.equal(last.nodes['eq-f-estado'].value,'alerta');
 a.match(last.nodes['eq-historial-lista'].innerHTML,/Revisión en sitio/);
 a.match(last.nodes['eq-historial-lista'].innerHTML,/1 foto/);
 a.equal(last.nodes['eq-f-venta'].value,ot);
 a.equal(f.backend.commands.length,2);
});

test('V4-40 · la recuperación admite una ficha con más de 4 MiB sólo en el punto de Equipos',async()=>{
 const Reader=require('../js/core/ot-firebase-read.v1');
 const options={databaseURL:'https://fixture.invalid/',capture(){},current(){},fetch(){a.fail('sin red');},maxBytes:4194305};
 a.throws(()=>Reader.create(options),TypeError);
 a.throws(()=>Reader.createEquipment({...options,maxBytes:16777217}),TypeError);
 const f=await fixture(),h=host(f);await prepare(h);
 const bytes=Buffer.alloc(810000,1);
 const file=new File([bytes],'grande.png',{type:'image/png'});
 await h.c.agregarFotosEquipo({files:[file,file]});
 f.loseNext();const sending=h.c.guardarEquipo();
 await h.unknown(sending);
 h.emit('sisventas:session-ended');await sending;
 const key=Object.keys(f.backend.get(root))[0],row=f.backend.get(root+'/'+key);
 const bytesRead=Buffer.byteLength(JSON.stringify(row));
 a.ok(bytesRead>4194304&&bytesRead<=16777216);
 console.log('V4-40, bytes JSON de una ficha de prueba en la lectura puntual:',bytesRead);
 const next=host(f,h.storage),result=await next.session().resolve();
 a.equal(result.status,'committed');a.equal(result.changed,false);
 a.deepEqual(result.record,row);a.equal(f.backend.commits.length,1);a.equal(f.backend.commands.length,1);
 a.deepEqual(f.requests.filter(r=>r.method==='GET').map(r=>r.path),['/'+root+'/'+key+'.json']);
});

test('V4-40 · fallo de limpieza tras confirmar no permite otra carga de las fotos',async()=>{
 const f=await fixture(),h=host(f);await prepare(h);
 const previous=h.c.sessionStorage.removeItem;
 h.c.sessionStorage.removeItem=k=>{if(k.startsWith('sv.equipment.create.v1:'))throw Error('Error local');previous(k);};
 a.equal(await h.c.guardarEquipo(),true);
 const key=Object.keys(f.backend.get(root))[0],row=evidence(f,key);
 a.equal(h.session().pending(),true);a.match(h.notices.join(),/limpiar el pendiente/);
 h.c.sessionStorage.removeItem=previous;
 a.equal(await h.c.guardarEquipo(),false);
 a.equal((await h.nodes['eq-verificar-alta'].onclick()).status,'committed');
 a.equal(h.session().pending(),false);
 a.deepEqual(f.backend.get(root+'/'+key),row);
 a.equal(f.backend.commands.length,1);
 a.equal(h.c.eqFotosTemp.length,0);
});

test('V4-40 · tras cambiar la evidencia en otra sesión se informa el cambio al verificar',async()=>{
 const f=await fixture(),h=host(f);await prepare(h);f.loseNext();
 const sending=h.c.guardarEquipo();await h.unknown(sending);
 h.emit('sisventas:session-ended');await sending;
 const key=Object.keys(f.backend.get(root))[0];evidence(f,key);
 const second=host(f);second.c.abrirFichaEquipo(key);
 await second.c.agregarFotosEquipo({files:[photo('posterior.png')]});
 a.equal(await second.c.guardarEquipo(),true,second.notices.join());
 const current=f.backend.get(root+'/'+key),writes=f.backend.commands.length;
 a.equal(Object.keys(current.fotos).length,3);
 const next=host(f,h.storage);next.c.abrirNuevoEquipo();
 const result=await next.nodes['eq-verificar-alta'].onclick();
 a.equal(result.status,'committed');a.equal(result.changed,true);
 a.match(next.notices.join(),/cambios/i);
 a.deepEqual(result.record,current);a.equal(f.backend.commands.length,writes);
});

test('V4-40 · dos altas con fotos compiten por la misma serie, una sola ficha completa',async()=>{
 const f=await fixture(),first=host(f),second=host(f);
 await prepare(first);await prepare(second);
 second.nodes['eq-f-venta'].value='OT-7008';
 second.c.eqFotosTemp[0].nombre='otra.png';
 const outcomes=await Promise.all([first.c.guardarEquipo(),second.c.guardarEquipo()]);
 a.deepEqual([...outcomes].sort(),[false,true]);
 const rows=Object.values(f.backend.get(root));
 a.equal(rows.length,1);a.equal(f.backend.commits.length,1);
 a.equal(rows[0].venta,outcomes[0]?ot:'OT-7008');
 a.equal(rows[0].fotos.foto_0.adjunto.nombre,outcomes[0]?'prueba.png':'otra.png');
 a.equal(Object.keys(rows[0].fotos).length,2);
 a.equal((outcomes[0]?second:first).c.eqFotosTemp.length,2);
 a.equal((outcomes[0]?first:second).c.eqFotosTemp.length,0);
 a.deepEqual(f.direct,[]);
});
