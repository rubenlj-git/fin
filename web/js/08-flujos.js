// Acciones de cartera, alternativas y simulación. No modifican la cartera importada.
function vistaRapida(i){
  const f=porIsin[i], r=filaDe(i)||f;
  panelInv(nombreDe(i),sinInv(esc([i,f.yahoo,f.categoria,f.categoria_detalle,f.gestora].filter(Boolean).join(" · ")))+
    `<div class="inv-datos">${[["VL · "+fecha(f.fecha_vl),num(f.ultimo_vl,4)],["Nota",fmtNota(r.nota,r)],
      ["Retorno 1 año",pct(f.ret_year_1,2)],["Volatilidad 1 año",pct(f.vol_year_1,2)],["Desde máximos",pct(f.current_drawdown)],["Riesgo",esc(f.categoria_riesgo||"—")],
      ...(f.gestora?[["Gastos corrientes",costeAnual(f.gastos_corrientes)],["Comisión de gestión",costeAnual(f.comision_gestion)]]:[])]
      .map(([k,v])=>`<div>${k}<b>${v}</b></div>`).join("")}</div>
    <div class="inv-grid">${botonInv("ficha","Abrir ficha",i,"primario")+botonInv("cmp",esDestacado(i)?"✓ Quitar de comparar":"+ Comparar",i)+
      botonInv("alternativas","Ver alternativas",i)+botonInv("lista","Añadir a lista",i)+
      botonInv("evolucion","Evolución",i)+botonInv("sim-uno","Simular",i)+
      botonInv("copiar","Copiar código",i)+botonInv("enlace","Copiar enlace",i)+
      (MI?botonInv("movimientos","Ver movimientos",i):"")+estrella(i)}</div>`,"rapida");
}
function pintarAlternativas(i){
  const cont=el("alternativas"), f=porIsin[i];
  const otras=FONDOS.filter(g=>g.isin!==i && g.categoria===f.categoria && disponiblesInv.has(g.isin));
  if(!otras.length){cont.innerHTML=sinInv("Sin otros activos en esta categoría.");return;}
  const gastos=g=>aNumero(g.gastos_corrientes);
  const met=[
    ["Retorno anual · 5 años",g=>g.ret_year_5,1],
    ["Volatilidad · 5 años",g=>vale(g.ret_year_5)?g.vol_year_5:null,-1],
    ["Caída máxima · 5 años",g=>filaDe(g.isin)?.mdd5,1],
    ["Sharpe · 5 años",g=>filaDe(g.isin)?.sh5,1],
    ["Correlación · 5 años",g=>correlacion([i,g.isin],60)[0][1],1],
    ["Gastos corrientes",g=>g.gastos_corrientes==null?null:gastos(g),-1]];
  const hayGastos=otras.some(g=>g.gastos_corrientes!=null);
  cont.innerHTML=`<h3>Fondos similares</h3><div class="inv-acciones"><select id="inv-criterio" aria-label="Ordenar alternativas">
    ${met.map(([t],j)=>`<option value="${j}" ${j===5&&!hayGastos?"disabled":""}>${t}</option>`).join("")}</select></div>
    <div id="inv-alternativas"></div>`+
    sinInv("Misma categoría. Se muestran hasta cinco alternativas con dato. Las correlaciones usan meses coincidentes y pueden cubrir menos de cinco años."+
      (hayGastos?"":" El catálogo no aporta gastos comparables."));
  const actualizar=()=>{
    const j=+el("inv-criterio").value,[,medir,dir]=met[j];
    const valor=x=>j===4||j===3?num(x,2):j===5?costeAnual(x):pct(x,2);
    const top=otras.map(g=>({id:g.isin,v:medir(g)})).filter(o=>vale(o.v)).sort((a,b)=>dir*(b.v-a.v)).slice(0,5);
    el("inv-alternativas").innerHTML=(j===4?"":sinInv("Este fondo · "+valor(medir(f))))+
      (top.map(o=>lineaInv(o.id,`<b>${valor(o.v)}</b>${miniInv("pareja","⇄",o.id,"Comparar con "+nombreDe(o.id))}`)).join("")||sinInv("Sin histórico suficiente para este criterio."));
  };
  el("inv-criterio").onchange=actualizar; actualizar();
}
function operacionesDe(i){
  return (MI?.historia?.operaciones||[]).filter(o=>o.isin===i&&!o.ignorada).slice().sort((a,b)=>a.fecha.localeCompare(b.fecha));
}
function verMovimientos(i){
  const ops=operacionesDe(i);
  panelInv("Movimientos",lineaInv(i)+(!ops.length?sinInv("No hay movimientos registrados para este activo. Para verlos importa el CSV de operaciones."):
    (oculta?sinInv("Abre el candado de la cabecera para ver importes y participaciones."):"")+
    ops.reverse().map(o=>`<div class="inv-linea"><div>${esc(NOMBRE_TIPO[o.tipo])}<small>${fecha(o.fecha)}${oculta?"":" · "+num(o.q,4)+" participaciones"}</small></div>${oculta?"":eur(o.importeEf,2)}</div>`).join("")));
}
function evolucionInv(i){
  const ops=operacionesDe(i), f=[], v=[];
  let q=0,j=0;
  FECHAS.forEach((dia,k)=>{
    while(j<ops.length && ops[j].fecha<=dia){
      const o=ops[j++]; q+=["venta","traspaso_salida"].includes(o.tipo)?-o.q:o.q;
    }
    const vl=SERIES[i][k];
    if((!ops.length || j) && vale(vl)){ f.push(dia);v.push(ops.length?Math.max(0,q)*vl:vl); }
  });
  const ocultar=ops.length && oculta;
  panelInv("Evolución",lineaInv(i)+sinInv(ops.length?"Valor de las participaciones mantenidas cada día, incluidas las entradas y salidas.":
    "Sin operaciones importadas se muestra la evolución del precio del activo.")+
    (ocultar?sinInv("Desbloquea el candado de la cabecera para ver importes."):grafDiv("inv-evol",290)));
  if(!ocultar){
    const l=BASE_LAYOUT();
    pintar("inv-evol",[{x:f,y:v,type:"scatter",mode:"lines",name:ops.length?"Posición (€)":"Precio",line:{color:varCSS("--teal")}}],l);
  }
}
function resumenInteractivo(){
  const hoy=D.ultimos.fondos.filter(r=>r.fecha===ULTIMA && r.isin!=="EUR" && vale(r.var));
  const balance=hoy.reduce((s,r)=>s+r.var_eur,0);
  const orden=hoy.slice().sort((a,b)=>b.var-a.var);
  const peor=orden.at(-1), mejor=orden[0], pendientes=D.situacion.posiciones.filter(r=>r.isin!=="EUR").length-hoy.length;
  const dato=(k,txt,v,id="")=>botonInv(k,`<span>${txt}</span><b>${v}</b>`,id);
  return `<h2 id="inv-hoy">Tu día · ${fecha(ULTIMA)}</h2>
    <div class="inv-hoy">
    ${dato("detalle-dia","Variación estimada",hoy.length?sinCifra(eur(balance,2)):"—","hoy")}
    ${dato("detalle-dia","Actualizados",hoy.length,"hoy")}
    ${dato("detalle-dia","Pendientes",pendientes,"pendientes")}
    ${mejor?.var>0?dato("ficha","Mayor subida",pct(mejor.var,2),mejor.isin):""}
    ${peor?.var<0?dato("ficha","Mayor caída",pct(peor.var,2),peor.isin):""}
    ${dato("avisos","Alertas","Consultar")}
    ${dato("anual","Año en curso · modelo",pct(D.situacion.resumen.ytd,2))}
    ${dato("sim-real","Cartera actual","Simular")}
    </div>${sinInv("Variación de las posiciones actuales con precio al corte frente al último valor anterior. Excluye efectivo y activos pendientes. El rendimiento anual usa los pesos actuales.")}`;
}
function detalleDia(tipo){
  const hoy=tipo==="hoy", filas=D.situacion.posiciones.filter(p=>p.isin!=="EUR").map(p=>
    D.ultimos.fondos.find(x=>x.isin===p.isin)||{isin:p.isin}).filter(r=>(r.fecha===ULTIMA && vale(r.var))===hoy);
  panelInv(hoy?"Contribuciones al corte":"Sin actualización al corte",sinInv(fecha(ULTIMA)+" · "+filas.length+" activos")+
    filas.map(r=>lineaInv(r.isin,hoy?sinCifra(eur(r.var_eur,2)):fecha(r.fecha||porIsin[r.isin].fecha_vl))).join(""));
}
function alinearSimulacion(s,n){
  const desde=s.f[0]>n.f[0]?s.f[0]:n.f[0], hasta=s.f.at(-1)<n.f.at(-1)?s.f.at(-1):n.f.at(-1);
  function tramo(x){
    const j=x.f.findIndex(d=>d>=desde), fin=x.f.findLastIndex(d=>d<=hasta);
    if(j<0||fin<=j||!x.v[j]) return {f:[],v:[]};
    return {f:x.f.slice(j,fin+1),v:x.v.slice(j,fin+1).map(y=>y/x.v[j]*100)};
  }
  const a=tramo(s), b=tramo(n);
  if(!a.f.length || !b.f.length) return null;
  Object.assign(s,a);return b;
}
const pesosIguales=ids=>idsValidos(ids).map((isin,_,todos)=>({isin,w:100/todos.length}));
function botonesSim(){
  return (MI?botonInv("sim-real","Mi cartera"):"")+botonInv("sim-cmp","Comparativa")+
    botonInv("sim-modelos","Duplicar modelo")+botonInv("sim-fijar","Fijar original")+botonInv("sim-volver","Restaurar original");
}
function irSim(){
  salirPanel();cerrarFicha();abrir("backtest");
  const d=el("ca-sim");d.open=true;iniciarSimulador();
  d.scrollIntoView({block:"start"});
}
function aplicarSim(items,base=true){
  if(!items.length) return avisoInv("Elige primero los activos.");
  if(items.some(x=>!Object.hasOwn(SERIES,x.isin)||!vale(x.w)||x.w<0)) return avisoInv("Hay activos sin serie o pesos no válidos.");
  if(base && simCartera.length && !confirm("¿Sustituir la simulación guardada por esta copia? Tu cartera real se conserva.")) return;
  simCartera=items.map(x=>({...x}));
  if(base) simBase=items.map(x=>({...x}));
  guardarSim();
  if(el("sim-wrap")){
    purgarGraf("g-sim");
    delete el("sim-wrap").dataset.listo;
  }
  irSim();
}
function simularReal(){
  if(!MI) return avisoInv("Primero carga una cartera.");
  const p=D.situacion.posiciones.filter(f=>f["Posición"]>0), total=p.reduce((s,f)=>s+f["Posición"],0);
  aplicarSim(p.map(f=>({isin:f.isin,w:100*f["Posición"]/total})));
}
function sustituirInv(j){
  panelInv("Sustituir activo",sinInv(esc(nombreDe(simCartera[j].isin))+" · se conserva el peso.")+
    '<input class="inv-texto" id="inv-reemplazo" type="search" placeholder="Nombre o código" aria-label="Buscar sustituto"><div id="inv-posibles"></div>');
  const caja=el("inv-reemplazo");
  caja.oninput=()=>{
    const opciones=buscarCoincidencias(caja.value).filter(f=>!simCartera.some(x=>x.isin===f.isin)).slice(0,12);
    el("inv-posibles").innerHTML=opciones.map(f=>lineaInv(f.isin,botonInv("cambio","Usar",f.isin))).join("")||sinInv("Sin coincidencias.");
  };
  el("inv-posibles").onclick=e=>{
    const b=e.target.closest("[data-inv=cambio]"); if(!b)return;
    if(!simBase.length) simBase=simCartera.map(x=>({...x}));
    const copia=simCartera.map(x=>({...x})); copia[j].isin=b.dataset.valor; aplicarSim(copia,false);
  };
  caja.focus(); caja.oninput();
}
