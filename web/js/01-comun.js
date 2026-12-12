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

/* conf() marca los importes de la cartera; eurT() los formatea en los gráficos.
   Con el candado cerrado (`oculta`) el texto se difumina con CSS y, en los
   gráficos, donde el texto no se puede difuminar, se ponen puntos. */
let oculta = document.documentElement.dataset.oculta === "1";
const conf = html => '<span class="conf">' + html + '</span>';
const eurT = (campo, d=0, signo=false) => oculta ? "•••• €" : "%{" + campo + (signo ? ":+,." : ":,.") + d + "f} €";
const sinCifra = txt => oculta ? "••••" : txt;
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
// Lo propio de cada usuario llega en D.config (config/ajustes.csv). Sin enlaces, los botones no salen.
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

function grafDiv(id, alto){
  return `<div class="inv-graf"><div class="graf" id="${id}" style="height:${alto}px"></div>
    <button type="button" class="inv-ampliar" data-inv="ampliar" data-valor="${id}" title="Ampliar gráfico" aria-label="Ampliar gráfico">
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 8V2h6m4 0h6v6m0 4v6h-6m-4 0H2v-6"/></svg>
    </button></div>`;
}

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
    return `<td class="num" data-v="${crudo}" data-etiqueta="${esc(c.t)}"${st}>${txt}</td>`;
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

