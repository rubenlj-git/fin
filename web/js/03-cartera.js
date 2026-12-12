// ═══════════════════════ 1 · CARTERA ═══════════════════════
const vistasEvol = () => ["Tu cartera desde " + anioBT(), "Rentabilidad por año"];
let vistaEvol = 0;


/* ---------- tu historia real (si se subieron operaciones) ---------- */
const VISTAS_HIST = ["Valor y aportado", "Rentabilidad"];
let vistaHist = 0;

/* Lo ganado al vender, año por año. Cada venta ya trae su resultado (FIFO). */
function tablaRealizadas(ops){
  const por = {};
  ops.filter(o => o.tipo === "venta" && o.resultado != null).forEach(o => {
    const a = (por[o.fecha.slice(0, 4)] ||= {ventas:0, gan:0, per:0});
    a.ventas += o.importeEf;
    if (o.resultado >= 0) a.gan += o.resultado; else a.per += o.resultado;
  });
  const anios = Object.keys(por).sort().reverse();
  if (!anios.length) return "";
  const c = v => v ? conf(eur(v, 2)) : "—";
  const filas = anios.map(a => { const x = por[a], n = x.gan + x.per;
    return `<tr><td>${a}</td><td>${c(x.ventas)}</td><td class="pos">${c(x.gan)}</td><td class="neg">${c(x.per)}</td>` +
           `<td class="${n >= 0 ? "pos" : "neg"}"><b>${conf(eur(n, 2))}</b></td></tr>`; }).join("");
  return `<details class="plegable menor"><summary>Ganado al vender, por año <small style="color:var(--tinta-3);font-weight:500">· para la renta</small></summary><div>
      <p class="nota">Con <b>FIFO</b>: al vender, salen primero las participaciones más antiguas de ese activo, que es lo que aplica Hacienda a fondos, ETF y acciones. Los traspasos entre fondos no tributan y conservan la antigüedad y el coste. Es el resultado bruto de cada venta, sin comisiones ni la regla de recompra del mismo fondo: orientativo, no sustituye al borrador de Hacienda.</p>
      <div class="tabla-wrap"><table><thead><tr><th>Año</th><th>Importe vendido</th><th>Ganancias</th><th>Pérdidas</th><th>Neto</th></tr></thead>
      <tbody>${filas}</tbody></table></div></div></details>`;
}

function htmlHistoria(Hs){
  if (!Hs) return "";
  const ops = Hs.operaciones.filter(o => !o.ignorada);
  const filas = ops.slice().reverse().map(o => `<tr>
      <td>${fecha(o.fecha)}</td><td style="text-align:left;white-space:normal">${esc(nombreDe(o.isin))}</td>
      <td style="text-align:left">${NOMBRE_TIPO[o.tipo]}</td><td>${conf(num(o.q, 4))}</td><td>${conf(eur(o.importeEf, 2))}</td>
      <td class="${o.resultado == null ? "" : o.resultado >= 0 ? "pos" : "neg"}">${o.resultado == null ? "" : conf(eur(o.resultado, 2))}</td></tr>`).join("");
  return `
    <h2>Tu historia real</h2>
    <p class="nota">Con tus operaciones desde el ${fecha(Hs.desde)}: lo que has aportado y lo que ha valido tu cartera de verdad, con sus compras, ventas y traspasos.</p>
    <div class="tarjetas">
      ${tarjeta("Aportado", eur(Hs.aportado_bruto, 0), "neu", true)}
      ${tarjeta("Retirado", eur(Hs.retirado, 0), "neu", true)}
      ${tarjeta("Valor hoy", eur(Hs.valor_hoy, 0), "acc", true)}
      ${tarjeta("Ganancia total", (Hs.ganancia >= 0 ? "+" : "") + eur(Hs.ganancia, 0), tonoDe(Hs.ganancia), true)}
      ${tarjeta("TIR anual", vale(Hs.tir) ? pct(Hs.tir, 2) : "—", tonoDe(Hs.tir))}
      ${tarjeta("Rentabilidad" + (vale(Hs.twr_anual) ? " anual" : ""), pct(vale(Hs.twr_anual) ? Hs.twr_anual : Hs.twr, 2), tonoDe(Hs.twr))}
      ${tarjeta("Ganado al vender (FIFO)", eur(Hs.realizadas, 0), tonoDe(Hs.realizadas), true)}
      ${tarjeta("Operaciones", num(ops.length, 0), "neu")}
    </div>
    <p class="nota"><b>Ganancia total</b>: lo que vale hoy más lo retirado, menos lo aportado. <b>TIR</b>: la rentabilidad anual de tu dinero, teniendo en cuenta cuándo entró y salió cada euro. <b>Rentabilidad</b>: la de la cartera, sin que las aportaciones la muevan${vale(Hs.twr_anual) ? `, anualizada (en total, ${pct(Hs.twr, 1)})` : ""}. <b>Ganado al vender</b>: ventas menos su coste medio; los traspasos no cuentan.</p>
    ${selector("sel-hist", VISTAS_HIST, VISTAS_HIST[vistaHist], "Ver")}
    ${grafDiv("g-hist", H(300,420))}
    ${tablaRealizadas(ops)}
    <details class="plegable menor"><summary>Tus operaciones <small style="color:var(--tinta-3);font-weight:500">· ${ops.length}, de la más reciente a la más antigua</small></summary><div>
      <div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th style="text-align:left">Activo</th><th style="text-align:left">Tipo</th><th>Participaciones</th><th>Importe</th><th>Ganado al vender</th></tr></thead>
      <tbody>${filas}</tbody></table></div></div></details>`;
}

function pintarHistoria(Hs){
  if (!Hs || !el("g-hist")) return;
  const L = BASE_LAYOUT();
  L.showlegend = true; L.legend = {orientation:"h", y:-0.14, x:0, font:{size: movil() ? 9 : 11}};
  if (vistaHist === 1){
    L.yaxis = Object.assign({}, L.yaxis, {tickformat:".0%", zeroline:true});
    L.xaxis = Object.assign({}, L.xaxis, {tickformat:"%m/%Y", hoverformat:"%d/%m/%Y"});
    pintar("g-hist", [{x:Hs.f, y:Hs.indice.map(v => v - 1), name:"Rentabilidad de tu cartera", type:"scatter", mode:"lines",
      line:{color:COLOR_TOTAL(), width:2.2}, hovertemplate:"%{y:.2%}<extra></extra>"}], L);
    return;
  }
  // Sombreado entre lo aportado y el valor: lo ganado (o perdido).
  L.xaxis = Object.assign({}, L.xaxis, {tickformat:"%m/%Y", hoverformat:"%d/%m/%Y"});
  if (oculta) L.yaxis = Object.assign({}, L.yaxis, {showticklabels:false});
  pintar("g-hist", [
    {x:Hs.f, y:Hs.aportado, name:"Aportado neto", type:"scatter", mode:"lines", line:{color:varCSS("--tinta-3"), width:1.6, dash:"dot", shape:"hv"},
     hovertemplate:eurT("y", 0) + "<extra>Aportado neto</extra>"},
    {x:Hs.f, y:Hs.valor, name:"Valor", type:"scatter", mode:"lines", line:{color:COLOR_TOTAL(), width:2.4},
     fill:"tonexty", fillcolor:"rgba(15,118,110,.10)", hovertemplate:eurT("y", 0) + "<extra>Valor</extra>"},
  ], L);
}

function renderCartera(){
  if (!MI) return renderSubir();
  const S = D.situacion, R = S.resumen;
  const cont = el("tab-cartera");
  const VISTAS_EVOL = vistasEvol();

  cont.innerHTML = `
    ${avisosHtml()}
    <div class="sel" style="align-items:center">
      <span>Cartera</span><b style="margin-right:6px">${esc(MI.nombre)}</b>
      <button type="button" data-accion="cambiar">Cambiar</button>
      <button type="button" data-accion="quitar">Quitar</button>
    </div>
    <p class="nota">Calculada en tu navegador con los valores liquidativos descargados el <b>${fh(D.meta.actualizado)}</b> · último VL del ${fecha(D.meta.ultimo_vl)}. El fichero no sale de aquí: se recuerda en este navegador hasta que lo quites.</p>
    ${panelResumen(R)}
    ${resumenInteractivo()}
    ${htmlHistoria(MI.historia)}

    <h2>Evolución cartera</h2>
    ${selector("sel-evol", VISTAS_EVOL, VISTAS_EVOL[vistaEvol], "Ver")}
    ${grafDiv("g-evol", H(300,430))}
    <p class="nota" id="nota-evol"></p>

    <h2>Posiciones actuales</h2>
    ${grafDiv("g-treemap", H(420,560))}
    <p class="nota">Pulsa en un fondo para abrir su ficha. Con el ratón encima salen sus cifras, también en las casillas pequeñas.</p>
    <details class="plegable menor"><summary>Las posiciones en lista <small style="color:var(--tinta-3);font-weight:500">· todas, también las que casi no se ven</small></summary><div id="ca-lista"></div></details>
    <p class="nota"><a id="dl-csv" href="#" download="Cartera.csv">Descargar posiciones (CSV)</a></p>

    <h2>Distribución de la cartera</h2>
    <div class="rejilla c3">
      ${grafDiv("g-cat", H(300,390))}
      ${grafDiv("g-riesgo", H(300,390))}
      ${grafDiv("g-estilo", H(300,390))}
    </div>`;

  cont.querySelector('[data-accion="cambiar"]').addEventListener("click", () => el("fichero-cartera").click());
  cont.querySelector('[data-accion="quitar"]').addEventListener("click", quitarCartera);

  // La evolución es la del Backtest, puesta en euros para que acabe en la
  // posición actual: la cartera de hoy hacia atrás, sin aportaciones.
  // Además del total, la renta variable y el resto por separado, cada uno con
  // sus propios pesos de hoy. Sólo si la cartera tiene de los dos.
  const valorRV = S.posiciones.filter(p => porIsin[p.isin] && ES_RV(porIsin[p.isin].categoria)).reduce((a, p) => a + (p["Posición"] || 0), 0);
  const bloques = (D.backtest.rv && D.backtest.rf && valorRV > 0 && valorRV < R.pos_act)
    ? [{nombre:"Renta variable", bt:D.backtest.rv, valor:valorRV, color:COLOR_RV()},
       {nombre:"Resto", bt:D.backtest.rf, valor:R.pos_act - valorRV, color:COLOR_RESTO()}]
    : [];
  const NOTA_BLOQUES = " La renta variable y el resto se calculan cada uno con sus fondos y pesos de hoy; como el total se reequilibra entre los dos cada día, en fechas antiguas no suman exactamente el total.";

  const pintarEvolucion = () => {
    const NA = D.backtest.cartera && D.backtest.cartera.nav;
    if (!NA) return sinGrafico("g-evol", "No hay histórico suficiente para dibujar la evolución.");
    if (vistaEvol === 1){
      const anios = retornosAnuales(NA.f, NA.v);
      const porAnio = bt => Object.fromEntries(retornosAnuales(bt.nav.f, bt.nav.v).map(a => [a.anio, a.r]));
      graficoAnual("g-evol", anios, bloques.length ? "Total" : "Tu cartera de hoy", null, null,
        bloques.map(b => ({nombre:b.nombre, valores:porAnio(b.bt), color:b.color})));
      el("nota-evol").textContent = "La cartera de hoy con sus pesos, año a año; antes de que un activo existiera, su tramo se estima con otros parecidos. El año en curso, hasta el último dato." +
        (anios.some(a => a.parcial) ? " Con asterisco, año incompleto." : "") + (bloques.length ? NOTA_BLOQUES : "");
      return;
    }
    // En euros: cada línea acaba en lo que vale hoy.
    const enEuros = (nav, valor) => { const k = valor / nav.v[nav.v.length - 1]; return {f:nav.f, v:nav.v.map(x => x * k)}; };
    const S1 = enEuros(NA, R.pos_act);
    const linea = (s, nombre, color, ancho) => ({x:s.f, y:s.v, name:nombre, type:"scatter", mode:"lines",
      line:{color, width:ancho}, hovertemplate:eurT("y", 0) + "<extra>" + esc(nombre) + "</extra>"});
    const L1 = BASE_LAYOUT();
    if (oculta) L1.yaxis = Object.assign({}, L1.yaxis, {showticklabels:false});
    L1.showlegend = bloques.length > 0;
    if (bloques.length){
      L1.hovermode = "x unified";
      L1.legend = {orientation:"h", y:-0.14, x:0, font:{size: movil() ? 9 : 11}};
    }
    const fin = S1.f.length - 1;
    pintar("g-evol", [
      linea(S1, bloques.length ? "Total" : "Valor", COLOR_TOTAL(), 2.4),
      ...bloques.map(b => linea(enEuros(b.bt.nav, b.valor), b.nombre, b.color, 1.6)),
      {x:[S1.f[fin]], y:[S1.v[fin]], type:"scatter", mode:"markers+text",
       text:[sinCifra(num(S1.v[fin],0))], textposition:"top center", marker:{size:8,color:COLOR_TOTAL()}, showlegend:false, hoverinfo:"skip"}
    ], L1);
    el("nota-evol").innerHTML = "Cuánto habría valido tu cartera de hoy (los mismos activos y pesos) en cada fecha, sin aportaciones ni retiradas. Antes de que un activo existiera, su tramo se estima con otros parecidos." +
      (bloques.length ? " Cada línea acaba en lo que vale hoy: el total, tu renta variable y el resto (renta fija, mixtos, alternativos y liquidez)." + NOTA_BLOQUES : "");
  };
  pintarEvolucion();
  pintarHistoria(MI.historia);
  alSeleccionar("sel-hist", v => { vistaHist = VISTAS_HIST.indexOf(v); pintarHistoria(MI.historia); });
  alSeleccionar("sel-evol", v => { vistaEvol = VISTAS_EVOL.indexOf(v); pintarEvolucion(); });

  // treemap de posiciones
  const P = S.posiciones;
  const total = P.reduce((a,b)=>a+(b["Posición"]||0),0);
  const L2 = BASE_LAYOUT(); L2.margin={t:0,l:0,r:0,b:0}; delete L2.xaxis; delete L2.yaxis; L2.hovermode="closest";
  pintar("g-treemap", [{
    type:"treemap", branchvalues:"total",
    labels:["Cartera", ...P.map(p=>p.nombre_fondo)],
    parents:["", ...P.map(()=>"Cartera")],
    values:[total, ...P.map(p=>p["Posición"])],
    // La ganancia va ya escrita: Plotly no aplicaba el formato con signo (+) y
    // salían todos los decimales ("2828.4237856 € (80.81202990624807%)").
    customdata:[[0,"","",""], ...P.map(p=>[p["Posición"], sinCifra(conSigno(eur(p["Var"], 0))),
      conSigno(num(p["% Var"], 1)) + " %", p.isin])],
    marker:{
      colors:[0, ...P.map(p=>p["% Var"] || 0)],
      colorscale:[[0,"#8b0000"],[.25,"#ff4d4d"],[.5,varCSS("--gris")],[.75,"#66cc66"],[1,"#006400"]],
      cmid:0, line:{width:1.5,color:varCSS("--papel")}
    },
    texttemplate:"<b>%{label}</b><br>" + eurT("customdata[0]") + "<br>" + "%{customdata[1]} (%{customdata[2]})<br>%{percentParent:.1%}",
    hovertemplate:"<b>%{label}</b><br>Posición: " + eurT("customdata[0]") + "<br>Variación: " + "%{customdata[1]} (%{customdata[2]})<br>Peso: %{percentParent:.1%}<extra></extra>",
    textfont:{size: movil()?9:12}
  }], L2);
  // Pulsar un fondo abre su ficha. Devolver false evita que Plotly amplíe la
  // casilla; la raíz («Cartera») no tiene ISIN y se queda como estaba.
  el("g-treemap").on("plotly_treemapclick", ev => {
    const isin = ((ev.points[0] || {}).customdata || [])[3];
    if (!isin) return true;
    abrirFicha(isin, P.map(p => p.isin));
    return false;
  });

  const filasPos = P.map(p => Object.assign({}, p, {peso: total ? p["Posición"] / total : null}))
    .sort((a, b) => b["Posición"] - a["Posición"]);
  el("ca-lista").innerHTML = tabla([
    {t:"Fondo", k:"nombre_fondo", fmt:(v, f) => accionesFila(f.isin) + fondoLink(f.isin, v)},
    {t:"Posición", k:"Posición", fmt:v => conf(eur(v, 0))},
    {t:"Peso", k:"peso", fmt:v => pct(v, 1)},
    {t:"Variación", k:"Var", fmt:v => conf(eur(v, 0))},
    {t:"Var %", k:"% Var", fmt:v => '<span style="color:' + (v >= 0 ? "var(--pos-osc)" : "var(--neg-osc)") + '">' + pctp(v) + "</span>"},
  ], filasPos);

  const a = el("dl-csv");
  {
    const csv = "Fondo;Pesos (%);Posición;% Var;Var\n" + P.map(p =>
      [p.nombre_fondo, num(p["Posición"]/total*100,2), num(p["Posición"],2), num(p["% Var"],2), num(p["Var"],2)].join(";")
    ).join("\n");
    a.href = URL.createObjectURL(new Blob(["﻿"+csv], {type:"text/csv;charset=utf-8"}));
    a.download = "Cartera_" + ULTIMA + ".csv";
  }

  // treemap por categoría
  const tmap = (id, filas, clave, colores, titulo, porRaiz) => {
    const t = filas.reduce((a,b)=>a+(b["Posición"]||0),0);
    const L = BASE_LAYOUT(); L.margin={t:34,l:0,r:0,b:0}; delete L.xaxis; delete L.yaxis;
    L.title={text:titulo, font:{size: movil()?12:14}}; L.hovermode=false;
    pintar(id, [{
      type:"treemap", branchvalues:"total",
      labels:["Cartera", ...filas.map(f=>f[clave])],
      parents:["", ...filas.map(()=>"Cartera")],
      values:[t, ...filas.map(f=>f["Posición"])],
      marker:{colors:[varCSS("--papel"), ...filas.map(f=>colores[f[clave]]||"#9aa5a3")],
              line:{width:1.5,color:varCSS("--papel")}},
      texttemplate:`<b>%{label}</b><br>${eurT("value")}<br>%{${porRaiz?"percentRoot":"percentParent"}:.1%}`,
      hovertemplate:"<b>%{label}</b><br>Posición: " + eurT("value") + "<br>Peso: %{percentParent:.1%}<extra></extra>",
      textfont:{size: movil()?9:11}
    }], L);
  };
  tmap("g-cat", S.por_categoria.filter(f=>f.categoria && f["Posición"]>0), "categoria", D.colores.categoria, "Por categoría");
  tmap("g-riesgo", S.por_riesgo.filter(f=>f.categoria_riesgo && f["Posición"]>0), "categoria_riesgo", D.colores.riesgo, "Por nivel de riesgo", true);

  // donut de renta variable, fondo a fondo
  const RV = S.rv_por_fondo;
  const COL_RV = ["#0f766e","#b3541f","#4c9a8e","#e0a458","#4c78a8","#96631a","#8aa9a3","#7b6cf6","#d05e97","#1c3f42"];
  const L3 = BASE_LAYOUT(); L3.margin={t:34,l:6,r:6,b:6}; delete L3.xaxis; delete L3.yaxis;
  L3.title={text:"Renta variable por fondo", font:{size: movil()?12:14}}; L3.hovermode="closest";
  // Los nombres van en la leyenda: alrededor del donut se salían del recuadro.
  L3.showlegend=true; L3.legend={orientation:"h", x:0, y:-0.02, yanchor:"top", font:{size: movil()?9:11}};
  pintar("g-estilo", [{
    type:"pie", hole:.6, sort:false, direction:"clockwise",
    labels:RV.map(r=>r.nombre_fondo), values:RV.map(r=>r["Posición"]),
    marker:{colors:RV.map((_,i)=>COL_RV[i%COL_RV.length]),
            line:{width:1.5,color:varCSS("--papel")}},
    textinfo:"percent", textposition:"inside", textfont:{size: movil()?9:11},
    hovertemplate:"<b>%{label}</b><br>Posición: " + eurT("value") + "<br>Peso: %{percent}<extra></extra>"
  }], L3);
}

