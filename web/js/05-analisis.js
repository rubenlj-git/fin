// ═══════════════════════ 3 · ANÁLISIS ═══════════════════════
const PERIODOS_COMP = {"YTD":"ytd","1 año":1,"2 años":2,"3 años":3,"4 años":4,"5 años":5,"6 años":6,"7 años":7,"10 años":10,"Todo":"todo"};
/* El horizonte manda en el gráfico de riesgo-rentabilidad, en el grupo
   "Resumen" de la tabla y en el nivel de riesgo. La nota no cambia con él. */
const HORIZONTES = {"YTD":"ytd", "1 año":"1", "2 años":"2", "3 años":"3", "4 años":"4", "5 años":"5", "7 años":"7", "10 años":"10", "Todo":"todo"};
const sufH = () => HORIZONTES[estadoAn.horizonte];
/* "Todo el catálogo" ordena fondos de todas las categorías mezclados. Fuera
   quedan las acciones sueltas, los apalancados, la cripto y el oro: otro tipo
   de riesgo, que ganaría o hundiría cualquier ranking sin decir nada de los
   fondos. Siguen a mano eligiendo su categoría. */
const TODO_CAT = "Todo el catálogo";
/* "Renta variable" junta sus nueve grupos (global, emergentes, tecnología…).
   Como en "Todo el catálogo", cada fondo conserva la nota y la mediana de su
   propio grupo; la comparativa y la tabla los enseñan juntos. */
const RV_CAT = "Renta variable";
const esRV = c => String(c || "").startsWith("Renta variable");
/* Igual con "Renta fija": junta corto, medio y largo plazo. */
const RF_CAT = "Renta fija";
const esRF = c => /^renta fija/i.test(String(c || ""));
const enCategoria = (f, u) => u === TODO_CAT ? (f.categoria && f.isin !== "EUR" && (listaAnalisis>=0 || !FUERA_DE_TODO.includes(f.categoria)))
                            : u === RV_CAT ? esRV(f.categoria)
                            : u === RF_CAT ? esRF(f.categoria)
                            : f.categoria === u;
/* Universo que mezcla categorías: cada fondo se mide contra la suya. */
const esAgrupado = () => estadoAn.universo === TODO_CAT || estadoAn.universo === RV_CAT || estadoAn.universo === RF_CAT;
const FUERA_DE_TODO = ["Acciones", "Apalancados e inversos", "Cripto", "Oro y metales"];
/* Sin nota: un producto que multiplica la caída a propósito, la cripto o el
   oro no se comparan con sentido ni entre sí. */
const SIN_NOTA = ["Apalancados e inversos", "Cripto", "Oro y metales"];
const GRUPOS_TABLA = ["Resumen", "Oportunidad", "Rentabilidad", "Riesgo", "Ratios y señales", "Datos"];
const PERIODOS_CORR = {"1 año":1, "3 años":3, "5 años":5, "7 años":7};

/* Valores iniciales antes de recuperar las preferencias de este navegador. */
let estadoAn = {universo:RV_CAT, ambito:"Selección", ambitoTocado:false, comp:"Todo", horizonte:"5 años", riesgo:"Todos",
                grupo:"Resumen", corrPer:"5 años",
                destacados:null, destPropios:false, soloGraf:false, soloDest:false, relativo:false,
                rez:"6 meses"};

function universoActual(){
  const t = "h_tramo_" + sufH();
  return FONDOS.filter(f =>
    enCategoria(f, estadoAn.universo)
    && enLista(f.isin,listaAnalisis)
    && enAmbito(f, estadoAn.ambito)
    && (estadoAn.riesgo === "Todos" || (filaDe(f.isin) || {})[t] === estadoAn.riesgo));
}

function listaUniversos(cats){
  // Cada grupo agregado va justo antes de sus categorías.
  const lista = [TODO_CAT];
  let rv = false, rf = false;
  cats.forEach(c => {
    if (esRF(c) && !rf){ rf = true; lista.push(RF_CAT); }
    if (esRV(c) && !rv){ rv = true; lista.push(RV_CAT); }
    lista.push(c);
  });
  return lista;
}

function renderAnalisis(){
  const cats = D.orden.categorias;
  // Si el catálogo no tuviera renta variable, la primera categoría.
  if (!listaUniversos(cats).includes(estadoAn.universo)) estadoAn.universo = cats[0];
  if (!estadoAn.destacados) estadoAn.destacados = cmpPorDefecto(estadoAn.universo);

  const opciones = (lista, activo) =>
    lista.map(o => `<option${o === activo ? " selected" : ""}>${esc(o)}</option>`).join("");

  /* Universo, ámbito, horizonte y nivel de riesgo mandan en toda la pestaña, así que
     van arriba y se quedan a la vista al bajar: antes estaban a media página y
     había que volver a subir para cambiarlos. Van como desplegables y no como
     botones porque una barra fija de tres líneas se comería el móvil. */
  el("tab-analisis").innerHTML = `
    <div class="filtros">
      <button type="button" class="an-filtro-toggle" aria-expanded="false" aria-controls="an-opciones">
        <span id="an-resumen"></span><b>Filtros</b></button>
      <div id="an-opciones">
      <label>Universo <select id="sel-universo">${opciones(listaUniversos(cats), estadoAn.universo)}</select></label>
      <label>Ámbito <select id="sel-ambito">${opciones(MI ? AMBITOS : AMBITOS.filter(a => a !== "En cartera"), estadoAn.ambito)}</select></label>
      <label>Horizonte <select id="sel-horizonte">${opciones(Object.keys(HORIZONTES), estadoAn.horizonte)}</select></label>
      <label>Nivel de riesgo <select id="sel-riesgo">${opciones(["Todos"].concat(D.orden.riesgo), estadoAn.riesgo)}</select></label>
      ${campoLista("an-lista",listaAnalisis)}
      <button type="button" id="an-aplicar" class="boton">Ver resultados</button>
      </div>
      <button type="button" class="boton an-atajo" data-panel-an="comparar">Comparar <span class="an-total"></span></button>
    </div>
    <div class="toc">
      <a href="#an-universo">Comparativa</a>
      <a href="#an-fondos">Fondos del universo</a>
      <a href="#an-corr">Correlaciones</a>
      <a href="#an-rezagados">Se han quedado atrás</a>
    </div>

    <div class="an-comparar">
    <h2 id="an-universo" class="ancla">Comparativa</h2>
    <p class="an-ayuda nota">Añade hasta ${CMP_MAX} fondos por nombre o ISIN. El color identifica cada fondo en el gráfico y en las cifras.</p>
    <p class="nota">En gris, los fondos de la categoría y el ámbito elegidos arriba; en color, los destacados, y a trazos la mediana del grupo. Arranca destacando lo que tienes en esa categoría: quita y añade lo que quieras, hasta ${CMP_MAX}. El buscador mira en todo el catálogo, así que puedes destacar fondos de otras categorías; con «Todo el catálogo» sólo se dibujan los destacados.</p>
    <div id="dest-wrap"></div>
    <div class="inv-acciones">${botonInv("gestionar","Gestionar y guardar")+botonInv("link-cmp","Copiar enlace")+botonInv("sim-cmp","Simular")+botonInv("exportar","CSV","t-cifras")}</div>
    <div class="an-evolucion">
    ${selector("sel-comp", Object.keys(PERIODOS_COMP), estadoAn.comp, "Periodo de comparativa")}
    <label class="chk" style="display:block;margin-bottom:10px"><input type="checkbox" id="chk-graf"${estadoAn.soloGraf ? " checked" : ""}> Dibujar sólo los destacados (sin el resto del universo ni la mediana)</label>
    ${grafDiv("g-comp", H(360,460))}
    </div>
    <h3>Las cifras de los destacados</h3>
    <p class="nota">Lado a lado, en el orden y con el color del gráfico. Cada uno frente a su categoría: verde es positivo y rojo, negativo, con más fuerza cuanto mayor; la volatilidad va sin color. Pulsa una cabecera para ordenar, y la × para quitar un fondo.</p>
    <div id="t-cifras"></div>
    </div>

    <div class="an-estudio">
    <h2 id="an-fondos" class="ancla">Fondos del universo</h2>
    ${grafDiv("g-scatter", H(340,430))}
    </div>
    <div class="an-fondos">
    <h3 id="h-fondos"></h3>
    <details class="plegable menor"><summary>Cómo se calcula la nota</summary><div>
    <p class="nota">La <b>nota</b> (0 a 100) es el puesto del fondo dentro de su categoría, no lo que ha subido: pondera rentabilidad por riesgo (${Math.round(PESOS_NOTA.rr*100)} %), largo plazo (${Math.round(PESOS_NOTA.largo*100)} %), regularidad (${Math.round(PESOS_NOTA.regular*100)} %), caídas (${Math.round(PESOS_NOTA.caidas*100)} %) y recuperación (${Math.round(PESOS_NOTA.recup*100)} %), en los últimos 10 años y frente a la mediana de su categoría en esos mismos meses. El grupo <b>Resumen</b>, el gráfico y el nivel de riesgo usan el horizonte elegido arriba. En las celdas, <span style="color:var(--pos-osc)">verde</span> es positivo y <span style="color:var(--neg-osc)">rojo</span>, negativo; volatilidad y días de recuperación van sin color.</p>
    <ul class="nota" style="padding-left:18px">
      <li>Sin cinco años de historia no hay nota; con menos de ocho lleva un asterisco, porque es menos fiable.</li>
      <li>Cada fondo cuenta una sola vez: si está con varias clases o vehículos, se usa la de más historia y las demás comparten su nota (marcadas con una «c» pequeña). Las de divisa cubierta cuentan aparte.</li>
      <li>Hasta un año la rentabilidad es total; a partir de ahí, anualizada. Un guion significa que el fondo no llega tan atrás.</li>
      <li>Con YTD, la volatilidad, el Sharpe y el nivel de riesgo son los de 1 año. Con «Todo», cada fondo se mide con toda su historia, que no dura lo mismo para todos.</li>
      <li>Retornos mensuales y ventana cerrada en el último mes completo, como en las webs de fondos habituales. La máxima caída va en diario y el Sharpe con tipo sin riesgo a cero.</li>
      <li>Ordenada por nota; pulsa una cabecera para ordenar por otra cosa.</li>
    </ul></div></details>
    ${selector("sel-grupo", GRUPOS_TABLA, estadoAn.grupo, "Columnas")}
    <div style="display:flex;flex-wrap:wrap;gap:6px 18px;margin-bottom:10px">
      <label class="chk" title="Diferencia con la mediana de la categoría"><input type="checkbox" id="chk-rel"${estadoAn.relativo ? " checked" : ""}> Frente a la mediana</label>
      <label class="chk"><input type="checkbox" id="chk-dest"${estadoAn.soloDest ? " checked" : ""}> Sólo los destacados</label>
    </div>
    <div class="inv-acciones">
      <button type="button" class="inv-btn" data-inv="grupo" id="an-seleccion">Selección · ${marcados.size}</button>
      ${botonInv("todos","Marcar todos")+botonInv("exportar","CSV","t-fondos")+botonInv("link-cat","Enlace de categoría")}
    </div>
    <div id="t-fondos"></div>
    </div>

    <div class="an-estudio">
    <details class="plegable an-desglose ancla" id="an-corr"${movil() ? "" : " open"}>
    <summary>Correlaciones</summary><div>
    <p class="nota">Parejas del universo con movimientos mensuales más parecidos. Una correlación alta no implica que tengan las mismas posiciones.</p>
    ${selector("sel-corr-per", Object.keys(PERIODOS_CORR), estadoAn.corrPer, "Periodo")}
    <div id="parejas-wrap"></div>
    <details class="plegable" id="an-matriz">
      <summary>Matriz completa</summary>
      <div>
        <p class="nota">La matriz entera, para bucear. Lo que casi siempre quieres saber está arriba.</p>
        <div id="corr-wrap"></div>
      </div>
    </details>

    </div></details>
    <details class="plegable an-desglose ancla" id="an-rezagados"${movil() ? "" : " open"}>
    <summary>Los que se han quedado atrás</summary><div>
    <p class="nota">Fondos con mayor retraso frente a la mediana de su categoría, en puntos de rentabilidad.</p>
    ${selector("sel-rez", Object.keys(PERIODOS_REZ), estadoAn.rez, "Periodo")}
    <div id="rez-wrap"></div></div></details></div>
    <div class="an-barra" role="group" aria-label="Vistas de análisis">
      <button type="button" data-panel-an="fondos">Fondos</button>
      <button type="button" data-panel-an="comparar">Comparar <span aria-live="polite" class="an-total"></span></button>
      <button type="button" data-panel-an="estudio">Gráficos</button>
      <button type="button" data-inv="gestionar" aria-label="Gestionar comparación">•••</button>
    </div>`;

  const tab = el("tab-analisis"), filtros = tab.querySelector(".an-filtro-toggle");
  el("an-lista").onchange=e=>filtrarLista(+e.target.value);
  tab.querySelectorAll(".toc a").forEach(a => a.onclick = () => {
    const destino = el(a.hash.slice(1));
    if (destino.matches("details")) destino.open = true;
  });
  el("an-corr").addEventListener("toggle", () => {
    const g = el("g-corr");
    if (g && g.offsetWidth && g.data) Plotly.Plots.resize(g);
  });
  const desplegar = abierto => filtros.setAttribute("aria-expanded", abierto);
  filtros.onclick = () => desplegar(filtros.getAttribute("aria-expanded") !== "true");
  el("an-aplicar").onclick = () => { desplegar(false); filtros.focus({preventScroll:true}); scrollTo(0,0); };
  el("an-opciones").onkeydown = e => {
    if (e.key === "Escape" && movil()){ desplegar(false); filtros.focus(); }
  };
  tab.querySelectorAll("[data-panel-an]").forEach(b => b.onclick = () => {
    desplegar(false);
    recordarPanel();
    activarPanel(b.dataset.panelAn);
    if (movil()) scrollTo({top:memoria.posiciones[clavePanel()]||0,behavior:"instant"});
    else el("an-universo").scrollIntoView({block:"start"});
  });
  activarPanel(vistaAn.panel);

  el("sel-universo").addEventListener("change", e => {
    estadoAn.universo = e.target.value;
    // Cada categoría arranca con los suyos, salvo que ya se hayan elegido a mano.
    if (!estadoAn.destPropios) estadoAn.destacados = cmpPorDefecto(estadoAn.universo);
    refrescarUniverso();
  });
  el("sel-ambito").addEventListener("change", e => { estadoAn.ambito = e.target.value; estadoAn.ambitoTocado = true; refrescarUniverso(); });
  alSeleccionar("sel-comp", v => { estadoAn.comp = v; pintarComparativa(); });
  alSeleccionar("sel-rez", v => { estadoAn.rez = v; pintarRezagados(); });
  el("chk-graf").addEventListener("change", e => { estadoAn.soloGraf = e.target.checked; pintarComparativa(); });
  el("chk-rel").addEventListener("change", e => { estadoAn.relativo = e.target.checked; pintarTabla(); });
  el("sel-horizonte").addEventListener("change", e => { estadoAn.horizonte = e.target.value; refrescarUniverso(); });
  el("sel-riesgo").addEventListener("change", e => { estadoAn.riesgo = e.target.value; refrescarUniverso(); });
  alSeleccionar("sel-grupo", v => { estadoAn.grupo = v; pintarTabla(); });
  el("chk-dest").addEventListener("change", e => { estadoAn.soloDest = e.target.checked; vistaAn.pagina = 0; pintarTabla(); });
  alSeleccionar("sel-corr-per", v => { estadoAn.corrPer = v; pintarCorrelaciones(); });

  /* La matriz va plegada: en el móvil no se lee y casi nunca se mira. Se
     dibuja al abrirla, no antes: Plotly dentro de un <details> cerrado mide
     cero de ancho. */
  const det = el("an-matriz");
  det.addEventListener("toggle", () => {
    if (!det.open) return;
    // Plotly mide el contenedor al pintar y en el tick del toggle el <details>
    // todavía se está abriendo: salía un gráfico de 323 px en una ventana de
    // 735. Se dibuja ya y se corrige el ancho en cuanto el navegador termine.
    //
    // Con temporizador y no con requestAnimationFrame: rAF no se ejecuta si la
    // página no está pintando —pestaña en segundo plano—, y entonces la matriz
    // se quedaba en blanco para siempre.
    if (!el("g-corr")) pintarMatriz();
    setTimeout(() => {
      const g = el("g-corr");
      if (g) Plotly.Plots.resize(g);
    }, 0);
  });

  tab.onchange = e => {
    if (e.target.closest(".filtros") || ["chk-rel", "chk-graf"].includes(e.target.id)) guardarFiltros();
  };
  tab.onclick = e => { if (e.target.closest(".sel button")) guardarFiltros(); };
  refrescarUniverso(true);
}

function refrescarUniverso(conservar=false){
  pintarMuelle();
  if (!conservar) vistaAn.pagina = 0;
  el("an-resumen").textContent = [estadoAn.universo, estadoAn.ambito, estadoAn.horizonte,
    estadoAn.riesgo === "Todos" ? "" : estadoAn.riesgo, espacio.listas[listaAnalisis]?.nombre].filter(Boolean).join(" · ");
  renderDestacados();
  pintarComparativa(); pintarCifras(); pintarDispersion(); pintarTabla(); pintarCorrelaciones(); pintarRezagados();
}

/* ─────────────────── Comparar: destacar un fondo desde donde sea ───────────────────
   Los destacados son los fondos de la comparativa. Se añaden o quitan desde el
   buscador de Análisis, desde el botón de cada fila de las tablas y desde la
   ficha de cualquier fondo («Comparar con otro fondo»). */
const esDestacado = isin => !!estadoAn.destacados && estadoAn.destacados.includes(isin);

/* Devuelve false si no cabe uno más. */
function alternarDestacado(isin){
  if (!estadoAn.destacados) estadoAn.destacados = [];
  const I = estadoAn.destacados;
  if (I.includes(isin)) estadoAn.destacados = I.filter(i => i !== isin);
  else if (I.length < CMP_MAX){
    I.push(isin);
    vistaAn.par[1] = isin;
  }
  else return false;
  estadoAn.destPropios = true;
  return true;
}

/* El botón de cada fila: «+» para añadir, «✓» si ya está y «×» en la tabla de
   cifras de los destacados, donde lo que se hace es quitarlo. */
function botonComparar(isin, enCifras){
  const on = esDestacado(isin);
  const lleno = !on && (estadoAn.destacados || []).length >= CMP_MAX;
  const txt = enCifras ? "×" : on ? "✓" : "+";
  const tit = on ? "Quitar de la comparativa" : lleno ? `Ya hay ${CMP_MAX} fondos destacados: quita alguno` : "Añadir a la comparativa";
  return `<button type="button" class="comparar${on ? " on" : ""}" data-comparar="${esc(isin)}" title="${tit}"` +
         ` aria-label="${tit}: ${esc(nombreDe(isin))}"${lleno ? " disabled" : ""}>${txt}</button>`;
}

function refrescarDestacados(){
  pintarMuelle();
  if (!el("t-fondos")) return;                      // Análisis aún no se ha dibujado
  renderDestacados(); pintarComparativa(); pintarCifras(); pintarTabla(); pintarRezagados();
  restaurarOrden(el("tab-analisis"));
}

document.addEventListener("click", e => {
  const b = e.target.closest("button[data-comparar]");
  if (!b || b.disabled) return;
  e.preventDefault();
  if (alternarDestacado(b.dataset.comparar)){
    const cont = b.closest("#t-fondos, #t-cifras");
    refrescarDestacados();
    if (b.closest("#buscar-lista")) pintarBusqueda();
    if (cont){
      const actual = [...cont.querySelectorAll("[data-comparar]")].find(x => x.dataset.comparar === b.dataset.comparar);
      (actual || cont.querySelector("a.fondo") || el("cmp-busca")).focus({preventScroll:true});
    }
  }
});

/* Desde la ficha: el fondo pasa a los destacados y se abre la comparativa con
   el buscador listo para escoger el otro. Si lo que había eran los destacados
   de serie (lo que tienes en la categoría), se sustituyen por este fondo. */
function compararDesdeFicha(isin){
  if(estadoAn.destPropios && !esDestacado(isin) && destacados().length>=CMP_MAX)
    return avisoInv("Retira un fondo del comparador antes de añadir otro.");
  vistaAn.par[0] = isin;
  if (!estadoAn.destacados || !estadoAn.destPropios) estadoAn.destacados = [];
  if (!estadoAn.destacados.includes(isin) && estadoAn.destacados.length < CMP_MAX) estadoAn.destacados.push(isin);
  estadoAn.destPropios = true;
  cerrarFicha();
  vistaAn.panel = "comparar";
  pintadas.delete("analisis");                       // que se dibuje con los destacados nuevos
  abrir("analisis");
  setTimeout(() => {
    const t = el("an-universo"); if (t) t.scrollIntoView({block:"start"});
    const c = el("cmp-busca"); if (c) c.focus();
  }, 0);
}

/* Las cifras de los destacados, una al lado de otra, justo bajo el gráfico.
   No dependen del universo ni de los filtros: cada fondo se mide frente a su
   categoría y puede ser de cualquiera. Van en el orden de la leyenda. */
function pintarCifras(){
  const cont = el("t-cifras");
  if (!cont) return;
  const u = (estadoAn.destacados || []).map(filaDe).filter(Boolean);
  if (!u.length){
    delete resultados["t-cifras"];
    cont.innerHTML = '<div class="vacio">Destaca fondos arriba para ver sus cifras una al lado de otra.</div>';
    return;
  }
  const col = (t, k, dir, d) => ({t, k, style:estiloSigno(u, k, dir, null),
    fmt:v => d === undefined ? pct(v, 2) : num(v, d)});
  const cols = [
    {t:"", k:"isin", fmt:v => botonComparar(v, true)},
    {t:"Fondo", k:"nombre_fondo", fmt:(v, r) => puntoDe(r.isin) + fondoLink(r.isin, v) +
       `<br><span style="font-size:.72rem;color:var(--tinta-3)">${esc(r.isin)}</span>`},
    {t:"Categoría", k:"categoria", fmt:v => v ? esc(v) : "—"},
    {t:"Nota", k:"nota", fmt:fmtNota, style:estiloNota()},
    col("YTD", "ytd", 1), col("1A", "ret_year_1", 1), col("3A", "ret_year_3", 1),
    col("5A", "ret_year_5", 1), col("10A", "r10", 1),
    col("Vol 5A", "vol_year_5", -1), col("Sharpe 5A", "sh5", 1, 2),
    col("Máx. caída 5A", "mdd5", 1), col("Caída actual", "current_drawdown", 1),
    ...columnasCostes(),
    {t:"En cartera", k:"Posición", fmt:v => v ? conf(eur(v, 0)) : "—"},
  ];
  vistaResultados("t-cifras", cols, u);
}


/* El universo entero va en gris de fondo —con "Todos" son decenas de líneas
   y una a una no se distingue nada—, y encima los destacados en color y la
   mediana del grupo, que es contra lo que quieres compararte. Los destacados se
   pintan siempre, caigan o no dentro del universo; el gris y la mediana son
   sólo del universo. Con "Todo el catálogo" no hay fondo gris ni mediana:
   serían cientos de líneas, y sólo se ven los destacados. */
function pintarComparativa(){
  const dest = estadoAn.destacados;
  const todo = estadoAn.universo === TODO_CAT || estadoAn.soloGraf;   // sin universo de fondo
  if (todo && !dest.length)
    return sinGrafico("g-comp", "Busca arriba los fondos del catálogo que quieras comparar: aparecerán aquí.");
  const u = todo ? [] : universoActual().map(f => f.isin).filter(i => SERIES[i]);
  const p = PERIODOS_COMP[estadoAn.comp];
  let desde = FECHAS[0];
  if (p === "ytd") desde = ULTIMA.slice(0,4) + "-01-01";
  else if (p !== "todo") desde = restaAnios(ULTIMA, p);

  // De una en una: base100 descarta las series sin datos en la ventana, y hay
  // fondos distintos con el mismo nombre, así que no vale emparejar por nombre.
  const fondo = [], arriba = [], grupo = [];
  u.forEach(i => {
    const t = base100([i], desde)[0];
    if (!t) return;
    grupo.push(t.y);
    if (!dest.includes(i))
      fondo.push(Object.assign(t, {
        line:{width:1, color:varCSS("--linea-2")}, opacity:.55,
        showlegend:false, hoverinfo:"skip"
      }));
  });
  // El color de cada destacado es el de su puesto en la lista, el mismo de su etiqueta.
  dest.forEach((i, j) => {
    const t = base100([i], desde)[0];
    if (!t) return;
    arriba.push(Object.assign(t, {
      line:{width:2.2, color:CMP_COLORES[j]}, showlegend:true, opacity:1,
      hovertemplate:"%{y:.1f}<extra>" + esc(t.name) + "</extra>"
    }));
  });

  if (!fondo.length && !arriba.length)
    return sinGrafico("g-comp", u.length || dest.length
      ? "No hay histórico suficiente para este periodo." : "No hay fondos para mostrar.");

  // La mediana del grupo, día a día: la referencia contra la que mirarse.
  const x = FECHAS.slice(desdeIdx(desde));
  const med = grupo.length > 1 ? x.map((_, k) => {
    const v = grupo.map(y => y[k]).filter(n => n != null).sort((a,b) => a-b);
    return v.length ? v[Math.floor(v.length/2)] : null;
  }) : null;

  const datos = fondo;
  if (med){
    datos.push({
      x, y: med, name: "Mediana del grupo", type:"scatter", mode:"lines",
      line:{color:varCSS("--tinta"), width:2.4, dash:"dash"},
      hovertemplate: "Mediana: %{y:.1f}<extra></extra>"
    });
  }

  const L = BASE_LAYOUT();
  const n = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`;
  L.title = {text:`Comparativa ${estadoAn.comp} · ${todo ? "" : n(u.length, "fondo", "fondos") + ", "}${n(arriba.length, "destacado", "destacados")}`,
             font:{size: movil()?11:14}};
  L.yaxis.title = {text: "Base 100"};
  L.hovermode = "closest";
  L.showlegend = true;
  L.legend = {orientation:"h", yanchor:"top", y:-0.18, xanchor:"center", x:.5, font:{size: movil()?8:10}};
  L.margin.b = movil() ? 70 : 90;
  pintar("g-comp", datos.concat(arriba), L);
}

/* ─────────────────── La nota y la comparación con la categoría ───────────────────
   Para saber si un fondo que ha caído es una oportunidad hay que saber antes
   si es un buen fondo, y "bueno" no es "el que más ha subido": es el que ha
   subido sin pagarlo en sustos, y no sólo un año. La nota junta cinco bloques,
   cada uno de 0 a 100 según el puesto del fondo entre los de su categoría:

     · rr       ¿compensa lo que se mueve?     Sharpe y Sortino a 5 años
     · largo    ¿ha ganado a largo plazo?      rentabilidad anual frente a la categoría
     · regular  ¿es bueno siempre?             periodos de 3 años en que bate a la
                                               categoría, y en que acaba en positivo
     · caidas   ¿cuánto duele cuando va mal?   máxima caída, media de sus cinco peores
                                               caídas y cuánto cae cuando cae la categoría
     · recup    ¿cuánto tarda en volver?       meses hasta recuperar la peor caída y
                                               parte del tiempo bajo su máximo

   Dos reglas que la hacen comparable:

   · MISMA VENTANA. Todo se mide en los últimos 10 años, o en los que lleve el
     fondo si son menos, y lo que depende de la época —la caída, la
     recuperación, el largo plazo— va como diferencia con el índice de la
     categoría EN ESOS MISMOS MESES. Así un fondo nacido en 2021 no sale mejor
     por haberse librado de 2020: se le compara con lo que hizo la categoría
     desde 2021.
   · POR PUESTOS, no por valores, para que un fondo disparatado en una sola
     cosa no se lleve la media por delante.

   Va todo en cierres mensuales. Los pesos están aquí, a la vista. */
const PESOS_NOTA = {rr:0.25, largo:0.20, regular:0.20, caidas:0.20, recup:0.15};
const BLOQUES_NOTA = {
  rr:      ["sh5", "sortino5"],
  largo:   ["exceso"],
  regular: ["bate3", "pos3"],
  caidas:  ["ddRel", "dd5Rel", "capBajista"],
  recup:   ["mesesRecRel", "aguaRel"],
};
const NOMBRE_BLOQUE = {rr:"Rent./riesgo", largo:"Largo plazo", regular:"Regularidad",
                       caidas:"Caídas", recup:"Recuperación"};
// Hacia dónde es mejor cada medida: +1 cuanto más, -1 cuanto menos.
const MEJOR = {sh5:1, sortino5:1, exceso:1, bate3:1, pos3:1,
               ddRel:1, dd5Rel:1, capBajista:-1, mesesRecRel:-1, aguaRel:-1};
const MIN_NOTA = 5;             // con menos fondos en la categoría, el puesto no dice nada
const NOTA_MIN_MESES = 60;      // sin cinco años no se ha visto al fondo pasar un mal trago
const NOTA_MAX_MESES = 120;
const NOTA_FIABLE_MESES = 96;   // por debajo de ocho años la nota se marca como menos fiable

/* El índice de la categoría: la mediana de los retornos mensuales de sus
   fondos, encadenada. Un valor por cada mes cerrado. */
function indiceCategoria(pares){
  const idx = mesesCerrados(), I = [1];
  for (let k = 1; k < idx.length; k++){
    const r = [];
    pares.forEach(f => {
      const s = SERIES[f.isin]; if (!s) return;
      const a = s[idx[k-1]], b = s[idx[k]];
      if (a != null && b != null && a !== 0) r.push(b / a - 1);
    });
    r.sort((x, y) => x - y);
    const m = !r.length ? 0 : r.length % 2 ? r[(r.length-1)/2] : (r[r.length/2 - 1] + r[r.length/2]) / 2;
    I.push(I[k-1] * (1 + m));
  }
  return I;
}

/* Las caídas de una serie de cierres mensuales: la peor, la media de las cinco
   peores, los meses desde el máximo previo a la peor hasta recuperarlo (hasta
   hoy si no lo ha hecho) y la parte del tiempo que pasa bajo su máximo. */
function caidasDe(P){
  let pico = P[0], kPico = 0, peor = 0, kPicoPeor = 0, kValle = 0, agua = 0, ep = null;
  const eps = [];
  for (let k = 1; k < P.length; k++){
    if (P[k] >= pico){
      if (ep != null){ eps.push(ep); ep = null; }
      pico = P[k]; kPico = k;
      continue;
    }
    agua++;
    const d = P[k] / pico - 1;
    ep = ep == null ? d : Math.min(ep, d);
    if (d < peor){ peor = d; kPicoPeor = kPico; kValle = k; }
  }
  if (ep != null) eps.push(ep);
  const cinco = eps.sort((a, b) => a - b).slice(0, 5);
  let kFin = P.length - 1;
  if (peor < 0) for (let k = kValle; k < P.length; k++) if (P[k] >= P[kPicoPeor]){ kFin = k; break; }
  return {max: peor,
          media5: cinco.length ? cinco.reduce((a, b) => a + b, 0) / cinco.length : 0,
          mesesRec: peor < 0 ? kFin - kPicoPeor : 0,
          agua: agua / (P.length - 1)};
}

/* Las medidas de la nota para un fondo, o null si no llega a cinco años. P son
   sus cierres mensuales en la ventana y Q los del índice en esos mismos meses. */
function medidasNota(f, I){
  const idx = mesesCerrados(), s = SERIES[f.isin];
  if (!s || !vale(f.sh5)) return null;
  let a = Math.max(0, idx.length - 1 - NOTA_MAX_MESES);
  while (a < idx.length && s[idx[a]] == null) a++;
  const n = idx.length - 1 - a;
  if (n < NOTA_MIN_MESES) return null;

  const P = [], Q = [];
  for (let k = a; k < idx.length; k++){ P.push(s[idx[k]]); Q.push(I[k]); }
  if (P.some(v => v == null || v <= 0)) return null;
  const anual = X => Math.pow(X[n] / X[0], 12 / n) - 1;

  // Periodos de 3 años, uno por cada mes en que puede empezar.
  let c = 0, bate = 0, posF = 0, posI = 0;
  for (let k = 36; k <= n; k++){
    const rf = P[k] / P[k-36] - 1, ri = Q[k] / Q[k-36] - 1;
    c++; if (rf > ri) bate++; if (rf > 0) posF++; if (ri > 0) posI++;
  }

  // Cuánto cae el fondo en los meses en que cae la categoría.
  let sumF = 0, sumI = 0;
  for (let k = 1; k <= n; k++){
    const ri = Q[k] / Q[k-1] - 1;
    if (ri < 0){ sumI += ri; sumF += P[k] / P[k-1] - 1; }
  }

  // Sortino: como el Sharpe, pero sólo cuentan como riesgo los meses malos.
  let malos = 0;
  for (let k = n - 59; k <= n; k++){ const r = P[k] / P[k-1] - 1; if (r < 0) malos += r * r; }
  const abajo = Math.max(Math.sqrt(malos / 60 * 12), 0.0005);

  const cF = caidasDe(P), cI = caidasDe(Q);
  return {
    sortino5: (Math.pow(P[n] / P[n-60], 1/5) - 1) / abajo,
    exceso: anual(P) - anual(Q),
    bate3: bate / c, pos3: (posF - posI) / c,
    ddRel: cF.max - cI.max, dd5Rel: cF.media5 - cI.media5,
    capBajista: sumI < 0 ? sumF / sumI : 1,
    mesesRecRel: cF.mesesRec - cI.mesesRec, aguaRel: cF.agua - cI.agua,
    aniosNota: n / 12,
  };
}

let DIAS = null;
const dia = k => (DIAS ||= FECHAS.map(f => Date.parse(f) / 86400000))[k];

/* Días desde el máximo previo a la peor caída del fondo hasta que lo recupera.
   Si todavía no lo ha recuperado, cuenta hasta hoy: un fondo que sigue bajo el
   agua no puede salir mejor parado que uno que ya salió. */
function diasRecuperacion(isin){
  const s = SERIES[isin]; if (!s) return null;
  let pico = null, kPico = -1, peor = 0, kValle = -1, kPicoPeor = -1;
  for (let k = 0; k < s.length; k++){
    const v = s[k]; if (v == null) continue;
    if (pico == null || v >= pico){ pico = v; kPico = k; }
    else if (v / pico - 1 < peor){ peor = v / pico - 1; kValle = k; kPicoPeor = kPico; }
  }
  if (kValle < 0) return pico == null ? null : 0;
  const techo = s[kPicoPeor];
  let kFin = s.length - 1;
  for (let k = kValle; k < s.length; k++) if (s[k] != null && s[k] >= techo){ kFin = k; break; }
  return Math.round(dia(kFin) - dia(kPicoPeor));
}

/* Volatilidad anualizada con todos los meses cerrados del fondo. */
function volHistorica(isin){
  const s = SERIES[isin]; if (!s) return null;
  const idx = mesesCerrados(), r = [];
  for (let k = 1; k < idx.length; k++){
    const a = s[idx[k-1]], b = s[idx[k]];
    if (a != null && b != null && a !== 0) r.push(b / a - 1);
  }
  if (r.length < 12) return null;
  const m = r.reduce((x, y) => x + y, 0) / r.length;
  return Math.sqrt(r.reduce((x, y) => x + (y - m) * (y - m), 0) / (r.length - 1) * 12);
}

/* La clave de un fondo sin su clase ni su vehículo: "Cobas Selección FI" y
   "Cobas LUX SICAV - Cobas Selection Fund" dan "cobas selection". Las clases
   con divisa cubierta quedan aparte: su rentabilidad cambia con la divisa. */
const SIN_CLASE = new Set(["fi", "fund", "funds", "fondo", "sicav", "lux", "plc", "icav", "fcp", "class",
                           "acc", "dist", "inc", "eur", "usd", "finect", "the", "de", "and"]);
const SINONIMOS = {seleccion:"selection", internacional:"international"};
function claveFondo(nombre){
  return [...new Set(normal(nombre).replace(/[^a-z0-9& ]+/g, " ").split(/\s+/)
    // Las letras sueltas suelen ser la clase (A, B, R…), salvo X, Y, Z, que son
    // nombre de fondo (Cartesio X y Cartesio Y son dos fondos). Los números se quedan.
    .filter(t => (t.length > 1 || /^[0-9xyz]$/.test(t)) && !SIN_CLASE.has(t)).map(t => SINONIMOS[t] || t))].join(" ");
}

/* Tramo de riesgo por volatilidad: los mismos cortes que asignar_riesgo. */
function tramoDe(v){
  if (!vale(v)) return null;
  const R = D.orden.riesgo, cortes = [0.02, 0.03, 0.04, 0.05, 0.06];
  const k = cortes.findIndex(c => v < c);
  return R[k < 0 ? R.length - 1 : k];
}

/* Peor caída desde el 1 de enero. */
function caidaYTD(isin){
  const s = SERIES[isin]; if (!s) return null;
  let pico = null, peor = 0, hay = false;
  for (let k = desdeIdx(ULTIMA.slice(0, 4) + "-01-01"); k < s.length; k++){
    const v = s[k]; if (v == null) continue;
    hay = true;
    if (pico == null || v > pico) pico = v;
    if (pico > 0) peor = Math.min(peor, v / pico - 1);
  }
  return hay ? peor : null;
}

/* Rentabilidad, volatilidad, Sharpe, máxima caída y tramo de riesgo de un
   fondo en cada horizonte, como h_ret_3, h_vol_3… Se calculan todos de una vez
   para que las medianas de la categoría salgan solas. Con YTD la volatilidad,
   y con ella el Sharpe y el tramo, es la de 1 año. */
function medidasHorizonte(f, rtodo, volTodo){
  const i = f.isin, o = {};
  Object.values(HORIZONTES).forEach(h => {
    let ret, vol, mdd;
    if (h === "ytd"){ ret = cmpRetorno(i, "ytd"); vol = f.vol_year_1; mdd = caidaYTD(i); }
    else if (h === "todo"){ ret = rtodo; vol = volTodo; mdd = f.max_drawdown; }
    else {
      ret = f["ret_year_" + h];
      // Sin historia para el horizonte no hay nada: una volatilidad "a 10 años"
      // de un fondo con 4 sería la de 4.
      vol = vale(ret) ? f["vol_year_" + h] : null;
      mdd = vale(ret) && cmpTramo(i, +h) ? cmpCaida(i, +h) : null;
    }
    o["h_ret_" + h] = vale(ret) ? ret : null;
    o["h_vol_" + h] = vale(vol) ? vol : null;
    o["h_sh_" + h] = vale(ret) && vol > 0 ? ret / vol : null;
    o["h_mdd_" + h] = vale(mdd) ? mdd : null;
    o["h_tramo_" + h] = tramoDe(o["h_vol_" + h]);
  });
  return o;
}

/* Todo lo que la tabla enseña de cada fondo de una categoría, la mediana de
   cada columna y la nota. Se calcula sobre la categoría ENTERA, no sobre el
   ámbito: "frente a la categoría" tiene que significar lo mismo mires lo que
   mires. Se guarda por categoría: con "Todo el catálogo" cada fondo se mide
   contra la suya. */
const cacheCats = {};
const filaDe = i => { const f = porIsin[i]; return f && f.categoria ? datosCategoria(f.categoria).filas[i] : null; };
const medDe = (f, k) => datosCategoria(f.categoria).med[k];

function datosCategoria(cat){
  if (cat == null) cat = estadoAn.universo;
  if (cacheCats[cat]) return cacheCats[cat];

  const sh = (f, n) => {
    const r = f["ret_year_" + n], v = f["vol_year_" + n];
    return r != null && v > 0 ? r / v : null;
  };
  // Una caída "a 3 años" de un fondo con uno de vida sería la de un año.
  const caida = (i, n) => cmpTramo(i, n) ? cmpCaida(i, n) : null;

  const lista = FONDOS.filter(f => f.categoria === cat).map(f => {
    const i = f.isin, rtodo = cmpRetorno(i, "todo"), vol = volHistorica(i);
    return Object.assign({}, f, {
      sh1:sh(f,1), sh3:sh(f,3), sh5:sh(f,5), sh7:sh(f,7),
      shTodo: rtodo != null && vol > 0 ? rtodo / vol : null,
      // Igual que Finect: hasta un año en total, a partir de ahí anualizado.
      ytd:cmpRetorno(i, "ytd"), r10:cmpRetorno(i, 10), rtodo,
      mdd1:caida(i, 1), mdd3:caida(i, 3), mdd5:caida(i, 5),
      recup:diasRecuperacion(i),
      rcaida: rtodo != null && f.max_drawdown < 0 ? rtodo / -f.max_drawdown : null,
      nota:null,
    }, medidasHorizonte(f, rtodo, vol));
  });
  const pares = lista.filter(f => f.isin !== "EUR");      // el cash no es par de nadie

  // Una clase por fondo. Si el mismo fondo está varias veces (clase A y B,
  // FI español y SICAV luxemburguesa…), sólo cuenta la de más historia para
  // la nota, la mediana y el índice de la categoría; las demás comparten su
  // nota. Si no, cinco clases de Cobas compiten entre sí por los puestos.
  const grupos = {};
  pares.forEach(f => (grupos[claveFondo(f.nombre_fondo)] ||= []).push(f));
  const reps = Object.values(grupos).map(g => {
    const r = [...g].sort((a, b) => String(a.inicio_hist || "9").localeCompare(String(b.inicio_hist || "9"))
                                  || (b.n_obs || 0) - (a.n_obs || 0))[0];
    g.forEach(f => { f.rep = r; f.clases = g.length; });
    return r;
  });

  const I = indiceCategoria(reps);
  pares.forEach(f => Object.assign(f, medidasNota(f, I)));

  const med = {};
  const numericas = [...new Set([].concat(...reps.map(f => Object.keys(f))))]
    .filter(k => reps.some(f => typeof f[k] === "number"));
  numericas.forEach(k => {
    const v = reps.map(f => f[k]).filter(vale).sort((a, b) => a - b);
    if (v.length) med[k] = v.length % 2 ? v[(v.length-1)/2] : (v[v.length/2 - 1] + v[v.length/2]) / 2;
  });

  // El puesto de cada fondo en cada medida, la media por bloque y la nota.
  const conNota = SIN_NOTA.includes(cat) ? [] : reps.filter(f => f.aniosNota != null);
  if (conNota.length >= MIN_NOTA){
    const puesto = (f, k) => {
      let peores = 0, iguales = 0;
      conNota.forEach(g => {
        if (g === f) return;
        const d = (f[k] - g[k]) * MEJOR[k];
        if (d > 0) peores++; else if (d === 0) iguales++;
      });
      return (peores + iguales / 2) / (conNota.length - 1) * 100;
    };
    conNota.forEach(f => {
      f.nota = 0;
      Object.keys(BLOQUES_NOTA).forEach(b => {
        const ks = BLOQUES_NOTA[b];
        f["n_" + b] = ks.reduce((a, k) => a + puesto(f, k), 0) / ks.length;
        f.nota += PESOS_NOTA[b] * f["n_" + b];
      });
      f.fiable = f.aniosNota * 12 >= NOTA_FIABLE_MESES;
    });
    // Las demás clases, la nota de la suya.
    pares.filter(f => f.rep !== f && vale(f.rep.nota)).forEach(f => {
      f.nota = f.rep.nota;
      f.fiable = f.rep.fiable;
      Object.keys(BLOQUES_NOTA).forEach(b => { f["n_" + b] = f.rep["n_" + b]; });
    });
  }

  cacheCats[cat] = {cat, filas:Object.fromEntries(lista.map(f => [f.isin, f])), med, n:reps.length};
  return cacheCats[cat];
}

/* La nota (0 a 100) no tiene signo: una sola tonalidad, el color de la casa,
   más intensa cuanto más alta. Así un 47 no sale en rojo siendo positivo. */
function estiloNota(){
  const teal = rgbDe(varCSS("--teal"));
  return v => !vale(v) ? "color:var(--tinta-3)"
    : `background-color:rgba(${teal},${(0.04 + 0.32 * Math.max(0, Math.min(1, v / 100))).toFixed(2)})`;
}

/* Verde lo positivo, rojo lo negativo, con más intensidad cuanto mayor es la
   cifra. Lo que se tiñe es lo que se enseña: el valor o, con "frente a la
   categoría", su diferencia con la mediana. La volatilidad y los días de
   recuperación (dir < 0) van sin color: son siempre positivos y "más" no es
   mejor, así que en verde engañarían. */
function estiloSigno(filas, k, dir, medFn){
  if (dir < 0) return v => vale(v) ? "" : "color:var(--tinta-3)";
  const mostrado = f => {
    const v = f[k];
    if (!vale(v)) return null;
    if (!medFn) return v;
    const m = medFn(f);
    return vale(m) ? v - m : null;
  };
  const tope = Math.max(0, ...filas.map(mostrado).filter(vale).map(Math.abs));
  const pos = rgbDe(varCSS("--pos")), neg = rgbDe(varCSS("--neg"));
  return (v, f) => {
    const x = mostrado(f);
    if (!vale(x)) return "color:var(--tinta-3)";
    if (!x || !tope) return "";
    return `background-color:rgba(${x > 0 ? pos : neg},${(0.06 + 0.30 * Math.min(1, Math.abs(x) / tope)).toFixed(2)})`;
  };
}

const puntoDe = i => {
  const j = estadoAn.destacados.indexOf(i);
  return j < 0 ? "" : `<i class="punto" style="background:${CMP_COLORES[j]}"></i>`;
};
/* El asterisco avisa de que la nota sale de menos de ocho años de historia. */
const fmtNota = (v, f) => !vale(v) ? "—" :
  `<b${f.rep && f.rep !== f ? ` title="Otra clase del mismo fondo: comparte la nota de ${esc(f.rep.isin)}, la de más historia"` : ""}>` +
  num(v, 0) + "</b>" +
  (f.fiable ? "" : '<span title="Menos de 8 años de historia: nota menos fiable" style="color:var(--tinta-3)">*</span>') +
  (f.rep && f.rep !== f ? '<span title="Otra clase del mismo fondo" style="color:var(--tinta-3)">ᶜ</span>' : "");
const difPP = d => (d > 0 ? "+" : "") + num(d * 100, 2) + " pp";

/* Una sola tabla para todo. Antes había una de retornos, otra de ratios, una
   tercera de ranking y las tres del comparador, casi todas con las mismas
   columnas. Los grupos de columnas evitan el desplazamiento lateral, y "Sólo
   destacados" deja lado a lado los fondos que se comparan. */
function pintarTabla(){
  const rel = estadoAn.relativo, solo = estadoAn.soloDest;
  const isins = solo ? estadoAn.destacados : universoActual().map(f => f.isin);
  const u = isins.map(filaDe).filter(Boolean)
    .sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1));
  // Los destacados pueden ser de categorías distintas: entonces la tabla lleva
  // la columna de categoría y cada uno se mide frente a la suya.
  const agrupado = esAgrupado() || (solo && new Set(u.map(f => f.categoria)).size > 1);

  const cantidad = u.length===1 ? "1 fondo" : `${u.length} fondos`;
  const grupo = solo ? (u.length===1 ? " destacado" : " destacados") : " de la selección";
  el("h-fondos").textContent = cantidad + grupo + (agrupado && u.length>1 ? ", cada uno frente a su categoría" : "");
  if (!u.length){
    delete resultados["t-fondos"];
    el("t-fondos").innerHTML = `<div class="vacio">No hay fondos en esta selección.</div>`;
    return;
  }

  // dir: +1 si más es mejor, -1 si menos es mejor. Con "frente a la categoría"
  // la celda enseña la distancia a la mediana en vez del valor.
  const col = (t, k, dir, d) => {
    const esPct = d === undefined;
    return {t, k, style:estiloSigno(u, k, dir, rel ? (f => medDe(f, k)) : null), fmt:(v, f) => {
      const m = medDe(f, k);
      if (!rel || m == null) return esPct ? pct(v, 2) : num(v, d);
      if (!vale(v)) return "—";
      return esPct ? difPP(v - m) : (v > m ? "+" : "") + num(v - m, d);
    }};
  };
  const h = sufH(), hn = estadoAn.horizonte, hv = h === "ytd" ? "1 año*" : hn;
  const NOTA = {t:"Nota", k:"nota", fmt:fmtNota, style:estiloNota()};
  const BLOQUES = Object.keys(BLOQUES_NOTA).map(b =>
    ({t:NOMBRE_BLOQUE[b], k:"n_" + b, fmt:v => num(v, 0), style:estiloNota()}));
  const T = (t, k) => ({t, k, fmt:v => v ? esc(v) : "—"});

  const grupos = {
    "Resumen": [NOTA].concat(agrupado ? [T("Categoría","categoria")] : [], [
                col("Rent. " + hn, "h_ret_" + h, 1), col("Volatilidad " + hv, "h_vol_" + h, -1),
                col("Sharpe " + hv, "h_sh_" + h, 1, 2), col("Máx. caída " + hn, "h_mdd_" + h, 1),
                col("Caída actual", "current_drawdown", 1),
                {t:"Nivel de riesgo " + hv, k:"h_tramo_" + h, fmt:v => v ? esc(v) : "—"}]),
    "Oportunidad": [NOTA].concat(BLOQUES, [
                    col("Caída actual","current_drawdown",1), col("YTD","ytd",1),
                    col("1A","ret_year_1",1), col("3A","ret_year_3",1), col("5A","ret_year_5",1),
                    col("Max DD","max_drawdown",1), col("Días recup.","recup",-1,0)]),
    "Rentabilidad": [col("YTD","ytd",1), col("6M","ret_month_6",1), col("1A","ret_year_1",1),
                     col("3A","ret_year_3",1), col("5A","ret_year_5",1), col("7A","ret_year_7",1),
                     col("10A","r10",1), col("Todo","rtodo",1)],
    "Riesgo": [col("Vol 1A","vol_year_1",-1), col("Vol 3A","vol_year_3",-1), col("Vol 5A","vol_year_5",-1),
               col("Vol 7A","vol_year_7",-1), col("Caída actual","current_drawdown",1),
               col("Max DD","max_drawdown",1), col("Max DD 1A","mdd1",1), col("Max DD 3A","mdd3",1),
               col("Max DD 5A","mdd5",1), col("Días recup.","recup",-1,0)],
    "Ratios y señales": [NOTA, col("Sharpe 1A","sh1",1,2), col("Sharpe 3A","sh3",1,2),
                         col("Sharpe 5A","sh5",1,2), col("Sharpe 7A","sh7",1,2),
                         col("Sharpe hist.","shTodo",1,2), col("Sortino 5A","sortino5",1,2),
                         col("Ret ÷ caída","rcaida",1,2), col("Anual vs categoría","exceso",1),
                         col("Bate a la categoría (3A)","bate3",1),
                         {t:"Z 3M", k:"z_score3meses", fmt:v => num(v, 2), style:heatmapEstilo(u, "z_score3meses")}],
    "Datos": [T("Tipo","tipo"), ...columnasCostes(), T("Categoría detalle","categoria_detalle"), T("Riesgo","categoria_riesgo"),
              {t:"VL", k:"ultimo_vl", fmt:v => num(v, 2)}],
  };
  const elegidas = grupos[estadoAn.grupo] || grupos.Resumen;
  const cols = [
    {t:"⇄", k:"isin", fmt:v => botonComparar(v)},
    {t:"Fondo", k:"nombre_fondo", fmt:(v, r) => puntoDe(r.isin) + fondoLink(r.isin, v) +
       `<br><span style="font-size:.72rem;color:var(--tinta-3)">${esc(r.isin)}</span>`},
    {t:"En cartera", k:"Posición", fmt:v => v ? conf(eur(v, 0)) : "—"},
  ].concat(elegidas);

  vistaResultados("t-fondos", cols, u);
}

function pintarDispersion(){
  const h = sufH(), rc = "h_ret_" + h, vc = "h_vol_" + h;
  // El scatter enseña el universo entero, no sólo las puntas: lo interesante
  // suele estar en el medio, y así se ve dónde caes tú.
  const tb = universoActual().map(f => filaDe(f.isin)).filter(f => f && vale(f[rc]) && vale(f[vc]));

  if (!tb.length){
    return sinGrafico("g-scatter", estadoAn.riesgo === "Todos"
      ? "No hay fondos con historia suficiente para este horizonte."
      : "No hay fondos de este nivel de riesgo con historia suficiente para este horizonte.");
  }
  const rs = tb.map(f => f[rc]), vs = tb.map(f => f[vc]);
  const xmax = Math.max(...vs) * 1.05, ymin = Math.min(0, ...rs), ymax = Math.max(...rs) * 1.08;
  const L = BASE_LAYOUT();
  L.title = {text:"Riesgo y rentabilidad · " + estadoAn.horizonte + (h === "ytd" ? " (volatilidad a 1 año)" : ""),
             font:{size: movil()?11:14}};
  L.xaxis = {title:{text:"Volatilidad"}, range:[0, xmax], tickformat:".0%", showgrid:true, gridcolor:"rgba(0,0,0,.08)"};
  L.yaxis = {title:{text:"Rentabilidad"}, range:[ymin, ymax], tickformat:".0%", showgrid:true, gridcolor:"rgba(0,0,0,.08)"};
  L.hovermode="closest";
  // La diagonal es rentabilidad = volatilidad, es decir, Sharpe 1.
  const lim = Math.min(xmax, ymax);
  L.shapes=[{type:"line", x0:0, y0:0, x1:lim, y1:lim, line:{color:"grey", dash:"dash", width:1.5}}];
  L.annotations=[{x:lim, y:lim, text:"Sharpe 1", showarrow:false, xanchor:"right", yanchor:"bottom", font:{size:10, color:varCSS("--tinta-3")}}];
  const esMio = f => (f["Posición"] || 0) > 0;
  const otros = tb.filter(f => !esMio(f)), mios = tb.filter(esMio);
  const traza = (f, nombre, color, tam) => ({
    x:f.map(x=>x[vc]), y:f.map(x=>x[rc]), name:nombre,
    type:"scatter", mode:"markers" + (movil() || nombre !== "En cartera" ? "" : "+text"),
    text:f.map(x=>x.nombre_fondo), textposition:"top center", textfont:{size:9},
    customdata:f.map(x=>[x.categoria, x["h_tramo_" + h] || "—"]),
    marker:{size:tam, color, line:{color:varCSS("--papel"), width: nombre === "En cartera" ? 1.5 : 0}},
    hovertemplate:"<b>%{text}</b><br>%{customdata[0]}<br>Rentabilidad: %{y:.2%}<br>Volatilidad: %{x:.2%}<br>%{customdata[1]}<extra></extra>"
  });
  L.showlegend = mios.length > 0;
  L.legend = {orientation:"h", y:-0.2, x:0, font:{size: movil()?9:11}};
  pintar("g-scatter", [
    traza(otros, "Del catálogo", varCSS("--tinta-3"), 7),
    traza(mios, "En cartera", "#b3261e", 13)
  ], L);
}

function pintarHeatmap(id, labs, M, alto){
  const conTexto = labs.length <= (movil()?14:30);
  const L = BASE_LAYOUT();
  L.margin={l: movil()?6:8, r:8, t:16, b:8}; L.hovermode="closest";
  L.xaxis={tickangle:-40, showgrid:false, automargin:true, tickfont:{size: movil()?7:10}};
  L.yaxis={showgrid:false, automargin:true, autorange:"reversed", tickfont:{size: movil()?7:10}};
  L.height = alto;
  pintar(id, [{
    // Azul-rojo en vez de RdYlGn: el rojo contra el verde es indistinguible
    // para el 8 % de los hombres, y este gráfico existe justo para separar los
    // extremos. El centro va con el gris del tema, así que la zona sin
    // correlación —la que más superficie ocupa— no deslumbra en oscuro.
    type:"heatmap", z:M, x:labs, y:labs, zmin:-1, zmax:1, zmid:0,
    colorscale:[[0, "#2166ac"], [0.5, varCSS("--gris")], [1, "#b2182b"]],
    xgap:2, ygap:2,
    text: conTexto ? M : undefined,
    texttemplate: conTexto ? "%{z:.2f}" : undefined,
    textfont:{size: movil()?7:10},
    hovertemplate:"%{x} × %{y}<br>Correlación: %{z:.2f}<extra></extra>",
    colorbar:{title:{text:"Corr."}, thickness:12, len:.8}
  }], L);
}

/* Los fondos que entran en el bloque de correlaciones: los elegidos arriba
   (universo, ámbito y nivel de riesgo). Con los filtros por defecto, tu renta
   variable. */
function conjuntoCorr(){
  return universoActual().map(f => f.isin).filter(i => i !== "EUR" && SERIES[i]);
}

let corrActual = null;

/* Primero la respuesta —qué parejas están diversificando de mentira— y la
   matriz entera plegada debajo, que en el móvil no hay quien la lea. */
function pintarCorrelaciones(){
  const cont = el("parejas-wrap"), det = el("an-matriz");
  if (!cont) return;

  if (estadoAn.universo === TODO_CAT){
    corrActual = null;
    det.querySelector("summary").textContent = "Matriz completa";
    el("corr-wrap").innerHTML = "";
    cont.innerHTML = '<div class="vacio">Con todo el catálogo la matriz no se lee: elige una categoría arriba.</div>';
    return;
  }
  const isins = conjuntoCorr();
  det.querySelector("summary").textContent =
    `Matriz completa (${isins.length} fondos, ${estadoAn.corrPer})`;
  el("corr-wrap").innerHTML = "";

  if (isins.length < 2){
    corrActual = null;
    cont.innerHTML = '<div class="vacio">Hacen falta al menos dos fondos.</div>';
    return;
  }

  const M = correlacion(isins, PERIODOS_CORR[estadoAn.corrPer] * 12);
  corrActual = {labs: isins.map(nombreDe), M};

  const filas = [];
  for (let a = 0; a < isins.length; a++)
    for (let b = a + 1; b < isins.length; b++)
      if (M[a][b] != null)
        filas.push({a:nombreDe(isins[a]), b:nombreDe(isins[b]),
                    ia:isins[a], ib:isins[b], r:M[a][b]});

  if (!filas.length){
    cont.innerHTML = '<div class="vacio">Sin histórico común suficiente.</div>';
  } else {
    filas.sort((x, y) => y.r - x.r);
    const top = filas.slice(0, 12);
    cont.innerHTML = tabla([
      {t:"Fondo", k:"a", fmt:(v,f)=>fondoLink(f.ia, v)},
      {t:"y", k:"b", fmt:(v,f)=>fondoLink(f.ib, v)},
      {t:"Correlación", k:"r",
       fmt:conBarra(top, "r", v => num(v, 2), n => n >= 0.8 ? "rgba(164,35,27,.20)" : "rgba(15,118,110,.16)")}
    ], top);
  }

  if (det.open) pintarMatriz();
}

function pintarMatriz(){
  const wrap = el("corr-wrap");
  if (!corrActual){ wrap.innerHTML = ""; return; }
  const n = corrActual.labs.length;
  const alto = Math.max(H(380,420), Math.min(H(620,820), 30*Math.max(n,10)));
  wrap.innerHTML = grafDiv("g-corr", alto);
  pintarHeatmap("g-corr", corrActual.labs, corrActual.M, alto);
}

/* En lugar de la tabla de z-scores de todo el catálogo: la lista corta de los
   que van por detrás de su categoría, en puntos de rentabilidad, que es como se
   pregunta. La nota al lado separa al buen fondo que pasa una mala racha del
   que lleva años haciéndolo peor. */
const PERIODOS_REZ = {"YTD":"ytd", "6 meses":"ret_month_6", "1 año":"ret_year_1", "3 años":"ret_year_3",
                      "5 años":"ret_year_5", "7 años":"ret_year_7"};

function pintarRezagados(){
  const cont = el("rez-wrap");
  if (!cont) return;
  const k = PERIODOS_REZ[estadoAn.rez], todo = esAgrupado();
  const C = todo ? null : datosCategoria(), m = todo ? null : C.med[k];

  // Cada fondo frente a la mediana de su propia categoría.
  const filas = universoActual()
    .map(f => filaDe(f.isin))
    .filter(f => f && f.isin !== "EUR" && vale(f[k]) && vale(medDe(f, k)) && f[k] < medDe(f, k))
    .map(f => Object.assign({}, f, {dif: f[k] - medDe(f, k)}))
    .sort((a, b) => a.dif - b.dif)
    .slice(0, 10);

  if (!filas.length){
    cont.innerHTML = '<div class="vacio">Ningún fondo de esta selección va por detrás de su categoría en este periodo.</div>';
    return;
  }
  cont.innerHTML =
    (todo ? `<p class="nota">Cada fondo, frente a la mediana de su propia categoría en ${esc(estadoAn.rez)}.</p>`
          : vale(m) ? `<p class="nota">Mediana de los ${C.n} fondos de ${esc(C.cat)} en ${esc(estadoAn.rez)}: <b>${pct(m, 2)}</b>.</p>` : "") +
    tabla([
      {t:"Fondo", k:"nombre_fondo", fmt:(v, r) => puntoDe(r.isin) + fondoLink(r.isin, v)},
      {t:"Retorno", k:k, fmt:v => pct(v, 2)},
      {t:"Frente a la categoría", k:"dif",
       fmt:conBarra(filas, "dif", v => '<b style="color:var(--neg-osc)">' + difPP(v) + '</b>', tinteSigno)},
      {t:"Caída actual", k:"current_drawdown", fmt:v => pct(v, 2)},
      {t:"Nota", k:"nota", fmt:fmtNota, style:estiloNota()},
      {t:"En cartera", k:"Posición", fmt:v => v ? conf(eur(v, 0)) : "—"},
    ], filas);
}

