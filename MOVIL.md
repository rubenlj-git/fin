# Investia · Catálogo y experiencia móvil

Revisión del 12 de diciembre de 2026. La versión autónoma se abre en [Finanzas.html](salida/Finanzas.html) después de generar los archivos. La versión web se genera en `salida/publicar/`. Ambas parten de las mismas plantillas.

## Cómo usar Análisis

En pantallas de menos de 700 píxeles, la barra inferior cambia entre tres vistas.

- **Fondos** muestra seis tarjetas por página. Pulsa el nombre para abrir la ficha y el botón + para destacar el fondo. Al ordenar, se ordena el conjunto antes de dividirlo en páginas. El botón «Ver tabla» conserva el acceso a la vista completa, que puede necesitar desplazamiento lateral.
- **Comparar** recoge hasta diez destacados, incluidos los que pertenezcan a otras categorías. Con dos o más, los selectores Fondo A y Fondo B permiten contrastar las mismas métricas en dos columnas. «Ver todos» vuelve al conjunto de tarjetas y «Por parejas» recupera las dos columnas. El gráfico conserva el conjunto completo de destacados. El período del gráfico se elige por separado de los plazos indicados en las cifras.
- **Gráficos** reúne riesgo y rentabilidad, correlaciones y fondos rezagados. Las dos últimas secciones se despliegan a demanda en móvil. El universo de las correlaciones depende de los filtros de Análisis.

«Filtros» despliega universo, ámbito, horizonte y nivel de riesgo. Los cambios se aplican al elegirlos. «Ver resultados» cierra el panel. «Columnas» permite elegir al menos una métrica y restablecer las iniciales. La selección de columnas es independiente para cada grupo y formato. En escritorio se mantienen las tablas y el acceso a Comparar junto a los filtros.

El navegador guarda filtros, períodos y columnas en `finanzas-analisis-v1`. La página, el orden, la pareja y los destacados manuales se guardan por separado. El menú «☰» permite restablecer la vista. Consulta la [guía de funciones A–D](GUIA-FUNCIONES.md) para ver qué se conserva y cómo borrarlo.

## Backtest y accesibilidad

«Simular una cartera» es el primer desplegable de Backtest y también se abre desde «☰». Se puede duplicar un modelo, cargar la cartera actual o importar una comparativa. En el móvil los resultados de los modelos se leen en bloques y la composición se consulta eligiendo una cartera. Los cambios de pesos se aplican a la simulación.

Los enlaces de fondos admiten teclado. La ficha se abre como diálogo modal con foco inicial en Cerrar. Tab y Mayús+Tab recorren sus controles, Escape la cierra y devuelve el foco. Se ha aumentado el contraste del texto secundario en ambos temas.

## Ampliación a 750 referencias

El catálogo activo contiene 696 ISIN, 53 símbolos y EUR. La selección incluye las 200 referencias iniciales, las 60 de la primera ampliación y 351 altas con ficha y moneda EUR verificadas. Hay dos tandas de 100 y 250 y una reposición por la baja de Hamco. El campo `lote` permite distinguirlas. La reposición mantiene el tamaño del catálogo y no sustituye al antiguo fondo en ninguna cartera. El número visible depende de las series disponibles.

Se eligieron clases con datos de tres años, gastos informados y cotización reciente en diciembre de 2026, distribuidas entre 16 categorías. El catálogo incluye clases institucionales. La disponibilidad para contratar cada clase depende de la entidad. Las altas modifican el conjunto utilizado para calcular medianas y notas relativas.

La [CNMV](https://www.cnmv.es/portal/consultas/datosentidad?lang=es&nif=V04911202) registró la baja de ES0141116030 el 19/12/2025. Se conserva en [bajas.csv](config/bajas.csv). La SICAV luxemburguesa sigue separada. El identificador LU2813189938 corresponde a [Fidelity Global Defensive Equity A-ACC-Euro](https://www.fidelityinternational.com/FILPS/Documents/es/current/mf.es.xx.LU2813189938.pdf). Su histórico y el de [iShares CBUX en Xetra](https://markets.ft.com/data/etfs/tearsheet/historical?s=CBUX:GER:EUR) proceden de Financial Times en euros. Para [Fon Fineco A](https://www.quefondos.com/es/fondos/ficha/index.html?isin=ES0137398006) se conservan cierres mensuales y los valores liquidativos observados desde el alta. Las caídas y la volatilidad calculadas sobre datos espaciados pueden estar infravaloradas.

Las gestoras y comisiones son una consulta del 12/12/2026, independiente del robot de precios. En cada fila se identifica la fuente mediante `fuente_costes` o el enlace de Finect. No se asigna un gasto corriente a partir de una comisión de gestión o un TER. En SCOR Senior Euro Loans y Fon Fineco A solo figura la gestión. Las fichas señalan las comisiones de gestión superiores al gasto corriente declarado y las estimaciones conocidas.

## Primera ampliación y pruebas anteriores

Se han añadido 36 fondos y 24 ETF en [config/fondos.csv](config/fondos.csv). El fichero pasa de 340 a 400 claves, incluido el efectivo y los símbolos de bolsa. De las altas, 45 tienen enlace de Finect y 14 tienen símbolo de Yahoo. **ES0137398006** queda sin proveedor a la espera de una fuente para esa clase. Para activarlo, completar su fila con una fuente compatible cuando esté disponible.

La generación omite las series sin precios. Una alta tampoco incorpora automáticamente el activo a la selección ni a las carteras modelo. Para localizar un fondo nuevo con precios, elegir el ámbito «Todos» y la categoría adecuada o buscar el ISIN. Al cambiar los integrantes de una categoría pueden cambiar sus medianas, notas relativas y los tramos estimados de las simulaciones.

## Mantenimiento y pruebas

| Archivo | Responsabilidad |
| --- | --- |
| `web/js/05-analisis.js` | Vistas, filtros y coordinación de destacados |
| `web/js/05-vistas.js` | Preferencias, ordenación, paginación, tarjetas, columnas y comparador por parejas |
| `web/js/04-backtest.js` | Simulador, composición por cartera y buscador de destacados |
| `web/js/01-comun.js` | Etiquetas para leer las celdas en móvil |
| `web/plantilla.html`, `web/js/07-ficha.js`, `web/js/08-buscador.js` | Diálogo, enlaces, gestión del foco y atajos |
| `web/js/09-arranque.js`, `web/estilos.css` | Recuperación de preferencias, disposición y contraste |

Para regenerar desde la raíz con las dependencias del proyecto instaladas, ejecutar `python python/informe.py -w salida/publicar`. El generador concatena los archivos de `web/js/` en orden. Los resultados son locales y están excluidos de Git.

### Comprobaciones realizadas en navegador

- En un marco de 390 × 844, el primer listado con tres métricas y 124 resultados midió 1.567 píxeles de alto frente a los 11.658 de la vista anterior. La medición corresponde al primer diseño de tarjetas. La altura varía con el contenido y las métricas.
- Se pasó de los resultados 1–6 a 7–12, se añadió un cuarto destacado y se recuperó la columna Sharpe tras recargar.
- A 320 píxeles, la tabla por parejas ocupó los 281 píxeles útiles sin desbordamiento horizontal. Cambiar el fondo B mantuvo el A. También se probó la vista de 390 píxeles.
- Se abrió el simulador y se recorrió una ficha con Tab, Mayús+Tab y Escape, con retorno al enlace de origen.
- La compilación local con datos hasta el 09/12/2026 incluyó 338 series. Las 62 claves sin precio en esa copia incluyen las 60 altas. La descarga de producción se ejecuta en GitHub Actions.

### Para la siguiente revisión

1. Confirmar la cobertura efectiva tras la actualización de precios y resolver los ISIN pendientes sin sustituirlos por clases diferentes.
2. Probar en iOS y Android físicos, con teclado virtual, rotación, texto ampliado y temas claro y oscuro. Revisar también el cambio entre tarjetas y tabla, los filtros con cartera cargada y la navegación de escritorio.
3. Mantener como criterios de regresión que la página no se ensanche al añadir una métrica, que se pueda salir de la ficha con teclado y que los datos de las tarjetas coincidan con los de la tabla bajo los mismos filtros.

Cada envío a `main` activa [Publicar la web](.github/workflows/publicar.yml). El proceso intenta descargar cotizaciones, guarda los cambios de precios y códigos si procede, genera los archivos y despliega GitHub Pages. Puede publicarse una interfaz nueva aunque falten cotizaciones. Revisar el paso de precios además del resultado final del despliegue.
