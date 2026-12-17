import { db } from '../firebase';
import { doc, setDoc, getDoc } from 'firebase/firestore';

/**
 * Inicialización limpia de la plataforma PaTí.
 * Solo asegura los ajustes globales de plataforma sin inyectar tiendas ni productos de prueba.
 * Permite arrancar la plaza completamente desde cero.
 */
export async function seedInitialFirestoreData() {
  try {
    const platRef = doc(db, 'platform_settings', 'global');
    const snap = await getDoc(platRef);
    if (!snap.exists()) {
      await setDoc(platRef, {
        name: 'PaTí Plaza Digital',
        commissionRate: 5,
        platformLogo: '/assets/aistudio/logo_PaTi_7fc268d3.png',
        allowedProvinces: [
          'La Habana',
          'Villa Clara',
          'Matanzas',
          'Camagüey',
          'Santiago de Cuba',
          'Cienfuegos',
          'Holguín',
          'Pinar del Río',
          'Sancti Spíritus',
          'Ciego de Ávila',
          'Las Tunas',
          'Granma',
          'Guantánamo',
          'Artemisa',
          'Mayabeque',
          'Isla de la Juventud'
        ],
        maintenanceMode: false,
        cleanSlate: true,
        updatedAt: Date.now()
      });
    }
  } catch (e) {
    console.warn('Aviso: Inicialización de platform_settings completada o diferida');
  }
}
