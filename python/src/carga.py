"""Carga de datos de la web.

Lee los ficheros de config/ y datos/, los valida y calcula las métricas de cada activo
del catálogo. La web no lleva la cartera de nadie: cada usuario sube la suya en
el navegador. Si algo falta o está mal, lanza DatosNoDisponibles con un mensaje
que dice qué arreglar.

    config/fondos.csv             obligatorio  el catálogo: isin, nombre_fondo, categoria
    datos/NAV.json o precios.csv  obligatorio  los precios diarios de cada activo
    config/carteras_modelo.csv    opcional     carteras con las que compararse
    config/seleccion.csv          opcional     activos destacados en Análisis
    config/ajustes.csv            opcional     título y enlaces de la cabecera
    ejemplo/cartera.csv           opcional     la cartera del botón "Probar con el ejemplo"
"""

from pathlib import Path

import numpy as np
import pandas as pd

import calculos as C
from lectura import DatosNoDisponibles, a_euros, a_numero, leer_csv, leer_precios  # noqa: F401  (DatosNoDisponibles se reexporta)

AYUDA_FONDOS = "Mira el LEEME.md, apartado 'fondos.csv'."
ALIAS_FONDOS = {"nombre_fondo": ["nombre", "fondo", "nombre del fondo"], "categoria": ["categoría"]}
ALIAS_CARTERA = {"participaciones": ["participacion", "titulos", "unidades"],
                 "coste_medio": ["coste", "precio_medio", "precio medio de compra"],
                 "nombre": ["nombre_fondo", "fondo"]}
COLUMNAS_NO_MODELO = {"isin", "nombre", "nombre_fondo", "categoria"}

# La liquidez se apunta en la cartera con el identificador "EUR": 1 € por participación.
LIQUIDEZ = "EUR"

AJUSTES_POR_DEFECTO = {"titulo": "Investia", "url_actualizar": "", "url_descargar": ""}


def leer_ajustes(config: Path) -> dict:
    """config/ajustes.csv (clave;valor), con valores por defecto para lo que falte."""
    df = leer_csv(config / "ajustes.csv", obligatorias=["clave", "valor"], opcional=True)
    ajustes = dict(AJUSTES_POR_DEFECTO)
    if df is not None:
        for r in df.itertuples():
            if isinstance(r.clave, str) and r.clave.strip():
                ajustes[r.clave.strip().lower()] = "" if pd.isna(r.valor) else str(r.valor).strip()
    return ajustes


def leer_cartera_ejemplo(base: Path) -> list | None:
    """ejemplo/cartera.csv como lista de filas, para el botón de la web."""
    df = leer_csv(base / "ejemplo" / "cartera.csv", obligatorias=["isin", "participaciones"],
                  alias=ALIAS_CARTERA, numericas=["participaciones", "coste_medio"], opcional=True)
    if df is None:
        return None
    cols = [c for c in ("isin", "participaciones", "coste_medio", "nombre") if c in df.columns]
    return [{k: (None if pd.isna(v) else v) for k, v in r.items()} for r in df[cols].to_dict("records")]


def leer_operaciones_ejemplo(base: Path) -> str | None:
    """ejemplo/operaciones.csv tal cual, en texto: la web lo lee con el mismo
    lector que el fichero que sube cada usuario, y lo da como plantilla."""
    ruta = base / "ejemplo" / "operaciones.csv"
    return ruta.read_text(encoding="utf-8-sig") if ruta.exists() else None


def tipo_de_producto(catalogo: pd.DataFrame) -> pd.Series:
    """Fondo, ETF, Acción o Cripto. Si el catálogo trae la columna 'tipo', manda;
    si no, se deduce de la categoría, la URL (los ETF de Finect van en /etfs/) y
    el nombre."""
    if "tipo" in catalogo.columns and catalogo["tipo"].notna().any():
        return catalogo["tipo"].fillna("Fondo")
    nombre = catalogo["nombre_fondo"].astype(str)
    url = catalogo["links"].fillna("").astype(str) if "links" in catalogo else pd.Series("", index=catalogo.index)
    es_etf = url.str.contains("/etfs/") | nombre.str.contains(r"\b(?:ETF|ETC|ETP)\b", case=False, regex=True)
    tipo = pd.Series("Fondo", index=catalogo.index)
    tipo[es_etf] = "ETF"
    tipo[catalogo["categoria"].eq("Acciones")] = "Acción"
    tipo[catalogo["categoria"].eq("Cripto")] = "Cripto"
    return tipo


def cargar(base: str | Path = ".") -> dict:
    base = Path(base)
    config = base / "config"      # lo que se edita a mano
    datos = base / "datos"        # los precios, que descarga el robot

    # ---------- catálogo ----------
    catalogo = leer_csv(config / "fondos.csv", obligatorias=["isin", "nombre_fondo", "categoria"],
                        alias=ALIAS_FONDOS, numericas=["gastos_corrientes", "comision_gestion"], ayuda=AYUDA_FONDOS)
    catalogo = catalogo.drop_duplicates("isin", keep="first")
    # La liquidez siempre está: así cualquiera puede apuntarla en su cartera.
    if LIQUIDEZ not in set(catalogo["isin"]):
        catalogo = pd.concat([catalogo, pd.DataFrame(
            {"isin": [LIQUIDEZ], "nombre_fondo": ["Liquidez"], "categoria": ["Monetarios"]})], ignore_index=True)

    catalogo["tipo"] = tipo_de_producto(catalogo)
    if "gestora" in catalogo and "links" in catalogo:
        if "fuente_costes" not in catalogo:
            catalogo["fuente_costes"] = None
        catalogo["fuente_costes"] = catalogo["fuente_costes"].fillna(catalogo["links"])
    cols = [c for c in ("nombre_fondo", "isin", "categoria", "categoria_detalle", "tipo",
                        "yahoo", "gestora", "gastos_corrientes", "comision_gestion", "consulta_costes",
                        "fuente_costes", "nota_costes", "lote") if c in catalogo.columns]
    nombre_fondo = catalogo[cols].copy()
    if "categoria_detalle" not in nombre_fondo:
        nombre_fondo["categoria_detalle"] = nombre_fondo["categoria"]

    # ---------- opcionales ----------
    seleccion = leer_csv(config / "seleccion.csv", obligatorias=["isin"], opcional=True)
    isins_index = set(seleccion["isin"]) if seleccion is not None else set(catalogo["isin"])

    carteras_x = leer_csv(config / "carteras_modelo.csv", obligatorias=["isin"], opcional=True)
    if carteras_x is None:
        carteras_x = pd.DataFrame(columns=["isin"])
    for c in [c for c in carteras_x.columns if c not in COLUMNAS_NO_MODELO]:
        carteras_x[c] = a_numero(carteras_x[c])

    # ---------- precios ----------
    df_final = leer_precios(datos)
    last_date_nav = np.array([df_final.attrs["actualizado"]])
    # Acciones, ETF o cripto en dólares (u otra moneda): a euros, antes de nada.
    # Lo que se descarga de Yahoo (columna `yahoo`) ya llega en euros: no se convierte dos veces.
    if "moneda" in catalogo.columns:
        de_yahoo = catalogo["yahoo"].notna() & catalogo["yahoo"].astype(str).str.strip().ne("")             if "yahoo" in catalogo.columns else pd.Series(False, index=catalogo.index)
        sin_yahoo = catalogo[~de_yahoo]
        df_final = a_euros(df_final, dict(zip(sin_yahoo["isin"], sin_yahoo["moneda"])))
    if LIQUIDEZ not in df_final.columns:
        df_final[LIQUIDEZ] = 1.0

    # Sólo las series del catálogo y de los modelos: el resto del fichero de
    # precios se ignora (y no engorda la web).
    usados = set(catalogo["isin"]) | set(carteras_x["isin"])
    sin_precio = sorted(i for i in usados if i not in df_final.columns)
    if sin_precio:
        print(f"AVISO · {len(sin_precio)} activos del catálogo o de los modelos no tienen precios y no saldrán: "
              f"{', '.join(sin_precio[:8])}")
    df_final = df_final[[c for c in df_final.columns if c in usados]].astype(float)
    df_final = df_final.dropna(how="all", axis=1)
    if df_final.dropna(how="all").shape[0] < 70:
        raise DatosNoDisponibles("Hacen falta al menos tres meses de precios para calcular las métricas.")
    df_final_ff = df_final.sort_index().ffill()

    nombre_fondo = nombre_fondo[nombre_fondo["isin"].isin(df_final.columns)].reset_index(drop=True)

    signals = C.compute_signals(df_final_ff)
    metrics_df = C.perf_metrics(df_final_ff, rf_annual=0.0, periods_per_year=252).reset_index()

    # ---------- métricas de cada activo ----------
    metrics_df = pd.merge(metrics_df, nombre_fondo, how="left", on="isin")
    metrics_df = pd.merge(metrics_df, signals, how="left", on="isin")

    # Sólo se usa el peor drawdown de cada activo.
    peores = [
        {"isin": isin, **p}
        for isin in df_final.columns
        for p in [C.peor_drawdown(df_final[isin])]
        if p is not None
    ]
    ddtop_aux = pd.DataFrame(
        peores,
        columns=["isin", "max_drawdown", "start", "trough", "recovery", "days_to_recover"],
    )
    # dropna sólo sobre el inicio y el valle: un activo que aún no se ha
    # recuperado conserva las fechas que sí se conocen.
    ddtop_aux = ddtop_aux[["isin", "start", "trough", "recovery", "days_to_recover"]].dropna(subset=["start", "trough"])

    metrics_df_final = pd.merge(metrics_df, ddtop_aux, how="left", on="isin")
    metrics_df_final["nombre_fondo"] = metrics_df_final["nombre_fondo"].fillna(metrics_df_final["isin"])
    metrics_df_final["nombre_fondo_isin"] = (
        metrics_df_final["nombre_fondo"] + " (" + metrics_df_final["isin"] + ")"
    )

    # ---------- retornos y volatilidad por horizonte ----------
    df_retornos_volatilidad = C.compute_retornos_volatilidad(df_final)
    metrics_df_final = metrics_df_final.merge(df_retornos_volatilidad, on="isin", how="left")
    metrics_df_final["categoria_riesgo"] = metrics_df_final.apply(
        lambda x: C.asignar_riesgo(x["vol_year_5"], x["vol_year_3"]), axis=1
    )

    return dict(
        ajustes=leer_ajustes(config),
        cartera_ejemplo=leer_cartera_ejemplo(base),
        operaciones_ejemplo=leer_operaciones_ejemplo(base),
        nombre_fondo=nombre_fondo,
        carteras_x=carteras_x,
        df_final=df_final,
        df_final_ff=df_final_ff,
        metrics_df=metrics_df,
        isins_index=isins_index,
        metrics_df_final=metrics_df_final,
        last_date_nav=last_date_nav,
    )


if __name__ == "__main__":
    d = cargar(Path(__file__).resolve().parents[2])
    print(f"Precios descargados: {d['last_date_nav'][0][:19]}")
    print(f"Series de precios  : {d['df_final'].shape[1]}")
    print(f"Fechas             : {len(d['df_final'])}")
    print(f"Activos con métricas: {len(d['metrics_df_final'])}")
    print(f"Carteras modelo    : {[c for c in d['carteras_x'].columns if c not in COLUMNAS_NO_MODELO]}")
    print(f"Cartera de ejemplo : {len(d['cartera_ejemplo'] or [])} posiciones")
