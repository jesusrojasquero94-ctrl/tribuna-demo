/* Tribuna: boletos nominativos con firma, para validarse en la puerta aunque no haya señal.
   Cada boleto lleva el nombre y la cédula de quien entra y va firmado: si alguien cambia el nombre,
   la cédula, la zona o el asiento, la firma deja de cuadrar y la puerta lo rechaza. En la puerta se
   compara la cédula del boleto con la del documento, así que el boleto no sirve para otra persona.
   Cada boleto entra una sola vez: la puerta guarda los que ya pasaron.

   DEMO: aquí la firma se hace en el navegador con una clave fija. En el sitio real la hace el servidor
   de Tribuna al confirmarse el pago (con una clave que nunca sale de allí) y las entradas de cada
   puerta se sincronizan entre todos los teléfonos de los porteros cuando hay conexión. */
(function(){
  'use strict';
  var PREFIJO = 'TRB1';
  var CLAVE_DEMO = 'tribuna-demo-firma-2026';
  var ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin 0/O ni 1/I, para dictarse sin confusiones
  var claveHmac = null;

  function bytes(s){ return new TextEncoder().encode(s); }
  function texto(b){ return new TextDecoder().decode(b); }
  function b64u(b){ var s = ''; for (var k = 0; k < b.length; k++) s += String.fromCharCode(b[k]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function deB64u(s){
    s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    var t = atob(s), b = new Uint8Array(t.length); for (var k = 0; k < t.length; k++) b[k] = t.charCodeAt(k); return b;
  }
  function base32(b, n){
    var out = '', acc = 0, bits = 0;
    for (var k = 0; k < b.length && out.length < n; k++) { acc = (acc << 8) | b[k]; bits += 8; while (bits >= 5 && out.length < n) { out += ABC[(acc >>> (bits - 5)) & 31]; bits -= 5; } }
    return out;
  }
  function clave(){
    if (!claveHmac) claveHmac = crypto.subtle.importKey('raw', bytes(CLAVE_DEMO), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
    return claveHmac;
  }
  function hmac(s){ return clave().then(function(k){ return crypto.subtle.sign('HMAC', k, bytes(s)); }).then(function(f){ return new Uint8Array(f); }); }
  function iguales(a, b){ if (a.length !== b.length) return false; var d = 0; for (var k = 0; k < a.length; k++) d |= a.charCodeAt(k) ^ b.charCodeAt(k); return d === 0; }

  /* Cédula venezolana: V o E, de 5 a 9 dígitos. Devuelve "V-12345678" o null. */
  function cedula(s){
    var m = String(s || '').toUpperCase().replace(/[\s.]/g, '').match(/^([VE])?-?(\d{5,9})$/);
    return m ? (m[1] || 'V') + '-' + m[2].replace(/^0+/, '') : null;
  }
  function cedulaLegible(c){ var m = String(c).match(/^([VE])-(\d+)$/); return m ? m[1] + '-' + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(c); }
  function enmascarar(c){ var m = String(c).match(/^([VE])-(\d+)$/); return m ? m[1] + '-' + '•'.repeat(Math.max(0, m[2].length - 4)) + m[2].slice(-4) : '••••'; }
  function nuevoId(){ var b = new Uint8Array(5); crypto.getRandomValues(b); return base32(b, 8); }
  function grupos(s){ return s.replace(/(.{4})(?=.)/g, '$1-'); }

  /* Código corto para escribirlo a mano si la cámara falla: id del boleto + 8 caracteres de firma.
     La firma corta une el boleto con la cédula y el estadio, así que el portero lo valida pidiendo la cédula. */
  function firmaCorta(id, c, e){ return hmac('corto|' + id + '|' + c + '|' + e).then(function(f){ return base32(f, 8); }); }

  /* datos: {e: estadio, p: partido, z: zona, zn: nombre de zona, a: asiento, n: nombre, c: cédula} */
  function emitir(datos){
    var d = {i: nuevoId(), e: datos.e || 'demo', p: datos.p || '', z: datos.z || '', zn: datos.zn || '', a: datos.a || '', n: String(datos.n || '').trim(), c: cedula(datos.c)};
    if (!d.n || !d.c) return Promise.reject(new Error('Falta el nombre o la cédula del titular'));
    var cuerpo = b64u(bytes(JSON.stringify(d)));
    return Promise.all([hmac(PREFIJO + '.' + cuerpo), firmaCorta(d.i, d.c, d.e)]).then(function(r){
      return {datos: d, codigo: PREFIJO + '.' + cuerpo + '.' + b64u(r[0].slice(0, 12)), corto: grupos(d.i + r[1])};
    });
  }

  /* Lee el contenido de un QR. Responde {estado: 'valido' | 'falso' | 'ajeno', datos} */
  function leer(codigo){
    var partes = String(codigo || '').trim().split('.');
    if (partes.length !== 3 || partes[0] !== PREFIJO) return Promise.resolve({estado: 'ajeno'});
    var d;
    try { d = JSON.parse(texto(deB64u(partes[1]))); } catch (e) { return Promise.resolve({estado: 'falso'}); }
    return hmac(PREFIJO + '.' + partes[1]).then(function(f){
      return iguales(b64u(f.slice(0, 12)), partes[2]) && d && d.i && d.c ? {estado: 'valido', datos: d} : {estado: 'falso', datos: d};
    });
  }

  /* Valida un código corto escrito a mano contra la cédula que muestra la persona. */
  function leerCorto(corto, cedulaDoc, estadio){
    var s = String(corto || '').toUpperCase().replace(/[^0-9A-Z]/g, ''), c = cedula(cedulaDoc);
    if (s.length !== 16 || !c) return Promise.resolve({estado: 'ajeno'});
    var id = s.slice(0, 8);
    return firmaCorta(id, c, estadio || 'demo').then(function(f){
      return iguales(f, s.slice(8)) ? {estado: 'valido', manual: true, datos: {i: id, e: estadio || 'demo', c: c}} : {estado: 'falso'};
    });
  }

  /* QR en SVG con la librería qrcode-generator (window.qrcode). */
  function qrSvg(contenido, titulo){
    if (!window.qrcode) return '';
    var q = window.qrcode(0, 'M'); q.addData(contenido, 'Byte'); q.make();
    var n = q.getModuleCount(), m = 4, h = '<svg viewBox="0 0 ' + (n + 2 * m) + ' ' + (n + 2 * m) + '" role="img" aria-label="' + (titulo || 'Código QR del boleto') + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#0B1830" d="';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) h += 'M' + (x + m) + ' ' + (y + m) + 'h1v1h-1z';
    return h + '"/></svg>';
  }

  /* Registro de la puerta en este teléfono: boletos que ya entraron y rechazos. */
  function registro(estadio){
    var k = 'tribuna-puerta:' + (estadio || 'demo'), r = null;
    try { r = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) {}
    r = r && r.entradas ? r : {entradas: {}, eventos: []};
    r.guardar = function(){ try { localStorage.setItem(k, JSON.stringify({entradas: r.entradas, eventos: r.eventos.slice(0, 200)})); } catch (e) {} };
    r.anotar = function(ev){ ev.t = Date.now(); r.eventos.unshift(ev); if (ev.tipo === 'entra' && ev.i) r.entradas[ev.i] = {t: ev.t, puerta: ev.puerta, n: ev.n}; r.guardar(); };
    r.borrar = function(){ r.entradas = {}; r.eventos = []; r.guardar(); };
    return r;
  }

  /* Librerías de QR: se piden solo cuando hacen falta, fijadas a una versión y con su huella (SRI).
     El service worker las guarda para que la puerta funcione sin señal. */
  var LIBS = {
    generar: {url: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', sri: 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k', listo: function(){ return !!window.qrcode; }},
    leer: {url: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', sri: 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx', listo: function(){ return !!window.jsQR; }}
  };
  var pedidas = {};
  function cargar(nombre){
    var L = LIBS[nombre];
    if (L.listo()) return Promise.resolve();
    if (!pedidas[nombre]) pedidas[nombre] = new Promise(function(ok, mal){
      var s = document.createElement('script'); s.src = L.url; s.integrity = L.sri; s.crossOrigin = 'anonymous'; s.async = true;
      s.onload = function(){ L.listo() ? ok() : mal(new Error('No cargó ' + nombre)); };
      s.onerror = function(){ delete pedidas[nombre]; mal(new Error('No cargó ' + nombre)); };
      document.head.appendChild(s);
    });
    return pedidas[nombre];
  }

  window.TribunaBoletos = {emitir: emitir, leer: leer, leerCorto: leerCorto, cedula: cedula, cedulaLegible: cedulaLegible, enmascarar: enmascarar, qrSvg: qrSvg, registro: registro, cargar: cargar, LIBS: LIBS};
})();
