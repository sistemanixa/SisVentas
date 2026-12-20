const test=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');

function fixture(){
  let page='cuentacorriente';
  const nodes={}, frames=[], visits=[], journal=Object.freeze({operationId:'demo'});
  const el=id=>nodes[id]??={style:{},dataset:{},value:'',scrollTop:17};
  const document=Object.assign(new EventTarget(),{getElementById:el,querySelector:el});
  const c={document,currentRole:'admin',currentUserUid:'u',fbDB:{},fbAuth:{currentUser:{uid:'u'}},
    PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,
    _ccExtractoActual:{clienteKey:'A',movimientos:[{tipo:'Pago',pagos:['p']}]},
    _ccFiltroActual:'todos',_cobFiltroActual:'todos',_cobPaginaActual:2,
    _cobroPagoPorKey:()=>true,_svEsPaginaActiva:id=>page===id,showPage:id=>page=id,
    setFiltroCob(){},setFiltroCC(){},_svNavegandoAtras:false,_ccMapActual:{A:{}},
    svNavegarDirecto(id,cb){page=id;visits.push(id);cb()},
    verCuentaClienteReal(key){visits.push(key)},requestAnimationFrame:fn=>frames.push(fn),
    SVLaborWriteRecovery:{state:()=>journal,clear(){assert.fail('diario')}}};
  c.window=c;
  load(c,['svCapturarContextoOperacion','_ccLimpiarCobroSeleccionado','_ccRetirarRetornoAnterior','abrirCobroDesdeCuentaCorriente','volverACuentaDesdeCobro']);
  el('cob-buscador').value='anterior';
  c.abrirCobroDesdeCuentaCorriente(0);
  assert.equal(el('cob-volver-cuenta').style.display,'');
  return {c,el,visits,flush:()=>frames.forEach(fn=>fn()),journal};
}

for(const event of ['session-ended','session-changed','role-changed','permissions-changed','database-changed']){
  test('Descarta retorno y desplazamiento pendiente '+event,()=>{
    const {c,el,visits,flush,journal}=fixture();
    c.document.dispatchEvent(new Event('sisventas:'+event));
    flush();
    assert.equal(el('cob-volver-cuenta').style.display,'none');
    assert.equal(el('page-cobranzas').dataset.ccConsulta,undefined);
    assert.equal(c._ccRetornoCobro,null);
    assert.equal(c._ccCobrosSeleccionados,null);
    assert.equal(el('.content').scrollTop,17);
    c.volverACuentaDesdeCobro();
    assert.deepEqual(visits,[]);
    assert.equal(el('cob-buscador').value,'');
    assert.equal(c.SVLaborWriteRecovery.state(),journal);
  });
}
for(const key of ['fbDB','currentRole','permisoModulo']){
  test('Revalida al volver sin señal '+key,()=>{
    const {c,el,visits}=fixture();
    c[key]=key==='fbDB'?{}:key==='currentRole'?'tecnico':()=>false;
    c.volverACuentaDesdeCobro();
    assert.deepEqual(visits,[]);
    assert.equal(el('cob-buscador').value,'');
    assert.equal(el('cob-volver-cuenta').style.display,'none');
  });
}
test('Retorno válido conserva filtros y cuenta',()=>{
  const {c,el,visits}=fixture();
  c.volverACuentaDesdeCobro();
  assert.deepEqual(visits,['cuentacorriente','A']);
  assert.equal(el('cob-buscador').value,'anterior');
  assert.equal(c._cobPaginaActual,2);
});
test('Delega el retorno nativo a su propietario',()=>{
  const {c,el}=fixture();
  const actual=c._ccRetornoCobro={nativeAccount:true};
  c.document.dispatchEvent(new Event('sisventas:role-changed'));
  assert.equal(c._ccRetornoCobro,actual);
  assert.equal(el('cob-volver-cuenta').style.display,'');
});
