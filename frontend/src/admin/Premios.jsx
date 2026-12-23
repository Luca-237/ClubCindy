// Premios del catalogo: puntos que cuesta cada uno, alta, edicion y activar o pausar.
import { useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Estado, Dialogo, useCarga, useAccion, numero } from './comunes.jsx';

export function Premios({ api }) {
  const { datos: lista, error, recargar } = useCarga(() => api.listarPremios(), []);
  const [editar, setEditar] = useState(null); // premio, o {} para uno nuevo
  const acc = useAccion();

  const alternar = p => acc.correr(async () => { await api.actualizarPremio(p.id, { activo: !p.activo }); await recargar(); });

  return <>
    <Cabecera titulo="Premios" detalle="Lo que los clientes pueden canjear con sus puntos. Los pausados no se muestran en la app.">
      <button type="button" className="ad-btn" onClick={() => setEditar({})}><Icono n="plus" />Nuevo premio</button>
    </Cabecera>
    <Falla texto={error || acc.error} />
    {!lista ? <Cargando /> : !lista.length ? <Vacio texto="Todavía no hay premios." /> : (
      <table className="ad-tabla">
        <thead><tr><th className="ad-n">Orden</th><th>Premio</th><th>Marca</th><th>Descripción</th><th className="ad-n">Puntos</th><th>Estado</th><th /></tr></thead>
        <tbody>{lista.map(p => (
          <tr key={p.id} className={p.activo ? '' : 'apagado'}>
            <td className="ad-n">{p.orden}</td><td><span className="ad-con-foto">{p.imagen && <img src={p.imagen} alt="" referrerPolicy="no-referrer" />}<b>{p.nombre}</b></span></td><td>{p.marca || <span className="ad-gris">Del club</span>}</td><td>{p.descripcion}</td><td className="ad-n">{numero(p.puntos)}</td>
            <td><Estado valor={p.activo ? 'activo' : 'inactivo'} /></td>
            <td className="ad-acciones">
              <button type="button" className="ad-btn chico sec" onClick={() => setEditar(p)}>Editar</button>
              <button type="button" className="ad-btn chico sec" disabled={acc.ocupado} onClick={() => alternar(p)}>{p.activo ? 'Pausar' : 'Activar'}</button>
            </td>
          </tr>))}</tbody>
      </table>
    )}
    {editar && <FormPremio api={api} premio={editar} alCerrar={() => setEditar(null)} alGuardar={async () => { setEditar(null); await recargar(); }} />}
  </>;
}

function FormPremio({ api, premio, alCerrar, alGuardar }) {
  const nuevo = !premio.id;
  const [d, setD] = useState({ nombre: premio.nombre ?? '', descripcion: premio.descripcion ?? '', puntos: premio.puntos ?? '', orden: premio.orden ?? '', marca: premio.marca ?? '', imagen: premio.imagen ?? '' });
  const { ocupado, error, correr } = useAccion();
  const campo = k => ({ value: d[k], onChange: e => setD({ ...d, [k]: e.target.value }) });
  const guardar = e => {
    e.preventDefault();
    correr(async () => {
      const datos = { nombre: d.nombre, descripcion: d.descripcion, puntos: Number(d.puntos), marca: d.marca.trim() || null, imagen: d.imagen.trim() || null };
      if (String(d.orden).trim() !== '') datos.orden = Number(d.orden);
      if (nuevo) await api.crearPremio(datos); else await api.actualizarPremio(premio.id, datos);
      await alGuardar();
    });
  };
  return (
    <Dialogo titulo={nuevo ? 'Nuevo premio' : 'Editar premio'} alCerrar={alCerrar}>
      <form onSubmit={guardar} className="ad-form">
        <label>Nombre<input {...campo('nombre')} maxLength={60} required autoFocus placeholder="Ej. 10 % de descuento" /></label>
        <label>Descripción<input {...campo('descripcion')} maxLength={160} placeholder="Ej. En tu próxima compra en el local" /></label>
        <div className="ad-fila">
          <label>Puntos que cuesta<input {...campo('puntos')} type="number" min="1" step="1" required /></label>
          <label>Orden en la lista<input {...campo('orden')} type="number" step="1" placeholder="Al final" /></label>
        </div>
        <div className="ad-fila">
          <label>Marca<input {...campo('marca')} maxLength={40} placeholder="Vacío: premio del club" /></label>
          <label>Foto (link https)<input {...campo('imagen')} type="url" maxLength={500} placeholder="Opcional" /></label>
        </div>
        <p className="ad-nota">En la app los premios se agrupan por marca. La foto puede ser el link de la imagen en la tienda online.</p>
        {!nuevo && <p className="ad-nota">Cambiar los puntos no afecta a los códigos ya canjeados.</p>}
        <Falla texto={error} />
        <div className="ad-pie"><button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button><button className="ad-btn" disabled={ocupado}>Guardar</button></div>
      </form>
    </Dialogo>
  );
}
