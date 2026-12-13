'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{load}=require('./app-functions.cjs');
function currentFixture(file,args){const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8').replace(/\r\n/g,'\n'),start=source.indexOf('function fixture('),end=source.indexOf('\n}\n',start)+2;if(start<0||end<=start)throw Error('Explicit fixture boundary missing: '+file);const context={load,vm,structuredClone,settle:()=>new Promise(setImmediate),URL,Date,Promise,Map,Set,console,setTimeout,clearTimeout,args};return vm.runInNewContext(source.slice(start,end)+';fixture(args);',context);}
module.exports={currentFixture};
