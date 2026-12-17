import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Image as ImageIcon, Upload, Trash2 } from 'lucide-react';

export default function MediaLibraryManager({ storeId }: { storeId?: string }) {
  const [images, setImages] = useState<string[]>([
    'https://images.unsplash.com/photo-1542838132-92c53300491e?w=300',
    'https://images.unsplash.com/photo-1506617420156-8e4536971650?w=300',
    'https://images.unsplash.com/photo-1588964895597-cfccd6e2dbf9?w=300',
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">Biblioteca de Medios</h1>
          <p className="text-sm text-muted-foreground mt-1">Imágenes de productos, logotipos y banners publicitarios.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {images.map((src, i) => (
          <Card key={i} className="overflow-hidden group border-border">
            <div className="aspect-square relative overflow-hidden bg-muted">
              <img src={src} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
