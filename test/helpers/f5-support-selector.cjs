'use strict';
const a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {source}=require('./active-app').readActiveApp(),{load}=require('./app-functions.cjs');
const {installSelector}=require('./claim-sale-view-trial');
module.exports=async function selector(f,uid,{current,port},allowed,scenario){
 const nodes={},requests=[],full=[],document=new EventTarget(),role=current().role;
 const by=id=>id==='sp-modal-evidencia'?null:nodes[id]??={style:{},replaceChildren(){}};
 Object.assign(document,{hidden:false,getElementById:by,querySelector:q=>q==='.page.active'?{id:'page-soporte'}:null});
 const c={document,currentRole:role,currentUserUid:uid,isAuthenticated:true,fbAuth:{currentUser:{uid}},fbDB:{},
  location:{hash:'#/soporte'},PERMISOS_ROLES:structuredClone(f.state.sv_permisos),otData:[],
  SP_DATA:{r:structuredClone(f.b.get('sisventas/reclamos/r'))},SP_ESTADOS:{nuevo:{label:'Nuevo'}},
  notify:message=>full.push(message),escapeHTML:String,_svResolverClienteDocumento:()=>null,spRenderAcciones(){},
  SVCommercialOwnership:{request(){full.push('venta completa');throw Error('Fuera de alcance');}}};
 c.window=c;vm.createContext(c);
 for(const [name,end] of [['PERMISOS_DEFAULT','\n};'],['TODOS_MODULOS','\n];']]){
  const i=source.indexOf('var '+name+' =');a.ok(i>0);vm.runInContext(source.slice(i,source.indexOf(end,i)+end.length),c);
 }
 for(const file of ['access-control','domain-read-policy','postventa-demand-proposal'])vm.runInContext(fs.readFileSync('js/core/'+file+'.js','utf8'),c);
 load(c,['svTextoLegible','spTextoHistorialLegible','permisoModulo','esAdmin','rolActualNormalizado','esModuloNuevoSinRegistro','svPuedeLeerDominio','spAbrirModal','spCerrarModal','spLimpiarAdjunto','spFormatFecha','_buscarOTCanonicaPorClave','spVerVenta']);
 const region={isConnected:true,hidden:true,textContent:''},previous=c.SVPostventaDemand.open;
 let onRead;
 const host={kind:'v4-fictional',root:c,current,region,port:{read(input){requests.push(input);const pending=port.read(input);onRead?.();return pending;}}};
 a.equal(installSelector({...host,port:null}),null);a.equal(c.SVPostventaDemand.open,previous);
 const mount=installSelector(host);
 try{
  c.spAbrirModal('r');
  const button=by('sp-modal-ot-link').innerHTML.match(/onclick="(spVerVenta\(\))"/);
  a.ok(button,'Ver venta debe resultar del selector real');
  const click=()=>vm.runInContext(button[1],c);
  if(scenario)return await scenario({c,click,region,requests,full});
  a.deepEqual(await Promise.all([click(),click()]),[allowed,allowed]);
  a.deepEqual(requests,[{action:'claim.sale.read',claimKey:'r',saleKey:'s'}]);
  a.equal(region.hidden,false);
  a.equal(region.textContent,allowed?'Venta V1 · Reclamo vinculado · 19/12/2026 · Total $ 100,00':'Venta de reclamo no disponible.');
  a.equal(c.SP_MODAL_KEY,'r');a.deepEqual(full,[]);
  c.spCerrarModal();a.equal(region.textContent,'');a.equal(region.hidden,true);
  if(allowed){
   c.spAbrirModal('r');
   const late=click();
   document.dispatchEvent(new Event('sisventas:role-changed'));
   a.equal(await late,false);a.equal(region.hidden,true);a.equal(requests.length,1);
   onRead=()=>{c.fbAuth.currentUser={uid};document.dispatchEvent(new Event('sisventas:session-changed'));};
   a.equal(await click(),false);a.equal(requests.length,2);
   a.equal(region.textContent,'');a.equal(region.hidden,true);a.deepEqual(full,[]);
  }
 }finally{mount.dispose();a.equal(c.SVPostventaDemand.open,previous);}
};
