# CUBA ORIGEN — paquete Cloudflare (preparación online)

Este ZIP conserva el juego original y añade límites básicos en el Worker para reducir paquetes excesivos, ráfagas de mensajes y escrituras de estado demasiado grandes.

## Estado real del proyecto

**Este paquete es desplegable como prototipo/prueba online, pero NO es todavía una versión pública definitiva.** No se debe anunciar como juego multijugador seguro ni usar con dinero real.

Incluye:
- Cliente 3D original.
- Cloudflare Worker + Durable Object para el mundo compartido.
- WebSocket y presencia básica.
- Guardado inicial de perfiles y estado compartido.
- Límites básicos de tamaño y frecuencia de mensajes añadidos en esta revisión.

Todavía requiere desarrollo antes de abrirlo al público:
- Registro/inicio de sesión con identidad verificada; el `pid` actual se puede falsificar y no equivale a una cuenta.
- Recuperación de contraseña, que además requiere configurar un proveedor de correo y secretos.
- Autorización por usuario y sesiones firmadas en WebSocket.
- Amigos y chat privado persistentes; el chat mundial sigue desactivado.
- Economía autoritativa en servidor. Actualmente el cliente puede cambiar CUP, recompensas y compras; los límites de mensajes no impiden trampas.
- Validación de propiedad y conflictos de construcciones/negocios.
- Sincronización completa de vehículos y progreso.
- Moderación, protección antiabuso avanzada, pruebas de carga y copias de seguridad.

## Despliegue de prueba

Requisitos: ordenador, Node.js LTS y cuenta de Cloudflare.

1. Descomprime el ZIP.
2. Abre una terminal en `cuba-origen-cloudflare`.
3. Ejecuta `npm install`.
4. Ejecuta `npx wrangler login`.
5. Ejecuta `npm run dev` y prueba localmente.
6. Ejecuta `npm run deploy`.
7. Abre la URL `workers.dev` que Wrangler indique.
8. Comprueba `/health` y prueba con dos navegadores.

El proyecto no incluye credenciales ni crea recursos en tu cuenta de Cloudflare automáticamente. No compartas tokens o contraseñas.

## Aviso de lanzamiento

No lo publiques aún como versión definitiva para público abierto. Esta revisión mejora límites técnicos, pero no convierte el identificador local en una cuenta, ni protege la economía del juego. Para el lanzamiento real hacen falta los módulos indicados arriba y pruebas con la infraestructura de producción.
