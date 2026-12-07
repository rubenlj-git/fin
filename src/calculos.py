"""Funciones de cálculo de Investia.

Extraídas literalmente de APP_porfolio.py (26/08/2026): mismas fórmulas, mismos
nombres, mismo comportamiento. Lo único que se ha quitado son los decoradores
@st.cache_data, para que el módulo no dependa de Streamlit.

Las usa informe.py para generar el HTML.
"""

import numpy as np
import pandas as pd
from pathlib import Path


def compute_returns(prices: pd.DataFrame) -> pd.DataFrame:
    """Retornos simples diarios."""
    return prices.pct_change()


def compute_cagr(prices: pd.Series) -> float:
    """CAGR basado en primera y última observación válidas."""
    s = prices.dropna()
    if len(s) < 2:
        return np.nan
    n_days = (s.index[-1] - s.index[0]).days
    if n_days <= 0:
        return np.nan
    years = n_days / 365.25
    return (s.iloc[-1] / s.iloc[0]) ** (1 / years) - 1


def _max_drawdown(prices: pd.Series) -> float:
    """Máximo drawdown (valor negativo)."""
    s = prices.dropna()
    if s.empty:
        return np.nan
    dd = s / s.cummax() - 1
    return dd.min()


def perf_metrics(prices: pd.DataFrame, rf_annual: float = 0.0, periods_per_year: int = 252) -> pd.DataFrame:
    rets = compute_returns(prices)
    out = []
    for col in prices.columns:
        s = prices[col].dropna()
        if len(s) < 2:
            # Mismas claves que la rama normal: si no coinciden, el DataFrame
            # resultante sale con columnas descuadradas.
            out.append({
                "isin": col,
                "inicio_hist": pd.NaT,
                "fin_hist": pd.NaT,
                "n_obs": 0,
                "cagr": np.nan,
                "vol_anual": np.nan,
                "sharpe": np.nan,
                "current_drawdown": np.nan,
                "max_drawdown": np.nan,
                "z_score3meses": np.nan,
                "ultimo_vl": np.nan,
            })
            continue

        inicio, fin = s.index[0], s.index[-1]
        n_obs = len(s)
        cagr = compute_cagr(s)

        r = rets[col].dropna()
        vol_annual = r.std() * np.sqrt(periods_per_year) if len(r) > 1 else np.nan
        rf_daily = (1 + rf_annual) ** (1 / periods_per_year) - 1
        mean_excess_daily = (r - rf_daily).mean() if len(r) > 0 else np.nan
        sharpe = (mean_excess_daily * periods_per_year) / vol_annual if (vol_annual and vol_annual > 0) else np.nan
        ultimo_nav = s.iloc[-1]
        current_dd = s.iloc[-1] / s.cummax().iloc[-1] - 1
        z = (s - s.rolling(63).mean()) / s.rolling(63).std()
        z_last = z.iloc[-1]

        mdd = _max_drawdown(s)

        out.append({
            "isin": col,
            "inicio_hist": inicio,
            "fin_hist": fin,
            "n_obs": n_obs,
            "cagr": cagr,
            "vol_anual": vol_annual,
            "sharpe": sharpe,
            "current_drawdown": current_dd,
            "max_drawdown": mdd,
            "z_score3meses": z_last,
            "ultimo_vl": ultimo_nav
        })

    return pd.DataFrame(out).set_index("isin").sort_values("sharpe", ascending=False)


def peores_drawdowns(s: pd.Series, n: int = 10) -> pd.DataFrame:
    """Los `n` peores episodios de caída de una serie, del peor al menos malo.

    Se llamaba top3_dd y devolvía diez: el nombre venía de cuando la app
    enseñaba sólo los tres primeros.
    """
    s = s.dropna()
    if s.empty:
        return pd.DataFrame(columns=["max_drawdown", "start", "trough", "recovery"])

    dd = s / s.cummax() - 1
    seg = (dd == 0).cumsum()

    dd_neg = dd[dd < 0]
    if dd_neg.empty:
        return pd.DataFrame(columns=["max_drawdown", "start", "trough", "recovery"])

    out_rows = []
    for k, grp in dd_neg.groupby(seg.loc[dd_neg.index]):
        trough_idx = grp.idxmin()
        mdd = grp.min()

        peak_candidates = dd[(seg == k) & (dd == 0)]
        start_idx = peak_candidates.index.max() if not peak_candidates.empty else dd.index.min()

        after_trough = dd.loc[trough_idx:]
        rec_candidates = after_trough[after_trough.eq(0)]
        recovery_idx = rec_candidates.index.min() if not rec_candidates.empty else pd.NaT
        days_to_recovery = (recovery_idx - start_idx).days if pd.notna(recovery_idx) else np.nan
        out_rows.append(
            {
                "max_drawdown": mdd,
                "start": start_idx,
                "trough": trough_idx,
                "recovery": recovery_idx,
                "days_to_recover": days_to_recovery
            }
        )

    out = pd.DataFrame(out_rows)
    return out.sort_values("max_drawdown").head(n).reset_index(drop=True)


def peor_drawdown(s: pd.Series):
    """El peor episodio de caída de una serie: inicio, valle y recuperación.

    Equivale a la primera fila de peores_drawdowns pero sin agrupar por
    episodios, que
    es lo caro. El valle es el mínimo del drawdown, el inicio es el máximo
    anterior y la recuperación es el primer día que vuelve a cero.
    """
    s = s.dropna()
    if len(s) < 2:
        return None
    dd = s / s.cummax() - 1
    if dd.min() >= 0:
        return None

    trough = dd.idxmin()
    # El ÚLTIMO día en máximos antes del valle, no el primero: si la serie se
    # queda plana en su techo, la caída empieza cuando deja de estarlo.
    en_maximo = dd.loc[:trough]
    start = en_maximo[en_maximo >= 0].index[-1]
    posterior = dd.loc[trough:]
    recuperado = posterior[posterior >= 0]
    recovery = recuperado.index[0] if len(recuperado) else pd.NaT

    return {
        "max_drawdown": float(dd.min()),
        "start": start,
        "trough": trough,
        "recovery": recovery,
        "days_to_recover": (recovery - start).days if pd.notna(recovery) else np.nan,
    }


def compute_signals(P: pd.DataFrame) -> pd.DataFrame:
    z = (P - P.rolling(63).mean()) / P.rolling(63).std()
    z_last = z.iloc[-1]
    p_min = P.rolling(63).min().iloc[-1]
    p_max = P.rolling(63).max().iloc[-1]
    pct = (P.iloc[-1] - p_min) / (p_max - p_min)
    dist_ma63 = P.iloc[-1] / P.rolling(63).mean().iloc[-1] - 1
    dd = P.iloc[-1] / P.cummax().iloc[-1] - 1

    signals = pd.DataFrame(index=P.columns)
    signals["zscore"] = np.where(
        z_last > 0.5, "sobrecompra",
        np.where(z_last < -0.5, "sobreventa", "neutral")
    )
    # Dónde está el precio de hoy dentro del rango de las últimas 63 sesiones
    # (unos tres meses). Se llamaba percentil_52w, que prometía un año.
    signals["percentil_3m"] = np.where(
        pct > 0.80, "sobrecompra",
        np.where(pct < 0.20, "sobreventa", "neutral")
    )
    signals["dist_ma63"] = np.where(
        dist_ma63 > 0.02, "sobrecompra",
        np.where(dist_ma63 < -0.02, "sobreventa", "neutral")
    )
    signals["drawdown"] = np.where(
        dd < -0.03, "sobreventa", "neutral"
    )

    score = (
        (signals == "sobrecompra").sum(axis=1)
        - (signals == "sobreventa").sum(axis=1)
    )

    signals["consenso"] = np.where(
        score >= 2, "sobrecompra",
        np.where(score <= -2, "sobreventa", "neutral")
    )
    return signals.reset_index().rename(columns={"index": "isin"})


def compute_proxy_returns(
    P: pd.DataFrame,
    categorias: pd.Series,
    vol_ref: pd.Series,
    vol_tol: float = 0.30,
    objetivo=None
) -> pd.DataFrame:
    """
    Retornos diarios con los huecos de histórico rellenados por un proxy:
    media de otros fondos de la MISMA categoría y con volatilidad anual
    parecida (dentro de +/- vol_tol relativo). Si ningún fondo cumple la
    banda de volatilidad ese día, se usa la media de toda la categoría.
    Mantiene el peso real de cada fondo/categoría (no reparte pesos entre
    los fondos disponibles), a diferencia de recalcular pesos al vuelo.
    """
    R = P.pct_change()
    R_filled = R.copy()

    # Sólo hay que rellenar las columnas que se van a usar. Los pares se leen
    # de R, la matriz sin rellenar, así que restringir esto no cambia nada del
    # resultado: es coste que se ahorra, no información que se pierde.
    for isin in (R.columns if objetivo is None else objetivo):
        if isin not in categorias.index or pd.isna(categorias.get(isin)):
            continue

        missing = R[isin].isna()
        if not missing.any():
            continue

        cat = categorias.get(isin)
        vol_i = vol_ref.get(isin)

        peers_cat = [c for c in R.columns if c != isin and categorias.get(c) == cat]
        if not peers_cat:
            # Con un catálogo pequeño —el de una sola persona— es normal que un
            # fondo sea el único de su categoría. Entonces se buscan pares en su
            # mismo bloque: toda la renta variable, o todo lo demás.
            es_rv = str(cat).startswith("Renta variable")
            peers_cat = [c for c in R.columns if c != isin and pd.notna(categorias.get(c))
                         and str(categorias.get(c)).startswith("Renta variable") == es_rv]
        if not peers_cat:
            continue

        if pd.notna(vol_i) and vol_i > 0:
            peers_vol = [
                c for c in peers_cat
                if pd.notna(vol_ref.get(c)) and (1 - vol_tol) * vol_i <= vol_ref.get(c) <= (1 + vol_tol) * vol_i
            ]
        else:
            peers_vol = []

        proxy_vol = R[peers_vol].mean(axis=1) if peers_vol else pd.Series(np.nan, index=R.index)
        proxy_cat = R[peers_cat].mean(axis=1)
        proxy = proxy_vol.where(proxy_vol.notna(), proxy_cat).loc[missing].dropna()

        # Promediar varios fondos suaviza la volatilidad (diversificación), aunque cada
        # uno tenga vol parecida a la del fondo objetivo. Se reescala conservando la media
        # para que la vol del tramo simulado coincida con la vol propia del fondo.
        vol_proxy = proxy.std() * np.sqrt(252)
        if pd.notna(vol_i) and vol_i > 0 and vol_proxy > 0:
            proxy = proxy.mean() + (proxy - proxy.mean()) * (vol_i / vol_proxy)

        R_filled.loc[proxy.index, isin] = proxy

    return R_filled


def backtest_cartera_extendido(
    P: pd.DataFrame,
    w,
    categorias: pd.Series,
    vol_ref: pd.Series,
    vol_tol: float = 0.30,
    plot: bool = True
):
    """Rentabilidad histórica de una cartera de pesos fijos.

    Los huecos de los fondos jóvenes se rellenan con compute_proxy_returns en
    vez de recortar la serie al fondo con menos historia: si no, una posición
    comprada el año pasado dejaría el backtest entero en un año.
    """
    R_all = compute_proxy_returns(P, categorias, vol_ref, vol_tol, objetivo=list(w.index))
    R = R_all[w.index]
    R = R.loc[R.notna().all(1)].dot(w)
    nav = (1 + R).cumprod()
    peores = peores_drawdowns(nav)
    years = (R.index[-1] - R.index[0]).days / 365.25
    retorno_anualizado = (1 + R).prod()**(1/years) - 1
    # Con cierres de mes, no con retornos diarios: la matriz tiene una fila por día
    # natural (fines de semana a cero) y √252 la dejaba un 30 % por debajo.
    vol_anualizada = cierre_mensual(nav).pct_change().dropna().std() * np.sqrt(12)
    out = {
        "NAV": nav,
        "CAGR": retorno_anualizado,
        "vol": vol_anualizada,
        "Drawdown": peores
    }
    return out if plot else nav


def retornos(df, ticker, year_month, n_year_month):
    serie = df[ticker].dropna()
    hoy = serie.index.max()
    valor_hoy = serie.loc[hoy]
    if year_month == "year":
        hace_xy = hoy - pd.DateOffset(years=n_year_month)
        valor_hace_xy = serie.loc[serie.index <= hace_xy].iloc[-1]
        return (valor_hoy / valor_hace_xy) ** (1 / n_year_month) - 1
    if year_month == "month":
        hace_xy = hoy - pd.DateOffset(months=n_year_month)
        valor_hace_xy = serie.loc[serie.index <= hace_xy].iloc[-1]
        return valor_hoy / valor_hace_xy - 1
    raise ValueError(f"Frecuencia no soportada: {year_month}")


def cierre_mensual(datos):
    """Cierre de cada mes, descartando el mes en curso si aún no ha terminado.

    Finect y Morningstar cierran la ventana en el último mes COMPLETO. Si se
    cuela el mes en curso, su retorno se mide sobre menos días de los que
    luego se anualizan, y eso infla la volatilidad de los fondos movidos: el
    Kopernik pasaba de 12,60 % a 15,78 % sólo por meter medio junio.

    Vale para una serie y para un DataFrame de series.
    """
    m = datos.resample("ME").last()
    if len(m) and datos.index.max() < pd.offsets.BDay().rollback(m.index[-1]):
        m = m.iloc[:-1]
    return m


def volatilidad(df, ticker, n):
    s = df[ticker].dropna().sort_index()
    m = cierre_mensual(s)
    if m.empty:
        return np.nan

    hoy = m.index.max()
    inicio = hoy - pd.DateOffset(years=n)
    m = m.loc[m.index >= inicio]
    r = m.pct_change().dropna()
    if r.empty:
        return np.nan
    return float(r.std(ddof=1) * np.sqrt(12))


def compute_covid_fund_drawdowns(df_prices: pd.DataFrame, funds: pd.DataFrame):
    """Caída pico-valle de cada fondo durante el shock Covid, con su histórico REAL
    (sin proxy). Ventana amplia para no recortar el pico o el valle real de ningún
    fondo; si un fondo no tiene histórico real en la ventana, se omite sin más.

    funds: isin, nombre_fondo y categoria de los fondos a calcular (todo el
    catálogo: el navegador se queda luego con los de la cartera que se suba)."""
    start = pd.Timestamp("2019-12-01")
    end = pd.Timestamp("2020-07-31")
    funds = funds[["isin", "nombre_fondo", "categoria"]].drop_duplicates("isin").copy()
    isins = [isin for isin in funds["isin"].dropna().tolist() if isin in df_prices.columns]
    if not isins:
        return pd.DataFrame()

    prices = df_prices[isins].sort_index().ffill().loc[start:end]
    rows = []
    for isin in isins:
        s = prices[isin].dropna()
        if len(s) < 2:
            continue
        peak_date = s.idxmax()
        after_peak = s.loc[peak_date:]
        if len(after_peak) < 2:
            continue
        trough_date = after_peak.idxmin()
        peak_value = s.loc[peak_date]
        trough_value = s.loc[trough_date]
        rows.append({
            "isin": isin,
            "Pico Covid": peak_date,
            "Valle Covid": trough_date,
            "VL pico": peak_value,
            "VL valle": trough_value,
            "Caída Covid": trough_value / peak_value - 1,
            "Días pico-valle": (trough_date - peak_date).days,
        })

    if not rows:
        return pd.DataFrame()

    return (
        pd.DataFrame(rows)
        .merge(funds, on="isin", how="left")
        .sort_values("Caída Covid")
    )


COMBINACIONES = [
    ("year", 1),
    ("year", 2),
    ("year", 3),
    ("year", 4),
    ("year", 5),
    ("year", 7),
    ("year", 10),
    ("month", 1),
    ("month", 3),
    ("month", 6),
]


def compute_retornos_volatilidad(df_final: pd.DataFrame) -> pd.DataFrame:
    """Retornos/volatilidad por fondo y horizonte (COMBINACIONES). None cuando no hay histórico suficiente."""
    resultados = {}
    for ticker in df_final.columns:
        resultados[ticker] = {}
        for freq, n in COMBINACIONES:
            col_ret = f"ret_{freq}_{n}"
            try:
                resultados[ticker][col_ret] = retornos(df_final, ticker, freq, n)
            except (IndexError, KeyError, ValueError, ZeroDivisionError):
                resultados[ticker][col_ret] = None
            if freq == "year":
                col_vol = f"vol_{freq}_{n}"
                try:
                    resultados[ticker][col_vol] = volatilidad(df_final, ticker, n)
                except (IndexError, KeyError, ValueError, ZeroDivisionError):
                    resultados[ticker][col_vol] = None

    df_out = pd.DataFrame(resultados).T.reset_index().rename(columns={"index": "isin"})
    df_out["sharpe_3"] = df_out["ret_year_3"] / df_out["vol_year_3"]
    df_out["sharpe_5"] = df_out["ret_year_5"] / df_out["vol_year_5"]
    df_out["sharpe_10"] = df_out["ret_year_10"] / df_out["vol_year_10"]
    return df_out


TRAMOS_RIESGO = {
    (float("-inf"), 0.02): "Muy Bajo Riesgo",
    (0.02, 0.03): "Riesgo bajo",
    (0.03, 0.04): "Riesgo medio-bajo",
    (0.04, 0.05): "Riesgo medio",
    (0.05, 0.06): "Riesgo medio-alto",
    (0.06, float("inf")): "Riesgo alto",
}


def asignar_riesgo(vol_5, vol_3, tramos=TRAMOS_RIESGO):
    vol = vol_5 if not pd.isna(vol_5) else vol_3

    if pd.isna(vol):
        return np.nan

    for (a, b), etiqueta in tramos.items():
        if a <= vol < b:
            return etiqueta
    return np.nan


# --------------------------------------------------------------------------- #
#  Proyección: qué PUEDE pasar con la cartera, no qué va a pasar
# --------------------------------------------------------------------------- #

def ventanas_anualizadas(nav: pd.Series, anios=(1, 3, 5, 10)) -> list:
    """El crecimiento anualizado de una serie según la ventana que se mire.

    Está para enseñar lo mucho que cambia la respuesta según el trozo de
    historia que se elija: es el motivo de que un CAGR suelto no valga como
    proyección.
    """
    nav = nav.dropna()
    if len(nav) < 2:
        return []

    fin, v_fin = nav.index[-1], float(nav.iloc[-1])
    fuera = []

    for n in anios:
        corte = fin - pd.DateOffset(years=n)
        antes = nav.loc[:corte]
        # Sin dato cerca del corte no hay ventana: el fondo no llega hasta ahí.
        if antes.empty or (corte - antes.index[-1]).days > 40:
            continue
        fuera.append(_ventana(f"{n} año" + ("s" if n > 1 else ""),
                              antes.index[-1], float(antes.iloc[-1]), fin, v_fin))

    fuera.append(_ventana("Todo", nav.index[0], float(nav.iloc[0]), fin, v_fin))
    return fuera


def _ventana(etiqueta, f0, v0, fin, v_fin) -> dict:
    anios = (fin - f0).days / 365.25
    return {
        "ventana": etiqueta,
        "desde": f0.strftime("%Y-%m-%d"),
        "anualizado": (v_fin / v0) ** (1 / anios) - 1 if anios > 0 and v0 > 0 else np.nan,
        "total": v_fin / v0 - 1 if v0 > 0 else np.nan,
    }


def ventanas_moviles(nav: pd.Series, anios: int = 5) -> dict | None:
    """Todas las ventanas de `anios` años que la serie ha vivido de verdad.

    Una por cada día de arranque posible. Es la dispersión real, sin modelo
    ninguno: lo peor y lo mejor que le ha pasado de verdad a esta cartera.
    """
    nav = nav.dropna()
    if len(nav) < 2:
        return None

    idx, val = nav.index, nav.to_numpy()
    destino = idx + pd.DateOffset(years=anios)
    pos = idx.searchsorted(destino)

    r = [
        (val[p] / val[i]) ** (1 / anios) - 1
        for i, p in enumerate(pos)
        if p < len(idx) and abs((idx[p] - destino[i]).days) <= 5 and val[i] > 0
    ]
    if not r:
        return None

    r = np.sort(np.array(r))
    return {"anios": anios, "n": len(r), "peor": float(r[0]),
            "mediana": float(np.median(r)), "mejor": float(r[-1])}


def caminos_bootstrap(nav: pd.Series, meses: int = 120, n: int = 1000,
                      bloque: int = 6, semilla: int = 7):
    """`n` futuros posibles, remuestreando la propia historia de la cartera.

    Se barajan tiras de `bloque` meses seguidos, no meses sueltos: las malas
    rachas vienen encadenadas, y mezclarlas de una en una haría parecer la
    cartera bastante más tranquila de lo que es.

    Devuelve una matriz (n, meses) de retornos mensuales. La semilla es fija
    para que dos ejecuciones seguidas del informe den lo mismo.
    """
    m = cierre_mensual(nav.dropna()).pct_change().dropna()
    if len(m) < bloque * 3:
        return None

    r = m.to_numpy()
    rng = np.random.default_rng(semilla)
    n_bloques = int(np.ceil(meses / bloque))
    inicio = rng.integers(0, len(r) - bloque + 1, size=(n, n_bloques))
    idx = inicio[:, :, None] + np.arange(bloque)
    return r[idx].reshape(n, -1)[:, :meses]
