import { importTour } from './tour.js';

export function resolveCatalogVideo(space) {
  return /^media\/[a-f0-9]{64}\.mp4$/.test(space.videoUrl ?? '') ? './' + space.videoUrl : undefined;
}

export async function readPublicCatalog() {
  const response = await fetch('./catalog.json');
  if (!response.ok) throw new Error('No se pudo cargar el catálogo.');
  const entries = await response.json();
  return entries.flatMap(({ key, tour }) => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)) return [];
    try {
      return [{ ...importTour(tour, { preserveSpaceIds: true, resolveVideo: resolveCatalogVideo }), publicKey: key }];
    } catch (error) {
      console.error('Recorrido público inválido:', key, error);
      return [];
    }
  });
}
