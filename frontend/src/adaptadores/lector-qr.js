// Lector de QR con la camara. Usa BarcodeDetector donde existe (Chrome en Android)
// y jsQR en el resto (Safari en iPhone). Devuelve una funcion para detenerlo.

import jsQR from 'jsqr';

/**
 * @param {HTMLVideoElement} video
 * @param {(texto: string) => void} alLeer
 * @returns {Promise<() => void>} detener
 */
export async function iniciarLector(video, alLeer) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  await video.play();

  let activo = true, ultimo = '';
  const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });

  async function leer() {
    if (!activo) return;
    try {
      let texto = null;
      if (detector) {
        const r = await detector.detect(video);
        texto = r[0]?.rawValue ?? null;
      } else if (video.videoWidth) {
        const escala = Math.min(1, 640 / video.videoWidth);
        lienzo.width = video.videoWidth * escala; lienzo.height = video.videoHeight * escala;
        ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
        texto = jsQR(ctx.getImageData(0, 0, lienzo.width, lienzo.height).data, lienzo.width, lienzo.height)?.data ?? null;
      }
      if (texto && texto !== ultimo) { ultimo = texto; alLeer(texto); }
    } catch { /* un cuadro que falla no corta la lectura */ }
    setTimeout(leer, 200);
  }
  leer();

  return () => { activo = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
}
