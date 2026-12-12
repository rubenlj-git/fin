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
   coste (por FIFO), y además la historia real: lo aportado, lo que valía la cartera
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

/* Quita `q` participaciones de una lista de lotes por orden de compra (FIFO:
   las más antiguas primero) y devuelve los trozos que han salido, cada uno con
   su coste y su fecha de compra. */
function consumirFIFO(lotes, q){
  const piezas = [];
  while (q > 1e-9 && lotes.length){
    const l = lotes[0];
    if (l.q <= q * (1 + 1e-9)){
      piezas.push({q:l.q, coste:l.coste, fecha:l.fecha});
      q -= l.q; lotes.shift();
    } else {
      const k = q / l.q;
      piezas.push({q, coste:l.coste * k, fecha:l.fecha});
      l.coste -= l.coste * k; l.q -= q; q = 0;
    }
  }
  return piezas;
}

/* Las posiciones de hoy a partir de las operaciones. Cada compra es un lote
   con su fecha y su coste, y las ventas gastan primero los lotes más antiguos
   (FIFO), que es lo que aplica Hacienda a fondos, ETF y acciones. Una venta deja
   ganancia realizada (importe − coste de los lotes vendidos); un traspaso no: sus
   lotes pasan al fondo de destino con su coste y su antigüedad, como en los
   traspasos entre fondos en España. Marca en cada operación lo que de verdad
   cuenta (q, importeEf) para que la historia diga lo mismo que las posiciones. */
function posicionesDeOps(ops){
  const P = new Map(), avisos = [];
  let realizadas = 0;
  let transito = [];                      // lotes en camino entre la salida y la entrada de un traspaso
  const tot = (lotes, k) => lotes.reduce((a, l) => a + l[k], 0);
  ops.forEach(o => {
    if (!P.has(o.isin)) P.set(o.isin, {lotes:[], nombre:o.nombre});
    const p = P.get(o.isin);
    if (o.nombre && !p.nombre) p.nombre = o.nombre;
    o.ignorada = false; o.q = o.participaciones; o.importeEf = o.importe; o.resultado = null;
    if (o.tipo === "compra" || o.tipo === "traspaso_entrada"){
      const enCamino = o.tipo === "traspaso_entrada" ? tot(transito, "importe") : 0;
      if (enCamino > 0){
        // Se reparte lo que entra entre los trozos que venían de camino, conservando la fecha de cada uno.
        const k = Math.min(1, o.importe / enCamino);
        const tomados = transito.map(t => ({fecha:t.fecha, coste:t.coste * k, importe:t.importe * k}));
        transito = transito.map(t => ({fecha:t.fecha, coste:t.coste * (1 - k), importe:t.importe * (1 - k)}))
                           .filter(t => t.importe > 1e-9);
        const suma = tot(tomados, "importe");
        tomados.forEach(t => p.lotes.push({q:o.participaciones * t.importe / suma, coste:t.coste, fecha:t.fecha}));
      } else p.lotes.push({q:o.participaciones, coste:o.importe, fecha:o.fecha});
      return;
    }
    const tenidas = tot(p.lotes, "q");
    if (tenidas <= 1e-9){
      avisos.push(`${fecha(o.fecha)} · ${esc(nombreDe(o.isin))}: ${NOMBRE_TIPO[o.tipo].toLowerCase()} de algo que no se tenía; se ignora.`);
      o.ignorada = true; return;
    }
    if (o.participaciones > tenidas * (1 + 1e-6)){
      avisos.push(`${fecha(o.fecha)} · ${esc(nombreDe(o.isin))}: salen más participaciones de las que había (${num(o.participaciones, 4)} de ${num(tenidas, 4)}); se cuenta como todo lo que había.`);
      o.importeEf = o.importe * tenidas / o.participaciones;
      o.q = tenidas;
    }
    const piezas = consumirFIFO(p.lotes, o.q);
    const coste = tot(piezas, "coste");
    if (o.tipo === "venta"){ o.resultado = o.importeEf - coste; realizadas += o.resultado; }
    else piezas.forEach(z => transito.push({fecha:z.fecha, coste:z.coste, importe:o.importeEf * z.q / o.q}));
    if (tot(p.lotes, "q") < 1e-9) p.lotes = [];
  });
  const filas = [...P.entries()].map(([isin, p]) => ({isin, p, q:tot(p.lotes, "q")})).filter(x => x.q > 1e-6)
    .map(({isin, p, q}) => ({isin, participaciones:q, coste_medio:tot(p.lotes, "coste") / q, nombre:p.nombre,
                             desde:p.lotes[0].fecha}));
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
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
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
  const candado = el("candado");              // sin cartera no hay nada que ocultar
  if (candado) candado.hidden = !MI;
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

