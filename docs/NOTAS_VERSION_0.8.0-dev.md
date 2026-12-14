# Psiquikam Risk 0.8.0-dev

## Rediseño visual del espacio de trabajo (misma función, misma información)

- **Sistema de diseño unificado** (`frontend/src/style.css`, reescrito por completo): variables de color, tipografía y radios compartidas por toda la aplicación; tipografía del sistema (sin fuentes externas, coherente con la política de cero peticiones de red); tarjetas con más aire, sombras suaves y bordes redondeados; tablas con cebra, encabezados compactos y números tabulares.
- **Jerarquía visual clara en el expediente**: cabecera de bienvenida en degradado con el estado del consentimiento, cinta de modo (local/servidor) en pastilla con icono, navegación por secciones con iconos y **resaltado de la sección activa** al desplazarse, y tarjetas de resumen (perfil, observaciones, condiciones, antecedentes) con icono y cifra destacada.
- **Menos densidad de texto, sin perder contenido**: los párrafos técnicos y legales largos (notas del modelo SCORE2, procedencia de variables de la estimación, interpretación y limitaciones, detalles de la carga sintética) pasan a plegables `<details>` accesibles, cerrados por omisión y abribles por quien los necesite. Todos los textos se conservan literalmente; solo cambia su presentación.
- **Acceso reorganizado**: conmutador segmentado «Iniciar sesión / Crear cuenta» y aviso de modo con icono; la calculadora abierta mantiene su puerta de entrada y su botón flotante, ahora con degradado de marca.
- **Privacidad agrupada**: las tres acciones de datos (vaciar expediente, retirar consentimiento, eliminar cuenta y datos) viven ahora en un solo panel «Privacidad y control de tus datos», con icono por acción y los mismos textos y garantías.
- **Iconografía propia en línea** (`frontend/src/components/ui.tsx`): iconos vectoriales SVG que heredan el color del texto; sin bibliotecas externas ni peticiones de red. `Collapsible` encapsula los plegables con flecha giratoria y estados de foco/hover.
- **Purga de caché PWA v8** (`frontend/public/sw.js`): al actualizar, los navegadores retiran la interfaz anterior en lugar de retenerla (la causa raíz del síntoma «Vercel no refleja los cambios» de versiones previas).
- Responsive afinado (puntos de corte 960/820/780/560), foco visible consistente en toda la interfaz y `theme-color` alineado con la marca.

## Qué no cambia

- Ningún texto visible, mensaje de validación, flujo, cálculo o garantía de privacidad se modifica: los modelos, la doble vía de prevención (primaria/secundaria), los avisos y la suite E2E serverless (96 comprobaciones, verificadas tras el rediseño) permanecen intactos. La paridad local/servidor/Flask y las validaciones numéricas de los motores no se tocan.
