import React, { useEffect } from 'react';

export interface SEOAlternateLink {
  type: string;
  href: string;
  title?: string;
}

interface SEOProps {
  title?: string;
  description?: string;
  image?: string;
  type?: string;
  keywords?: string[] | string;
  url?: string;
  price?: number;
  currency?: string;
  availability?: string;
  storeName?: string;
  location?: string;
  category?: string;
  schemaData?: Record<string, any> | null;
  alternateLinks?: SEOAlternateLink[];
  children?: React.ReactNode;
}

export default function SEO({
  title = 'PaTí - Directorio de Tiendas y Comercios Locales en Cuba',
  description = 'Directorio y catálogo de tiendas y mipymes en Cuba.',
  image,
  type = 'website',
  keywords,
  url,
  schemaData,
  alternateLinks,
}: SEOProps) {
  useEffect(() => {
    if (title) {
      document.title = title;
    }

    const setMeta = (name: string, content: string, isProperty = false) => {
      const attr = isProperty ? 'property' : 'name';
      let element = document.querySelector(`meta[${attr}="${name}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attr, name);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content);
    };

    const resolvedUrl = url || (typeof window !== 'undefined' ? window.location.href : '');
    const absImage =
      image && typeof window !== 'undefined' && image.startsWith('/')
        ? `${window.location.origin}${image}`
        : image;

    if (description) {
      setMeta('description', description);
      setMeta('og:description', description, true);
      setMeta('twitter:description', description);
    }
    if (title) {
      setMeta('og:title', title, true);
      setMeta('twitter:title', title);
    }
    setMeta('og:type', type || 'website', true);
    setMeta('og:site_name', 'PaTí Plaza Digital', true);
    if (resolvedUrl) {
      setMeta('og:url', resolvedUrl, true);
      let canonical = document.querySelector('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        document.head.appendChild(canonical);
      }
      canonical.setAttribute('href', resolvedUrl);
    }
    if (absImage) {
      setMeta('og:image', absImage, true);
      setMeta('twitter:image', absImage);
      setMeta('twitter:card', 'summary_large_image');
    } else {
      setMeta('twitter:card', 'summary');
    }
    if (keywords) {
      const kwStr = Array.isArray(keywords) ? keywords.join(', ') : keywords;
      setMeta('keywords', kwStr);
    }

    // Schema.org JSON-LD injection
    const existingScript = document.getElementById('pati-seo-jsonld');
    if (schemaData) {
      const script = existingScript || document.createElement('script');
      script.id = 'pati-seo-jsonld';
      script.setAttribute('type', 'application/ld+json');
      script.textContent = JSON.stringify(schemaData);
      if (!existingScript) {
        document.head.appendChild(script);
      }
    } else if (existingScript) {
      existingScript.remove();
    }

    // Discovery <link rel="alternate"> tags for AI Shopping Assistants (Markdown / JSON / UCP)
    document.querySelectorAll('link[data-pati-ai-alt="true"]').forEach((el) => el.remove());
    if (alternateLinks && alternateLinks.length > 0) {
      alternateLinks.forEach((linkDef) => {
        if (!linkDef.href) return;
        const linkEl = document.createElement('link');
        linkEl.setAttribute('rel', 'alternate');
        linkEl.setAttribute('type', linkDef.type);
        linkEl.setAttribute('href', linkDef.href);
        if (linkDef.title) linkEl.setAttribute('title', linkDef.title);
        linkEl.setAttribute('data-pati-ai-alt', 'true');
        document.head.appendChild(linkEl);
      });
    }
  }, [title, description, image, type, keywords, url, schemaData, alternateLinks]);

  return null;
}
