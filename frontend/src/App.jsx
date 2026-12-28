import { useCallback, useEffect, useRef, useState } from 'react';
import { Esqueleto } from './componentes/Esqueleto.jsx';
import { Instalar } from './componentes/Instalar.jsx';
import { Carril, Largo, Navegacion } from './componentes/Carril.jsx';
import { Hoja, Icono } from './componentes/basicos.jsx';
import { useTema, useMedia } from './componentes/tema.js';
import { useBotonAtras } from './componentes/atras.js';
import { Acceso } from './pantallas/Registro.jsx';
import { Inicio, FilasMovimientos } from './pantallas/Inicio.jsx';
import { Premios, CodigoCanje } from './pantallas/Premios.jsx';
import { Escaner } from './pantallas/Escaner.jsx';
import { Perfil } from './pantallas/Perfil.jsx';
import { BandejaAvisos, useAvisosCelular } from './componentes/Avisos.jsx';
import { sincronizarAvisos, olvidarAvisos } from './adaptadores/avisos-push.js';
import { Encuesta, PremioGanado } from './componentes/Encuesta.jsx';
import { condicionFactura, estadoCodigo, fechaHora, pesos } from './nucleo/formato.js';

const PAGINAS = ['inicio', 'premios'];

/**
 * @param {object} p
 * @param {ReturnType<import('./adaptadores/club-http.js').crearClubHttp>} p.club
 * @param {{cerrarSesion: () => Promise<void>}} p.identidad
 * @param {boolean} p.modoDev
 */
export function App({ club, identidad, modoDev }) {
  const tema = useTema();
  // En computadora no hay arrastre: todo va en una pagina larga con scroll vertical.
  const escritorio = useMedia('(min-width: 1000px)');
  const carril = useRef(null);
  const [estado, setEstado] = useState('cargando'); // cargando | acceso | listo | error
  const [r, setR] = useState(null);
  const [premios, setPremios] = useState([]);
  const [aviso, setAviso] = useState('');
  const [pagina, setPagina] = useState('inicio');
  const [codigoAbierto, setCodigoAbierto] = useState(null);
  const [camara, setCamara] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [perfil, setPerfil] = useState(false);
  const [hoja, setHoja] = useState(null); // { tipo, dato }
  const [ocupado, setOcupado] = useState(false);
  const avisos = useAvisosCelular(club);
  const [bandeja, setBandeja] = useState(false);
  const [encuesta, setEncuesta] = useState(false);
  const [premioCerrado, setPremioCerrado] = useState(null); // id del sorteo ganado que ya se cerro en esta visita

  const cargar = useCallback(async () => {
    try {
      // Sin sesion guardada va directo a sumarse o ingresar, sin esperar al servidor.
      if (!(await identidad.token())) { setR(null); setEstado('acceso'); return; }
      const [res, ps] = await Promise.all([club.resumen(), club.premios()]);
      setR(res); setPremios(ps); setEstado('listo'); setAviso('');
    } catch (e) {
      if (e.codigo === 'NO_REGISTRADO' || e.codigo === 'NO_AUTORIZADO') { await identidad.cerrarSesion(); setR(null); setPerfil(false); setEstado('acceso'); }
      else { setAviso(e.message); setEstado(s => (s === 'cargando' ? 'error' : s)); }
    }
  }, [club, identidad]);
  useEffect(() => { cargar(); }, [cargar]);

  // Avisos: al entrar se confirma la suscripcion de este celular; tocar una notificacion abre la bandeja
  // (llega como ?avisos=1 o, con la app abierta, como mensaje del service worker).
  const listo = estado === 'listo';
  useEffect(() => { if (listo) sincronizarAvisos(club); }, [listo, club]);
  useEffect(() => {
    if (!listo) return;
    const u = new URL(location.href);
    if (u.searchParams.has('avisos')) { u.searchParams.delete('avisos'); history.replaceState(null, '', u.pathname + u.search + u.hash); setBandeja(true); }
    const sw = navigator.serviceWorker;
    const alMensaje = e => { if (e.data?.tipo === 'abrir-avisos') setBandeja(true); else if (e.data?.tipo === 'aviso-nuevo') cargar(); };
    sw?.addEventListener('message', alMensaje);
    return () => sw?.removeEventListener('message', alMensaje);
  }, [listo, cargar]);
  const alLeerAvisos = useCallback(() => setR(x => (x ? { ...x, notificacionesSinLeer: 0 } : x)), []);

  // Premio de sorteo ganado: salta apenas entra y, al cerrarlo, queda visto.
  const ganado = listo && r?.premioGanado && r.premioGanado.id !== premioCerrado ? r.premioGanado : null;
  const cerrarPremio = () => {
    const id = ganado?.id; if (!id) return;
    setPremioCerrado(id);
    club.premioVisto(id).catch(() => {});
  };
  // Encuesta: despues de la primera compra, una sola vez (si no hay un premio para mostrar antes).
  const pideEncuesta = listo && r?.encuestaPendiente && !ganado && !camara;
  useEffect(() => { if (pideEncuesta) { const t = setTimeout(() => setEncuesta(true), 900); return () => clearTimeout(t); } }, [pideEncuesta]);
  const cerrarEncuesta = () => { setEncuesta(false); setR(x => (x ? { ...x, encuestaPendiente: false } : x)); cargar(); };

  const cerrarHoja = () => setHoja(null);
  // En computadora la configuracion se cierra con Escape (si no hay una ventana abierta encima).
  useEffect(() => {
    if (!perfil || !escritorio || hoja) return;
    const tecla = e => { if (e.key === 'Escape') setPerfil(false); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [perfil, escritorio, hoja]);
  const abrirHoja = (tipo, dato) => setHoja({ tipo, dato });

  function ir(destino) {
    if (destino === 'escaner') { setResultado(null); setCamara(true); return; }
    if (destino === 'premios') setCodigoAbierto(null);
    setPagina(destino);
    carril.current?.ir(PAGINAS.indexOf(destino));
  }
  const alCambiarPagina = useCallback(i => setPagina(PAGINAS[i] ?? 'inicio'), []);

  const alLeer = useCallback(async qr => {
    try { const res = await club.escanear(qr); setResultado(res); if (res.ok) cargar(); }
    catch (e) { setResultado({ ok: false, mensaje: e.message }); }
  }, [club, cargar]);

  async function accion(fn) {
    if (ocupado) return;
    setOcupado(true);
    try { await fn(); } catch (e) { setAviso(e.message); cerrarHoja(); } finally { setOcupado(false); }
  }

  const canjear = premio => accion(async () => {
    const c = await club.canjear(premio.id);
    cerrarHoja();
    setCodigoAbierto({ codigo: c.codigo, premioNombre: premio.nombre, estado: 'pendiente', venceEn: c.venceEn });
    await cargar();
  });

  const comprarNumero = () => accion(async () => {
    const n = await club.comprarNumero();
    await cargar();
    abrirHoja('sorteoListo', n);
  });

  const salir = async () => { await olvidarAvisos(club); await identidad.cerrarSesion(); setBandeja(false); cerrarHoja(); setPerfil(false); setCamara(false); setCodigoAbierto(null); setR(null); setPagina('inicio'); setEstado('acceso'); };
  const cerrarSesion = () => accion(salir);
  const darseDeBaja = () => accion(async () => { await club.darseDeBaja(); await salir(); });

  // Boton atras del celular: cierra lo que este abierto, si no vuelve al inicio, y en el inicio
  // pide tocarlo dos veces para salir de la app.
  const saliendo = useBotonAtras(listo && !escritorio, () => {
    if (camara) { setCamara(false); return true; }
    if (hoja) { cerrarHoja(); return true; }
    if (ganado) { cerrarPremio(); return true; }
    if (encuesta) { cerrarEncuesta(); return true; }
    if (bandeja) { setBandeja(false); return true; }
    if (perfil) { setPerfil(false); return true; }
    if (pagina !== 'inicio') { ir('inicio'); return true; }
    return false;
  });

  if (estado === 'cargando') return <Esqueleto />;
  if (estado === 'error') return <div className="app"><div className="cargando"><div style={{ textAlign: 'center', padding: 24 }}><p>{aviso}</p><button className="b1" type="button" onClick={() => { setEstado('cargando'); cargar(); }}>Reintentar</button></div></div></div>;
  const entrar = async () => { setEstado('cargando'); await cargar(); };
  if (estado === 'acceso') return <div className="app"><Acceso alRegistrar={async d => { await club.registrar(d); await entrar(); }} alIngresar={async d => { await club.ingresar(d); await entrar(); }} /><Instalar /></div>;

  const { saldo } = r;
  const Vista = escritorio ? Largo : Carril;
  const premioSorteo = r.sorteo;

  return (
    <div className="app">
      <Instalar />
      {aviso && <div className="aviso" role="alert" onClick={() => setAviso('')}>{aviso}</div>}
      <Vista
        key={escritorio ? 'largo' : 'carril'}
        ref={carril}
        alCambiar={alCambiarPagina}
        paginas={[
          <Inicio key="i" r={r} club={club} ir={ir} abrirHoja={abrirHoja} abrirPerfil={() => setPerfil(true)} abrirAvisos={() => setBandeja(true)} avisos={avisos} tema={tema} escritorio={escritorio} />,
          codigoAbierto
            ? <CodigoCanje key="c" codigo={codigoAbierto} alVolver={() => setCodigoAbierto(null)} />
            : <Premios key="p" saldo={saldo} premios={premios} sorteo={premioSorteo} alElegir={p => abrirHoja('confirmar', p)} alSorteo={() => abrirHoja('sorteo')} />
        ]}
        barra={<Navegacion actual={camara ? 'escaner' : pagina} alTocar={ir} />}
      />

      <Escaner abierta={camara} modoDev={modoDev} resultado={resultado} alLeer={alLeer}
        alCerrar={() => setCamara(false)} alOtra={() => setResultado(null)} alInicio={() => { setCamara(false); ir('inicio'); }} />

      {escritorio && <div className={'prof-bk' + (perfil ? ' on' : '')} onClick={() => setPerfil(false)} aria-hidden="true" />}
      <Perfil abierto={perfil} cliente={r.cliente} saldo={saldo} club={club} reglas={r.reglas}
        encuesta={r.encuestaDisponible ? () => setEncuesta(true) : null} tema={tema} escritorio={escritorio} avisosCelular={avisos}
        alCambiar={c => setR(x => ({ ...x, cliente: c }))} alCerrar={() => setPerfil(false)} abrirHoja={abrirHoja} alCerrarSesion={cerrarSesion} />

      <Hoja abierta={hoja?.tipo === 'confirmar'} titulo={hoja?.dato ? 'Canjear ' + hoja.dato.nombre : ''} subtitulo={hoja?.dato ? `Usás ${hoja.dato.puntos} de tus ${saldo} puntos.` : ''} alCerrar={cerrarHoja}>
        {hoja?.tipo === 'confirmar' && <>
          <div className="kv" style={{ margin: '8px 0 0' }}>
            <div><span>Premio</span><b>{hoja.dato.nombre}</b></div>
            <div><span>Condición</span><b>{hoja.dato.descripcion}</b></div>
            <div><span>El código vale</span><b>{r.reglas.diasCodigo} {r.reglas.diasCodigo === 1 ? 'día' : 'días'}</b></div>
          </div>
          <p className="note">Te avisamos una semana antes de que venza. Si no lo usás a tiempo, te devolvemos los puntos.</p>
          <div className="foot"><button className="b1" type="button" disabled={ocupado} onClick={() => canjear(hoja.dato)}>Confirmar canje</button><button className="b2" type="button" onClick={cerrarHoja}>Cancelar</button></div>
        </>}
      </Hoja>

      <Hoja abierta={hoja?.tipo === 'codigos'} titulo="Mis códigos" alCerrar={cerrarHoja}>
        {r.codigos.length ? r.codigos.map(c => (
          <button className="it rowb" type="button" key={c.codigo} onClick={() => { cerrarHoja(); setCodigoAbierto(c); ir('premios'); setCodigoAbierto(c); }}>
            <span className="ci"><Icono n="ticket" /></span><span className="tx"><b>{c.premioNombre}</b><small>{c.codigo} · {estadoCodigo(c).texto}</small></span><Icono n="chev" />
          </button>
        )) : <p className="note">Todavía no canjeaste premios.</p>}
      </Hoja>

      <Hoja abierta={hoja?.tipo === 'como'} titulo="Cómo funciona" alCerrar={cerrarHoja}>
        {[['Escaneá tu factura', `Con el QR del pie de la factura de Cindy${condicionFactura(r.reglas) ? ', ' + condicionFactura(r.reglas) : ''}.`],
          ['Sumá puntos', `1 punto cada ${pesos(r.reglas.pesosPorPunto)} de compra.`],
          ['Canjeá en el local', 'Elegí un premio y mostrá el código en la caja.']].map(([t, d], i) =>
          <div className="stp" key={t}><i>{i + 1}</i><div><b>{t}</b><span>{d}</span></div></div>)}
      </Hoja>

      {premioSorteo && <Hoja abierta={hoja?.tipo === 'sorteo'} titulo="Comprar un número de sorteo" subtitulo={`Usás ${premioSorteo.costo} de tus ${saldo} puntos.`} alCerrar={cerrarHoja}>
        <div className="kv" style={{ margin: '8px 0 0' }}>
          <div><span>Premio</span><b>{premioSorteo.premio}</b></div>
          <div><span>Sorteo</span><b>{fechaHora(premioSorteo.fecha)}</b></div>
          <div><span>Números que ya tenés</span><b>{premioSorteo.numeros.length}</b></div>
        </div>
        <p className="note">El número se asigna al azar y no se devuelve.</p>
        <div className="foot"><button className="b1" type="button" disabled={ocupado} onClick={comprarNumero}>Confirmar</button><button className="b2" type="button" onClick={cerrarHoja}>Cancelar</button></div>
      </Hoja>}

      <Hoja abierta={hoja?.tipo === 'sorteoListo'} titulo="¡Ya participás!" subtitulo={hoja?.dato ? 'Tu número para el sorteo del ' + fechaHora(hoja.dato.sorteo) + ':' : ''} alCerrar={cerrarHoja}>
        {hoja?.tipo === 'sorteoListo' && <><div className="bignum">N° {hoja.dato.numero}</div><p className="note" style={{ textAlign: 'center' }}>Si ganás, te avisamos.</p><div className="foot"><button className="b1" type="button" onClick={cerrarHoja}>Listo</button></div></>}
      </Hoja>

      <Hoja abierta={hoja?.tipo === 'actividad'} titulo="Actividad" alCerrar={cerrarHoja}><FilasMovimientos movimientos={r.movimientos} /></Hoja>

      <PremioGanado premio={ganado} alCerrar={cerrarPremio} />
      <Encuesta abierta={encuesta} club={club} alCerrar={cerrarEncuesta} alResponder={res => setR(x => ({ ...x, saldo: res.saldo, encuestaPendiente: false, encuestaDisponible: false }))} />

      {saliendo && <div className="salir" role="status">Tocá atrás de nuevo para salir</div>}

      <BandejaAvisos abierta={bandeja} club={club} avisos={avisos} alCerrar={() => setBandeja(false)} alLeer={alLeerAvisos} />

      <Hoja abierta={hoja?.tipo === 'terminos'} titulo="Términos y privacidad" alCerrar={cerrarHoja}>
        <p className="note" style={{ fontSize: 14 }}>Sumás 1 punto cada {pesos(r.reglas.pesosPorPunto)} de compra escaneando el QR de tu factura{condicionFactura(r.reglas) ? ' ' + condicionFactura(r.reglas) : ''}. Cada factura suma una sola vez. Si hay una devolución, se descuentan los puntos de esa compra.</p>
        <p className="note" style={{ fontSize: 14 }}>Tus datos se usan solo para el programa de puntos y los avisos que elijas. Podés pedir verlos, corregirlos o borrarlos cuando quieras (Ley 25.326).</p>
        <p className="note">Texto de ejemplo: el definitivo lo tiene que revisar legales.</p>
        <div className="foot"><button className="b1" type="button" onClick={cerrarHoja}>Entendido</button></div>
      </Hoja>

      <Hoja abierta={hoja?.tipo === 'baja'} titulo="¿Darte de baja del club?" subtitulo={`Se borran tus datos y perdés tus ${saldo} puntos y tus números de sorteo. No se puede deshacer.`} alCerrar={cerrarHoja}>
        <div className="foot"><button className="b1" type="button" style={{ background: 'var(--bad)' }} disabled={ocupado} onClick={darseDeBaja}>Sí, darme de baja</button><button className="b2" type="button" onClick={cerrarHoja}>Cancelar</button></div>
      </Hoja>
    </div>
  );
}
