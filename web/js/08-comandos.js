// Comandos compartidos por las tablas, las fichas y los diálogos.
function mostrarGuia(){
  const glosario=[
    ["Gastos corrientes y comisión de gestión","Los gastos corrientes recogen costes anuales de la clase y suelen incluir la gestión. La comisión declarada puede ser un máximo. Evita sumar ambas cifras o volver a descontarlas del valor liquidativo. Un guion indica que falta el dato."],
    ["Valor liquidativo (VL)","Precio de una participación en la fecha publicada. El último dato puede ser anterior a la fecha de la web."],
    ["Variación y peso","La variación compara dos valores. El peso es la parte del patrimonio que corresponde al activo."],
    ["YTD, 1A, 3A y 5A","YTD mide desde el cierre del año anterior. A significa años y M, meses. Por encima de un año se muestra el retorno anualizado."],
    ["Volatilidad y riesgo","La volatilidad resume la dispersión de los retornos, anualizada. El tramo de riesgo de Análisis usa criterios internos."],
    ["Sharpe y Sortino","El primero relaciona rendimiento y volatilidad. El segundo considera el riesgo de las variaciones negativas."],
    ["Caída, máximo descenso y recuperación","La caída actual mide la distancia al máximo anterior. Max DD es la peor caída desde un máximo en el período. La recuperación mide el tiempo hasta volver a él."],
    ["Rentabilidad sobre caída","Relaciona el retorno anual con la magnitud de la peor caída. Un valor alto puede depender de una historia corta."],
    ["Nota y consistencia","Puntuación relativa a los fondos de su categoría. El asterisco indica historial corto y la c señala una nota compartida entre clases."],
    ["Mediana, pp y frecuencia de éxito","La mediana divide el grupo por la mitad. Los puntos porcentuales expresan la diferencia de dos porcentajes. Bate a la categoría mide la frecuencia con que el fondo supera la referencia."],
    ["Correlación","De −1 a 1. Describe cómo se mueven dos series. Cerca de 1 se mueven de forma parecida, aunque sus carteras pueden diferir."],
    ["Z y señales","El valor Z expresa la distancia a la media en desviaciones típicas. Las señales resumen el comportamiento pasado."],
    ["TIR y rentabilidad temporal","La TIR tiene en cuenta las fechas e importes de los flujos. La rentabilidad temporal enlaza períodos descontando aportaciones y retiradas."],
    ["Coste y FIFO","El coste pendiente corresponde a los lotes aún abiertos. FIFO consume primero los lotes más antiguos. Los resultados son estimaciones."],
    ["Base 100 y simulación","Todas las series empiezan en 100 en la ventana común. El simulador reequilibra a diario. El backtest de modelos puede estimar tramos anteriores a la primera cotización."]
  ];
  panelInv("Indicadores y atajos",sinInv("Pulsa / para buscar. Alt + M abre el menú, Alt + L las listas, Alt + C el comparador y Alt + S el simulador. En la ficha usa ← y → para cambiar de fondo y Escape para cerrar.")+
    '<input type="search" class="inv-texto" placeholder="Buscar indicador" aria-label="Buscar indicador" id="inv-glosario">'+
    glosario.map(([t,d])=>`<details class="inv-def"><summary>${esc(t)}</summary>${sinInv(esc(d))}</details>`).join(""));
  el("inv-glosario").oninput=e=>{
    const q=normal(e.target.value.trim());
    el("aux-cuerpo").querySelectorAll(".inv-def").forEach(d=>{d.hidden=!normal(d.textContent).includes(q);d.open=!!q&&!d.hidden;});
  };
}
function activarLista(n){
  salirPanel();cerrarFicha();vistaAn.panel="fondos";abrir("analisis");activarPanel("fondos");filtrarLista(n);scrollTo(0,0);
}
function pedirNombre(comparar){
  const grupos=comparar?espacio.comparaciones:espacio.listas;
  panelInv(comparar?"Guardar comparación":"Crear lista",
    `<form id="inv-nombre"><label class="inv-campo">Nombre<input maxlength="60" required autocomplete="off"></label>
    <button class="inv-btn primario" type="submit">Guardar</button></form>`);
  const form=el("inv-nombre"),campo=form.querySelector("input");
  campo.focus();
  form.onsubmit=e=>{
    e.preventDefault();
    const nombre=campo.value.trim();
    if(!nombre) return avisoInv("Escribe un nombre.");
    if(grupos.some(x=>normal(x.nombre)===normal(nombre))) return avisoInv("Ese nombre ya está en uso.");
    grupos.push({nombre,ids:comparar?[...destacados()]:[]});
    if(comparar){guardarEspacio();gestionarComparacion();}
    else {actualizarListas();mostrarListas(grupos.length-1);}
  };
}
function invocar(a,v,b){
  const n=Number(v);
  switch(a){
    case "menu":return menuInv();
    case "cerrar":return salirPanel();
    case "ir":return irInv(activa(),v);
    case "atras": salirPanel(); if(history.state?.investia)history.back();else scrollTo(0,0);return;
    case "guia":return mostrarGuia();
    case "densidad":
      espacio.compacto=!espacio.compacto;
      document.documentElement.classList.toggle("compacto",espacio.compacto);
      guardarEspacio();return menuInv();
    case "reset":return restablecerVista();
    case "ampliar":return ampliarGraf(v);
    case "rapida":return vistaRapida(v);
    case "copiar":return copiarInv(v);
    case "enlace":return copiarInv(enlaceInv(rutaIds("fondo",[v])));
    case "link-cat":return copiarInv(enlaceInv("#analisis/"+slugInv(estadoAn.universo)));
    case "link-cmp":return destacados().length?copiarInv(enlaceInv(rutaIds("comparar",destacados()))):avisoInv("Añade algún fondo.");
    case "anterior":return recorrerFicha(-1);
    case "siguiente":return recorrerFicha(1);
    case "ficha":return abrirFicha(v);
    case "alternativas":
      abrirFicha(v);el("alternativas")?.scrollIntoView({block:"start"});return;
    case "pareja":return verComparacion([fichaActual,v]);
    case "movimientos":return verMovimientos(v);
    case "evolucion":return evolucionInv(v);
    case "detalle-dia":return detalleDia(v);
    case "avisos":panelInv("Alertas de cartera","");return pintarAvisos(el("aux-cuerpo"));
    case "anual":
      salirPanel();el("sel-evol").querySelectorAll("button")[1].click();el("sel-evol").scrollIntoView();return;
    case "listas":return mostrarListas();
    case "lista":return editarLista([v]);
    case "fav":{
      const l=espacio.listas[0], tenia=l.ids.includes(v);
      l.ids=tenia?l.ids.filter(i=>i!==v):idsValidos([v,...l.ids]);
      actualizarListas();avisoInv(tenia?"Retirado de favoritos":"Añadido a favoritos");return;
    }
    case "nueva-lista":return pedirNombre(false);
    case "eliminar-lista":
      if(n>0 && confirm("¿Eliminar la lista "+espacio.listas[n].nombre+" de este dispositivo?")){
        espacio.listas.splice(n,1);listaAnalisis=listaNoticias=-1;actualizarListas();
        if(pintadas.has("analisis")) refrescarUniverso();
        mostrarListas();
      }return;
    case "guardar-listas":return guardarEnListas();
    case "sacar":case "sumar-lista":{
      const j=Number(el("inv-listas").value),l=espacio.listas[j];
      l.ids=a==="sacar"?l.ids.filter(i=>i!==v):idsValidos([...l.ids,v]);
      actualizarListas();return mostrarListas(j);
    }
    case "ver-lista":return activarLista(n);
    case "noticias-lista":salirPanel();listaNoticias=n;pintadas.delete("novedades");abrir("novedades");scrollTo(0,0);return;
    case "recientes":return panelInv("Últimos fondos consultados",espacio.recientes.length?
      botonInv("limpiar-historial","Borrar historial")+espacio.recientes.map(i=>lineaInv(i,accionesFila(i))).join(""):sinInv("Aquí aparecerán las últimas 30 fichas abiertas en este dispositivo."));
    case "limpiar-historial":
      if(confirm("¿Borrar las consultas recientes?")){espacio.recientes=[];guardarEspacio();salirPanel();}return;
    case "gestionar":return gestionarComparacion();
    case "comparativa":return verComparacion();
    case "cmp":
      if(!alternarDestacado(v)) return avisoInv("Ya hay diez destacados. Retira uno antes de añadir otro.");
      refrescarDestacados();
      document.querySelectorAll("[data-inv=cmp].inv-btn").forEach(x=>x.textContent=esDestacado(x.dataset.valor)?"✓ Quitar de comparar":"+ Comparar");
      if(el("auxiliar").open && el("auxiliar").dataset.tipo==="comparar") gestionarComparacion();
      return avisoInv(esDestacado(v)?"Añadido al comparador":"Retirado del comparador");
    case "guardar-cmp":return pedirNombre(true);
    case "cargar-cmp":return verComparacion(espacio.comparaciones[n].ids);
    case "borrar-cmp":
      if(confirm("¿Eliminar esta comparación?")){espacio.comparaciones.splice(n,1);guardarEspacio();gestionarComparacion();}return;
    case "vaciar-cmp":asignarComparacion([]);return gestionarComparacion();
    case "grupo":return marcarGrupo([...marcados]);
    case "grupo-lista":return marcarGrupo(espacio.listas[n].ids);
    case "grupo-cmp":return marcarGrupo(destacados());
    case "comparar-grupo":return verComparacion(temporal);
    case "favoritos-grupo":espacio.listas[0].ids=idsValidos([...favoritos(),...temporal]);actualizarListas();salirPanel();return avisoInv("Favoritos actualizados");
    case "lista-grupo":return editarLista(temporal);
    case "corr-grupo":return correlacionesGrupo();
    case "csv-grupo":return exportarInv(temporal);
    case "exportar":{
      const r=resultados[v]; if(!r)return avisoInv("Sin resultados para exportar.");
      const orden=[...el(v).querySelectorAll("table.ordenable tbody a.fondo")].map(x=>x.dataset.isin);
      return exportarInv(orden.length?orden:r.ids,r.cols);
    }
    case "todos":(resultados["t-fondos"]?.ids||[]).filter(i=>disponiblesInv.has(i)).forEach(i=>marcados.add(i));break;
    case "quitar-grupo":
      temporal=temporal.filter(i=>i!==v);marcados.delete(v);
      if(temporal.length)marcarGrupo(temporal);else salirPanel();
      break;
    case "desmarcar":marcados.clear();salirPanel();break;
    case "sim-abrir":return irSim();
    case "sim-cmp":return aplicarSim(pesosIguales(destacados()));
    case "sim-grupo":return aplicarSim(pesosIguales(temporal));
    case "sim-uno":return aplicarSim(pesosIguales([v]));
    case "sim-real":return simularReal();
    case "sim-modelos":return panelInv("Duplicar modelo",D.ejemplos.carteras.map((m,j)=>m.tipo==="actual"?"":`<div class="inv-linea">${botonInv("modelo",esc(m.nombre),j)}</div>`).join(""));
    case "modelo":return aplicarSim(D.ejemplos.carteras[n].posiciones.map(p=>({isin:p.isin,w:p.perc})).filter(p=>p.w>0));
    case "sim-fijar":if(!simCartera.some(x=>x.w>0))return avisoInv("Añade posiciones con peso.");simBase=simCartera.map(x=>({...x}));return aplicarSim(simCartera,false);
    case "sim-volver":return simBase.length?aplicarSim(simBase,false):avisoInv("Fija una cartera original antes de restaurar.");
    case "sustituir":return sustituirInv(n);
    default:return;
  }
  document.querySelectorAll("[data-marcar]").forEach(c=>c.checked=marcados.has(c.dataset.marcar));
  pintarMuelle();
}
document.addEventListener("change",e=>{
  const c=e.target;
  if(c.matches("[data-marcar]")){
    if(c.checked) marcados.add(c.dataset.marcar); else marcados.delete(c.dataset.marcar);
    pintarMuelle();
  }
});
document.addEventListener("click",e=>{
  const b=e.target.closest("button[data-inv]");
  if(b && !b.disabled) invocar(b.dataset.inv,b.dataset.valor,b);
});
document.addEventListener("keydown",e=>{
  if(e.target.closest("input,textarea,select,[contenteditable]")||e.ctrlKey||e.metaKey) return;
  if(el("ficha-velo").open && !el("auxiliar").open && !el("ampliacion").open && !e.altKey &&
    ["ArrowLeft","ArrowRight"].includes(e.key)){
    e.preventDefault();recorrerFicha(e.key==="ArrowLeft"?-1:1);return;
  }
  const a=({m:"menu",l:"listas",c:"gestionar",s:"sim-abrir"})[e.key.toLowerCase()];
  if(e.altKey && a && !document.querySelector("dialog[open]")){e.preventDefault();invocar(a);}
});
