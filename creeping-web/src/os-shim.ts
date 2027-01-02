export function platform() { return 'browser'; }
export function EOL() { return '\n'; }
export function cpus() { return []; }
export function tmpNameSync() { return '/tmp/lua_tmp.txt'; }
export function fileSync() { return { name: '/tmp/lua_tmp.txt', removeCallback: () => {} }; }
export const tmpdir = '/tmp';
export function question() { return ''; }
export function prompt() { return ''; }
export function setDefaultOptions() {}
export function keyIn() { return ''; }
export default { platform, EOL, cpus, tmpNameSync, fileSync, tmpdir, question, prompt, setDefaultOptions, keyIn };
