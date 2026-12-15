'use strict';
// In-memory implementation of the synchronous Web Storage boundary only.
function create(){const rows=new Map();return{getItem:key=>rows.get(String(key))??null,setItem:(key,value)=>rows.set(String(key),String(value)),removeItem:key=>rows.delete(String(key)),key:index=>[...rows.keys()][index]??null,get length(){return rows.size;}};}
module.exports={create};
