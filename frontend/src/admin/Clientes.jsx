// Clientes: busqueda, ficha con movimientos y codigos, dar o quitar puntos y contraseña temporal.
import { useEffect, useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Estado, ClaveUnaVez, Confirmar, Dialogo, useCarga, useAccion, numero, fechaHoraCorta } from './comunes.jsx';
import { FormNotificacion } from './Notificaciones.jsx';

const AVISOS = { puntos: 'Puntos', codigos: 'Códigos', sorteos: 'Sorteos', promociones: 'Promociones' };

export function Clientes({ api }) {
  const [texto, setTexto] = useState('');
  const [buscado, setBuscado] = useState('');
  const [elegido, setElegido] = useState(null);
  // busca mientras se escribe, con una pausa corta
  useEffect(() => { const t = setTimeout(() => setBuscado(texto.trim()), 300); return () => clearTimeout(t); }, [texto]);
  const { datos: lista, error, recargar } = useCarga(() => api.buscarClientes(buscado), [buscado]);

  return (
    <div className="ad-dos">
      <section className="ad-col">
        <Cabecera titulo="Clientes" detalle="Buscá por nombre, DNI, celular o email." />
        <label className="ad-buscar"><Icono n="search" /><input type="search" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej. Carla o 30111222" aria-label="Buscar clientes" autoFocus /></label>
        <Falla texto={error} />
        {!lista ? <Cargando /> : !lista.length ? <Vacio texto={buscado ? 'No hay clientes con esa búsqueda.' : 'Todavía no hay clientes.'} /> : (
          <table className="ad-tabla ad-clic">
            <thead><tr><th>Nombre</th><th>DNI</th><th>Celular</th><th className="ad-n">Puntos</th></tr></thead>
            <tbody>{lista.map(c => (
              <tr key={c.id} className={elegido === c.id ? 'sel' : ''} onClick={() => setElegido(c.id)} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') setElegido(c.id); }}>
                <td>{[c.nombre, c.apellido].filter(Boolean).join(' ')}</td><td>{c.dni}</td><td>{c.celular}</td><td className="ad-n">{numero(c.saldo)}</td>
              </tr>))}</tbody>
          </table>
        )}
        {lista?.length === 50 && <p className="ad-nota">Se muestran los primeros 50. Afiná la búsqueda para ver otros.</p>}
      </section>
      <section className="ad-col ad-ficha">
        {elegido ? <Ficha key={elegido} api={api} id={elegido} alCambiar={recargar} /> : <Vacio texto="Elegí un cliente para ver su ficha." />}
      </section>
    </div>
  );
}

function Ficha({ api, id, alCambiar }) {
  const { datos, error, recargar } = useCarga(() => api.detalleCliente(id), [id]);
  const [puntos, setPuntos] = useState('');
  const [motivo, setMotivo] = useState('');
  const [signo, setSigno] = useState(1);
  const [confirmarClave, setConfirmarClave] = useState(false);
  const [clave, setClave] = useState(null);
  const [notificar, setNotificar] = useState(false);
  const aj = useAccion();

  if (error) return <Falla texto={error} />;
  if (!datos) return <Cargando />;
  const { cliente: c, movimientos, codigos, celulares } = datos;
  const nombre = [c.nombre, c.apellido].filter(Boolean).join(' ');

  const ajustar = e => {
    e.preventDefault();
    aj.correr(async () => {
      const n = Math.abs(parseInt(puntos, 10));
      if (!n) throw new Error('Poné una cantidad de puntos.');
      await api.ajustarPuntos(c.id, signo * n, motivo);
      setPuntos(''); setMotivo('');
      await recargar(); alCambiar();
    });
  };

  return <>
    <div className="ad-ficha-cab">
      <div className="ad-av">{(c.nombre[0] || '?').toUpperCase()}</div>
      <div><h2>{nombre}</h2><p>En el club desde el {fechaHoraCorta(c.aceptaTerminosEn).slice(0, 10)}</p></div>
      <div className="ad-saldo"><b>{numero(c.saldo)}</b><span>puntos</span></div>
    </div>
    <dl className="ad-datos">
      <div><dt>DNI</dt><dd>{c.dni}</dd></div>
      <div><dt>Celular</dt><dd>{c.celular}</dd></div>
      <div><dt>Email</dt><dd>{c.email || 'Sin email'}</dd></div>
      <div><dt>Nacimiento</dt><dd>{c.nacimiento ? c.nacimiento.split('-').reverse().join('/') : 'Sin cargar'}</dd></div>
      <div><dt>Avisos al celular</dt><dd>{celulares ? `Activos en ${celulares} ${celulares === 1 ? 'celular' : 'celulares'}` : 'No los activó'}</dd></div>
      <div><dt>Avisos elegidos</dt><dd>{Object.entries(c.avisos ?? {}).filter(([, v]) => v).map(([k]) => AVISOS[k] ?? k).join(', ') || 'Ninguno'}</dd></div>
    </dl>

    <form className="ad-caja" onSubmit={ajustar}>
      <h3>Dar o quitar puntos</h3>
      <div className="ad-fila">
        <div className="ad-seg" role="group" aria-label="Dar o quitar">
          <button type="button" className={signo === 1 ? 'on' : ''} onClick={() => setSigno(1)}>Dar</button>
          <button type="button" className={signo === -1 ? 'on' : ''} onClick={() => setSigno(-1)}>Quitar</button>
        </div>
        <input type="number" min="1" step="1" inputMode="numeric" value={puntos} onChange={e => setPuntos(e.target.value)} placeholder="Puntos" aria-label="Puntos" className="ad-corto" />
        <input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={140} placeholder="Motivo (lo ve el cliente)" aria-label="Motivo" />
        <button className="ad-btn" disabled={aj.ocupado}>{signo === 1 ? 'Dar' : 'Quitar'}</button>
      </div>
      <Falla texto={aj.error} />
    </form>

    <div className="ad-caja">
      <h3>Contraseña</h3>
      <p className="ad-nota">Si el cliente se olvidó la contraseña, generá una temporal y pasásela. La actual deja de funcionar.</p>
      <button type="button" className="ad-btn sec" onClick={() => setConfirmarClave(true)}><Icono n="key" />Generar contraseña temporal</button>
    </div>

    <div className="ad-caja">
      <h3>Notificación</h3>
      <p className="ad-nota">Un mensaje solo para {c.nombre}: lo ve en la app{celulares ? ' y le llega como aviso al celular' : ''}.</p>
      <button type="button" className="ad-btn sec" onClick={() => setNotificar(true)}><Icono n="bell" />Mandar notificación</button>
    </div>

    <h3 className="ad-sub">Actividad</h3>
    {!movimientos.length ? <Vacio texto="Sin movimientos." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Fecha</th><th>Detalle</th><th className="ad-n">Puntos</th></tr></thead>
        <tbody>{movimientos.map(m => <tr key={m.id}><td className="ad-fecha">{fechaHoraCorta(m.creadoEn)}</td><td>{m.detalle}</td><td className={'ad-n ' + (m.puntos < 0 ? 'neg' : 'pos')}>{m.puntos > 0 ? '+' : ''}{numero(m.puntos)}</td></tr>)}</tbody>
      </table>
    )}
    <h3 className="ad-sub">Códigos de canje</h3>
    {!codigos.length ? <Vacio texto="No canjeó premios." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Código</th><th>Premio</th><th>Creado</th><th>Estado</th></tr></thead>
        <tbody>{codigos.map(o => <tr key={o.codigo}><td><code>{o.codigo}</code></td><td>{o.premioNombre}</td><td className="ad-fecha">{fechaHoraCorta(o.creadoEn)}</td><td><Estado valor={o.estado} /></td></tr>)}</tbody>
      </table>
    )}

    {confirmarClave && <Confirmar titulo="¿Generar contraseña temporal?" texto="Generar" alCerrar={() => setConfirmarClave(false)}
      alConfirmar={async () => { const r = await api.claveTemporalCliente(c.id); setClave(r.clave); }}>
      <p>La contraseña actual de <b>{nombre}</b> deja de funcionar y se le crea una nueva que vas a ver una sola vez.</p>
    </Confirmar>}
    {notificar && <Dialogo titulo={'Notificación para ' + nombre} alCerrar={() => setNotificar(false)} ancho={520}>
      <FormNotificacion api={api} cliente={{ id: c.id, nombre: c.nombre }} alCancelar={() => setNotificar(false)} />
    </Dialogo>}
    {clave && <ClaveUnaVez clave={clave} para={nombre} alCerrar={() => setClave(null)} />}
  </>;
}
