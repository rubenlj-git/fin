// ═══════════════════════ 2 · BACKTEST ═══════════════════════
/* Eran tres pestañas —Backtest, Ejemplos y Proyección— que contestaban a la
   misma pregunta desde tres sitios: cómo se comporta la cartera. Aquí van
   juntas y en ese orden: lo que ha hecho, cómo queda frente a las carteras
   modelo y lo que puede pasar. Arriba lo que responde de un vistazo; plegado
   lo que sólo se mira de vez en cuando. */
const PERIODOS_CA = {"YTD":"ytd","1 año":1,"2 años":2,"3 años":3,"4 años":4,"5 años":5,"Todo":"todo"};
const MIA = "Cartera actual";
const DETALLES_CA = ["Por categoría", "Por nivel de riesgo", "Renta variable por objetivo"];
let estadoCa = {vista:"Rentabilidad", periodo:"Todo", modelo:true, detalle:"Por categoría"};

/* Cada cartera con su trazo: las de la escala de riesgo en un degradado de la
   más tranquila a la más movida, las de renta variable pura a trazos y la tuya
   en rojo. Así siete líneas se leen como una escalera y no como una madeja. */
const COL_ESCALA = ["#4c78a8", "#4c9a8e", "#c9a227", "#cc6c17", "#96631a"];
const COL_INDEXADA = ["#9e71d0", "#7b6cf6"];
function trazoCartera(nombre){
  const cs = D.ejemplos.carteras, c = cs.find(x => x.nombre === nombre);
  if (!c || c.tipo === "actual") return {color:"#b3261e", width:2.6};
  const k = cs.filter(x => x.tipo === c.tipo).indexOf(c);
  return c.tipo === "escala"
    ? {color:COL_ESCALA[k % COL_ESCALA.length], width:1.5}
    : {color:COL_INDEXADA[k % COL_INDEXADA.length], width:1.5, dash:"dash"};
}

/* Rentabilidad de una cartera por periodo, sobre la serie de la comparativa.
   Por fecha y no contando filas, igual que retornos() en calculos.py. */
function retornosCartera(nombre){
  const C = D.ejemplos.comparativa, s = C.series[nombre], F = C.fechas;
  if (!s) return {};
  const n = F.length - 1, hoy = F[n];
  const en = iso => {                       // el último valor en esa fecha o antes
    if (F[0] > iso) return null;
    let lo = 0, hi = n;
    while (lo < hi){ const m = (lo + hi + 1) >> 1; if (F[m] <= iso) lo = m; else hi = m - 1; }
    return s[lo];
  };
  const meses = k => restaMeses(hoy, k);
  const total = v0 => v0 ? s[n] / v0 - 1 : null;
  const anual = (v0, a) => v0 ? Math.pow(s[n] / v0, 1 / a) - 1 : null;
  return {
    r1:total(en(meses(1))), r3:total(en(meses(3))), r6:total(en(meses(6))),
    ytd:total(en((+hoy.slice(0, 4) - 1) + "-12-31")),
    a1:total(en(restaAnios(hoy, 1))),
    a3:anual(en(restaAnios(hoy, 3)), 3), a5:anual(en(restaAnios(hoy, 5)), 5),
  };
}

/* Los fondos en filas, agrupados por bloque con su subtotal, y una columna por
   cartera: la escalera se ve de un vistazo. Antes eran siete desplegables, uno
   por cartera, y para comparar dos había que abrir los dos. */
function tablaComposicion(){
  const cs = D.ejemplos.carteras, fondos = {};
  cs.forEach(c => c.posiciones.forEach(p => {
    const f = fondos[p.isin] ||= {isin:p.isin, fondo:p.fondo, bloque:p.bloque, w:{}};
    f.w[c.id] = p.perc;
  }));
  const lista = Object.values(fondos);
  const orden = [...new Set(D.orden.categorias.map(c => c.startsWith("Renta variable") ? "Renta variable" : c))];
  const bloques = orden.concat([...new Set(lista.map(f => f.bloque))].filter(b => !orden.includes(b)))
                       .filter(b => lista.some(f => f.bloque === b));
  const celda = v => v ? num(v, 1) + " %" : '<span style="color:var(--tinta-3)">—</span>';

  const th = '<th>Fondo</th>' + cs.map(c =>
    `<th style="white-space:normal;min-width:86px">${esc(c.nombre)}</th>`).join("");
  const tr = bloques.map(b => {
    const fs = lista.filter(f => f.bloque === b)
      .sort((x, y) => Math.max(...Object.values(y.w)) - Math.max(...Object.values(x.w)));
    const sub = cs.map(c => fs.reduce((a, f) => a + (f.w[c.id] || 0), 0));
    return `<tr style="background:var(--gris);font-weight:700"><td>${esc(b)}</td>` +
             sub.map(v => `<td class="num">${celda(v)}</td>`).join("") + '</tr>' +
           fs.map(f => `<tr><td>${fondoLink(f.isin, f.fondo)}</td>` +
             cs.map(c => `<td class="num">${celda(f.w[c.id])}</td>`).join("") + '</tr>').join("");
  }).join("");
  return `<div class="tabla-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

/* Una barra por cartera, partida según el reparto elegido. */
function pintarDetalleCarteras(){
  const cs = [...D.ejemplos.carteras].reverse();      // Plotly pinta de abajo arriba
  const v = estadoCa.detalle;
  let claves, valor, color;
  if (v === "Por nivel de riesgo"){
    claves = D.orden.riesgo_etiquetado;
    valor = (c, k) => (c.donut.find(d => d.riesgo === k) || {}).peso || 0;
    color = k => D.colores.riesgo_etiquetado[k];
  } else {
    const campo = v === "Por categoría" ? "por_bloque" : "rv_por_objetivo";
    const cats = D.orden.categorias;
    claves = campo === "por_bloque"
      ? [...new Set(cats.map(c => c.startsWith("Renta variable") ? "Renta variable" : c))]
      : cats.filter(c => c.startsWith("Renta variable"));
    valor = (c, k) => c[campo][k] || 0;
    color = k => D.colores.categoria[k] || "#9aa5a3";
  }
  const corto = k => k.replace(/^Renta variable (?=.)/, "RV ");
  const trazas = claves.filter(k => cs.some(c => valor(c, k) > 0)).map(k => ({
    type:"bar", orientation:"h", name:corto(k),
    y:cs.map(c => c.nombre), x:cs.map(c => valor(c, k)),
    marker:{color:color(k), line:{color:varCSS("--papel"), width:1}},
    hovertemplate:"<b>%{y}</b><br>" + esc(k) + ": %{x:.1%}<extra></extra>"
  }));

  const L = BASE_LAYOUT();
  L.barmode = "stack"; L.hovermode = "closest";
  L.xaxis = {tickformat:".0%", range:[0, 1], showgrid:true};
  L.yaxis = {automargin:true, showgrid:false, tickfont:{size: movil()?9:11}};
  L.margin = {l: movil()?4:8, r:12, t:10, b:30};
  L.showlegend = true;
  L.legend = {orientation:"h", y:-0.12, x:0, font:{size: movil()?9:11}, traceorder:"normal"};
  pintar("g-ca-det", trazas, L);
}

/* "Qué puede pasar" —la proyección por remuestreo— está apagada: no se usaba.
   El código sigue entero más abajo. Para volver a enseñarla, poner esto a true
   aquí y CON_PROYECCION a True en src/payload.py, que es quien calcula los mil
   caminos. */
const VER_PROYECCION = false;

/* Lo plegado se dibuja al abrirlo, no antes: Plotly dentro de un <details>
   cerrado mide cero de ancho. Con temporizador y no con requestAnimationFrame,
   que no corre si la pestaña del navegador está en segundo plano. */
function alAbrir(id, pinta){
  const d = el(id);
  if (!d) return;
  d.addEventListener("toggle", () => {
    if (!d.open) return;
    if (!d.dataset.pintado){ pinta(); d.dataset.pintado = "1"; }
    setTimeout(() => d.querySelectorAll(".js-plotly-plot").forEach(g => Plotly.Plots.resize(g)), 0);
  });
}

function tarjetasCaidas(tops){
  return (tops || []).slice(0, 3).map((r, i) => `
    <div class="tarjeta" style="border-left-color:${COL_DD[i%3]}">
      <span class="et">Caída #${i+1}</span>
      <strong class="vl" style="color:${COL_DD[i%3]}">${pct(r.max_drawdown,2)}</strong>
      <div style="margin-top:5px;font-size:.75rem;color:var(--tinta-2)">${fecha(r.start)} → ${fecha(r.trough)} → ${r.recovery?fecha(r.recovery):"pendiente"}</div>
      <div style="font-size:.72rem;color:var(--tinta-3)">${r.days_to_recover!=null?num(r.days_to_recover,0)+" días":"sin recuperar"}</div>
    </div>`).join("");
}

/* ─────────────── Simular una cartera ───────────────
   Una cartera inventada con fondos del catálogo y los pesos que se pongan,
   calculada aquí con los precios que ya van en el informe. Pesos constantes:
   cada día se reequilibra a los pesos elegidos, como el resto del Backtest.
   Sólo se usa el periodo en que TODOS los fondos tienen datos —desde el del
   fondo más joven—: no se rellena nada con la media de la categoría. Se compara
   con tu cartera en ese mismo periodo. Se guarda en el navegador. */
const CLAVE_SIM = "finanzas-sim", MAX_SIM = Math.max(12,FONDOS.length);
let simCartera = [];                       // [{isin, w}], w en %
let simVista = "Rentabilidad", simBase = [];
const posicionesSim = g => Array.isArray(g) ? g.filter(x => x && Object.hasOwn(SERIES,x.isin) &&
  Number.isFinite(x.w) && x.w>=0).slice(0,MAX_SIM) : [];
try {
  const g = JSON.parse(localStorage.getItem(CLAVE_SIM) || "[]");
  simCartera=posicionesSim(g);
  simBase=posicionesSim(JSON.parse(localStorage.getItem(CLAVE_SIM+"-original") || "[]"));
} catch(e){}
function guardarSim(){
  try {
    localStorage.setItem(CLAVE_SIM,JSON.stringify(simCartera));
    localStorage.setItem(CLAVE_SIM+"-original",JSON.stringify(simBase));
  } catch(e){avisoInv("No se pudo guardar la simulación en este navegador.");}
}
const primerDato = isin => SERIES[isin].findIndex(v => v != null && v > 0);

/* La evolución de la cartera simulada, base 100, desde que todos tienen datos. */
function calcularSim(items){
  const tot = items.reduce((a, x) => a + x.w, 0);
  if (!items.length || !(tot > 0)) return null;
  const act = items.filter(x => x.w > 0);
  const S = act.map(x => SERIES[x.isin]), W = act.map(x => x.w / tot);
  const i0 = Math.max(...act.map(x => { const k = primerDato(x.isin); return k < 0 ? FECHAS.length : k; }));
  if (i0 >= FECHAS.length - 60) return {corto: true};
  const nav = [100];
  for (let t = i0 + 1; t < FECHAS.length; t++){
    let r = 0;
    for (let j = 0; j < S.length; j++){ const a = S[j][t - 1], b = S[j][t]; if (a > 0 && b != null) r += W[j] * (b / a - 1); }
    nav.push(nav[nav.length - 1] * (1 + r));
  }
  return {f: FECHAS.slice(i0), v: nav};
}

/* Rentabilidad anual, volatilidad (de cierres de mes, anualizada), peor caída y
   Sharpe de una serie de niveles con sus fechas. */
function metricasSerie(f, v){
  const n = v.length, anios = (Date.parse(f[n - 1]) - Date.parse(f[0])) / (365.25 * 86400000);
  const cagr = Math.pow(v[n - 1] / v[0], 1 / anios) - 1;
  // cierres de mes, sin el mes en curso mientras no cierre
  const ultimoCerrado = FECHAS[mesesCerrados().slice(-1)[0]].slice(0, 7);
  const mes = {};
  f.forEach((d, i) => { if (d.slice(0, 7) <= ultimoCerrado) mes[d.slice(0, 7)] = v[i]; });
  const cierres = Object.keys(mes).sort().map(k => mes[k]);
  const r = []; for (let i = 1; i < cierres.length; i++) r.push(cierres[i] / cierres[i - 1] - 1);
  let vol = null;
  if (r.length >= 12){
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    vol = Math.sqrt(r.reduce((a, b) => a + (b - m) * (b - m), 0) / (r.length - 1) * 12);
  }
  let pico = v[0], mdd = 0;
  const dd = v.map(x => { if (x > pico) pico = x; mdd = Math.min(mdd, x / pico - 1); return x / pico - 1; });
  return {anios, total: v[n - 1] / v[0] - 1, cagr, vol, mdd, sharpe: vol > 0 ? cagr / vol : null, dd};
}

function iniciarSimulador(){
  const wrap = el("sim-wrap");
  if (!wrap || wrap.dataset.listo) return;
  wrap.dataset.listo = "1";
  const estiloW = "font:inherit;width:78px;padding:5px 7px;border:1px solid var(--linea);border-radius:6px;background:var(--papel);color:var(--tinta)";
  wrap.innerHTML =
    `<p class="nota">Elige activos y ajusta sus pesos. Se mantienen constantes desde que todos tienen datos. La simulación y su referencia se guardan en este navegador. Al añadir un activo se igualan los pesos y al quitarlo se conserva la proporción entre los demás.</p>
     <div class="cmp-busca"><input id="sim-busca" type="search" autocomplete="off" placeholder="Añadir un fondo — escribe parte del nombre o el ISIN" aria-label="Buscar un fondo para la simulación"><ul id="sim-lista" role="listbox" hidden></ul></div>
     <div id="sim-filas"></div>
     <div id="sim-barra" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0">
       <button type="button" class="chip" id="sim-igualar" style="cursor:pointer;font-family:inherit">Igualar pesos</button>
       <button type="button" class="chip" id="sim-norm" style="cursor:pointer;font-family:inherit">Sumar 100 %</button>
       <button type="button" class="chip" id="sim-vaciar" style="cursor:pointer;font-family:inherit">Vaciar</button>
       <span class="nota" id="sim-suma" style="margin:0"></span>
     </div>
     <div id="sim-res"></div>`;

  const filas = el("sim-filas"), caja = el("sim-busca"), lista = el("sim-lista");
  const suma = () => simCartera.reduce((a, x) => a + x.w, 0);

  const pintarFilas = () => {
    filas.innerHTML = simCartera.map((x, i) => {
      const f = porIsin[x.isin] || {}, k = primerDato(x.isin);
      return `<div style="display:grid;grid-template-columns:1fr 100px auto;gap:8px;align-items:center;margin:6px 0">
        <span>${fondoLink(x.isin, nombreDe(x.isin))}<small style="display:block;color:var(--tinta-3)">${esc(f.categoria || "")} · datos desde ${fecha(FECHAS[k])}</small>${botonInv("sustituir","Sustituir",i)}</span>
        <label style="display:inline-flex;gap:4px;align-items:center"><input class="sim-w" aria-label="Peso en porcentaje de ${esc(nombreDe(x.isin))}" data-i="${i}" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${+x.w.toFixed(2)}" style="${estiloW}"> %</label>
        <button type="button" class="chip" data-quita="${i}" style="cursor:pointer;font-family:inherit" aria-label="Quitar ${esc(nombreDe(x.isin))}">×</button></div>`;
    }).join("");
  };

  const pintarRes = () => {
    el("sim-suma").textContent = simCartera.length ? `Suma ${num(suma(), 1)} %` + (Math.abs(suma() - 100) > 0.05 ? " · se calcula sobre el total puesto" : "") : "";
    const res = el("sim-res"), sim = calcularSim(simCartera);
    purgarGraf("g-sim");
    if (!simCartera.length){ res.innerHTML = ""; return; }
    if (!sim){ res.innerHTML = '<div class="vacio">Pon un peso mayor que cero a algún fondo.</div>'; return; }
    if (sim.corto){ res.innerHTML = '<div class="vacio">Alguno de los fondos tiene menos de dos meses de historia: no hay periodo común que simular.</div>'; return; }

    const N = simBase.length ? calcularSim(simBase) : D.backtest.cartera?.nav;
    const mia = N?.f?.length ? alinearSimulacion(sim,N) : null;
    if (sim.f.length<=60){ res.innerHTML=sinInv("El período común con la referencia es demasiado corto.");return; }
    const M = [["Cartera simulada", metricasSerie(sim.f, sim.v), true]];
    if (mia) M.push([simBase.length?"Original":"Tu cartera", metricasSerie(mia.f, mia.v), false]);
    const cols = [
      {t:"", k:"n", fmt:(v, f) => f.sim ? "<b>" + esc(v) + "</b>" : esc(v)},
      {t:"Total", k:"total", fmt:v => pct(v, 1)}, {t:"Anual", k:"cagr", fmt:v => pct(v, 2)},
      {t:"Volatilidad", k:"vol", fmt:v => pct(v, 2)}, {t:"Máx. caída", k:"mdd", fmt:v => pct(v, 2)},
      {t:"Rent. ÷ vol.", k:"sharpe", fmt:v => num(v, 2)}];
    res.innerHTML = (simBase.length && !mia ? sinInv("El original no tiene histórico común suficiente. Solo se muestra la simulación actual.") : "") +
      `<p class="nota">Periodo común: del ${fecha(sim.f[0])} al ${fecha(sim.f[sim.f.length - 1])} (${num(M[0][1].anios, 1)} años).</p>` +
      tabla(cols, M.map(([n, m, s]) => Object.assign({n, sim: s}, m))) +
      selector("sel-sim-vista", ["Rentabilidad", "Caídas"], simVista, "Ver") + grafDiv("g-sim", H(300, 420));

    const L = BASE_LAYOUT(); L.showlegend = true; L.legend = {orientation:"h", y:-0.16, x:0, font:{size: movil() ? 9 : 11}};
    const caidas = simVista === "Caídas";
    L.yaxis = Object.assign({}, L.yaxis, caidas ? {tickformat:".0%"} : {title:{text:"Base 100"}});
    const traza = (nombre, f, v, dd, color, dash) => ({x:f, y: caidas ? dd : v, name:nombre, type:"scatter", mode:"lines",
      line:{color, width: dash ? 1.6 : 2.2, dash}, hovertemplate: caidas ? "%{y:.1%}<extra>" + nombre + "</extra>" : "%{y:.1f}<extra>" + nombre + "</extra>"});
    const datos = [traza("Cartera simulada", sim.f, sim.v, M[0][1].dd, "#0f766e")];
    if (M[1]) datos.push(traza(M[1][0], mia.f, mia.v, M[1][1].dd, "#8a9898", "dot"));
    pintar("g-sim", datos, L);
    alSeleccionar("sel-sim-vista", v => { simVista = v; pintarRes(); });
  };

  const recalcularTodo = () => { guardarSim(); pintarRes(); };
  const repartirIgual = () => { simCartera.forEach(x => x.w = 100 / simCartera.length); };

  // buscador: todo el catálogo con precios, sin acentos y por palabras
  const disponibles = () => FONDOS.filter(f => SERIES[f.isin] && f.isin !== "EUR" && !simCartera.some(x => x.isin === f.isin))
    .map(f => ({f, clave: normal(nombreDe(f.isin) + " " + f.isin)}));
  const sugerir = () => {
    const palabras = normal(caja.value.trim()).split(/\s+/).filter(Boolean);
    const hits = disponibles().filter(d => palabras.every(p => d.clave.includes(p)));
    lista.innerHTML = simCartera.length >= MAX_SIM ? `<li aria-disabled="true"><span>Máximo ${MAX_SIM} fondos.</span></li>`
      : hits.length ? hits.slice(0, 20).map(({f}) => `<li role="option" data-isin="${esc(f.isin)}">${esc(nombreDe(f.isin))}<span>${esc(f.isin)}${f.categoria ? "  ·  " + esc(f.categoria) : ""}</span></li>`).join("") +
        (hits.length > 20 ? `<li aria-disabled="true"><span>y ${hits.length - 20} más: afina la búsqueda</span></li>` : "")
      : '<li aria-disabled="true"><span>Ningún fondo con ese nombre o ISIN.</span></li>';
    lista.hidden = false;
  };
  const anadir = isin => {
    if (simCartera.length >= MAX_SIM) return;
    simCartera.push({isin, w: 0}); repartirIgual();
    caja.value = ""; lista.hidden = true; pintarFilas(); recalcularTodo();
  };
  caja.addEventListener("focus", sugerir);
  caja.addEventListener("input", sugerir);
  caja.addEventListener("blur", () => setTimeout(() => { lista.hidden = true; }, 150));
  caja.addEventListener("keydown", e => {
    if (e.key === "Escape"){ lista.hidden = true; return; }
    if (e.key !== "Enter") return;
    const p = lista.querySelector("li[data-isin]"); if (p) anadir(p.dataset.isin);
  });
  lista.addEventListener("mousedown", e => { const li = e.target.closest("li[data-isin]"); if (!li) return; e.preventDefault(); anadir(li.dataset.isin); });

  filas.addEventListener("input", e => {
    const c = e.target.closest(".sim-w"); if (!c) return;
    const v = parseFloat(String(c.value).replace(",", "."));
    simCartera[+c.dataset.i].w = isFinite(v) ? Math.min(100, Math.max(0, v)) : 0;
    recalcularTodo();
  });
  filas.addEventListener("click", e => {
    const b = e.target.closest("button[data-quita]"); if (!b) return;
    simCartera.splice(+b.dataset.quita, 1);
    const restante=suma();
    if (restante>0) simCartera.forEach(x=>x.w=100*x.w/restante);
    pintarFilas(); recalcularTodo();
  });
  el("sim-igualar").addEventListener("click", () => { repartirIgual(); pintarFilas(); recalcularTodo(); });
  el("sim-norm").addEventListener("click", () => {
    const t = suma(); if (t > 0) simCartera.forEach(x => x.w = x.w / t * 100);
    pintarFilas(); recalcularTodo();
  });
  el("sim-vaciar").addEventListener("click", () => { simCartera = []; simBase=[]; pintarFilas(); recalcularTodo(); });

  pintarFilas(); pintarRes();
}

function renderBacktest(){
  const B = D.backtest, E = D.ejemplos, hay = !!B.cartera;
  const nModelos = E.carteras.filter(c => c.tipo !== "actual").length;

  const sub = (k, titulo, idg, idc) => !B[k]
    ? `<h3>${esc(titulo)}</h3><div class="vacio">No hay posiciones para calcular este drawdown.</div>`
    : `<h3>${esc(titulo)}</h3>${metricasBt(B[k])}${grafDiv(idg, H(320,450))}<div class="tarjetas" id="${idc}"></div>`;

  el("tab-backtest").innerHTML = `
    <details class="plegable menor" id="ca-sim"><summary>Simular una cartera</summary>
    <div class="inv-acciones">${botonesSim()}</div><div id="sim-wrap"></div></details>
    <div class="toc">
      <a href="#ca-pasado">${hay ? "Cómo lo ha hecho" : "Las carteras modelo"}</a>
      <a href="#ca-modelo">Frente a las carteras modelo</a>
      ${VER_PROYECCION ? '<a href="#ca-futuro">Qué puede pasar</a>' : ""}
    </div>

    <h2 id="ca-pasado" class="ancla">${hay ? "Cómo lo ha hecho" : "Las carteras modelo"}</h2>
    ${hay ? `<p class="nota">La cartera de hoy, con sus pesos de hoy, llevada hacia atrás. Los activos que no llegan a ${PRIMER_ANIO} se rellenan con la media de otros de su misma categoría (o, si no hay, de su mismo bloque: renta variable o lo demás) y volatilidad parecida; sin eso el histórico se quedaría en lo que lleva el más joven.</p>
    ${metricasBt(B.cartera)}`
    : `<p class="nota">Compara las carteras modelo, <a href="#cartera">sube la tuya</a> o crea una con el simulador de arriba.</p>`}
    ${selector("sel-ca-vista", ["Rentabilidad", "Caídas"], estadoCa.vista, "Ver")}
    ${selector("sel-ca-per", Object.keys(PERIODOS_CA), estadoCa.periodo, "Periodo")}
    ${hay ? `<label class="chk" style="margin-bottom:10px"><input type="checkbox" id="chk-ca-modelo"${estadoCa.modelo ? " checked" : ""}> Con las carteras modelo</label>` : ""}
    ${grafDiv("g-ca", H(360,500))}
    ${hay ? `<h3>Las tres peores caídas</h3>
    <div class="tarjetas">${tarjetasCaidas(B.cartera.drawdowns)}</div>

    <details class="plegable menor">
      <summary>Todas las caídas</summary>
      <div>${tablaDrawdowns(B.cartera.drawdowns)}</div>
    </details>
    <details class="plegable menor" id="ca-rvrf">
      <summary>Renta variable y lo demás por separado</summary>
      <div>
        ${sub("rv", "Renta variable", "g-rv-dd", "c-rv-dd")}
        ${sub("rf", "Todo lo demás", "g-rf-dd", "c-rf-dd")}
      </div>
    </details>` : ""}
    <details class="plegable menor" id="ca-covid">
      <summary>Caída de cada fondo en el Covid</summary>
      <div><p class="nota">Histórico real, sin proxy.</p><div id="covid-wrap"></div></div>
    </details>

    <h2 id="ca-modelo" class="ancla">Frente a las carteras modelo</h2>
    <p class="nota">${nModelos
      ? `${nModelos} carteras modelo${hay ? ", calculadas igual que la tuya" : ""}: pesos fijos, reequilibradas cada día, y el mismo relleno para los activos jóvenes. No son una recomendación: son la vara de medir. Todas sobre la misma ventana; son las líneas del gráfico de arriba.`
      : `No hay carteras modelo con las que comparar. Se añaden en <code>config/carteras_modelo.csv</code> (mira el LEEME.md) al generar la web.`}</p>
    <h3>Rentabilidad y riesgo</h3>
    <p class="nota">Hasta un año, rentabilidad total; a 3 y 5 años, anualizada. Volatilidad y máxima caída, de todo el histórico.</p>
    <div id="ca-tabla"></div>
    <h3>Composición</h3>
    <div id="ca-comp"></div>
    <h3>En detalle</h3>
    ${selector("sel-ca-det", DETALLES_CA, estadoCa.detalle, "Reparto")}
    ${grafDiv("g-ca-det", H(360, 400))}

    ${VER_PROYECCION ? '<h2 id="ca-futuro" class="ancla">Qué puede pasar</h2><div id="ca-proy"></div>' : ""}`;

  alSeleccionar("sel-ca-vista", v => { estadoCa.vista = v; pintarGraficoCartera(); });
  alSeleccionar("sel-ca-per", v => { estadoCa.periodo = v; pintarGraficoCartera(); });
  if (hay) el("chk-ca-modelo").addEventListener("change", e => { estadoCa.modelo = e.target.checked; pintarGraficoCartera(); });
  pintarGraficoCartera();
  const detSim = el("ca-sim");
  detSim.addEventListener("toggle", () => {
    if (!detSim.open) return;
    iniciarSimulador();
    setTimeout(() => { const g = el("g-sim"); if (g) Plotly.Plots.resize(g); }, 0);
  });

  // las cifras de cada cartera, una fila cada una
  const P = (t, k) => ({t, k, fmt:v => pct(v, 2), style:heatmapEstilo(filas, k)});
  const filas = E.carteras.map(c => Object.assign({
    nombre:c.nombre, mia:c.tipo === "actual", rv:c.rv,
    vol:c.backtest.vol, mdd:c.backtest.mdd,
    rr: c.backtest.vol > 0 ? c.backtest.cagr / c.backtest.vol : null,
  }, retornosCartera(c.nombre)));
  el("ca-tabla").innerHTML = tabla([
    {t:"Cartera", k:"nombre", fmt:(v, f) => f.mia ? "<b>" + esc(v) + "</b>" : esc(v)},
    {t:"Renta variable", k:"rv", fmt:conBarra(filas, "rv", v => pct(v, 0))},
    P("1 mes","r1"), P("3 meses","r3"), P("6 meses","r6"), P("YTD","ytd"),
    P("1 año","a1"), P("3 años *","a3"), P("5 años *","a5"),
    {t:"Volatilidad", k:"vol", fmt:v => pct(v, 2)},
    {t:"Máx. caída", k:"mdd", fmt:v => pct(v, 2)},
    {t:"Rent. ÷ volatilidad", k:"rr", fmt:v => num(v, 2)},
  ], filas);

  el("ca-comp").innerHTML = tablaComposicion();
  if (E.carteras.length){
    const comp = el("ca-comp");
    comp.insertAdjacentHTML("afterbegin", `<select aria-label="Composición de la cartera">
      ${E.carteras.map((c,i) => `<option value="${i}">${esc(c.nombre)}</option>`).join("")}</select>`);
    const elegir = () => {
      const col = Number(comp.querySelector("select").value) + 1;
      comp.querySelectorAll("tr").forEach(fila => {
        [...fila.cells].forEach((celda,i) => celda.classList.toggle("otra-cartera", i > 0 && i !== col));
        fila.classList.toggle("sin-peso", fila.cells[col].textContent.trim() === "—");
      });
    };
    comp.querySelector("select").onchange = elegir;
    elegir();
  }
  alSeleccionar("sel-ca-det", v => { estadoCa.detalle = v; pintarDetalleCarteras(); });
  pintarDetalleCarteras();

  // lo plegado
  if (hay) alAbrir("ca-rvrf", () => {
    if (B.rv) pintarDrawdown("g-rv-dd", "c-rv-dd", B.rv.nav, B.rv.drawdowns, "Caídas de la renta variable");
    if (B.rf) pintarDrawdown("g-rf-dd", "c-rf-dd", B.rf.nav, B.rf.drawdowns, "Caídas de todo lo demás");
  });
  alAbrir("ca-covid", pintarCovid);
  if (VER_PROYECCION) renderProyeccion();
}

/* Un gráfico para las dos preguntas del pasado —cuánto ha ganado y cuánto ha
   caído—, con las carteras modelo de fondo para que las cifras tengan escala.
   Sale de la comparativa, que ya trae las seis series alineadas. */
function pintarGraficoCartera(){
  const C = D.ejemplos.comparativa;
  const p = PERIODOS_CA[estadoCa.periodo];
  const hoy = C.fechas[C.fechas.length-1];
  let desde = C.fechas[0];
  if (p === "ytd") desde = hoy.slice(0,4) + "-01-01";
  else if (p !== "todo") desde = restaAnios(hoy, p);
  let i0 = C.fechas.findIndex(f => f >= desde);
  if (i0 < 0) i0 = 0;

  const x = C.fechas.slice(i0);
  const caidas = estadoCa.vista === "Caídas";
  const conModelos = estadoCa.modelo || !D.backtest.cartera;
  const trazas = Object.keys(C.series).filter(n => n === MIA || conModelos).map(n => {
    const mia = n === MIA, s = C.series[n];
    let y;
    if (caidas){
      // La caída es contra el máximo de toda la historia, no del periodo.
      let pico = -Infinity;
      y = s.map(v => { if (v == null) return null; if (v > pico) pico = v; return v / pico - 1; }).slice(i0);
    } else {
      const t = s.slice(i0), base = t.find(v => v != null);
      if (base == null) return null;
      y = t.map(v => v == null ? null : v / base * 100);
    }
    return {x, y, name:n, type:"scatter", mode:"lines",
            line:trazoCartera(n),
            hovertemplate:(caidas ? "%{y:.1%}" : "%{y:.1f}") + "<extra>" + esc(n) + "</extra>"};
  }).filter(Boolean);
  if (!trazas.length) return sinGrafico("g-ca", "No hay histórico suficiente para este periodo.");
  trazas.sort((a, b) => (a.name === MIA) - (b.name === MIA));     // la tuya, encima

  const L = BASE_LAYOUT();
  L.title = {text:(caidas ? "Caída desde máximos" : "Rentabilidad, base 100") + " · " + estadoCa.periodo,
             font:{size: movil()?11:14}};
  L.yaxis.title = {text: caidas ? "Desde máximos" : "Base 100"};
  if (caidas) L.yaxis.tickformat = ".0%";
  L.hovermode = "closest";
  L.showlegend = true;
  L.legend = {orientation:"h", yanchor:"top", y:-0.16, xanchor:"center", x:.5, font:{size: movil()?8:10}};
  L.margin.b = movil() ? 90 : 110;
  pintar("g-ca", trazas, L);
}

function pintarCovid(){
  const B = D.backtest, wrap = el("covid-wrap");
  if (!B.covid.length){
    wrap.innerHTML = `<div class="vacio">No hay histórico real suficiente en la ventana Covid.</div>`;
    return;
  }
  const c = [...B.covid].sort((a,b) => (b["Caída Covid"]||0) - (a["Caída Covid"]||0));
  wrap.innerHTML = grafDiv("g-covid", Math.max(H(320,420), 26*c.length + 110));
  barrasH("g-covid", c, {
    grupo: r => r.categoria,
    x: r => r["Caída Covid"], y: r => r.nombre_fondo || r.isin,
    custom: r => [r["Pico Covid"], r["Valle Covid"], r["VL pico"], r["VL valle"], r["Días pico-valle"]],
    colores: D.colores.categoria,
    titulo: "Caída pico-valle por fondo durante el shock Covid",
    xtitulo: "Caída pico-valle", xformato: ".0%",
    hover: "<b>%{y}</b><br>Caída: %{x:.1%}<br>Pico: %{customdata[0]}<br>Valle: %{customdata[1]}<br>VL pico: %{customdata[2]:.2f}<br>VL valle: %{customdata[3]:.2f}<br>Días: %{customdata[4]:.0f}<extra></extra>"
  });
}

// ─────────────────── Cartera · qué puede pasar ───────────────────
/* Los mil caminos llegan en crudo y no ya resumidos en escenarios porque el
   escenario malo depende de cuánto aportes: no es lo mismo que la mala racha
   caiga el primer año, cuando aún hay poco dentro, que el último. */

let estadoPr = {aporte: 300};
const COL_ESC = ["#b3261e", "#96631a", "#0f766e", "#1f8f55"];

function percentil(ordenado, p){
  const i = Math.round(p / 100 * (ordenado.length - 1));
  return ordenado[Math.min(ordenado.length - 1, Math.max(0, i))];
}

/* Recorre los mil caminos aplicando la aportación mensual y devuelve, para
   cada mes, el percentil de cada escenario. */
function simular(aporte){
  const R = D.proyeccion, k = 1 / R.escala;
  const n = R.caminos.length, T = R.meses, E = R.escenarios.length;

  const V = new Float64Array(n).fill(R.valor_actual);
  const curvas = R.escenarios.map(() => [R.valor_actual]);
  const aportado = [R.valor_actual];
  const bajo = [0];

  for (let m = 0; m < T; m++){
    for (let i = 0; i < n; i++) V[i] = (V[i] + aporte) * (1 + R.caminos[i][m] * k);

    const ap = R.valor_actual + aporte * (m + 1);
    aportado.push(ap);

    const orden = Float64Array.from(V).sort();
    for (let j = 0; j < E; j++) curvas[j].push(percentil(orden, R.escenarios[j].pct));

    let c = 0;
    for (let i = 0; i < n; i++) if (V[i] < ap) c++;
    bajo.push(c / n);
  }
  return {curvas, aportado, bajo};
}

function renderProyeccion(){
  const R = D.proyeccion;
  const cont = el("ca-proy");
  if (!R){
    cont.innerHTML = '<div class="vacio">Hace falta más histórico para poder proyectar.</div>';
    return;
  }

  cont.innerHTML =
    '<p class="nota">Qué <em>puede</em> pasar con la cartera de hoy si no se toca nada: los mismos fondos, cada uno en su peso actual, reequilibrando con cada aportación. No predice nada — baraja la historia real de esta cartera en tiras de medio año y mira dónde acaban mil futuros posibles. Si los próximos años no se parecen a los pasados, esto no vale.</p>' +
    '<label class="chk">Ahorro mensual <input type="number" id="pr-aporte" value="' + estadoPr.aporte +
      '" min="0" step="50" style="width:110px;font:inherit;padding:4px 8px;border:1px solid var(--linea);border-radius:6px"> €</label>' +
    '<div class="tarjetas p4" id="pr-cards"></div>' +
    grafDiv("g-pr", H(340, 470)) +
    '<h3>Dónde acabas según el escenario</h3>' +
    '<p class="nota">«Malo» es el percentil 10: nueve de cada diez futuros simulados acaban mejor que ése. «Bueno» es el 90.</p>' +
    '<div id="pr-tabla"></div>' +
    '<details class="plegable menor"><summary>Crecimiento anualizado según la ventana</summary><div>' +
    '<p class="nota">La misma cartera y el mismo dinero, pero la respuesta cambia según el trozo de historia que se mire. Por eso la proyección no sale de un número suelto.</p>' +
    '<div id="pr-ventanas"></div>' +
    '<div id="pr-moviles"></div>' +
    '</div></details>';

  el("pr-aporte").addEventListener("input", e => {
    estadoPr.aporte = Math.max(0, +e.target.value || 0);
    pintarProyeccion();
  });

  pintarVentanas();
  pintarProyeccion();
}

function pintarVentanas(){
  const R = D.proyeccion;
  el("pr-ventanas").innerHTML = tabla([
    {t:"Ventana", k:"ventana", fmt:v=>esc(v)},
    {t:"Desde", k:"desde", fmt:v=>fecha(v)},
    {t:"Anualizado", k:"anualizado", fmt:v=>'<b>' + pct(v, 2) + '</b>'},
    {t:"Total", k:"total", fmt:v=>pct(v, 1)}
  ], R.ventanas);

  const m = R.moviles;
  el("pr-moviles").innerHTML = !m ? "" :
    '<h3>Y todas las ventanas de ' + m.anios + ' años que ha vivido de verdad</h3>' +
    '<p class="nota">' + num(m.n, 0) + ' arranques distintos, uno por cada día con histórico suficiente. Sin modelo ninguno: es lo que pasó.</p>' +
    '<div class="tarjetas">' +
      tarjeta("La peor", pct(m.peor, 2), tonoDe(m.peor)) +
      tarjeta("La mediana", pct(m.mediana, 2), tonoDe(m.mediana)) +
      tarjeta("La mejor", pct(m.mejor, 2), tonoDe(m.mejor)) +
      tarjeta("Peor caída real", pct(R.peor_caida, 1), "neg") +
    '</div>';
}

function pintarProyeccion(){
  const R = D.proyeccion, T = R.meses;
  const S = simular(estadoPr.aporte);
  const fin = T;

  el("pr-cards").innerHTML =
    tarjeta("Hoy", eur(R.valor_actual, 0), "neu") +
    tarjeta("Aportado en 10 años", eur(S.aportado[fin], 0), "neu") +
    tarjeta("Escenario medio", eur(S.curvas[2][fin], 0), tonoDe(S.curvas[2][fin] - S.aportado[fin])) +
    tarjeta("Acabar por debajo", pct(S.bajo[fin], 0), S.bajo[fin] > 0.2 ? "neg" : "pos");

  // ---- gráfico ----
  /* Un abanico, no cuatro líneas sueltas. La incertidumbre se lee mejor como
     una forma que se abre que como cuatro trazos que hay que cruzar con la
     leyenda: banda ancha del malo al bueno, banda estrecha dentro, mediana
     encima y lo aportado de referencia. */
  const x = [];
  for (let m = 0; m <= T; m++) x.push(m / 12);

  const borde = (y, nombre, relleno) => ({
    x, y, name: nombre, type:"scatter", mode:"lines", showlegend:false,
    line:{width:0}, hoverinfo:"skip",
    fill: relleno ? "tonexty" : undefined, fillcolor: relleno
  });

  const datos = [
    borde(S.curvas[0], "p10", null),                          // Malo
    borde(S.curvas[3], "p90", "rgba(15,118,110,.13)"),          // Bueno  -> banda ancha
    borde(S.curvas[1], "p25", null),                          // Medio-malo
    borde(S.curvas[2], "p50", "rgba(15,118,110,.22)"),          // Medio  -> banda estrecha
    {
      x, y: S.curvas[2], name: "Escenario medio", type:"scatter", mode:"lines",
      line:{color:"#0f766e", width:2.4},
      customdata: S.curvas[0].map((_, i) =>
        [S.curvas[0][i], S.curvas[1][i], S.curvas[3][i], S.aportado[i]]),
      hovertemplate:
        "<b>Medio: %{y:,.0f} €</b><br>" +
        "Bueno: %{customdata[2]:,.0f} €<br>" +
        "Medio-malo: %{customdata[1]:,.0f} €<br>" +
        "Malo: %{customdata[0]:,.0f} €<br>" +
        "Aportado: %{customdata[3]:,.0f} €<extra></extra>"
    },
    {
      x, y: S.aportado, name: "Lo que has puesto", type:"scatter", mode:"lines",
      line:{color:"#8a9898", width:1.6, dash:"dot"}, hoverinfo:"skip"
    }
  ];

  const L = BASE_LAYOUT();
  L.showlegend = true;
  L.legend = {orientation:"h", y:-0.18, x:0};
  L.hovermode = "x unified";
  L.xaxis.title = {text:"Años"};
  L.yaxis.title = {text:"Euros"};
  L.yaxis.tickformat = ",.0f";
  L.title = {text:"Mil futuros posibles: la banda es el 80 % central",
             font:{size: movil()?12:14}};
  pintar("g-pr", datos, L);

  // ---- tabla por horizonte ----
  const filas = R.horizontes.map(a => {
    const m = a * 12;
    const f = {anios: a, aportado: S.aportado[m], bajo: S.bajo[m]};
    R.escenarios.forEach((e, j) => { f["e" + j] = S.curvas[j][m]; });
    return f;
  });

  const cols = [
    {t:"Horizonte", k:"anios", fmt:v=>v + (v>1 ? " años" : " año")},
    {t:"Aportado", k:"aportado", fmt:v=>eur(v, 0)}
  ];
  R.escenarios.forEach((e, j) => cols.push({
    t: e.nombre, k: "e" + j,
    fmt: (v, f) => '<b style="color:' + COL_ESC[j] + '">' + eur(v, 0) + '</b>' +
                   '<br><span style="font-size:.72rem;color:var(--tinta-2)">' +
                   (v >= f.aportado ? "+" : "") + pct(v / f.aportado - 1, 0) + '</span>'
  }));
  cols.push({t:"Acabar por debajo", k:"bajo", fmt:v=>pct(v, 0)});

  el("pr-tabla").innerHTML = tabla(cols, filas);
}



/* Tres ámbitos, de más estrecho a más ancho. "Selección" es la hoja INDEX del
   Excel: el catálogo propio, entre lo que se tiene y todo lo que se descarga. */
const AMBITOS = ["En cartera", "Selección", "Todos"];
if (FONDOS.some(f=>f.lote)) AMBITOS.push("Nuevas altas");
const enAmbito = (f, a) =>
  a === "En cartera" ? (f["Posición"] || 0) > 0
  : a === "Selección" ? !!f.en_index
  : a === "Nuevas altas" ? ["100","250","Reposición"].includes(f.lote)
  : true;

/* ─────────────────── Fondos destacados ───────────────────
   Los fondos que se dibujan en color sobre el universo y que la tabla puede
   aislar. Antes eran un "Comparador" aparte, con su gráfico y sus tres tablas,
   que repetía lo que ya enseñaban la comparativa y la tabla del universo.

   No hay Alpha, Beta, R², Tracking Error ni Ratio de información: esos sólo
   existen CONTRA un índice de referencia, y no tenemos su serie de precios (de
   Finect sólo sacamos el nombre del índice de cada folleto, no sus valores). */

const CMP_MAX = 10;
/* Tonos elegidos por luminancia, no por gusto: todos caen en la banda que
   contrasta al menos 3:1 tanto con la página clara como con la oscura, así que
   ninguna serie se desvanece al cambiar de tema. */
const CMP_COLORES = ["#418ad2", "#cc6c17", "#26985f", "#d05e97", "#9e71d0",
                     "#2393a4", "#b8952a", "#c75f5f", "#6f8fd9", "#5f9e5a"];

/* Los índices de fin de mes, quitando el mes en curso mientras no cierre. */
let MESES_OK = null;
function mesesCerrados(){
  if (MESES_OK) return MESES_OK;
  const idx = mesesIdx().slice();
  const d = new Date(FECHAS[idx[idx.length-1]] + "T00:00:00Z");
  const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  while (fin.getUTCDay() === 0 || fin.getUTCDay() === 6) fin.setUTCDate(fin.getUTCDate() - 1);
  if (d < fin) idx.pop();
  MESES_OK = idx;
  return MESES_OK;
}

/* Primer y último valor con dato dentro de la ventana. Si el fondo no llega al
   principio de la ventana devuelve null: mejor un guion que un número que
   compara periodos distintos. */
function cmpTramo(isin, anios){
  const s = SERIES[isin]; if (!s) return null;
  const i0 = anios ? desdeIdx(restaAnios(ULTIMA, anios)) : 0;
  let ia = -1;
  for (let k = i0; k < s.length; k++) if (s[k] != null){ ia = k; break; }
  let ib = -1;
  for (let k = s.length - 1; k >= i0; k--) if (s[k] != null){ ib = k; break; }
  if (ia < 0 || ib <= ia || s[ia] <= 0) return null;

  const dias = (new Date(FECHAS[ia]) - new Date(FECHAS[i0])) / 86400000;
  if (anios && dias > 40) return null;          // el fondo es más joven que la ventana
  const anos = (new Date(FECHAS[ib]) - new Date(FECHAS[ia])) / (365.25 * 86400000);
  return {v0:s[ia], v1:s[ib], anos};
}

function cmpRetorno(isin, clave){
  if (clave === "ytd"){
    const s = SERIES[isin]; if (!s) return null;
    const i0 = desdeIdx(ULTIMA.slice(0,4) + "-01-01");
    let a = null; for (let k = i0; k < s.length; k++) if (s[k] != null){ a = s[k]; break; }
    let b = null; for (let k = s.length - 1; k >= i0; k--) if (s[k] != null){ b = s[k]; break; }
    return (a && b) ? b/a - 1 : null;
  }
  const t = cmpTramo(isin, clave === "todo" ? null : clave);
  if (!t) return null;
  // Igual que Finect: hasta un año en total, a partir de ahí anualizado.
  return t.anos <= 1.05 ? t.v1/t.v0 - 1 : Math.pow(t.v1/t.v0, 1/t.anos) - 1;
}

function cmpCaida(isin, anios){
  const s = SERIES[isin]; if (!s) return null;
  const i0 = anios ? desdeIdx(restaAnios(ULTIMA, anios)) : 0;
  let pico = null, peor = 0, hay = false;
  for (let k = i0; k < s.length; k++){
    const v = s[k]; if (v == null) continue;
    hay = true;
    if (pico == null || v > pico) pico = v;
    if (pico > 0) peor = Math.min(peor, v/pico - 1);
  }
  return hay ? peor : null;
}

/* Los fondos de una categoría que se pueden comparar. El cash queda fuera: es
   una serie plana a 1,00 €, y compararse contra ella no dice nada. */
function cmpDeCategoria(cat){
  return FONDOS.filter(f => SERIES[f.isin] && f.isin !== "EUR" && enCategoria(f, cat));
}

/* Con qué arranca cada categoría: lo que tienes en ella, de mayor a menor
   posición. Si tienes menos de tres, se completa con los de tu selección; y si
   aún faltan, con los de mejor retorno a cinco años. Comparar lo que llevas
   contra sus pares es la pregunta de siempre. */
function cmpPorDefecto(cat){
  const u = cmpDeCategoria(cat);
  const elegidos = u.filter(f => (f["Posición"] || 0) > 0)
                    .sort((a, b) => (b["Posición"] || 0) - (a["Posición"] || 0))
                    .slice(0, CMP_MAX)
                    .map(f => f.isin);

  const completar = (lista) => {
    for (const f of lista){
      if (elegidos.length >= 3) break;
      if (!elegidos.includes(f.isin)) elegidos.push(f.isin);
    }
  };
  completar(u.filter(f => f.en_index)
             .sort((a, b) => (b.ret_year_5 || -9) - (a.ret_year_5 || -9)));
  completar([...u].sort((a, b) => (b.ret_year_5 || -9) - (a.ret_year_5 || -9)));
  return elegidos;
}

/* El buscador y las etiquetas de los destacados. Busca en TODO el catálogo, no
   sólo en lo elegido arriba: un destacado se dibuja y se tabula aunque caiga
   fuera de la categoría, el ámbito o el nivel de riesgo del universo. Con la
   caja vacía salen primero los del universo actual; al escribir, sin acentos y
   cada palabra por separado, como el buscador de la cabecera. */
const MAX_SUGERIDOS = 20;
function renderDestacados(){
  const cont = el("dest-wrap");
  if (!cont) return;

  const I = estadoAn.destacados;
  el("tab-analisis").querySelectorAll(".an-total").forEach(s => s.textContent = I.length);
  const enUni = new Set(universoActual().map(f => f.isin));
  const disponibles = FONDOS.filter(f => SERIES[f.isin] && f.isin !== "EUR" && !I.includes(f.isin))
    .map(f => ({f, clave:normal(nombreDe(f.isin) + " " + f.isin), uni:enUni.has(f.isin)}))
    .sort((a, b) => b.uni - a.uni || nombreDe(a.f.isin).localeCompare(nombreDe(b.f.isin), "es"));
  const lleno = I.length >= CMP_MAX;

  cont.innerHTML =
    '<div class="cmp-busca">' +
      '<input id="cmp-busca" type="search" autocomplete="off"' + (lleno ? " disabled" : "") +
      ' placeholder="' + (lleno ? 'Máximo ' + CMP_MAX + ' fondos destacados' :
        'Buscar por nombre o ISIN') + '"' +
      ' aria-label="Buscar en todo el catálogo un fondo para destacarlo">' +
      '<ul id="cmp-lista" role="listbox" hidden></ul>' +
    '</div>' +
    '<div id="cmp-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin:10px 0">' +
      I.map((i, j) =>
        `<span class="chip"><i class="punto" style="background:${CMP_COLORES[j]}"></i>` +
        `${esc(nombreDe(i))}<button data-quita="${esc(i)}" title="Quitar" ` +
        `aria-label="Quitar ${esc(nombreDe(i))}">×</button></span>`).join("") +
      (I.length
        ? '<button type="button" class="chip" id="cmp-vaciar" style="cursor:pointer;font-family:inherit" ' +
          'title="Quita todos para elegir los tuyos desde cero">Vaciar</button>' : "") +
      (estadoAn.destPropios
        ? '<button type="button" class="chip" id="cmp-reset" style="cursor:pointer;font-family:inherit" ' +
          'title="Vuelve a los fondos que tienes en la categoría elegida">↺ Restablecer</button>' : "") +
    '</div>';

  const cambia = () => refrescarDestacados();
  const anade = isin => { I.push(isin); vistaAn.par[1] = isin; estadoAn.destPropios = true; cambia(); };

  const caja = el("cmp-busca"), lista = el("cmp-lista");
  const sugerir = () => {
    const palabras = normal(caja.value.trim()).split(/\s+/).filter(Boolean);
    const hits = disponibles.filter(d => palabras.every(p => d.clave.includes(p)));
    lista.innerHTML = hits.length
      ? hits.slice(0, MAX_SUGERIDOS).map(({f}) =>
          `<li role="option" data-isin="${esc(f.isin)}">${esc(nombreDe(f.isin))}` +
          `<span>${esc(f.isin)}${f.categoria ? "  ·  " + esc(f.categoria) : ""}</span></li>`).join("") +
        (hits.length > MAX_SUGERIDOS ? `<li aria-disabled="true"><span>y ${hits.length - MAX_SUGERIDOS} más: afina la búsqueda</span></li>` : "")
      : '<li aria-disabled="true"><span>Ningún fondo con ese nombre o ISIN.</span></li>';
    lista.hidden = false;
  };
  caja.addEventListener("focus", sugerir);
  caja.addEventListener("input", sugerir);
  caja.addEventListener("blur", () => setTimeout(() => { lista.hidden = true; }, 150));
  caja.addEventListener("keydown", e => {
    if (e.key === "Escape"){ lista.hidden = true; return; }
    if (e.key !== "Enter") return;
    const p = lista.querySelector("li[data-isin]");
    if (p) anade(p.dataset.isin);
  });
  // mousedown y no click: el click llega después del blur, con la lista ya cerrada.
  lista.addEventListener("mousedown", e => {
    const li = e.target.closest("li[data-isin]"); if (!li) return;
    e.preventDefault();
    anade(li.dataset.isin);
  });
  el("cmp-chips").addEventListener("click", e => {
    if (e.target.closest("#cmp-vaciar")){
      estadoAn.destacados = [];
      estadoAn.destPropios = true;
      return cambia();
    }
    if (e.target.closest("#cmp-reset")){
      estadoAn.destPropios = false;
      estadoAn.destacados = cmpPorDefecto(estadoAn.universo);
      return cambia();
    }
    const b = e.target.closest("button[data-quita]"); if (!b) return;
    estadoAn.destacados = I.filter(i => i !== b.dataset.quita);
    estadoAn.destPropios = true;
    cambia();
  });
}


