// Esqueleto de carga: la forma de la pantalla de inicio en gris mientras llegan los datos.
// Usa las mismas clases que Inicio, asi se acomoda solo en celular, tableta y computadora.
// La misma estructura esta copiada en index.html para que se vea antes de que baje la app: si cambia una, cambiar la otra.

const Linea = ({ ancho, alto }) => <i className="skl" style={{ width: ancho, height: alto }} />;

export function Esqueleto() {
  return (
    <div className="app sk" aria-busy="true">
      <p className="skt" role="status">Cargando tu cuenta</p>
      <div className="stg"><div className="pane largo">
        <div className="hd"><div className="hdi">
          <span className="av" />
          <span className="hi"><span className="hl">Club Cindy</span><Linea ancho={92} /></span>
          <span className="skc" /><span className="skc" />
        </div></div>
        <div className="ini">
          <div className="c bal"><div className="in">
            <Linea ancho={80} /><Linea ancho={140} alto={34} /><div className="meter" /><Linea ancho="70%" />
          </div></div>
          <div className="acts">{[1, 2, 3, 4].map(n => <span className="act" key={n}><i /><Linea ancho="70%" /></span>)}</div>
          <div className="newsw"><div className="news">{[1, 2, 3].map(n => <article key={n} />)}</div></div>
          <div className="c actv">{[1, 2, 3].map(n => (
            <div className="it" key={n}><span className="ci" /><span className="tx"><Linea ancho="60%" /><Linea ancho="35%" /></span></div>
          ))}</div>
        </div>
      </div></div>
      <nav className="nav"><span className="nh"><i className="skc" /></span><span className="qr"><i /></span><span className="nr"><i className="skc" /></span></nav>
    </div>
  );
}
