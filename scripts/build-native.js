'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

if(process.platform !== 'win32' || process.arch !== 'x64')
  throw new Error('Build winapi with Windows x64 Node.js, not the WSL/Linux runtime.');
if(process.versions.node.split('.')[0] !== '24' || process.versions.electron || process.versions.nw)
  throw new Error('Run the build toolchain with Node.js 24; the target runtime is a separate argument.');

const targets = { '8.17.0': '57', '16.20.2': '93', '24.16.0': '137' };
const target = process.argv[2] || process.versions.node;
if(!Object.prototype.hasOwnProperty.call(targets, target))
  throw new Error('Supported targets: 8.17.0, 16.20.2, 24.16.0.');

const root = path.resolve(__dirname, '..');
const env = { ...process.env };
if(env.WINAPI_PYTHON) {
  env.PYTHON = env.WINAPI_PYTHON;
  env.npm_config_python = env.WINAPI_PYTHON;
  env.NODE_GYP_FORCE_PYTHON = env.WINAPI_PYTHON;
}

const args = [
  require.resolve('node-gyp/bin/node-gyp.js'), 'rebuild',
  '--arch=x64', `--target=${target}`,
];
// Node 8's common.gypi expects this legacy variable even though the modern
// build host no longer defines it. Official Node 8 prebuilds are not FIPS builds.
if(target === '8.17.0')
  args.push('--', '-Dopenssl_fips=');
const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
if(result.error)
  throw result.error;
if(result.status !== 0)
  process.exit(result.status || 1);

const prebuilds = path.join(root, 'prebuilds', 'win32-x64');
const output = path.join(prebuilds, `winapi.abi${targets[target]}.node`);
fs.mkdirSync(prebuilds, { recursive: true });
fs.copyFileSync(path.join(root, 'build', 'Release', 'winapi.node'), output);
console.log(`Built ${output} for Node.js ${target}`);
