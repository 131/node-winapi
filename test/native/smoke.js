'use strict';

const assert = require('assert');
const path = require('path');

assert.strictEqual(process.platform, 'win32', 'Run this smoke test with Windows Node.js.');
assert.strictEqual(process.arch, 'x64');
assert.ok(['8', '16', '24'].includes(process.versions.node.split('.')[0]));

// Do not allow build/Release or an older untagged prebuild to mask a missing
// target ABI artifact. Exercise the same loader used by the installed package.
process.env.PREBUILDS_ONLY = '1';
const root = path.resolve(__dirname, '../..');
const expected = path.join(root, 'prebuilds', 'win32-x64',
  `winapi.abi${process.versions.modules}.node`);
const loader = require('node-gyp-build');
assert.strictEqual(loader.resolve(root), expected);
const winapi = require(root);

for(const name of ['CreateJobGroup', 'GetLastInputInfo', 'GetTickCount',
  'GetChildrenProcess', 'GetParentProcess', 'SetCursorPos', 'moveMouse',
  'GetUTCTime', 'SetUTCTime', 'getIdleTime', 'GetDisplaysList'])
  assert.strictEqual(typeof winapi[name], 'function', name);

// Read-only calls: no clock changes, mouse movement, job assignment or helper
// executable/UI operations on the developer's workstation or CI runner.
for(const name of ['GetTickCount', 'GetLastInputInfo', 'getIdleTime'])
  assert.ok(Number.isFinite(winapi[name]()), name);
assert.ok(Number.isInteger(winapi.GetParentProcess()));
assert.ok(winapi.GetChildrenProcess().every(Number.isInteger));
assert.throws(() => winapi.GetChildrenProcess('invalid'), TypeError);
assert.throws(() => winapi.GetParentProcess('invalid'), TypeError);

const utc = winapi.GetUTCTime();
assert.strictEqual(utc.length, 7);
assert.ok(utc.every(Number.isInteger));
const timestamp = Date.UTC(utc[0], utc[1], utc[2], utc[3], utc[4], utc[5], utc[6]);
assert.ok(Math.abs(Date.now() - timestamp) < 5000, 'Native UTC time matches the host clock.');
console.log(`Node.js ${process.versions.node} / Windows x64 / ABI ${process.versions.modules}: prebuild smoke test passed.`);
