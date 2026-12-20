const test=require('node:test'), assert=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const {install}=require('../js/modules/client-account-host.v1.js');
function fixture(native=true){
 const doc=new EventTarget(), nodes=new Map();
 const node=id=>nodes.get(id)||nodes.set(id,{value:'',textContent:'',style:{},removeAttribute(){},setAttribute(){},querySelector(){return null},replaceChildren(){this.innerHTML=''}}).get(id);
 Object.assign(doc,{getElementById:node,querySelectorAll:()=>[],hidden:false});
 let checks=0;
 const journal={status:'pending'};const root={document:doc,currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},location:{hash:'#/cuentacorriente'},_svEsPaginaActiva:()=>true,permit:true,permisoModulo:()=>root.permit,SVDataReadiness:{status(){checks++;return {ready:root.ready}}},SVLaborWriteRecovery:{state(){return journal},discard(){throw Error('diario alterado')}},escapeHTML:String};
 root.window=root;vm.createContext(root);
 for(const name of ['buscarCC','_ccEsperarFuentesCompletas','renderTablaCuentaCorriente'])vm.runInContext(functionSource(name),root);
 const render=root.renderTablaCuentaCorriente;if(native)root.SVClientAccountHost=install(root);
 node('cc-met-clientes-sub').textContent='de 1 activos';node('cc-met-vencidos-sub').textContent='1 vencido';node('cc-contador').textContent='Cargando cuentas…';node('cc-tbody').innerHTML='Anterior';node('cc-tbody').style.visibility='hidden';
 return {root,node,render,checks:()=>checks,emit:e=>doc.dispatchEvent(new Event('sisventas:'+e))};
}
for(const event of ['role-changed','permissions-changed','session-ended','session-changed','database-changed'])test(event+' retira cuenta y no reconsulta',()=>{
 const {root,node,emit,checks}=fixture();root.permit=false;emit(event);
 for(const id of ['cc-met-clientes-sub','cc-met-vencidos-sub','cc-contador'])assert.equal(node(id).textContent,'',id);
 for(const ready of [false,true]){root.ready=ready;root.renderTablaCuentaCorriente([]);root.buscarCC('');}
 assert.equal(node('cc-tbody').style.visibility,'');assert.equal(checks(),0);assert.equal(node('cc-contador').textContent,'');assert.equal(node('cc-tbody').innerHTML,'');
 assert.equal(root.SVLaborWriteRecovery.state().status,'pending');
});
test('carga vigente no arrastra métrica anterior y lista vuelve al completarse',()=>{
 const {root,node,render}=fixture(false);render([]);
 assert.equal(node('cc-met-clientes-sub').textContent,'');assert.equal(node('cc-contador').textContent,'Cargando cuentas…');
 root.ready=true;render([]);assert.equal(node('cc-contador').textContent,'0 clientes');
});
