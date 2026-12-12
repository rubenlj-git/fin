// ═══════════════════════ 7 · NOVEDADES ═══════════════════════
/* La pestaña de "qué está pasando": el último valor liquidativo de cada fondo
   y, al final, los avisos sobre tu cartera. Los umbrales están aquí, a la
   vista, para tocarlos si avisan de más o de menos. */
const AVISOS = {
  caidaMes: -0.05,        // ha caído más de un 5 % en el último mes
  lejosMax: -0.10,        // está más de un 10 % por debajo de su máximo
  atras6m: -0.03,         // 3 puntos por detrás de la mediana de su categoría a 6 meses…
  atras1a: -0.05,         // …o 5 a un año
  corr: 0.90,             // dos fondos tuyos que se mueven casi igual (5 años)
  sinPublicar: 3,         // días sin valor liquidativo nuevo
};

/* Una lista corta de lo que conviene mirar: avisos con su motivo y su cifra.
   Cada tipo lleva icono y texto, no sólo color. */
function pintarAvisos(cont=el("ult-avisos")){
  if (!cont) return;
  if (!MI){
    cont.innerHTML = '<div class="vacio">Los avisos miran tus posiciones: <a href="#cartera">sube tu cartera</a> para verlos.</div>';
    return;
  }
  const mios = FONDOS.filter(f => (f["Posición"] || 0) > 0 && f.isin !== "EUR");
  const av = [];
  const pp = v => num(v * 100, 1) + " puntos";

  mios.forEach(f => {
    const r = f.categoria ? filaDe(f.isin) : null;
    if (vale(f.ret_month_1) && f.ret_month_1 <= AVISOS.caidaMes)
      av.push({tipo:"Caída fuerte", icono:"▼", isin:f.isin, dato:"Ha caído un " + pct(-f.ret_month_1, 1) + " en el último mes", orden:f.ret_month_1});
    if (vale(f.current_drawdown) && f.current_drawdown <= AVISOS.lejosMax)
      av.push({tipo:"Lejos de máximos", icono:"↧", isin:f.isin, dato:"Está un " + pct(-f.current_drawdown, 1) + " por debajo de su máximo", orden:f.current_drawdown});
    if (r){
      const m6 = medDe(r, "ret_month_6"), m1 = medDe(r, "ret_year_1");
      const d6 = vale(r.ret_month_6) && vale(m6) ? r.ret_month_6 - m6 : null;
      const d1 = vale(r.ret_year_1) && vale(m1) ? r.ret_year_1 - m1 : null;
      if ((vale(d6) && d6 <= AVISOS.atras6m) || (vale(d1) && d1 <= AVISOS.atras1a))
        av.push({tipo:"Se queda atrás", icono:"◁", isin:f.isin,
          dato:"Frente a la mediana de " + esc(f.categoria) + ": " +
               [vale(d6) ? pp(d6) + " a 6 meses" : "", vale(d1) ? pp(d1) + " a un año" : ""].filter(Boolean).join(" y "),
          orden:Math.min(d6 ?? 0, d1 ?? 0)});
    }
  });

  D.ultimos.fondos.filter(u => u.dias_sin_actualizar > AVISOS.sinPublicar).forEach(u =>
    av.push({tipo:"Sin publicar", icono:"⏸", isin:u.isin, dato:"Último valor liquidativo del " + fecha(u.fecha) +
             " (" + u.dias_sin_actualizar + " días)", orden:-u.dias_sin_actualizar}));

  const conSerie = mios.map(f => f.isin).filter(i => SERIES[i]);
  if (conSerie.length > 1){
    const M = correlacion(conSerie, 60);
    for (let i = 0; i < conSerie.length; i++)
      for (let j = i + 1; j < conSerie.length; j++)
        if (vale(M[i][j]) && M[i][j] >= AVISOS.corr)
          av.push({tipo:"Se mueven igual", icono:"⇄", isin:conSerie[i], otro:conSerie[j],
                   dato:"Correlación de " + num(M[i][j], 2) + " con " + fondoLink(conSerie[j], nombreDe(conSerie[j])) +
                        ": para lo que importa, es como tener el mismo fondo dos veces", orden:-M[i][j]});
  }

  const tipos = ["Caída fuerte", "Lejos de máximos", "Se queda atrás", "Se mueven igual", "Sin publicar"];
  av.sort((x, y) => tipos.indexOf(x.tipo) - tipos.indexOf(y.tipo) || x.orden - y.orden);

  cont.innerHTML = !av.length
    ? '<div class="vacio">Nada fuera de lo normal en tus fondos.</div>'
    : '<div class="tabla-wrap"><table><thead><tr><th>Aviso</th><th>Fondo</th><th style="text-align:left">Qué pasa</th></tr></thead><tbody>' +
      av.map(x => `<tr><td style="white-space:nowrap"><span class="aviso-ico" aria-hidden="true">${x.icono}</span>${esc(x.tipo)}</td>` +
                  `<td>${fondoLink(x.isin, nombreDe(x.isin))}</td>` +
                  `<td style="text-align:left;white-space:normal">${x.dato}</td></tr>`).join("") +
      '</tbody></table></div>';
}

/* ─────────────────── Noticiero por categorías ───────────────────
   Qué ha caído más en cada categoría, entre lo que tienes y lo que sigues
   (seleccion.csv). Se calcula con las series de precios, así que vale
   cualquier periodo. Las categorías van en el orden del catálogo, siempre el
   mismo, para poder compararlas de una semana a otra. */
const PERIODOS_NOTICIERO = {"1 semana":{dias:7}, "1 mes":{meses:1}, "3 meses":{meses:3}};
let noticieroPer = "1 mes";
const NOTICIERO_VISIBLES = 5;     // los que más han caído; los tuyos salen siempre

/* Rentabilidad de un fondo desde hace `por` hasta SU último valor liquidativo,
   no hasta el último día del calendario: es la misma cuenta que hace
   retornos() en calculos.py, así que el mes cuadra con el resto del informe. */
const indiceFecha = iso => {       // último día de FECHAS que no pasa de `iso`
  let lo = 0, hi = FECHAS.length - 1, r = -1;
  while (lo <= hi){ const m = (lo + hi) >> 1; if (FECHAS[m] <= iso){ r = m; lo = m + 1; } else hi = m - 1; }
  return r;
};
function rentabilidadPeriodo(f, por){
  const s = SERIES[f.isin];
  if (!s || !f.fecha_vl) return null;
  const fin = f.fecha_vl;
  const d = new Date(fin + "T00:00:00Z");
  if (por.dias) d.setUTCDate(d.getUTCDate() - por.dias); else d.setUTCMonth(d.getUTCMonth() - por.meses);
  const a = s[indiceFecha(d.toISOString().slice(0, 10))], b = s[indiceFecha(fin)];
  return vale(a) && vale(b) && a > 0 ? b / a - 1 : null;
}

function pintarNoticiero(){
  const cont = el("ult-noticiero");
  if (!cont) return;
  const por = PERIODOS_NOTICIERO[noticieroPer];
  const esMio = f => (f["Posición"] || 0) > 0;
  const porCat = {};
  FONDOS.filter(f => f.isin !== "EUR" && f.categoria && (listaNoticias>=0 ? enLista(f.isin,listaNoticias) : esMio(f) || f.en_index)).forEach(f => {
    const r = rentabilidadPeriodo(f, por);
    if (r != null) (porCat[f.categoria] ||= []).push({isin:f.isin, nombre:f.nombre_fondo || f.isin, r, dd:f.current_drawdown, mio:esMio(f)});
  });

  const color = v => v == null ? "" : ' style="color:' + (v >= 0 ? "var(--pos-osc)" : "var(--neg-osc)") + '"';
  const cols = [
    {t:"Fondo", k:"nombre", fmt:(v, f) => fondoLink(f.isin, v) +
        (f.mio ? ' <span class="tipo" title="La tienes en cartera">tuyo</span>' : "")},
    {t:"Rentab.", k:"r", fmt:v => "<b" + color(v) + ">" + pct(v, 2) + "</b>"},
    {t:"Vs mediana", k:"vs", fmt:v => v == null ? "—" : "<span" + color(v) + ">" + (v > 0 ? "+" : "") + num(v * 100, 1) + " pts</span>"},
    {t:"Desde máx.", k:"dd", fmt:v => pct(v, 1)},
  ];

  const orden = (D.orden.categorias || []).filter(c => porCat[c]);
  Object.keys(porCat).forEach(c => { if (!orden.includes(c)) orden.push(c); });

  cont.innerHTML = orden.map(cat => {
    const filas = porCat[cat].sort((a, b) => a.r - b.r);
    const n = filas.length;
    const med = n >= 3 ? [...filas].map(f => f.r).sort((a, b) => a - b)[Math.floor(n / 2)] : null;
    filas.forEach(f => { f.vs = med == null ? null : f.r - med; });

    const peor = filas[0];
    const titular = peor.r < 0
      ? `Cae más: ${fondoLink(peor.isin, peor.nombre)}, ${pct(peor.r, 2)}.`
      : `Ninguno cae. El peor: ${fondoLink(peor.isin, peor.nombre)}, ${pct(peor.r, 2)}.`;
    const visibles = filas.filter((f, i) => i < NOTICIERO_VISIBLES || f.mio);
    const resto = filas.filter(f => !visibles.includes(f));

    return `<h3>${esc(cat)} <span style="font-weight:400;color:var(--tinta-3);font-size:.8em">` +
           `${n} ${n === 1 ? "fondo" : "fondos"}${med == null ? "" : " · mediana " + pct(med, 2)}</span></h3>` +
           `<p class="nota">${titular}</p>` +
           tabla(cols, visibles) +
           (resto.length ? `<details class="plegable menor"><summary>El resto de la categoría (${resto.length})</summary><div>${tabla(cols, resto)}</div></details>` : "");
  }).join("");
}

/* Sin cartera, Novedades enseña el último VL de todo el catálogo. */
function renderNovedadesCatalogo(){
  const filas = FONDOS.filter(f => enLista(f.isin,listaNoticias) && f.isin !== LIQUIDEZ && f.fecha_vl && vale(f.vl_previo)).map(f => {
    const vl = ultimoVL(f.isin);
    return {isin:f.isin, nombre_fondo:f.nombre_fondo, categoria:f.categoria, fecha:f.fecha_vl, fecha_previa:f.fecha_previa,
            dias_sin_actualizar:diasEntre(f.fecha_vl, ULTIMA), vl, vl_previo:f.vl_previo, var:f.vl_previo ? vl / f.vl_previo - 1 : null};
  }).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.var || 0) - (a.var || 0));
  const masReciente = filas.length ? filas[0].fecha : null;          // ya van de la más reciente a la más antigua
  const alDia = filas.filter(r => r.fecha === masReciente).length;
  const suben = filas.filter(r => r.var > 0).length, bajan = filas.filter(r => r.var < 0).length;
  const valores = filas.map(r=>r.var).filter(vale).sort((a,b)=>a-b);
  const mitad = Math.floor(valores.length/2);
  const med = !valores.length ? null : valores.length%2 ? valores[mitad] : (valores[mitad-1]+valores[mitad])/2;

  el("tab-novedades").innerHTML =
    '<h2>Últimos valores liquidativos</h2>' +
    sinInv("Variación frente al último valor anterior disponible de cada activo. Las fechas pueden diferir. Los avisos se refieren a tu cartera.") +
    '<div class="panel"><div class="tarjetas p4">' +
      tarjeta("Mediana de variaciones", pct(med, 2), tonoDe(med)) +
      tarjeta("Suben / bajan", suben + " / " + bajan, "neu") +
      tarjeta("Al día", alDia + " de " + filas.length, alDia === filas.length ? "acc" : "neu") +
      tarjeta("Último VL", masReciente?fecha(masReciente):"—", "neu") +
    '</div></div>' +
    '<div id="ult-tabla"></div>' +
    '<h2>Qué mirar</h2><div id="ult-avisos"></div>' +
    '<details class="plegable"><summary>Noticiero por categorías</summary><div>' +
    '<p class="nota">Qué ha caído más en cada categoría, entre los activos de la selección (<code>seleccion.csv</code>). Salen los cinco que más han caído; el resto, plegado. «Vs mediana» compara cada uno con la mediana de su categoría.</p>' +
    selector("sel-noticiero", Object.keys(PERIODOS_NOTICIERO), noticieroPer, "Periodo") +
    '<div id="ult-noticiero"></div></div></details>';

  el("ult-tabla").innerHTML = tabla([
    {t:"Activo", k:"nombre_fondo", fmt:(v,r)=>accionesFila(r.isin)+fondoLink(r.isin, v)},
    {t:"Fecha", k:"fecha", fmt:(v,r)=> r.dias_sin_actualizar > 3 ? '<span style="color:var(--neg)">' + fecha(v) + '</span>' : fecha(v)},
    {t:"VL", k:"vl", fmt:v=>num(v,4)},
    {t:"VL anterior", k:"vl_previo", fmt:(v,r)=>num(v,4) + ' <span style="color:var(--tinta-3)">(' + fecha(r.fecha_previa) + ')</span>'},
    {t:"Var %", k:"var", fmt:conBarra(filas, "var", v => '<b style="color:' + (v>=0?"var(--pos-osc)":"var(--neg-osc)") + '">' + pct(v,2) + '</b>', tinteSigno)},
    {t:"Categoría", k:"categoria", fmt:v=>esc(v)}
  ], filas);

  pintarAvisos();
  alSeleccionar("sel-noticiero", v => { noticieroPer = v; pintarNoticiero(); });
  pintarNoticiero();
}

function renderNovedades(){
  if (!MI || listaNoticias>=0) renderNovedadesCatalogo();
  else renderNovedadesCartera();
  el("tab-novedades").insertAdjacentHTML("afterbegin",campoLista("nov-lista",listaNoticias));
  el("nov-lista").options[0].textContent=MI?"Mi cartera":"Todo el catálogo";
  el("nov-lista").onchange=e=>{listaNoticias=+e.target.value; renderNovedades();};
  if (listaNoticias>=0){
    const nota=el("sel-noticiero").previousElementSibling;
    if(nota) nota.textContent="Activos de la lista con histórico suficiente.";
  }
}
function renderNovedadesCartera(){
  const U = D.ultimos, R = U.resumen;
  const pctVar = R.posicion ? R.var_eur / (R.posicion - R.var_eur) : null;

  el("tab-novedades").innerHTML =
    '<h2>Últimos valores liquidativos</h2>' +
    '<p class="nota">Sólo los fondos que tienes en cartera. La variación es contra el <b>valor anterior disponible</b> de cada fondo, que no siempre es el día anterior: los fondos no publican todos a la vez.</p>' +
    '<div class="panel"><div class="tarjetas p4">' +
      tarjeta("Variación", eur(R.var_eur), tonoDe(R.var_eur), true) +
      tarjeta("Variación %", pct(pctVar, 2), tonoDe(R.var_eur)) +
      tarjeta("Al día", R.al_dia + " de " + R.n, R.al_dia === R.n ? "acc" : "neu") +
      tarjeta("Última fecha", fecha(U.ultima_fecha), "neu") +
    '</div></div>' +
    '<div id="ult-tabla"></div>' +
    '<h2>Qué mirar</h2>' +
    `<p class="nota">Avisos sobre tus fondos: caídas de más del ${num(-AVISOS.caidaMes*100, 0)} % en un mes, más del ${num(-AVISOS.lejosMax*100, 0)} % por debajo de su máximo, ${num(-AVISOS.atras6m*100, 0)} puntos por detrás de su categoría a 6 meses o ${num(-AVISOS.atras1a*100, 0)} a un año, parejas con correlación de ${num(AVISOS.corr, 2)} o más, y fondos que llevan más de ${AVISOS.sinPublicar} días sin publicar.</p>` +
    '<div id="ult-avisos"></div>' +
    '<details class="plegable"><summary>Noticiero por categorías</summary><div>' +
    '<p class="nota">Qué ha caído más en cada categoría, entre tus fondos y los de tu seguimiento (<code>seleccion.csv</code>). Salen los cinco que más han caído y siempre los que tienes; el resto, plegado. «Vs mediana» compara cada fondo con la mediana de su categoría.</p>' +
    selector("sel-noticiero", Object.keys(PERIODOS_NOTICIERO), noticieroPer, "Periodo") +
    '<div id="ult-noticiero"></div></div></details>';

  el("ult-tabla").innerHTML = tabla([
    {t:"Fondo", k:"nombre_fondo", fmt:(v,r)=>accionesFila(r.isin)+fondoLink(r.isin, v)},
    {t:"Fecha", k:"fecha", fmt:(v,r)=> r.dias_sin_actualizar > 3
        ? '<span style="color:var(--neg)">' + fecha(v) + '</span>' : fecha(v)},
    {t:"VL", k:"vl", fmt:v=>num(v,4)},
    {t:"VL anterior", k:"vl_previo", fmt:(v,r)=>num(v,4) + ' <span style="color:var(--tinta-3)">(' + fecha(r.fecha_previa) + ')</span>'},
    {t:"Var %", k:"var", fmt:v=>'<b style="color:' + (v>=0?"var(--pos-osc)":"var(--neg-osc)") + '">' + pct(v,2) + '</b>'},
    {t:"Var €", k:"var_eur",
     fmt:conBarra(U.fondos, "var_eur",
                  v => '<b style="color:' + (v>=0?"var(--pos-osc)":"var(--neg-osc)") + '">' + conf(eur(v,2)) + '</b>',
                  tinteSigno)},
    {t:"Posición", k:"posicion", fmt:conBarra(U.fondos, "posicion", v => conf(eur(v,0)))},
    {t:"Categoría", k:"categoria", fmt:v=>esc(v)}
  ], U.fondos);

  pintarAvisos();
  alSeleccionar("sel-noticiero", v => { noticieroPer = v; pintarNoticiero(); });
  pintarNoticiero();
}


