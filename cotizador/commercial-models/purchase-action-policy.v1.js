(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseActionPolicy=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const roles=Object.freeze(['admin','administrativo','vendedor','tecnico_vendedor','tecnico']);
 const actions=Object.freeze({crearManual:'Crear órdenes manuales',editarOrden:'Editar órdenes existentes',marcarEnviada:'Marcar orden como enviada',registrarRecepcion:'Registrar recepción de mercadería',conciliarCostos:'Conciliar costos de una recepción',cancelarBorrador:'Cancelar órdenes pendientes',eliminarBorrador:'Eliminar borradores',anularRecepcion:'Anular recepción y revertir stock',recuperarOperacion:'Revisar operaciones anteriores de una orden'});
 const kinds=Object.freeze({'manual-order':'crearManual','edit-order':'editarOrden',receipt:'registrarRecepcion','order-reconcile':'conciliarCostos','order-delete':'eliminarBorrador','order-cancel-received':'anularRecepcion'});
 const exterior=Object.freeze(['confirm','apply-costs','save-materials','cancel-preparation','discard-preparation','close-purchase','prepare-sale','gather-sources','joint-split','materialize-split']);
 const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function config(role,permissions){return plain(permissions?.[role])?permissions[role]:permissions;}
 function moduleAllowed(role,permissions,module='ordenes'){const cfg=config(role,permissions);return roles.includes(role)&&plain(cfg)&&cfg.indiceVersion===2&&cfg.indiceModulos?.[module]===true&&!Object.values(cfg.bloqueados||{}).includes(module);}
 function value({role,permissions,action}){if(!roles.includes(role)||!Object.hasOwn(actions,action))return false;const cfg=config(role,permissions),group=cfg?.acciones?.ordenes;if(group!==undefined&&(!plain(group)||Object.keys(group).some(key=>!Object.hasOwn(actions,key)&&!['editar','eliminar'].includes(key))))return false;if(plain(group)&&Object.hasOwn(group,action))return group[action]===true;
  if(action==='crearManual'&&role==='administrativo')return group?.editar===true;
  if(role!=='admin')return false;
  if(action==='eliminarBorrador'&&group?.eliminar===false)return false;
  return true;
 }
 function action(kind,input={},original){if(Object.hasOwn(kinds,kind))return kinds[kind];if(kind==='order-status')return input?.status==='enviada'?'marcarEnviada':input?.status==='cancelada'?'cancelarBorrador':null;if(kind==='recover-journal'&&input?.target==='order')return'recuperarOperacion';if(kind==='resolve'&&original&&original.kind!=='resolve')return action(original.kind,original.input);return null;}
 function allowed({role,permissions,kind,input={},original}){
  if(!moduleAllowed(role,permissions))return false;
  if(kind==='resolve')return !!original&&original.kind!=='resolve'&&allowed({role,permissions,kind:original.kind,input:original.input});
  const key=action(kind,input);if(key)return value({role,permissions,action:key});
  if(!exterior.includes(kind)&&!(kind==='recover-journal'&&input?.target==='list'))return false;
  const cfg=config(role,permissions);return role==='admin'&&moduleAllowed(role,permissions,'balancecompra')&&moduleAllowed(role,permissions,'detalle')&&cfg?.acciones?.ventas?.corregirCosto!==false;
 }
 return Object.freeze({roles,actions,kinds,exterior,config,moduleAllowed,value,action,allowed});
});
