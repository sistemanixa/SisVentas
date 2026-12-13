(function(root,factory){const api=typeof module==='object'&&module.exports?factory(require('./financial-confirmation'),require('./session')):factory(root.SVV4FinancialConfirmation,root.SVV4Session);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVV4FinancialFormsHost=api;})(globalThis,function(Confirmation,Session){
 'use strict';
 const installed=new WeakMap(),fail=(code,message)=>Object.assign(Error(message),{code});
 const paymentActions=['gastos.pagar','gastos.reembolsar','empleados.pagar-bonificacion'];
 function install(root){
  if(installed.has(root)){const previous=installed.get(root);previous.resume();return previous.api;}
  const commands=root?.SVFinancialCommands,bonus=root?.SVBonusPayments,canonical=root?.SVLaborWrites?.canonical;
  if(!Session?.bind||!Confirmation?.create||!commands||!bonus||!canonical||!root.document?.addEventListener||['register','annul','createExpense','editExpense'].some(k=>typeof commands[k]!=='function')||['pay','adjust'].some(k=>typeof bonus[k]!=='function'))throw fail('SV_V4_FINANCE_HOST','No están listos los puertos financieros de la sesión.');
  const session=Session.bind(root),port=Confirmation.create({root,commands,bonus,canonical}),forms=new Map(),implicit=new Map(),openers=[];let serial=0,retired=false;
  const actions=new Set(['cobranzas.registrar','cobranzas.anular','gastos.crear-administrativo','gastos.editar-administrativo',...paymentActions,'gastos.corregir-pago']);
  function alive(){if(retired)throw fail('SV_V4_FINANCE_RETIRED','El host de formularios fue retirado. Volvé a iniciar su sesión.');}
  function beginForm(operations){alive();const list=Array.isArray(operations)?operations:[operations];if(!list.length||list.some(x=>!actions.has(x)))throw fail('SV_V4_FINANCE_FORM','El formulario no declara una acción financiera admitida.');const id='financial-form-'+(++serial);for(const op of list)forms.set(op,id);return Object.freeze({id,operations:Object.freeze([...list])});}
  const defined=value=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined));
  function confirm(operation,input,identity){
   alive();const actor=session.capture(),module=operation.startsWith('cobranzas.')?'cobranzas':'gastos',permissions=operation==='cobranzas.registrar'?['cobranzas.registrar']:operation==='cobranzas.anular'?['cobranzas.anular']:operation==='gastos.corregir-pago'?['gastos.administrar','gastos.corregirPago']:paymentActions.includes(operation)?['gastos.administrar','gastos.pagar']:['gastos.administrar'];
   if(!session.canOpen(actor,module)||!permissions.every(p=>session.canWrite(actor,p)))throw fail('SV_V4_FINANCE_PERMISSION','La sesión no permite esta acción financiera.');let intentKey=forms.get(operation);
   if(!intentKey){if(identity===undefined)throw fail('SV_V4_FINANCE_FORM_REQUIRED','Abrí el formulario financiero antes de confirmar.');const scope=canonical([root.currentUserUid,operation,identity]);if(!implicit.has(scope))implicit.set(scope,'financial-intent-'+(++serial));intentKey=implicit.get(scope);}
   return port.confirm({operation,intentKey,input:defined(input)}).then(result=>{if(retired||!session.current(actor))throw Object.assign(fail('SV_V4_FINANCE_CONTEXT_RETIRED','El guardado se confirmó; volvé a abrir su vista.'),{committed:true});return result;});
  }
  const facade={...commands,
   register:opciones=>confirm('cobranzas.registrar',{opciones},opciones?.grupoPago),
   annul:(pagoKey,ventaKey,options={})=>confirm('cobranzas.anular',{pagoKey,ventaKey,options},[pagoKey,ventaKey]),
   createExpense:(datos,foto,projection='expense-only')=>confirm('gastos.crear-administrativo',{datos,foto,projection}),
   editExpense:(key,vista,datos,foto)=>confirm('gastos.editar-administrativo',{key,vista,datos,foto},[key,vista])};
  const payouts={...bonus,
   pay:(cargas,medio,comprobante,loteKey,reimbursement=false)=>{if(![false,true,'expense'].includes(reimbursement))throw fail('SV_V4_FINANCE_FORM','El tipo de pago no está declarado.');const operation=reimbursement==='expense'?'gastos.pagar':reimbursement?'gastos.reembolsar':'empleados.pagar-bonificacion';return confirm(operation,{cargas,medio,comprobante,loteKey},loteKey??undefined);},
   adjust:(gasto,pago,token,cambios,accion,motivo)=>confirm('gastos.corregir-pago',{gasto,pago,token,cambios,accion,motivo},[gasto?.fbKey,token,pago])};
  // Bridge current real form entry points without copying their business logic.
  function hook(name,select){if(typeof root[name]!=='function')return;const original=root[name];const wrapper=function(...args){beginForm(typeof select==='function'?select(args):select);return original.apply(this,args);};root[name]=wrapper;openers.push(name);}
  hook('abrirFormGasto',a=>a[0]?'gastos.editar-administrativo':'gastos.crear-administrativo');
  hook('abrirGastoRapido','gastos.crear-administrativo');
  for(const name of ['abrirPagoGasto','abrirPagoMultipleGastos'])hook(name,paymentActions);
  hook('abrirEditarPagoGasto','gastos.corregir-pago');
  // Cobros already carry immutable group/payment identities. Do not bind all
  // collections in one account dialog to a single payment intention.
  root.SVFinancialCommands=Object.freeze(facade);root.SVBonusPayments=Object.freeze(payouts);
  function sessionChanged(){forms.clear();implicit.clear();/* Canonical recovery alone retains/settles durable attempts. */}
  root.document.addEventListener('sisventas:session-ended',sessionChanged);root.document.addEventListener('sisventas:session-ready',sessionChanged);
  const api=Object.freeze({beginForm,check:id=>{alive();const actor=session.capture();return port.check(id).then(result=>{if(!session.current(actor))throw fail('SV_V4_SESSION','La sesión cambió durante la consulta.');return result;});},state:()=>{alive();session.capture();return port.state();},retire(){retired=true;forms.clear();implicit.clear();},get openers(){return Object.freeze([...openers]);}});
  installed.set(root,{api,resume(){retired=false;}});return api;
 }
 return Object.freeze({install});
});
