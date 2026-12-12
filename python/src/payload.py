"""Construye el paquete de datos que viaja dentro de la web.

Todo lo caro —backtests con proxy, drawdowns, z-scores— se
calcula aquí, en Python. Lo que depende de un selector se deja como datos crudos
para que el JavaScript lo redibuje en el móvil sin recalcular nada pesado.
"""

from datetime import datetime

import numpy as np
import pandas as pd

import calculos as C

# Las carteras modelo se llaman como su columna en carteras_modelo.csv. Estos
# son los nombres de las columnas antiguas, que se llamaban Cartera_1, Cartera_2…
NOMBRES_CARTERAS = {
    "Cartera_1": "Conservadora (RV 20 %)",
    "Cartera_2": "Moderada (RV 40 %)",
    "Cartera_3": "Equilibrada (RV 60 %)",
    "Cartera_4": "Agresiva (RV 80 %)",
    "Cartera_5": "Crecimiento Indexados",
    "Cartera_6": "Crecimiento Indexados/Value",
}
NOMBRE_ACTUAL = "Cartera actual"

COLOR_MAP_CATEGORIA = {
    "Monetarios": "#8aa9a3",
    "Renta Fija corto plazo": "#4c78a8",
    "Renta Fija medio plazo": "#2f5d62",
    "Renta Fija largo plazo": "#1c3f42",
    "Mixtos": "#7b8fb5",
    "Alternativos": "#e0a458",
    "Acciones": "#418ad2",
    "Apalancados e inversos": "#c75f5f",
    "Cripto": "#9e71d0",
    "Oro y metales": "#c9a227",
    # La renta variable junta, y cada uno de sus grupos por objetivo.
    "Renta variable": "#b3541f",
    "Renta variable global": "#b3541f",
    "Renta variable global dividendo": "#cc7a3f",
    "Renta variable global pequeñas compañías": "#96631a",
    "Renta variable emergentes": "#d05e97",
    "Renta variable EEUU": "#418ad2",
    "Renta variable Europa": "#26985f",
    "Renta variable Asia y países": "#c75f5f",
    "Renta variable tecnología": "#9e71d0",
    "Renta variable sectores": "#8aa9a3",
    "Otros": "#9aa5a3",
}
COLOR_MAP_RIESGO = {
    "Muy Bajo Riesgo": "#2b6cb0",
    "Riesgo bajo": "#4c78a8",
    "Riesgo medio-bajo": "#72b7d2",
    "Riesgo medio": "#f2c14e",
    "Riesgo medio-alto": "#e76f51",
    "Riesgo alto": "#c1121f",
}

# Tramos de riesgo con el rango escrito, como en la pestaña "Ejemplos".
# Una sola lista: límite superior, etiqueta y color.
TRAMOS_ETIQUETADOS = [
    (0.02, "Muy Bajo Riesgo (< 2%)",     "#2b6cb0"),
    (0.03, "Riesgo bajo (2% - 3%)",      "#4c78a8"),
    (0.04, "Riesgo medio-bajo (3% - 4%)", "#72b7d2"),
    (0.05, "Riesgo medio (4% - 5%)",     "#f2c14e"),
    (0.06, "Riesgo medio-alto (5% - 6%)", "#e76f51"),
    (float("inf"), "Riesgo alto (> 6%)", "#c1121f"),
]
ORDEN_RIESGO_ETIQUETADO = [t[1] for t in TRAMOS_ETIQUETADOS] + ["Sin clasificar"]
COLOR_RIESGO_ETIQUETADO = {t[1]: t[2] for t in TRAMOS_ETIQUETADOS} | {"Sin clasificar": "#bdbdbd"}

# Tramos de riesgo por volatilidad, para el filtro de Análisis.
# Los mismos tramos que asignar_riesgo, que ya vienen en tanto por uno.
TRAMOS_RIESGO = C.TRAMOS_RIESGO
ORDEN_RIESGO = list(TRAMOS_RIESGO.values())

# De menos a más riesgo. El orden alfabético dejaba "Renta fija corto plazo"
# detrás de "Renta Fija largo plazo" por un capricho de las mayúsculas.
ORDEN_CATEGORIAS = [
    "Monetarios",
    "Renta Fija corto plazo",
    "Renta Fija medio plazo",
    "Renta Fija largo plazo",
    "Mixtos",
    "Alternativos",
    "Renta variable",
    "Renta variable global",
    "Renta variable global dividendo",
    "Renta variable global pequeñas compañías",
    "Renta variable EEUU",
    "Renta variable Europa",
    "Renta variable emergentes",
    "Renta variable Asia y países",
    "Renta variable tecnología",
    "Renta variable sectores",
    # Lo especulativo, al final.
    "Acciones",
    "Apalancados e inversos",
    "Cripto",
    "Oro y metales",
]


# --------------------------------------------------------------------------- #
#  utilidades de serialización
# --------------------------------------------------------------------------- #

def _n(x, dec=6):
    """Número listo para JSON: None si es NaN/inf."""
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    if not np.isfinite(f):
        return None
    return round(f, dec)


def _fecha(x):
    if x is None or (isinstance(x, float) and np.isnan(x)):
        return None
    t = pd.Timestamp(x)
    if pd.isna(t):
        return None
    return t.strftime("%Y-%m-%d")


def _serie(s: pd.Series, dec=4):
    """Serie temporal → {fechas, valores}."""
    s = s.dropna()
    return {"f": [d.strftime("%Y-%m-%d") for d in s.index], "v": [_n(v, dec) for v in s.values]}


def _tabla(df: pd.DataFrame, columnas=None, dec=6):
    """DataFrame → lista de diccionarios, con fechas y números ya normalizados."""
    if df is None or df.empty:
        return []
    d = df[columnas] if columnas else df
    filas = []
    for _, r in d.iterrows():
        fila = {}
        for k, v in r.items():
            if isinstance(v, (pd.Timestamp, np.datetime64)):
                fila[k] = _fecha(v)
            elif isinstance(v, (int, float, np.integer, np.floating)):
                fila[k] = _n(v, dec)
            elif v is None or (isinstance(v, float) and np.isnan(v)):
                fila[k] = None
            else:
                fila[k] = str(v) if not isinstance(v, str) else v
        filas.append(fila)
    return filas


def _dd_tabla(dd: pd.DataFrame, n=10):
    return _tabla(
        dd.head(n),
        ["max_drawdown", "start", "trough", "recovery", "days_to_recover"],
    )


def _bt(out: dict):
    """Resultado de un backtest → estructura serializable."""
    return {
        "nav": _serie(out["NAV"]),
        "cagr": _n(out["CAGR"]),
        "vol": _n(out["vol"]),
        "mdd": _n(out["Drawdown"]["max_drawdown"].min() if not out["Drawdown"].empty else np.nan),
        "drawdowns": _dd_tabla(out["Drawdown"]),
    }


def _asignar_riesgo_etiquetado(vol_5, vol_3):
    vol = vol_5 if not pd.isna(vol_5) else vol_3
    if pd.isna(vol):
        return None
    return next(etq for tope, etq, _ in TRAMOS_ETIQUETADOS if vol < tope)


def _donut_riesgo(pesos: pd.Series, metrics_final: pd.DataFrame):
    """Reparto de una cartera por tramo de riesgo, como el donut de 'Ejemplos'."""
    base = metrics_final[["isin", "vol_year_5", "vol_year_3"]].drop_duplicates("isin").copy()
    base["Riesgo"] = base.apply(
        lambda x: _asignar_riesgo_etiquetado(x["vol_year_5"], x["vol_year_3"]), axis=1
    )
    p = pesos.rename("peso").reset_index()
    p.columns = ["isin", "peso"]
    resumen = (
        p.merge(base[["isin", "Riesgo"]], on="isin", how="left")
        .fillna({"Riesgo": "Sin clasificar"})
        .groupby("Riesgo", dropna=False)["peso"]
        .sum()
    )
    return [
        {"riesgo": r, "peso": _n(resumen.get(r, 0.0)), "color": COLOR_RIESGO_ETIQUETADO[r]}
        for r in ORDEN_RIESGO_ETIQUETADO
        if resumen.get(r, 0.0) > 0
    ]


def _posiciones_cartera(pesos: pd.Series, metrics_df: pd.DataFrame):
    """Los fondos de una cartera con su peso y su bloque. El bloque es la
    categoría del catálogo, con toda la renta variable junta."""
    mf = metrics_df.drop_duplicates("isin").set_index("isin")[["nombre_fondo", "categoria"]]
    pos = (
        pesos.rename("w").to_frame()
        .join(mf, how="left")
        .assign(Perc=lambda d: (d["w"].astype(float) * 100).round(2))
        .sort_values("Perc", ascending=False)
    )
    return [
        {"isin": i,
         "fondo": (r["nombre_fondo"] if pd.notna(r["nombre_fondo"]) else i),
         "bloque": _bloque(r["categoria"]),
         "perc": _n(r["Perc"], 2)}
        for i, r in pos.iterrows()
    ]


def _bloque(categoria) -> str:
    if pd.isna(categoria):
        return "Otros"
    return "Renta variable" if str(categoria).startswith("Renta variable") else str(categoria)


def _repartos_cartera(pesos: pd.Series, metrics_df: pd.DataFrame) -> dict:
    """Cómo se reparte una cartera: por bloque y, dentro de la renta variable,
    por objetivo. Con eso y el reparto por riesgo se dibuja "En detalle"."""
    cats = metrics_df.drop_duplicates("isin").set_index("isin")["categoria"]
    w = pesos.astype(float)
    w = w / w.sum()
    cat = w.index.to_series().map(cats)
    por_bloque = w.groupby(cat.map(_bloque).values).sum()
    es_rv = cat.astype(str).str.startswith("Renta variable").values
    rv = w[es_rv]
    por_objetivo = (rv / rv.sum()).groupby(cat[es_rv].values).sum() if rv.sum() else pd.Series(dtype=float)
    return {
        "rv": _n(rv.sum(), 4),
        "por_bloque": {k: _n(v, 4) for k, v in por_bloque.items() if v > 0},
        "rv_por_objetivo": {k: _n(v, 4) for k, v in por_objetivo.items() if v > 0},
    }




# --------------------------------------------------------------------------- #
#  el payload
# --------------------------------------------------------------------------- #

def _ultimo_y_previo(s: pd.Series):
    """Último valor liquidativo REAL de una serie y el anterior, con sus fechas.
    Sin rellenar: así la fecha es la del último dato publicado de verdad."""
    s = s.dropna()
    if len(s) < 2:
        return None
    return {"fecha_vl": _fecha(s.index[-1]), "vl_previo": _n(s.iloc[-2], 6), "fecha_previa": _fecha(s.index[-2])}


def construir(d: dict) -> dict:
    """Los datos públicos de la web: catálogo, precios, métricas y carteras modelo.

    La cartera de cada usuario NO va aquí: se sube en el navegador y se calcula
    allí (web/js/, "Tu cartera"), con estos mismos precios y métricas.
    """
    metrics_df = d["metrics_df"]
    mf = d["metrics_df_final"].copy()
    mf["en_index"] = mf["isin"].isin(d["isins_index"])
    df_final = d["df_final"]
    df_ff = d["df_final_ff"]
    carteras_x = d["carteras_x"]

    categorias_ref = metrics_df.drop_duplicates("isin").set_index("isin")["categoria"]
    vol_ref = metrics_df.drop_duplicates("isin").set_index("isin")["vol_anual"]

    P = {}
    P["meta"] = {
        # ISO completo con zona horaria: el navegador lo pasa a hora local.
        "actualizado": str(d["last_date_nav"][0]),
        "ultimo_vl": _fecha(df_final.index.max()),
        "generado": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "n_series": int(df_final.shape[1]),
        "n_fechas": int(len(df_final)),
        "primera": _fecha(df_final.index.min()),
        "ultima": _fecha(df_final.index.max()),
    }

    # ---------- matriz de precios: el navegador calcula con ella ----------
    ff = df_ff.sort_index()
    P["precios"] = {
        "fechas": [d_.strftime("%Y-%m-%d") for d_ in ff.index],
        "series": {c: [_n(v, 4) for v in ff[c].values] for c in ff.columns},
    }

    # ---------- catálogo ----------
    # Último VL real y el anterior de cada activo: con ellos el navegador
    # calcula la variación del día de la cartera que se suba.
    previos = {i: _ultimo_y_previo(df_final[i]) for i in df_final.columns}
    for campo in ("fecha_vl", "vl_previo", "fecha_previa"):
        mf[campo] = mf["isin"].map(lambda i: (previos.get(i) or {}).get(campo))

    cols_fondo = [
        "isin", "nombre_fondo", "nombre_fondo_isin", "categoria", "categoria_detalle",
        "tipo", "categoria_riesgo", "yahoo", "gestora", "gastos_corrientes",
        "comision_gestion", "consulta_costes", "fuente_costes", "nota_costes", "lote",
        "inicio_hist", "fin_hist", "fecha_vl", "fecha_previa", "vl_previo", "n_obs", "cagr", "vol_anual", "sharpe",
        "current_drawdown", "max_drawdown", "z_score3meses", "ultimo_vl",
        "consenso", "days_to_recover",
        "ret_month_1", "ret_month_3", "ret_month_6",
        "ret_year_1", "ret_year_2", "ret_year_3", "ret_year_4", "ret_year_5", "ret_year_7", "ret_year_10",
        "vol_year_1", "vol_year_2", "vol_year_3", "vol_year_4", "vol_year_5", "vol_year_7", "vol_year_10",
        "sharpe_3", "sharpe_5", "sharpe_10", "en_index",
    ]
    presentes = [c for c in cols_fondo if c in mf.columns]
    P["fondos"] = _tabla(mf[presentes])

    P["colores"] = {
        "categoria": COLOR_MAP_CATEGORIA,
        "riesgo": COLOR_MAP_RIESGO,
        "riesgo_etiquetado": COLOR_RIESGO_ETIQUETADO,
    }
    P["orden"] = {
        "riesgo": ORDEN_RIESGO,
        "riesgo_etiquetado": ORDEN_RIESGO_ETIQUETADO,
        # El límite superior de volatilidad de cada tramo etiquetado (null = sin
        # límite), para que el navegador clasifique igual que _donut_riesgo.
        "topes_riesgo": [None if not np.isfinite(t[0]) else t[0] for t in TRAMOS_ETIQUETADOS],
        # Y los tramos de asignar_riesgo: [desde, hasta, etiqueta].
        "tramos_riesgo": [[None if not np.isfinite(a) else a, None if not np.isfinite(b) else b, e]
                          for (a, b), e in TRAMOS_RIESGO.items()],
        "categorias": (
            [c for c in ORDEN_CATEGORIAS if c in set(mf["categoria"].dropna())]
            + sorted(set(mf["categoria"].dropna()) - set(ORDEN_CATEGORIAS))
        ),
    }

    # ---------- caída de cada activo en el Covid (histórico real) ----------
    covid = C.compute_covid_fund_drawdowns(df_ff, mf[["isin", "nombre_fondo", "categoria"]])
    P["backtest"] = {"covid": _tabla(covid) if not covid.empty else []}

    # ---------- carteras modelo ----------
    # Cada columna de carteras_modelo.csv que no sea isin/nombre es una cartera,
    # con los pesos en % o en tanto por uno: se normalizan para que sumen 1. Un
    # fondo sin precios se quita de su cartera (y se avisa) en vez de romperla.
    cartera_cols = [c for c in carteras_x.columns if c not in {"isin", "nombre", "nombre_fondo", "categoria"}]
    w_x = carteras_x.groupby("isin")[cartera_cols].sum(min_count=1) if cartera_cols else pd.DataFrame()
    if cartera_cols:
        fuera = [i for i in w_x.index if i not in df_ff.columns and w_x.loc[i].notna().any()]
        if fuera:
            print(f"AVISO · carteras_modelo.csv usa fondos sin precios, que se quitan: {', '.join(fuera)}")
        w_x = w_x.loc[[i for i in w_x.index if i in df_ff.columns]]
        w_x = w_x.where(w_x > 0)
        vacias = [c for c in cartera_cols if not w_x[c].notna().any()]
        if vacias:
            print(f"AVISO · carteras modelo sin ningún fondo válido, que se omiten: {', '.join(vacias)}")
        cartera_cols = [c for c in cartera_cols if c not in vacias]
        w_x = w_x[cartera_cols].div(w_x[cartera_cols].sum(axis=0), axis=1)

    # Con proxy, como la cartera del usuario: los fondos jóvenes se alargan
    # con la media de sus pares en vez de recortar la comparativa.
    def _bt_ext(w, plot):
        return C.backtest_cartera_extendido(df_ff, w, categorias_ref, vol_ref, plot=plot)

    navs, ejemplos = {}, []
    for k, c in enumerate(cartera_cols, 1):
        w = w_x[c].dropna()
        nombre = NOMBRES_CARTERAS.get(c, str(c).replace("_", " "))
        bt = _bt_ext(w, True)
        navs[nombre] = bt["NAV"]
        ejemplos.append({
            "id": f"modelo_{k}",
            "nombre": nombre,
            "posiciones": _posiciones_cartera(w, metrics_df),
            "donut": _donut_riesgo(w, mf),
            "backtest": _bt(bt),
            **_repartos_cartera(w, metrics_df),
        })
        # Las que llevan algo más que renta variable forman la escala de
        # riesgo; las de renta variable pura son su último escalón.
        ejemplos[-1]["tipo"] = "escala" if (ejemplos[-1]["rv"] or 0) < 0.999 else "indexada"

    comp = pd.concat(navs, axis=1).dropna() if navs else pd.DataFrame(index=ff.index)
    P["ejemplos"] = {
        "comparativa": {
            "fechas": [x.strftime("%Y-%m-%d") for x in comp.index],
            "series": {col: [_n(v, 4) for v in comp[col].values] for col in comp.columns},
        },
        "carteras": ejemplos,
    }

    # ---------- análisis y ajustes ----------
    P["analisis"] = {"name_map": dict(zip(d["nombre_fondo"]["isin"], d["nombre_fondo"]["nombre_fondo"]))}

    aj = d.get("ajustes", {})
    P["config"] = {
        "titulo": aj.get("titulo") or "Investia",
        "url_actualizar": aj.get("url_actualizar", ""),
        "url_descargar": aj.get("url_descargar", ""),
        # El rango y el ancho de banda del proxy, los mismos que en Python.
        "proxy_vol_tol": 0.30,
    }

    # La cartera de ejemplo, para el botón "Probar con la cartera de ejemplo".
    P["cartera_ejemplo"] = d.get("cartera_ejemplo")
    P["operaciones_ejemplo"] = d.get("operaciones_ejemplo")
    return P


if __name__ == "__main__":
    import json
    from pathlib import Path

    import carga

    d = carga.cargar(Path(__file__).resolve().parents[1])
    P = construir(d)
    s = json.dumps(P, ensure_ascii=False, separators=(",", ":"))

    print(f"Payload total: {len(s.encode())/1024/1024:.2f} MB\n")
    for k, v in P.items():
        trozo = json.dumps(v, ensure_ascii=False, separators=(",", ":"))
        print(f"  {k:<16} {len(trozo.encode())/1024:>9.0f} KB")
