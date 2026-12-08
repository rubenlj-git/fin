/* Finanzas — informe HTML autónomo.
   Los datos vienen en la constante D. Los gráficos se dibujan en el dispositivo,
   así que los selectores siguen funcionando sin servidor ni internet. */

(() => {
"use strict";

// ─────────────────────────── formato ───────────────────────────
const NF = {};
const nf = d => (NF[d] ||= new Intl.NumberFormat("es-ES", {minimumFractionDigits:d, maximumFractionDigits:d, useGrouping:"always"}));
// Un -0,0 % de redondeo queda feo. Los cuatro formateadores pasan por aquí.
const _z = (v, d) => Math.abs(v) < Math.pow(10, -d) / 2 ? 0 : v;
const vale = v => v != null && isFinite(v);

const num  = (v, d=2) => vale(v) ? nf(d).format(_z(v, d))            : "—";
const eur  = (v, d=1) => vale(v) ? nf(d).format(_z(v, d)) + " €" : "—";
// Un + delante de lo positivo (las cifras ya formateadas).
const conSigno = t => /^[0-9]/.test(t) && !/^0(,0*)?( |$)/.test(t) ? "+" + t : t;
const pct  = (v, d=1) => vale(v) ? nf(d).format(_z(v*100, d)) + " %"  : "—";
const pctp = (v, d=1) => vale(v) ? nf(d).format(_z(v, d)) + " %"      : "—";

/* conf() marca los importes de la cartera; eurT() los formatea en los gráficos. */
const conf = html => '<span class="conf">' + html + '</span>';
const eurT = (campo, d=0, signo=false) => "%{" + campo + (signo ? ":+,." : ":,.") + d + "f} €";
const fecha = s => s ? s.split("-").reverse().join("/") : "—";
const esc = s => String(s==null?"":s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

const movil = () => window.innerWidth < 700;
const H = (m, d) => movil() ? m : d;

// ─────────────────────────── plotly ───────────────────────────
const CFG = {responsive:true, displaylogo:false, displayModeBar:false};

/* Los gráficos no llevan colores propios: los leen del CSS, que es quien sabe
   si estamos en claro o en oscuro. */
const varCSS = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const esOscuro = () => document.documentElement.dataset.tema === "oscuro";
const REJA = () => esOscuro() ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.08)";

const BASE_LAYOUT = () => ({
  template:"simple_white",
  // Coma decimal y punto de millar. Plotly formatea en inglés si no se le dice,
  // y el treemap acababa poniendo "13,252.0 €" justo debajo de un panel que
  // decía "81.085 €".
  separators:",.",
  font:{family:varCSS("--letra") || "Segoe UI, Arial, sans-serif", size: movil()?10:12, color:varCSS("--tinta")},
  paper_bgcolor:varCSS("--papel"), plot_bgcolor:varCSS("--papel"),
  margin:{l: movil()?38:48, r: movil()?10:20, t:34, b:36},
  hovermode:"x unified",
  xaxis:{showgrid:true, gridcolor:REJA()},
  yaxis:{showgrid:true, gridcolor:REJA()},
});

const graficos = [];

/* Varias pestañas rehacen L.xaxis entero, así que los colores del tema se
   imponen aquí, en el último momento, y no en BASE_LAYOUT. Los ejes que el
   gráfico haya borrado a propósito —los treemaps— se quedan borrados. */
function temaLayout(L) {
  const papel = varCSS("--papel"), borde = varCSS("--linea-2");
  L.paper_bgcolor = papel;
  L.plot_bgcolor = papel;
  L.font = Object.assign({}, L.font, {color: varCSS("--tinta")});
  // Las etiquetas al pasar el ratón, como tarjetas del tema y no el recuadro negro de Plotly.
  L.hoverlabel = Object.assign({bgcolor: papel, bordercolor: borde,
    font:{family: varCSS("--letra"), size: movil() ? 11 : 12, color: varCSS("--tinta")}}, L.hoverlabel || {});
  ["xaxis", "yaxis"].forEach(k => {
    if (!L[k]) return;
    L[k] = Object.assign({}, L[k], {linecolor: borde, tickcolor: borde});
    if (L[k].showgrid !== false) L[k].gridcolor = REJA();
    if (L[k].zeroline) L[k].zerolinecolor = borde;
  });
  return L;
}

function pintar(id, data, layout, cfg) {
  const el = document.getElementById(id);
  if (!el) return;
  // Si el hueco enseñaba un "no hay datos", Plotly sigue creyendo que su
  // gráfico anterior está ahí y no vuelve a pintar: hay que empezar de cero.
  if (el.querySelector(":scope > .vacio")){ Plotly.purge(el); el.innerHTML = ""; }
  Plotly.react(el, data, temaLayout(layout), Object.assign({}, CFG, cfg||{}));
  if (!graficos.includes(el)) graficos.push(el);
}
/* Deja el hueco de un gráfico con un aviso. Se purga antes: si no, Plotly
   sigue trabajando sobre un gráfico que ya no está y protesta en la consola. */
function sinGrafico(id, mensaje) {
  const el = document.getElementById(id);
  if (!el) return;
  Plotly.purge(el);
  el.innerHTML = `<div class="vacio">${esc(mensaje)}</div>`;
}
let rt;
addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => graficos.filter(e => e.isConnected && e.offsetParent).forEach(e => Plotly.Plots.resize(e)), 200); });

// ─────────────────────────── datos ───────────────────────────
const FECHAS = D.precios.fechas;
const SERIES = D.precios.series;
const FONDOS = D.fondos;
const porIsin = Object.fromEntries(FONDOS.map(f => [f.isin, f]));
const nombreDe = i => (porIsin[i] && porIsin[i].nombre_fondo) || (D.analisis.name_map||{})[i] || i;

const ULTIMA = FECHAS[FECHAS.length-1];

/* A dónde llevan «Actualizar» y «Descargar el último informe». El repositorio
   es privado: hace falta tener la sesión de GitHub iniciada en el navegador. */
// Lo propio de cada usuario llega en D.config (datos/ajustes.csv). Sin enlaces, los botones no salen.
const CONFIG = D.config || {};
const URL_WORKFLOW = CONFIG.url_actualizar || "";
const URL_INFORME  = CONFIG.url_descargar || "";
// Desde cuándo hay precios, y desde cuándo hay backtest de la cartera.
const PRIMER_ANIO = FECHAS[0].slice(0, 4);
const anioBT = () => (((D.backtest.cartera || {}).nav || {}).f || FECHAS)[0].slice(0, 4);
// En UTC y sin desbordar (restaMeses, más abajo): con Date en hora local, el cambio de hora movía la fecha un día.
function restaAnios(iso, n){ return restaMeses(iso, 12 * n); }
function desdeIdx(iso){ let lo=0, hi=FECHAS.length; while(lo<hi){const m=(lo+hi)>>1; if(FECHAS[m]<iso) lo=m+1; else hi=m;} return lo; }

/* Índices de la última sesión de cada mes: el equivalente a resample("ME").last() */
let MESES = null;
function mesesIdx(){
  if (MESES) return MESES;
  MESES = [];
  for (let i=0;i<FECHAS.length;i++){
    if (i===FECHAS.length-1 || FECHAS[i+1].slice(0,7) !== FECHAS[i].slice(0,7)) MESES.push(i);
  }
  return MESES;
}

/* Correlación de retornos mensuales sobre los últimos `meses` meses, con la
   ventana cerrada en el último mes completo igual que el resto del informe. */
function correlacion(isins, meses){
  const idx = mesesCerrados().slice(-(meses+1));
  const rets = isins.map(i => {
    const s = SERIES[i]; if(!s) return null;
    const r=[]; for(let k=1;k<idx.length;k++){
      const a=s[idx[k-1]], b=s[idx[k]];
      r.push((a==null||b==null||a===0) ? null : b/a-1);
    }
    return r;
  });
  const n = isins.length, M = Array.from({length:n},()=>new Array(n).fill(null));
  for(let a=0;a<n;a++) for(let b=a;b<n;b++){
    const x=rets[a], y=rets[b];
    if(!x||!y){ M[a][b]=M[b][a]=null; continue; }
    let sx=0,sy=0,c=0;
    for(let k=0;k<x.length;k++) if(x[k]!=null&&y[k]!=null){sx+=x[k];sy+=y[k];c++;}
    if(c<3){ M[a][b]=M[b][a]=null; continue; }
    const mx=sx/c, my=sy/c;
    let num=0,dx=0,dy=0;
    for(let k=0;k<x.length;k++) if(x[k]!=null&&y[k]!=null){
      const u=x[k]-mx, v=y[k]-my; num+=u*v; dx+=u*u; dy+=v*v;
    }
    const d = Math.sqrt(dx*dy);
    const r = d ? Math.round(num/d*100)/100 : null;
    M[a][b]=M[b][a]=r;
  }
  return M;
}

/* Base 100 de un conjunto de series desde una fecha. */
function base100(isins, desde){
  const i0 = desdeIdx(desde);
  const x = FECHAS.slice(i0);
  return isins.map(i => {
    const s = SERIES[i]; if(!s) return null;
    let base=null, y=new Array(x.length).fill(null);
    for(let k=0;k<x.length;k++){
      const v = s[i0+k];
      if(v==null) continue;
      if(base==null) base=v;
      y[k] = base ? v/base*100 : null;
    }
    return base==null ? null : {x, y, type:"scatter", mode:"lines", name:nombreDe(i), line:{width:1.8}, hovertemplate:"%{y:.1f}<extra>"+esc(nombreDe(i))+"</extra>"};
  }).filter(Boolean);
}

/* Rentabilidad de cada año natural de una serie (fechas y niveles): del último
   valor del año anterior al último del año. El primer año va desde el primer
   dato, y se marca incompleto si la serie empieza más tarde de la primera semana
   de enero. El año en curso va hasta el último dato. */
function retornosAnuales(f, v){
  const out = [];
  let base = null, ini = null, fin = null;
  for (let k = 0; k < v.length; k++){
    if (v[k] == null || !(v[k] > 0)) continue;
    const a = f[k].slice(0, 4);
    if (base == null){ base = v[k]; ini = f[k]; }
    else if (fin && a !== fin.anio){
      out.push(fin);
      base = fin.ultimo; fin = null;
    }
    if (!fin) fin = {anio:a, parcial: !out.length && ini.slice(5) > "01-07"};
    fin.ultimo = v[k]; fin.r = v[k] / base - 1;
  }
  if (fin){ fin.enCurso = fin.anio === f[f.length - 1].slice(0, 4); out.push(fin); }
  return out;
}

/* Barras por año: verde si gana, rojo si pierde. `mediana`, si se pasa, es otra
   serie {anio: r} que se pinta al lado en gris. */
/* extras: más series de barras, [{nombre, valores:{año: r}, color}]. Con
   ellas, cada serie lleva su color en vez de verde/rojo según el signo. */
function graficoAnual(id, anios, nombre, mediana, nombreMediana, extras){
  if (!anios.length) return sinGrafico(id, "Sin histórico suficiente.");
  extras = (extras || []).filter(e => e && e.valores);
  const x = anios.map(a => a.anio + (a.parcial ? "*" : "") + (a.enCurso ? " YTD" : ""));
  const barra = (n, y, color) => ({type:"bar", name:n, x, y, marker:{color}, text:y.map(r => vale(r) ? pct(r, 1) : ""),
    textposition:"outside", cliponaxis:false, textfont:{size: movil() ? 9 : 11}, hovertemplate:"%{text}<extra>" + esc(n) + "</extra>"});
  const pos = varCSS("--pos"), neg = varCSS("--neg");
  const datos = [barra(nombre, anios.map(a => a.r), extras.length ? COLOR_TOTAL() : anios.map(a => a.r >= 0 ? pos : neg))];
  if (mediana) datos.push(barra(nombreMediana, anios.map(a => mediana[a.anio] ?? null), varCSS("--tinta-3")));
  extras.forEach(e => datos.push(barra(e.nombre, anios.map(a => e.valores[a.anio] ?? null), e.color)));
  const leyenda = !!mediana || extras.length > 0;
  const todos = [].concat(...datos.map(d => d.y)).filter(vale);
  const alto = Math.max(0, ...todos), bajo = Math.min(0, ...todos), aire = (alto - bajo) * 0.14 || 0.01;
  const L = BASE_LAYOUT();
  L.barmode = "group"; L.hovermode = "closest";
  L.showlegend = leyenda; L.legend = {orientation:"h", y:-0.18, x:0, font:{size: movil() ? 9 : 11}};
  L.xaxis = {type:"category", showgrid:false, tickfont:{size: movil() ? 9 : 11}};
  L.yaxis = Object.assign({}, L.yaxis, {tickformat:".0%", range:[bajo - (bajo < 0 ? aire : 0), alto + aire], zeroline:true});
  L.margin = {l: movil() ? 34 : 46, r:10, t:16, b: leyenda ? 56 : 32};
  pintar(id, datos, L);
}

// ─────────────────────────── HTML helpers ───────────────────────────
const el = (id) => document.getElementById(id);

function tarjeta(et, vl, tono, privado){
  return `<div class="tarjeta t-${tono||"neu"}"><span class="et">${esc(et)}</span><strong class="vl${privado ? " conf" : ""}">${esc(vl)}</strong></div>`;
}
const tonoDe = v => (v==null||!isFinite(v)) ? "neu" : (v>=0 ? "pos" : "neg");

function grafDiv(id, alto){ return `<div class="graf" id="${id}" style="height:${alto}px"></div>`; }

/* Cada celda guarda su valor CRUDO en data-v: el texto ya está formateado
   ("−15,65 %", "1.234 €") y ordenarlo como texto daría cualquier cosa. */
function tabla(cols, filas, opts){
  opts = opts||{};
  const th = cols.map((c, i) =>
    `<th data-col="${i}" title="Ordenar">${esc(c.t)}<i></i></th>`).join("");
  const tr = filas.map(f => "<tr>" + cols.map(c => {
    const v = f[c.k];
    const txt = c.fmt ? c.fmt(v, f) : (v==null ? "—" : esc(v));
    const st  = c.style ? ` style="${c.style(v,f)}"` : "";
    const crudo = (v == null) ? "" : String(v).replace(/"/g, "&quot;");
    return `<td class="num" data-v="${crudo}"${st}>${txt}</td>`;
  }).join("") + "</tr>").join("");
  return `<div class="tabla-wrap"><table class="ordenable"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

/* Un único listener para todas las tablas del informe: se ordenan las filas
   del DOM, sin volver a construir nada. Primer clic de menor a mayor. */
document.addEventListener("click", e => {
  const th = e.target.closest("table.ordenable th[data-col]");
  if (!th) return;

  const tabla = th.closest("table");
  const col = +th.dataset.col;
  const desc = th.classList.contains("asc");

  tabla.querySelectorAll("th").forEach(x => x.classList.remove("asc", "desc"));
  th.classList.add(desc ? "desc" : "asc");

  const cuerpo = tabla.tBodies[0];
  const filas = [...cuerpo.rows];
  const crudo = tr => (tr.cells[col] && tr.cells[col].dataset.v) || "";
  const numerico = filas.every(tr => crudo(tr) === "" || !isNaN(Number(crudo(tr))));

  filas.sort((a, b) => {
    const x = crudo(a), y = crudo(b);
    // Los vacíos siempre al final, se ordene como se ordene.
    if (x === "" && y === "") return 0;
    if (x === "") return 1;
    if (y === "") return -1;
    const cmp = numerico ? Number(x) - Number(y) : x.localeCompare(y, "es");
    return desc ? -cmp : cmp;
  });
  filas.forEach(tr => cuerpo.appendChild(tr));
});

/* Una barra dentro de la celda, escalada al mayor valor de la columna. En el
   móvil se escanea la forma sin llegar a leer los números. */
function conBarra(filas, clave, formato, color){
  const vals = filas.map(f => Math.abs(+f[clave])).filter(v => isFinite(v));
  const tope = vals.length ? Math.max(...vals) : 0;
  return (v, f) => {
    const n = +(clave ? f[clave] : v);
    const ancho = tope > 0 && isFinite(n) ? Math.abs(n) / tope * 100 : 0;
    return '<span class="barra"><i style="width:' + ancho.toFixed(1) + '%' +
           (color ? ";background:" + color(n) : "") + '"></i><span>' +
           formato(v, f) + '</span></span>';
  };
}
const tinteSigno = n => n >= 0 ? "rgba(20,128,74,.18)" : "rgba(164,35,27,.18)";

const rgbDe = hex => {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
  return [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16)).join(",");
};

/* Coloreado tipo heatmap por columna, igual que heatmap_col de la app.

   Va como velo translúcido del color del tema sobre el fondo de la fila, no
   como relleno opaco: antes pintaba verde y rosa fijos con el texto en negro,
   que sobre el papel oscuro quedaban como losas fosforitas con letra ilegible.
   Así la letra sigue siendo --tinta y la celda se tiñe igual de bien en los dos
   temas. ponerTema() repinta la pestaña abierta, así que basta leer las
   variables aquí. */
function heatmapEstilo(filas, clave){
  const vals = filas.map(f => f[clave]).filter(v => v!=null && isFinite(v)).map(Math.abs);
  const m = vals.length ? Math.max(...vals) : 0;
  const pos = rgbDe(varCSS("--pos")), neg = rgbDe(varCSS("--neg"));
  return v => {
    if (v==null || !isFinite(v)) return "color:var(--tinta-3)";
    if (!v) return "";
    const i = m ? Math.min(1, Math.abs(v) / m) : 0;
    return `background-color:rgba(${v > 0 ? pos : neg},${(0.08 + 0.30 * i).toFixed(2)})`;
  };
}

function selector(id, opciones, activo, etiqueta){
  const bts = opciones.map(o => `<button data-v="${esc(o)}" aria-pressed="${o===activo}">${esc(o)}</button>`).join("");
  return `<div class="sel" id="${id}">${etiqueta?`<span>${esc(etiqueta)}</span>`:""}${bts}</div>`;
}
function alSeleccionar(id, cb){
  const c = el(id); if(!c) return;
  c.addEventListener("click", e => {
    const b = e.target.closest("button[data-v]"); if(!b) return;
    [...c.querySelectorAll("button[data-v]")].forEach(x => x.setAttribute("aria-pressed", x===b));
    cb(b.dataset.v);
  });
}


/* Barras horizontales agrupadas por categoría: hoy sólo la caída de cada fondo
   en el Covid. */
function barrasH(id, filas, o){
  const grupos = [...new Set(filas.map(o.grupo))];
  const traces = grupos.map(g => {
    const f = filas.filter(r => o.grupo(r) === g);
    return {
      type:"bar", orientation:"h", name: g || "—",
      x:f.map(o.x), y:f.map(o.y),
      // o.mio marca las barras que son posiciones tuyas: entre doscientas del
      // catálogo, las propias tienen que distinguirse sin buscarlas.
      marker:{color:(o.colores||{})[g] || "#9aa5a3",
              line: o.mio ? {color:f.map(r => o.mio(r) ? varCSS("--tinta") : "rgba(0,0,0,0)"),
                             width:f.map(r => o.mio(r) ? 2 : 0)} : undefined},
      customdata:f.map(o.custom),
      hovertemplate:o.hover
    };
  });
  const L = BASE_LAYOUT();
  L.title={text:o.titulo, font:{size: movil()?11:14}};
  L.hovermode="closest"; L.barmode="relative";
  L.xaxis={title:{text:o.xtitulo}, showgrid:true, gridcolor:"rgba(0,0,0,.08)"};
  if (o.xformato) L.xaxis.tickformat = o.xformato;
  L.yaxis={automargin:true, showgrid:false};
  L.margin={l: movil()?4:8, r:12, t:44, b:36};
  L.legend={orientation:"h", y:-0.13, font:{size: movil()?9:11}};
  if (o.linea != null) L.shapes=[{type:"line", x0:o.linea, x1:o.linea, yref:"paper", y0:0, y1:1, line:{color:"#8f1d17", dash:"dash"}}];
  pintar(id, traces, L);
}

// ─────────────────────────── drawdown ───────────────────────────
const COL_DD = ["#8f1d17","#c1121f","#e76f51"];

function pintarDrawdown(idGraf, idCards, nav, tops, titulo){
  const f = nav.f, v = nav.v;
  let pico = -Infinity; const dd = v.map(x => { if(x>pico) pico=x; return (x/pico-1)*100; });
  const traces = [{
    x:f, y:dd, type:"scatter", mode:"lines", fill:"tozeroy",
    line:{color:"#b3261e", width:1.5}, fillcolor:"rgba(179,38,30,.15)",
    hovertemplate:"%{y:.2f} %<extra></extra>", showlegend:false
  }];
  const top3 = (tops||[]).slice(0,3);
  top3.forEach((r,i) => {
    const k = f.indexOf(r.trough); if(k<0) return;
    traces.push({
      x:[r.trough], y:[dd[k]], type:"scatter", mode:"markers+text", text:["#"+(i+1)],
      textposition:"bottom center", showlegend:false,
      marker:{size:11, color:COL_DD[i%3], line:{color:varCSS("--papel"), width:1}},
      hovertemplate:`<b>Caída #${i+1}: ${pct(r.max_drawdown,2)}</b><br>Inicio: ${fecha(r.start)}<br>Valle: ${fecha(r.trough)}<br>Recuperación: ${r.recovery?fecha(r.recovery):"pendiente"}<br>Días: ${r.days_to_recover!=null?num(r.days_to_recover,0):"sin recuperar"}<extra></extra>`
    });
  });
  const L = BASE_LAYOUT();
  L.title = {text:titulo, font:{size: movil()?12:14}};
  L.yaxis.title = {text:"Drawdown (%)"}; L.showlegend=false; L.hovermode="x";
  pintar(idGraf, traces, L);

  const cont = el(idCards); if(!cont) return;
  cont.innerHTML = top3.map((r,i) => `
    <div class="tarjeta" style="border-left-color:${COL_DD[i%3]}">
      <span class="et">Caída #${i+1}</span>
      <strong class="vl" style="color:${COL_DD[i%3]}">${pct(r.max_drawdown,2)}</strong>
      <div style="margin-top:5px;font-size:.75rem;color:var(--tinta-2)">${fecha(r.start)} → ${fecha(r.trough)} → ${r.recovery?fecha(r.recovery):"pendiente"}</div>
      <div style="font-size:.72rem;color:var(--tinta-3)">${r.days_to_recover!=null?num(r.days_to_recover,0)+" días":"sin recuperar"}</div>
    </div>`).join("");
}

function metricasBt(bt){
  return `<div class="tarjetas p3">
    ${tarjeta("CAGR", pct(bt.cagr,2), tonoDe(bt.cagr))}
    ${tarjeta("Volatilidad", pct(bt.vol,2), "neu")}
    ${tarjeta("Máx. Drawdown", pct(bt.mdd,2), "neg")}
  </div>`;
}

function tablaDrawdowns(tops){
  return tabla(
    [{t:"Max DD",k:"max_drawdown",fmt:v=>pct(v,2)},
     {t:"Inicio",k:"start",fmt:fecha},
     {t:"Valle",k:"trough",fmt:fecha},
     {t:"Recuperación",k:"recovery",fmt:v=>v?fecha(v):"pendiente"},
     {t:"Días",k:"days_to_recover",fmt:v=>v==null?"—":num(v,0)}],
    tops||[]);
}

/* La cifra que importa manda; lo demás la acompaña. */
function panelResumen(R){
  // Cuántos fondos hay en cartera, sin contar la liquidez.
  const nFondos = D.situacion.posiciones.filter(p => (p["Posición"] || 0) > 0 && p.isin !== "EUR").length;
  const nTxt = nFondos + (nFondos === 1 ? " activo" : " activos");
  const signo = (R.var_eur || 0) >= 0 ? "pos" : "neg";
  // Lo que ha movido el último valor liquidativo: lo mismo que la tarjeta
  // "Variación" de Novedades, cada fondo contra su VL anterior.
  const U = D.ultimos.resumen, dia = U.var_eur;
  const diaPct = U.posicion && vale(dia) ? dia / (U.posicion - dia) : null;
  const masMenos = v => (v > 0 ? "+" : "");

  // Dos rejillas: los plazos cortos, sólo con rentabilidad, y de 1 a 7 años,
  // con rentabilidad y volatilidad. Así caben las dos a lo ancho de un móvil.
  const PL = R.plazos || [];
  const celdaR = v => '<span class="m-v ' + (!vale(v) ? "" : v >= 0 ? "pos" : "neg") + '">' + pct(v) + '</span>';
  const rejilla = (cabeceras, filas) =>
    '<div class="metricas"><div class="m-rejilla" style="grid-template-columns:max-content repeat(' + cabeceras.length + ',minmax(max-content,1fr))">' +
      '<span class="m-et"></span>' + cabeceras.map(c => '<span class="m-p">' + c + '</span>').join("") +
      filas.map(([et, celdas]) => '<span class="m-et">' + et + '</span>' + celdas.join("")).join("") +
    '</div></div>';
  const metricas =
    rejilla(["1S", "1M", "3M", "6M", "YTD"], [["Rentabilidad", [R.r1s, R.r1, R.r3, R.r6, R.ytd].map(celdaR)]]) +
    rejilla(PL.map(p => p.anios + (p.anios === 1 ? " año" : " años")), [
      ["Rentabilidad", PL.map(p => celdaR(p.ret))],
      ["Volatilidad", PL.map(p => '<span class="m-v">' + pct(p.vol) + '</span>')],
    ]) +
    '<p class="nota" style="margin:6px 0 0">La cartera de hoy con sus pesos, llevada hacia atrás. A más de un año, rentabilidad anualizada; volatilidad con cierres de mes, hasta el último mes cerrado.</p>';

  return '<section class="resumen">' +
    '<div class="hero">' +
      '<span class="et">Posición actual <span class="n-fondos">' + nTxt + '</span></span>' +
      '<strong class="cifra">' + conf(eur(R.pos_act, 0)) + '</strong>' +
      '<span class="delta ' + signo + '">' + (R.var_eur >= 0 ? "+" : "") +
        conf(eur(R.var_eur, 0)) + '  ·  ' + (R.var_pct >= 0 ? "+" : "") + pct(R.var_pct) + '</span>' +
      (vale(dia) ? '<span class="dia ' + (dia >= 0 ? "pos" : "neg") + '" title="Variación con el último valor liquidativo de cada fondo, frente al anterior">' +
        'Último VL <b>' + masMenos(dia) + conf(eur(dia, 0)) + '  ·  ' + masMenos(diaPct) + pct(diaPct, 2) + '</b></span>' : "") +
    '</div>' +
    '<div class="pie">' +
      '<span>Invertido <b>' + conf(eur(R.pos_ini, 0)) + '</b></span>' +
      // En euros: lo que le falta a la cartera de hoy para estar donde estaba en su máximo.
      '<span title="Lo que le falta a tu cartera actual (mismas posiciones) para volver a su máximo">Desde máximos <b' + (R.current_dd < 0 ? ' class="neg"' : "") + '>' + pct(R.current_dd) + '</b>' +
        (vale(R.current_dd) && vale(R.pos_act) ? '<b class="pastilla' + (R.current_dd < 0 ? ' neg' : "") + '">' + conf(eur(R.pos_act - R.pos_act / (1 + R.current_dd), 0)) + '</b>' : "") + '</span>' +
    '</div>' +
    metricas +
  '</section>';
}

// ═══════════════════════ tu cartera, calculada en el navegador ═══════════════════════
/* La web no lleva la cartera de nadie. Quien la usa sube un CSV con sus
   posiciones y aquí se calcula lo que antes venía hecho de Python —resumen,
   posiciones, backtest con proxy, caídas, últimos VL— con los precios del
   catálogo que ya van dentro. El fichero no sale del navegador: se guarda en
   ESTE navegador (localStorage) para la próxima vez, y «Quitar» lo borra. */
const CLAVE_CARTERA = "finanzas-cartera";
const LIQUIDEZ = "EUR";
const ES_RV = c => String(c || "").startsWith("Renta variable");
// Colores de la evolución por bloques: el total, la renta variable y el resto.
const COLOR_TOTAL = () => varCSS("--teal");
const COLOR_RV = () => "#c8662b";
const COLOR_RESTO = () => "#4c78a8";
const bloqueDe = c => !c ? "Otros" : ES_RV(c) ? "Renta variable" : c;
const CAMPOS_POS = ["Participaciones", "Coste_medio", "Posición", "Posición_ini", "Var", "% Var", "Perc_posicion"];
const MODELOS = {comparativa: D.ejemplos.comparativa, carteras: D.ejemplos.carteras.slice()};
const VOL_TOL = vale((D.config || {}).proxy_vol_tol) ? D.config.proxy_vol_tol : 0.30;
let MI = null;            // la cartera cargada: {nombre, filas, fuera, sinCoste}, o null

// ---------- leer el CSV ----------
/* Las cabeceras se reconocen sin acentos ni mayúsculas, y con varios nombres:
   cada banco exporta a su manera. */
const ALIAS_CSV = {
  isin: ["isin", "codigo", "codigo isin", "ticker", "simbolo", "id"],
  participaciones: ["participaciones", "participacion", "titulos", "unidades", "acciones", "cantidad", "shares", "units"],
  coste_medio: ["coste medio", "coste", "precio medio", "precio medio de compra", "precio compra", "precio de compra", "coste unitario"],
  importe: ["importe", "valor", "euros", "posicion", "valor actual", "importe actual"],
  invertido: ["invertido", "coste total", "total invertido", "importe invertido"],
  nombre: ["nombre", "nombre fondo", "fondo", "activo", "descripcion", "producto"],
};
const ALIAS_LIQUIDEZ = ["EUR", "LIQUIDEZ", "CASH", "EFECTIVO"];
const claveCol = s => normal(s).replace(/["']/g, "").trim().replace(/[\s_.-]+/g, " ");

/* "1.234,56", "1,234.56", "12,5" y "12.5": el último separador es el decimal,
   salvo que se repita (entonces es de millar). */
function aNumero(txt){
  let s = String(txt == null ? "" : txt).replace(/[\s€%$ ]/g, "");
  if (!s) return null;
  const c = s.lastIndexOf(","), p = s.lastIndexOf(".");
  if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (c >= 0) s = (s.match(/,/g).length > 1) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (p >= 0 && s.match(/\./g).length > 1) s = s.replace(/\./g, "");
  const n = Number(s);
  return isFinite(n) ? n : null;
}

/* Una línea de CSV en campos, con comillas. */
function partirLinea(linea, sep){
  const out = []; let cur = "", q = false;
  for (let i = 0; i < linea.length; i++){
    const ch = linea[i];
    if (q){
      if (ch === '"' && linea[i + 1] === '"'){ cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep){ out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim());
}

const ultimoVL = isin => {
  const f = porIsin[isin];
  if (f && vale(f.ultimo_vl)) return f.ultimo_vl;
  const s = SERIES[isin] || [];
  for (let k = s.length - 1; k >= 0; k--) if (s[k] != null) return s[k];
  return null;
};

/* Devuelve {filas, errores, avisos}. Una fila: {isin, participaciones, coste_medio, nombre}. */
function leerCSVCartera(texto){
  const lineas = String(texto || "").replace(/^﻿/, "").split(/\r\n|\n|\r/).filter(l => l.trim());
  if (lineas.length < 2) return {filas:[], errores:["El fichero está vacío o sólo tiene la cabecera."], avisos:[]};
  const cab = lineas[0];
  const cuenta = ch => cab.split(ch).length - 1;
  const sep = cuenta(";") ? ";" : cuenta("\t") ? "\t" : ",";
  const cols = partirLinea(cab, sep).map(claveCol);
  const pos = {};
  Object.entries(ALIAS_CSV).forEach(([k, alias]) => {
    const i = cols.findIndex(c => c === k.replace("_", " ") || alias.includes(c));
    if (i >= 0) pos[k] = i;
  });
  if (pos.isin == null || (pos.participaciones == null && pos.importe == null))
    return {filas:[], avisos:[], errores:[
      "No encuentro las columnas. Hacen falta <code>isin</code> y <code>participaciones</code> (o <code>importe</code>, en euros). " +
      "Cabecera leída: <code>" + esc(partirLinea(cab, sep).join(" | ")) + "</code>."]};

  const avisos = [], porId = new Map();
  for (let n = 1; n < lineas.length; n++){
    const c = partirLinea(lineas[n], sep);
    const dato = k => pos[k] == null ? null : c[pos[k]];
    let isin = String(dato("isin") || "").trim().toUpperCase();
    if (!isin) continue;
    if (ALIAS_LIQUIDEZ.includes(isin)) isin = LIQUIDEZ;
    let parts = aNumero(dato("participaciones"));
    const importe = aNumero(dato("importe"));
    let coste = aNumero(dato("coste_medio"));
    const invertido = aNumero(dato("invertido"));
    // Con el importe en euros y sin participaciones: participaciones = euros ÷ último VL.
    if (parts == null && importe != null){
      const vl = isin === LIQUIDEZ ? 1 : ultimoVL(isin);
      if (vl) parts = importe / vl;
    }
    if (isin === LIQUIDEZ && coste == null) coste = 1;
    if (coste == null && invertido != null && parts) coste = invertido / parts;
    if (!(parts > 0)){ avisos.push(`Línea ${n + 1} (${esc(isin)}): sin participaciones ni importe válidos; se ignora.`); continue; }
    const r = porId.get(isin);
    if (r){
      // El mismo activo dos veces (dos cuentas, dos compras): se suma, y el coste medio se pondera.
      r.coste_medio = (r.coste_medio != null && coste != null) ? (r.coste_medio * r.participaciones + coste * parts) / (r.participaciones + parts) : null;
      r.participaciones += parts;
      r.repetido = true;
    } else porId.set(isin, {isin, participaciones:parts, coste_medio:coste, nombre:dato("nombre") || ""});
  }
  const filas = [...porId.values()];
  const rep = filas.filter(r => r.repetido).map(r => r.isin);
  if (rep.length) avisos.push("Aparecen varias veces y se han sumado: " + rep.map(esc).join(", ") + ".");
  filas.forEach(r => delete r.repetido);
  if (!filas.length) return {filas, avisos, errores:["No hay ninguna posición válida en el fichero."]};
  return {filas, avisos, errores:[]};
}

// ═════════════ histórico de operaciones ═════════════
/* En vez del CSV de posiciones se puede subir uno de operaciones (fecha, isin,
   tipo, participaciones y/o importe). De él salen las posiciones de hoy, con su
   coste medio, y además la historia real: lo aportado, lo que valía la cartera
   cada día, la rentabilidad, la TIR y lo ganado al vender. Todo en el navegador. */
const ALIAS_OPS = {
  fecha: ["fecha", "fecha operacion", "fecha de operacion", "fecha valor", "fecha ejecucion", "fecha orden", "date", "dia"],
  tipo: ["tipo", "operacion", "tipo operacion", "tipo de operacion", "movimiento", "concepto", "sentido", "type"],
  precio: ["precio", "vl", "valor liquidativo", "precio unitario", "cotizacion", "price"],
};
const NOMBRE_TIPO = {compra:"Compra", venta:"Venta", traspaso_entrada:"Traspaso (entrada)", traspaso_salida:"Traspaso (salida)"};
// En un mismo día, primero lo que sale y luego lo que entra.
const ORDEN_TIPO = {traspaso_salida:0, venta:1, compra:2, traspaso_entrada:3};

function tipoOperacion(txt, signo){
  const t = normal(txt).trim();
  if (/traspas|transfer/.test(t)){
    if (/entrada|recib|destino|alta|\bin\b/.test(t)) return "traspaso_entrada";
    if (/salida|envi|origen|baja|\bout\b/.test(t)) return "traspaso_salida";
    return signo < 0 ? "traspaso_salida" : signo > 0 ? "traspaso_entrada" : null;
  }
  if (/vent|reembols|retirad|rescat|sell|vend/.test(t)) return "venta";
  if (/compr|suscri|aportac|ingres|buy/.test(t)) return "compra";
  if (!t) return signo < 0 ? "venta" : signo > 0 ? "compra" : null;
  return null;
}

/* "02/01/2023", "2/1/23", "02-01-2023" o "2023-01-02" → "2023-01-02". */
function aFecha(txt){
  const s = String(txt == null ? "" : txt).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), a, me, d;
  if (m){ a = +m[1]; me = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))){ d = +m[1]; me = +m[2]; a = +m[3]; if (a < 100) a += 2000; }
  else return null;
  if (me < 1 || me > 12 || d < 1 || d > 31) return null;
  return a + "-" + String(me).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}

/* Índice de la última fecha de precios que no pasa de `iso` (-1 si es anterior a todas). */
function indiceHasta(iso){
  let lo = 0, hi = FECHAS.length - 1, r = -1;
  while (lo <= hi){ const m = (lo + hi) >> 1; if (FECHAS[m] <= iso){ r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
/* El precio de un activo en una fecha: el último conocido hasta ese día o, si
   aún no tenía, el primero que tuvo. */
function precioEn(isin, iso){
  if (isin === LIQUIDEZ) return 1;
  const s = SERIES[isin];
  if (!s) return null;
  const t = indiceHasta(iso);
  for (let k = t; k >= 0; k--) if (s[k] != null) return s[k];
  for (let k = Math.max(t, 0); k < s.length; k++) if (s[k] != null) return s[k];
  return null;
}

function cabeceraCSV(texto){
  const lineas = String(texto || "").replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter(l => l.trim());
  const cab = lineas[0] || "";
  const cuenta = ch => cab.split(ch).length - 1;
  const sep = cuenta(";") ? ";" : cuenta("\t") ? "\t" : ",";
  return {lineas, sep, cab, cols:partirLinea(cab, sep).map(claveCol)};
}
/* Un fichero de operaciones se reconoce por tener fecha. */
const esCSVOperaciones = texto => cabeceraCSV(texto).cols.some(c => c === "fecha" || ALIAS_OPS.fecha.includes(c));

/* Devuelve {ops, errores, avisos}. Una operación:
   {fecha, isin, tipo, participaciones, importe, nombre}, todo en positivo. */
function leerCSVOperaciones(texto){
  const {lineas, sep, cab, cols} = cabeceraCSV(texto);
  if (lineas.length < 2) return {ops:[], errores:["El fichero está vacío o sólo tiene la cabecera."], avisos:[]};
  const pos = {};
  Object.entries(Object.assign({}, ALIAS_CSV, ALIAS_OPS)).forEach(([k, alias]) => {
    const i = cols.findIndex(c => c === k.replace("_", " ") || alias.includes(c));
    if (i >= 0) pos[k] = i;
  });
  if (pos.fecha == null || pos.isin == null || (pos.participaciones == null && pos.importe == null))
    return {ops:[], avisos:[], errores:[
      "No encuentro las columnas. Un fichero de operaciones necesita <code>fecha</code>, <code>isin</code> y <code>participaciones</code> o <code>importe</code> (mejor las dos), y conviene <code>tipo</code> (compra, venta, traspaso_salida, traspaso_entrada). " +
      "Cabecera leída: <code>" + esc(partirLinea(cab, sep).join(" | ")) + "</code>."]};

  const ops = [], avisos = [], fuera = new Set();
  for (let n = 1; n < lineas.length; n++){
    const c = partirLinea(lineas[n], sep);
    const dato = k => pos[k] == null ? null : c[pos[k]];
    let isin = String(dato("isin") || "").trim().toUpperCase();
    if (!isin) continue;
    if (ALIAS_LIQUIDEZ.includes(isin)) isin = LIQUIDEZ;
    const dia = aFecha(dato("fecha"));
    let parts = aNumero(dato("participaciones")), importe = aNumero(dato("importe"));
    const signo = Math.sign(parts || importe || 0);
    const tipo = tipoOperacion(dato("tipo"), signo);
    if (!dia){ avisos.push(`Línea ${n + 1}: fecha no válida (<code>${esc(dato("fecha") || "")}</code>); se ignora.`); continue; }
    if (!tipo){ avisos.push(`Línea ${n + 1}: no sé si <code>${esc(dato("tipo") || "")}</code> es compra, venta o traspaso; se ignora.`); continue; }
    if (isin !== LIQUIDEZ && !(porIsin[isin] && SERIES[isin])){ fuera.add(isin); continue; }
    parts = parts != null ? Math.abs(parts) : null;
    importe = importe != null ? Math.abs(importe) : null;
    const precioCSV = aNumero(dato("precio")) ?? aNumero(dato("coste_medio"));
    const vl = precioCSV > 0 ? precioCSV : precioEn(isin, dia);
    if (!(parts > 0) && importe > 0 && vl) parts = importe / vl;
    if (!(importe > 0) && parts > 0 && vl) importe = parts * vl;
    if (!(parts > 0) || !(importe > 0)){ avisos.push(`Línea ${n + 1} (${esc(isin)}): sin participaciones ni importe válidos; se ignora.`); continue; }
    ops.push({fecha:dia, isin, tipo, participaciones:parts, importe, nombre:dato("nombre") || "", n});
  }
  if (fuera.size) avisos.unshift("No están en el catálogo y sus operaciones no se cuentan: " + [...fuera].map(i => "<code>" + esc(i) + "</code>").join(", ") + ". Comprueba el ISIN en el buscador de arriba.");
  ops.sort((a, b) => a.fecha.localeCompare(b.fecha) || ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] || a.n - b.n);
  if (!ops.length) return {ops, avisos, errores:["No hay ninguna operación válida en el fichero."]};
  return {ops, avisos, errores:[]};
}

/* Las posiciones de hoy a partir de las operaciones, con coste medio
   ponderado. Una venta deja ganancia realizada (importe − su parte del coste);
   un traspaso no: su coste pasa al fondo de destino, como en los traspasos
   entre fondos en España. Marca en cada operación lo que de verdad cuenta
   (q, importeEf) para que la historia diga lo mismo que las posiciones. */
function posicionesDeOps(ops){
  const P = new Map(), avisos = [];
  let realizadas = 0, poolCoste = 0, poolImporte = 0;
  ops.forEach(o => {
    if (!P.has(o.isin)) P.set(o.isin, {participaciones:0, coste:0, nombre:o.nombre});
    const p = P.get(o.isin);
    if (o.nombre && !p.nombre) p.nombre = o.nombre;
    o.ignorada = false; o.q = o.participaciones; o.importeEf = o.importe; o.resultado = null;
    if (o.tipo === "compra" || o.tipo === "traspaso_entrada"){
      let coste = o.importe;
      if (o.tipo === "traspaso_entrada" && poolImporte > 0){
        const k = Math.min(1, o.importe / poolImporte);
        coste = poolCoste * k; poolCoste -= coste; poolImporte -= poolImporte * k;
      }
      p.participaciones += o.participaciones; p.coste += coste;
      return;
    }
    if (p.participaciones <= 1e-9){
      avisos.push(`${fecha(o.fecha)} · ${esc(nombreDe(o.isin))}: ${NOMBRE_TIPO[o.tipo].toLowerCase()} de algo que no se tenía; se ignora.`);
      o.ignorada = true; return;
    }
    if (o.participaciones > p.participaciones * (1 + 1e-6)){
      avisos.push(`${fecha(o.fecha)} · ${esc(nombreDe(o.isin))}: salen más participaciones de las que había (${num(o.participaciones, 4)} de ${num(p.participaciones, 4)}); se cuenta como todo lo que había.`);
      o.importeEf = o.importe * p.participaciones / o.participaciones;
      o.q = p.participaciones;
    }
    const coste = p.coste * Math.min(1, o.q / p.participaciones);
    if (o.tipo === "venta"){ o.resultado = o.importeEf - coste; realizadas += o.resultado; }
    else { poolCoste += coste; poolImporte += o.importeEf; }
    p.participaciones -= o.q; p.coste -= coste;
    if (p.participaciones < 1e-9){ p.participaciones = 0; p.coste = 0; }
  });
  const filas = [...P.entries()].filter(([, p]) => p.participaciones > 1e-6)
    .map(([isin, p]) => ({isin, participaciones:p.participaciones, coste_medio:p.coste / p.participaciones, nombre:p.nombre}));
  return {filas, realizadas, avisos};
}

/* TIR anual de unos flujos [[fecha, euros]] (negativo lo que entra en la
   cartera, positivo lo que sale y el valor final), por bisección. */
function tirAnual(flujos){
  if (flujos.length < 2) return null;
  const d0 = Date.parse(flujos[0][0]);
  const vna = r => flujos.reduce((a, [d, x]) => a + x / Math.pow(1 + r, (Date.parse(d) - d0) / 864e5 / 365), 0);
  let lo = -0.99, hi = 10, flo = vna(lo), fhi = vna(hi);
  if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
  for (let k = 0; k < 200; k++){
    const m = (lo + hi) / 2, fm = vna(m);
    if (Math.abs(fm) < 1e-7) return m;
    if (flo * fm < 0){ hi = m; fhi = fm; } else { lo = m; flo = fm; }
  }
  return (lo + hi) / 2;
}

/* Día a día desde la primera operación: lo que valía la cartera, lo aportado
   (compras menos ventas; los traspasos no cuentan) y un índice de rentabilidad
   que descuenta las aportaciones (rentabilidad ponderada por tiempo). Lo que
   está en camino entre la salida y la entrada de un traspaso sigue contando. */
function calcularHistoria(ops, realizadas){
  const validas = ops.filter(o => !o.ignorada);
  if (!validas.length) return null;
  const desde = iso => { let t = indiceHasta(iso); if (t < 0 || FECHAS[t] < iso) t++; return Math.min(Math.max(t, 0), FECHAS.length - 1); };
  const porDia = new Map();
  validas.forEach(o => { const t = desde(o.fecha); if (!porDia.has(t)) porDia.set(t, []); porDia.get(t).push(o); });
  const t0 = Math.min(...porDia.keys());
  const uds = {}, precio = {};
  let transito = 0, aportado = 0, bruto = 0, retirado = 0, indice = 1, vPrev = 0;
  const f = [], valor = [], aport = [], idx = [];
  for (let t = t0; t < FECHAS.length; t++){
    let flujo = 0;
    (porDia.get(t) || []).forEach(o => {
      precio[o.isin] = o.importeEf / o.q;
      if (o.tipo === "compra"){ uds[o.isin] = (uds[o.isin] || 0) + o.q; flujo += o.importeEf; bruto += o.importeEf; }
      else if (o.tipo === "venta"){ uds[o.isin] -= o.q; flujo -= o.importeEf; retirado += o.importeEf; }
      else if (o.tipo === "traspaso_salida"){ uds[o.isin] -= o.q; transito += o.importeEf; }
      else { uds[o.isin] = (uds[o.isin] || 0) + o.q; transito = Math.max(0, transito - o.importeEf); }
    });
    aportado += flujo;
    let v = transito;
    for (const i in uds){
      if (Math.abs(uds[i]) < 1e-9) continue;
      const s = SERIES[i];
      if (s && s[t] != null) precio[i] = s[t];
      v += uds[i] * (precio[i] || 0);
    }
    if (vPrev > 0) indice *= (v - flujo) / vPrev;
    f.push(FECHAS[t]); valor.push(v); aport.push(aportado); idx.push(indice);
    vPrev = v;
  }
  const n = f.length - 1, anios = diasEntre(f[0], f[n]) / 365.25;
  const flujos = validas.filter(o => o.tipo === "compra" || o.tipo === "venta")
    .map(o => [o.fecha, o.tipo === "compra" ? -o.importeEf : o.importeEf]);
  flujos.push([f[n], valor[n]]);
  return {
    f, valor, aportado:aport, indice:idx,
    aportado_bruto:bruto, retirado, aportado_neto:aportado, valor_hoy:valor[n],
    ganancia:valor[n] + retirado - bruto, realizadas,
    twr:idx[n] - 1, twr_anual:anios >= 1 ? Math.pow(idx[n], 1 / anios) - 1 : null,
    tir:tirAnual(flujos), anios, desde:f[0],
    operaciones:ops,
  };
}

/* Del texto de un CSV de operaciones a {filas, extra, avisos, errores}: lo que
   necesita cargarFilas, más la historia para pegarla a la cartera. */
function prepararOperaciones(texto){
  const L = leerCSVOperaciones(texto);
  if (L.errores.length) return {errores:L.errores, avisos:L.avisos};
  const P = posicionesDeOps(L.ops);
  const avisos = L.avisos.concat(P.avisos);
  if (!P.filas.length) return {avisos, errores:["Después de todas las operaciones no queda ninguna posición abierta."]};
  return {filas:P.filas, avisos, errores:[],
          extra:{operaciones_csv:texto, historia:calcularHistoria(L.ops, P.realizadas)}};
}

// ---------- backtest con proxy (lo mismo que calculos.py) ----------
let RETORNOS = null;
/* pct_change de cada serie rellenada: NaN hasta su primer dato. */
function retornosDiarios(){
  if (RETORNOS) return RETORNOS;
  RETORNOS = {};
  const T = FECHAS.length;
  Object.keys(SERIES).forEach(c => {
    const s = SERIES[c], r = new Float64Array(T).fill(NaN);
    for (let t = 1; t < T; t++){ const a = s[t - 1], b = s[t]; if (a != null && b != null && a !== 0) r[t] = b / a - 1; }
    RETORNOS[c] = r;
  });
  return RETORNOS;
}

/* Los huecos de un activo joven se rellenan con la media de sus pares —misma
   categoría y volatilidad parecida; si no hay, toda la categoría; si tampoco,
   su bloque (renta variable o lo demás)— reescalada a su propia volatilidad.
   Es compute_proxy_returns de src/calculos.py. */
function retornosConProxy(isin){
  const R = retornosDiarios(), r = R[isin].slice();
  const f = porIsin[isin];
  if (!f || !f.categoria || !r.some(isNaN)) return r;
  const cat = f.categoria, vi = f.vol_anual;
  const catDe = c => (porIsin[c] || {}).categoria;
  const volDe = c => (porIsin[c] || {}).vol_anual;
  const todas = Object.keys(SERIES);
  let pares = todas.filter(c => c !== isin && catDe(c) === cat);
  if (!pares.length) pares = todas.filter(c => c !== isin && catDe(c) && ES_RV(catDe(c)) === ES_RV(cat));
  if (!pares.length) return r;
  const paresVol = vale(vi) && vi > 0
    ? pares.filter(c => vale(volDe(c)) && (1 - VOL_TOL) * vi <= volDe(c) && volDe(c) <= (1 + VOL_TOL) * vi) : [];
  const media = (lista, t) => { let s = 0, n = 0; for (const c of lista){ const x = R[c][t]; if (!isNaN(x)){ s += x; n++; } } return n ? s / n : NaN; };
  const idx = [], val = [];
  for (let t = 0; t < r.length; t++){
    if (!isNaN(r[t])) continue;
    let p = paresVol.length ? media(paresVol, t) : NaN;
    if (isNaN(p)) p = media(pares, t);
    if (!isNaN(p)){ idx.push(t); val.push(p); }
  }
  if (!val.length) return r;
  const m = val.reduce((a, b) => a + b, 0) / val.length;
  const sd = val.length > 1 ? Math.sqrt(val.reduce((a, b) => a + (b - m) * (b - m), 0) / (val.length - 1)) : NaN;
  const vp = sd * Math.sqrt(252);
  const k = vale(vi) && vi > 0 && vp > 0 ? vi / vp : 1;
  idx.forEach((t, j) => { r[t] = m + (val[j] - m) * k; });
  return r;
}

/* Cierres de mes de una serie, sin el mes en curso hasta su último día hábil
   (cierre_mensual de calculos.py). */
function cierresMensuales(f, v){
  const meses = [], vals = [];
  for (let i = 0; i < f.length; i++){
    const m = f[i].slice(0, 7);
    if (meses.length && meses[meses.length - 1] === m) vals[vals.length - 1] = v[i];
    else { meses.push(m); vals.push(v[i]); }
  }
  const d = new Date(f[f.length - 1] + "T00:00:00Z");
  const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  while (fin.getUTCDay() === 0 || fin.getUTCDay() === 6) fin.setUTCDate(fin.getUTCDate() - 1);
  if (d < fin){ meses.pop(); vals.pop(); }
  return {meses, vals};
}

/* Volatilidad anualizada con cierres de mes; con `anios`, sólo esa ventana. */
function volMensual(f, v, anios){
  const c = cierresMensuales(f, v);
  let vals = c.vals;
  if (anios && c.meses.length){
    const clave = m => { const [a, b] = m.split("-").map(Number); return a * 12 + b - 1; };
    const k0 = clave(c.meses[c.meses.length - 1]) - 12 * anios;
    vals = vals.filter((_, i) => clave(c.meses[i]) >= k0);
  }
  const r = [];
  for (let i = 1; i < vals.length; i++) r.push(vals[i] / vals[i - 1] - 1);
  if (r.length < 2) return null;
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) * (b - m), 0) / (r.length - 1) * 12);
}

const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/* Los n peores episodios de caída, del peor al menos malo (peores_drawdowns). */
function peoresCaidas(f, v, n){
  const ep = []; let pico = -Infinity, ini = 0, cur = null;
  for (let i = 0; i < v.length; i++){
    if (v[i] > pico) pico = v[i];
    const dd = v[i] / pico - 1;
    if (dd === 0){
      if (cur){ cur.recovery = f[i]; cur.days_to_recover = diasEntre(cur.start, f[i]); ep.push(cur); cur = null; }
      ini = i;
    } else if (!cur) cur = {max_drawdown:dd, start:f[ini], trough:f[i], recovery:null, days_to_recover:null};
    else if (dd < cur.max_drawdown){ cur.max_drawdown = dd; cur.trough = f[i]; }
  }
  if (cur) ep.push(cur);
  return ep.sort((a, b) => a.max_drawdown - b.max_drawdown).slice(0, n);
}

/* Cartera de pesos fijos ({isin: peso}, suman 1), reequilibrada cada día
   (backtest_cartera_extendido). */
function backtestPesos(pesos){
  const ids = Object.keys(pesos).filter(i => SERIES[i] && pesos[i] > 0);
  if (!ids.length) return null;
  const Rs = ids.map(retornosConProxy), W = ids.map(i => pesos[i]);
  const f = [], v = [];
  let nav = 1;
  for (let t = 0; t < FECHAS.length; t++){
    let r = 0, ok = true;
    for (let j = 0; j < ids.length; j++){ const x = Rs[j][t]; if (isNaN(x)){ ok = false; break; } r += W[j] * x; }
    if (!ok) continue;
    nav *= 1 + r; f.push(FECHAS[t]); v.push(nav);
  }
  if (f.length < 30) return null;
  const anios = diasEntre(f[0], f[f.length - 1]) / 365.25;
  const drawdowns = peoresCaidas(f, v, 10);
  return {nav:{f, v}, cagr:Math.pow(v[v.length - 1], 1 / anios) - 1, vol:volMensual(f, v),
          mdd:drawdowns.length ? drawdowns[0].max_drawdown : 0, drawdowns};
}

// ---------- fechas, como DateOffset de pandas ----------
/* Restar meses sin desbordar: el 31 de marzo menos un mes es el 28 de febrero. */
function restaMeses(iso, k){
  const [a, m, d] = iso.split("-").map(Number);
  const t = a * 12 + (m - 1) - k, an = Math.floor(t / 12), me = t - an * 12;
  const dm = new Date(Date.UTC(an, me + 1, 0)).getUTCDate();
  return an + "-" + String(me + 1).padStart(2, "0") + "-" + String(Math.min(d, dm)).padStart(2, "0");
}
function valorEn(f, v, iso){
  if (!f.length || f[0] > iso) return null;
  let lo = 0, hi = f.length - 1;
  while (lo < hi){ const m = (lo + hi + 1) >> 1; if (f[m] <= iso) lo = m; else hi = m - 1; }
  return v[lo];
}

// ---------- repartos de una cartera de pesos ----------
function repartos(pesos){
  const w = Object.entries(pesos), tot = w.reduce((a, [, x]) => a + x, 0) || 1;
  const por_bloque = {}, rvObj = {};
  let rv = 0;
  w.forEach(([i, x]) => {
    const cat = (porIsin[i] || {}).categoria, p = x / tot;
    por_bloque[bloqueDe(cat)] = (por_bloque[bloqueDe(cat)] || 0) + p;
    if (ES_RV(cat)){ rv += p; rvObj[cat] = (rvObj[cat] || 0) + p; }
  });
  const rv_por_objetivo = {};
  if (rv > 0) Object.entries(rvObj).forEach(([c, p]) => { rv_por_objetivo[c] = p / rv; });
  return {rv, por_bloque, rv_por_objetivo};
}

function donutRiesgo(pesos){
  const O = D.orden, topes = O.topes_riesgo || [], etq = O.riesgo_etiquetado || [];
  const suma = {};
  Object.entries(pesos).forEach(([i, p]) => {
    const f = porIsin[i] || {};
    const vol = vale(f.vol_year_5) ? f.vol_year_5 : f.vol_year_3;
    let e = "Sin clasificar";
    if (vale(vol)){ const k = topes.findIndex(t => t == null || vol < t); if (k >= 0) e = etq[k]; }
    suma[e] = (suma[e] || 0) + p;
  });
  return etq.filter(e => suma[e] > 0).map(e => ({riesgo:e, peso:suma[e], color:(D.colores.riesgo_etiquetado || {})[e]}));
}

// ---------- aplicar la cartera: rellena D como lo hacía Python ----------
function quitarDatosCartera(){
  FONDOS.forEach(f => CAMPOS_POS.forEach(c => { delete f[c]; }));
  D.situacion = null; D.ultimos = null;
  delete D.backtest.cartera; delete D.backtest.rv; delete D.backtest.rf;
  D.ejemplos.comparativa = MODELOS.comparativa;
  D.ejemplos.carteras = MODELOS.carteras.slice();
  MI = null;
}

/* Calcula todo con las filas leídas. Devuelve false si no queda ninguna
   posición del catálogo. */
function calcularCartera(nombre, filas){
  quitarDatosCartera();
  const dentro = [], fuera = [], sinCoste = [];
  filas.forEach(r => (porIsin[r.isin] && SERIES[r.isin] ? dentro : fuera).push(r));
  if (!dentro.length) return {ok:false, fuera};

  // ---- posiciones ----
  dentro.forEach(r => {
    const f = porIsin[r.isin], vl = ultimoVL(r.isin) || 0;
    const posicion = vl * r.participaciones;
    // Sin coste medio no se sabe lo ganado: cuenta como si no hubiera ganado nada.
    if (r.coste_medio == null) sinCoste.push(r.isin);
    const ini = r.coste_medio != null ? r.coste_medio * r.participaciones : posicion;
    Object.assign(f, {
      Participaciones:r.participaciones, Coste_medio:r.coste_medio,
      "Posición":posicion, "Posición_ini":ini, Var:posicion - ini,
      "% Var":ini ? (posicion / ini - 1) * 100 : 0,
    });
  });
  const mios = dentro.map(r => porIsin[r.isin]);
  const total = mios.reduce((a, f) => a + f["Posición"], 0);
  mios.forEach(f => { f.Perc_posicion = total ? f["Posición"] / total * 100 : 0; });
  const pesos = Object.fromEntries(mios.filter(f => f["Posición"] > 0).map(f => [f.isin, f["Posición"] / total]));

  // ---- backtest: la cartera, su renta variable y lo demás ----
  const sub = rv => {
    const w = Object.entries(pesos).filter(([i]) => ES_RV(porIsin[i].categoria) === rv);
    const t = w.reduce((a, [, x]) => a + x, 0);
    return t > 0 ? backtestPesos(Object.fromEntries(w.map(([i, x]) => [i, x / t]))) : null;
  };
  const bt = backtestPesos(pesos);
  D.backtest.cartera = bt;
  D.backtest.rv = sub(true);
  D.backtest.rf = sub(false);

  // ---- resumen ----
  const pos_ini = mios.reduce((a, f) => a + f["Posición_ini"], 0);
  const R = {pos_ini, pos_act:total, var_eur:total - pos_ini, var_pct:pos_ini ? (total - pos_ini) / pos_ini : null,
             current_dd:null, r1s:null, r1:null, r3:null, r6:null, ytd:null, plazos:[]};
  if (bt){
    const {f, v} = bt.nav, n = v.length - 1, hoy = f[n];
    let pico = -Infinity; v.forEach(x => { if (x > pico) pico = x; });
    const desde = iso => valorEn(f, v, iso);
    const total_ = v0 => v0 ? v[n] / v0 - 1 : null;
    const anual = (v0, a) => v0 ? Math.pow(v[n] / v0, 1 / a) - 1 : null;
    const semana = new Date(Date.parse(hoy) - 7 * 864e5).toISOString().slice(0, 10);
    Object.assign(R, {
      current_dd:v[n] / pico - 1,
      r1s:total_(desde(semana)), r1:total_(desde(restaMeses(hoy, 1))), r3:total_(desde(restaMeses(hoy, 3))),
      r6:total_(desde(restaMeses(hoy, 6))), ytd:total_(desde((+hoy.slice(0, 4) - 1) + "-12-31")),
      plazos:[1, 2, 3, 4, 5, 7].map(a => {
        const ret = anual(desde(restaMeses(hoy, 12 * a)), a);
        return {anios:a, ret, vol:ret != null ? volMensual(f, v, a) : null};
      }),
    });
  }

  const suma = (clave) => {
    const g = {};
    mios.forEach(f => { const k = clave(f); g[k] = (g[k] || 0) + f["Posición"]; });
    return Object.entries(g);
  };
  D.situacion = {
    resumen:R,
    posiciones:mios.map(f => ({nombre_fondo:f.nombre_fondo, isin:f.isin, categoria:f.categoria,
                               categoria_riesgo:f.categoria_riesgo, "Posición":f["Posición"], Var:f.Var, "% Var":f["% Var"]})),
    por_categoria:suma(f => bloqueDe(f.categoria)).map(([categoria, p]) => ({categoria, "Posición":p})),
    por_riesgo:suma(f => f.categoria_riesgo || "Sin clasificar").map(([categoria_riesgo, p]) => ({categoria_riesgo, "Posición":p}))
                 .sort((a, b) => b["Posición"] - a["Posición"]),
    rv_por_fondo:mios.filter(f => ES_RV(f.categoria) && f["Posición"] > 0)
                 .sort((a, b) => b["Posición"] - a["Posición"])
                 .map(f => ({nombre_fondo:f.nombre_fondo, "Posición":f["Posición"]})),
  };

  // ---- último valor liquidativo de cada posición ----
  const U = mios.filter(f => f.fecha_vl && vale(f.vl_previo)).map(f => {
    const vl = ultimoVL(f.isin), prev = f.vl_previo;
    return {isin:f.isin, nombre_fondo:f.nombre_fondo, categoria:f.categoria, fecha:f.fecha_vl, fecha_previa:f.fecha_previa,
            dias_sin_actualizar:diasEntre(f.fecha_vl, ULTIMA), vl, vl_previo:prev,
            var:prev ? vl / prev - 1 : null, var_eur:(vl - prev) * f.Participaciones, posicion:vl * f.Participaciones};
  }).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.var_eur || 0) - (a.var_eur || 0));
  const top = U.length ? U[0].fecha : null;
  D.ultimos = {fondos:U, ultima_fecha:ULTIMA, resumen:{
    n:U.length, al_dia:U.filter(u => u.fecha === top).length,
    var_eur:U.reduce((a, u) => a + (u.var_eur || 0), 0), posicion:U.reduce((a, u) => a + (u.posicion || 0), 0)}};

  // ---- frente a las carteras modelo ----
  if (bt){
    D.ejemplos.carteras = [Object.assign({
      id:"actual", nombre:MIA, tipo:"actual",
      posiciones:Object.entries(pesos).map(([i, w]) => ({isin:i, fondo:nombreDe(i), bloque:bloqueDe(porIsin[i].categoria), perc:Math.round(w * 10000) / 100}))
                   .sort((a, b) => b.perc - a.perc),
      donut:donutRiesgo(pesos), backtest:bt,
    }, repartos(pesos))].concat(MODELOS.carteras);
    // La comparativa, recortada a las fechas en que hay de todo.
    const C0 = MODELOS.comparativa, mapa = new Map(bt.nav.f.map((d, i) => [d, bt.nav.v[i]]));
    const quedan = C0.fechas.map(d => mapa.has(d));
    const fechas = C0.fechas.filter((_, i) => quedan[i]);
    const series = {[MIA]:fechas.map(d => mapa.get(d))};
    Object.entries(C0.series).forEach(([k, s]) => { series[k] = s.filter((_, i) => quedan[i]); });
    D.ejemplos.comparativa = fechas.length ? {fechas, series} : {fechas:bt.nav.f, series:{[MIA]:bt.nav.v}};
  }

  MI = {nombre, filas, fuera, sinCoste};
  return {ok:true, fuera, sinCoste};
}

// ---------- cargar, guardar y quitar ----------
let avisosCarga = [];      // lo que se enseña arriba de «Mi cartera» tras subir un fichero

function guardarCartera(){
  const g = MI.operaciones_csv ? {nombre:MI.nombre, operaciones_csv:MI.operaciones_csv} : {nombre:MI.nombre, filas:MI.filas};
  try { localStorage.setItem(CLAVE_CARTERA, JSON.stringify(g)); } catch(e){}
}

/* Tras cualquier cambio: la cabecera, los fondos del buscador, los destacados
   de Análisis y la pestaña que se esté viendo. */
function trasCambiarCartera(irA){
  BUSCABLES.forEach(b => { b.pos = (porIsin[b.isin] || {})["Posición"] || 0; });
  if (!estadoAn.destPropios) estadoAn.destacados = null;
  if (!MI && estadoAn.ambito === "En cartera") estadoAn.ambito = "Selección";
  if (MI && !estadoAn.ambitoTocado) estadoAn.ambito = "En cartera";
  pintarBotonCartera();
  cerrarFicha();
  if (irA && !el("tab-" + irA).hidden) redibujar();
  else if (irA){ graficos.forEach(g => { try { Plotly.purge(g); } catch(e){} }); graficos.length = 0; pintadas.clear(); abrir(irA); }
  else redibujar();
}

function cargarTextoCartera(nombre, texto){
  // Con columna de fecha es un histórico de operaciones; si no, posiciones.
  const L = esCSVOperaciones(texto) ? prepararOperaciones(texto) : leerCSVCartera(texto);
  if (L.errores.length){
    // Un fichero mal hecho no tira la cartera que ya hubiera: sólo se avisa.
    avisosCarga = L.errores.map(t => ({t:esc(nombre) + ": " + t, mal:true})).concat(L.avisos.map(t => ({t})));
    trasCambiarCartera("cartera");
    return;
  }
  cargarFilas(nombre, L.filas, L.avisos, true, L.extra);
}

/* extra: lo que se pega a la cartera además de las filas (la historia, si
   viene de un fichero de operaciones). */
function cargarFilas(nombre, filas, avisos, guardar, extra){
  if (!filas.some(r => porIsin[r.isin] && SERIES[r.isin])){
    avisosCarga = [{mal:true, t:esc(nombre) + ": ninguna posición está en el catálogo de la web (" +
      filas.map(r => "<code>" + esc(r.isin) + "</code>").join(", ") + "). Comprueba los ISIN en el buscador de arriba."}];
    trasCambiarCartera("cartera");
    return;
  }
  const res = calcularCartera(nombre, filas);
  avisosCarga = (avisos || []).map(t => ({t}));
  if (res.fuera.length)
    avisosCarga.unshift({mal:!res.ok, t:(res.ok ? "No están en el catálogo y no se cuentan: " : "Ninguna posición está en el catálogo de la web: ") +
      res.fuera.map(r => "<code>" + esc(r.isin) + "</code>" + (r.nombre ? " (" + esc(r.nombre) + ")" : "")).join(", ") +
      ". Comprueba el ISIN en el buscador de arriba."});
  if (res.ok && res.sinCoste.length)
    avisosCarga.push({t:"Sin coste medio, se cuentan como si no hubieran ganado ni perdido: " + res.sinCoste.map(i => esc(nombreDe(i))).join(", ") + "."});
  if (res.ok && extra) Object.assign(MI, extra);
  if (res.ok && guardar) guardarCartera();
  trasCambiarCartera("cartera");
}

function quitarCartera(){
  quitarDatosCartera();
  avisosCarga = [];
  try { localStorage.removeItem(CLAVE_CARTERA); } catch(e){}
  trasCambiarCartera("cartera");
}

function leerFicheroCartera(fichero){
  if (!fichero) return;
  const r = new FileReader();
  r.onload = () => {
    let t = r.result;
    // Excel en Windows guarda a veces en Latin-1: si sale el carácter de
    // reemplazo, se vuelve a leer con esa codificación.
    if (typeof t === "string" && t.includes("�")){
      const r2 = new FileReader();
      r2.onload = () => cargarTextoCartera(fichero.name, r2.result);
      r2.readAsText(fichero, "windows-1252");
      return;
    }
    cargarTextoCartera(fichero.name, t);
  };
  r.readAsText(fichero, "utf-8");
}

// La cartera de ejemplo es sólo para probar: no se recuerda al volver a la web.
const NOMBRE_EJEMPLO = "Cartera de ejemplo";
const NOMBRES_EJEMPLO_ANTIGUOS = ["Cartera de ejemplo (10.000 € invertidos)"];

/* Con sus operaciones si las hay, para que se vea también la historia. */
function cargarEjemplo(){
  if (D.operaciones_ejemplo){
    const L = prepararOperaciones(D.operaciones_ejemplo);
    if (!L.errores.length) return cargarFilas(NOMBRE_EJEMPLO, L.filas, L.avisos, false, L.extra);
  }
  const E = D.cartera_ejemplo || [];
  if (!E.length) return;
  cargarFilas(NOMBRE_EJEMPLO, E.map(r => ({
    isin:String(r.isin).toUpperCase(), participaciones:+r.participaciones,
    coste_medio:vale(r.coste_medio) ? +r.coste_medio : null, nombre:r.nombre || ""})), [], false);
}

function descargarCSV(texto, nombre){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + texto.replace(/^\uFEFF/, "")], {type:"text/csv;charset=utf-8"}));
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
}
/* La plantilla de operaciones: las del ejemplo. */
function descargarPlantillaOps(){
  descargarCSV(D.operaciones_ejemplo || "fecha;isin;tipo;participaciones;importe;nombre\n", "plantilla_operaciones.csv");
}
/* La plantilla: la cartera de ejemplo, para cambiarle las cifras. Sin ella,
   tres activos del catálogo y la liquidez. */
function descargarPlantilla(){
  const E = (D.cartera_ejemplo || []).filter(r => porIsin[String(r.isin).toUpperCase()] || String(r.isin).toUpperCase() === LIQUIDEZ);
  const filas = ["isin;participaciones;coste_medio;nombre"].concat(E.length
    ? E.map(r => [r.isin, num(+r.participaciones, 4), vale(r.coste_medio) ? num(+r.coste_medio, 4) : "", r.nombre || nombreDe(r.isin)].join(";"))
    : FONDOS.filter(f => f.isin !== LIQUIDEZ && SERIES[f.isin]).slice(0, 3)
        .map((f, k) => [f.isin, num(10 * (k + 1), 4), num(ultimoVL(f.isin) * 0.9, 4), f.nombre_fondo].join(";"))
        .concat(["EUR;1500;1;Liquidez"]));
  descargarCSV(filas.join("\n"), "plantilla_cartera.csv");
}

function pintarBotonCartera(){
  const b = el("mi-cartera");
  if (!b) return;
  b.classList.toggle("cargada", !!MI);
  b.querySelector("span").textContent = MI ? "Mi cartera" : "Subir cartera";
  b.title = MI ? "Tu cartera: " + MI.nombre + ". Se calcula en tu navegador y no sale de él."
               : "Sube tu cartera (CSV): se calcula en tu navegador y no sale de él";
}

/* «Mi cartera» sin cartera: qué es, cómo se hace el CSV y los botones. */
function renderSubir(){
  const cont = el("tab-cartera");
  const hayEjemplo = (D.cartera_ejemplo || []).length > 0;
  cont.innerHTML =
    avisosHtml() +
    `<div class="subir" id="zona-subir">
      <h2>Analiza tu cartera</h2>
      <p>Sube un fichero CSV con tus posiciones —o con tus operaciones, para ver también tu historia real— y verás su evolución, sus caídas, el reparto por categoría y riesgo y cómo queda frente a las carteras modelo, con los precios del catálogo de esta web (${FONDOS.filter(f => f.isin !== LIQUIDEZ).length} activos, hasta el ${fecha(D.meta.ultimo_vl)}).</p>
      <p class="nota" style="margin:0"><b>El fichero no sale de tu navegador.</b> Se calcula aquí mismo y se recuerda en este navegador para la próxima vez; «Quitar» lo borra.</p>
      <div class="botones">
        <button type="button" class="boton" id="btn-subir">Elegir fichero CSV</button>
        ${hayEjemplo ? '<button type="button" class="boton sec" id="btn-ejemplo">Probar con la cartera de ejemplo</button>' : ""}
        <button type="button" class="boton sec" id="btn-plantilla">Plantilla de posiciones</button>
        <button type="button" class="boton sec" id="btn-plantilla-ops">Plantilla de operaciones</button>
      </div>
      <p class="nota" style="margin:0">También puedes arrastrar el fichero hasta este recuadro.</p>
    </div>
    <h3>Cómo tiene que ser el CSV</h3>
    <p class="nota">Vale de dos maneras: <b>posiciones</b> (lo que tienes hoy) u <b>operaciones</b> (tus compras, ventas y traspasos, con su fecha). La web distingue cuál es por la columna <code>fecha</code>.</p>
    <h3>Posiciones</h3>
    <p class="nota">Una fila por activo. Separado por <code>;</code> o por <code>,</code>, con coma o punto decimal: se reconoce solo.</p>
    <div class="tabla-wrap formato"><table><thead><tr><th>isin</th><th>participaciones</th><th>coste_medio</th><th>nombre</th></tr></thead><tbody>
      <tr><td>IE00B03HD191</td><td>197,7466</td><td>35,8192</td><td>Vanguard Global Stock</td></tr>
      <tr><td>LU1623762843</td><td>1,3468</td><td>123,7535</td><td>Carmignac Pf Credit</td></tr>
      <tr><td>EUR</td><td>1500</td><td>1</td><td>Liquidez</td></tr>
    </tbody></table></div>
    <ul class="nota">
      <li><b>isin</b> (obligatorio): el código del activo. Tiene que estar en el catálogo: búscalo arriba. La liquidez se apunta como <code>EUR</code>, con los euros en participaciones.</li>
      <li><b>participaciones</b> (obligatorio): cuántas tienes. Si sólo sabes cuánto vale, usa una columna <code>importe</code> en euros y se calculan con el último valor liquidativo.</li>
      <li><b>coste_medio</b> (opcional): el precio medio de compra, para calcular lo ganado. También vale <code>invertido</code>, lo pagado en total.</li>
      <li><b>nombre</b> (opcional): sólo para reconocer las filas.</li>
    </ul>
    <h3>Operaciones</h3>
    <p class="nota">Una fila por operación, en cualquier orden. Con ellas la web calcula tus posiciones de hoy y su coste medio, y además <b>tu historia real</b>: lo que has aportado, lo que valía tu cartera cada día, su rentabilidad descontando las aportaciones, la TIR y lo ganado al vender.</p>
    <div class="tabla-wrap formato"><table><thead><tr><th>fecha</th><th>isin</th><th>tipo</th><th>participaciones</th><th>importe</th><th>nombre</th></tr></thead><tbody>
      <tr><td>02/01/2023</td><td>IE00B03HD191</td><td>compra</td><td>186,415</td><td>6400</td><td>Vanguard Global Stock</td></tr>
      <tr><td>03/03/2025</td><td>LU0942882589</td><td>traspaso_salida</td><td>0,4479</td><td>68,09</td><td>BrightGate Global Income</td></tr>
      <tr><td>05/03/2025</td><td>LU1623762843</td><td>traspaso_entrada</td><td>0,4491</td><td>68,09</td><td>Carmignac Pf Credit</td></tr>
      <tr><td>02/02/2026</td><td>IE00B03HD191</td><td>venta</td><td>8,8468</td><td>500</td><td>Vanguard Global Stock</td></tr>
    </tbody></table></div>
    <ul class="nota">
      <li><b>fecha</b>, <b>isin</b> (obligatorios) y <b>participaciones</b> o <b>importe</b> en euros (mejor las dos; con una sola, la otra sale del valor liquidativo de ese día).</li>
      <li><b>tipo</b>: <code>compra</code>, <code>venta</code>, <code>traspaso_salida</code> o <code>traspaso_entrada</code> (también se entienden «suscripción», «reembolso»…). Sin tipo, en positivo es compra y en negativo, venta.</li>
      <li><b>Compras y ventas</b> son dinero que entra en la cartera o sale de ella. <b>Los traspasos</b> se mueven dentro: no cuentan como aportación ni dejan ganancia realizada, y su coste pasa al fondo de destino.</li>
    </ul>
    <p class="nota">Mientras, el resto de la web funciona sin cartera: Novedades, Análisis y Backtest, con el simulador y las carteras modelo.</p>`;

  el("btn-subir").addEventListener("click", () => el("fichero-cartera").click());
  if (hayEjemplo) el("btn-ejemplo").addEventListener("click", cargarEjemplo);
  el("btn-plantilla").addEventListener("click", descargarPlantilla);
  el("btn-plantilla-ops").addEventListener("click", descargarPlantillaOps);
  const z = el("zona-subir");
  ["dragenter", "dragover"].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.add("encima"); }));
  ["dragleave", "drop"].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.remove("encima"); }));
  z.addEventListener("drop", e => leerFicheroCartera((e.dataTransfer.files || [])[0]));
}

const avisosHtml = () => avisosCarga.map(a => `<div class="aviso-carga${a.mal ? "" : " ok"}">${a.t}</div>`).join("");

/* Al abrir la web: la cartera que se dejó guardada en este navegador. */
function recuperarCartera(){
  let g = null;
  try { g = JSON.parse(localStorage.getItem(CLAVE_CARTERA) || "null"); } catch(e){}
  if (!g || !((Array.isArray(g.filas) && g.filas.length) || g.operaciones_csv)) return;
  if (g.nombre === NOMBRE_EJEMPLO || NOMBRES_EJEMPLO_ANTIGUOS.includes(g.nombre)){   // de versiones anteriores, que sí la guardaban
    try { localStorage.removeItem(CLAVE_CARTERA); } catch(e){}
    return;
  }
  let filas = g.filas, extra = null;
  if (g.operaciones_csv){
    const L = prepararOperaciones(g.operaciones_csv);
    if (L.errores.length) return;
    filas = L.filas; extra = L.extra;
  }
  const res = calcularCartera(g.nombre || "Cartera", filas);
  if (!res.ok){ quitarDatosCartera(); return; }
  if (extra) Object.assign(MI, extra);
  if (res.fuera.length) avisosCarga = [{t:"No están en el catálogo y no se cuentan: " + res.fuera.map(r => "<code>" + esc(r.isin) + "</code>").join(", ") + "."}];
}

// ═══════════════════════ 1 · CARTERA ═══════════════════════
const vistasEvol = () => ["Tu cartera desde " + anioBT(), "Rentabilidad por año"];
let vistaEvol = 0;


/* ---------- tu historia real (si se subieron operaciones) ---------- */
const VISTAS_HIST = ["Valor y aportado", "Rentabilidad"];
let vistaHist = 0;

function htmlHistoria(Hs){
  if (!Hs) return "";
  const ops = Hs.operaciones.filter(o => !o.ignorada);
  const filas = ops.slice().reverse().map(o => `<tr>
      <td>${fecha(o.fecha)}</td><td style="text-align:left;white-space:normal">${esc(nombreDe(o.isin))}</td>
      <td style="text-align:left">${NOMBRE_TIPO[o.tipo]}</td><td>${num(o.q, 4)}</td><td>${eur(o.importeEf, 2)}</td>
      <td class="${o.resultado == null ? "" : o.resultado >= 0 ? "pos" : "neg"}">${o.resultado == null ? "" : eur(o.resultado, 2)}</td></tr>`).join("");
  return `
    <h2>Tu historia real</h2>
    <p class="nota">Con tus operaciones desde el ${fecha(Hs.desde)}: lo que has aportado y lo que ha valido tu cartera de verdad, con sus compras, ventas y traspasos.</p>
    <div class="tarjetas">
      ${tarjeta("Aportado", eur(Hs.aportado_bruto, 0), "neu")}
      ${tarjeta("Retirado", eur(Hs.retirado, 0), "neu")}
      ${tarjeta("Valor hoy", eur(Hs.valor_hoy, 0), "acc")}
      ${tarjeta("Ganancia total", (Hs.ganancia >= 0 ? "+" : "") + eur(Hs.ganancia, 0), tonoDe(Hs.ganancia))}
      ${tarjeta("TIR anual", vale(Hs.tir) ? pct(Hs.tir, 2) : "—", tonoDe(Hs.tir))}
      ${tarjeta("Rentabilidad" + (vale(Hs.twr_anual) ? " anual" : ""), pct(vale(Hs.twr_anual) ? Hs.twr_anual : Hs.twr, 2), tonoDe(Hs.twr))}
      ${tarjeta("Ganado al vender", eur(Hs.realizadas, 0), tonoDe(Hs.realizadas))}
      ${tarjeta("Operaciones", num(ops.length, 0), "neu")}
    </div>
    <p class="nota"><b>Ganancia total</b>: lo que vale hoy más lo retirado, menos lo aportado. <b>TIR</b>: la rentabilidad anual de tu dinero, teniendo en cuenta cuándo entró y salió cada euro. <b>Rentabilidad</b>: la de la cartera, sin que las aportaciones la muevan${vale(Hs.twr_anual) ? `, anualizada (en total, ${pct(Hs.twr, 1)})` : ""}. <b>Ganado al vender</b>: ventas menos su coste medio; los traspasos no cuentan.</p>
    ${selector("sel-hist", VISTAS_HIST, VISTAS_HIST[vistaHist], "Ver")}
    ${grafDiv("g-hist", H(300,420))}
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
       text:[num(S1.v[fin],0)], textposition:"top center", marker:{size:8,color:COLOR_TOTAL()}, showlegend:false, hoverinfo:"skip"}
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
    customdata:[[0,"","",""], ...P.map(p=>[p["Posición"], conSigno(eur(p["Var"], 0)),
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
    abrirFicha(isin);
    return false;
  });

  const filasPos = P.map(p => Object.assign({}, p, {peso: total ? p["Posición"] / total : null}))
    .sort((a, b) => b["Posición"] - a["Posición"]);
  el("ca-lista").innerHTML = tabla([
    {t:"Fondo", k:"nombre_fondo", fmt:(v, f) => fondoLink(f.isin, v)},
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
const CLAVE_SIM = "finanzas-sim", MAX_SIM = 12;
let simCartera = [];                       // [{isin, w}], w en %
let simVista = "Rentabilidad", simAbierto = false;
try {
  const g = JSON.parse(localStorage.getItem(CLAVE_SIM) || "[]");
  if (Array.isArray(g)) simCartera = g.filter(x => x && SERIES[x.isin] && isFinite(x.w)).slice(0, MAX_SIM);
} catch(e){}
const guardarSim = () => { try { localStorage.setItem(CLAVE_SIM, JSON.stringify(simCartera)); } catch(e){} };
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
    `<p class="nota">Elige activos del catálogo y ponles un peso. Pesos constantes, desde que todos tienen datos${D.backtest.cartera ? ", comparado con tu cartera en ese mismo periodo" : ""}. Se guarda en este navegador.</p>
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
        <span>${fondoLink(x.isin, nombreDe(x.isin))}<small style="display:block;color:var(--tinta-3)">${esc(f.categoria || "")} · datos desde ${fecha(FECHAS[k])}</small></span>
        <label style="display:inline-flex;gap:4px;align-items:center"><input class="sim-w" data-i="${i}" type="number" min="0" max="100" step="1" inputmode="decimal" value="${+x.w.toFixed(2)}" style="${estiloW}"> %</label>
        <button type="button" class="chip" data-quita="${i}" style="cursor:pointer;font-family:inherit" aria-label="Quitar ${esc(nombreDe(x.isin))}">×</button></div>`;
    }).join("");
  };

  const pintarRes = () => {
    el("sim-suma").textContent = simCartera.length ? `Suma ${num(suma(), 1)} %` + (Math.abs(suma() - 100) > 0.05 ? " · se calcula sobre el total puesto" : "") : "";
    const res = el("sim-res"), sim = calcularSim(simCartera);
    if (!simCartera.length){ res.innerHTML = ""; return; }
    if (!sim){ res.innerHTML = '<div class="vacio">Pon un peso mayor que cero a algún fondo.</div>'; return; }
    if (sim.corto){ res.innerHTML = '<div class="vacio">Alguno de los fondos tiene menos de dos meses de historia: no hay periodo común que simular.</div>'; return; }

    // Tu cartera, en el mismo periodo y rebasada a 100.
    const N = D.backtest.cartera ? D.backtest.cartera.nav : {f:[], v:[]}, j0 = N.f.findIndex(d => d >= sim.f[0]);
    const mia = j0 < 0 ? null : {f: N.f.slice(j0), v: N.v.slice(j0).map(x => x / N.v[j0] * 100)};
    const M = [["Cartera simulada", metricasSerie(sim.f, sim.v), true]];
    if (mia && mia.f.length > 30) M.push(["Tu cartera", metricasSerie(mia.f, mia.v), false]);
    const cols = [
      {t:"", k:"n", fmt:(v, f) => f.sim ? "<b>" + esc(v) + "</b>" : esc(v)},
      {t:"Total", k:"total", fmt:v => pct(v, 1)}, {t:"Anual", k:"cagr", fmt:v => pct(v, 2)},
      {t:"Volatilidad", k:"vol", fmt:v => pct(v, 2)}, {t:"Máx. caída", k:"mdd", fmt:v => pct(v, 2)},
      {t:"Rent. ÷ vol.", k:"sharpe", fmt:v => num(v, 2)}];
    res.innerHTML =
      `<p class="nota">Periodo común: del ${fecha(sim.f[0])} al ${fecha(sim.f[sim.f.length - 1])} (${num(M[0][1].anios, 1)} años).</p>` +
      tabla(cols, M.map(([n, m, s]) => Object.assign({n, sim: s}, m))) +
      selector("sel-sim-vista", ["Rentabilidad", "Caídas"], simVista, "Ver") + grafDiv("g-sim", H(300, 420));

    const L = BASE_LAYOUT(); L.showlegend = true; L.legend = {orientation:"h", y:-0.16, x:0, font:{size: movil() ? 9 : 11}};
    const caidas = simVista === "Caídas";
    L.yaxis = Object.assign({}, L.yaxis, caidas ? {tickformat:".0%"} : {title:{text:"Base 100"}});
    const traza = (nombre, f, v, dd, color, dash) => ({x:f, y: caidas ? dd : v, name:nombre, type:"scatter", mode:"lines",
      line:{color, width: dash ? 1.6 : 2.2, dash}, hovertemplate: caidas ? "%{y:.1%}<extra>" + nombre + "</extra>" : "%{y:.1f}<extra>" + nombre + "</extra>"});
    const datos = [traza("Cartera simulada", sim.f, sim.v, M[0][1].dd, "#0f766e")];
    if (M[1]) datos.push(traza("Tu cartera", mia.f, mia.v, M[1][1].dd, "#8a9898", "dot"));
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
    simCartera.splice(+b.dataset.quita, 1); pintarFilas(); recalcularTodo();
  });
  el("sim-igualar").addEventListener("click", () => { repartirIgual(); pintarFilas(); recalcularTodo(); });
  el("sim-norm").addEventListener("click", () => {
    const t = suma(); if (t > 0) simCartera.forEach(x => x.w = x.w / t * 100);
    pintarFilas(); recalcularTodo();
  });
  el("sim-vaciar").addEventListener("click", () => { simCartera = []; pintarFilas(); recalcularTodo(); });

  pintarFilas(); pintarRes();
}

function renderBacktest(){
  const B = D.backtest, E = D.ejemplos, hay = !!B.cartera;
  const nModelos = E.carteras.filter(c => c.tipo !== "actual").length;

  const sub = (k, titulo, idg, idc) => !B[k]
    ? `<h3>${esc(titulo)}</h3><div class="vacio">No hay posiciones para calcular este drawdown.</div>`
    : `<h3>${esc(titulo)}</h3>${metricasBt(B[k])}${grafDiv(idg, H(320,450))}<div class="tarjetas" id="${idc}"></div>`;

  el("tab-backtest").innerHTML = `
    <div class="toc">
      <a href="#ca-pasado">${hay ? "Cómo lo ha hecho" : "Las carteras modelo"}</a>
      <a href="#ca-modelo">Frente a las carteras modelo</a>
      ${VER_PROYECCION ? '<a href="#ca-futuro">Qué puede pasar</a>' : ""}
    </div>

    <h2 id="ca-pasado" class="ancla">${hay ? "Cómo lo ha hecho" : "Las carteras modelo"}</h2>
    ${hay ? `<p class="nota">La cartera de hoy, con sus pesos de hoy, llevada hacia atrás. Los activos que no llegan a ${PRIMER_ANIO} se rellenan con la media de otros de su misma categoría (o, si no hay, de su mismo bloque: renta variable o lo demás) y volatilidad parecida; sin eso el histórico se quedaría en lo que lleva el más joven.</p>
    ${metricasBt(B.cartera)}`
    : `<p class="nota">No has subido ninguna cartera: aquí se ven sólo las carteras modelo. <a href="#cartera">Sube la tuya</a> y saldrá en rojo, con sus caídas, frente a ellas. Mientras, puedes inventarte una en «Simular una cartera», más abajo.</p>`}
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
      : `No hay carteras modelo con las que comparar. Se añaden en <code>datos/carteras_modelo.csv</code> (mira el LEEME.md) al generar la web.`}</p>
    <h3>Rentabilidad y riesgo</h3>
    <p class="nota">Hasta un año, rentabilidad total; a 3 y 5 años, anualizada. Volatilidad y máxima caída, de todo el histórico.</p>
    <div id="ca-tabla"></div>
    <h3>Composición</h3>
    <div id="ca-comp"></div>
    <h3>En detalle</h3>
    ${selector("sel-ca-det", DETALLES_CA, estadoCa.detalle, "Reparto")}
    ${grafDiv("g-ca-det", H(360, 400))}

    <details class="plegable menor" id="ca-sim"><summary>Simular una cartera</summary><div id="sim-wrap"></div></details>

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
const enAmbito = (f, a) =>
  a === "En cartera" ? (f["Posición"] || 0) > 0
  : a === "Selección" ? !!f.en_index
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
  const enUni = new Set(universoActual().map(f => f.isin));
  const disponibles = FONDOS.filter(f => SERIES[f.isin] && f.isin !== "EUR" && !I.includes(f.isin))
    .map(f => ({f, clave:normal(nombreDe(f.isin) + " " + f.isin), uni:enUni.has(f.isin)}))
    .sort((a, b) => b.uni - a.uni || nombreDe(a.f.isin).localeCompare(nombreDe(b.f.isin), "es"));
  const lleno = I.length >= CMP_MAX;

  cont.innerHTML =
    '<div class="cmp-busca">' +
      '<input id="cmp-busca" type="search" autocomplete="off"' + (lleno ? " disabled" : "") +
      ' placeholder="' + (lleno ? 'Máximo ' + CMP_MAX + ' fondos destacados' :
        'Destacar un fondo de todo el catálogo — escribe parte del nombre o el ISIN') + '"' +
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

  const cambia = () => { renderDestacados(); pintarComparativa(); pintarTabla(); pintarRezagados(); };
  const anade = isin => { I.push(isin); estadoAn.destPropios = true; cambia(); };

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
const enCategoria = (f, u) => u === TODO_CAT ? (f.categoria && f.isin !== "EUR" && !FUERA_DE_TODO.includes(f.categoria))
                            : u === RV_CAT ? esRV(f.categoria)
                            : f.categoria === u;
/* Universo que mezcla categorías: cada fondo se mide contra la suya. */
const esAgrupado = () => estadoAn.universo === TODO_CAT || estadoAn.universo === RV_CAT;
const FUERA_DE_TODO = ["Acciones", "Apalancados e inversos", "Cripto", "Oro y metales"];
/* Sin nota: un producto que multiplica la caída a propósito, la cripto o el
   oro no se comparan con sentido ni entre sí. */
const SIN_NOTA = ["Apalancados e inversos", "Cripto", "Oro y metales"];
const GRUPOS_TABLA = ["Resumen", "Oportunidad", "Rentabilidad", "Riesgo", "Ratios y señales", "Datos"];
const PERIODOS_CORR = {"1 año":1, "3 años":3, "5 años":5, "7 años":7};

/* Con lo que arranca la pestaña cada vez que se abre el informe: tu renta
   variable, a 5 años. No se guarda nada entre sesiones. */
let estadoAn = {universo:RV_CAT, ambito:"Selección", ambitoTocado:false, comp:"Todo", horizonte:"5 años", riesgo:"Todos",
                grupo:"Resumen", corrPer:"5 años",
                destacados:null, destPropios:false, soloGraf:false, soloDest:false, relativo:false,
                rez:"6 meses"};

function universoActual(){
  const t = "h_tramo_" + sufH();
  return FONDOS.filter(f =>
    enCategoria(f, estadoAn.universo)
    && enAmbito(f, estadoAn.ambito)
    && (estadoAn.riesgo === "Todos" || (filaDe(f.isin) || {})[t] === estadoAn.riesgo));
}

function listaUniversos(cats){
  const k = cats.findIndex(esRV);
  return [TODO_CAT].concat(k < 0 ? cats : cats.slice(0, k).concat([RV_CAT], cats.slice(k)));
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
      <label>Universo <select id="sel-universo">${opciones(listaUniversos(cats), estadoAn.universo)}</select></label>
      <label>Ámbito <select id="sel-ambito">${opciones(MI ? AMBITOS : AMBITOS.filter(a => a !== "En cartera"), estadoAn.ambito)}</select></label>
      <label>Horizonte <select id="sel-horizonte">${opciones(Object.keys(HORIZONTES), estadoAn.horizonte)}</select></label>
      <label>Nivel de riesgo <select id="sel-riesgo">${opciones(["Todos"].concat(D.orden.riesgo), estadoAn.riesgo)}</select></label>
    </div>
    <div class="toc">
      <a href="#an-universo">Comparativa</a>
      <a href="#an-fondos">Fondos del universo</a>
      <a href="#an-corr">Correlaciones</a>
      <a href="#an-rezagados">Se han quedado atrás</a>
    </div>

    <h2 id="an-universo" class="ancla">Comparativa</h2>
    <p class="nota">En gris, los fondos de la categoría y el ámbito elegidos arriba; en color, los destacados, y a trazos la mediana del grupo. Arranca destacando lo que tienes en esa categoría: quita y añade lo que quieras, hasta ${CMP_MAX}. El buscador mira en todo el catálogo, así que puedes destacar fondos de otras categorías; con «Todo el catálogo» sólo se dibujan los destacados.</p>
    <div id="dest-wrap"></div>
    ${selector("sel-comp", Object.keys(PERIODOS_COMP), estadoAn.comp, "Periodo de comparativa")}
    <label class="chk" style="display:block;margin-bottom:10px"><input type="checkbox" id="chk-graf"${estadoAn.soloGraf ? " checked" : ""}> Dibujar sólo los destacados (sin el resto del universo ni la mediana)</label>
    ${grafDiv("g-comp", H(360,460))}

    <h2 id="an-fondos" class="ancla">Fondos del universo</h2>
    ${grafDiv("g-scatter", H(340,430))}
    <h3 id="h-fondos"></h3>
    <p class="nota">La <b>nota</b> (0 a 100) es el puesto del fondo dentro de su categoría, no lo que ha subido: pondera rentabilidad por riesgo (${Math.round(PESOS_NOTA.rr*100)} %), largo plazo (${Math.round(PESOS_NOTA.largo*100)} %), regularidad (${Math.round(PESOS_NOTA.regular*100)} %), caídas (${Math.round(PESOS_NOTA.caidas*100)} %) y recuperación (${Math.round(PESOS_NOTA.recup*100)} %), en los últimos 10 años y frente a la mediana de su categoría en esos mismos meses. El grupo <b>Resumen</b>, el gráfico y el nivel de riesgo usan el horizonte elegido arriba. En las celdas, <span style="color:var(--pos-osc)">verde</span> es positivo y <span style="color:var(--neg-osc)">rojo</span>, negativo; volatilidad y días de recuperación van sin color.</p>
    <details class="plegable menor"><summary>Cómo se calcula</summary><div><ul class="nota" style="padding-left:18px">
      <li>Sin cinco años de historia no hay nota; con menos de ocho lleva un asterisco, porque es menos fiable.</li>
      <li>Cada fondo cuenta una sola vez: si está con varias clases o vehículos, se usa la de más historia y las demás comparten su nota (marcadas con una «c» pequeña). Las de divisa cubierta cuentan aparte.</li>
      <li>Hasta un año la rentabilidad es total; a partir de ahí, anualizada. Un guion significa que el fondo no llega tan atrás.</li>
      <li>Con YTD, la volatilidad, el Sharpe y el nivel de riesgo son los de 1 año. Con «Todo», cada fondo se mide con toda su historia, que no dura lo mismo para todos.</li>
      <li>Retornos mensuales y ventana cerrada en el último mes completo, como en las webs de fondos habituales. La máxima caída va en diario y el Sharpe con tipo sin riesgo a cero.</li>
      <li>Ordenada por nota; pulsa una cabecera para ordenar por otra cosa.</li>
    </ul></div></details>
    ${selector("sel-grupo", GRUPOS_TABLA, estadoAn.grupo, "Columnas")}
    <div style="display:flex;flex-wrap:wrap;gap:6px 18px;margin-bottom:10px">
      <label class="chk"><input type="checkbox" id="chk-rel"${estadoAn.relativo ? " checked" : ""}> Frente a la categoría (diferencia con la mediana)</label>
      <label class="chk"><input type="checkbox" id="chk-dest"${estadoAn.soloDest ? " checked" : ""}> Sólo los destacados</label>
    </div>
    <div id="t-fondos"></div>

    <h2 id="an-corr" class="ancla">Correlaciones</h2>
    <p class="nota">Las parejas de los fondos elegidos arriba que más se mueven a la vez, con retornos mensuales. Dos fondos con 0,90 son, para lo que te importa, el mismo fondo: tienes uno, no dos.</p>
    ${selector("sel-corr-per", Object.keys(PERIODOS_CORR), estadoAn.corrPer, "Periodo")}
    <div id="parejas-wrap"></div>
    <details class="plegable" id="an-matriz">
      <summary>Matriz completa</summary>
      <div>
        <p class="nota">La matriz entera, para bucear. Lo que casi siempre quieres saber está arriba.</p>
        <div id="corr-wrap"></div>
      </div>
    </details>

    <h2 id="an-rezagados" class="ancla">Los que se han quedado atrás</h2>
    <p class="nota">Los fondos de la selección de arriba que peor lo han hecho frente a la mediana de su categoría, en puntos de rentabilidad. Una nota alta con retraso y caída es un buen fondo pasando una mala racha; una nota baja, uno que ya venía haciéndolo peor.</p>
    ${selector("sel-rez", Object.keys(PERIODOS_REZ), estadoAn.rez, "Periodo")}
    <div id="rez-wrap"></div>`;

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
  el("chk-dest").addEventListener("change", e => { estadoAn.soloDest = e.target.checked; pintarTabla(); });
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

  renderDestacados();
  refrescarUniverso();
}

function refrescarUniverso(){
  renderDestacados();
  pintarComparativa(); pintarDispersion(); pintarTabla(); pintarCorrelaciones(); pintarRezagados();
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

  el("h-fondos").textContent = solo
    ? `Los ${u.length} fondos destacados` + (agrupado ? ", cada uno frente a su categoría" : "")
    : `Los ${u.length} fondos de la selección` + (agrupado ? ", cada uno frente a su categoría" : "");
  if (!u.length){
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
    "Datos": [T("Tipo","tipo"), T("Categoría detalle","categoria_detalle"), T("Riesgo","categoria_riesgo"),
              {t:"VL", k:"ultimo_vl", fmt:v => num(v, 2)}],
  };
  const elegidas = grupos[estadoAn.grupo] || grupos.Resumen;
  const cols = [
    {t:"Fondo", k:"nombre_fondo", fmt:(v, r) => puntoDe(r.isin) + fondoLink(r.isin, v) +
       `<br><span style="font-size:.72rem;color:var(--tinta-3)">${esc(r.isin)}</span>`},
    {t:"En cartera", k:"Posición", fmt:v => v ? conf(eur(v, 0)) : "—"},
  ].concat(elegidas);

  el("t-fondos").innerHTML = tabla(cols, u);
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
function pintarAvisos(){
  const cont = el("ult-avisos");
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
  FONDOS.filter(f => f.isin !== "EUR" && f.categoria && (esMio(f) || f.en_index)).forEach(f => {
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
  const filas = FONDOS.filter(f => f.isin !== LIQUIDEZ && f.fecha_vl && vale(f.vl_previo)).map(f => {
    const vl = ultimoVL(f.isin);
    return {isin:f.isin, nombre_fondo:f.nombre_fondo, categoria:f.categoria, fecha:f.fecha_vl, fecha_previa:f.fecha_previa,
            dias_sin_actualizar:diasEntre(f.fecha_vl, ULTIMA), vl, vl_previo:f.vl_previo, var:f.vl_previo ? vl / f.vl_previo - 1 : null};
  }).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.var || 0) - (a.var || 0));
  const masReciente = filas.length ? filas[0].fecha : null;          // ya van de la más reciente a la más antigua
  const alDia = filas.filter(r => r.fecha === masReciente).length;
  const suben = filas.filter(r => r.var > 0).length, bajan = filas.filter(r => r.var < 0).length;
  const med = (() => { const v = filas.map(r => r.var).filter(vale).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; })();

  el("tab-novedades").innerHTML =
    '<h2>Últimos valores liquidativos</h2>' +
    '<p class="nota">Todo el catálogo. La variación es contra el <b>valor anterior disponible</b> de cada activo, que no siempre es el día anterior: no publican todos a la vez. <a href="#cartera">Sube tu cartera</a> para ver sólo lo tuyo, en euros.</p>' +
    '<div class="panel"><div class="tarjetas p4">' +
      tarjeta("Mediana del día", pct(med, 2), tonoDe(med)) +
      tarjeta("Suben / bajan", suben + " / " + bajan, "neu") +
      tarjeta("Al día", alDia + " de " + filas.length, alDia === filas.length ? "acc" : "neu") +
      tarjeta("Último VL", fecha(masReciente), "neu") +
    '</div></div>' +
    '<div id="ult-tabla"></div>' +
    '<h2>Qué mirar</h2><div id="ult-avisos"></div>' +
    '<details class="plegable"><summary>Noticiero por categorías</summary><div>' +
    '<p class="nota">Qué ha caído más en cada categoría, entre los activos de la selección (<code>seleccion.csv</code>). Salen los cinco que más han caído; el resto, plegado. «Vs mediana» compara cada uno con la mediana de su categoría.</p>' +
    selector("sel-noticiero", Object.keys(PERIODOS_NOTICIERO), noticieroPer, "Periodo") +
    '<div id="ult-noticiero"></div></div></details>';

  el("ult-tabla").innerHTML = tabla([
    {t:"Activo", k:"nombre_fondo", fmt:(v,r)=>fondoLink(r.isin, v)},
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
  if (!MI) return renderNovedadesCatalogo();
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
    {t:"Fondo", k:"nombre_fondo", fmt:(v,r)=>fondoLink(r.isin, v)},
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
  `<a class="fondo" data-isin="${esc(isin)}">${esc(texto == null ? isin : texto)}</a>` + etiquetaTipo(isin);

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

function abrirFicha(isin){
  const f = porIsin[isin];
  if (!f) return;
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
    tarjeta("Valor liquidativo" + (f.fin_hist ? " · " + fecha(f.fin_hist) : ""), num(f.ultimo_vl, 4), "neu") +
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
    (hayCategoria ? `<label class="chk" style="margin-bottom:8px"><input type="checkbox" id="chk-ficha-med"> Mostrar la mediana de su categoría en los gráficos</label>` : "") +
    selector("sel-ficha-per", Object.keys(PERIODOS_FICHA), fichaPer, "") +
    grafDiv("g-ficha", H(230, 300)) +
    (anios.length ? '<h3>Rentabilidad por año</h3>' + grafDiv("g-ficha-anual", H(260, 320)) +
      '<p class="nota">Año natural, con todo el histórico disponible (desde ' + PRIMER_ANIO + ' como mucho). El año en curso, hasta el último valor liquidativo.' +
      (anios.some(a => a.parcial) ? " Con asterisco, año incompleto." : "") + '</p>' : "") +
    '<h3>Por qué tiene esa nota</h3>' + notaHtml +
    plazos + tuyo + corr +
    '<h3>La peor caída de su historia</h3>' + dd;

  el("ficha-velo").hidden = false;
  document.body.style.overflow = "hidden";
  el("ficha-velo").scrollTop = 0;

  const pintarAnual = () => {
    if (!anios.length) return;
    graficoAnual("g-ficha-anual", anios, "Este fondo",
      fichaMed && hayCategoria ? medianaAnual(f) : null, "Mediana de " + f.categoria);
  };
  alSeleccionar("sel-ficha-per", v => { fichaPer = v; pintarGraficoFicha(isin); });
  if (hayCategoria) el("chk-ficha-med").addEventListener("change", e => {
    fichaMed = e.target.checked; pintarGraficoFicha(isin); pintarAnual();
  });
  pintarGraficoFicha(isin);
  pintarAnual();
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

function cerrarFicha(){
  el("ficha-velo").hidden = true;
  document.body.style.overflow = "";
}

el("ficha-cerrar").addEventListener("click", cerrarFicha);
el("ficha-velo").addEventListener("click", e => { if (e.target.id === "ficha-velo") cerrarFicha(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { cerrarFicha(); cerrarBusqueda(); } });
document.addEventListener("click", e => {
  const a = e.target.closest("a.fondo");
  if (!a) return;
  e.preventDefault();
  abrirFicha(a.dataset.isin);
});

// ═══════════════════════ buscador ═══════════════════════
/* Sin acentos ni mayúsculas, y cada palabra por separado: "abaco" encuentra
   "Ábaco" y "valor dunas" encuentra "Dunas Valor Flexible". */
const normal = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const BUSCABLES = FONDOS
  .filter(f => f.isin !== "EUR")
  .map(f => ({isin:f.isin, nombre:f.nombre_fondo || f.isin, cat:f.categoria || "",
              pos:f["Posición"] || 0, nom:normal(f.nombre_fondo),
              clave:normal((f.nombre_fondo || "") + " " + f.isin)}));
const MAX_BUSCA = 12;
let busca = {hits:[], sel:-1};

function cerrarBusqueda(){
  const l = el("buscar-lista");
  if (l) l.hidden = true;
  busca = {hits:[], sel:-1};
}

function filaBusca(f, j){
  return `<li role="option" id="busca-${j}" data-isin="${esc(f.isin)}" aria-selected="${j === busca.sel}">` +
         `<b>${esc(f.nombre)}${etiquetaTipo(f.isin)}</b><span>${esc(f.isin)}  ·  ${esc(f.cat)}` +
         (f.pos > 0 ? `  ·  <em class="mio">en cartera, ${conf(eur(f.pos, 0))}</em>` : "") + `</span></li>`;
}

/* Con la caja vacía enseña tus fondos; al escribir, primero los tuyos, luego
   los que empiezan por lo escrito y después el resto. */
function pintarBusqueda(){
  const caja = el("buscar"), lista = el("buscar-lista");
  const q = normal(caja.value.trim()), palabras = q.split(/\s+/).filter(Boolean);
  let titulo = "", hits, total;

  if (!palabras.length){
    hits = BUSCABLES.filter(f => f.pos > 0).sort((a, b) => b.pos - a.pos);
    titulo = "Tus fondos";
  } else if (q.length < 2){
    cerrarBusqueda(); return;
  } else {
    const nota = f => (f.pos > 0 ? 0 : 2) + (f.nom.startsWith(q) || f.isin.toLowerCase().startsWith(q) ? 0 : 1);
    hits = BUSCABLES.filter(f => palabras.every(p => f.clave.includes(p)))
      .sort((a, b) => nota(a) - nota(b) || a.nombre.localeCompare(b.nombre, "es"));
  }
  total = hits.length;
  busca = {hits:hits.slice(0, MAX_BUSCA), sel:busca.sel < 0 ? -1 : Math.min(busca.sel, Math.min(total, MAX_BUSCA) - 1)};

  lista.innerHTML =
    (titulo ? `<li class="titulo" aria-hidden="true">${titulo}</li>` : "") +
    (busca.hits.length ? busca.hits.map(filaBusca).join("")
                       : '<li aria-disabled="true"><span>Ningún fondo con ese nombre o ISIN.</span></li>') +
    (total > MAX_BUSCA ? `<li class="titulo" aria-hidden="true">y ${total - MAX_BUSCA} más: afina la búsqueda</li>` : "");
  lista.hidden = false;
  caja.setAttribute("aria-expanded", "true");
  caja.setAttribute("aria-activedescendant", busca.sel >= 0 ? "busca-" + busca.sel : "");
}

function abrirDesdeBusqueda(isin){
  abrirFicha(isin);
  el("buscar").value = "";
  cerrarBusqueda();
  el("buscar").blur();
}

function moverSeleccion(paso){
  const n = busca.hits.length;
  if (!n) return;
  busca.sel = busca.sel < 0 ? (paso > 0 ? 0 : n - 1) : (busca.sel + paso + n) % n;
  const lista = el("buscar-lista");
  lista.querySelectorAll("li[data-isin]").forEach((li, j) => li.setAttribute("aria-selected", j === busca.sel));
  const li = el("busca-" + busca.sel);
  if (li) li.scrollIntoView({block:"nearest"});
  el("buscar").setAttribute("aria-activedescendant", "busca-" + busca.sel);
}

el("buscar").addEventListener("input", () => { busca.sel = -1; pintarBusqueda(); });
el("buscar").addEventListener("focus", pintarBusqueda);
el("buscar").addEventListener("keydown", e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp"){
    e.preventDefault();
    if (el("buscar-lista").hidden) pintarBusqueda();
    moverSeleccion(e.key === "ArrowDown" ? 1 : -1);
  } else if (e.key === "Enter"){
    const f = busca.hits[busca.sel >= 0 ? busca.sel : 0];
    if (f){ e.preventDefault(); abrirDesdeBusqueda(f.isin); }
  } else if (e.key === "Escape"){
    el("buscar").value = "";
    cerrarBusqueda();
    el("buscar").blur();
  }
});
// mousedown y no click: el click llega después del blur, con la lista ya cerrada.
el("buscar-lista").addEventListener("mousedown", e => {
  const li = e.target.closest("li[data-isin]");
  if (!li) return;
  e.preventDefault();
  abrirDesdeBusqueda(li.dataset.isin);
});
document.addEventListener("click", e => {
  if (!e.target.closest(".buscador")) cerrarBusqueda();
});
/* "/" lleva al buscador desde cualquier sitio, como en casi todas las webs,
   salvo que ya se esté escribiendo en otra caja. */
document.addEventListener("keydown", e => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest("input, textarea, select, [contenteditable]")) return;
  e.preventDefault();
  el("buscar").focus();
});

// ═══════════════════════ tema claro / oscuro ═══════════════════════
/* Tres modos: automático (sigue al sistema, y cambia si el sistema cambia),
   claro y oscuro. El botón enseña el modo en el que estás y los recorre en
   ese orden. Antes sólo alternaba claro y oscuro, y en cuanto se tocaba una
   vez el informe dejaba de seguir al sistema para siempre. */
const MODOS_TEMA = ["auto", "claro", "oscuro"];
const ICONO_TEMA = {auto:"◐", claro:"☀", oscuro:"☽"};
const NOMBRE_TEMA = {auto:"automático (sigue al sistema)", claro:"claro", oscuro:"oscuro"};
const sistemaOscuro = matchMedia("(prefers-color-scheme: dark)");

function modoTema(){
  let m = null;
  try { m = localStorage.getItem("finanzas-tema"); } catch(e){}
  return MODOS_TEMA.includes(m) ? m : "auto";
}

function pintarBotonTema(){
  const m = modoTema(), sig = MODOS_TEMA[(MODOS_TEMA.indexOf(m) + 1) % MODOS_TEMA.length];
  const b = el("tema");
  b.textContent = ICONO_TEMA[m];
  b.title = `Tema: ${NOMBRE_TEMA[m]}. Pulsa para ${NOMBRE_TEMA[sig].split(" (")[0]}.`;
  b.setAttribute("aria-label", b.title);
}

/* Los gráficos ya pintados llevan dentro los colores del tema anterior, o las
   cifras de antes de bloquear o desbloquear. Se vuelve a dibujar la pestaña
   que se está viendo; las demás se redibujan solas la próxima vez que se abran. */
function redibujar(){
  const abierta = TABS.find(([id]) => !el("tab-" + id).hidden);
  const y = scrollY;
  // Se vacían antes de redibujar: si a un gráfico le quedaba un ajuste de
  // tamaño pendiente y se pisa, Plotly protesta en la consola.
  graficos.forEach(g => { try { Plotly.purge(g); } catch(e){} });
  graficos.length = 0;
  pintadas.clear();
  if (abierta) abrir(abierta[0], false);
  scrollTo({top: y});
}

function ponerTema(modo){
  try { localStorage.setItem("finanzas-tema", modo); } catch(e){}
  const t = modo === "auto" ? (sistemaOscuro.matches ? "oscuro" : "claro") : modo;
  const cambia = document.documentElement.dataset.tema !== t;
  document.documentElement.dataset.tema = t;
  pintarBotonTema();
  if (cambia) redibujar();
}
el("tema").addEventListener("click", () => {
  const m = modoTema();
  ponerTema(MODOS_TEMA[(MODOS_TEMA.indexOf(m) + 1) % MODOS_TEMA.length]);
});
sistemaOscuro.addEventListener("change", () => { if (modoTema() === "auto") ponerTema("auto"); });

// ═══════════════════════ subir la cartera ═══════════════════════
el("mi-cartera").addEventListener("click", () => {
  // Con cartera, el botón lleva a ella; sin cartera, abre el selector de ficheros.
  if (MI) abrir("cartera"); else el("fichero-cartera").click();
});
el("fichero-cartera").addEventListener("change", e => {
  leerFicheroCartera(e.target.files[0]);
  e.target.value = "";            // para poder volver a subir el mismo fichero
});

// ═══════════════════════ arranque ═══════════════════════
const TABS = [
  ["cartera","Mi cartera", renderCartera],
  ["novedades","Novedades", renderNovedades],
  ["analisis","Análisis", renderAnalisis],
  ["backtest","Backtest", renderBacktest],
];
const pintadas = new Set();
let primeraVez = true;

function abrir(id, moverHash){
  TABS.forEach(([t]) => el("tab-"+t).hidden = (t !== id));
  [...el("tabs").children].forEach(b => {
    const activa = b.dataset.t === id;
    b.setAttribute("aria-selected", activa);
    // Un solo punto de entrada con el tabulador: dentro de la barra se anda
    // con las flechas, que es lo que el role="tablist" promete.
    b.tabIndex = activa ? 0 : -1;
    if (activa) b.scrollIntoView({block:"nearest", inline:"center"});
  });
  if (!pintadas.has(id)){
    pintadas.add(id);
    const t = TABS.find(t => t[0] === id);
    try { t[2](); }
    catch(err){ el("tab-"+id).innerHTML = `<div class="vacio">Error al dibujar esta pestaña: ${esc(err.message)}</div>`; console.error(err); }
  }
  graficos.forEach(e => { if (e.offsetParent) Plotly.Plots.resize(e); });
  // La pestaña va en la URL para poder volver a ella al reabrir el informe, y
  // deja entrada en el historial para que Atrás vuelva a la anterior en vez de
  // salirse del informe. La primera pintada no cuenta: no hay a dónde volver.
  if (moverHash !== false && location.hash.slice(1) !== id){
    if (primeraVez) history.replaceState(null, "", "#" + id);
    else history.pushState(null, "", "#" + id);
  }
  if (moverHash !== false) scrollTo({top:0});
  primeraVez = false;
  marcarBordes();
}

/* Enciende el desvanecido sólo por el lado en el que quedan pestañas. */
function marcarBordes(){
  const n = el("tabs");
  const margen = 4;
  n.classList.toggle("mas-izq", n.scrollLeft > margen);
  n.classList.toggle("mas-der", n.scrollLeft + n.clientWidth < n.scrollWidth - margen);
}

/* Las pestañas son largas: con 89 fondos en una tabla, volver a los
   selectores de arriba a pulso es una lata. Aparece a partir de una pantalla. */
const btnArriba = el("arriba");
const revisarArriba = () =>
  btnArriba.classList.toggle("visible", scrollY > innerHeight * 0.6);
addEventListener("scroll", revisarArriba, {passive:true});
btnArriba.addEventListener("click", () => scrollTo({top:0, behavior:"smooth"}));
// Al abrir el informe por un ancla la página ya viene bajada y todavía no ha
// habido ningún scroll que mirar.
revisarArriba();

const fh = iso => {
  const d = new Date(iso);
  return isNaN(d) ? iso.slice(0,16).replace("T"," ")
    : d.toLocaleString("es-ES", {day:"2-digit", month:"2-digit", year:"numeric",
                                hour:"2-digit", minute:"2-digit"});
};
el("cab-act").textContent = "Actualizado " + fh(D.meta.actualizado);
el("cab-titulo").textContent = (D.config && D.config.titulo) || "Finanzas";
if (URL_WORKFLOW) el("actualizar").href = URL_WORKFLOW; else el("actualizar").style.display = "none";
if (URL_INFORME) el("descargar").href = URL_INFORME; else el("descargar").style.display = "none";
if (CONFIG.titulo) document.title = CONFIG.titulo;
/* Un icono por pestaña: maletín, escalera, barras y reloj hacia atrás. */
const ICONOS_TAB = {
  situacion:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>',
  novedades:'<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 12 7 12 10 5 14 19 17 12 21 12"/></svg>',
  analisis:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18"/><path d="M6 17v-6M11 17V5M16 17v-9M21 17v-3"/></svg>',
  cartera:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/></svg>',
  backtest:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/></svg>',
};
el("tabs").innerHTML = TABS.map(([id,t],i) =>
  `<button role="tab" id="btn-${id}" data-t="${id}" aria-controls="tab-${id}"` +
  ` aria-selected="${i===0}" tabindex="${i===0?0:-1}">${ICONOS_TAB[id] || ""}<span>${esc(t)}</span></button>`).join("");
el("tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-t]"); if (b) abrir(b.dataset.t);
});
el("tabs").addEventListener("keydown", e => {
  const salto = {ArrowRight:1, ArrowLeft:-1, Home:"primera", End:"ultima"}[e.key];
  if (salto === undefined) return;
  e.preventDefault();
  const i = TABS.findIndex(([t]) => !el("tab-"+t).hidden);
  const j = salto === "primera" ? 0
          : salto === "ultima" ? TABS.length - 1
          : (i + salto + TABS.length) % TABS.length;   // da la vuelta por los extremos
  abrir(TABS[j][0]);
  el("btn-" + TABS[j][0]).focus();
});
el("tabs").addEventListener("scroll", marcarBordes, {passive:true});
addEventListener("resize", marcarBordes);
addEventListener("hashchange", () => {
  const id = location.hash.slice(1);
  if (TABS.some(([t]) => t === id) && el("tab-" + id).hidden) abrir(id, false);
});

pintarBotonTema();
recuperarCartera();
if (MI) estadoAn.ambito = "En cartera";
pintarBotonCartera();

// La barra de filtros de An\u00E1lisis se pega justo debajo de la cabecera.
const medirCabecera = () => document.documentElement.style.setProperty(
  "--cab", document.querySelector("header").offsetHeight + "px");
medirCabecera();
addEventListener("resize", medirCabecera);

const alArrancar = location.hash.slice(1);
// Sin pestaña en la dirección, se abre «Mi cartera»: la tuya o, si no hay, la pantalla para subirla.
abrir(TABS.some(([t]) => t === alArrancar) ? alArrancar : "cartera");
})();
