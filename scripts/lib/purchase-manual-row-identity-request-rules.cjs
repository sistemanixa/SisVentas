'use strict';
// Request DTO only. This installs no read/write grant on business records.
const MAX_SAFE=9007199254740991;
function install(item){
 if(!item||typeof item!=='object'||Array.isArray(item)||![false,'false'].includes(item.$other?.['.validate']))throw Error('Se requiere un DTO cerrado de renglones.');
 for(const key of ['sourceIndex','sourceHash','newRow'])if(Object.hasOwn(item,key))throw Error('La identidad del renglón ya tiene una política.');
 const kind="newData.parent().parent().parent().child('kind').val()",edit=kind+" === 'edit-order'",leafEdit="newData.parent().parent().parent().parent().child('kind').val() === 'edit-order'";
 const selected="newData.child('sourceIndex').exists() && newData.child('sourceHash').exists() && !newData.child('newRow').exists()",fresh="newData.child('newRow').val() === true && !newData.child('sourceIndex').exists() && !newData.child('sourceHash').exists()",absent="!newData.child('sourceIndex').exists() && !newData.child('sourceHash').exists() && !newData.child('newRow').exists()";
 item['.validate']='('+(item['.validate']??'true')+') && ('+edit+' ? (('+selected+') || ('+fresh+')) : ('+absent+'))';
 item.sourceIndex={'.validate':leafEdit+' && newData.isNumber() && newData.val() >= 0 && newData.val() <= '+MAX_SAFE+' && newData.val() % 1 === 0'};
 item.sourceHash={'.validate':leafEdit+' && newData.isString() && newData.val().matches(/^[a-f0-9]{64}$/)'};
 item.newRow={'.validate':leafEdit+' && newData.val() === true'};
 return item;
}
module.exports=Object.freeze({install});
