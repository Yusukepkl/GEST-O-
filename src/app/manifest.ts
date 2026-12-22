import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: process.env.NEXT_PUBLIC_NOME_LOJA || 'Ótica — Gestão',
    short_name: 'Ótica',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f4f5',
    theme_color: '#18181b',
    lang: 'pt-BR',
  };
}
