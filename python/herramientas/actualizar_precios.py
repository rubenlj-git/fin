"""Descarga los precios del catálogo y actualiza datos/NAV.json.

    python python/herramientas/actualizar_precios.py            descarga y escribe
    python python/herramientas/actualizar_precios.py --forzar   escribe aunque falten muchas series

De dónde sale cada activo lo dice config/fondos.csv:

  · columna `links`: la URL de su ficha en Finect (fondos de inversión). Hace
    falta FINECT_API_KEY y FINECT_COOKIE en el entorno; la cookie (_fi_s) es de
    sesión y caduca, y entonces hay que renovarla.
  · columna `yahoo`: su ticker en Yahoo Finance (acciones, ETF, cripto, oro…:
    AAPL, IWDA.AS, BTC-EUR). Se pasa a euros aquí mismo, así que en fondos.csv
    su `moneda` se deja vacía.

  · columna fuente_eur: histórico en euros de FT o QueFondos por clase exacta.
Sin proveedor se conserva el histórico anterior.

Nunca se pisa un NAV bueno con uno peor: una serie que hoy no se baja conserva
la anterior, y si fallan demasiadas a la vez (Finect caído, cookie caducada)
no se escribe nada.

Basado en Retrieve_fondos.py (la copia original está en _original/).
"""

import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests

RAIZ = Path(__file__).resolve().parents[2]      # la carpeta del proyecto
sys.path.insert(0, str(RAIZ / "python" / "src"))
from lectura import leer_csv  # noqa: E402
from fuentes_eur import FINECO, FT, descargar_eur  # noqa: E402

CATALOGO = RAIZ / "config" / "fondos.csv"
SALIDA = RAIZ / "datos" / "NAV.json"
CACHE_CODES = RAIZ / "datos" / "codes.json"
INICIO = "2015-01-01"
HILOS = 8

# Por encima de esta fracción de series caídas ya no es "un fondo con un mal
# día": es Finect caído, la cookie caducada o el catálogo mal leído. Ahí se
# para y se conserva el NAV anterior entero.
UMBRAL_CAIDA = 0.25

HEADERS = {
    "accept": "application/json",
    "key": os.environ.get("FINECT_API_KEY", ""),
    "referer": "https://www.finect.com/",
    "origin": "https://www.finect.com",
    "user-agent": "Mozilla/5.0",
}
HEADERS_HTML = {"User-Agent": "Mozilla/5.0", "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"}
RE_CODE = re.compile(r'id="rentabilidad-([a-z0-9]+)"', re.IGNORECASE)

_local = threading.local()


def sesion() -> requests.Session:
    """Una sesión por hilo, para reaprovechar conexiones."""
    if not hasattr(_local, "s"):
        _local.s = requests.Session()
    return _local.s


def leer_catalogo():
    """Los activos de Finect (filas con URL en `links`) y el mapa isin -> ticker de Yahoo."""
    cat = leer_csv(CATALOGO, obligatorias=["isin", "nombre_fondo"],
                   alias={"nombre_fondo": ["nombre", "fondo", "nombre del fondo"], "links": ["link", "url", "finect"],
                          "yahoo": ["ticker", "ticker_yahoo"]})
    links = cat["links"].fillna("").astype(str).str.strip() if "links" in cat else pd.Series("", index=cat.index)
    es_url = links.str.startswith("http")
    # Filtrando también `links`: asignar una serie entera a una tabla vacía le
    # copia el índice y salían tantas filas vacías como tuviera el catálogo.
    finect = cat[es_url].copy()
    finect["links"] = links[es_url]
    yahoo = {}
    if "yahoo" in cat:
        y = cat[cat["yahoo"].notna() & cat["yahoo"].astype(str).str.strip().ne("")]
        yahoo = dict(zip(y["isin"], y["yahoo"].astype(str).str.strip()))
    return cat, finect, yahoo


# ---------------------------------------------------------------- Finect

def isin_from_finect_url(url: str) -> str:
    return url.rstrip("/").split("/")[-1].split("-")[0]


def get_rentabilidad_code(url: str, timeout: int = 30) -> str | None:
    """Saca el id 'rentabilidad-xxxxxxxx' de la página del fondo."""
    html = sesion().get(url, headers=HEADERS_HTML, timeout=timeout).text
    m = RE_CODE.search(html)
    return m.group(1) if m else None


def descargar_finect(code: str, cookies: dict, timeout: int = 30) -> pd.DataFrame:
    """Serie de valores liquidativos, indexada por fecha."""
    url = f"https://api.finect.com/v4/products/collectives/funds/{code}/timeseries"
    r = sesion().get(url, params={"start": INICIO}, headers=HEADERS, cookies=cookies, timeout=timeout)
    if r.status_code in (401, 403):
        raise RuntimeError(f"HTTP {r.status_code}: credenciales rechazadas. "
                           "La cookie _fi_s es de sesión y caduca; renueva FINECT_COOKIE.")
    r.raise_for_status()
    data = r.json()
    if not data.get("data"):
        raise RuntimeError("la respuesta de Finect no trae 'data'")
    df = pd.DataFrame(data["data"])
    df["date"] = pd.to_datetime(df["datetime"])
    return df.drop(columns="datetime").set_index("date")


def sin_zona_horaria(index):
    return index.tz_localize(None) if getattr(index, "tz", None) is not None else index


def bajar_finect(finect: pd.DataFrame):
    """Descarga en paralelo. Devuelve (series, errores, avisos)."""
    cookies = {"_fi_s": os.environ["FINECT_COOKIE"]}
    codes = json.loads(CACHE_CODES.read_text(encoding="utf-8")) if CACHE_CODES.exists() else {}
    print(f"{len(finect)} fondos de Finect · {len(codes)} códigos en caché · {HILOS} hilos")

    series, errores, avisos, nuevos = {}, [], [], {}
    lock = threading.Lock()

    def procesar(fila):
        url, isin_cat, nombre = fila["links"], fila["isin"], fila["nombre_fondo"]
        isin = isin_from_finect_url(url)
        if isin != isin_cat:
            with lock:
                avisos.append(f"{nombre}: el catálogo dice {isin_cat} y la URL dice {isin}")
        cacheado = codes.get(isin)
        intentos = [cacheado, None] if cacheado else [None]   # un código cacheado puede quedar obsoleto
        error = None
        for code in intentos:
            try:
                code = code or get_rentabilidad_code(url)
                if code is None:
                    raise RuntimeError("no aparece el id 'rentabilidad-...' en la página")
                df = descargar_finect(code, cookies)
                df.columns = [isin]
                with lock:
                    series[isin] = df
                    if code != cacheado:
                        nuevos[isin] = code
                return
            except Exception as e:
                error = e
        with lock:
            errores.append((isin_cat, nombre, error))

    with ThreadPoolExecutor(max_workers=HILOS) as ex:
        list(ex.map(procesar, (f for _, f in finect.iterrows())))

    if nuevos:
        codes.update(nuevos)
        CACHE_CODES.write_text(json.dumps(dict(sorted(codes.items())), indent=1), encoding="utf-8")
        print(f"{CACHE_CODES.name} actualizado ({len(codes)} códigos, {len(nuevos)} nuevos)")
    return series, errores, avisos


# ---------------------------------------------------------------- Yahoo

def divisas_de(tickers) -> dict:
    """La divisa de cada ticker según Yahoo. No se deduce del sufijo: EGLN.L
    cotiza en euros y CKN.L en peniques, los dos en Londres."""
    import yfinance as yf

    def una(t):
        try:
            return t, yf.Ticker(t).fast_info.get("currency")
        except Exception:
            return t, None

    with ThreadPoolExecutor(max_workers=HILOS) as ex:
        return dict(ex.map(una, list(tickers)))


def a_euros(px: pd.DataFrame, divisas: dict) -> pd.DataFrame:
    """Pasa a euros lo que no cotiza en euros. Ojo con 'GBp': son peniques."""
    import yfinance as yf

    fuera = {t: d for t, d in divisas.items() if d and d.upper() != "EUR" and t in px.columns}
    if not fuera:
        return px
    monedas = sorted({d.upper() for d in fuera.values()})
    pares = yf.download([f"EUR{m}=X" for m in monedas], start=INICIO, progress=False, auto_adjust=False)["Close"]
    if isinstance(pares, pd.Series):
        pares = pares.to_frame(f"EUR{monedas[0]}=X")
    pares.index = sin_zona_horaria(pares.index)
    pares = pares.reindex(px.index).ffill().bfill()       # festivos de cada mercado y el arranque
    for t, d in sorted(fuera.items()):
        par = f"EUR{d.upper()}=X"
        if par not in pares.columns or pares[par].isna().all():
            print(f"AVISO · sin tipo de cambio para {d} ({t}): se queda sin convertir")
            continue
        px[t] = px[t] / (100 if d == "GBp" else 1) / pares[par]
    print(f"Pasados a euros: {', '.join(f'{t} ({d})' for t, d in sorted(fuera.items()))}")
    return px


def bajar_yahoo(yahoo: dict) -> pd.DataFrame:
    """Cierres de Yahoo, EN EUROS, con las columnas renombradas a su identificador."""
    import yfinance as yf

    print(f"{len(yahoo)} activos de Yahoo")
    px = yf.download(list(yahoo.values()), start=INICIO, progress=False, auto_adjust=False)["Close"]
    if isinstance(px, pd.Series):
        px = px.to_frame(list(yahoo.values())[0])
    px.index = sin_zona_horaria(px.index)
    vacias = [c for c in px.columns if px[c].notna().sum() == 0]
    if vacias:
        print(f"Yahoo no devolvió datos de: {', '.join(map(str, vacias))}")
        px = px.drop(columns=vacias)
    px = a_euros(px, divisas_de(px.columns))
    # Renombrar por ticker, no por posición: yfinance reordena las columnas.
    return px.rename(columns={ticker: isin for isin, ticker in yahoo.items()})


# ---------------------------------------------------------------- escribir

def fusionar_con_anterior(nuevo: pd.DataFrame, esperadas: set):
    """Junta lo descargado hoy con NAV.json. Del anterior se conserva todo lo
    que hoy no se ha bajado. Devuelve (df, rescatadas, bloqueo); bloqueo es None
    si se puede escribir. Sólo cuentan como "caídas" las series que se
    esperaba descargar: las que están en NAV.json sin estar en el catálogo se
    conservan sin más."""
    if not SALIDA.exists():
        return nuevo, [], None
    try:
        viejo = pd.read_json(SALIDA, orient="records")
    except ValueError as e:
        return nuevo, [], f"el NAV anterior no se puede leer ({e})"
    if "date" not in viejo.columns:
        return nuevo, [], None
    viejo = viejo.drop(columns="_updated", errors="ignore").set_index("date")
    viejo.index = pd.to_datetime(viejo.index)

    caidas = sorted(c for c in esperadas if c in viejo.columns and c not in nuevo.columns)
    previas = [c for c in esperadas if c in viejo.columns]
    if previas and len(caidas) > UMBRAL_CAIDA * len(previas):
        return nuevo, caidas, (f"no se han podido bajar {len(caidas)} de {len(previas)} series del catálogo "
                               f"({len(caidas) / len(previas):.0%}), demasiadas para ser casualidad")

    # Conservar también los VL diarios acumulados que el proveedor de
    # cierres mensuales ya no muestra y los tramos de FT fuera de ventana.
    for isin in {FINECO, *FT} & set(viejo) & set(nuevo):
        nuevo = nuevo.reindex(nuevo.index.union(viejo.index))
        nuevo[isin] = nuevo[isin].combine_first(viejo[isin])
    conservar = [c for c in viejo.columns if c not in nuevo.columns]
    fechas = nuevo.index.union(viejo.index)
    df = nuevo.reindex(fechas).join(viejo[conservar].reindex(fechas)).sort_index()
    if len(df) < len(viejo):
        return nuevo, caidas, f"la descarga trae {len(df)} fechas y el NAV anterior tenía {len(viejo)}"
    return df, caidas, None


def main():
    forzar = "--forzar" in sys.argv
    t0 = time.perf_counter()
    cat, finect, yahoo = leer_catalogo()
    fuentes = dict(zip(cat["isin"],cat["fuente_eur"].fillna(""))) if "fuente_eur" in cat else {}
    extra = {i for i, fuente in fuentes.items() if fuente}
    permitidas = {**dict.fromkeys(FT, "FT"), FINECO: "QueFondos"}
    if any(fuentes[i] != permitidas.get(i) for i in extra) or extra & (set(finect["isin"]) | set(yahoo)):
        sys.exit("Fuente en EUR desconocida o duplicada. Comprueba config/fondos.csv.")
    sin_fuente = len(cat) - len(set(finect["isin"]) | set(yahoo) | extra)
    print(f"Catálogo: {len(cat)} activos · {len(finect)} con Finect · {len(yahoo)} con Yahoo · "
          f"{len(extra)} con otras fuentes EUR · {max(sin_fuente, 0)} sin fuente\n")
    if finect.empty and not yahoo and not extra:
        sys.exit("Ningún activo de config/fondos.csv tiene columna `links` (Finect) ni `yahoo`: no hay nada que descargar.")

    partes, errores, avisos = [], [], []
    if not finect.empty:
        faltan = [v for v in ("FINECT_API_KEY", "FINECT_COOKIE") if not os.environ.get(v)]
        if faltan:
            sys.exit(f"Faltan variables de entorno para Finect: {', '.join(faltan)}. No se escribe nada.")
        series, errores, avisos = bajar_finect(finect)
        if series:
            p = pd.concat(series.values(), axis=1)
            p.index = sin_zona_horaria(p.index)
            partes.append(p)
    if yahoo:
        try:
            partes.append(bajar_yahoo(yahoo))
        except Exception as e:
            errores.append(("(Yahoo)", ", ".join(yahoo.values()), e))

    for isin in sorted(extra):
        try:
            partes.append(descargar_eur(isin))
        except Exception as e:
            errores.append((isin, "Fuente EUR", e))
    if not partes:
        sys.exit("\nNo se ha descargado nada. No se escribe nada.")

    nuevo = pd.concat(partes, axis=1).sort_index()
    nuevo = nuevo.groupby(nuevo.index.normalize()).last()           # una fila por día
    nuevo.index.name = "date"
    esperadas = set(finect["isin"].map(str)) | set(yahoo) | extra
    for isin in sorted(set(yahoo) - set(nuevo)):
        errores.append((isin, yahoo[isin], "Yahoo no devolvió cotizaciones"))
    df, caidas, bloqueo = fusionar_con_anterior(nuevo, esperadas)

    print("-" * 66)
    print(f"Descargadas hoy : {nuevo.shape[1]} de {len(esperadas)}")
    print(f"Fechas          : {len(df)}  ({df.index.min().date()} -> {df.index.max().date()})")
    print(f"Tiempo          : {time.perf_counter() - t0:.0f} s")
    if avisos:
        print(f"\n{len(avisos)} ISIN no coinciden entre el catálogo y la URL de Finect (se guarda el de la URL):")
        for a in avisos:
            print("  -", a)
    if errores:
        print(f"\n{len(errores)} descargas han fallado:")
        for isin, nombre, e in errores:
            print(f"  - {isin}  {nombre}: {e}")
    if caidas:
        print(f"\n{len(caidas)} series del catálogo no se han bajado hoy y conservan las anteriores: "
              f"{', '.join(caidas[:10])}" + (" …" if len(caidas) > 10 else ""))

    if bloqueo and not forzar:
        sys.exit(f"\nNO se escribe {SALIDA.name}: {bloqueo}.\nSe conserva el anterior. Usa --forzar si es intencionado.")

    df = df.reset_index()
    df["date"] = pd.to_datetime(df["date"])
    df["EUR"] = 1
    if precios_iguales(df):
        # Sin un precio nuevo no se toca el fichero: así el workflow no hace un
        # commit (ni publica) sólo porque ha cambiado la hora de la descarga.
        print(f"\nSin precios nuevos: {SALIDA.relative_to(RAIZ)} se queda como estaba.")
    else:
        df["_updated"] = datetime.now(timezone.utc).isoformat()
        df.to_json(SALIDA, orient="records")
        print(f"\n{SALIDA.relative_to(RAIZ)} escrito · {df.shape[1] - 2} series · {len(df)} fechas.")
    # Que el workflow se entere si algo ha fallado, aunque se haya escrito lo demás.
    if errores:
        sys.exit(2)


def precios_iguales(df: pd.DataFrame) -> bool:
    """¿Tiene df exactamente los mismos precios que el NAV.json actual?
    Se comparan tal como quedarían escritos, sin la hora de actualización."""
    if not SALIDA.exists():
        return False
    try:
        antes = pd.read_json(SALIDA, orient="records").drop(columns="_updated", errors="ignore")
    except ValueError:
        return False
    ahora = df.drop(columns="_updated", errors="ignore")
    if sorted(antes.columns) != sorted(ahora.columns) or len(antes) != len(ahora):
        return False
    cols = sorted(ahora.columns)
    return antes[cols].to_json(orient="records") == ahora[cols].to_json(orient="records")


if __name__ == "__main__":
    main()
