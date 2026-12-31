declare module '*.css';
declare const __VERSION__: string;
declare const __ONLINE__: boolean;
declare const __EXTENSION__: boolean;
declare const __TEST_SITE__: string;
/** Where the extension looks for the Windows app: always this computer, another door only in tests. */
declare const __TEST_APP__: string;
interface ImportMeta { env: Record<string, string | undefined> }
/** Offered only by the Windows app (windows/src/preload.cjs). */
interface Window { desktop?: { get(): Promise<DesktopState>; set(x: { startup?: boolean; background?: boolean }): Promise<DesktopState>; show(): Promise<void>; move(): Promise<void>; look(theme: string): void; agreed(): Promise<unknown>; agree(a: { terms: string; at: string }): Promise<void> } }
interface DesktopState { home: string; startup: boolean; background: boolean; store: boolean }
