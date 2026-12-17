'use strict';
module.exports=function install(root,storage=new Map()){
 root.crypto=require('node:crypto').webcrypto;
 root.sessionStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)??null,removeItem:k=>storage.delete(k)};
 root.fbDB ||= {};
 root.fbDB.app ||= {options:{databaseURL:'https://fixture.invalid'}};
 return storage;
};
