// In the Windows app these are not needed; its build takes this file instead of place.tsx (see vite.config.ts).
import type { ReactNode } from 'react';
export const Boot = ({ children }: { children: ReactNode }) => <>{children}</>, OnlinePlace = () => null, AllowNotes = () => null;
