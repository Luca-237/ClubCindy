// Notificaciones: mandar un mensaje a todos los clientes (o a uno, desde su ficha) e historial de lo enviado.
// Queda en la bandeja de la app de cada cliente y llega como aviso a los celulares que los activaron.
import { useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Confirmar, useCarga, useAccion, numero, fechaHoraCorta } from './comunes.jsx';

const TIPOS = [
  ['general', 'Importante', 'Llega al celular de todos los que activaron los avisos.'],
  ['promociones', 'Promociones', 'Llega al celular solo de quienes eligieron recibir novedades y promociones.'],
  ['sorteos', 'Sorteos', 'Llega al celular solo de quienes eligieron recibir avisos de sorteos.']
];
const NOMBRE_TIPO = Object.fromEntries(TIPOS.map(([k, t]) => [k, t]));

export function Notificaciones({ api }) {
  const { datos: lista, error, recargar } = useCarga(() => api.listarNotificaciones(), []);
  return (
    <div className="ad-dos">
      <section className="ad-col">
        <Cabecera titulo="Notificaciones" detalle="Mandá un mensaje a todos los clientes. Para escribirle a uno solo, buscalo en Clientes." />
        <FormNotificacion api={api} alEnviar={recargar} />
      </section>
      <section className="ad-col">
        <h3 className="ad-sub" style={{ marginTop: 0 }}>Enviadas</h3>
        <Falla texto={error} />
        {!lista ? <Cargando /> : !lista.length ? <Vacio texto="Todavía no se mandó ninguna notificación." /> : (
          <table className="ad-tabla">
            <thead><tr><th>Fecha</th><th>Mensaje</th><th>Para</th><th className="ad-n">Celulares</th></tr></thead>
            <tbody>{lista.map(n => (
              <tr key={n.id}>
                <td className="ad-fecha">{fechaHoraCorta(n.creadoEn)}</td>
                <td><b>{n.titulo}</b><small className="ad-gris ad-msj">{n.cuerpo}</small><small className="ad-gris">{NOMBRE_TIPO[n.tipo] ?? n.tipo} · por {n.adminNombre ?? 'admin'}</small></td>
                <td>{n.clienteId ? (n.clienteNombre ?? 'Cliente') : 'Todos'}</td>
                <td className="ad-n">{numero(n.enviados)}{n.fallidos > 0 && <small className="ad-gris"> ({numero(n.fallidos)} no llegaron)</small>}</td>
              </tr>))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}

/** Formulario de envio. Con `cliente` ({id, nombre}) es para ese cliente solo. */
export function FormNotificacion({ api, cliente = null, alEnviar, alCancelar }) {
  const [tipo, setTipo] = useState('general');
  const [titulo, setTitulo] = useState('');
  const [cuerpo, setCuerpo] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [hecho, setHecho] = useState(null);
  const { ocupado, error, setError, correr } = useAccion();
  const { datos: alcance } = useCarga(() => api.alcanceNotificacion(tipo, cliente?.id), [tipo, cliente?.id]);

  const enviar = async () => {
    const r = await api.enviarNotificacion({ titulo, cuerpo, tipo, ...(cliente ? { clienteId: cliente.id } : {}) });
    setHecho(r); setTitulo(''); setCuerpo('');
    await alEnviar?.(r);
  };
  const alEnviarForm = e => {
    e.preventDefault();
    setHecho(null); setError('');
    if (!titulo.trim() || !cuerpo.trim()) { setError('Escribí el título y el mensaje.'); return; }
    if (cliente) correr(enviar); else setConfirmar(true);
  };

  return (
    <form className="ad-caja ad-form" onSubmit={alEnviarForm}>
      {!cliente && <div>
        <div className="ad-seg" role="group" aria-label="Tipo de notificación">
          {TIPOS.map(([k, t]) => <button key={k} type="button" className={tipo === k ? 'on' : ''} onClick={() => setTipo(k)}>{t}</button>)}
        </div>
        <p className="ad-nota" style={{ margin: '6px 0 0' }}>{TIPOS.find(([k]) => k === tipo)[2]}</p>
      </div>}
      <label><span>Título <small>{titulo.length}/60</small></span><input value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={60} placeholder="Ej. Puntos dobles este sábado" /></label>
      <label><span>Mensaje <small>{cuerpo.length}/240</small></span><textarea value={cuerpo} onChange={e => setCuerpo(e.target.value)} maxLength={240} rows={3} placeholder="Ej. Todas las compras en el local suman el doble." /></label>

      <div className="ad-vista" aria-label="Así se ve en el celular">
        <span className="ad-vista-ic"><Icono n="bell" /></span>
        <div><b>{titulo || 'Título'}</b><p>{cuerpo || 'El mensaje que va a leer el cliente.'}</p><small>Club Cindy · ahora</small></div>
      </div>

      {alcance && <p className="ad-nota" style={{ margin: 0 }}>
        {cliente ? `Queda en la bandeja de ${cliente.nombre} en la app` : `La ${alcance.clientes === 1 ? 've en la app 1 cliente' : `ven en la app ${numero(alcance.clientes)} clientes`}`}
        {alcance.pushDisponible
          ? alcance.celulares ? ` y llega como aviso a ${numero(alcance.celulares)} ${alcance.celulares === 1 ? 'celular' : 'celulares'}.` : '. Ningún celular la va a recibir como aviso (no los activaron).'
          : '. Los avisos al celular todavía no están configurados.'}
      </p>}
      <Falla texto={error} />
      {hecho && <p className="ad-ok" role="status">Enviada{alcance?.pushDisponible ? `: llegó a ${numero(hecho.enviados)} ${hecho.enviados === 1 ? 'celular' : 'celulares'}${hecho.fallidos ? ` (${numero(hecho.fallidos)} no llegaron)` : ''}.` : '.'}</p>}
      <div className="ad-pie">
        {alCancelar && <button type="button" className="ad-btn sec" onClick={alCancelar}>Cerrar</button>}
        <button className="ad-btn" disabled={ocupado}><Icono n="bell" />{cliente ? 'Enviar' : 'Enviar a todos'}</button>
      </div>

      {confirmar && <Confirmar titulo="¿Mandar a todos los clientes?" texto="Enviar" alCerrar={() => setConfirmar(false)} alConfirmar={enviar}>
        <p><b>{titulo}</b></p>
        <p>{cuerpo}</p>
        <p className="ad-nota">Se ve en la app de {alcance?.clientes === 1 ? '1 cliente' : `${numero(alcance?.clientes)} clientes`}{alcance?.pushDisponible ? ` y llega como aviso a ${numero(alcance?.celulares)} celulares` : ''}. Una vez enviada no se puede borrar.</p>
      </Confirmar>}
    </form>
  );
}
