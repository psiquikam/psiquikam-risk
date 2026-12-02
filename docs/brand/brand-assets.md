# Identidad visual de Psiquikam Risk

## Fuente de marca

Los SVG de `frontend/public/brand/` son los archivos fuente entregados para esta integración. Se conservan sin redibujar ni alterar sus trazados. La identidad horizontal se utiliza en la interfaz y en los informes; el símbolo aislado se conserva para aplicaciones que requieran una marca compacta.

## Aplicación

- `psiquikam-risk-horizontal.svg`: encabezados de inicio de sesión y expediente.
- `psiquikam-icono.svg`: favicon y base de los íconos PWA de propósito general.
- `psiquikam-icono-maskable.svg`: base del ícono PWA maskable.
- `psiquikam-p-negra.svg`: símbolo monocromo aislado, conservado como recurso.
- `psiquikam-risk-wordmark.svg` y `psiquikam-risk-wordmark-blanco.svg`: nombre de marca sin símbolo.
- `psiquikam-risk-horizontal-blanco.svg`: variante horizontal blanca con fondo oscuro.

Los PNG de `frontend/public/icons/` se generan a partir de los SVG entregados para los tamaños requeridos por navegadores y PWA. El manifiesto diferencia explícitamente los íconos `any` y `maskable`.

## Caché y reportes

El service worker cambia de versión para invalidar los íconos anteriores y precargar los nuevos recursos de marca. El informe PDF incorpora el SVG horizontal como contenido embebido para no depender de una ruta externa al abrir o imprimir el documento.

## Restricción de uso

No cambiar proporciones, trazados ni colores de los originales sin una nueva versión aprobada de la identidad visual.
