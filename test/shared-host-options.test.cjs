'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {select}=require('./shared-host.cjs');
test('El laboratorio selecciona sólo recorridos incluidos y exclusivos',()=>{
 for(const [mode,name] of [['','shared-rtdb'],['--oc-preparation','oc-one-tree'],['--f2','f2-native'],['--f4','f4-shared-manifests'],['--f8','f8-clients-chain']]){
  const file=select(mode?['--exclusive',mode]:['--exclusive']);
  a.equal(file,'test/'+name+'.integration.cjs');
  a.ok(require('node:fs').existsSync(file));
 }
});
test('Los argumentos incorrectos se rechazan antes de iniciar el emulador',()=>{
 for(const args of [[],['--f8'],['--exclusive',''],['--exclusive','--f3'],['--exclusive','--f4','--f8'],['--exclusive','../another.cjs']])a.throws(()=>select(args));
});
