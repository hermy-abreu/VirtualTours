# VirtualTours

PWA en español para explorar reconstrucciones 3D de casas, edificios y lugares visitados. El vídeo 360° de la Insta360 X4 es el insumo de captura. Un espacio se explora libremente cuando tiene una escena reconstruida adjunta. Three.js renderiza mallas GLB y Spark renderiza Gaussian Splats. Pannellum conserva la vista separada de fotos y del vídeo fuente.

La rama `desarrollo/reconstruccion-6dof` contiene la implementación para revisión. La versión estable de GitHub Pages sigue en `main`.

## Ejecutar

Requiere Node.js 22 o posterior. El comando de salida 4K también requiere FFmpeg y FFprobe con `libx264`.

```sh
npm ci
npm test
npm run build
npm run preview
```

Abre [http://localhost:4173/VirtualTours/](http://localhost:4173/VirtualTours/). La compilación queda en `dist/`.

## Importar desde la Insta360 X4

1. En Insta360 Studio exporta **Vídeo 360°**, en **MP4 equirectangular 2:1**. Usa H.264 para mayor compatibilidad de reproducción y conserva los archivos `.insv` de la cámara fuera de la aplicación.
2. En **Crear recorrido**, introduce el título, la categoría y una portada opcional. En **Espacios del recorrido → Subir vídeo 360°**, selecciona los MP4. También puedes agregar panoramas JPEG, PNG o WebP.
3. La app comprueba que el navegador puede leer el vídeo, su duración y sus dimensiones. La proporción 2:1 es un requisito de importación. La app interpreta la imagen como equirectangular.
4. **Explorar espacio** abre la escena adjunta o muestra que su reconstrucción está pendiente. **Ver MP4 fuente** abre la captura para inspeccionarla. **Descargar MP4** recupera exactamente el archivo que seleccionaste. La app conserva el original en IndexedDB, en el navegador y dispositivo usados para importarlo. Guarda también una copia fuera del navegador.

## Exploración libre 6DoF

En **Espacios del recorrido → Adjuntar escena 3D**, importa una malla autocontenida GLB o Gaussian Splats en PLY, SPZ o SPLAT. Usa una escena estática alineada a Y positiva vertical y Z negativa hacia delante. El visor elige una posición inicial a partir de los límites de la escena. En capturas reales se deberá comprobar y ajustar el encuadre de exportación a esos ejes.

En móvil, el joystick mueve la cámara hacia delante, atrás, izquierda y derecha en los ejes de la escena, independientemente de la mirada. Arrastra sobre el escenario para girar e inclinar la mirada. Los botones permiten subir, bajar, girar sobre el eje de la mirada y volver al inicio. En escritorio, usa WASD o flechas para desplazarte, Q/E para bajar/subir y Z/C para inclinar lateralmente. La cámara queda donde la dejaste cuando sueltas los controles. El campo de movimiento es libre y esta fase carece de colisiones. La visualización necesita WebGL 2.

La calidad espacial depende de la reconstrucción y de la cobertura de la captura. El render se ajusta a la densidad de pantalla, con un máximo de 3840 × 2160 de búfer. En móvil el render puede usar una resolución menor.

## Reconstrucción desde la Insta360 X4

El prototipo prepara una secuencia rectilínea de imágenes PNG para estimación de poses. La PWA conserva el MP4 original y el resultado se adjunta como archivo independiente. FFmpeg y FFprobe deben estar disponibles en el entorno de trabajo.

```sh
npm run reconstruccion:preparar -- ./fuente.mp4 ./trabajo-x4 2 0
```

Los dos valores finales son cuadros por segundo y el ángulo horizontal en grados. Usa una carpeta de salida nueva. El comando escribe `images/` y `capture.json`, que da los parámetros intrínsecos PINHOLE y el orden de los cuadros. La primera prueba usa una sola dirección rectilínea por ejecución. Eso permite medir la recuperación de poses en un tramo con traslación. Para cubrir todo alrededor, la siguiente fase debe aprovechar varias vistas simultáneas como un rig de cámaras con rotaciones conocidas y centro común. Tratar las caras de un mismo fotograma como cámaras separadas con traslación inventaría paralaje.

### Evaluación en una GPU externa

1. Usa una captura corta con traslación, solape entre fotogramas, buena luz y superficies con textura. Registra cuántos fotogramas recupera COLMAP y revisa que la trayectoria siga el camino de la cámara.
2. Ejecuta el estimador de poses en un entorno con Python y PyCOLMAP. Utiliza los intrínsecos de `capture.json` y una cámara compartida. Revisa las poses registradas, la cobertura y el error en `poses/report.json`. El modelo COLMAP que se utilizará para entrenar queda bajo `poses/sparse/0`.
3. Entrena 3D Gaussian Splatting con las poses de COLMAP y exporta el resultado como PLY o SPZ. Compara con una malla GLB reconstruida a partir de las mismas poses. Gaussian Splatting permite comparar detalle y calidad de vista, mientras la malla ofrece una base para colisiones y medidas cuando hay escala conocida.
4. Evalúa desde posiciones fuera de los fotogramas de entrenamiento. Comprueba zonas no observadas, oclusiones, bordes, memoria y fluidez en móvil. Una rotación con la cámara inmóvil carece de la base de triangulación necesaria para recuperar profundidad fiable.
5. Adjunta el resultado al espacio y compara la experiencia con el original. La futura integración GPU debe recibir una referencia de solo lectura al MP4 y devolver una copia independiente de la escena más metadatos de procesamiento. Los originales deben permanecer privados. Antes de automatizar, queda pendiente validar un clip real, definir el proveedor y medir coste y tiempo por trabajo.

El estimador funciona con CPU. Para usar `--cuda` requiere una compilación de PyCOLMAP con soporte CUDA y una GPU compatible.

```sh
python -m pip install -r scripts/requirements-reconstruction.txt
python scripts/reconstruction-poses.py ./trabajo-x4
```

Se verificaron la preparación de imágenes, la estimación de poses con una secuencia sintética y la exploración con escenas sintéticas. La estimación de poses y el entrenamiento de splats con grabaciones X4 quedan pendientes de validación. También quedan pendientes la reconstrucción omnidireccional con rig, las colisiones y la eliminación del camarógrafo y del selfie stick.

## Herramientas para revisar el vídeo fuente

- En **Conexiones**, selecciona el clip y pulsa **Generar puntos** para crear posiciones a intervalos de diez segundos, o mayores en clips largos. Usa la barra de tiempo y **Añadir punto aquí** para elegir una posición concreta. Puedes eliminar cualquiera seleccionándolo de la lista.
- En **Ver vídeo fuente**, **Punto anterior** y **Siguiente punto** desplazan el clip hacia atrás o adelante. Las flechas **Espacio anterior** y **Espacio siguiente** cambian de espacio. Al volver de una conexión se recupera la posición desde la que saliste.
- En un punto interactivo de la panorámica, puedes elegir el espacio de destino y una posición de llegada de ese clip. La transición abre ese instante, con un fundido de entrada cuando el navegador tiene permitido animar.
- Estos puntos se basan en el tiempo de grabación y se usan en la revisión del vídeo fuente. Para un buen recorrido, elige momentos donde la cámara se detiene o muestra con claridad un acceso.

## Copia 4K del vídeo fuente

La PWA usa la resolución original del medio según lo que admitan el navegador y el dispositivo. Para preparar una copia de reproducción **4096 × 2048**, ejecuta lo siguiente con un MP4 equirectangular de esa resolución o mayor.

```sh
npm run video:4k -- ./original.mp4 ./reproduccion-4k.mp4
```

La salida es H.264 y se escribe en un archivo nuevo. El comando conserva el encuadre 360°, evita ampliar fuentes de menor resolución y deja intacto el original. La copia sí se recodifica. Su resolución de trama es 4K, mientras que la resolución que se ve al mirar en una dirección depende también del zoom y la pantalla.

## Compartir y publicar

- **Publicar en este navegador** muestra el recorrido en **Explorar** dentro del mismo perfil.
- **Exportar archivo** genera un JSON autocontenido para **Mis recorridos → Importar archivo**, apropiado para fotos y clips pequeños. Para proyectos con clips grandes, conserva los MP4 originales y usa la ficha pública.
- Para compartir un enlace público, pulsa **Exportar ficha pública** en **Publicación**. Coloca los MP4 con los nombres de archivo de la ficha en una carpeta. Puedes usar copias 4K en esa carpeta y guardar los originales aparte.

```sh
npm run catalogo -- mi-recorrido ./recorrido.publicacion.json ./mp4-para-publicar
```

El catálogo admite también archivos autocontenidos anteriores. El comando registra el recorrido en `catalog.json` y guarda los vídeos como archivos independientes bajo `media/` para que el visor los descargue por separado. Si el repositorio es público, estos archivos quedarán disponibles al publicarlo. GitHub tiene límites de tamaño para archivos y sitios. Usa un almacenamiento de medios para vídeos que excedan esos límites cuando se active la integración en la nube.

Revisa y publica `catalog.json` y sus archivos de `media/` con el flujo de GitHub Pages. La ruta `#publico/mi-recorrido` abre el recorrido después del despliegue. **Compartir enlace** copia un enlace al espacio y al instante actual del vídeo. El service worker guarda la aplicación para uso sin conexión. Los vídeos públicos separados se reproducen desde el alojamiento.

## Preparación para Firebase y procesamiento de vídeo

- **Modelo.** Los espacios guardan puntos en segundos. Las conexiones referencian identificadores de espacio y un tiempo de llegada opcional. Las fichas separan las referencias de los MP4. Los recorridos ya guardados y los archivos de intercambio de las versiones 1 y 2 siguen siendo compatibles.
- **Persistencia.** `src/storage.js` expone `list`, `save` y `remove` para los recorridos locales. `src/public-catalog.js` carga las fichas del catálogo. `importTour` recibe un resolvedor de referencias de vídeo, lo que permite a un futuro adaptador devolver URLs de Storage sin cambiar el modelo de navegación ni el visor.
- **Firebase pendiente.** Usar Authentication para identificar al propietario, Firestore para metadatos, espacios y conexiones, y Storage para los originales privados y las copias compartibles. Mantener una referencia distinta para cada original y cada derivado. La futura publicación debe comprobar que los medios terminaron de cargarse antes de exponer la ficha. Queda pendiente configurar un proyecto y validar permisos y subidas reanudables.
- **Procesamiento posterior.** El módulo independiente recibirá una referencia de sólo lectura al MP4 original y devolverá una nueva referencia de reproducción. El script 4K ya usa ese flujo de entrada y salida con archivos locales. La retirada del camarógrafo y del selfie stick queda para la última etapa, cuando se puedan medir resultados con las pruebas A y B. Queda pendiente validar clips reales de la X4 y dispositivos iOS y Android.

Fotografía de la pantalla de inicio disponible en [Unsplash](https://images.unsplash.com/photo-1470770841072-f978cf4d019e).
