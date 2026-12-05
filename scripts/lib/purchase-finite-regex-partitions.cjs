'use strict';
// Partitions an exact finite path union without changing any path token.
function partition(paths,pattern,{maxLength=2600}={}){
 if(!Array.isArray(paths)||!paths.length||typeof pattern!=='function'||!Number.isSafeInteger(maxLength)||maxLength<256)throw Error('Falta una unión finita revisada.');
 const result=[];
 function visit(rows){const expression=pattern(rows);if(typeof expression!=='string'||!expression.startsWith('^')||!expression.endsWith('$'))throw Error('El patrón debe estar anclado.');if(expression.length<=maxLength){result.push(expression);return;}if(rows.length===1)throw Error('Una ruta individual excede el límite del patrón.');const middle=Math.ceil(rows.length/2);visit(rows.slice(0,middle));visit(rows.slice(middle));}
 // Keep overlapping identifier grammars and different array layouts out of
 // the same DFA. Each token and the exact union remain unchanged.
 const shapes=new Map();for(const path of paths){const key=path.map((token,index)=>/[^A-Za-z0-9_]/.test(token)?index+':'+token:null).filter(Boolean).join('/');if(!shapes.has(key))shapes.set(key,[]);shapes.get(key).push(path);}
 for(const rows of shapes.values())visit(rows);return Object.freeze(result);
}
module.exports=Object.freeze({partition});
