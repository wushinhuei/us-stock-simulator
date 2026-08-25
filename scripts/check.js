'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const files = [
  ...fs.readdirSync(path.join(root, 'src')).filter(file => file.endsWith('.js')).map(file => path.join(root, 'src', file)),
  path.join(root, 'web', 'app.js'),
  ...fs.readdirSync(path.join(root, 'scripts')).filter(file => file.endsWith('.js') && file !== 'check.js').map(file => path.join(root, 'scripts', file)),
  ...fs.readdirSync(path.join(root, 'test')).filter(file => file.endsWith('.js')).map(file => path.join(root, 'test', file))
];

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log(`Syntax OK: ${files.length} files`);
