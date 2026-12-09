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

/* El candado: oculta los importes de la cartera (se difuminan) sin pedir contraseña.
   Los porcentajes se siguen viendo. Cada vez que se abre la web empieza cerrado
   (lo pone la plantilla antes de pintar nada); abrirlo vale hasta recargar. */
const ICONO_CANDADO = {
  cerrado:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  abierto:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
};
function pintarCandado(){
  const b = el("candado");
  b.innerHTML = ICONO_CANDADO[oculta ? "cerrado" : "abierto"];
  b.title = oculta ? "Importes ocultos. Pulsa para verlos." : "Importes visibles. Pulsa para ocultarlos.";
  b.setAttribute("aria-label", b.title);
  b.setAttribute("aria-pressed", String(oculta));
}
el("candado").addEventListener("click", () => {
  oculta = !oculta;
  if (oculta) document.documentElement.dataset.oculta = "1"; else delete document.documentElement.dataset.oculta;
  pintarCandado();
  cerrarFicha();
  redibujar();
});
pintarCandado();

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
el("cab-titulo").textContent = (D.config && D.config.titulo) || "Investia";
/* «Actualizar» lleva a la página del workflow en GitHub, donde sólo el dueño
   del repositorio ve el botón «Run workflow»: a cualquier otro no le sirve de
   nada, así que no se enseña. Se activa una vez en el navegador del dueño
   abriendo la web con «?admin» (y «?admin=0» lo quita). */
try {
  const q = new URLSearchParams(location.search);
  if (q.has("admin")) localStorage.setItem("investia-admin", q.get("admin") === "0" ? "0" : "1");
} catch(e){}
const esAdmin = (() => { try { return localStorage.getItem("investia-admin") === "1"; } catch(e){ return false; } })();
// Ocultos en la plantilla: solo salen si hay enlace.
if (URL_WORKFLOW && esAdmin){ el("actualizar").href = URL_WORKFLOW; el("actualizar").hidden = false; }
if (URL_INFORME){ el("descargar").href = URL_INFORME; el("descargar").hidden = false; }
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
