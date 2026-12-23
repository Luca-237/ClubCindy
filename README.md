# Club Cindy (programa de puntos)

Los clientes escanean el QR de ARCA de su factura, suman puntos (el 1 % de la compra: 1 punto cada $ 100, redondeando para abajo) y los canjean por descuentos en el local.

## Estructura (hexagonal)

```
backend/src/
  dominio/          reglas puras: leer el QR, validar la factura, codigos, sorteo, perfil (sin red ni base)
  aplicacion/       casos de uso y puertos (lo que la app necesita de afuera)
  infraestructura/  adaptadores: supabase, memoria (pruebas), gestion demo/qr/pendiente, reloj y azar
  http/             API Express (adaptador de entrada)
  contenedor.js     une todo segun la configuracion
frontend/src/
  nucleo/           puerto del club, formatos, iconos (sin React ni red)
  adaptadores/      API HTTP, identidad de desarrollo, lector de QR con camara
  componentes/ pantallas/   interfaz (React), tomada del prototipo
supabase/migrations/  tablas y funciones (ya corridas en el proyecto axsywgcwnkszfvkgntyx)
prototipo/            maqueta navegable original
```

Si falla algo de afuera (Supabase, el sistema de gestion), la API responde 503 con un id de error y no se pierden puntos: las operaciones de saldo son atomicas en la base.

## Correr en la PC

Backend (puerto 3015). Sin `.env` usa datos en memoria y facturas de ejemplo:

```
cd backend
npm install
npm run dev
```

Frontend (puerto 5195, manda `/api` al backend):

```
cd frontend
npm install
npm run dev
```

Pruebas del backend: `cd backend && npm test`.

Para probar a mano (con `MODO_GESTION=demo`):
- `npm run qr-ejemplo` imprime los QR de las facturas de ejemplo, para pegarlos en el escaner (abajo, "Pegar el texto de un QR").
- `npm run caja -- CODIGO` consulta un codigo de canje como lo haria la caja, y `npm run caja -- CODIGO aplicar` lo marca como usado. Lee `CAJA_TOKEN` del `.env`.

## Conectar a Supabase

Copiar `backend/.env.example` a `backend/.env` y pegar la clave `service_role` (Supabase > Project Settings > API Keys). Esa clave es secreta: solo va en el servidor, nunca en el frontend ni en el repositorio. Las migraciones de `supabase/migrations/` ya estan corridas (001 y 002).

## Ingreso de clientes

El cliente se suma con nombre, DNI, celular y una contraseña (sin reglas de formato: solo no puede estar vacia, hasta 200 caracteres) y despues ingresa con DNI y contraseña. El DNI (7 u 8 numeros, unico) identifica al cliente y no se cambia desde el perfil; el celular sigue siendo obligatorio y unico, como contacto para los avisos. La contraseña se guarda solo como hash scrypt. El backend firma la sesion con `SESION_SECRETO` (en produccion es obligatorio, 32+ caracteres) y dura `SESION_DIAS` (30 por defecto). Tras 5 intentos fallidos con el mismo DNI, o 30 desde la misma IP, el ingreso se frena 15 minutos.

## Pantallas

Se puede instalar en el celular como app (manifiesto `frontend/public/manifest.webmanifest`, iconos en `frontend/public/iconos/` y service worker `frontend/public/sw.js`). El service worker solo guarda la pagina y los archivos del sitio para abrir sin señal; la API nunca pasa por el, asi que puntos y codigos siempre son en vivo. Cuando se entra desde el navegador del celular aparece una sugerencia para instalarla (`Instalar.jsx`): en Android un boton que abre el instalador; en iPhone, como agregarla con Compartir y Agregar a inicio. Si el cliente la cierra, no vuelve a aparecer por 3 dias; en la app ya instalada y en la computadora no se muestra.

La app se adapta al ancho: en el celular es como el prototipo; desde 768 px la barra de navegacion flota abajo al centro y las hojas pasan a ser ventanas; desde 1000 px (computadora) no hay arrastre: todo es una sola pagina con scroll vertical (inicio en dos columnas, las novedades en grilla y los premios debajo) y la barra lleva a cada seccion (referencia: la web de We! Soft). La pieza `Largo` (computadora) y `Carril` (celular y tableta) tienen la misma interfaz, asi que las pantallas no cambian.

## Panel de administracion (/admin)

En `https://clubcindy.bagsstore.com.ar/admin`, pensado para computadora y sin enlace desde la app de clientes. Se descarga aparte (`frontend/src/admin/`), asi que los clientes no lo cargan. Secciones:

- **Clientes:** busqueda por nombre, DNI, celular o email (sin importar tildes); ficha con datos, actividad y codigos; dar o quitar puntos con un motivo (el cliente lo ve en su actividad); contraseña temporal para quien se la olvido (se muestra una sola vez).
- **Codigos de canje:** verificar un codigo, marcarlo usado y ver la lista por estado.
- **Premios:** alta, edicion de puntos y descripcion, orden, pausar o activar.
- **Sorteos:** programar dia, hora y premio. La app muestra siempre el proximo programado. Llegada la fecha, "Sortear" elige al azar uno de los numeros vendidos y guarda numero, ganador y quien sorteo. Cancelar devuelve los puntos de los numeros vendidos. La fecha no se cambia si ya hay numeros.
- **Reglas:** pesos por punto, facturas por dia, desde que fecha valen, plazo para escanear, puntos de venta, costo del numero de sorteo y vigencia del codigo.
- **Administradores:** cada persona con su usuario; los nuevos reciben una contraseña temporal que tienen que cambiar al entrar. Se pueden desactivar.
- **Historial:** todo lo que hizo cada administrador (tabla `acciones_admin`).

La sesion del panel usa otra firma que la de los clientes (un token de cliente no sirve en el panel), dura 12 horas y vive en `sessionStorage` (se cierra al cerrar la pestaña). El ingreso tiene el mismo freno de intentos: 5 por usuario y 30 por IP en 15 minutos.

El primer administrador se crea desde la terminal: `npm --prefix backend run crear-admin` pide usuario, nombre y contraseña (no se ve al escribirla) y guarda solo el hash en Supabase. Necesita la CLI con sesion iniciada. En la PC, con datos en memoria, hay un administrador de prueba `admin` con la clave de `ADMIN_LOCAL_CLAVE` (ver `backend/.env.example`).

## Pendiente

- Recuperar la contraseña olvidada por el propio cliente (codigo por WhatsApp o SMS). Mientras tanto, un administrador le genera una contraseña temporal desde el panel.
- Adaptador del sistema de gestion (Manager / Odoo) para confirmar que la factura existe. Hasta tenerlo, en produccion las facturas se rechazan.
- Pantalla de caja para validar los codigos (la API ya existe: `/api/caja/codigos/:codigo`). Por ahora se hace desde el panel, en Codigos de canje.
- Avisarle al ganador de un sorteo (hoy se lo busca en Clientes y se le escribe).
