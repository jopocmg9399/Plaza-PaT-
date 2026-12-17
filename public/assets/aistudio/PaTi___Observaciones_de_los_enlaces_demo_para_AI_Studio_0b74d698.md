# PaTi Plaza Digital — Observaciones de la verificación de enlaces demo (15 nov 2026)

Texto listo para pegar en AI Studio. Contexto: se verificaron en vivo los 4 enlaces oficiales de prueba de la Tienda Oficial Demo «PaTí» (tienda «La Bodega Criolla», Vedado) que se anunciarán en el episodio 2 del podcast «Tiendas del Futuro»: tienda como cliente, Plaza Central, seguimiento de pedidos y panel de administrador. Los 4 enlaces funcionan. Se piden 3 correcciones puntuales, sin cambiar ninguna funcionalidad existente que ya trabaje bien.

---

## Prompt para AI Studio

Actúa primero como auditor: revisa el código de estas tres observaciones antes de cambiar nada, confirma la causa de cada una y después aplica las correcciones en este orden. Al terminar, informa qué archivos tocaste y cómo probar cada punto.

### 1. Botón de WhatsApp del carrito: apareció una vez como «No disponible» y no se reprodujo
- Lo observado: en la primera verificación (15 nov 2026, ~14:12 AST), con un producto en el carrito (Arroz Criollo, $450 CUP), el botón de pedido por WhatsApp del carrito se mostraba «No disponible», aunque en el checkout sí existía «Confirmar y Enviar por WhatsApp».
- Segunda verificación (mismo día, ~14:19 AST), sin confirmar ningún pedido: el botón se mostró siempre activo — «Pedir Directo por WhatsApp», en verde y habilitado — con 1 producto ($450 CUP), con 3 unidades ($1.350 CUP) y con 2 productos distintos ($2.000 CUP). En el panel, el campo «WhatsApp para Pedidos» de la tienda demo está relleno y no existe interruptor de pedidos por WhatsApp, ni monto mínimo, ni horario configurado que lo condicione.
- Conclusión: el botón funciona y no depende de haber hecho pedidos ni de ninguna condición visible. El «No disponible» fue un estado transitorio sin causa visible en la interfaz.
- Corrección pedida: revisar en el código la lógica que decide el estado/etiqueta del botón del carrito y eliminar cualquier estado transitorio que pueda mostrar «No disponible» mientras cargan los datos de la tienda o del carrito (p. ej. mostrar un estado de carga neutro, o el botón deshabilitado sin ese texto, hasta que el número de WhatsApp esté resuelto). Si el número de WhatsApp de la tienda no está configurado, el texto debe explicarlo («La tienda aún no configuró su WhatsApp») en vez de un «No disponible» a secas. El pedido por WhatsApp es una de las bondades anunciadas de la plataforma y ningún evaluador debe verlo como inexistente por un estado pasajero.

### 2. En la Plaza Central no hay selector específico por municipio
- Lo observado: la Plaza Central (página principal) filtra por zona (Toda Cuba, Occidental, Central, Oriental) y por provincia (las 16), y tiene mapa interactivo y búsqueda por texto que menciona municipios, pero no se vio un selector específico por municipio.
- Corrección pedida: la documentación de la plataforma anuncia encontrar comercios cercanos «por provincia, municipio o mapa interactivo». Añadir el filtro por municipio (dependiente de la provincia elegida) en la Plaza Central, o ajustar la documentación y los textos públicos a lo que realmente se puede filtrar. Preferible añadir el filtro: para el comprador cubano, el municipio es la referencia de cercanía más útil.

### 3. Aviso «⚠️ PLAZO TERMINADO» en la cabecera del panel de administrador
- Lo observado: al entrar al panel de la tienda demo con «Acceso Propietario Demo», arriba se muestra un aviso «⚠️ PLAZO TERMINADO» junto a «1 de 3 tiendas creadas» (texto sobre crear hasta 3 tiendas de prueba). No bloquea el uso del panel, pero es lo primero que ve un dueño de negocio que entra a evaluar la plataforma.
- Corrección pedida: ese aviso no debe mostrarse en modo demostración/evaluación, o debe presentarse con un texto neutro y no alarmante (p. ej. «Modo demostración — 1 de 3 tiendas de prueba creadas») sin la palabra «PLAZO TERMINADO» ni el símbolo de advertencia. La primera impresión del panel forma parte de la prueba de mercado.

---

## Lista de verificación (para comprobar tras los cambios)

- [ ] Carrito con 1 producto: el botón de WhatsApp se mantiene activo («Pedir Directo por WhatsApp») también durante la carga inicial de la página, sin mostrar «No disponible» en ningún estado transitorio.
- [ ] Checkout: se mantienen «Confirmar y Enviar por WhatsApp» y «Confirmar sólo en la Plataforma Web» tal como están.
- [ ] Plaza Central: se puede filtrar por municipio tras elegir provincia (o la documentación ya no promete ese filtro).
- [ ] Panel demo: la cabecera ya no muestra «⚠️ PLAZO TERMINADO» en modo demostración.
- [ ] Sin regresiones: la tienda demo sigue entrando sin login como cliente, el «Acceso Propietario Demo» sigue entrando directo al panel, y /seguir-pedido sigue pidiendo solo número de orden y teléfono.

## Datos de la verificación (15 nov 2026)
- Tienda cliente: https://ais-pre-hpet6spj6ibymy3l66o5fb-447968561671.us-east1.run.app/store/bodega-criolla-vedado-prueba — 9 productos, precios en CUP, carrito y checkout verificados sin confirmar pedidos.
- Plaza Central: https://ais-pre-hpet6spj6ibymy3l66o5fb-447968561671.us-east1.run.app/ — mapa y filtros por zona/provincia verificados.
- Seguir pedido: https://ais-pre-hpet6spj6ibymy3l66o5fb-447968561671.us-east1.run.app/seguir-pedido — formulario de número de orden + teléfono verificado.
- Panel administrador: enlace Dashboard de la tienda demo (manageStoreId=tienda-prueba-bodega-vedado) — acceso demo directo verificado, panel recorrido sin modificar nada.
