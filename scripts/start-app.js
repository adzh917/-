const { spawnSync } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const frontendDir = path.join(rootDir, 'frontend');
const url = 'http://localhost:3000/';

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || rootDir,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, ...options.env }
  });

  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

console.log('Building Vue frontend...');
run('npm', ['run', 'build'], { cwd: frontendDir });

console.log(`Starting local app at ${url}`);
console.log(`Readonly view: ${url}#/readonly`);
console.log('Press Ctrl+C to stop.');

run('node', ['server.js'], {
  cwd: rootDir,
  env: {
    HOST: '0.0.0.0',
    PORT: '3000'
  }
});
