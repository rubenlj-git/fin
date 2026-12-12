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
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || el("ficha-velo").open) return;
  if (e.target.closest("input, textarea, select, [contenteditable]")) return;
  e.preventDefault();
  el("buscar").focus();
});

