# Notas de versión — Psiquikam Risk 0.3.2-dev

**Tipo de entrega:** mejora de presentación del informe y refuerzo de la demostración de aislamiento, exclusivamente con datos sintéticos.
**Base:** `0.3.1-dev`.

## Informe PDF

- El botón de informe genera una vista independiente, en lugar de imprimir el DOM completo de la aplicación.
- El documento se construye a partir de la instantánea inmutable del cálculo seleccionado en el historial.
- Incluye identificación del modelo y versión, resultado, horizonte, fecha, identificador del cálculo, variables de entrada y contexto declarado, factor de recalibración y limitaciones.
- Se incorpora diseño A4 compacto, con estilos específicos de impresión para evitar que el expediente completo o el historial se impriman junto al resultado.
- Se informa al usuario que debe seleccionar «Guardar como PDF» y desactivar encabezados y pies del navegador en el diálogo de impresión.
- Se maneja el bloqueo de ventanas emergentes con un mensaje visible en la aplicación.

## Aislamiento del historial

- Se añade una prueba de API con dos cuentas sintéticas que comprueba que cada usuario solo obtiene sus propios cálculos.
- La prueba también intenta alterar el resultado mediante un parámetro `user_id` en la URL y comprueba que el servidor sigue limitando el historial al usuario autenticado.

## Limitaciones

- El informe es una salida documental de demostración; no representa un certificado clínico ni habilita uso asistencial.
- La generación utiliza el diálogo de impresión del navegador para guardar el documento como PDF. El navegador puede añadir encabezados o pies si el usuario no los desactiva en sus opciones de impresión.
- El conjunto de pruebas API requiere el entorno PostgreSQL de pruebas definido por el proyecto.
