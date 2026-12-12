// ═══════════════════════ ficha de fondo ═══════════════════════
/* Toda la información de un fondo estaba repartida por seis pestañas: el peso
   en Situación, el VL en Últimos, los ratios en Ranking, la caída en
   Oportunidades. Aquí se junta, y se abre desde cualquier tabla. */

/* Una etiqueta para lo que no es un fondo: así un ETF, una acción o una cripto
   se distinguen en cualquier tabla sin añadir columnas. Cualquier otro tipo que
   venga en la columna 'tipo' de fondos.csv sale tal cual. */
const TITULO_TIPO = {"ETF":"Cotiza en bolsa: ETF, ETC o ETP", "Acción":"Acción", "Cripto":"Criptoactivo"};
const etiquetaTipo = isin => {
  const t = (porIsin[isin] || {}).tipo;
  return t && t !== "Fondo"
    ? ` <span class="tipo" title="${esc(TITULO_TIPO[t] || t)}">${esc(t)}</span>` : "";
};
const fondoLink = (isin, texto) =>
  `<a class="fondo" href="#fondo/${encodeURIComponent(isin)}" aria-haspopup="dialog" data-isin="${esc(isin)}">${esc(texto == null ? isin : texto)}</a>` + etiquetaTipo(isin);

const costeAnual = v => pctp(v,vale(v) && Math.abs(v*100-Math.round(v*100))>1e-6 ? 3 : 2);
function columnasCostes(){
  return [
    {t:"Gastos corrientes", k:"gastos_corrientes", fmt:costeAnual},
    {t:"Comisión de gestión", k:"comision_gestion", fmt:costeAnual},
    {t:"Gestora", k:"gestora", fmt:v=>v?esc(v):"—"},
  ];
}
function fichaCostes(f){
  if(!f.gestora) return "";
  const fuente=/^https:\/\//i.test(f.fuente_costes||"")
    ? `<a href="${esc(f.fuente_costes)}" target="_blank" rel="noopener noreferrer">Ver fuente ↗</a>` : "";
  const aviso=vale(f.gastos_corrientes) && f.comision_gestion>f.gastos_corrientes
    ? " La comisión declarada supera los gastos corrientes. Comprueba en el documento de la clase si se trata de un máximo o de períodos distintos." : "";
  return `<div class="ficha-costes"><b>${esc(f.gestora)}</b>
    <div><span>Gastos corrientes <strong>${costeAnual(f.gastos_corrientes)}</strong></span>
    <span>Comisión de gestión <strong>${costeAnual(f.comision_gestion)}</strong></span></div>
    <p class="nota">Porcentajes anuales. No se suman. ${esc(f.nota_costes||"")}${aviso}
    ${f.consulta_costes?"Consulta del "+fecha(f.consulta_costes)+".":""} ${fuente}</p></div>`;
}

function filaFicha(et, valor){
  return `<tr><th style="text-align:left;font-weight:600">${esc(et)}</th>` +
         `<td class="num">${valor}</td></tr>`;
}

/* La ficha junta todo lo de un fondo: su nota y por qué, sus métricas a
   cada plazo frente a su categoría, el gráfico contra la mediana de sus pares,
   tu posición y con cuáles de tus fondos se mueve. Abierta desde el buscador
   o desde cualquier tabla. */
const PERIODOS_FICHA = {"1 año":1, "3 años":3, "5 años":5, "Todo":"todo"};
let fichaPer = "Todo";
let fichaMed = false;               // de entrada, los gráficos sólo enseñan el fondo

function abrirFicha(isin, lista, desdeRuta=false){
  const f = porIsin[isin];
  if (!f) return;
  iniciarFicha(isin, lista, desdeRuta);
  fichaMed = false;
  const r = isin !== "EUR" && f.categoria ? filaDe(isin) : null;
  const med = k => r ? medDe(r, k) : null;

  el("ficha-nombre").innerHTML = esc(f.nombre_fondo || isin) + etiquetaTipo(isin);
  el("ficha-sub").innerHTML = [f.isin, f.categoria, f.categoria_detalle]
    .filter(Boolean).map(esc).join("  ·  ");

  // ---- tarjetas ----
  const enCartera = (f["Posición"] || 0) > 0;
  const notaTxt = r && vale(r.nota)
    ? num(r.nota, 0) + (r.fiable ? "" : "*") + (r.rep && r.rep !== r ? " ᶜ" : "") : "—";
  const tarjetas =
    tarjeta("Nota en su categoría", notaTxt, r && vale(r.nota) ? "acc" : "neu") +
    tarjeta("Valor liquidativo" + (f.fecha_vl ? " · " + fecha(f.fecha_vl) : ""), num(f.ultimo_vl, 4), "neu") +
    tarjeta("Desde máximos", pct(f.current_drawdown), tonoDe(f.current_drawdown)) +
    (enCartera ? tarjeta("En cartera", eur(f["Posición"], 0) + "  ·  " + (f.Var >= 0 ? "+" : "") + pctp(f["% Var"]), tonoDe(f.Var), true)
               : tarjeta("Historia", f.inicio_hist ? "desde " + fecha(f.inicio_hist) : "—", "neu"));

  // ---- por qué tiene esa nota ----
  let notaHtml;
  if (r && vale(r.nota)){
    const barras = Object.keys(BLOQUES_NOTA).map(b2 => {
      const v = r["n_" + b2] || 0;
      return `<div class="nb"><span>${NOMBRE_BLOQUE[b2]} <em>${Math.round(PESOS_NOTA[b2]*100)} %</em></span>` +
             `<i><b style="width:${v.toFixed(0)}%;background:var(--teal)"></b></i>` +
             `<strong>${num(v, 0)}</strong></div>`;
    }).join("");
    // Por signo, como en las tablas; lo que no tiene signo (dir 0) va sin color.
    const cifra = (et, v, m, fmt, dir) => {
      const tono = !vale(v) || dir <= 0 || !v ? "" : (v > 0 ? "var(--pos-osc)" : "var(--neg-osc)");
      return filaFicha(et, `<span style="color:${tono || "inherit"}">${fmt(v)}</span>` +
        (vale(m) ? ` <span style="color:var(--tinta-3);font-size:.75rem">(categoría ${fmt(m)})</span>` : ""));
    };
    notaHtml =
      (r.rep && r.rep !== r ? `<p class="nota">Otra clase del mismo fondo: comparte la nota de ${esc(r.rep.isin)}, la de más historia.</p>` : "") +
      `<div class="nota-bloques">${barras}</div>` +
      '<div class="tabla-wrap"><table><tbody>' +
      cifra("Sharpe a 5 años", r.sh5, med("sh5"), v => num(v, 2), 1) +
      cifra("Sortino a 5 años", r.sortino5, med("sortino5"), v => num(v, 2), 1) +
      filaFicha("Rentabilidad anual frente a la categoría", vale(r.exceso) ? difPP(r.exceso) : "—") +
      cifra("Bate a la categoría (periodos de 3 años)", r.bate3, med("bate3"), v => pct(v, 0), 0) +
      cifra("Máxima caída de su historia", f.max_drawdown, med("max_drawdown"), v => pct(v, 1), 1) +
      cifra("Días hasta recuperar la peor caída", r.recup, med("recup"), v => vale(v) ? num(v, 0) : "—", -1) +
      filaFicha("Años con los que se calcula", vale(r.aniosNota) ? num(r.aniosNota, 1) : "—") +
      '</tbody></table></div>';
  } else {
    notaHtml = '<div class="vacio">' + (
      !r ? "Sin nota." :
      SIN_NOTA.includes(f.categoria) ? "Esta categoría no tiene nota: apalancados, cripto y oro no se comparan con sentido." :
      !vale(r.aniosNota) ? "Sin nota: hacen falta cinco años de historia." :
      "Sin nota: en su categoría hay menos de cinco fondos con historia suficiente para comparar.") + '</div>';
  }

  // ---- métricas por plazo, frente a la mediana de su categoría ----
  let plazos = "";
  if (r){
    const hs = Object.entries(HORIZONTES);
    const celda = (k, dir, fmt) => {
      const v = r[k], m = med(k);
      if (!vale(v)) return '<td class="num" style="color:var(--tinta-3)">—</td>';
      const tono = dir < 0 || !v ? "inherit" : (v > 0 ? "var(--pos-osc)" : "var(--neg-osc)");
      return `<td class="num" style="color:${tono}" title="${vale(m) ? "Mediana de la categoría: " + fmt(m) : ""}">${fmt(v)}</td>`;
    };
    const fila = (et, pre, dir, fmt) =>
      `<tr><th style="text-align:left;font-weight:600">${et}</th>` + hs.map(([, h]) => celda(pre + h, dir, fmt)).join("") + "</tr>";
    plazos =
      '<h3>A cada plazo</h3>' +
      '<p class="nota">En verde lo positivo y en rojo lo negativo; la volatilidad, sin color. Al pasar el ratón sale la mediana de su categoría. Hasta un año, rentabilidad total; después, anualizada. Con YTD, volatilidad, Sharpe y riesgo son los de 1 año.</p>' +
      '<div class="tabla-wrap"><table><thead><tr><th></th>' +
      hs.map(([n]) => `<th>${n === "YTD" ? "YTD*" : n.replace(" años", "A").replace(" año", "A")}</th>`).join("") +
      '</tr></thead><tbody>' +
      fila("Rentabilidad", "h_ret_", 1, v => pct(v, 1)) +
      fila("Volatilidad", "h_vol_", -1, v => pct(v, 1)) +
      fila("Sharpe", "h_sh_", 1, v => num(v, 2)) +
      fila("Máx. caída", "h_mdd_", 1, v => pct(v, 1)) +
      `<tr><th style="text-align:left;font-weight:600">Nivel de riesgo</th>` +
      hs.map(([, h]) => `<td class="num" style="font-size:.72rem">${esc(r["h_tramo_" + h] || "—")}</td>`).join("") + "</tr>" +
      '</tbody></table></div>';
  }

  // ---- tu posición y su peor caída ----
  const tuyo = enCartera
    ? '<h3>Tu posición</h3><div class="tabla-wrap"><table><tbody>' +
      filaFicha("Participaciones", conf(num(f.Participaciones, 4))) +
      filaFicha("Coste medio", conf(num(f.Coste_medio, 4))) +
      filaFicha("Invertido", conf(eur(f["Posición_ini"], 2))) +
      filaFicha("Vale hoy", conf(eur(f["Posición"], 2))) +
      filaFicha("Ganancia", conf(eur(f.Var, 2)) + "  ·  " + pctp(f["% Var"], 2)) +
      filaFicha("Peso en la cartera", pctp(f.Perc_posicion, 2)) +
      '</tbody></table></div>'
    : "";

  const dd = f.max_drawdown != null
    ? '<div class="tabla-wrap"><table><tbody>' +
      filaFicha("Peor caída", pct(f.max_drawdown, 2)) +
      filaFicha("Empezó", fecha(f.start)) +
      filaFicha("Tocó fondo", fecha(f.trough)) +
      filaFicha("Se recuperó", f.recovery ? fecha(f.recovery) : "todavía no") +
      filaFicha("Días hasta recuperar", f.days_to_recover != null ? num(f.days_to_recover, 0) : "—") +
      '</tbody></table></div>'
    : '<div class="vacio">Sin histórico suficiente.</div>';

  // ---- con cuáles de tus fondos se mueve ----
  const mios = FONDOS.filter(g => (g["Posición"] || 0) > 0 && g.isin !== "EUR" && g.isin !== isin && SERIES[g.isin]).map(g => g.isin);
  let corr = "";
  // Con menos de dos años de meses en común, la correlación sale de cuatro puntos.
  const idx = mesesCerrados().slice(-61), sf = SERIES[isin] || [];
  let meses = 0;
  for (let k = 1; k < idx.length; k++) if (sf[idx[k-1]] != null && sf[idx[k]] != null) meses++;
  if (SERIES[isin] && isin !== "EUR" && mios.length && meses >= 24){
    const M = correlacion([isin].concat(mios), 60);
    const top = mios.map((i, j) => ({i, r: M[0][j + 1]})).filter(x => vale(x.r))
                    .sort((x, y) => y.r - x.r).slice(0, 3);
    if (top.length)
      corr = '<h3>Con cuáles de tus fondos se mueve</h3>' +
        '<p class="nota">Correlación de los retornos mensuales de los últimos cinco años. Por encima de 0,90, para lo que importa, es como tener el mismo fondo dos veces.</p>' +
        '<div class="tabla-wrap"><table><tbody>' +
        top.map(x => filaFicha(nombreDe(x.i), `<b style="color:${x.r >= 0.9 ? "var(--neg-osc)" : "inherit"}">${num(x.r, 2)}</b>`)).join("") +
        '</tbody></table></div>';
  }

  const hayCategoria = !!f.categoria && isin !== "EUR";
  const anios = SERIES[isin] && isin !== "EUR" ? retornosAnuales(FECHAS, SERIES[isin]) : [];

  el("ficha-cuerpo").innerHTML =
    `<div class="tarjetas p4">${tarjetas}</div>` +
    fichaCostes(f) +
    (isin !== "EUR" && SERIES[isin] ? '<div class="ficha-acciones"><button type="button" class="chip" id="ficha-comparar" ' +
      'title="Abre la comparativa de Análisis con este fondo y el buscador listo para elegir el otro">⇄ Comparar con otro fondo</button></div>' : "") +
    (hayCategoria ? `<label class="chk" style="margin-bottom:8px"><input type="checkbox" id="chk-ficha-med"> Mostrar la mediana de su categoría en los gráficos</label>` : "") +
    selector("sel-ficha-per", Object.keys(PERIODOS_FICHA), fichaPer, "") +
    grafDiv("g-ficha", H(230, 300)) +
    (anios.length ? '<h3>Rentabilidad por año</h3>' + grafDiv("g-ficha-anual", H(260, 320)) +
      '<p class="nota">Año natural, con todo el histórico disponible (desde ' + PRIMER_ANIO + ' como mucho). El año en curso, hasta el último valor liquidativo.' +
      (anios.some(a => a.parcial) ? " Con asterisco, año incompleto." : "") + '</p>' : "") +
    '<h3>Por qué tiene esa nota</h3>' + notaHtml +
    plazos + tuyo + corr + (hayCategoria ? '<div id="alternativas"></div>' : "") +
    '<h3>La peor caída de su historia</h3>' + dd;

  const dialogo = el("ficha-velo");
  if (!dialogo.open) dialogo.showModal();
  el("ficha-cerrar").focus({preventScroll:true});
  document.body.style.overflow = "hidden";
  el("ficha-velo").scrollTop = 0;

  const pintarAnual = () => {
    if (!anios.length) return;
    graficoAnual("g-ficha-anual", anios, "Este fondo",
      fichaMed && hayCategoria ? medianaAnual(f) : null, "Mediana de " + f.categoria);
  };
  const comparar = el("ficha-comparar");
  if (comparar) comparar.addEventListener("click", () => compararDesdeFicha(isin));
  alSeleccionar("sel-ficha-per", v => { fichaPer = v; pintarGraficoFicha(isin); });
  if (hayCategoria) el("chk-ficha-med").addEventListener("change", e => {
    fichaMed = e.target.checked; pintarGraficoFicha(isin); pintarAnual();
  });
  pintarGraficoFicha(isin);
  pintarAnual();
  if (hayCategoria) pintarAlternativas(isin);
}

/* La mediana, año a año, de los demás fondos de su categoría. Los años
   incompletos de cada fondo no entran. */
function medianaAnual(f){
  const porAnio = {};
  cmpDeCategoria(f.categoria).filter(g => g.isin !== f.isin).forEach(g =>
    retornosAnuales(FECHAS, SERIES[g.isin]).filter(a => !a.parcial).forEach(a => (porAnio[a.anio] ||= []).push(a.r)));
  return Object.fromEntries(Object.entries(porAnio).map(([a, v]) => {
    v.sort((x, y) => x - y);
    return [a, v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2];
  }));
}

/* El fondo frente a la mediana de su categoría, los dos en base 100 desde el
   inicio del periodo. */
function pintarGraficoFicha(isin){
  const f = porIsin[isin], p = PERIODOS_FICHA[fichaPer];
  const desde = p === "todo" ? FECHAS[0] : restaAnios(ULTIMA, p);
  const t = base100([isin], desde);
  if (!t.length) return sinGrafico("g-ficha", "Sin histórico en este periodo.");
  const datos = [Object.assign(t[0], {name: "Este fondo", line:{color:varCSS("--teal"), width:2.4},
                 hovertemplate:"%{y:.1f}<extra>Este fondo</extra>"})];

  if (fichaMed && f.categoria && isin !== "EUR"){
    const pares = cmpDeCategoria(f.categoria).map(g => g.isin).filter(i => i !== isin);
    const ys = pares.map(i => (base100([i], desde)[0] || {}).y).filter(Boolean);
    if (ys.length > 1){
      const x = FECHAS.slice(desdeIdx(desde));
      datos.unshift({x, y: x.map((_, k) => {
          const v = ys.map(y => y[k]).filter(n => n != null).sort((a, b) => a - b);
          return v.length ? v[Math.floor(v.length / 2)] : null;
        }), name: "Mediana de " + f.categoria, type:"scatter", mode:"lines",
        line:{color:varCSS("--tinta-3"), width:1.6, dash:"dash"},
        hovertemplate:"%{y:.1f}<extra>Mediana de la categoría</extra>"});
    }
  }
  const L = BASE_LAYOUT();
  L.yaxis.title = {text:"Base 100"};
  L.showlegend = datos.length > 1;
  L.legend = {orientation:"h", y:-0.18, x:0, font:{size: movil()?9:11}};
  L.margin = {l: movil()?46:56, r:10, t:10, b: movil()?50:56};
  pintar("g-ficha", datos, L);
}

function cerrarFicha(desdeRuta=false){
  if (!el("ficha-velo").open) return;
  el("ficha-velo").close();
  if (desdeRuta !== true) salirRutaFicha();
  document.body.style.overflow = "";
  cerrarBusqueda();
}

el("ficha-cerrar").addEventListener("click", cerrarDesdeControl);
el("ficha-velo").addEventListener("click", e => { if (e.target.id === "ficha-velo") cerrarDesdeControl(); });
el("ficha-velo").addEventListener("cancel", e => { e.preventDefault(); cerrarDesdeControl(); });
el("ficha-velo").addEventListener("keydown", e => {
  if (e.key !== "Tab") return;
  const controles = [...e.currentTarget.querySelectorAll("button, a[href], input, select, [tabindex]")]
    .filter(c => c.tabIndex >= 0 && !c.disabled && c.getClientRects().length);
  const primero = controles[0], ultimo = controles[controles.length - 1];
  if (document.activeElement === (e.shiftKey ? primero : ultimo)){
    e.preventDefault();
    (e.shiftKey ? ultimo : primero).focus();
  }
});
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarBusqueda(); });
document.addEventListener("click", e => {
  const a = e.target.closest("a.fondo");
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  abrirFicha(a.dataset.isin, secuenciaEnlace(a));
});

