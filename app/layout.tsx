import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Sofra · Split the bill',
  description: 'Scan a receipt, choose your items and keep track of payments with your team.',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
  icons: { icon: '/mark.svg' },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fafaf6',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/app.css?v=3" />
      </head>
      <body>{children}</body>
    </html>
  );
}
