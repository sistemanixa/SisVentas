'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./helpers/app-functions.cjs');
const Demand = require('../js/core/postventa-demand-proposal');
// Round-trip of the fixture payloads across separate VM sessions. Null leaves are removed on write.
const clone = v => JSON.parse(JSON.stringify(v, (_,x)=>x===null||Array.isArray(x)&&!x.length?undefined:x));
const pref='sisventas/config/preferencias/productoVisitaTecnicaFbKey';
const product='sisventas/productos/visita';

function setup({tech=true,lose}={}){
  const db={reclamos:{c3:{id:'C3',cliente:'Cliente de ensayo',clienteFbKey:'cliente',estado:'nuevo',
    descripcion:'Revisión ficticia'}},ventas:{},ordenes_trabajo:{}};
  const events=[], prompts=[], notices=[], routes=[];
  const record=(fbKey,v)=>({...clone(v),fbKey});
  function reload(){
    const c={
      clientesUnificadosIndice:{},clientesData:[{fbKey:'cliente',nombre:'Cliente de ensayo',id:'C3-local',dir:'Ficticia 123'}],
      currentUserUid:'demo',currentRole:'admin',currentUser:'Demo',fbAuth:{currentUser:{uid:'demo'}},fbDB:{},
      svPuedeLeerDominio:d=>d==='reclamos',SP_MODAL_KEY:'c3',SP_DATA:{c3:record('c3',db.reclamos.c3)},
      _spOTGeneracionPorReclamo:{},SP_ESTADOS:{visita:{label:'Visita requerida'},ot_activa:{label:'OT activa'}},
      document:{activeElement:null,getElementById:()=>null},prodData:{},
      empData:{off:{nombre:'Inactivo',cargo:'Técnico',activo:false},admin:{nombre:'Oficina',cargo:'Ventas'},
        ...(tech?{t:{fbKey:'t',nombre:'Técnica Demo',cargo:'Técnico',activo:true}}:{})},
      otData:Object.entries(db.ordenes_trabajo).map(([k,v])=>record(k,v)),ventasList:[],
      CHECKLISTS:{preparacion:['a'],instalacion:['b'],verificacion:['c']},
      SVCommercialOwnership:{async request(domain,path){
        events.push('ventas:'+path);
        return path?{record:clone(db.ventas[path.split('/').at(-1)])}:{records:clone(db.ventas)};
      }},
      fbRef:(_,p='')=>p,
      async fbGet(path){
        events.push(path);
        return {val:()=>path===pref?'visita':path===product?{codigo:'VIS',nombre:'Visita',activo:true,venta:1000}:null};
      },
      async fbRunTransaction(path,fn,opts){
        routes.push([path,opts.applyLocally]);events.push('tx:'+path);
        const next=fn(clone(db.reclamos.c3));
        if(!next)return {committed:false};
        db.reclamos.c3=clone(next);
        return {committed:true,snapshot:{val:()=>clone(db.reclamos.c3)}};
      },
      async fbUpdate(root,patch){
        events.push('update:'+root);
        const after=clone(db);
        for(const [p,value] of Object.entries(patch)){
          const [,domain,k,field]=p.split('/');
          if(value===null)delete after[domain][k][field];
          else after[domain][k][field]=clone(value);
        }
        Object.assign(db,after);
      },
      async ventasPagosPersistirGuardarVenta(v){
        events.push('venta');
        const k='v'+(Object.keys(db.ventas).length+1);
        db.ventas[k]=clone(v);
        if(lose==='venta')throw Error('acuse venta perdido');
        return record(k,v);
      },
      async crearRegistroOTSeguro(ot){
        events.push('ot');
        const k='o'+(Object.keys(db.ordenes_trabajo).length+1),id='OT-'+k;
        db.ordenes_trabajo[k]=clone({...ot,id});
        if(lose==='ot')throw Error('acuse ot perdido');
        return {key:k,fbKey:k,id,record:record(k,db.ordenes_trabajo[k])};
      },
      notify(text){events.push('aviso');notices.push(text);},
      async svPrompt(text,initial,options){events.push('prompt');prompts.push({text,options});return '0';},
      svCrearProgresoBoton(){events.push('inicio');return {actualizar(){},finalizar(){events.push('libre');}};},
      spMostrarProcesoCreacionOT(){events.push('guardar');return {actualizar(){},finalizar(){events.push('fin');}};},
      requestAnimationFrame:fn=>fn(),spRenderLista(){},spActualizarMetricas(){},spAbrirModal(){},
      precioVentaCanonicoProducto:p=>({precioARS:p.venta}),_redondearPrecioActual:Math.round,
      fechaVentaOrdenISO:f=>f,ventaComisionadoPrincipalIdentidad:()=>({}),ventaComisionadoSecundarioIdentidad:()=>({})
    };
    c.window=c;
    c.SVPostventaDemand=Demand.create(c);
    load(c,['_clienteCategoriaSede','clienteVinculoOperacion','spSedeExacta','spRepararVinculoOT','spPasarAVisitaYGenerarOT','spGenerarOT','spLeerProductoVisita','spProductoVisitaTecnicaConfigurado',
      'spEmpleadoEsTecnico','_buscarOTCanonicaPorClave','_buscarVentaCanonicaReclamo','_coincideReclamoExacto',
      '_candidatasOTReclamo','_candidatasVentaReclamo','_elegirCandidataVinculo','_guardarVinculoReclamoExistente',
      'spCambiarEstado','spRegistrarFalloGeneracionOT','spContextoVigente','svCapturarContextoOperacion',
      'spHistorialConNota','spConfirmarCambio','spCoincideRegistro','svFechaLocalISO']);
    return Object.assign(()=>c.spPasarAVisitaYGenerarOT('c3'),{context:c});
  }
  return {db,events,prompts,notices,reload,routes};
}

const cold=['inicio','ventas:',pref,product];
test('C3 en frío sin técnico activo: aviso único, sin selector ni efectos',async()=>{
  const f=setup({tech:false}), before=clone(f.db);
  assert.equal(await f.reload()(),false);
  assert.deepEqual(f.events,[...cold,'aviso','libre']);
  assert.deepEqual(f.notices,['No hay técnicos activos disponibles para asignar la visita.']);
  assert.deepEqual(f.db,before);
});

for(const lose of [null,'venta','ot'])test('C3 en frío → '+(lose?'acuse perdido de '+lose+' y reapertura':'selección y alta confirmada'),async t=>{
  const f=setup({lose}), run=f.reload();
  const result=await run();
  assert.deepEqual(f.events.slice(0,8),[...cold,'libre','prompt','guardar','venta']);
  assert.equal(f.prompts.length,1);
  const {text,options}=f.prompts[0];
  assert.match(text,/0\) Técnica Demo$/);
  assert.doesNotMatch(text,/Inactivo|Oficina/);
  assert.equal(options.centrado,true);
  assert.equal(options.desplazable,true);
  assert.equal(options.textoAceptar,'Crear venta y OT');
  const success=['✓ Visita requerida','✓ OT activa','✓ Venta y OT generadas. Técnico: Técnica Demo · Total: $1.210'];
  if(lose){
    assert.equal(result,false);
    const msg='acuse '+lose+' perdido';
    assert.deepEqual(f.notices,[...(lose==='ot'?success.slice(0,1):[]),'Error: '+msg]);
    assert.deepEqual(f.routes,[['sisventas/reclamos/c3',false]]);
    const partial=f.db.reclamos.c3;
    assert.equal(partial.generacionOTPendiente,true);
    assert.equal(partial.generacionOTError,msg);
    assert.equal(partial.historial.at(-1).texto,'No se pudo generar la OT: '+msg);
    assert.equal(partial.estado,lose==='ot'?'visita':'nuevo');
    assert.deepEqual(Object.keys(f.db.ventas),['v1']);
    assert.deepEqual(Object.keys(f.db.ordenes_trabajo),lose==='ot'?['o1']:[]);
    const sale=clone(f.db.ventas.v1);
    const offset=f.notices.length,start=f.events.length;
    await f.reload()();
    if(lose==='ot')assert.deepEqual(f.events.slice(start).filter(event=>/^(update:|tx:)/.test(event)),['update:']);
    assert.deepEqual(f.db.ventas.v1,sale);
    assert.equal(f.prompts.length,lose==='ot'?1:2);
    t.diagnostic(JSON.stringify({reintento:f.notices.slice(offset),events:f.events}));
  }
  const {reclamos:{c3:r},ventas,ordenes_trabajo:ots}=f.db;
  assert.deepEqual(Object.keys(ventas),['v1']);
  assert.deepEqual(Object.keys(ots),['o1']);
  assert.equal(ventas.v1.total,1210);
  assert.equal(ventas.v1.iva,210);
  assert.equal(ventas.v1.items[0].cod,'VIS');
  assert.equal(ventas.v1.tecnicoFbKey,'t');
  assert.equal(ventas.v1.reclamoFbKey,'c3');
  assert.equal(ots.o1.reclamoFbKey,'c3');
  assert.equal(ots.o1.ventaFbKey,'v1');
  assert.equal(r.ventaFbKey,'v1');
  assert.equal(r.ventaId,ventas.v1.id);
  assert.equal(r.otKey,'o1');
  assert.equal(r.otId,ots.o1.id);
  const snapshot=clone(f.db);
  await f.reload()();
  assert.deepEqual(f.db,snapshot);
  assert.equal(f.notices.at(-1),'Este reclamo ya tiene una OT vinculada');
  assert.equal(f.events.filter(e=>e==='venta').length,1);
  assert.equal(f.events.filter(e=>e==='ot').length,1);
  assert.equal(f.events.filter(e=>e==='guardar').length,f.events.filter(e=>e==='fin').length);
  assert.deepEqual([r.estado,r.generacionOTPendiente,r.generacionOTError],['ot_activa',false,undefined]);
  assert.equal(r.historial.length,lose?3:2);
  assert.equal(r.historial.at(-1).texto,'Estado cambiado a: OT activa');
  if(lose==='ot')assert.match(f.notices.at(-2),/Se recuperó y vinculó OT-o1/);
  else assert.deepEqual(f.notices.slice(-4,-1),success);
});

for(const lose of ['venta','ot'])for(const kind of ['principal cambiado','domicilio distinto','clave ambigua']){
 test('C3 sede · acuse '+lose+' perdido, '+kind+' antes de recuperar',async t=>{
   const f=setup({lose});
   Object.assign(f.db.reclamos.c3,{domicilioFbKey:'cliente',clientePrincipalKey:'cliente',direccion:'Ficticia 123'});
   assert.equal(await f.reload()(),false);
   const {ventas,ordenes_trabajo:ots,reclamos:{c3}}=f.db;
   assert.equal(c3.generacionOTPendiente,true);
   assert.equal(ventas.v1.domicilioFbKey,'cliente');
   assert.equal(ventas.v1.clientePrincipalKey,'cliente');
   if(lose==='ot')assert.equal(ots.o1.domicilioFbKey,'cliente');
   const run=f.reload(),c=run.context;
   if(kind==='principal cambiado')c.clientesUnificadosIndice.cliente={clienteKey:'otro'};
   if(kind==='domicilio distinto'){
     const doc=lose==='venta'?ventas.v1:ots.o1;
     doc.domicilioFbKey='otro';
     if(lose==='ot')c.otData[0].domicilioFbKey='otro';
   }
   if(kind==='clave ambigua')c.clientesData.push({...c.clientesData[0],dir:'Otra 234'});
   const start=f.events.length,offset=f.notices.length,before=structuredClone(f.db);
   await run();
   const events=f.events.slice(start),messages=f.notices.slice(offset);
   t.diagnostic(JSON.stringify({events,messages,estado:f.db.reclamos.c3.estado}));
   assert.deepEqual(events.filter(x=>/^(update:|tx:|venta$|ot$)/.test(x)),[]);
   assert.deepEqual(f.db,before);
   assert.match(messages.join(' '),/sede|domicilio|vínculo/i);
   assert.ok(!messages.some(m=>m.startsWith('✓')));
 });
}

async function pending(){
  const f=setup({lose:'ot'});
  assert.equal(await f.reload()(),false);
  assert.equal(f.db.reclamos.c3.generacionOTPendiente,true);
  assert.equal(f.db.reclamos.c3.otKey,undefined);
  assert.equal(f.db.ordenes_trabajo.o1.ventaFbKey,'v1');
  return f;
}

test('C3 · reparación explícita de una OT persistida y posterior reapertura',async t=>{
  const f=await pending();
  // El modal ofrece Buscar / reparar OT sólo con una referencia previa rota.
  f.db.reclamos.c3.otKey='anterior-no-disponible';
  const {context:c}=f.reload();
  assert.equal(c._buscarOTCanonicaPorClave(c.SP_DATA.c3.otKey),null);
  await c.spRepararVinculoOT('c3');
  assert.equal(f.db.reclamos.c3.otKey,'o1');
  const start=f.events.length;
  await f.reload()();
  const r=f.db.reclamos.c3;
  t.diagnostic(JSON.stringify({avisos:f.notices,reapertura:f.events.slice(start),pendiente:r.generacionOTPendiente}));
  assert.deepEqual(Object.keys(f.db.ventas),['v1']);
  assert.deepEqual(Object.keys(f.db.ordenes_trabajo),['o1']);
  assert.equal(f.prompts.length,1);
  assert.deepEqual([r.estado,r.generacionOTPendiente,r.generacionOTError],['ot_activa',false,undefined]);
});

for(const mismatch of ['cliente de venta','referencia de OT'])test('C3 · no confirmar recuperación con discrepancia en '+mismatch,async t=>{
  const f=await pending();
  if(mismatch==='cliente de venta')f.db.ventas.v1.clienteFbKey='cliente-ajeno';
  else Object.assign(f.db.ordenes_trabajo.o1,{ventaKey:'v2',ventaFbKey:'v2',ventaId:'V-AJENA'});
  const before=clone(f.db),start=f.events.length,offset=f.notices.length;
  const result=await f.reload()();
  const events=f.events.slice(start),messages=f.notices.slice(offset);
  t.diagnostic(JSON.stringify({events,messages,estado:f.db.reclamos.c3.estado,antes:before.ordenes_trabajo.o1.ventaFbKey,despues:f.db.ordenes_trabajo.o1.ventaFbKey}));
  assert.deepEqual(events.filter(x=>/^(update:|tx:|venta$|ot$)/.test(x)),[]);
  assert.deepEqual(f.db,before);
  assert.ok(!result);
  assert.ok(messages.every(m=>!m.startsWith('✓')));
  assert.equal(f.prompts.length,1);
});

for(const kind of ['sin candidata','sin venta','venta anulada','clave de venta ajena','sede inactiva','reclamo ajeno','alias de venta ajeno']){
 test('C3 reparación pendiente · '+kind+' no crea ni modifica registros',async()=>{
   const f=await pending();
   const r=f.db.reclamos.c3;
   r.otKey='rota';
   if(kind==='reclamo ajeno')f.db.ordenes_trabajo.o1.reclamoKey='c4';
   if(kind==='alias de venta ajeno')f.db.ordenes_trabajo.o1.venta='V-OTRA';
   if(kind==='sin candidata')delete f.db.ordenes_trabajo.o1;
   if(kind==='sin venta')delete f.db.ventas.v1;
   if(kind==='venta anulada')f.db.ventas.v1.anulada=true;
   if(kind==='clave de venta ajena')r.ventaFbKey='otra';
   const before=structuredClone(f.db),start=f.events.length,n=f.notices.length;
   const {context:c}=f.reload();
   if(kind==='sede inactiva')c.clientesData[0].activo=false;
   await c.spRepararVinculoOT('c3');
   assert.deepEqual(f.db,before);
   assert.deepEqual(f.events.slice(start).filter(e=>/^(prompt|venta$|ot$|tx:|update:)/.test(e)),[]);
   assert.match(f.notices.slice(n).join(' '),/vínculo|sede/i);
   assert.equal(f.db.reclamos.c3.generacionOTPendiente,true);
 });
}

test('C3 reparación pendiente · vínculo ya escrito con estado anterior, dos gestos y un guardado',async()=>{
  const f=await pending(),r=f.db.reclamos.c3;
  Object.assign(r,{otKey:'o1',otId:'OT-o1',otNumero:'OT-o1'});
  const old=structuredClone(f.db),start=f.events.length;
  const run=f.reload();
  await Promise.all([run(),run()]);
  const saved=f.db.reclamos.c3;
  assert.deepEqual(f.events.slice(start).filter(e=>/^(prompt|venta$|ot$|tx:|update:)/.test(e)),['update:']);
  assert.deepEqual(f.db.ventas,old.ventas);
  // El vínculo bilateral completa el alias visible que falta en el alta recuperada.
  assert.deepEqual(f.db.ordenes_trabajo,{o1:{...old.ordenes_trabajo.o1,venta:old.ventas.v1.id}});
  assert.equal(saved.estado,'ot_activa');
  assert.equal(saved.generacionOTPendiente,false);
  assert.equal(saved.generacionOTError,undefined);
  assert.deepEqual(saved.historial.slice(0,-1),old.reclamos.c3.historial);
  const done=structuredClone(f.db);
  await f.reload()();
  assert.deepEqual(f.db,done);
});
