// Sorteos: programar (fecha, hora y premio), editar, cancelar (devuelve los puntos) y sortear al azar.
import { useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Estado, Dialogo, Confirmar, useCarga, useAccion, numero, fechaHoraCorta, aInputFechaHora } from './comunes.jsx';

export function Sorteos({ api, costoNumero }) {
  const { datos: lista, error, recargar } = useCarga(() => api.listarSorteos(), []);
  const [editar, setEditar] = useState(null);
  const [cancelar, setCancelar] = useState(null);
  const [sortear, setSortear] = useState(null);
  const [ganador, setGanador] = useState(null);
  const ahora = Date.now();

  return <>
    <Cabecera titulo="Sorteos" detalle={`Los clientes compran números${costoNumero ? ` a ${numero(costoNumero)} puntos cada uno` : ''} para el próximo sorteo programado. Llegada la fecha, el panel elige un número vendido al azar.`}>
      <button type="button" className="ad-btn" onClick={() => setEditar({})}><Icono n="plus" />Programar sorteo</button>
    </Cabecera>
    <Falla texto={error} />
    {!lista ? <Cargando /> : !lista.length ? <Vacio texto="No hay sorteos. Programá el primero." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Fecha</th><th>Premio</th><th className="ad-n">Números vendidos</th><th>Estado</th><th>Resultado</th><th /></tr></thead>
        <tbody>{lista.map(s => {
          const llego = new Date(s.fecha).getTime() <= ahora;
          return (
            <tr key={s.id}>
              <td className="ad-fecha">{fechaHoraCorta(s.fecha)}</td>
              <td><b>{s.premio}</b>{s.descripcion && <small className="ad-gris"> {s.descripcion}</small>}</td>
              <td className="ad-n">{numero(s.numerosVendidos)}</td>
              <td><Estado valor={s.estado} /></td>
              <td>{s.estado === 'sorteado' ? (s.numeroGanador
                ? <>N° <b>{s.numeroGanador}</b>: {s.ganadorNombre ?? 'cliente dado de baja'}<small className="ad-gris"> por {s.sorteadoPor ?? 'admin'} el {fechaHoraCorta(s.sorteadoEn)}</small></>
                : 'Sin números vendidos') : s.estado === 'programado' && llego ? 'Listo para sortear' : ''}</td>
              <td className="ad-acciones">{s.estado === 'programado' && <>
                {llego
                  ? <button type="button" className="ad-btn chico" onClick={() => setSortear(s)}><Icono n="trophy" />Sortear</button>
                  : <button type="button" className="ad-btn chico sec" onClick={() => setEditar(s)}>Editar</button>}
                <button type="button" className="ad-btn chico sec" onClick={() => setCancelar(s)}>Cancelar</button>
              </>}</td>
            </tr>);
        })}</tbody>
      </table>
    )}

    {editar && <FormSorteo api={api} sorteo={editar} alCerrar={() => setEditar(null)} alGuardar={async () => { setEditar(null); await recargar(); }} />}
    {cancelar && <Confirmar titulo="¿Cancelar el sorteo?" texto="Cancelar sorteo" peligro alCerrar={() => setCancelar(null)}
      alConfirmar={async () => { await api.cancelarSorteo(cancelar.id); await recargar(); }}>
      <p>Sorteo del {fechaHoraCorta(cancelar.fecha)} ({cancelar.premio}).</p>
      <p>{cancelar.numerosVendidos ? `Se devuelven los puntos de los ${numero(cancelar.numerosVendidos)} números vendidos a cada cliente.` : 'No tiene números vendidos.'} No se puede deshacer.</p>
    </Confirmar>}
    {sortear && <Confirmar titulo="¿Sortear ahora?" texto="Sortear" alCerrar={() => setSortear(null)}
      alConfirmar={async () => { const r = await api.sortear(sortear.id); setGanador(r); await recargar(); }}>
      <p>Se elige al azar uno de los {numero(sortear.numerosVendidos)} números vendidos para <b>{sortear.premio}</b>. Queda registrado quién sorteó y el resultado no se puede cambiar.</p>
    </Confirmar>}
    {ganador && <Dialogo titulo="Resultado del sorteo" alCerrar={() => setGanador(null)}>
      {ganador.numeroGanador ? <>
        <div className="ad-ganador"><small>Número ganador</small><b>N° {ganador.numeroGanador}</b><span>{ganador.ganadorNombre}</span></div>
        <p className="ad-nota">Buscá al cliente en Clientes para ver su celular y avisarle.</p>
      </> : <p>No había números vendidos: el sorteo queda cerrado sin ganador.</p>}
      <div className="ad-pie"><button type="button" className="ad-btn" onClick={() => setGanador(null)}>Listo</button></div>
    </Dialogo>}
  </>;
}

function FormSorteo({ api, sorteo, alCerrar, alGuardar }) {
  const nuevo = !sorteo.id;
  const [d, setD] = useState({
    fecha: sorteo.fecha ? aInputFechaHora(sorteo.fecha) : '',
    premio: sorteo.premio ?? '', descripcion: sorteo.descripcion ?? ''
  });
  const { ocupado, error, correr } = useAccion();
  const campo = k => ({ value: d[k], onChange: e => setD({ ...d, [k]: e.target.value }) });
  const conNumeros = !nuevo && sorteo.numerosVendidos > 0;
  const guardar = e => {
    e.preventDefault();
    correr(async () => {
      if (!d.fecha) throw new Error('Elegí el día y la hora.');
      const datos = { premio: d.premio, descripcion: d.descripcion };
      const fecha = new Date(d.fecha).toISOString();
      if (nuevo || (!conNumeros && fecha !== new Date(sorteo.fecha).toISOString())) datos.fecha = fecha;
      if (nuevo) await api.crearSorteo(datos); else await api.actualizarSorteo(sorteo.id, datos);
      await alGuardar();
    });
  };
  return (
    <Dialogo titulo={nuevo ? 'Programar sorteo' : 'Editar sorteo'} alCerrar={alCerrar}>
      <form onSubmit={guardar} className="ad-form">
        <label>Día y hora<input {...campo('fecha')} type="datetime-local" required disabled={conNumeros} /></label>
        {conNumeros && <p className="ad-nota">Ya hay números vendidos: la fecha no se puede cambiar.</p>}
        <label>Premio<input {...campo('premio')} maxLength={80} required placeholder="Ej. Valija de cabina Travel Blue" /></label>
        <label>Descripción (opcional)<input {...campo('descripcion')} maxLength={200} placeholder="Ej. Color a elección, se retira en el local" /></label>
        <p className="ad-nota">La app muestra siempre el próximo sorteo programado, con su premio y la cuenta regresiva.</p>
        <Falla texto={error} />
        <div className="ad-pie"><button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button><button className="ad-btn" disabled={ocupado}>Guardar</button></div>
      </form>
    </Dialogo>
  );
}
