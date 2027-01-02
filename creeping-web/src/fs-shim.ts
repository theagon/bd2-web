const err = () => { throw new Error('fs is not available in browser'); };
export default { readFileSync: err, writeFileSync: err, openSync: err, readSync: err, closeSync: err, statSync: err, existsSync: () => false };
export const readFileSync = err;
export const writeFileSync = err;
export const openSync = err;
export const readSync = err;
export const closeSync = err;
export const statSync = err;
export const existsSync = () => false;
