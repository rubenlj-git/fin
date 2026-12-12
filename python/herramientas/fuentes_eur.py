"""Series en EUR de clases sin ficha válida en el proveedor habitual."""

import html
import json
import math
import re
from datetime import datetime, timezone

import pandas as pd
import requests


# Vinculación por clase y mercado. CBUX cotiza en EUR en Xetra.
FT = {
    "IE000CK5G8J7": ("etfs", "CBUX:GER:EUR", "787881120", "iShares Global Infrastructure UCITS ETF USD (Acc)"),
    "LU2813189938": ("funds", "LU2813189938:EUR", "884052165", "Global Defensive Equity Fund A-Acc-EUR"),
}
FINECO = "ES0137398006"
MESES = "January February March April May June July August September October November December".split()


def serie(isin, valores):
    if len(valores) < 2 or any(not math.isfinite(p) or p <= 0 for p in valores.values()):
        raise ValueError(f"{isin}: serie vacía, insuficiente o con precios no válidos")
    s = pd.Series(valores, name=isin).sort_index()
    s.index = pd.DatetimeIndex(s.index, name="date")
    if s.index.max().date() > datetime.now(timezone.utc).date():
        raise ValueError(f"{isin}: fecha futura")
    return s.to_frame()


def leer_ft(isin, ficha, tabla):
    _, simbolo, xid, nombre = FT[isin]
    texto = html.unescape(ficha)
    if nombre not in texto or not re.search(
        rf'"xid":"{xid}","assetClass":"(?:ETF|Fund)","symbol":"{re.escape(simbolo)}"', texto
    ):
        raise ValueError(f"{isin}: la ficha no corresponde a la clase en EUR")
    datos = {}
    filas = re.findall(r"<tr[^>]*>(.*?)</tr>", tabla, re.S)
    for fila in filas:
        celdas = re.findall(r"<td[^>]*>(.*?)</td>", fila, re.S)
        fecha = re.search(r">\w+, (\w+) (\d+), (\d{4})<", celdas[0])
        if not fecha or len(celdas) < 5:
            raise ValueError(f"{isin}: formato de cotización desconocido")
        mes, dia, anio = fecha.groups()
        datos[datetime(int(anio), MESES.index(mes)+1, int(dia))] = float(celdas[4].replace(",", ""))
    return serie(isin, datos)


def leer_quefondos(ficha):
    titulo = re.search(r"<title>(.*?)</title>", ficha, re.S)
    if not titulo or FINECO not in titulo[1] or "FI A" not in titulo[1]:
        raise ValueError("No se reconoce la clase A de Fon Fineco")
    texto = " ".join(html.unescape(re.sub("<[^>]+>", " ", ficha)).split())
    vl = re.search(r"Valor liquidativo:\s*([\d,]+) EUR.*?Fecha:\s*(\d{2}/\d{2}/\d{4})", texto)
    graf = re.search(r"var fondo\s*=\s*(\[.*?\]);", ficha, re.S)
    if not vl or not graf:
        raise ValueError("Falta el valor liquidativo en euros o su histórico")
    corte = datetime.strptime(vl[2], "%d/%m/%Y")
    # El gráfico etiqueta su último punto con la fecha de consulta. Para el
    # último VL manda la fecha de la ficha. Solo se toman meses ya cerrados.
    valores = {}
    for fecha, precio in json.loads(graf[1]):
        fecha = datetime.strptime(fecha, "%m/%d/%Y")
        if fecha < corte.replace(day=1) and pd.Timestamp(fecha).is_month_end:
            valores[fecha] = float(precio)
    valores[corte] = float(vl[1].replace(",", "."))
    return serie(FINECO, valores)


def descargar_eur(isin):
    def obtener(url, **params):
        r = requests.get(url, params=params, timeout=30)
        r.raise_for_status()
        return r

    if isin == FINECO:
        return leer_quefondos(obtener("https://www.quefondos.com/es/fondos/ficha/index.html", isin=isin).text)
    tipo, simbolo, xid, _ = FT[isin]
    raiz = "https://markets.ft.com/data/"
    ficha = obtener(f"{raiz}{tipo}/tearsheet/historical?s={simbolo}").text
    tabla = obtener(raiz+"equities/ajax/get-historical-prices", startDate="2015/01/01",
                    endDate=datetime.now(timezone.utc).strftime("%Y/%m/%d"), symbol=xid).json()
    return leer_ft(isin, ficha, tabla["html"])
