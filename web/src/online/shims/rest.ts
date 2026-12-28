// Things of Windows that a browser does not have.
export const execFile = (...a: any[]) => { const cb = a.at(-1); if (typeof cb === 'function') cb(new Error('not here')); };
export const execFileSync = () => { throw new Error('Not available in a browser.'); };
export const promisify = () => async () => { throw new Error('Not available in a browser.'); };
export const createRequire = () => Object.assign(() => { throw new Error('not here'); }, { resolve: (n: string) => (n.startsWith('pdfjs-dist') ? '/pdfjs/package.json' : `/${n}`) });
export const homedir = () => '/';
export default {};
