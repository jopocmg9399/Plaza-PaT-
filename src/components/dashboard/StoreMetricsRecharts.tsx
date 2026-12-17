import React from 'react';
import MarketSalesExecutiveChart from './MarketSalesExecutiveChart';

interface StoreMetricsRechartsProps {
  platformMode?: boolean;
  storeId?: string;
  storeName?: string;
}

export default function StoreMetricsRecharts({
  platformMode = false,
  storeId,
  storeName = 'Mi Tienda',
}: StoreMetricsRechartsProps) {
  return (
    <MarketSalesExecutiveChart
      platformMode={platformMode}
      storeId={storeId}
      storeName={storeName}
    />
  );
}
