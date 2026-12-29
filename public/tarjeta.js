// Dibuja la tarjeta 1080 x 1350 de un pronóstico (Instagram, Telegram, TikTok).
// Todo el texto sale del pronóstico; no usa escudos ni la imagen del personaje.
const FUENTE = 'Figtree, system-ui, sans-serif';
const C = { noche: '#06122E', panel: '#0D1F4A', hielo: '#EEF3FA', gris: '#9FB0D3', local: '#3F7BFF', empate: '#7486AD', visita: '#FFB020', cancha: '#1EE3A0' };

function ajustar(ctx, texto, peso, max, desde, minimo) {
  let t = desde;
  do { ctx.font = `${peso} ${t}px ${FUENTE}`; t -= 2; } while (ctx.measureText(texto).width > max && t > minimo);
}

function renglones(ctx, texto, max) {
  const out = [];
  let r = '';
  for (const p of texto.split(' ')) {
    if (r && ctx.measureText(r + ' ' + p).width > max) { out.push(r); r = p; } else r = r ? r + ' ' + p : p;
  }
  return r ? [...out, r] : out;
}

/** d: { local, visita, jornada, cuando, prob:[l,e,v], pickTexto, nivel, nombre, aviso } */
export function dibujar(ctx, d) {
  const W = 1080, H = 1350, M = 84;
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = C.noche; ctx.fillRect(0, 0, W, H);
  // Media cancha, apenas visible
  ctx.strokeStyle = 'rgba(238,243,250,.07)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(W / 2, 0, 330, 0, Math.PI * 2); ctx.stroke();

  ctx.fillStyle = C.cancha; ctx.font = `800 38px ${FUENTE}`; ctx.fillText(`El pronóstico de ${d.nombre}`, M, 130);
  ctx.fillStyle = C.gris; ctx.font = `600 32px ${FUENTE}`; ctx.fillText(`Liga MX · ${d.jornada}`, M, 180);

  ctx.fillStyle = C.hielo;
  ajustar(ctx, d.local, 900, W - 2 * M, 132, 60); ctx.fillText(d.local, M, 360);
  ctx.fillStyle = C.gris; ctx.font = `700 44px ${FUENTE}`; ctx.fillText('contra', M, 430);
  ctx.fillStyle = C.hielo;
  ajustar(ctx, d.visita, 900, W - 2 * M, 132, 60); ctx.fillText(d.visita, M, 550);
  ctx.fillStyle = C.gris; ctx.font = `600 34px ${FUENTE}`; ctx.fillText(d.cuando, M, 620);
  ctx.font = `500 26px ${FUENTE}`; ctx.fillText('Hora del centro de México', M, 658);

  // Barra de probabilidad: el largo de cada tramo es su porcentaje
  const y = 770, alto = 34, ancho = W - 2 * M, hueco = 6;
  const nombres = [d.local, 'Empate', d.visita], tonos = [C.local, C.empate, C.visita];
  let x = M;
  d.prob.forEach((p, i) => {
    const w = (ancho - 2 * hueco) * p / 100;
    ctx.fillStyle = tonos[i]; ctx.beginPath(); ctx.roundRect(x, y, w, alto, 6); ctx.fill();
    x += w + hueco;
  });
  const col = ancho / 3;
  d.prob.forEach((p, i) => {
    ctx.textAlign = ['left', 'center', 'right'][i];
    const cx = [M, M + col * 1.5, M + ancho][i];
    ctx.fillStyle = C.hielo; ctx.font = `900 84px ${FUENTE}`; ctx.fillText(p + '%', cx, y + 132);
    ctx.fillStyle = tonos[i]; ajustar(ctx, nombres[i], 700, col - 16, 34, 20); ctx.fillText(nombres[i], cx, y + 178);
  });
  ctx.textAlign = 'left';

  ctx.fillStyle = C.panel; ctx.beginPath(); ctx.roundRect(M, 1000, ancho, 170, 24); ctx.fill();
  ctx.fillStyle = C.hielo; ajustar(ctx, d.pickTexto, 900, ancho - 72, 66, 36); ctx.fillText(d.pickTexto, M + 36, 1086);
  ctx.fillStyle = C.gris; ctx.font = `600 32px ${FUENTE}`;
  ctx.fillText({ claro: 'Favorito claro', ligero: 'Ligera ventaja', parejo: 'Partido parejo' }[d.nivel] ?? '', M + 36, 1136);

  ctx.fillStyle = C.gris; ctx.font = `500 27px ${FUENTE}`;
  renglones(ctx, d.aviso, ancho).slice(0, 3).forEach((r, i) => ctx.fillText(r, M, 1240 + i * 36));
}

export async function tarjeta(d) {
  if (document.fonts) await Promise.all([500, 600, 700, 800, 900].map(p => document.fonts.load(`${p} 40px Figtree`).catch(() => {})));
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1350;
  dibujar(c.getContext('2d'), d);
  return c.toDataURL('image/jpeg', 0.9);
}
