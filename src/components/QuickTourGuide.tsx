import React from 'react';
import ShepherdTourButton from './ShepherdTourButton';
import { useLocation } from 'react-router-dom';

export default function QuickTourGuide() {
  const location = useLocation();

  const getTourType = (): 'marketplace' | 'catalog' | 'cart' | 'checkout' | 'dashboard' => {
    const path = location.pathname.toLowerCase();
    if (path.includes('/dashboard')) return 'dashboard';
    if (path.includes('/checkout')) return 'checkout';
    if (path.includes('/cart')) return 'cart';
    if (path.includes('/store') || path.includes('/pati')) return 'catalog';
    return 'marketplace';
  };

  return (
    <ShepherdTourButton
      tourType={getTourType()}
      variant="header"
      label="Guía Rápida"
    />
  );
}
