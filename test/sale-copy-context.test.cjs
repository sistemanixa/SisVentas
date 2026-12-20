const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs'),{createDocument}=require('./helpers/exterior-tabs-dom.cjs');
function screen(){
 const row={id:'V-10',fbKey:'s',domicilioFbKey:'a',items:[{qty:3}]};
 const document=createDocument(),opened=[],notices=[];
 let ready=false,reads=0;
 const c={setTimeout,clearTimeout,document,location:{hash:'#/detalle'},currentRole:'vendedor',PERMISOS_ROLES:{vendedor:{indiceRevision:1,bloqueados:[]}},currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},ventasList:[row],SVDataReadiness:{status:()=>({ready,errors:[]})},fbCargarProductos(){reads++},notify:m=>notices.push(m),_svPrepararDuplicadoVenta:v=>{opened.push(v.fbKey);throw Error('Límite de prueba')},jsStringAttr:String,ventaTieneNotaCreditoActiva:()=>false,ventaEstaAnulada:()=>false};
 c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync(require.resolve('../js/modules/action-permissions.js'),'utf8'),c);
 load(c,['svCapturarContextoOperacion','_svVigenciaBajaDetalle','duplicarVenta','renderVentasAccionesTabla']);
 const emit=type=>document.dispatchEvent({type:'sisventas:'+type});
 return {c,opened,reads:()=>reads,row,emit,deliver:()=>{ready=true;emit('data-state-changed')}};
}
for(const mode of ['authorized','permission','revision','session','db','site','selection','replaced','page-changed','immediate-deny','synchronous']){
 test('Duplicar venta independiente · '+mode,()=>{
 const {c,row,opened,reads,deliver,emit}=screen(),cfg=c.PERMISOS_ROLES.vendedor;
 const deny=()=>cfg.acciones={ventas:{crear:false}};
 if(mode==='immediate-deny')deny();
 if(mode==='synchronous')c.fbCargarProductos=deliver;
 a.equal(c.renderVentasAccionesTabla(row).includes('Duplicar'),mode!=='immediate-deny');
 c.duplicarVenta('s');
 if(mode==='authorized')c.duplicarVenta('s');
 if(mode==='permission')deny();
 if(mode==='revision')cfg.indiceRevision++;
 if(mode==='session')c.fbAuth.currentUser={uid:'u'};
 if(mode==='db')c.fbDB={};
 if(mode==='site')row.domicilioFbKey='b';
 if(mode==='selection')c._ventaDetActualId='new';
 if(mode==='replaced')c.ventasList=[{...row,id:'V-11'}];
 if(mode==='page-changed')emit(mode);
 deliver();deliver();
 a.deepEqual(opened,['authorized','synchronous'].includes(mode)?['s']:[]);
 a.equal(reads(),mode==='synchronous'||mode==='immediate-deny'?0:1);
 a.equal(c.document.listeners.get('sisventas:data-state-changed')?.length||0,0);
 });
}
test('Catálogo listo tras relectura equivalente y recuperación de error sin reenvío',()=>{
 const {c,row,opened,deliver}=screen();
 c.fbCargarProductos=()=>{throw Error('sin conexión')};
 c.duplicarVenta('s');
 a.equal(c._svDuplicadoEsperandoProductos,false);a.deepEqual(opened,[]);
 c.fbCargarProductos=()=>{};
 c.duplicarVenta('s');c.ventasList=[structuredClone(row)];deliver();
 a.deepEqual(opened,['s']);
});
for(const changed of [false,true])test('Copia convertida · selección en lectura '+changed,async()=>{
 const {c,row,opened,deliver}=screen();
 row.conversionId='conversion';row.presupuestoFbKey='origen';
 c.FB_PATHS={ventas:'sisventas/ventas'};c.fbRef=()=>null;
 let release;c.fbGet=()=>new Promise(resolve=>release=resolve);
 load(c,['_svCicloVenta']);deliver();
 const pending=c.duplicarVenta('s');
 if(changed)c._ventaDetActualId='otra';
 release({val:()=>structuredClone(row)});await pending;
 a.deepEqual(opened,changed?[]:['s']);
});
