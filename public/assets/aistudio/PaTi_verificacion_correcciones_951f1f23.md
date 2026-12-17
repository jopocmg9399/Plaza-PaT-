# PaTí — Verificación en vivo de las correcciones (para AI Studio)

Verificación de solo lectura realizada por Liz el 15 nov 2026, 20:05–20:07 AST, en el entorno público de pruebas (ais-pre), sin confirmar pedidos ni modificar datos. Resultado: **2 de las 3 correcciones se confirman en vivo; la del filtro por municipio no se ve aplicada en la Plaza Central pública**, y apareció una discrepancia nueva con las tarjetas de tienda.

## Confirmado en vivo ✅

1. **Branding «PaTí»**: la tienda demo se muestra en pantalla como «PaTí» (cabecera y título), con «Vedado, Plaza de la Revolución, La Habana». «Bodega Criolla» solo sobrevive en el slug de la URL, como estaba previsto.
2. **Botón de WhatsApp en el carrito**: texto «Pedir Directo por WhatsApp», verde y activo al abrir el carrito y tras recargar la página. El texto «No disponible» no aparece en la página en ninguna de las dos cargas observadas.
3. **Panel administrativo sin «⚠️ PLAZO TERMINADO»**: la búsqueda de ese texto no devuelve resultados. La cabecera muestra «MODO DEMOSTRACIÓN», «MODO DEMOSTRACIÓN — 1 DE 3 TIENDAS DE PRUEBA CREADAS» y «EVALUACIÓN ACTIVA».
4. **Reporte PDF diario**: existe en dos sitios — botón «Reporte PDF Hoy» en Inicio (tarjeta «Ventas y Pedidos de Hoy») y botón «Reporte PDF del Día» en Pedidos, con selector de fecha.

## Discrepancia 1 — El selector por municipio no se ve en la Plaza Central ⚠️

En https://ais-pre-hpet6spj6ibymy3l66o5fb-447968561671.us-east1.run.app/ la sección «ZONA GEOGRÁFICA Y REGIÓN» solo ofrece:

- Zona: Toda Cuba / Zona Occidental / Zona Central / Zona Oriental.
- Provincias: Todas / La Habana (2) / Villa Clara (1).

Al seleccionar la provincia «La Habana» **no aparece ningún selector ni desplegable de municipios**, la búsqueda del texto «Municipio» en la página devuelve 0 resultados, y en la vista «Mapa» solo hay un desplegable de provincia. No fue posible filtrar por «Plaza de la Revolución».

Esto importa porque el episodio 2 del podcast, **ya publicado**, dice al aire que el comprador puede encontrar comercios «por provincia, por municipio o en un mapa interactivo». Petición: comprobar si la corrección quedó desplegada en el entorno ais-pre que visita la audiencia (¿o solo está en el build de desarrollo?) y, si el selector vive en otra vista (catálogo, comparador), indicar la ruta exacta para poder guiar a los oyentes.

## Discrepancia 2 — Tarjetas duplicadas de «PaTí» y contadores incoherentes ⚠️

Sin filtrar, la Plaza muestra **4 tarjetas**: 3 de «PaTí» (dos idénticas: 5.0 con 2 valoraciones y el texto «La mejor bodega criolla de todo El Vedado…»; una tercera: 4.8 con 4 valoraciones, «Tienda de barrio con abarrotes…») y 1 de «Supermercado Central PaTí» (5.0, 2 valoraciones). Además:

- La cabecera dice «3 TIENDAS ACTIVAS» y «2 PROVINCIAS».
- Las pestañas son incoherentes entre sí: una fila dice «TIENDAS (2)» y otra «TIENDAS (3)».
- Al filtrar por La Habana quedan visibles las 3 tarjetas de «PaTí» aunque la pestaña indica «TIENDAS (2)».

Lo esperado tras la limpieza era **exactamente 2 tiendas activas y 2 tarjetas**. Parece que siguen activos registros duplicados de la tienda PaTí en los datos que sirve la Plaza (la purga de eliminadas no los alcanzó, o son registros distintos con el mismo nombre). Petición: dejar un solo registro activo de «PaTí» y que los contadores coincidan con las tarjetas visibles.

## Observaciones menores

- El botón de GPS no se llama «Cerca de mí»: en la Plaza es «USAR MI UBICACIÓN GPS» y en el mapa «Detectar Mi Ubicación». Funciona igual; solo conviene usar ese nombre en las comunicaciones.
- Incidental (una sola observación, por confirmar): con 1 unidad de Arroz Criollo ya en el carrito, añadir el mismo producto mostró el aviso de éxito pero el carrito siguió mostrando cantidad 1 y total 450 CUP. Revisar si «añadir» incrementa la cantidad cuando el producto ya está en el carrito.

## Lista de verificación tras la corrección

- [ ] En la Plaza, al elegir una provincia aparece el selector de municipios y filtrar por «Plaza de la Revolución» deja solo las tiendas de ese municipio.
- [ ] La Plaza muestra exactamente 2 tarjetas (PaTí y Supermercado Central PaTí) y los contadores («tiendas activas», pestañas) coinciden con lo visible.
- [ ] Añadir un producto ya presente en el carrito incrementa su cantidad.
