'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const host=fs.readFileSync(require.resolve('../js/modules/collections-indexed-host.v1'),'utf8');
for(const indexed of [false,true])for(const mode of ['vigente','sesión','revisión','sede','vínculo','permiso','error']){
 test('F5 · anular cobro '+(indexed?'indexado':'directo')+' · '+mode,async()=>{
  let allowed=true,prompts=0;
  const writes=[],notes=[],row={key:'pay',saleKey:'v'},payment={fbKey:'pay',ventaFbKey:'v'};
  const c={currentUserUid:'u',currentUser:'Demo',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
   fbAuth:{currentUser:{uid:'u'}},fbDB:{},_histDomicilioSeleccionado:'a',_historialPagosCompleto:[payment],
   _svResolverVentaRegistro:p=>({fbKey:p.ventaFbKey}),_cobrosAnulando:new Map(),_cobroProgresoAnulacion(){},
   tienePermiso:()=>allowed,notify:m=>notes.push(m),svFechaLocalISO:()=> '2026-12-01',
   svConfirm:async()=>{if(mode==='sesión')c.currentUserUid='other';return true;},
   svPrompt:async()=>{prompts++;
    if(mode==='revisión')c.PERMISOS_ROLES.admin.indiceRevision++;
    if(mode==='sede')c._histDomicilioSeleccionado='b';
    if(mode==='vínculo')row.saleKey=payment.ventaFbKey='v2';
    if(mode==='permiso')allowed=false;
    return 'prueba';},
   SVFinancialCommands:{annul:async(k,v)=>{writes.push([k,v]);if(mode==='error'){c.currentUserUid='other';throw Error('anterior');}return true;}}
  };
  c.root=c.window=c;
  if(indexed){
   Object.assign(c,{active:()=>true,actions:new Map(),annulling:new Map(),paintAnnulButton(){},state:{rows:[row]},refresh(){},
    route:()=> 'cobranzas',document:{hidden:false},allowed:()=>true});
   const lines=host.split('\n').filter(s=>/^const (capture|authorized|sameActor|same)=/.test(s));
   vm.runInNewContext(lines.join('\n')+'\n'+host.slice(host.indexOf('async function action('),host.indexOf('function retire(')),c);
   await c.action('annul','pay',{setAttribute(){}});
  }else{load(c,['svCapturarContextoOperacion','anularPago']);await c.anularPago('pay');}
  a.deepEqual(writes,['vigente','error'].includes(mode)?[['pay','v']]:[]);
  if(mode==='sesión')a.equal(prompts,0);
  if(mode==='error')a.deepEqual(notes,[]);
  if(mode==='vigente')a.match(notes[0],/anulado/);
 });
}
