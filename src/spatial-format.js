export function spatialFormat(filename) {
  const extension = filename?.split('.').pop()?.toLowerCase();
  return ['glb', 'ply', 'spz', 'splat'].includes(extension) ? extension : undefined;
}
