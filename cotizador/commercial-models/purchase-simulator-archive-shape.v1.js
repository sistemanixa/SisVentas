'use strict';
const DTO=require('./purchase-simulator-dto.v1');
const review=path=>Object.assign(Error('La preparación anterior necesita revisar su formato antes de archivarse.'),{code:'SV_PURCHASE_SIMULATOR_ARCHIVE_REVIEW',statusCode:409,path});
// A read-only archive may predate the complete flag. Validate a view of the
// known fields; never convert, fill or remove anything in the stored history.
function validate(sim){
 if(!sim||typeof sim!=='object'||Array.isArray(sim)||![Object.prototype,null].includes(Object.getPrototypeOf(sim))||Object.getOwnPropertySymbols(sim).length)throw review('simuladorParaguay');
 const descriptors=Object.getOwnPropertyDescriptors(sim),entries=[];
 for(const[key,d]of Object.entries(descriptors)){if(!Object.hasOwn(d,'value'))throw review('simuladorParaguay');entries.push([key,d.value]);}
 const view=Object.fromEntries(entries);if(![5,6].includes(view.version))throw review('simuladorParaguay.version');
 view.version=6;if(!Object.hasOwn(view,'complete'))view.complete=false;if(!Object.hasOwn(view,'parameters'))view.parameters={};
 if(view.parameters&&typeof view.parameters==='object'&&!Array.isArray(view.parameters)&&Object.hasOwn(view.parameters,'shippingUSD')){
  const params=view.parameters;if(![Object.prototype,null].includes(Object.getPrototypeOf(params))||Object.getOwnPropertySymbols(params).length)throw review('simuladorParaguay.parameters');
  const fields=Object.getOwnPropertyDescriptors(params);if(Object.values(fields).some(d=>!Object.hasOwn(d,'value')))throw review('simuladorParaguay.parameters');
  const value=fields.shippingUSD.value;if(!(typeof value==='number'&&Number.isFinite(value)&&value>=0||typeof value==='string'&&(value===''||/^[0-9]+(\.[0-9]+)?$/.test(value)&&Number.isFinite(Number(value)))))throw review('simuladorParaguay.parameters.shippingUSD');
  view.parameters=Object.fromEntries(Object.entries(fields).filter(([field])=>field!=='shippingUSD').map(([field,d])=>[field,d.value]));
 }

 try{DTO.validate(view);}catch(error){if(error?.code==='SV_PURCHASE_SIMULATOR_DTO')throw review(error.path);throw error;}
 return sim;
}
module.exports=Object.freeze({validate,legacyScalarPaths:Object.freeze([Object.freeze({path:'parameters/shippingUSD',type:'numeric',minimum:0,allowEmpty:true})])});
