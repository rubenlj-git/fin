// Vistas de análisis. El catálogo y la comparativa comparten columnas y formatos
// con la tabla original. Esta clave conserva filtros y columnas sin ISIN ni saldos.
const claveVista = "finanzas-analisis-v1";
const vistaAn = {panel:"fondos", pagina:0, columnas:{}, orden:{}, tabla:{}, par:[], porPares:true};
const filtrosAn = () => ({
  universo:listaUniversos(D.orden.categorias), ambito:MI ? AMBITOS : AMBITOS.filter(x => x !== "En cartera"),
  horizonte:Object.keys(HORIZONTES), riesgo:["Todos", ...D.orden.riesgo],
  grupo:GRUPOS_TABLA, comp:Object.keys(PERIODOS_COMP), corrPer:Object.keys(PERIODOS_CORR),
  rez:Object.keys(PERIODOS_REZ), relativo:[true,false], soloGraf:[true,false]
});

function recuperarFiltros(){
  try {
    const prefs = JSON.parse(localStorage.getItem(claveVista));
    if (!prefs) return;
    for (const [k, opciones] of Object.entries(filtrosAn())){
      if (opciones.includes(prefs[k])) estadoAn[k] = prefs[k];
    }
    estadoAn.ambitoTocado = prefs.ambitoTocado === true;
    if (MI && !estadoAn.ambitoTocado) estadoAn.ambito = "En cartera";
    for (const [k, v] of Object.entries(prefs.columnas || {})){
      if (Array.isArray(v) && v.every(x => typeof x === "string")) vistaAn.columnas[k] = v;
    }
  } catch(e) { /* El navegador puede impedir el almacenamiento local. */ }
}

function guardarFiltros(){
  const prefs = {columnas:vistaAn.columnas, ambitoTocado:estadoAn.ambitoTocado};
  for (const k of Object.keys(filtrosAn())) prefs[k] = estadoAn[k];
  try { localStorage.setItem(claveVista, JSON.stringify(prefs)); } catch(e){}
}

function activarPanel(panel){
  vistaAn.panel = panel;
  document.body.dataset.panel = panel;
  const tab = el("tab-analisis");
  tab.dataset.panel = panel;
  tab.querySelectorAll("[data-panel-an]").forEach(b =>
    b.setAttribute("aria-pressed", b.dataset.panelAn === panel));
  if (tab.hidden) return;
  for (const id of ["g-comp","g-scatter","g-corr"]){
    const g = el(id);
    if (g && g.offsetWidth && g.data) Plotly.Plots.resize(g);
  }
}

// Una orientación nueva puede cruzar el umbral entre tarjetas y tabla.
matchMedia("(max-width: 699px)").addEventListener("change", () => {
  if (el("t-fondos")){
    pintarTabla();
    pintarCifras();
    activarPanel(vistaAn.panel);
  }
});

// En pantallas estrechas dos columnas fijas permiten leer cada indicador
// en la misma línea. Cambiar una de ellas conserva la otra como referencia.
function compararPar(filas, visibles){
  const ids = filas.map(f => f.isin);
  const a = ids.includes(vistaAn.par[0]) ? vistaAn.par[0] : ids[0];
  const b = ids.includes(vistaAn.par[1]) && vistaAn.par[1] !== a
    ? vistaAn.par[1] : ids.find(i => i !== a);
  vistaAn.par = [a,b];
  const par = vistaAn.par.map(i => filas.find(f => f.isin === i));
  const controles = par.map((f,j) => `<div>
    <label>${puntoDe(f.isin)}Fondo ${j ? "B" : "A"}
      <select data-par="${j}" aria-label="Fondo ${j ? "B" : "A"}">
        ${filas.map(r => `<option value="${esc(r.isin)}" ${r === f ? "selected" : ""}
          ${r === par[1-j] ? "disabled" : ""}>${esc(nombreDe(r.isin))} · ${esc(r.isin)}</option>`).join("")}
      </select>
    </label>${fondoLink(f.isin,nombreDe(f.isin))}<small>${esc(f.isin)}</small>
  </div>`).join("");
  return `<div class="par-opciones">${controles}</div>
    <table class="par-cifras" aria-label="Comparación de dos fondos">
      <thead><tr><th>Indicador</th><th>${puntoDe(a)}Fondo A</th><th>${puntoDe(b)}Fondo B</th></tr></thead>
      <tbody>${visibles.map(c => `<tr><th scope="row">${esc(c.t)}</th>${par.map(f =>
        `<td style="${c.style ? c.style(f[c.k], f) : ""}">${c.fmt(f[c.k],f)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>`;
}

function vistaResultados(id, cols, filas){
  const cont = el(id), universo = id === "t-fondos";
  const puedeComparar = movil() && !universo && filas.length >= 2;
  const par = puedeComparar && vistaAn.porPares;
  const tarjetas = movil() && !par && !vistaAn.tabla[id];
  const grupo = universo ? estadoAn.grupo : "Comparativa";
  const clave = (par ? "par-" : tarjetas ? "fichas-" : "tabla-") + grupo;
  // Los indicadores del resumen siguen la selección de horizonte.
  const codigo = c => c.k.replace(/^(h_\w+)_\w+$/, "$1");
  const opciones = cols.slice(2);
  const iniciales = par ? opciones.filter(c => c.k !== "categoria" && (MI || c.k !== "Posición")) : !tarjetas ? opciones : universo
    ? opciones.filter(c => !["Posición","categoria"].includes(c.k)).slice(0, 3)
    : opciones.filter(c => ["nota","ret_year_5","vol_year_5","mdd5"].includes(c.k));
  const guardadas = vistaAn.columnas[clave] || [];
  const elegidas = opciones.filter(c => guardadas.includes(codigo(c)));
  const visibles = elegidas.length ? elegidas : iniciales;
  const campos = [cols[1], ...visibles];
  const orden = vistaAn.orden[grupo];
  const ordenarPor = orden && campos.find(c => codigo(c) === orden.k);
  const tam = 6;
  const paginar = tarjetas && universo && filas.length > tam;
  const pag = paginar ? Math.min(vistaAn.pagina, Math.ceil(filas.length / tam) - 1) : 0;
  const desde = pag * tam;
  const hasta = paginar ? Math.min(desde + tam, filas.length) : filas.length;
  const nombre = c => esc(c.t);
  const editar = `<details class="elegir-cols"><summary>Columnas · ${visibles.length}</summary>
    <div>${opciones.map((c,i) => `<label class="chk"><input type="checkbox" data-campo="${i}"
      ${visibles.includes(c) ? "checked" : ""} ${visibles.length === 1 && visibles.includes(c) ? "disabled" : ""}>${nombre(c)}</label>`).join("")}
    <button type="button" class="chip" data-accion="reset">Restablecer columnas</button></div></details>`;
  const modo = (puedeComparar ? `<button type="button" class="chip" data-accion="par">${par ? "Ver todos" : "Por parejas"}</button>` : "") +
    (movil() && !par ? `<button type="button" class="chip" data-accion="modo">${tarjetas ? "Ver tabla" : "Ver tarjetas"}</button>` : "");
  const ordenar = tarjetas ? `<div class="orden-an"><select aria-label="Ordenar por">
    <option value="">${universo ? "Por nota" : "Orden del gráfico"}</option>
    ${campos.map((c,i) => `<option value="${i}" ${ordenarPor === c ? "selected" : ""}>${nombre(c)}</option>`).join("")}
    </select><button type="button" data-accion="orden" aria-label="Invertir orden" ${!ordenarPor ? "disabled" : ""}>${ordenarPor && !orden.desc ? "↑" : "↓"}</button></div>` : "";
  const controles = `<div class="vista-controles">${ordenar}${modo}${editar}</div>`;
  const tarjeta = f => `<article class="fondo-resumen${esDestacado(f.isin) ? " elegido" : ""}">
    <div class="resumen-nombre"><div>${cols[1].fmt(f.nombre_fondo,f)}</div>${cols[0].fmt(f.isin,f)}</div>
    <dl>${visibles.map(c => `<div style="${c.style ? c.style(f[c.k], f) : ""}"><dt>${nombre(c)}</dt>
      <dd>${c.fmt(f[c.k], f)}</dd></div>`).join("")}</dl></article>`;
  const pie = paginar ? `<div class="paginas-an">
    <button type="button" class="chip" data-accion="prev" ${!pag ? "disabled" : ""}>← Anterior</button>
    <span role="status">${desde+1}–${hasta} de ${filas.length}</span>
    <button type="button" class="chip" data-accion="next" ${hasta === filas.length ? "disabled" : ""}>Siguiente →</button></div>` : "";
  if (tarjetas && ordenarPor){
    const k = ordenarPor.k;
    filas = [...filas].sort((a,b) => {
      const x = a[k], y = b[k];
      if (x == null || y == null) return (x == null) - (y == null);
      return (orden.desc ? -1 : 1) * (typeof x === "number" ? x-y : String(x).localeCompare(y,"es"));
    });
  }
  resultados[id]={ids:filas.map(f=>f.isin),cols:visibles};
  const extra = i => accionesFila(i) + (universo && disponiblesInv.has(i)
    ? `<input class="inv-marcar" type="checkbox" aria-label="Seleccionar ${esc(nombreDe(i))}" data-marcar="${esc(i)}" ${marcados.has(i)?"checked":""}>`:"");
  const accion = {...cols[0],fmt:(v,r)=>extra(v)+cols[0].fmt(v,r)};
  const titulo = campos[0];
  if (tarjetas) cols[1]={...titulo,fmt:(v,r)=>titulo.fmt(v,r)+`<div class="inv-herramientas">${extra(r.isin)}</div>`};
  cont.innerHTML = controles + (par ? compararPar(filas, visibles) : tarjetas
    ? filas.slice(desde,hasta).map(tarjeta).join("") + pie
    : tabla([accion, ...campos], filas));

  const repintar = universo ? pintarTabla : pintarCifras;
  if (!tarjetas && !par) restaurarOrden(cont);
  cont.onchange = e => {
    if (e.target.matches("[data-par]")){
      const j = e.target.dataset.par;
      vistaAn.par[j] = e.target.value;
      repintar();
      cont.querySelector(`[data-par="${j}"]`).focus({preventScroll:true});
    } else if (e.target.matches("[data-campo]")){
      vistaAn.columnas[clave] = [...cont.querySelectorAll("[data-campo]:checked")]
        .map(c => codigo(opciones[c.dataset.campo]));
      guardarFiltros();
      repintar();
      cont.querySelector("details").open = true;
      const check = cont.querySelector(`[data-campo="${e.target.dataset.campo}"]`);
      (check.disabled ? cont.querySelector("summary") : check).focus({preventScroll:true});
    } else if (e.target.matches(".orden-an select")){
      const c = campos[e.target.value];
      vistaAn.orden[grupo] = c && {k:codigo(c), desc:c.k !== "nombre_fondo"};
      if (universo) vistaAn.pagina = 0;
      repintar();
      cont.querySelector("select").focus({preventScroll:true});
    }
  };
  cont.onclick = e => {
    const b = e.target.closest("[data-accion]");
    if (!b) return;
    const accion = b.dataset.accion;
    if (accion === "par") vistaAn.porPares = !par;
    if (accion === "modo") vistaAn.tabla[id] = tarjetas;
    if (accion === "reset"){ delete vistaAn.columnas[clave]; guardarFiltros(); }
    if (accion === "orden"){ orden.desc = !orden.desc; if (universo) vistaAn.pagina = 0; }
    if (accion === "prev" || accion === "next"){
      vistaAn.pagina = pag + (accion === "next" ? 1 : -1);
      repintar();
      cont.scrollIntoView({block:"start"});
      cont.querySelector("a.fondo").focus({preventScroll:true});
      return;
    }
    repintar();
    const foco = accion === "reset" ? "summary" : `[data-accion="${accion}"]`;
    cont.querySelector(foco).focus({preventScroll:true});
  };
}
