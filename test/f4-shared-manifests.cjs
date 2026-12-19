'use strict';
const a=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {setup,open}=require('./helpers/client-shared-tree.cjs');
async function run(request){
 const sale={id:'V1',clienteFbKey:'c',total:242,responsableUid:'u',fecha:'2026-11-04'};
 const input={ventas:{s:sale}};
  input.pagos={p:{ventaFbKey:'s',monto:12,comprobanteRef:'shared'},q:{ventaFbKey:'s',monto:30,comprobanteAdjunto:{refKey:'shared'}}};
  input.cobros_adjuntos={shared:{archivo:'ficticio'}};
  const members=['demoMain','demoSecond','demoKeep'];
  input.clientes={c:{id:'C',nombre:'Otro'}};
  input.clientes_unificados_indice={};
  const group={esquema:1,nombre:'Grupo',principalLegacyFbKey:members[0],legacyFbKeys:members,cantidadSedes:3,sedes:{}};
  input.clientes_unificados={demoSites:group};
  for(const k of members){
   const sedeKey='sede_'+k;
   input.clientes[k]={id:k==='demoSecond'?'102':k,activo:false,activoRevision:2,nombre:'Grupo',dir:k,direccion:k,...(k===members[0]?{}:{clientePrincipalFbKey:members[0]})};
   input.clientes_unificados_indice[k]={clienteKey:'demoSites',sedeKey};
   group.sedes[sedeKey]={legacyFbKey:k,legacyId:input.clientes[k].id,activo:false,direccion:k};
  }
 const {state:s}=await createCoordinatedBackend(input);
 s.sv_permisos={admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{venta:true,presupuesto:true,clientes:true,ordentrabajo:true},
  acciones:{clientes:{editar:true,eliminar:true},ot:{editar:true,editarDatosAdministrativos:true},ventas:{crear:true},presupuestos:{editar:true}}}};
 s.sisventas.config.stockFlow={ready:true,cutId:'fixture-cut'};
 s.sv_record_list_config={schema:1,ready:true};
 s.sv_access_resets={u:{version:1}};
 const financial=await require('../cotizador/sale-financial-dependencies-model').prepare({
  ventas:s.sisventas.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'demo'});
 apply(s,financial.patch);
 await setup(s);
 const current=()=>({uid:'u',svAccessVersion:1});
 const keys=Object.fromEntries(['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete'].map(k=>[k,generateKeyPairSync('ed25519')]));
 const publicKeys=Object.fromEntries(Object.entries(keys).map(([p,k])=>[p,k.publicKey]));

 const manifest=(owner,count)=>({owner,count,exclusive:true,revision:'a'.repeat(64)});
 s.sisventas.credencialesPorCliente={demoMain:manifest('demoMain',1),c:manifest('c',1)};
 s.sisventas.credenciales={'102':manifest('demoSecond',2),C:manifest('c',1)};
 const lab=require('./helpers/shared-rtdb-lab.cjs').createLab({request,current,publicKeys});
 await lab.seed(s);
 const before=await lab.read();
 const session=()=>({uid:'u',authUid:'u',sessionId:'sess',accessVersion:1});
 const operator=(channel=lab)=>open({kind:'v4-fictional',lab:channel,current,pairs:keys,session});
 // Cortes negativos en memoria. No se siembra otra base ni se llama a commit.
 for(const [name,change] of [
  ['propietario actual',r=>r.credencialesPorCliente.demoMain.owner='c'],
  ['propietario anterior',r=>r.credenciales['102'].owner='demoMain'],
  ['compartida',r=>r.credenciales['102'].exclusive=false],
  ['alias ambiguo',r=>r.clientes.c.id='102'],
  ['venta vinculada',r=>r.ventas.s.clienteFbKey='demoMain'],
  ['sede activa',r=>r.clientes.demoSecond.activo=true],
  ['OT vinculada',r=>r.ordenes_trabajo.demoOrder.clienteFbKey='demoKeep']
 ]){
  const cut=structuredClone(before);
  change(cut.data.sisventas);
  const candidate=operator({...lab,read:async()=>cut});
  await a.rejects(candidate.prepareManifestGroup(),e=>!!e.code&&e.name!=='TypeError',name);
 }
 let commits=0;
 const api=operator({...lab,commit:async packet=>{
  commits++;await lab.commit(packet);throw Error('acuse perdido');
 }});
 for(const [clientKey,count] of [['demoMain',1],['demoSecond',2]]){
  const ticket=await api.prepareDelete({clientKey});
  a.equal(ticket.counts.credenciales,count);
  await a.rejects(api.confirm(ticket),err=>{
   a.equal(err.code,'ERR_ASSERTION');
   a.match(err.stack,/at inspect .*client-shared-tree\.cjs/);
   a.match(err.message,/clientes_unificados_indice.*includes\(domain\)/);
   return true;
  });
  a.equal(commits,0);a.equal(await lab.recover(ticket.id),null);
  a.deepEqual(await lab.read(),before);
 }
 await a.rejects(async()=>api.prepareDelete({clientKey:'demoSites'}),{code:'ERR_ASSERTION'});
 await a.rejects(async()=>api.prepareDelete({clientKey:'demoSitesManifestV2'}));
 const expired=await api.prepareManifestGroup();
 const ticket=await api.prepareDelete({clientKey:'demoDelete'});
 const stale=await api.prepareDelete({clientKey:'demoDelete'});
 a.equal(ticket.counts.credenciales,0);
 a.equal((await api.confirm(ticket)).status,'committed');
 const fresh=operator();
 a.equal((await fresh.recover(ticket)).status,'committed');
 a.deepEqual(await fresh.backup(ticket),before.data);
 const after=await lab.read();
 a.equal(after.revision,before.revision+1);
 a.equal(after.data.sisventas.clientes.demoDelete,undefined);
 await a.rejects(api.confirm(stale),{code:'ERR_ASSERTION',actual:2,expected:1});
 a.equal(await lab.recover(stale.id),null);
 a.equal(commits,1);
 a.deepEqual(await lab.read(),after);
 for(const k of ['credenciales','credencialesPorCliente','ventas','pagos','cobros_adjuntos'])
  a.deepEqual(after.data.sisventas[k],before.data.sisventas[k]);
 a.deepEqual(after.data.sisventas.clientes_unificados.demoSites,before.data.sisventas.clientes_unificados.demoSites);
 for(const k of members)a.deepEqual(after.data.sisventas.clientes[k],before.data.sisventas.clientes[k]);
 await a.rejects(api.confirm(expired),{code:'ERR_ASSERTION',actual:2,expected:1});
 const groupTicket=await api.prepareManifestGroup();
 a.equal(groupTicket.counts.clientes,3);a.equal(groupTicket.counts.domicilios,3);
 a.equal(groupTicket.counts.credenciales,3);
 a.equal((await api.confirm(groupTicket)).status,'committed');
 const reopened=operator();
 a.equal((await reopened.recover(groupTicket)).status,'committed');
 a.deepEqual(await reopened.backup(groupTicket),after.data);
 a.deepEqual(await reopened.backup(ticket),before.data);
 const end=await lab.read(),raw=end.data.sisventas;
 a.equal(end.revision,3);a.equal(commits,2);
 for(const k of members){
  a.equal(raw.clientes[k],undefined);
  a.equal(raw.clientes_unificados_indice?.[k],undefined);
 }
 a.equal(raw.clientes_unificados?.demoSites,undefined);
 a.equal(raw.credencialesPorCliente?.demoMain,undefined);a.equal(raw.credenciales?.['102'],undefined);
 a.deepEqual(raw.credencialesPorCliente.c,after.data.sisventas.credencialesPorCliente.c);
 a.deepEqual(raw.credenciales.C,after.data.sisventas.credenciales.C);
 for(const k of ['ventas','pagos','cobros_adjuntos','ordenes_trabajo'])a.deepEqual(raw[k],after.data.sisventas[k]);
 a.equal((await reopened.confirm(groupTicket)).status,'committed');
 a.deepEqual(await lab.read(),end);
 return {revision:end.revision,commits};
}
module.exports={run};
