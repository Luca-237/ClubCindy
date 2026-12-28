import { useEffect, useRef, useState } from 'react';

const MARCA = 'clubAtras';
const ESPERA = 2000;

/**
 * Boton atras del celular dentro de la app.
 * Se deja una entrada de historial de "guardia": cada atras la consume y se vuelve a poner.
 * - Si manejar() cierra algo o vuelve al inicio (devuelve true), la app sigue abierta.
 * - En el inicio, el primer atras avisa y el segundo (dentro de 2 s) sale de verdad.
 * Chrome ignora entradas agregadas sin que la persona haya tocado la pagina, por eso la
 * guardia se pone recien despues del primer toque.
 * @param {boolean} activo
 * @param {() => boolean} manejar
 * @returns {boolean} true mientras se muestra "Tocá atrás de nuevo para salir"
 */
export function useBotonAtras(activo, manejar) {
  const fn = useRef(manejar);
  useEffect(() => { fn.current = manejar; });
  const [saliendo, setSaliendo] = useState(false);

  useEffect(() => {
    if (!activo) return;
    let espera = 0;
    const puesta = () => history.state?.[MARCA] === 1;
    const poner = () => { if (!puesta()) history.pushState({ [MARCA]: 1 }, ''); };
    const tocado = () => navigator.userActivation?.hasBeenActive ?? true;
    const alTocar = () => { if (!espera) poner(); };
    const alVolver = () => {
      if (puesta()) return; // se avanzo hacia adelante, no es un atras
      if (fn.current()) { if (tocado()) poner(); return; }
      if (espera) return;
      setSaliendo(true);
      espera = setTimeout(() => { espera = 0; setSaliendo(false); if (tocado()) poner(); }, ESPERA);
    };
    if (tocado()) poner();
    window.addEventListener('popstate', alVolver);
    window.addEventListener('pointerdown', alTocar, true);
    window.addEventListener('keydown', alTocar, true);
    return () => {
      clearTimeout(espera);
      setSaliendo(false);
      window.removeEventListener('popstate', alVolver);
      window.removeEventListener('pointerdown', alTocar, true);
      window.removeEventListener('keydown', alTocar, true);
    };
  }, [activo]);

  return saliendo;
}
