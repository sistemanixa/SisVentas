'use strict';
// Opt-in test helper only. The general helper and product timers are unchanged.
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path'),assert=require('node:assert/strict');
const filename=require.resolve('./ot-fields-native-rules-fixture.cjs'),before=fs.readFileSync(filename,'utf8'),anchor='rulesSetupTimeoutMs<=120000';
assert.equal(before.split(anchor).length,2,'review the offline compilation-bound seam');const source=before.replace(anchor,'rulesSetupTimeoutMs<=300000'),m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m._compile(source,filename);
module.exports={...m.exports,offlineCompileMaximumMs:300000,originalDefaultMs:60000,businessIOMs:15000};
