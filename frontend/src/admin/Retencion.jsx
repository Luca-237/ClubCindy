// Secciones del panel para que los clientes vuelvan: campañas de puntos, vitrina, encuesta y metricas.
import { useEffect, useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Estado, Dialogo, useCarga, useAccion, numero, fechaHoraCorta } from './comunes.jsx';
import { pesos } from '../nucleo/formato.js';

const veces = n => 'x' + String(n).replace('.', ',');
const dma = d => (d ? d.split('-').reverse().join('/') : '');
const hoyAr = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

// ---------- Campañas ----------

export function Campanas({ api }) {
  const { datos: lista, error, recargar } = useCarga(() => api.listarCampanas(), []);
  const [editar, setEditar] = useState(null);
  const acc = useAccion();
  const hoy = hoyAr();
  const estado = c => (!c.activa ? 'inactivo' : c.hasta < hoy ? 'terminada' : c.desde > hoy ? 'programado' : 'activo');
  const alternar = c => acc.correr(async () => { await api.actualizarCampana(c.id, { activa: !c.activa }); await recargar(); });

  return <>
    <Cabecera titulo="Campañas de puntos" detalle="Días en que las facturas suman más puntos. Si un cliente además tiene el bono por volver, vale el mayor de los dos (no se suman).">
      <button type="button" className="ad-btn" onClick={() => setEditar({})}><Icono n="plus" />Nueva campaña</button>
    </Cabecera>
    <Falla texto={error || acc.error} />
    {!lista ? <Cargando /> : !lista.length ? <Vacio texto="Todavía no hay campañas." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Campaña</th><th>Desde</th><th>Hasta</th><th className="ad-n">Puntos</th><th>Estado</th><th /></tr></thead>
        <tbody>{lista.map(c => (
          <tr key={c.id} className={c.activa ? '' : 'apagado'}>
            <td><b>{c.nombre}</b></td><td>{dma(c.desde)}</td><td>{dma(c.hasta)}</td><td className="ad-n"><b>{veces(c.multiplicador)}</b></td>
            <td><Estado valor={estado(c)} /></td>
            <td className="ad-acciones">
              <button type="button" className="ad-btn chico sec" onClick={() => setEditar(c)}>Editar</button>
              <button type="button" className="ad-btn chico sec" disabled={acc.ocupado} onClick={() => alternar(c)}>{c.activa ? 'Pausar' : 'Activar'}</button>
            </td>
          </tr>))}</tbody>
      </table>
    )}
    <p className="ad-nota">Los clientes ven la campaña en el inicio de la app mientras está vigente. Para avisarles al celular, mandá una notificación de tipo Promociones.</p>
    {editar && <FormCampana api={api} campana={editar} alCerrar={() => setEditar(null)} alGuardar={async () => { setEditar(null); await recargar(); }} />}
  </>;
}

function FormCampana({ api, campana, alCerrar, alGuardar }) {
  const nueva = !campana.id;
  const [d, setD] = useState({ nombre: campana.nombre ?? '', desde: campana.desde ?? hoyAr(), hasta: campana.hasta ?? '', multiplicador: campana.multiplicador ? String(campana.multiplicador).replace('.', ',') : '2' });
  const { ocupado, error, correr } = useAccion();
  const campo = k => ({ value: d[k], onChange: e => setD({ ...d, [k]: e.target.value }) });
  return (
    <Dialogo titulo={nueva ? 'Nueva campaña' : 'Editar campaña'} alCerrar={alCerrar}>
      <form className="ad-form" onSubmit={e => { e.preventDefault(); correr(async () => { if (nueva) await api.crearCampana(d); else await api.actualizarCampana(campana.id, d); await alGuardar(); }); }}>
        <label>Nombre<input {...campo('nombre')} maxLength={60} required autoFocus placeholder="Ej. Vuelta al cole" /></label>
        <div className="ad-fila">
          <label>Desde<input {...campo('desde')} type="date" required /></label>
          <label>Hasta (incluido)<input {...campo('hasta')} type="date" required /></label>
          <label>Multiplicador<input {...campo('multiplicador')} inputMode="decimal" required placeholder="2" /></label>
        </div>
        <p className="ad-nota">Ej. 2 duplica los puntos de cada factura escaneada en esos días; 1,5 suma la mitad más.</p>
        <Falla texto={error} />
        <div className="ad-pie"><button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button><button className="ad-btn" disabled={ocupado}>Guardar</button></div>
      </form>
    </Dialogo>
  );
}

// ---------- Vitrina ----------

export function Vitrina({ api }) {
  const { datos: lista, error, recargar } = useCarga(() => api.listarVitrina(), []);
  const [editar, setEditar] = useState(null);
  const acc = useAccion();
  const cambiar = (v, d) => acc.correr(async () => { await api.actualizarVitrina(v.id, d); await recargar(); });
  return <>
    <Cabecera titulo="Vitrina" detalle="Los productos que se ven al final del inicio de la app. Marcá como Nuevo los lanzamientos para destacarlos ante los socios.">
      <button type="button" className="ad-btn" onClick={() => setEditar({})}><Icono n="plus" />Agregar producto</button>
    </Cabecera>
    <Falla texto={error || acc.error} />
    {!lista ? <Cargando /> : !lista.length ? <Vacio texto="La vitrina está vacía." /> : (
      <div className="ad-vitrina">{lista.map(v => (
        <figure key={v.id} className={v.activo ? '' : 'apagado'}>
          <span className="ad-vf"><img src={v.foto} alt="" referrerPolicy="no-referrer" loading="lazy" />{v.nuevo && <em>Nuevo</em>}</span>
          <figcaption><b>{v.titulo}</b><small className="ad-gris">{v.marca || 'Sin marca'} · orden {v.orden}{v.activo ? '' : ' · oculto'}</small></figcaption>
          <div className="ad-acciones">
            <button type="button" className="ad-btn chico sec" onClick={() => setEditar(v)}>Editar</button>
            <button type="button" className="ad-btn chico sec" disabled={acc.ocupado} onClick={() => cambiar(v, { activo: !v.activo })}>{v.activo ? 'Ocultar' : 'Mostrar'}</button>
          </div>
        </figure>))}</div>
    )}
    {editar && <FormVitrina api={api} item={editar} alCerrar={() => setEditar(null)} alGuardar={async () => { setEditar(null); await recargar(); }} />}
  </>;
}

/** Odoo guarda muchos nombres en MAYUSCULAS: se pasan a "Mochila clio" (frase) o "Travel Blue" (palabras). */
const sinMayusculas = (t, modo) => {
  if (!t || t !== t.toUpperCase()) return t;
  const m = t.toLowerCase();
  return modo === 'palabras' ? m.replace(/(^|\s)\S/g, c => c.toUpperCase()) : m.charAt(0).toUpperCase() + m.slice(1);
};

/** Buscador de productos de Odoo: sin texto muestra los mas nuevos; al elegir uno se completa el formulario. */
function BuscarOdoo({ api, elegido, alElegir }) {
  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vigente = true;
    const t = setTimeout(async () => {
      try { const r = await api.buscarCatalogo(texto.trim()); if (vigente) { setLista(r); setError(''); } }
      catch (e) { if (vigente) { setLista([]); setError(e.message); } }
    }, texto ? 350 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [api, texto]);
  return <div className="ad-cat">
    <label className="ad-buscar"><Icono n="search" /><input type="search" value={texto} onChange={e => setTexto(e.target.value)}
      placeholder="Buscá en Odoo por nombre o código" aria-label="Buscar productos en Odoo" autoFocus /></label>
    <Falla texto={error} />
    {!lista ? <Cargando /> : !lista.length ? (!error && <Vacio texto="No hay productos con foto para esa búsqueda." />) : <>
      <p className="ad-nota">{texto.trim() ? `${lista.length === 24 ? 'Primeros 24' : lista.length} resultados` : 'Los últimos productos cargados en Odoo'}</p>
      <div className="ad-catg" role="listbox" aria-label="Productos de Odoo">{lista.map(p => (
        <button type="button" role="option" key={p.id} aria-selected={elegido === p.id} className={elegido === p.id ? 'on' : ''} onClick={() => alElegir(p)}>
          <span className="ad-vf"><img src={p.miniatura} alt="" /></span>
          <b>{p.titulo}</b><small className="ad-gris">{[p.codigo, p.marca].filter(Boolean).join(' · ') || 'Sin código'}</small>
        </button>))}</div>
    </>}
  </div>;
}

function FormVitrina({ api, item, alCerrar, alGuardar }) {
  const nuevo = !item.id;
  const [d, setD] = useState({ titulo: item.titulo ?? '', foto: item.foto ?? '', marca: item.marca ?? '', orden: item.orden ?? '', nuevo: item.nuevo ?? false });
  const [odoo, setOdoo] = useState(null);           // producto elegido en Odoo: { id, titulo, miniatura, ... }
  const [modo, setModo] = useState(nuevo ? 'odoo' : 'ver'); // odoo | link | ver (editar sin cambiar la foto)
  const { ocupado, error, correr } = useAccion();
  const campo = k => ({ value: d[k], onChange: e => setD({ ...d, [k]: e.target.value }) });
  const elegir = p => { setOdoo(p); setD(x => ({ ...x, titulo: sinMayusculas(p.titulo, 'frase').slice(0, 80), marca: sinMayusculas(p.marca ?? '', 'palabras').slice(0, 40) })); };
  const guardar = e => {
    e.preventDefault();
    correr(async () => {
      const datos = { titulo: d.titulo, marca: d.marca.trim() || null, nuevo: d.nuevo };
      if (String(d.orden).trim() !== '') datos.orden = Number(d.orden);
      if (modo === 'odoo') { if (!odoo) throw new Error('Elegí un producto de la lista.'); datos.catalogoId = odoo.id; }
      else if (modo === 'link' || nuevo) datos.foto = d.foto.trim();
      if (nuevo) await api.crearVitrina(datos); else await api.actualizarVitrina(item.id, datos);
      await alGuardar();
    });
  };
  const foto = modo === 'odoo' ? odoo?.miniatura : modo === 'link' ? (d.foto.startsWith('https://') ? d.foto : '') : item.foto;
  return (
    <Dialogo titulo={nuevo ? 'Agregar a la vitrina' : 'Editar producto'} alCerrar={alCerrar} ancho={modo === 'odoo' ? 760 : 460}>
      <form className="ad-form" onSubmit={guardar}>
        <div className="ad-seg" role="tablist" aria-label="De dónde sale la foto">
          {!nuevo && <button type="button" className={modo === 'ver' ? 'on' : ''} onClick={() => setModo('ver')}>Foto actual</button>}
          <button type="button" className={modo === 'odoo' ? 'on' : ''} onClick={() => setModo('odoo')}>{nuevo ? 'Desde Odoo' : 'Cambiar desde Odoo'}</button>
          <button type="button" className={modo === 'link' ? 'on' : ''} onClick={() => setModo('link')}>Pegar un link</button>
        </div>
        {modo === 'odoo' && <BuscarOdoo api={api} elegido={odoo?.id} alElegir={elegir} />}
        {modo === 'link' && <label>Foto (link https)<input {...campo('foto')} type="url" maxLength={500} required placeholder="https://..." /></label>}
        <div className="ad-velegido">
          {foto ? <img className="ad-vprev" src={foto} alt="Vista previa" referrerPolicy="no-referrer" /> : <span className="ad-vprev vacio">Sin foto</span>}
          <div className="ad-form">
            <label>Título<input {...campo('titulo')} maxLength={80} required placeholder="Ej. Mochila Clio Bagcherry" /></label>
            <div className="ad-fila">
              <label>Marca<input {...campo('marca')} maxLength={40} placeholder="Opcional" /></label>
              <label>Orden<input {...campo('orden')} type="number" step="1" placeholder="Al final" /></label>
            </div>
            <label className="ad-check"><input type="checkbox" checked={d.nuevo} onChange={e => setD({ ...d, nuevo: e.target.checked })} />Marcar como Nuevo</label>
          </div>
        </div>
        <p className="ad-nota">{modo === 'odoo' ? 'La foto se copia de Odoo al guardar. Podés cambiar el título antes de guardarlo. Sin precios.' : 'Sin precios: solo título y foto.'}</p>
        <Falla texto={error} />
        <div className="ad-pie"><button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button><button className="ad-btn" disabled={ocupado}>{ocupado ? 'Guardando...' : 'Guardar'}</button></div>
      </form>
    </Dialogo>
  );
}

// ---------- Encuesta ----------

const TIPOS = { estrellas: 'Estrellas (1 a 5)', opciones: 'Opción múltiple', texto: 'Texto libre' };

export function Encuesta({ api, puntos }) {
  const pregs = useCarga(() => api.listarPreguntas(), []);
  const res = useCarga(() => api.resultadosEncuesta(), []);
  const [editar, setEditar] = useState(null);
  const acc = useAccion();
  const alternar = p => acc.correr(async () => { await api.actualizarPregunta(p.id, { activa: !p.activa }); await pregs.recargar(); });
  const r = res.datos;

  return <>
    <Cabecera titulo="Encuesta" detalle={`Aparece una vez en la app, después de la primera compra. Quien responde suma ${puntos ?? '...'} puntos (se cambia en Reglas).`}>
      <button type="button" className="ad-btn" onClick={() => setEditar({})}><Icono n="plus" />Nueva pregunta</button>
    </Cabecera>
    <Falla texto={pregs.error || res.error || acc.error} />
    {!pregs.datos ? <Cargando /> : !pregs.datos.length ? <Vacio texto="Sin preguntas: la encuesta no se muestra." /> : (
      <table className="ad-tabla">
        <thead><tr><th className="ad-n">Orden</th><th>Pregunta</th><th>Tipo</th><th>Resultado</th><th>Estado</th><th /></tr></thead>
        <tbody>{pregs.datos.map(p => {
          const x = r?.resumen.find(s => s.pregunta === p.id);
          return <tr key={p.id} className={p.activa ? '' : 'apagado'}>
            <td className="ad-n">{p.orden}</td>
            <td><b>{p.texto}</b>{p.tipo === 'opciones' && <small className="ad-gris">{p.opciones.join(' · ')}</small>}</td>
            <td>{TIPOS[p.tipo]}</td>
            <td>{!x || !x.respuestas ? <span className="ad-gris">Sin respuestas</span>
              : p.tipo === 'estrellas' ? <><b>{x.promedio.toFixed(1).replace('.', ',')}</b> de 5 <small className="ad-gris">{numero(x.respuestas)} {x.respuestas === 1 ? 'respuesta' : 'respuestas'}</small></>
              : p.tipo === 'opciones' ? <Barras conteo={x.conteo} total={x.respuestas} />
              : <span className="ad-gris">{numero(x.respuestas)} {x.respuestas === 1 ? 'respuesta' : 'respuestas'}</span>}</td>
            <td><Estado valor={p.activa ? 'activo' : 'inactivo'} /></td>
            <td className="ad-acciones">
              <button type="button" className="ad-btn chico sec" onClick={() => setEditar(p)}>Editar</button>
              <button type="button" className="ad-btn chico sec" disabled={acc.ocupado} onClick={() => alternar(p)}>{p.activa ? 'Pausar' : 'Activar'}</button>
            </td>
          </tr>;
        })}</tbody>
      </table>
    )}
    <h2 className="ad-sub">Últimas respuestas {r && <small className="ad-gris">({numero(r.total)} en total)</small>}</h2>
    {!r ? <Cargando /> : !r.respuestas.length ? <Vacio texto="Todavía nadie respondió." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Cliente</th><th>Respuestas</th><th>Fecha</th></tr></thead>
        <tbody>{r.respuestas.map(x => (
          <tr key={x.clienteId}>
            <td>{x.clienteNombre ?? <span className="ad-gris">dado de baja</span>}</td>
            <td>{x.respuestas.filter(y => y.valor !== '').map(y => <div key={y.pregunta}><small className="ad-gris">{y.texto}</small> {typeof y.valor === 'number' ? '★'.repeat(y.valor) : y.valor}</div>)}</td>
            <td>{fechaHoraCorta(x.creadoEn)}</td>
          </tr>))}</tbody>
      </table>
    )}
    {editar && <FormPregunta api={api} pregunta={editar} alCerrar={() => setEditar(null)} alGuardar={async () => { setEditar(null); await pregs.recargar(); await res.recargar(); }} />}
  </>;
}

function Barras({ conteo, total }) {
  return <div className="ad-barras">{Object.entries(conteo).sort((a, b) => b[1] - a[1]).map(([o, n]) => (
    <div key={o}><span>{o}</span><i style={{ width: (total ? n / total * 100 : 0) + '%' }} /><b>{n}</b></div>))}</div>;
}

function FormPregunta({ api, pregunta, alCerrar, alGuardar }) {
  const nueva = !pregunta.id;
  const [d, setD] = useState({ texto: pregunta.texto ?? '', tipo: pregunta.tipo ?? 'estrellas', opciones: (pregunta.opciones ?? []).join('\n'), orden: pregunta.orden ?? '' });
  const { ocupado, error, correr } = useAccion();
  const campo = k => ({ value: d[k], onChange: e => setD({ ...d, [k]: e.target.value }) });
  const guardar = e => {
    e.preventDefault();
    correr(async () => {
      const datos = { texto: d.texto, tipo: d.tipo };
      if (d.tipo === 'opciones') datos.opciones = d.opciones;
      if (String(d.orden).trim() !== '') datos.orden = Number(d.orden);
      if (nueva) await api.crearPregunta(datos); else await api.actualizarPregunta(pregunta.id, datos);
      await alGuardar();
    });
  };
  return (
    <Dialogo titulo={nueva ? 'Nueva pregunta' : 'Editar pregunta'} alCerrar={alCerrar}>
      <form className="ad-form" onSubmit={guardar}>
        <label>Pregunta<input {...campo('texto')} maxLength={120} required autoFocus placeholder="Ej. ¿Encontraste lo que buscabas?" /></label>
        <div className="ad-fila">
          <label>Tipo de respuesta<select {...campo('tipo')}>{Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Orden<input {...campo('orden')} type="number" step="1" placeholder="Al final" /></label>
        </div>
        {d.tipo === 'opciones' && <label>Opciones (una por renglón, de 2 a 8)<textarea {...campo('opciones')} rows={5} required /></label>}
        {!nueva && <p className="ad-nota">Si cambiás la pregunta, las respuestas anteriores se siguen viendo con el texto que tenían.</p>}
        <Falla texto={error} />
        <div className="ad-pie"><button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button><button className="ad-btn" disabled={ocupado}>Guardar</button></div>
      </form>
    </Dialogo>
  );
}

// ---------- Metricas ----------

const PERIODOS = [[7, '7 días'], [30, '30 días'], [90, '90 días'], [365, '1 año']];

export function Metricas({ api }) {
  const [dias, setDias] = useState(30);
  const { datos: m, error } = useCarga(() => api.metricas(dias), [dias]);
  const tarjeta = (t, v, d) => <div className="ad-met"><small>{t}</small><b>{v}</b>{d && <span className="ad-gris">{d}</span>}</div>;
  const pct = (a, b) => (b ? Math.round(a / b * 100) + ' %' : '-');
  const maxDia = m ? Math.max(1, ...m.porDia.map(x => x.facturas)) : 1;

  return <>
    <Cabecera titulo="Métricas" detalle="Cómo viene el club. Los clientes no ven nada de esto.">
      <div className="ad-seg" role="group" aria-label="Período">
        {PERIODOS.map(([k, t]) => <button key={k} type="button" className={dias === k ? "on" : ""} aria-pressed={dias === k} onClick={() => setDias(k)}>{t}</button>)}
      </div>
    </Cabecera>
    <Falla texto={error} />
    {!m ? <Cargando /> : <>
      <div className="ad-mets">
        {tarjeta('Clientes en el club', numero(m.clientes), `${numero(m.nuevos)} ${m.nuevos === 1 ? 'nuevo' : 'nuevos'} en el período`)}
        {tarjeta('Compraron en el período', numero(m.activos), pct(m.activos, m.clientes) + ' del total')}
        {tarjeta('Facturas escaneadas', numero(m.facturas), pesos(m.importe) + ' en compras')}
        {tarjeta(`Sin comprar hace ${m.diasInactivo} días`, numero(m.inactivos), `${numero(m.sinCompras)} nunca escanearon`)}
        {tarjeta('Puntos dados', numero(m.puntosDados), `${numero(m.puntosUsados)} usados en canjes y sorteos`)}
        {tarjeta('Canjes', numero(m.canjes), `${numero(m.canjesUsados)} usados en caja (${pct(m.canjesUsados, m.canjes)})`)}
        {tarjeta('Con avisos al celular', numero(m.conAvisos), pct(m.conAvisos, m.clientes) + ' de los clientes')}
        {tarjeta('Encuestas respondidas', numero(m.encuestas), 'en el período')}
      </div>
      {m.porDia.length > 0 && <>
        <h2 className="ad-sub">Facturas por día</h2>
        <div className="ad-dias" role="img" aria-label="Facturas escaneadas por día">
          {m.porDia.map(x => <div key={x.dia} title={`${dma(x.dia)}: ${x.facturas} facturas`}><i style={{ height: (x.facturas / maxDia * 100) + '%' }} /></div>)}
        </div>
        <div className="ad-dias-ej"><span>{dma(m.porDia[0].dia)}</span><span>{dma(m.porDia.at(-1).dia)}</span></div>
      </>}
      <h2 className="ad-sub">Los que más vienen</h2>
      <p className="ad-nota">Visitas: días distintos en que escanearon una factura. Por ahora solo se registra: los clientes no ven niveles.</p>
      {!m.ranking.length ? <Vacio texto="Todavía no hay compras en el período." /> : (
        <table className="ad-tabla">
          <thead><tr><th className="ad-n">#</th><th>Cliente</th><th>DNI</th><th className="ad-n">Visitas</th><th className="ad-n">Facturas</th><th className="ad-n">Compras</th><th className="ad-n">Saldo</th><th>Última</th></tr></thead>
          <tbody>{m.ranking.map((c, i) => (
            <tr key={c.id}>
              <td className="ad-n">{i + 1}</td><td><b>{c.nombre}{c.apellido ? ' ' + c.apellido : ''}</b></td><td>{c.dni}</td>
              <td className="ad-n"><b>{numero(c.visitas)}</b></td><td className="ad-n">{numero(c.facturas)}</td><td className="ad-n">{pesos(c.importe)}</td>
              <td className="ad-n">{numero(c.saldo)}</td><td>{fechaHoraCorta(c.ultima)}</td>
            </tr>))}</tbody>
        </table>
      )}
    </>}
  </>;
}
