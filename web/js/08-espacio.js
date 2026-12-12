// Estado personal. Los códigos de los activos se guardan sólo en el navegador.
const CLAVE_ESPACIO="investia-espacio-v1";
const disponiblesInv=new Set(FONDOS.filter(f=>f.isin!=="EUR" && SERIES[f.isin]).map(f=>f.isin));
const idsValidos=ids=>[...new Set(Array.isArray(ids)?ids.filter(i=>disponiblesInv.has(i)):[])];
const espacio={listas:[{nombre:"Favoritos",ids:[]}],recientes:[],comparaciones:[],compacto:false};
const marcados=new Set(), resultados={};
let listaAnalisis=-1, listaNoticias=-1, fichaActual="", secuencia=[], volverFicha="", temporal=[];
const activa=()=>TABS.find(([id])=>!el("tab-"+id).hidden)?.[0]||"cartera";
const favoritos=()=>espacio.listas[0].ids;
const enLista=(i,l)=>l<0 || !!espacio.listas[l]?.ids.includes(i);
const destacados=()=>estadoAn.destacados||[];
const botonInv=(a,t,v="",clase="")=>`<button type="button" class="inv-btn ${clase}" data-inv="${a}" data-valor="${esc(v)}">${t}</button>`;
const miniInv=(a,t,v,et,clase="",pulsado)=>`<button type="button" class="inv-mini ${clase}" data-inv="${a}" data-valor="${esc(v)}" title="${esc(et)}" aria-label="${esc(et)}"${pulsado==null?"":' aria-pressed="'+pulsado+'"'}>${t}</button>`;
function estrella(i){
  const si=favoritos().includes(i);
  return miniInv("fav",si?"★":"☆",i,"Favorito · "+nombreDe(i),"inv-star",si);
}
const accionesFila=i=>disponiblesInv.has(i)?`<span class="inv-fila">${estrella(i)}${miniInv("rapida","•••",i,"Vista rápida y acciones · "+nombreDe(i))}</span>`:"";
const opcionesLista=n=>espacio.listas.map((l,j)=>`<option value="${j}" ${n===j?"selected":""}>${esc(l.nombre)} (${l.ids.length})</option>`).join("");
const campoLista=(id,n)=>`<label class="inv-lista">Lista <select id="${id}"><option value="-1">Todas</option>${opcionesLista(n)}</select></label>`;
const lineaInv=(i,extra="")=>`<div class="inv-linea"><div>${fondoLink(i,nombreDe(i))}<small>${esc(i)} · ${esc(porIsin[i].categoria)}</small></div>${extra}</div>`;
const sinInv=t=>`<p class="nota">${t}</p>`;
const destinoInv=()=>["ampliacion","auxiliar","ficha-velo"].map(id=>el(id)).find(d=>d.open)||document.body;
let temporizadorAviso;
function avisoInv(t){
  const a=el("inv-aviso")||document.createElement("div");
  a.id="inv-aviso"; a.setAttribute("role","status"); a.textContent=t;
  destinoInv().append(a);
  clearTimeout(temporizadorAviso);
  temporizadorAviso=setTimeout(()=>a.remove(),3000);
}
function guardarEspacio(){
  try { localStorage.setItem(CLAVE_ESPACIO,JSON.stringify(espacio)); }
  catch(e){ avisoInv("Sin almacenamiento local. Los cambios sólo durarán esta sesión."); }
}
function leerEspacio(){
  try {
    const p=JSON.parse(localStorage.getItem(CLAVE_ESPACIO));
    if (!p) return;
    const grupos=g=>Array.isArray(g)?g.filter(x=>x && typeof x.nombre==="string").map(x=>({
      nombre:x.nombre.slice(0,60), ids:idsValidos(x.ids)})):[];
    const listas=grupos(p.listas);
    if (listas.length) espacio.listas=listas;
    espacio.listas[0].nombre="Favoritos";
    espacio.recientes=idsValidos(p.recientes).slice(0,30);
    espacio.comparaciones=grupos(p.comparaciones);
    espacio.compacto=!!p.compacto;
    document.documentElement.classList.toggle("compacto",espacio.compacto);
  } catch(e){}
}
function panelInv(t,html,tipo=""){
  const d=el("auxiliar");
  purgarGraf("inv-evol");
  cerrarBusqueda();
  el("aux-titulo").textContent=t;
  el("aux-cuerpo").innerHTML=html;
  d.dataset.tipo=tipo;
  if (!d.open) d.showModal();
  d.scrollTop=0;
}
function salirPanel(){
  if (el("auxiliar").open) el("auxiliar").close();
  cerrarBusqueda();
}
el("auxiliar").addEventListener("close",()=>{
  if(!el("auxiliar").open){
    purgarGraf("inv-evol");
    el("aux-cuerpo").replaceChildren();
  }
});
el("auxiliar").addEventListener("click",e=>{
  if (e.target!==e.currentTarget) return;
  const r=e.target.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) salirPanel();
});
function actualizarListas(){
  guardarEspacio();
  document.querySelectorAll(".inv-star").forEach(b=>{
    const si=favoritos().includes(b.dataset.valor);
    b.textContent=si?"★":"☆"; b.setAttribute("aria-pressed",si);
  });
  const a=el("an-lista");
  if (a){
    a.innerHTML='<option value="-1">Todas</option>'+opcionesLista(listaAnalisis);
    if (listaAnalisis>=0) refrescarUniverso();
  }
  if (pintadas.has("novedades")) renderNovedades();
  pintarMuelle();
}
function mostrarListas(n=0){
  if (!espacio.listas[n]) n=0;
  const l=espacio.listas[n];
  panelInv("Mis listas",`<div class="inv-acciones"><select id="inv-listas" aria-label="Elegir lista">${opcionesLista(n)}</select>
    ${botonInv("nueva-lista","＋ Crear lista")}</div>
    <div class="inv-acciones">${botonInv("ver-lista","Análisis",n)}${botonInv("noticias-lista","Novedades",n)}
    ${botonInv("grupo-lista","Acciones",n)}${n?botonInv("eliminar-lista","Eliminar lista",n):""}</div>
    <label class="inv-campo">Añadir un activo<input type="search" id="inv-add" placeholder="Nombre, símbolo o ISIN" autocomplete="off"></label>
    <div id="inv-hits"></div>
    ${l.ids.length?l.ids.map(i=>lineaInv(i,miniInv("sacar","×",i,"Quitar "+nombreDe(i)))).join(""):sinInv("Lista vacía. Usa el buscador o la estrella de cualquier fondo.")}`,"listas");
  el("inv-listas").onchange=e=>mostrarListas(+e.target.value);
  el("inv-add").oninput=e=>{
    const q=e.target.value.trim();
    el("inv-hits").innerHTML=q?buscarCoincidencias(q).filter(f=>!l.ids.includes(f.isin)).slice(0,6)
      .map(f=>lineaInv(f.isin,miniInv("sumar-lista","+",f.isin,"Añadir "+f.nombre))).join("")||sinInv("Sin resultados nuevos."):"";
  };
}
function editarLista(ids){
  temporal=idsValidos(ids);
  panelInv("Guardar en una lista",sinInv(temporal.length===1?"Elige una o varias listas para este activo.":"Elige las listas para los "+temporal.length+" activos.")+
    espacio.listas.map((l,j)=>`<label class="inv-check"><input type="checkbox" value="${j}">${esc(l.nombre)}</label>`).join("")+
    `<label class="inv-campo">Crear otra lista<input id="nombre-lista" maxlength="60" placeholder="Nombre opcional"></label>${botonInv("guardar-listas","Guardar","","primario")}`);
}
function guardarEnListas(){
  const nueva=el("nombre-lista").value.trim();
  const indices=[...el("aux-cuerpo").querySelectorAll("input:checked")].map(x=>+x.value);
  if (!indices.length && !nueva) return avisoInv("Elige una lista o escribe un nombre.");
  if (nueva){
    if (espacio.listas.some(l=>normal(l.nombre)===normal(nueva))) return avisoInv("Ese nombre ya está en uso.");
    indices.push(espacio.listas.push({nombre:nueva,ids:[]})-1);
  }
  indices.forEach(j=>{const l=espacio.listas[j]; l.ids=idsValidos([...l.ids,...temporal]);});
  actualizarListas(); salirPanel(); avisoInv("Listas actualizadas");
}
function asignarComparacion(ids){
  const validos=idsValidos(ids);
  if (validos.length>CMP_MAX){avisoInv("Máximo "+CMP_MAX+" fondos. Reduce la selección.");return false;}
  estadoAn.destacados=validos; estadoAn.destPropios=true;
  vistaAn.par=validos.slice(0,2);
  if (pintadas.has("analisis")) refrescarDestacados();
  pintarMuelle();
  return true;
}
function verComparacion(ids){
  if (ids && !asignarComparacion(ids)) return;
  salirPanel(); cerrarFicha();
  vistaAn.panel="comparar";
  abrir("analisis"); activarPanel("comparar");
  el("an-universo").scrollIntoView({block:"start"});
}
function gestionarComparacion(){
  const ids=destacados();
  panelInv("Comparar · "+ids.length+" de "+CMP_MAX,`<div class="inv-acciones">
    ${botonInv("comparativa","Abrir comparativa","","primario")}
    ${ids.length?botonInv("vaciar-cmp","Vaciar"):""}</div>
    ${ids.map(i=>lineaInv(i,miniInv("cmp","×",i,"Retirar "+nombreDe(i)))).join("")||sinInv("Añade fondos desde la búsqueda o desde una ficha.")}
    ${ids.length?`<div class="inv-acciones">${botonInv("guardar-cmp","Guardar") + botonInv("link-cmp","Copiar enlace") + botonInv("grupo-cmp","Más acciones")}</div>`:""}
    <h3>Comparaciones guardadas</h3>
    ${espacio.comparaciones.map((x,j)=>`<div class="inv-linea">${botonInv("cargar-cmp",esc(x.nombre)+" · "+x.ids.length,j)}
      ${miniInv("borrar-cmp","×",j,"Eliminar "+x.nombre)}</div>`).join("")||sinInv("Guarda una combinación para recuperarla aquí.")}`,"comparar");
}
function pintarMuelle(){
  const n=destacados().length;
  el("atajos").innerHTML=botonInv("menu","☰ <span>Secciones</span>")+botonInv("listas","★ <span>Listas</span>")+
    botonInv("gestionar","Comparar · "+n,"","primario")+
    (marcados.size?botonInv("grupo","Selección · "+marcados.size):"");
  document.body.dataset.seccion=activa();
  document.querySelectorAll(".an-total").forEach(s=>s.textContent=n);
  const t=el("an-seleccion"); if(t) t.textContent="Selección · "+marcados.size;
}

function marcarGrupo(ids){
  temporal=idsValidos(ids);
  if (!temporal.length) return avisoInv("Marca uno o más fondos para continuar.");
  panelInv("Acciones · "+temporal.length,`<div class="inv-grid">
    ${botonInv("comparar-grupo","Comparar selección")+botonInv("favoritos-grupo","★ A favoritos")+
      botonInv("lista-grupo","Guardar en lista")+botonInv("sim-grupo","Simular pesos iguales")+
      botonInv("corr-grupo","Correlaciones")+botonInv("csv-grupo","Exportar CSV")}
    </div><div class="inv-acciones">${botonInv("desmarcar","Desmarcar todo")}</div>
    ${temporal.map(i=>lineaInv(i,miniInv("quitar-grupo","×",i,"Excluir "+nombreDe(i)))).join("")}`);
}
function exportarInv(ids,columnas){
  const texto=v=>{
    let s=String(v??"").replace(/[\r\n]+/g," ");
    if (/^\s*[=+@-]/.test(s) && !/^[+-]?\d+([,.]\d+)?( %| pp)?$/.test(s)) s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  const cols=columnas?.filter(c=>!["nombre_fondo","isin","Posición","categoria"].includes(c.k));
  const formato=document.createElement("div");
  const filas=idsValidos(ids).map(i=>{
    const f=filaDe(i)||porIsin[i];
    const datos=cols ? cols.map(c=>{formato.innerHTML=c.fmt?c.fmt(f[c.k],f):esc(f[c.k]);return formato.textContent;}) :
      [pct(f.ret_year_1,2),pct(f.ret_year_5,2),pct(f.vol_year_5,2),pct(f.current_drawdown,2)];
    return [i,nombreDe(i),f.categoria,porIsin[i].fecha_vl,...datos];
  });
  if (!filas.length) return avisoInv("No hay datos para exportar.");
  filas.unshift(["ISIN","Nombre","Categoría","Fecha VL",...(cols?cols.map(c=>c.t):["1 año","5 años","Vol. 5 años","Caída actual"])]);
  descargarCSV(filas.map(r=>r.map(texto).join(";")).join("\r\n"),"Investia-"+ULTIMA+".csv");
}
function correlacionesGrupo(){
  if (temporal.length<2) return avisoInv("Selecciona al menos dos activos.");
  const m=correlacion(temporal,60), pares=[];
  temporal.forEach((a,i)=>temporal.slice(i+1).forEach((b,j)=>pares.push({a,b,r:m[i][j+i+1]})));
  pares.sort((a,b)=>(b.r??-2)-(a.r??-2));
  panelInv("Correlaciones mensuales",sinInv("Últimos cinco años. Se usan los meses disponibles en común. Una correlación alta no demuestra que las posiciones coincidan.")+
    botonInv("csv-corr","CSV de todos los pares")+
    (pares.length>100?sinInv("Se muestran los 100 pares de mayor correlación."):"")+
    pares.slice(0,100).map(p=>`<div class="inv-linea"><div>${fondoLink(p.a,nombreDe(p.a))}<br>${fondoLink(p.b,nombreDe(p.b))}</div><b>${num(p.r,2)}</b></div>`).join(""));
  el("aux-cuerpo").querySelector("[data-inv=csv-corr]").onclick=()=>descargarCSV("Activo A;Activo B;Correlación\r\n"+
    pares.map(p=>[p.a,p.b,num(p.r,2)].join(";")).join("\r\n"),"Correlaciones.csv");
}
