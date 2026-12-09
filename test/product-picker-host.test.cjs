'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../js/modules/product-picker-host');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
test('el texto de revisión detalla proveedor, unidad, cotización y garantía aplicables',()=>{
  const source=readFileSync(join(__dirname,'../js/modules/product-picker-host.js'),'utf8');
  const first=source.indexOf('  function reviewFacts('),last=source.indexOf('  function create(',first);
  assert.ok(first>=0&&last>first);
  const facts=vm.runInNewContext(source.slice(first,last)+'\nreviewFacts');
  const foreign=facts('compra-exterior',{unit:'Caja',incorporation:{providerName:'Proveedor PY',method:'exterior',localReference:null}},
    {current:{currency:'USD',amount:42,rate:1000}});
  assert.match(foreign.join('\n'),/Proveedor PY/);
  assert.match(foreign.join('\n'),/Compra exterior/);
  assert.match(foreign.join('\n'),/Unidad: Caja/);
  assert.match(foreign.join('\n'),/Cotización: 1000/);
  const document=facts('distribuidora-comprobante',{unit:'Unidad',incorporation:{warranty:{state:'si',months:24,start:'instalacion',serialRequired:true}}},
    {current:{currency:'ARS',amount:129}});
  assert.match(document.join('\n'),/24 meses desde la instalación/);
  assert.match(document.join('\n'),/Requiere número de serie/);
});
test('ampliar y reducir preservan una sesión y abrir no consulta la fuente',()=>{
  const nodes=new Map(),listeners=new Map(),calls=[];
  const element=()=>({style:{},setAttribute(){},focus(options){assert.deepEqual(options,{preventScroll:true});},
    addEventListener(){},showModal(){calls.push('show');},close(){calls.push('dialog-close');},remove(){}});
  const dialog=element();dialog.querySelector=selector=>{if(!nodes.has(selector))nodes.set(selector,element());return nodes.get(selector);};
  const opener={...element(),isConnected:true};
  const document={activeElement:opener,createElement:()=>dialog,body:{append(){}},
    addEventListener:(event,fn)=>listeners.set(event,fn),removeEventListener:event=>listeners.delete(event)};
  const picker={openProductPicker(){calls.push('session');return {search(){assert.fail('No consultar al abrir');},close(){calls.push('session-close');}};}};
  const host=create({picker,document}),active=host.open({consumer:'venta'});
  active.setExpanded(true);assert.equal(dialog.style.width,'min(960px, 94vw)');
  active.setExpanded(false);assert.equal(dialog.style.width,'');
  assert.deepEqual(calls,['session','show']);
  listeners.get('sisventas:role-changed')();
  active.close();
  assert.equal(listeners.size,0);
  assert.deepEqual(calls,['session','show','session-close','dialog-close']);
});
test('Cancelar usa un control táctil, cierra la sesión y devuelve el foco sin agregar',()=>{
  const nodes=new Map(),calls=[];
  const element=()=>({style:{},setAttribute(){},focus(){},addEventListener(){},showModal(){},close(){calls.push('closed');},remove(){}});
  const dialog=element();
  dialog.querySelector=selector=>{if(!nodes.has(selector))nodes.set(selector,element());return nodes.get(selector);};
  const opener={isConnected:true,focus(options){assert.deepEqual(options,{preventScroll:true});calls.push('focus');}};
  const document={activeElement:opener,createElement:()=>dialog,body:{append(){}},addEventListener(){},removeEventListener(){}};
  const picker={openProductPicker(){return {close(){calls.push('retired');},select(){assert.fail('Cancelar no selecciona');}};}};
  create({picker,document}).open({consumer:'venta'});
  assert.match(dialog.innerHTML,/class="btn" type="button" data-cancel>Cancelar/);
  nodes.get('[data-cancel]').onclick();
  assert.deepEqual(calls,['retired','closed','focus']);
});
test('abrir ofertas mantiene el scope y ocultar la página retira la sesión activa',()=>{
  const nodes=new Map(),listeners=new Map(),calls=[];
  const element=()=>({value:'',style:{},setAttribute(){},focus(){},addEventListener(){},showModal(){},close(){},remove(){},replaceChildren(){}});
  const dialog=element();
  dialog.querySelector=selector=>{if(!nodes.has(selector))nodes.set(selector,element());return nodes.get(selector);};
  const document={hidden:false,createElement:()=>dialog,body:{append(){}},addEventListener:(event,fn)=>listeners.set(event,fn),removeEventListener:event=>listeners.delete(event)};
  const picker={openProductPicker(options){
    assert.deepEqual(options,{consumer:'compra-exterior'});
    return {targetedOffers:true,clearSearch(){},search(query){calls.push(query);return new Promise(()=>{});},close(){calls.push('closed');}};
  }};
  create({picker,document}).open({consumer:'compra-exterior'});
  assert.deepEqual(calls,['']);
  listeners.get('visibilitychange')();
  assert.deepEqual(calls,['']);
  document.hidden=true;
  listeners.get('visibilitychange')();
  assert.deepEqual(calls,['','closed']);
  assert.equal(listeners.size,0);
});
test('el host avisa la longitud mínima antes de consultar y presenta el error permitido',async()=>{
  const nodes=new Map();
  let finish;
  const done=new Promise(resolve=>{finish=resolve;});
  const element=()=>({style:{},setAttribute(){},focus(){},addEventListener(){},showModal(){},close(){},remove(){},replaceChildren(){}});
  const dialog=element();
  dialog.querySelector=selector=>{if(!nodes.has(selector))nodes.set(selector,element());return nodes.get(selector);};
  const document={createElement:()=>dialog,body:{append(){}},addEventListener(){},removeEventListener(){}};
  const picker={openProductPicker(){return {clearSearch(){},close(){},search(query){
    assert.equal(query,'ABC');
    throw Object.assign(new Error('<h1>servidor</h1>'),{code:'SV_PRODUCT_PICKER_NOT_READY'});
  }};}};
  const host=create({picker,document,delay:0});
  const active=host.open({consumer:'venta',initialQuery:'AB'});
  const status=nodes.get('[data-status]');
  assert.match(status.textContent,/3 caracteres/);
  Object.defineProperty(status,'textContent',{set(value){if(value.includes('preparando'))finish(value);}});
  const input=nodes.get('input');input.value='ABC';input.oninput();
  assert.match(await done,/Reintentá/);
  active.close();
});
test('Kits muestra componentes ya agregados y mantiene la lista fuera de la sesión',async()=>{
  const nodes=new Map(),rows=[];
  let render;
  const rendered=new Promise(resolve=>{render=resolve;});
  const element=()=>({style:{},children:[],append(node){this.children.push(node);},setAttribute(){},focus(){},addEventListener(){},showModal(){},close(){},remove(){}});
  const dialog=element();
  const results={...element(),replaceChildren(){rows.length=0;},append(row){rows.push(row);if(rows.length===2)render();}};
  nodes.set('[data-results]',results);
  dialog.querySelector=selector=>{if(!nodes.has(selector))nodes.set(selector,element());return nodes.get(selector);};
  const document={createElement:tag=>tag==='dialog'?dialog:element(),body:{append(){}},addEventListener(){},removeEventListener(){}};
  const picker={openProductPicker(options){
    assert.deepEqual(options,{consumer:'kits'});
    return {clearSearch(){},search:async()=>({status:'results',items:[
      {productKey:'old',code:'A',name:'Anterior'},
      {productKey:'new',code:'B',name:'Nuevo',resultRef:'next'}
    ]}),select(ref){assert.equal(ref,'next');return {status:'added'};},close(){}};
  }};
  const host=create({picker,document,delay:0});
  const active=host.open({consumer:'kits',initialQuery:'kit',disabledProductKeys:['old']});
  await rendered;
  assert.equal(rows[0].disabled,true);
  assert.match(rows[0].children[0].textContent,/Ya agregado$/);
  assert.equal(rows[0].onclick,null);
  assert.equal(rows[1].disabled,false);
  await rows[1].onclick();
  active.close();
});
