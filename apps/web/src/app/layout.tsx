import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'KAFE 101 — 3D Türk Kahvehanesi & 101 Okey',
  description:
    'Tarayıcı tabanlı, 4 oyunculu, 3D First-Person Türk Kahvehanesi sosyal simülasyonu ve tam kurallı 101 Okey oyunu.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body className="m-0 overflow-hidden bg-[#160e09] text-amber-50 antialiased">
        {children}
      </body>
    </html>
  );
}
