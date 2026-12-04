# Tribuna (demo)

Demo de concepto de boletería para estadios venezolanos: eliges una zona sobre la vista aérea del estadio, escoges tu asiento y ves el terreno desde ahí antes de pagar.

- Sitio: https://tribuna.qiuagency.com
- Es una demostración. Los equipos, el partido y los precios son inventados; no se venden boletos ni se procesan pagos.
- Las imágenes del estadio son recreaciones generadas con inteligencia artificial.
- Sitio estático: no necesita compilación para publicarse.

## Páginas

| Ruta | Qué es |
| --- | --- |
| `/` | La demo: recorrido guiado por el scroll y taquilla. |
| `/?estadio=clave` o `/clave` | La misma demo con el nombre, las zonas, los precios y el color de un estadio. |
| `/estadios.html` | Los 8 estadios de la LVBP con su enlace de demo y su portal. |
| `/portal/?estadio=clave` | Portal del estadio (demo): ventas, cobros por Pago Móvil, Zelle y USDT, conciliación, cortes y CSV. |
| `/portero/?estadio=clave` | Modo portero (demo, PIN 2468): escanea el QR del boleto, compara la cédula y deja pasar. Funciona sin señal. |

Claves: `monumental`, `luis-aparicio`, `antonio-herrera`, `jose-bernardo-perez`, `chico-carrasquel`, `nueva-esparta`, `la-guaira`, `jose-perez-colmenares`.

## Boletos nominativos y modo portero

- En la taquilla cada puesto lleva el nombre y la cédula de quien entra. El boleto es un QR firmado (`boletos.js`): si alguien cambia el nombre, la cédula, la zona o el asiento, la firma deja de cuadrar.
- En la puerta (`/portero/`) el portero escanea el QR con la cámara (BarcodeDetector o, si el teléfono no lo tiene, jsQR), compara la cédula con el documento y deja pasar. Si no coincide, no pasa: el boleto no se puede revender ni pasar a otra persona.
- Cada boleto entra una sola vez. Si el QR no se lee, el portero escribe el código corto del boleto (16 caracteres) y la cédula del documento.
- Funciona sin señal: el service worker guarda la página y las librerías de QR (versión fija y con SRI).
- **Demo:** la firma se hace en el navegador con una clave fija y las entradas se guardan solo en ese teléfono. En producción la firma la hace el servidor al confirmarse el pago y las entradas se cruzan entre todas las puertas.

## Pasarela de pago del cliente

Un estadio puede cobrar también con su propia pasarela (tarjetas, banco o procesador propio). Se declara en `estadios.js` con el campo `pasarela` y la taquilla la ofrece como un método más:

```js
pasarela: {n: 'Nombre que ve el comprador', d: 'Descripción corta',
           url: 'https://pagos.cliente.com/checkout?monto={monto}&moneda={moneda}&ref={ref}',
           aviso: '/api/pagos/aviso'}
```

En producción: Tribuna crea la reserva y lleva al comprador a `url` con el monto y la referencia; la pasarela notifica el resultado a `aviso` con una firma HMAC de la clave que comparten; Tribuna verifica la firma, confirma el cobro, emite los boletos y los suma a la conciliación y al corte. El dinero va directo a la cuenta del estadio y Tribuna no guarda datos de tarjetas. En la demo el método se muestra pero no se cobra (ejemplo en `monumental`).

## Añadir o cambiar un estadio

1. Edita `estadios.js`: nombre, ciudad, capacidad, color y nombre y precio de cada una de las 11 zonas.
2. Si es nuevo, añade su clave a la lista de `404.html` (rutas cortas).
3. Vuelve a generar la página de estadios: `node herramientas/generar_estadios.js .`

## Cómo carga el recorrido

- `cuadros/b/` (640 px, WebP, ~3,7 MB en total) llega completo primero, empezando por las paradas.
- Con eso el recorrido ya se puede deslizar; luego se piden cuadros de detalle solo alrededor del punto donde va el scroll, y se sueltan al alejarse:
  `cuadros/hd/` (1920 px, AVIF, reescalados) en pantallas grandes o teléfonos de alta densidad, y `cuadros/` (960 px, WebP) en pantallas pequeñas o navegadores sin AVIF.
- Con ahorro de datos o 2G solo se usa la base; si la red medida es lenta, la ventana de detalle se achica.
- Entre dos cuadros vecinos se funden ambos, así el movimiento se ve continuo.
- Las fotos de la taquilla esperan a que la taquilla esté cerca de la pantalla; en pantallas grandes se usan las versiones `-hd.webp` (2048 px).
- `sw.js` guarda imágenes y cuadros en caché: la segunda visita abre sin volver a descargarlos. Si cambian las imágenes, sube `VERSION` en `sw.js`.

Para rehacer los cuadros: `herramientas/escalar.py` reescala cada cuadro x4 con Real-ESRGAN (ncnn, CPU) y `herramientas/preparar_cuadros.py` genera la base y el HD.

Sitio desarrollado por Qiu Agency, de Qiu Capital Group C.A. RIF: J508801920.
