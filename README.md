# Club Cindy (programa de puntos)

Los clientes escanean el QR de ARCA de su factura, suman puntos (1 cada $ 1.000) y los canjean por descuentos en el local.

## Estructura (hexagonal)

```
backend/src/
  dominio/          reglas puras: leer el QR, validar la factura, codigos, sorteo, perfil (sin red ni base)
  aplicacion/       casos de uso y puertos (lo que la app necesita de afuera)
  infraestructura/  adaptadores: supabase, memoria (pruebas), gestion demo/pendiente, reloj y azar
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

## Conectar a Supabase

Copiar `backend/.env.example` a `backend/.env` y pegar la clave `service_role` (Supabase > Project Settings > API Keys). Esa clave es secreta: solo va en el servidor, nunca en el frontend ni en el repositorio.

## Pendiente

- Ingreso real de clientes (Supabase Auth con codigo por SMS o WhatsApp). Hoy hay una identidad de desarrollo que el backend rechaza en produccion.
- Adaptador del sistema de gestion (Manager / Odoo) para confirmar que la factura existe. Hasta tenerlo, en produccion las facturas se rechazan.
- Pantalla de caja para validar los codigos (la API ya existe: `/api/caja/codigos/:codigo`).
