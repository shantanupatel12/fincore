import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'FinCore — simulated wallet', description: 'Simulated digital wallet with a double-entry ledger. No real money.' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
