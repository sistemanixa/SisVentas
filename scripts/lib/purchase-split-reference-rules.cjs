'use strict';
// Only removes authority while a stored base has dependents. No write grants.
function protect(input){
 const out=structuredClone(input),row=out.rules?.sisventas?.listas_materiales?.$record;
 if(!row||typeof row['.write']!=='string')throw Error('Se requieren las reglas vigentes de preparaciones.');
 const lists="root.child('sisventas/listas_materiales')",current=lists+'.child($record)',manifest=current+".child('splitManifest')",parts=[manifest+".child('schema').val() === 1",current+".child('sources').hasChildren(['0','1'])",'!'+current+".child('sources/20').exists()"];
 const validPointer=b=>'(!'+b+'.exists() || ('+b+".child('schema').val() === 1 && "+b+".child('jointKey').isString() && "+b+".child('jointKey').val().matches(/^[A-Za-z0-9_-]{1,120}$/) && "+b+".child('jointKey').val() !== $record))";
 for(let index=0;index<20;index++){
  const source=current+".child('sources/"+index+"')",id=source+".child('listId')",pointer=lists+'.child('+id+".val()).child('splitBase')";
  parts.push('(!'+source+'.exists() || ('+id+'.isString() && '+id+".val().matches(/^[A-Za-z0-9_-]{1,120}$/) && "+manifest+".child('children').child("+id+".val()).val() === '"+index+"' && "+validPointer(pointer)+'))');
 }
 const stock=manifest+".child('stockKey')";parts.push('(!'+stock+'.exists() || ('+stock+'.isString() && '+stock+".val().matches(/^[A-Za-z0-9_-]{1,120}$/) && "+validPointer(lists+'.child('+stock+".val()).child('splitBase')")+'))');
 const mutable='(!'+manifest+'.exists() || ('+parts.join(' && ')+'))';
 function visit(node){for(const [name,value]of Object.entries(node)){if(name==='.write')node[name]='('+value+') && '+mutable;else if(!name.startsWith('.')&&value&&typeof value==='object')visit(value);}}
 visit(row);return out;
}
module.exports={protect};
