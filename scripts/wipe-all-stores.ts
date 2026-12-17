/**
 * Script para limpiar todas las tiendas y arrancar de cero en PaTí 🇨🇺
 * 
 * Elimina:
 * - Todas las tiendas en Firestore y en el servidor local.
 * - Todos los productos vinculados a tiendas de prueba o demos.
 * - Todas las categorías y reseñas de prueba.
 * - Todos los pedidos de prueba.
 */

import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, deleteDoc, doc, writeBatch } from 'firebase/firestore';
import fs from 'fs';
import path from 'path';

// Cargar configuración de Firebase
const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
let firebaseConfig: any = {};
if (fs.existsSync(configPath)) {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
}

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');

async function deleteCollectionDocs(collectionName: string) {
  try {
    const colRef = collection(db, collectionName);
    const snap = await getDocs(colRef);
    if (snap.empty) {
      console.log(`[Wipe] Colección '${collectionName}' ya está vacía.`);
      return 0;
    }

    console.log(`[Wipe] Eliminando ${snap.size} documentos de '${collectionName}'...`);
    
    // Batch delete in chunks of 400
    let count = 0;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const chunk = docs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
      }
      await batch.commit();
      count += chunk.length;
    }

    console.log(`[Wipe] ✓ Eliminados ${count} documentos de '${collectionName}'.`);
    return count;
  } catch (err: any) {
    console.error(`[Wipe] Error limpiando colección '${collectionName}':`, err?.message || err);
    return 0;
  }
}

async function main() {
  console.log('========================================');
  console.log('Iniciando limpieza total de tiendas PaTí');
  console.log('========================================');

  // 1. Limpiar Firestore
  const collectionsToWipe = [
    'stores',
    'products',
    'categories',
    'store_reviews',
    'reviews',
    'orders',
    'dispatches',
    'sales',
    'clients',
    'suppliers',
    'lot_batches',
    'seller_chats'
  ];

  for (const col of collectionsToWipe) {
    await deleteCollectionDocs(col);
  }

  // 2. Limpiar base de datos local en disco (data/stores-db.json)
  const dataDir = path.join(process.cwd(), 'data');
  const dbFile = path.join(dataDir, 'stores-db.json');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const cleanDbState = {
    stores: [],
    categories: {},
    products: {},
    reviews: {},
    platformSettings: {
      name: 'PaTí',
      commissionRate: 5,
      allowedProvinces: ['La Habana', 'Villa Clara', 'Matanzas', 'Camagüey', 'Santiago de Cuba', 'Cienfuegos', 'Holguín'],
      cleanSlate: true,
      updatedAt: Date.now()
    }
  };

  fs.writeFileSync(dbFile, JSON.stringify(cleanDbState, null, 2), 'utf-8');
  console.log('[Wipe] ✓ Base de datos del servidor data/stores-db.json reiniciada a cero tiendas.');

  console.log('========================================');
  console.log('¡Limpieza completada! La plaza está lista desde cero.');
  console.log('========================================');
}

main().catch(err => {
  console.error('Error fatal durante la limpieza:', err);
  process.exit(1);
});
