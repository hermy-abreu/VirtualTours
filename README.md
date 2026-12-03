# VirtualTours

PWA en español para crear, editar y visualizar recorridos panorámicos 360° de casas, edificios y lugares visitados. La aplicación usa Pannellum y se sirve como archivos estáticos.

## Ejecutar

Requiere Node.js 22 o posterior.

```sh
npm ci
npm test
npm run build
npm run preview
```

Abre [http://localhost:4173/VirtualTours/](http://localhost:4173/VirtualTours/). La compilación está en `dist/`. El servidor de previsualización se usa durante el desarrollo. GitHub Pages sirve directamente el resultado de la compilación.

## Crear un recorrido

1. Exporta desde Insta360 Studio o la app Insta360 como vídeo 360° equirectangular 2:1 en MP4. H.264 ofrece mayor compatibilidad de reproducción. El navegador comprueba que puede leer el archivo y que mide al menos 512 píxeles de ancho.
2. En **Crear recorrido**, introduce el título, la descripción, el tipo y una portada opcional.
3. En **Espacios del recorrido**, sube los vídeos 360° directamente, ponles nombre y ordénalos. También puedes seguir usando fotos panorámicas JPEG, PNG o WebP.
4. En **Conexiones**, elige el espacio de destino, pulsa **Añadir punto** y selecciona su posición en la panorámica.
5. Abre el visor o publica el recorrido localmente para encontrarlo en **Explorar**.

## Joysticks del visor de vídeo

Activa **Silencio** al subir un vídeo para reproducirlo sin audio. También puedes cambiarlo desde **Espacios del recorrido** para cada vídeo. El ajuste se conserva al exportar el recorrido y no modifica el MP4 original. El retroceso siempre es silencioso.

- Mantén el **joystick izquierdo** hacia arriba para avanzar por la grabación o hacia abajo para retroceder. Al soltarlo se fija el fotograma mostrado.
- Usa el **joystick derecho** o arrastra sobre la panorámica para orientar la vista sin avanzar el vídeo. En escritorio puedes enfocar cada joystick con Tab y mantener las flechas.
- Los controles aparecen en el visor de vídeo de los recorridos existentes y nuevos, incluso en pantalla completa. Si el navegador bloquea el avance con audio, el visor vuelve a intentarlo en silencio.
- Cuando hay una nueva versión instalada, recarga la página o cierra y vuelve a abrir la PWA. Los vídeos guardados en IndexedDB siguen disponibles.

Los borradores, vídeos y fotos se guardan con IndexedDB en el dispositivo y perfil del navegador donde se crearon. La capacidad está sujeta a la cuota y política del navegador. **Exportar archivo** genera una copia que puedes guardar o enviar. Para clips largos o de alta resolución, usa **Descargar MP4** en Espacios del recorrido para recuperar cada original sin convertirlo o envolverlo en JSON. El destinatario de una exportación JSON puede abrirla mediante **Mis recorridos → Importar archivo**.

## GitHub Pages y enlaces públicos

En el repositorio de GitHub abre **Settings → Pages** y elige **GitHub Actions** como fuente. El workflow se ejecuta al actualizar `main` o desde la pestaña **Actions**. GitHub muestra la URL tras el despliegue.

El catálogo público se gestiona con los archivos estáticos del sitio. Si quieres publicar un recorrido en ese catálogo, exporta su archivo y añade el contenido con el siguiente comando. Las fotografías del recorrido pasarán a ser públicas al publicar estos cambios.

```sh
npm run catalogo -- mi-recorrido ruta/al/recorrido.virtualtours.json
```

Revisa y publica el cambio de `catalog.json` en `main`. El recorrido aparecerá en **Explorar** y podrá abrirse desde la ruta `#publico/mi-recorrido`. En el visor público, **Compartir enlace** copia la dirección del espacio actual. Este mecanismo es provisional y está pensado para un catálogo pequeño.

La aplicación se puede instalar desde navegadores compatibles. En iPhone, abre el sitio con Safari y utiliza **Compartir → Añadir a pantalla de inicio**. Tras la primera carga, el service worker guarda la aplicación para uso sin conexión.

## Arquitectura

- `src/tour.js` contiene el modelo de recorridos, conexiones y formato de intercambio.
- `src/storage.js` proporciona la interfaz de persistencia local. Una futura integración puede implementar el mismo contrato con Firestore para metadatos, Storage para multimedia y Authentication para acceso.
- `src/es.js` centraliza la navegación, las categorías y las etapas del asistente. El resto de los textos de interfaz está en español y puede extraerse al incorporar otro idioma.
- El editor de vídeo futuro puede incorporarse como módulo de procesamiento independiente con entrada y salida de archivos. La vista previa reproduce los clips 360° exportados de la cámara. La generación de recorridos mediante GPU aún requiere una integración que reciba esos originales y procese los clips. La investigación de eliminación del camarógrafo queda pendiente de las pruebas A y B de Insta360 X4.

Fotografía de la pantalla de inicio disponible en [Unsplash](https://images.unsplash.com/photo-1470770841072-f978cf4d019e).

## Eliminación de personas · Prueba de desarrollo

El procesador experimental trabaja con MP4 equirectangulares 2:1 de velocidad constante, tanto de recorridos existentes como nuevos. Detecta la clase persona con DeepLab v3 en recortes solapados que cubren la unión horizontal del panorama, y rellena el área marcada con OpenCV. Conserva las dimensiones, la frecuencia de imagen y la pista de audio en una copia H.264. Los archivos originales se usan como entrada de solo lectura.

1. Desde **Espacios del recorrido**, usa **Descargar MP4** para obtener el original.
2. En un entorno Python compatible con MediaPipe, instala las dependencias y obtén el [modelo DeepLab v3 de MediaPipe](https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite). Se requieren FFmpeg y FFprobe.
3. Procesa el archivo en una ruta de salida nueva.

```sh
python -m pip install -r processing/requirements.txt
python processing/remove_people.py original.mp4 copia-procesada.mp4 --model deeplab_v3.tflite
```

En la rama de desarrollo, usa **Adjuntar copia procesada** junto al vídeo. En el visor puedes alternar entre **Ver original** y **Ver copia procesada**. Ambos archivos permanecen en el navegador y se incluyen al exportar el recorrido. Revisa la copia antes de incluirla en una publicación. El proceso se ejecuta fuera de la PWA por ahora, con CPU y sin subir vídeos automáticamente.

Este método rellena cada fotograma por separado. Puede dejar personas sin detectar, parpadeo o artefactos, especialmente alrededor del nadir o si alguien cubre una zona extensa. Queda pendiente probar con clips reales de la Insta360 X4 y evaluar un modelo de relleno temporal en GPU para mantener el fondo coherente cuando se mueve la cámara.
