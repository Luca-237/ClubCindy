// Reglas del club: cuantos puntos da cada compra, que facturas valen y lo que cuesta cada cosa.
import { useEffect, useState } from 'react';
import { Cabecera, Falla, Cargando, useAccion, numero } from './comunes.jsx';
import { pesos } from '../nucleo/formato.js';

const aFormulario = r => ({
  pesosPorPunto: String(r.pesosPorPunto), puntosPorNumeroSorteo: String(r.puntosPorNumeroSorteo),
  facturasPorDia: String(r.facturasPorDia), diasCodigo: String(r.diasCodigo),
  puntosBienvenida: String(r.puntosBienvenida), puntosCumpleanos: String(r.puntosCumpleanos), puntosEncuesta: String(r.puntosEncuesta),
  diasInactivo: String(r.diasInactivo), multiplicadorInactivo: String(r.multiplicadorInactivo).replace('.', ','), diasBono: String(r.diasBono),
  diasParaEscanear: r.diasParaEscanear ? String(r.diasParaEscanear) : '', fechaDesde: r.fechaDesde ?? '',
  puntosDeVenta: (r.puntosDeVenta ?? []).join(', ')
});

export function Reglas({ api, alCambiar }) {
  const [reglas, setReglas] = useState(null);
  const [d, setD] = useState(null);
  const [guardado, setGuardado] = useState(false);
  const carga = useAccion();
  const acc = useAccion();
  useEffect(() => { carga.correr(async () => { const r = await api.obtenerReglas(); setReglas(r); setD(aFormulario(r)); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (carga.error) return <Falla texto={carga.error} />;
  if (!d) return <Cargando />;
  const campo = k => ({ value: d[k], onChange: e => { setGuardado(false); setD({ ...d, [k]: e.target.value }); } });
  const cambios = Object.fromEntries(Object.entries(d).filter(([k, v]) => v !== aFormulario(reglas)[k]));
  const hay = Object.keys(cambios).length > 0;
  const ejemplo = Math.floor(50000 / (Number(d.pesosPorPunto) || 1));

  const guardar = e => {
    e.preventDefault();
    acc.correr(async () => {
      const r = await api.actualizarReglas(cambios);
      setReglas(r); setD(aFormulario(r)); setGuardado(true); alCambiar?.(r);
    });
  };

  return <>
    <Cabecera titulo="Reglas" detalle="Los cambios valen desde que se guardan, para las facturas y canjes que vengan." />
    <form className="ad-reglas" onSubmit={guardar}>
      <fieldset className="ad-caja">
        <legend>Puntos por compra</legend>
        <label>Pesos de compra por cada punto
          <input {...campo('pesosPorPunto')} type="number" min="1" step="1" required />
          <small>Una compra de {pesos(50000)} suma {numero(ejemplo)} puntos (se redondea para abajo).</small>
        </label>
        <label>Facturas por cliente por día
          <input {...campo('facturasPorDia')} type="number" min="1" max="100" step="1" required />
          <small>Freno contra abusos.</small>
        </label>
      </fieldset>
      <fieldset className="ad-caja">
        <legend>Qué facturas valen</legend>
        <label>Desde la fecha
          <input {...campo('fechaDesde')} type="date" />
          <small>{d.fechaDesde ? 'Las facturas anteriores no suman.' : 'Vacío: suman todas, sin importar la fecha.'}</small>
        </label>
        <label>Plazo para escanear (días)
          <input {...campo('diasParaEscanear')} type="number" min="1" step="1" placeholder="Sin plazo" />
          <small>{d.diasParaEscanear ? `Hasta ${d.diasParaEscanear} días después de la compra.` : 'Vacío: sin límite de tiempo.'}</small>
        </label>
        <label>Puntos de venta
          <input {...campo('puntosDeVenta')} placeholder="Todos" />
          <small>{d.puntosDeVenta.trim() ? 'Solo esos números, separados por comas (ej. 113, 200).' : 'Vacío: valen todos los puntos de venta.'}</small>
        </label>
        <p className="ad-nota">Siempre se exige que la factura sea de Cindy (CUIT {reglas.cuitEmisor}).</p>
      </fieldset>
      <fieldset className="ad-caja">
        <legend>Canjes y sorteos</legend>
        <label>Puntos por número de sorteo
          <input {...campo('puntosPorNumeroSorteo')} type="number" min="1" step="1" required />
        </label>
        <label>Vigencia del código de canje (días)
          <input {...campo('diasCodigo')} type="number" min="1" max="365" step="1" required />
          <small>Una semana antes de vencer se le recuerda al cliente. Si no lo usa, vence y los puntos vuelven.</small>
        </label>
        <p className="ad-nota">Los puntos de cada premio se cambian en Premios.</p>
      </fieldset>
      <fieldset className="ad-caja">
        <legend>Regalos</legend>
        <label>Puntos de bienvenida
          <input {...campo('puntosBienvenida')} type="number" min="0" step="1" required />
          <small>{Number(d.puntosBienvenida) > 0 ? `Equivalen a una compra de ${pesos(Number(d.puntosBienvenida) * (Number(d.pesosPorPunto) || 0))}. Se dan una sola vez, al sumarse.` : 'En 0 no se regala nada.'}</small>
        </label>
        <label>Puntos de cumpleaños
          <input {...campo('puntosCumpleanos')} type="number" min="0" step="1" required />
          <small>El día del cumpleaños, una vez por año. Solo si cargó la fecha al menos 30 días antes.</small>
        </label>
        <label>Puntos por responder la encuesta
          <input {...campo('puntosEncuesta')} type="number" min="0" step="1" required />
          <small>La encuesta aparece después de la primera compra. Las preguntas se editan en Encuesta.</small>
        </label>
      </fieldset>
      <fieldset className="ad-caja">
        <legend>Clientes que dejan de venir</legend>
        <label>Días sin comprar
          <input {...campo('diasInactivo')} type="number" min="1" max="3650" step="1" required />
          <small>Pasado ese tiempo se le ofrece multiplicar los puntos de su próxima compra.</small>
        </label>
        <label>Multiplicador
          <input {...campo('multiplicadorInactivo')} inputMode="decimal" required />
          <small>Ej. 2 duplica los puntos; 1,5 suma la mitad más. En 1 no se ofrece.</small>
        </label>
        <label>Días para usarlo
          <input {...campo('diasBono')} type="number" min="1" max="365" step="1" required />
        </label>
      </fieldset>
      <Falla texto={acc.error} />
      <div className="ad-pie izq">
        <button className="ad-btn" disabled={!hay || acc.ocupado}>Guardar cambios</button>
        {hay && <button type="button" className="ad-btn sec" onClick={() => setD(aFormulario(reglas))}>Descartar</button>}
        {guardado && !hay && <span className="ad-ok">Guardado.</span>}
      </div>
    </form>
  </>;
}
