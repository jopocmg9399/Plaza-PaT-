import React from 'react';

interface BrandInlineTextProps {
  text?: string | null;
  fallback?: string;
}

/**
 * Renders dynamic text (such as store names) safely inside CSS `uppercase` containers
 * so any occurrence of "PaTí" / "PaTí+" preserves its exact mixed-case spelling.
 */
export const BrandInlineText: React.FC<BrandInlineTextProps> = ({ text, fallback = 'PaTí' }) => {
  const value = (text || fallback).toString();
  const regex = /(^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9_])(pa?t[ií]\+?)(?=[^A-Za-zÀ-ÖØ-öø-ÿ0-9_]|$)/gi;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(value)) !== null) {
    const prefix = match[1] || '';
    const brandMatch = match[2] || '';
    // Note: regex only allows "pati" / "patí" (not "pti"), guard cleanly:
    if (!/^pat[ií]\+?$/i.test(brandMatch)) {
      continue;
    }
    const brandStart = match.index + prefix.length;
    if (brandStart > lastIndex) {
      nodes.push(value.slice(lastIndex, brandStart));
    }
    const normalized = brandMatch.endsWith('+') ? 'PaTí+' : 'PaTí';
    nodes.push(
      <span key={`brand-${keyIdx++}`} className="normal-case">
        {normalized}
      </span>
    );
    lastIndex = brandStart + brandMatch.length;
  }

  if (lastIndex < value.length) {
    nodes.push(value.slice(lastIndex));
  }

  return <>{nodes.length > 0 ? nodes : value}</>;
};
