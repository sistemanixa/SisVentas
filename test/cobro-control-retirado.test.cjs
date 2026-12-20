'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const {create}=require('../js/core/labor-write-recovery');
function fixture(){
  const attrs={},btn={style:{},dataset:{},innerHTML:'Registrar pago y emitir recibo',disabled:false,hidden:false,
    setAttribute(k,v){attrs[k]=v;},removeAttribute(k){delete attrs[k];}};
  const doc=Object.assign(new EventTarget(),{querySelector:s=>s.includes('registrarPago()')?btn:null,getElementById:()=>null});
  const data=new Map(),reads=[];
  const c={document:doc,CustomEvent,fbDB:{app:{options:{databaseURL:'https://lab.invalid'}}},fbAuth:{currentUser:{uid:'demo'}},
    currentUserUid:'demo',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},allowed:true,
    tienePermiso:key=>key==='cobranzas.registrar'&&c.allowed,
    sessionStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
    SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://lab.invalid'},SVServiceAuth:{headers:async()=>({})},
    fetch:async(url,opt)=>{assert.equal(url,'https://lab.invalid/laboral/operacion');reads.push(JSON.parse(opt.body));return {ok:true,json:async()=>({ok:true,status:'confirmed'})};}};
  c.window=c;
  load(c,['_cobroBotonGuardar','_cobroReiniciarIntento','_cobroObservarContexto','_cobroLimpiarIntentosSesion']);
  c.SVLaborWriteRecovery=create(c);
  c._cobroReiniciarIntento('cobranzas');
  const change=allowed=>{c.allowed=allowed;c.PERMISOS_ROLES.admin.indiceRevision++;doc.dispatchEvent(new Event('sisventas:permissions-changed'));};
  return {c,btn,attrs,data,reads,change};
}
for(const busy of [false,true])test('Revocación y finalización tardía, ocupado='+busy,()=>{
  const {btn,c,attrs,change}=fixture();
  if(busy){c._cobroGuardadoEnCurso=true;c._cobroBotonGuardar(true);}
  change(false);
  assert.equal(btn.hidden,true);assert.equal(btn.disabled,true);assert.equal(attrs['aria-busy'],undefined);
  assert.equal(btn.innerHTML,'Registrar pago y emitir recibo');
  c._cobroBotonGuardar(false);assert.equal(btn.hidden,true);assert.equal(btn.disabled,true);
  change(true);c._cobroReiniciarIntento('cobranzas');
  assert.equal(btn.hidden,false);assert.equal(btn.disabled,false);
});
test('Retirar registro conserva consulta por referencia tras revalidar la sesión',async()=>{
  const {btn,c,data,reads,change}=fixture(),r=c.SVLaborWriteRecovery;
  const ticket={uid:'demo',id:'demo_1234',digest:'a'.repeat(64)};
  data.set(r.STORAGE_KEY,JSON.stringify([ticket]));
  change(false);r.restore();
  assert.equal(r.state().id,ticket.id);assert.equal(btn.hidden,true);assert.equal(reads.length,0);
  change(true);r.restore();assert.equal(btn.disabled,true);
  await r.check(ticket.id);
  assert.deepEqual(reads,[{id:ticket.id,digest:ticket.digest}]);
  assert.equal(r.state(),null);assert.equal(btn.disabled,false);
});
