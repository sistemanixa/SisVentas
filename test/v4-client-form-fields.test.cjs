'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('./helpers/active-app').readActiveApp().source;
function app(rows=[]){
 const fields={},sent=[],alerts=[];
 function el(){return {style:{},classList:{toggle(){},add(){}},value:'',appendChild(){},set id(k){fields[k]=this},setAttribute(k,v){this[k]=v},closest(){return null},querySelectorAll(){return []},addEventListener(){},focus(){w.focus=this}}}
 for(const id of ['modal-nuevo','modal-nuevo-body'])fields[id]=el();
 const w={document:{getElementById:id=>fields[id],createElement:el,body:el()},_set(){},notify:m=>alerts.push(m),clientesData:rows,_clienteEstructuraDestinoKey:'',guardarClienteDesdeModal:v=>sent.push(v)};
 w.window=w;vm.createContext(w);
 const config=src.split('\n').find(s=>s.includes("title:'Nuevo cliente'")&&s.includes('nc-nm'));
 vm.runInContext('var FORMS_CFG={'+config+'};',w);
 for(const name of ['abrirModalNuevo','editarCliente','guardarNuevoGenerico']){
  const start=src.indexOf('function '+name+'(');
  vm.runInContext(src.slice(start,src.indexOf('\n}',start)+2),w);
 }
 return {w,sent,alerts,f:id=>fields['nc-'+id],set(values){for(const [k,v] of Object.entries(values))fields['nc-'+k].value=v}};
}
test('cliente nuevo requiere identificación, teléfono y dirección antes de entregar',()=>{
 const {w,sent,f,set}=app();w.abrirModalNuevo('cliente');
 for(const [id,value] of [['nm','Ana María'],['ap','De la Cruz'],['tel','abc1234567'],['tel','+54 (11) 456-7890'],['dir','Av. Centro 7']]){
  w.guardarNuevoGenerico();assert.equal(sent.length,0);assert.equal(w.focus,f(id));set({[id]:value});
 }
 w.guardarNuevoGenerico();assert.equal(sent[0].nombre,'ANA MARÍA DE LA CRUZ');assert.equal(sent[0].apellidos,'DE LA CRUZ');assert.equal(sent[0].direccion,'AV. CENTRO 7');
});
test('razón social basta para empresa y no reemplaza identidad personal fiscal',()=>{
 const {w,sent,set}=app();w.abrirModalNuevo('cliente');set({'razon-social':'Empresa ficticia',dir:'Calle 4',tel:'1234567'});
 w.guardarNuevoGenerico();assert.equal(sent[0].nombre,'EMPRESA FICTICIA');assert.equal(sent[0].apellidos,'');
 set({cuit:'20-12345678-9'});w.guardarNuevoGenerico();assert.equal(sent.length,1);
});
for(const [record,nm,ap] of [
 [{nombre:'Ana María De la Cruz',apellidos:'De la Cruz'},'Ana María','De la Cruz'],
 [{nombre:'Juan Carlos',apellido:'Pérez Soto'},'Juan Carlos','Pérez Soto'],
 [{nombre:'Luz María Sol'},'Luz María Sol',''],
 [{razon_social:'Empresa Sur'},'','']
])test('abrir y cambiar sólo teléfono conserva '+(record.nombre||record.razon_social),()=>{
 const rows=[{id:'1',fbKey:'k',tel:'1234567',direccion:'Calle Norte',...record},{fbKey:'x',nombre:'Otro'}],original=structuredClone(rows);
 const {w,sent,f,set}=app(rows);w.editarCliente('x');w.editarCliente('k');
 assert.deepEqual(rows,original);assert.equal(f('nm').value,nm);assert.equal(f('ap').value,ap);assert.equal(f('dir').value,'Calle Norte');assert.equal(f('tel').value,'1234567');
 set({tel:'9876543'});w.guardarNuevoGenerico();assert.equal(sent.length,1);assert.equal(sent[0].telefono,'9876543');
 for(const k of ['nombre','apellidos','apellido','dir','direccion','razonSocial','razon_social'])assert.equal(sent[0][k],original[0][k],k);
 assert.deepEqual(rows,original);w.abrirModalNuevo('cliente');assert.equal(f('nm').value,'');assert.equal(w._editingClienteId,null);
});
test('cambiar razón social actualiza sólo el nombre que la repetía',()=>{
 for(const nombre of ['Sur SRL','Sucursal Norte']){
  const {w,set,sent}=app([{fbKey:'k',nombre,razon_social:'Sur SRL',telefono:'1234567',dir:'Av. 1'}]);
  w.editarCliente('k');set({'razon-social':'Norte SRL'});w.guardarNuevoGenerico();
  assert.equal(sent[0].razon_social,'NORTE SRL');assert.equal(sent[0].nombre,nombre==='Sur SRL'?'NORTE SRL':'Sucursal Norte');
 }
});
test('corregir domicilio conserva persona histórica sin apellido ni teléfono inferidos',()=>{
 const {w,set,sent}=app([{fbKey:'a',nombre:'María Sol',dir:'Calle Inicial'}]);
 w.editarCliente('a');set({dir:'Calle nueva'});w.guardarNuevoGenerico();
 assert.equal(sent[0].nombre,'María Sol');assert.equal(sent[0].direccion,'CALLE NUEVA');
 assert.equal(sent[0].apellidos,undefined);assert.equal(sent[0].telefono,undefined);
});
