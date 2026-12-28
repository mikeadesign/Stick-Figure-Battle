// Freeing graphics memory.
//
// Taking an object out of the scene doesn't free its shapes and pictures on the
// graphics card. Three.js keeps them until dispose() is called.

// Mark a geometry or texture that many objects use, so freeing one of those
// objects leaves it alone.
export function shared(resource) {
  resource.userData.shared = true;
  return resource;
}

const free = (resource) => { if (resource && !resource.userData.shared) resource.dispose(); };

// Free the geometries and textures of an object and everything inside it.
// Materials are left for the garbage collector on purpose: disposing the last
// one of a kind throws away its compiled shader, and building that again would
// make the next match or the next fireball stutter.
export function freeObject(root) {
  root.traverse((o) => {
    // every sprite in three.js uses the same built in geometry
    if (!o.isSprite) free(o.geometry);
    if (o.isInstancedMesh) o.dispose();
    for (const mat of [o.material].flat()) {
      if (!mat) continue;
      free(mat.map);
      for (const u of Object.values(mat.uniforms || {})) if (u.value && u.value.isTexture) free(u.value);
    }
  });
}
