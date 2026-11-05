import type { MetadataRoute } from 'next';
export const dynamic = 'force-static';
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Unmeta',
    short_name: 'Unmeta',
    description: 'Private image and document metadata removal, entirely in your browser.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0c0c0f',
    theme_color: '#0c0c0f',
    lang: 'en',
    categories: ['productivity', 'utilities'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Clean images', url: '/#tool', description: 'Remove supported image metadata' },
      { name: 'Clean documents', url: '/#documents', description: 'Clean Word and PDF metadata' },
    ],
  };
}
