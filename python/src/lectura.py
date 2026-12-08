"""Lectura tolerante de los ficheros de config/ y datos/.

Los CSV los rellena a mano cualquier persona, casi siempre desde Excel o una
hoja de cálculo. Aquí se aceptan las variantes habituales para que no haya que
pelearse con el formato:

  · separador ';' o ',' (se detecta solo);
  · coma o punto decimal: "1.234,56", "1234,56" y "1234.56" valen lo mismo;
  · cabeceras con mayúsculas, acentos o espacios de más ("Coste medio");
  · ISIN en minúsculas o con espacios.

Y cuando algo falta, el error dice qué fichero, qué columna y cómo arreglarlo.
"""

from __future__ import annotations

import csv
import re
import unicodedata
from pathlib import Path

import pandas as pd


class DatosNoDisponibles(RuntimeError):
    """Falta un fichero de entrada o no tiene el formato esperado."""


def _clave(texto: str) -> str:
    """'Coste medio ' -> 'coste_medio'. Para comparar cabeceras sin manías."""
    t = unicodedata.normalize("NFKD", str(texto)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", t.strip().lower()).strip("_")


def _separador(ruta: Path) -> str:
    muestra = ruta.read_text(encoding="utf-8-sig", errors="replace")[:4096]
    try:
        return csv.Sniffer().sniff(muestra, delimiters=";,\t").delimiter
    except csv.Error:
        return ";"


def a_numero(serie: pd.Series) -> pd.Series:
    """Números escritos a la española o a la inglesa, también con '€' o '%'."""
    if pd.api.types.is_numeric_dtype(serie):
        return serie.astype(float)

    def uno(v):
        if v is None or (isinstance(v, float) and pd.isna(v)):
            return float("nan")
        s = re.sub(r"[\s€%]", "", str(v))
        if not s:
            return float("nan")
        if "," in s and "." in s:            # 1.234,56 o 1,234.56: manda el último
            s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
        elif "," in s:
            s = s.replace(",", ".")
        try:
            return float(s)
        except ValueError:
            return float("nan")

    return serie.map(uno).astype(float)


def leer_csv(ruta: Path, obligatorias=(), alias=None, numericas=(), opcional=False, ayuda="") -> pd.DataFrame | None:
    """Lee un CSV de config/ o datos/ y comprueba sus columnas.

    obligatorias: columnas sin las que no se puede seguir.
    alias:        {nombre_canónico: [otras formas de escribirlo]}.
    numericas:    columnas que se pasan a número (coma o punto decimal).
    opcional:     si el fichero no existe, devuelve None en vez de fallar.
    """
    ruta = Path(ruta)
    if not ruta.exists():
        if opcional:
            return None
        raise DatosNoDisponibles(f"No se encuentra {ruta.name} en {ruta.parent}. {ayuda}".strip())

    try:
        df = pd.read_csv(ruta, sep=_separador(ruta), encoding="utf-8-sig", dtype=str, skip_blank_lines=True)
    except (UnicodeDecodeError, pd.errors.ParserError) as e:
        raise DatosNoDisponibles(
            f"{ruta.name} no se puede leer ({e}). Guárdalo como 'CSV UTF-8' desde tu hoja de cálculo."
        ) from e

    # Las cabeceras conocidas se reconocen escritas de cualquier manera; las
    # demás (los nombres de las carteras modelo) se dejan como vienen.
    conocidas = {}
    for canon, otras in {**{c: [] for c in obligatorias}, **(alias or {})}.items():
        for forma in [canon, *otras]:
            conocidas[_clave(forma)] = canon
    df.columns = [conocidas.get(_clave(c), str(c).strip()) for c in df.columns]
    df = df.dropna(how="all")

    faltan = [c for c in obligatorias if c not in df.columns]
    if faltan:
        raise DatosNoDisponibles(
            f"A {ruta.name} le faltan columnas: {', '.join(faltan)}. "
            f"Tiene: {', '.join(map(str, df.columns))}. {ayuda}".strip()
        )

    if "isin" in df.columns:
        df["isin"] = df["isin"].astype(str).str.strip().str.upper().replace({"": pd.NA, "NAN": pd.NA})
        df = df.dropna(subset=["isin"])
    for c in numericas:
        if c in df.columns:
            df[c] = a_numero(df[c])
    return df.reset_index(drop=True)


def a_euros(precios: pd.DataFrame, monedas: dict) -> pd.DataFrame:
    """Pasa a euros los activos que cotizan en otra moneda.

    monedas: {identificador: 'USD', ...}; lo que no esté, o diga EUR, ya está en
    euros. Para cada moneda hace falta en el fichero de precios una serie
    llamada EUR<MONEDA> —EURUSD, EURGBP…— con cuántas unidades de esa moneda
    vale un euro (la cotización habitual: EURUSD = 1,08). El precio en euros es
    el precio en su moneda dividido por ese cambio, el del mismo día o, si ese
    día no hay, el último anterior.
    """
    precios = precios.copy()
    faltan = {}
    for activo, moneda in monedas.items():
        moneda = str(moneda).strip().upper() if isinstance(moneda, str) else ""
        if not moneda or moneda in ("EUR", "NAN") or activo not in precios.columns:
            continue
        cambio = f"EUR{moneda}"
        if cambio not in precios.columns:
            faltan.setdefault(cambio, []).append(activo)
            continue
        fx = precios[cambio].ffill()
        precios[activo] = precios[activo] / fx
    if faltan:
        detalle = "; ".join(f"{c} (para {', '.join(a)})" for c, a in faltan.items())
        raise DatosNoDisponibles(
            f"Faltan tipos de cambio en el fichero de precios: {detalle}. "
            "Añade esas series (cuántas unidades de la moneda vale 1 €) o quita la columna 'moneda'.")
    return precios


def leer_precios(datos: Path) -> pd.DataFrame:
    """Los precios diarios: datos/NAV.json o, si no está, datos/precios.csv.

    NAV.json: una lista de registros {"date": milisegundos o 'AAAA-MM-DD',
    "<ISIN>": valor, ..., "_updated": fecha de descarga}.
    precios.csv: una columna 'fecha' y una columna por ISIN.

    Devuelve un DataFrame indexado por fecha, una columna por ISIN, con el
    atributo 'actualizado' (la fecha de descarga o, si no consta, la del
    fichero).
    """
    json_, csv_ = datos / "NAV.json", datos / "precios.csv"
    if json_.exists():
        try:
            df = pd.read_json(json_, orient="records")
            actualizado = str(df["_updated"].dropna().iloc[-1]) if "_updated" in df else None
            df = df.drop(columns="_updated", errors="ignore").set_index("date")
        except (ValueError, KeyError) as e:
            raise DatosNoDisponibles(f"NAV.json no tiene el formato esperado: {e}") from e
        origen = json_
    elif csv_.exists():
        df = leer_csv(csv_, obligatorias=["fecha"], alias={"fecha": ["date", "dia"]})
        df = df.set_index("fecha")
        df = df.apply(a_numero)
        df.columns = [str(c).strip().upper() for c in df.columns]
        actualizado, origen = None, csv_
    else:
        raise DatosNoDisponibles(
            "No hay precios: falta datos/NAV.json o datos/precios.csv (una columna 'fecha' y una por ISIN). "
            "Mira el LEEME.md, apartado 'Los precios'."
        )

    df.index = pd.to_datetime(df.index, dayfirst=origen is csv_, errors="coerce")
    df = df[df.index.notna()].sort_index()
    df = df[~df.index.duplicated(keep="last")]
    if df.empty:
        raise DatosNoDisponibles(f"{origen.name} no tiene ninguna fecha válida.")
    if actualizado is None:
        actualizado = pd.Timestamp(origen.stat().st_mtime, unit="s", tz="UTC").isoformat()
    df.attrs["actualizado"] = actualizado
    return df
