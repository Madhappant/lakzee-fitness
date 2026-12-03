import { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/login', '/forgot-password'],
      disallow: ['/admin/', '/member/', '/api/'],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
