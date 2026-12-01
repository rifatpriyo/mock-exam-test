import type { Metadata } from 'next';
import '@fontsource/noto-sans-bengali/400.css';
import '@fontsource/noto-sans-bengali/600.css';
import '@fontsource/noto-sans-bengali/700.css';
import './styles.css';

export const metadata: Metadata = {
  title: 'Bangla Mock Prep',
  description: 'Content desk for Bangla Mock Prep.',
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="bn"><body>{children}</body></html>;
}
