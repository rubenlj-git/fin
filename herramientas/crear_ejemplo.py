"""Crea la cartera de ejemplo: una cartera ficticia de 10.000 €.

    python herramientas/crear_ejemplo.py

Escribe ejemplo/cartera.csv, la que carga el botón "Probar con la cartera de
ejemplo" de la web. Usa los pesos de una de las carteras modelo
(datos/carteras_modelo.csv; por defecto la Equilibrada, columna Cartera_3) y
compra cada fondo al valor liquidativo real de la fecha de compra, así que las
participaciones y el coste medio cuadran con los precios de datos/NAV.json.

La historia ficticia:
  · 02/01/2023  se invierten 10.000 € con los pesos de la cartera modelo.
  · Un fondo que aún no existía ese día se compra el primer día que tiene
    precio, con la parte que le toca.

    python herramientas/crear_ejemplo.py --modelo Cartera_2 --importe 5000
"""

import argparse
import sys
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / "datos"
sys.path.insert(0, str(RAIZ / "src"))

from lectura import leer_csv  # noqa: E402

FECHA_COMPRA = "2023-01-02"
LIQUIDEZ = "EUR"


def main(modelo: str, importe: float) -> None:
    nav = pd.read_json(DATOS / "NAV.json", orient="records")
    nav = nav.drop(columns="_updated", errors="ignore").set_index("date")
    nav.index = pd.to_datetime(nav.index)
    nav = nav.sort_index()
    nav[LIQUIDEZ] = 1.0

    catalogo = leer_csv(DATOS / "fondos.csv", obligatorias=["isin"])
    nombres = dict(zip(catalogo["isin"], catalogo["nombre_fondo"]))
    nombres[LIQUIDEZ] = "Liquidez"

    modelos = pd.read_csv(DATOS / "carteras_modelo.csv", sep=";", encoding="utf-8-sig").set_index("isin")
    if modelo not in modelos.columns:
        sys.exit(f"No hay una columna {modelo!r} en carteras_modelo.csv: {', '.join(modelos.columns)}")
    pesos = modelos[modelo].dropna()
    pesos = pesos[pesos > 0] / pesos[pesos > 0].sum()

    filas, sin_precio = [], []
    for isin, w in pesos.items():
        precios = nav[isin].dropna() if isin in nav else pd.Series(dtype=float)
        if precios.empty:
            sin_precio.append(isin)
            continue
        # El último precio hasta la fecha de compra o, si el fondo es posterior, el primero que tiene.
        antes = precios.loc[:FECHA_COMPRA]
        fecha, vl = (antes.index[-1], antes.iloc[-1]) if len(antes) else (precios.index[0], precios.iloc[0])
        euros = importe * w
        filas.append((isin, round(euros / vl, 4), round(float(vl), 4), nombres.get(isin, ""), fecha.date(), euros))
    if sin_precio:
        sys.exit(f"Sin precios en NAV.json: {', '.join(sin_precio)}")

    cartera = pd.DataFrame([f[:4] for f in filas], columns=["isin", "participaciones", "coste_medio", "nombre"])
    ruta = RAIZ / "ejemplo" / "cartera.csv"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    cartera.to_csv(ruta, sep=";", index=False, encoding="utf-8-sig")

    print(f"{ruta.relative_to(RAIZ)}  ·  {len(cartera)} posiciones  ·  pesos de {modelo}")
    for isin, _, _, nombre, fecha, euros in filas:
        if fecha > pd.Timestamp(FECHA_COMPRA).date():
            print(f"  {nombre or isin}: comprado el {fecha:%d/%m/%Y} ({f'{euros:,.0f}'.replace(',', '.')} €), su primer precio")
    print(f"Invertido en total: {importe:,.0f} €".replace(",", "."))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Crea la cartera de ejemplo.")
    ap.add_argument("--modelo", default="Cartera_3", help="columna de carteras_modelo.csv (por defecto Cartera_3, la Equilibrada)")
    ap.add_argument("--importe", type=float, default=10000, help="euros invertidos (por defecto 10.000)")
    a = ap.parse_args()
    main(a.modelo, a.importe)
