// Sirve el manejador web (Request -> Response) con el servidor HTTP de Node.
import http from 'node:http';
import { Buffer } from 'node:buffer';

const LIMITE = 64 * 1024;

/** IP del cliente: la del socket, o la que manda nginx si el pedido viene de la misma maquina. */
function ipDe(req) {
  const directa = req.socket.remoteAddress ?? '';
  const local = directa === '127.0.0.1' || directa === '::1' || directa === '::ffff:127.0.0.1';
  const reenviada = String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim();
  return local && reenviada ? reenviada : directa;
}

export function crearServidorNode(manejar, { registro = console } = {}) {
  return http.createServer(async (req, res) => {
    try {
      const partes = []; let total = 0;
      for await (const c of req) {
        total += c.length;
        if (total > LIMITE) { res.writeHead(413).end(); return; }
        partes.push(c);
      }
      const encabezados = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) encabezados.set(k, Array.isArray(v) ? v.join(', ') : v);
      const pedido = new Request(`http://${req.headers.host || 'localhost'}${req.url}`, {
        method: req.method, headers: encabezados,
        body: req.method === 'GET' || req.method === 'HEAD' || !total ? undefined : Buffer.concat(partes)
      });
      const r = await manejar(pedido, { ip: ipDe(req) });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      registro.error('Servidor HTTP:', e);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end('{"error":{"codigo":"ERROR_INTERNO","mensaje":"Algo salió mal. Probá de nuevo."}}');
    }
  });
}
