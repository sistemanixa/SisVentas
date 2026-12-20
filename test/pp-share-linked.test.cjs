'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp(),{load}=require('./helpers/app-functions.cjs');
for(const key of ['ventaId','ventaFbKey','ventaGeneradaId','ventaGeneradaFbKey']){
  test('PP aprobado vinculado por '+key+' deja de ofrecer envío en ambas vistas',()=>{
    const p={fbKey:'demo',estado:'aprobado_int'},list={};
    const c={currentRole:'admin',pptoActualId:p.fbKey,document:{getElementById:id=>id==='ppto-acciones-lista'?list:null},
      tienePermiso:()=>false,pptoEstaVencidoParaActualizar:()=>false,_pptoEliminacionEnCurso:()=>false,escapeHTML:String,
      buscarPptoPorRef:()=>p,notify:()=>{},svValidarSalidaComercial:()=>assert.fail('No debe llegar a salida comercial')};
    c.window=c;vm.createContext(c);
    for(const name of ['ACCIONES_CONFIG','PPTO_ACCIONES']){
      const start=source.indexOf('var '+name+' =');
      assert.ok(start>=0);vm.runInContext(source.slice(start,source.indexOf('\n};',start)+3),c);
    }
    load(c,['pptoAccionPermitidaParaRol','renderPptoAccionesTabla','renderAcciones','pptoEnviarCliente']);
    c.renderAcciones(p);assert.match(list.innerHTML,/enviar_cliente/);
    assert.match(c.renderPptoAccionesTabla(p),/enviar_cliente/);
    p[key]='demo-sale';c.pptoEnviarCliente();c.renderAcciones(p);
    assert.doesNotMatch(list.innerHTML,/enviar_cliente/);
    assert.doesNotMatch(c.renderPptoAccionesTabla(p),/enviar_cliente/);
  });
}
