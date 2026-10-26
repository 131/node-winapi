'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = path.resolve(__dirname, '../../scripts/build-native.js');
const source = fs.readFileSync(script, 'utf8');

function run(overrides = {}, result = { status: 0 }) {
  const calls = [];
  const env = { PYTHON: 'C:\\Python27\\python.exe', WINAPI_PYTHON: 'C:\\Python311\\python.exe' };
  const process = {
    platform: 'win32', arch: 'x64', versions: { node: '24.16.0', modules: '137' },
    execPath: 'C:\\Program Files\\nodejs\\node.exe', argv: ['node', script], env,
    exit(status) { throw new Error(`exit ${status}`); },
    ...overrides,
  };
  const requireMock = name => ({
    fs: {
      mkdirSync(...args) { calls.push(['mkdir', ...args]); },
      copyFileSync(...args) { calls.push(['copy', ...args]); },
    },
    path,
    child_process: {
      spawnSync(...args) { calls.push(['spawn', ...args]); return result; },
    },
  })[name];
  requireMock.resolve = () => 'local/node-gyp/bin/node-gyp.js';
  vm.runInNewContext(source, {
    require: requireMock, process, __dirname: path.dirname(script),
    console: { log() {} },
  }, { filename: script });
  return { calls, env };
}

test('build uses the Windows Node 24 runtime, local node-gyp and an ABI-tagged output', () => {
  const { calls, env } = run();
  const [, executable, args, options] = calls[0];
  assert.equal(executable, 'C:\\Program Files\\nodejs\\node.exe');
  assert.deepEqual(Array.from(args), ['local/node-gyp/bin/node-gyp.js', 'rebuild',
    '--arch=x64', '--target=24.16.0']);
  assert.equal(options.env.NODE_GYP_FORCE_PYTHON, env.WINAPI_PYTHON);
  assert.equal(options.env.PYTHON, env.WINAPI_PYTHON);
  assert.equal(options.env.npm_config_python, env.WINAPI_PYTHON);
  assert.equal(env.PYTHON, 'C:\\Python27\\python.exe', 'Parent environment is unchanged.');
  assert.equal(calls[2][1], path.resolve(path.dirname(script), '../build/Release/winapi.node'));
  assert.equal(calls[2][2], path.resolve(path.dirname(script), '../prebuilds/win32-x64/winapi.abi137.node'));
});

test('rejects Linux, Windows ia32 and unsupported build hosts or embedded runtimes', () => {
  for(const platform of ['linux', 'darwin'])
    assert.throws(() => run({ platform }), /Windows x64/);
  assert.throws(() => run({ arch: 'ia32' }), /Windows x64/);
  for(const versions of [{ node: '16.20.2' }, { node: '24.16.0', electron: '1' },
    { node: '24.16.0', nw: '1' }])
    assert.throws(() => run({ versions }), /Run the build toolchain with Node.js 24/);
});

test('keeps native build failures fatal', () => {
  assert.throws(() => run({}, { status: 7 }), /exit 7/);
  assert.throws(() => run({}, { status: null, signal: 'SIGTERM' }), /exit 1/);
  assert.throws(() => run({}, { error: new Error('compiler unavailable') }), /compiler unavailable/);
});

test('retains normal Python discovery when no Python override is supplied', () => {
  const { calls } = run({ env: {} });
  assert.equal(calls[0][3].env.NODE_GYP_FORCE_PYTHON, undefined);
});


test('each supported target gets its own ABI, not the build host ABI', () => {
  for(const [target, abi] of [['8.17.0', '57'], ['16.20.2', '93'], ['24.16.0', '137']]) {
    const { calls } = run({ argv: ['node', script, target] });
    assert.ok(calls[0][2].includes(`--target=${target}`));
    assert.equal(calls[2][2], path.resolve(path.dirname(script),
      `../prebuilds/win32-x64/winapi.abi${abi}.node`));
  }
});

test('rejects unknown targets before invoking a compiler', () => {
  assert.throws(() => run({ argv: ['node', script, '14.21.3'] }), /Supported targets/);
});


test('the Node 8 target supplies its legacy gyp variable only for that target', () => {
  const { calls } = run({ argv: ['node', script, '8.17.0'] });
  assert.deepEqual(Array.from(calls[0][2].slice(-2)), ['--', '-Dopenssl_fips=']);
  assert.ok(!run({ argv: ['node', script, '16.20.2'] }).calls[0][2].includes('-Dopenssl_fips='));
});
