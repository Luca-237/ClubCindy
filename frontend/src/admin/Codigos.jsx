// Codigos de canje: verificar uno, marcarlo usado y ver la lista por estado.
import { useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Estado, Confirmar, useCarga, useAccion, numero, fechaHoraCorta } from './comunes.jsx';

const FILTROS = [['', 'Todos'], ['pendiente', 'Pendientes'], ['usado', 'Usados'], ['vencido', 'Vencidos']];

export function Codigos({ api }) {
  const [estado, setEstado] = useState('pendiente');
  const { datos: lista, error, recargar } = useCarga(() => api.listarCodigos(estado, ''), [estado]);
  const [codigo, setCodigo] = useState('');
  const [encontrado, setEncontrado] = useState(null);
  const [aplicar, setAplicar] = useState(null);
  const ver = useAccion();

  const verificar = e => {
    e.preventDefault();
    setEncontrado(null);
    ver.correr(async () => setEncontrado(await api.consultarCodigo(codigo)));
  };

  return <>
    <Cabecera titulo="Códigos de canje" detalle="Cada código vale una vez. Vence a los minutos que digan las reglas y, si no se usa, los puntos vuelven al cliente." />
    <form className="ad-caja" onSubmit={verificar}>
      <h3>Verificar un código</h3>
      <div className="ad-fila">
        <input value={codigo} onChange={e => setCodigo(e.target.value.toUpperCase())} maxLength={8} placeholder="Ej. K7PQ2M" aria-label="Código" className="ad-codigo" />
        <button className="ad-btn" disabled={ver.ocupado || !codigo.trim()}><Icono n="search" />Verificar</button>
      </div>
      <Falla texto={ver.error} />
      {encontrado && <div className={'ad-resultado ' + encontrado.estado}>
        <div><code>{encontrado.codigo}</code> <Estado valor={encontrado.estado} /></div>
        <p><b>{encontrado.premioNombre}</b>{encontrado.premioDescripcion ? ` (${encontrado.premioDescripcion})` : ''} para <b>{encontrado.clienteNombre ?? 'cliente dado de baja'}</b>, {numero(encontrado.puntos)} puntos.</p>
        <p className="ad-nota">
          Creado el {fechaHoraCorta(encontrado.creadoEn)}.{' '}
          {encontrado.estado === 'pendiente' && `Vence el ${fechaHoraCorta(encontrado.venceEn)}.`}
          {encontrado.estado === 'usado' && `Usado el ${fechaHoraCorta(encontrado.usadoEn)}.`}
          {encontrado.estado === 'vencido' && 'Venció y los puntos volvieron al cliente.'}
        </p>
        {encontrado.estado === 'pendiente' && <button type="button" className="ad-btn" onClick={() => setAplicar(encontrado)}><Icono n="check" />Marcar como usado</button>}
      </div>}
    </form>

    <div className="ad-filtros" role="tablist">
      {FILTROS.map(([v, t]) => <button key={v} type="button" role="tab" aria-selected={estado === v} className={estado === v ? 'on' : ''} onClick={() => setEstado(v)}>{t}</button>)}
      <button type="button" className="ad-ico" onClick={recargar} aria-label="Actualizar"><Icono n="undo" /></button>
    </div>
    <Falla texto={error} />
    {!lista ? <Cargando /> : !lista.length ? <Vacio texto="No hay códigos en esta lista." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Código</th><th>Premio</th><th>Cliente</th><th>Creado</th><th>Vence / usado</th><th>Estado</th><th /></tr></thead>
        <tbody>{lista.map(o => (
          <tr key={o.codigo}>
            <td><code>{o.codigo}</code></td><td>{o.premioNombre}</td>
            <td>{o.clienteNombre ?? 'Dado de baja'}{o.clienteDni && <small className="ad-gris"> DNI {o.clienteDni}</small>}</td>
            <td className="ad-fecha">{fechaHoraCorta(o.creadoEn)}</td>
            <td className="ad-fecha">{fechaHoraCorta(o.estado === 'usado' ? o.usadoEn : o.venceEn)}</td>
            <td><Estado valor={o.estado} /></td>
            <td>{o.estado === 'pendiente' && <button type="button" className="ad-btn chico" onClick={() => setAplicar(o)}>Marcar usado</button>}</td>
          </tr>))}</tbody>
      </table>
    )}

    {aplicar && <Confirmar titulo="¿Marcar el código como usado?" texto="Marcar usado" alCerrar={() => setAplicar(null)}
      alConfirmar={async () => {
        const r = await api.aplicarCodigo(aplicar.codigo);
        if (encontrado?.codigo === r.codigo) setEncontrado(r);
        await recargar();
      }}>
      <p><code>{aplicar.codigo}</code>: {aplicar.premioNombre}. Hacelo cuando se aplicó el descuento en la venta. No se puede deshacer.</p>
    </Confirmar>}
  </>;
}
