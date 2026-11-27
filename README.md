# Navi3D

Un prototipo web de navegación con mapa 3D estilo Tesla y reportes de la comunidad estilo Waze, hecho con Mapbox GL JS v3 (estilo Standard).

## Qué hace
- Muestra el mapa 3D con edificios y luz de día, atardecer o noche, y la capa de tráfico en vivo.
- Busca direcciones en Chile o deja elegir un punto tocando el mapa.
- Calcula rutas con tráfico (`driving-traffic`), ofrece alternativas y colorea cada tramo según la congestión.
- Navega con el GPS del teléfono: banner de maniobra, voz en español, límite de velocidad y recálculo si te sales de la ruta.
- Tiene un modo **Simular** que recorre la ruta solo (x1, x2, x4), para probar la app sin manejar.
- Permite reportar accidentes, policía, peligros, tacos, obras y cámaras. Al pasar por un reporte, la app pregunta «¿Sigue ahí?».

## Límites del prototipo
- Los reportes se guardan solo en el teléfono (localStorage). Para compartirlos entre usuarios hace falta un backend (Supabase), que es el siguiente paso del plan.
- En cada ruta aparecen 3 reportes de ejemplo para la demo, marcados como tales.

## Configuración
Pega tu token público de Mapbox (`pk.…`) en `config.js`, o déjalo vacío para que la app lo pida en pantalla. Conviene restringir el token a la URL de GitHub Pages en account.mapbox.com.
