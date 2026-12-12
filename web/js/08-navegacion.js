// Rutas compartibles y memoria de las vistas.
const CLAVE_VISTA_INV="investia-vistas-v1";
const memoria={posiciones:{},abiertos:{},orden:{},ultima:"cartera"};
const clavePanel=()=>activa()==="analisis"?"analisis-"+vistaAn.panel:activa();
let pausaVista=false, fichaInicio=0, rutaFichaPropia=false;
function recordarPanel(){
  if (pausaVista) return;
  const tab=el("tab-"+activa());
  memoria.ultima=activa();
  memoria.posiciones[clavePanel()]=scrollY;
  memoria.abiertos[activa()]=[...tab.querySelectorAll("details:not(.elegir-cols)")].map(d=>d.open);
}
function guardarVistaInv(){
  if(pausaVista) return;
  recordarPanel();
  const datos={...memoria, panel:vistaAn.panel,pagina:vistaAn.pagina,ordenTarjetas:vistaAn.orden,
    tabla:vistaAn.tabla,par:vistaAn.par,porPares:vistaAn.porPares,soloDest:estadoAn.soloDest,
    elegidos:estadoAn.destPropios?destacados():null, listaAnalisis,listaNoticias,
    fichaPer,noticieroPer,estadoCa,simVista,vistaEvol,vistaHist};
  try {localStorage.setItem(CLAVE_VISTA_INV,JSON.stringify(datos));} catch(e){}
  guardarFiltros();
}
function leerVistaInv(){
  leerEspacio();
  try{
    const v=JSON.parse(localStorage.getItem(CLAVE_VISTA_INV));
    if(!v) return;
    if(TABS.some(([t])=>t===v.ultima)) memoria.ultima=v.ultima;
    for(const k of ["posiciones","abiertos","orden"]) if(v[k] && typeof v[k]==="object") memoria[k]=v[k];
    if(["fondos","comparar","estudio"].includes(v.panel)) vistaAn.panel=v.panel;
    if(Number.isInteger(v.pagina) && v.pagina>=0) vistaAn.pagina=v.pagina;
    if(v.ordenTarjetas && typeof v.ordenTarjetas==="object") vistaAn.orden=v.ordenTarjetas;
    if(v.tabla && typeof v.tabla==="object") vistaAn.tabla=v.tabla;
    if(Array.isArray(v.elegidos)){
      estadoAn.destacados=idsValidos(v.elegidos).slice(0,CMP_MAX);
      estadoAn.destPropios=true;
    }
    vistaAn.par=idsValidos(v.par).slice(0,2);
    vistaAn.porPares=v.porPares!==false;
    estadoAn.soloDest=!!v.soloDest;
    if(espacio.listas[v.listaAnalisis]) listaAnalisis=v.listaAnalisis;
    if(espacio.listas[v.listaNoticias]) listaNoticias=v.listaNoticias;
    if(Object.hasOwn(PERIODOS_FICHA,v.fichaPer)) fichaPer=v.fichaPer;
    if(Object.hasOwn(PERIODOS_NOTICIERO,v.noticieroPer)) noticieroPer=v.noticieroPer;
    if(Object.hasOwn(PERIODOS_CA,v.estadoCa?.periodo)) estadoCa.periodo=v.estadoCa.periodo;
    if(DETALLES_CA.includes(v.estadoCa?.detalle)) estadoCa.detalle=v.estadoCa.detalle;
    for(const k of ["Caídas","Rentabilidad"]){
      if(v.estadoCa?.vista===k) estadoCa.vista=k;
      if(v.simVista===k) simVista=k;
    }
    estadoCa.modelo=v.estadoCa?.modelo!==false;
    vistaEvol=v.vistaEvol===1?1:0; vistaHist=v.vistaHist===1?1:0;
  }catch(e){}
}
function recuperarPanel(id,nuevo){
  pintarMuelle();
  const tab=el("tab-"+id);
  if(nuevo && Array.isArray(memoria.abiertos[id])){
    tab.querySelectorAll("details:not(.elegir-cols)").forEach((d,j)=>{
      if(typeof memoria.abiertos[id][j]==="boolean") d.open=memoria.abiertos[id][j];
    });
  }
  if(id==="backtest" && el("ca-sim")?.open) iniciarSimulador();
  scrollTo({top:Number(memoria.posiciones[clavePanel()])||0,behavior:"instant"});
}
window.addEventListener("pagehide",guardarVistaInv);
document.addEventListener("visibilitychange",()=>{if(document.hidden) guardarVistaInv();});
function restablecerVista(){
  pausaVista=true;
  try {localStorage.removeItem(CLAVE_VISTA_INV);localStorage.removeItem(claveVista);} catch(e){}
  espacio.compacto=false;guardarEspacio();
  history.replaceState(null,"","#"+activa());
  location.reload();
}
const slugInv=s=>normal(s).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const rutaIds=(tipo,ids)=>"#"+tipo+"/"+ids.map(encodeURIComponent).join("/");
function enlaceInv(hash){
  const u=new URL(location.href);
  u.search="";u.hash=hash;
  return u.protocol==="file:"?hash:u.href;
}
async function copiarInv(texto){
  try{
    await navigator.clipboard.writeText(texto);
    avisoInv(texto.startsWith("#")?"Ruta copiada. Añádela a la dirección de la web.":"Copiado");
  }catch(e){
    panelInv("Copiar",`<input id="copiable" class="inv-texto" readonly value="${esc(texto)}">`+sinInv("Copia el texto seleccionado."));
    el("copiable").select();
  }
}
function secuenciaEnlace(a){
  if(a.closest("#t-fondos") && movil() && !vistaAn.tabla["t-fondos"]) return resultados["t-fondos"]?.ids;
  const bloque=a.closest("table, #t-cifras, #aux-cuerpo, #sim-filas, #alternativas");
  return bloque ? [...bloque.querySelectorAll("a.fondo")].map(x=>x.dataset.isin) : [];
}
function iniciarFicha(i,lista,desdeRuta){
  salirPanel();
  const abierta=el("ficha-velo").open;
  if(!abierta){
    volverFicha=location.hash||"#"+activa();
    fichaInicio=scrollY;
    rutaFichaPropia=!desdeRuta;
  }
  if(!abierta || lista){
    secuencia=idsValidos(lista);
    if(!secuencia.includes(i)) secuencia=[...disponiblesInv];
    if(!secuencia.includes(i)) secuencia=[i];
  }
  fichaActual=i;
  if(disponiblesInv.has(i)){
    espacio.recientes=idsValidos([i,...espacio.recientes]).slice(0,30);
    guardarEspacio();
  }
  const pos=secuencia.indexOf(i);
  if(!desdeRuta) history[abierta?"replaceState":"pushState"]({investia:rutaFichaPropia},"",rutaIds("fondo",[i]));
  el("navegar-ficha").innerHTML=`<div class="inv-pasos">
    <button class="inv-btn" data-inv="anterior" ${pos<=0?"disabled":""}>← Anterior</button>
    <span>${pos+1} / ${secuencia.length}</span>
    <button class="inv-btn" data-inv="siguiente" ${pos+1>=secuencia.length?"disabled":""}>Siguiente →</button></div>
    <div class="inv-acciones">${disponiblesInv.has(i)?estrella(i)+botonInv("lista","＋ Lista",i)+botonInv("cmp",esDestacado(i)?"✓ Quitar de comparar":"+ Comparar",i):""}
    ${botonInv("copiar","Copiar "+(i.length===12?"ISIN":"código"),i)+botonInv("enlace","Enlace",i)+botonInv("rapida","Más",i)}</div>`;
  ["g-ficha","g-ficha-anual"].forEach(purgarGraf);
}
function purgarGraf(id){
  const g=el(id);
  if(!g) return;
  const n=graficos.indexOf(g);
  if(n>=0){Plotly.purge(g);graficos.splice(n,1);}
}
function recorrerFicha(paso){
  const sig=secuencia[secuencia.indexOf(fichaActual)+paso];
  if(sig) abrirFicha(sig);
}
function salirRutaFicha(){
  if(location.hash.startsWith("#fondo/")) history.replaceState(null,"",volverFicha.startsWith("#fondo/")?"#"+activa():volverFicha);
  scrollTo({top:fichaInicio,behavior:"instant"});
}
function cerrarDesdeControl(){
  if(rutaFichaPropia && location.hash.startsWith("#fondo/")) history.back();
  else cerrarFicha();
}
let inicioGesto;
el("ficha-velo").addEventListener("touchstart",e=>{
  inicioGesto=e.touches.length===1 && !e.target.closest(".graf,.tabla-wrap,input,button,select,a") ? e.touches[0] : null;
},{passive:true});
el("ficha-velo").addEventListener("touchend",e=>{
  if(!inicioGesto) return;
  const dx=e.changedTouches[0].clientX-inicioGesto.clientX, dy=e.changedTouches[0].clientY-inicioGesto.clientY;
  inicioGesto=null;
  if(Math.abs(dx)>65 && Math.abs(dx)>2*Math.abs(dy)) recorrerFicha(dx<0?1:-1);
},{passive:true});

function filtrarLista(n){
  listaAnalisis=n;
  if(n>=0){
    Object.assign(estadoAn,{universo:TODO_CAT,ambito:"Todos",ambitoTocado:true,riesgo:"Todos",soloDest:false});
    el("sel-universo").value=TODO_CAT;el("sel-ambito").value="Todos";el("sel-riesgo").value="Todos";el("chk-dest").checked=false;
  }
  el("an-lista").value=String(n);
  refrescarUniverso();guardarFiltros();
}
function leerRuta(inicial=false){
  let partes;
  try{partes=location.hash.slice(1).split("/").map(decodeURIComponent);}catch(e){partes=[];}
  const [tipo,...args]=partes;
  if(el("ampliacion").open) el("ampliacion").close();
  if(el("auxiliar").open) salirPanel();
  if(tipo==="fondo" && Object.hasOwn(porIsin,args[0])){
    if(inicial) abrir(memoria.ultima,false);
    abrirFicha(args[0],null,true);
    return;
  }
  if(el("ficha-velo").open){
    cerrarFicha(true);
    scrollTo({top:fichaInicio,behavior:"instant"});
    if(tipo===activa() && !args.length) return;
  }
  if(tipo==="comparar"){
    const ids=idsValidos(args);
    if(ids.length && ids.length<=CMP_MAX){
      vistaAn.panel="comparar";asignarComparacion(ids);abrir("analisis",false);activarPanel("comparar");
      el("an-universo").scrollIntoView();return;
    }
  }
  if(tipo==="analisis" && args.length){
    const cat=listaUniversos(D.orden.categorias).find(c=>slugInv(c)===args[0]);
    if(cat){
      listaAnalisis=-1; vistaAn.panel="fondos";vistaAn.pagina=0;
      Object.assign(estadoAn,{universo:cat,ambito:"Todos",riesgo:"Todos",soloDest:false,ambitoTocado:true});
      if(!estadoAn.destPropios) estadoAn.destacados=null;
      pintadas.delete("analisis");abrir("analisis",false);scrollTo(0,0);return;
    }
  }
  if(TABS.some(([t])=>t===tipo)){
    abrir(tipo,false);return;
  }
  if(!inicial && el(tipo)) return;
  abrir(memoria.ultima,false); history.replaceState(null,'','#'+activa());
  if(tipo) avisoInv("El destino no está disponible en este catálogo.");
}
function irInv(t,id){
  salirPanel();cerrarFicha();
  abrir(t);
  const a=el(id);
  if(!a) return;
  const d=a.closest("details"); if(d) d.open=true;
  a.scrollIntoView({block:"start"});
}
function menuInv(){
  const s=el("tab-"+activa());
  const destinos=[...s.querySelectorAll("h2,details.plegable>summary")].filter(x=>x.getClientRects().length);
  const actual=destinos.filter(x=>x.getBoundingClientRect().top<=document.querySelector("header").offsetHeight+110).at(-1)||destinos[0];
  panelInv("Accesos rápidos",`<div class="inv-grid">
    ${botonInv("listas","★ Mis listas")+botonInv("recientes","Historial")+botonInv("gestionar","Comparaciones")+botonInv("sim-abrir","Simulador")}
    ${marcados.size?botonInv("grupo","Selección · "+marcados.size,"","primario"):""}</div>
    <h3>${esc(el("btn-"+activa()).textContent)}</h3>
    <div class="inv-indice">${destinos.map((x,j)=>{
      if(!x.id) x.id="inv-"+activa()+"-"+j;
      return botonInv("ir",esc(x.textContent.trim().split("·")[0]),x.id,x===actual?"primario":"");
    }).join("")}</div>
    <h3>Preferencias</h3><div class="inv-acciones">
    ${botonInv("densidad",espacio.compacto?"Modo detallado":"Modo compacto")+botonInv("guia","Indicadores y teclas")+botonInv("reset","Restablecer vista")+botonInv("atras",history.state?.investia?"← Volver":"↑ Inicio")}</div>
    ${sinInv("Las listas, las fichas recientes y la vista se guardan en este navegador. Restablecer vista conserva listas, historial, simulación y cartera.")}`,"menu");
}
function ampliarGraf(id){
  const g=el(id); if(!g || !g.data) return;
  const dialogo=el("ampliacion"), padre=g.parentNode;
  dialogo.append(g);dialogo.showModal(); Plotly.Plots.resize(g);
  dialogo.onclose=()=>{padre.prepend(g);if(g.offsetWidth) Plotly.Plots.resize(g);};
  el("reducir").onclick=()=>dialogo.close();
}

function claveOrden(t){
  const cont=t.closest("div[id]");
  if (!cont || !["t-fondos","t-cifras","ult-tabla","ca-lista","ca-tabla","rez-wrap","parejas-wrap"].includes(cont.id)) return "";
  return cont.id+(cont.id==="t-fondos"?"-"+estadoAn.grupo:"");
}
function restaurarOrden(cont){
  cont.querySelectorAll("table.ordenable").forEach(t=>{
    const previo=memoria.orden[claveOrden(t)];
    if (!previo || t.querySelector("th.asc,th.desc")) return;
    const c=[...t.querySelectorAll("th")].find(x=>x.textContent===previo.texto);
    if(c){ c.click(); if(previo.desc) c.click(); }
  });
}
document.addEventListener("click",e=>{
  const c=e.target.closest("table.ordenable th[data-col]");
  if(!c) return;
  const k=claveOrden(c.closest("table"));
  if(k) memoria.orden[k]={texto:c.textContent,desc:c.classList.contains("desc")};
});
