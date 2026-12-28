// On its own, because the build looks for exactly these words.
export const startHear = () => new Worker(new URL('../hear.worker.ts', import.meta.url), { type: 'module' });
