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
    load(c,['_clienteCategoriaSede','clienteVinculoOperacion','spSedeExacta','spPasarAVisitaYGenerarOT','spGenerarOT','spLeerProductoVisita','spProductoVisitaTecnicaConfigurado',
      'spEmpleadoEsTecnico','_buscarOTCanonicaPorClave','_buscarVentaCanonicaReclamo','_coincideReclamoExacto',
      '_candidatasOTReclamo','_candidatasVentaReclamo','_elegirCandidataVinculo','_guardarVinculoReclamoExistente',
      'spCambiarEstado','spRegistrarFalloGeneracionOT','spContextoVigente','svCapturarContextoOperacion',
      'spHistorialConNota','spConfirmarCambio','spCoincideRegistro','svFechaLocalISO']);
    return ()=>c.spPasarAVisitaYGenerarOT('c3');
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
