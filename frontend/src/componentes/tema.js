import { useCallback, useEffect, useState } from 'react';

/** true mientras se cumpla la media query (ej. '(min-width: 1000px)'). */
export function useMedia(consulta) {
  const [si, setSi] = useState(() => matchMedia(consulta).matches);
  useEffect(() => {
    const m = matchMedia(consulta), f = () => setSi(m.matches);
    f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, [consulta]);
  return si;
}

// Tema claro / oscuro / automatico, con fundido de 0,4 s. Se recuerda en este navegador.
const CLAVE = 'club-tema';
const delSistema = () => matchMedia('(prefers-color-scheme: dark)').matches;

export function useTema() {
  const [elegido, setElegido] = useState(() => { try { return localStorage.getItem(CLAVE) || 'auto'; } catch { return 'auto'; } });
  const [sistemaOscuro, setSistemaOscuro] = useState(delSistema);

  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)'), f = () => setSistemaOscuro(m.matches);
    m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, []);

  const aplicar = t => {
    const h = document.documentElement;
    if (t === 'auto') delete h.dataset.theme; else h.dataset.theme = t;
    try { t === 'auto' ? localStorage.removeItem(CLAVE) : localStorage.setItem(CLAVE, t); } catch { /* modo privado */ }
    setElegido(t);
  };
  useEffect(() => { aplicar(elegido); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const elegir = useCallback(t => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !document.startViewTransition) return aplicar(t);
    document.startViewTransition(() => aplicar(t));
  }, []);

  const oscuro = elegido === 'auto' ? sistemaOscuro : elegido === 'dark';
  return { elegido, oscuro, elegir, alternar: () => elegir(oscuro ? 'light' : 'dark') };
}
