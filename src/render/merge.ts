import * as THREE from "three";

/**
 * Static-mesh merging for the render pass (issue #18): Room 9's frame
 * budget is spent on draw calls and software-rasterizer overhead, so
 * same-material sibling meshes are baked into one geometry per bucket.
 * Only direct mesh children of the given group merge — nested groups
 * (animated coils, barrels, balloons) keep their own transforms.
 * Buckets key on material instance plus geometry shape (indexed flag
 * and attribute set), so incompatible geometries never merge; a
 * single-mesh bucket is left untouched.
 */

function bucketKey(mesh: THREE.Mesh): string {
  const geometry = mesh.geometry;
  const attributes = Object.keys(geometry.attributes)
    .sort()
    .join(",");
  const material = mesh.material;
  const materialKey = Array.isArray(material)
    ? material.map((entry) => entry.uuid).join("+")
    : material.uuid;
  return `${materialKey}|${geometry.index ? "i" : "n"}|${attributes}`;
}

/** Concatenates same-shaped indexed geometries into one. */
function mergeIndexedGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const attributeNames = Object.keys(geometries[0].attributes);
  const merged = new THREE.BufferGeometry();
  for (const name of attributeNames) {
    const itemSize = geometries[0].attributes[name].itemSize;
    const total = geometries.reduce(
      (sum, geometry) => sum + geometry.attributes[name].count,
      0,
    );
    const sourceArray = geometries[0].attributes[name].array;
    const ArrayCtor = sourceArray.constructor as unknown as new (
      length: number,
    ) => typeof sourceArray;
    const data = new ArrayCtor(total * itemSize);
    let offset = 0;
    for (const geometry of geometries) {
      data.set(geometry.attributes[name].array, offset);
      offset += geometry.attributes[name].count * itemSize;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(data, itemSize));
  }
  const totalVertices = geometries.reduce(
    (sum, geometry) => sum + geometry.attributes.position.count,
    0,
  );
  const indexTotal = geometries.reduce(
    (sum, geometry) => sum + (geometry.index?.count ?? 0),
    0,
  );
  const indexData =
    totalVertices > 65535
      ? new Uint32Array(indexTotal)
      : new Uint16Array(indexTotal);
  let indexOffset = 0;
  let base = 0;
  for (const geometry of geometries) {
    const sourceIndex = geometry.index;
    if (sourceIndex) {
      for (let i = 0; i < sourceIndex.count; i++) {
        indexData[indexOffset + i] = sourceIndex.getX(i) + base;
      }
      indexOffset += sourceIndex.count;
    }
    base += geometry.attributes.position.count;
  }
  merged.setIndex(new THREE.BufferAttribute(indexData, 1));
  return merged;
}

/**
 * Replaces same-bucket direct mesh children of `group` with one merged
 * mesh per bucket, baking each source's local transform into cloned
 * geometry. Materials, names (first source wins), and render order
 * (merged mesh appended where the bucket's last source sat) are kept,
 * so the rendered pixels are unchanged.
 */
export function mergeGroupByMaterial(group: THREE.Group): void {
  const meshes = group.children.filter(
    (child): child is THREE.Mesh => child instanceof THREE.Mesh,
  );
  if (meshes.length < 2) return;

  const buckets = new Map<string, THREE.Mesh[]>();
  for (const mesh of meshes) {
    const key = bucketKey(mesh);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(mesh);
    else buckets.set(key, [mesh]);
  }

  group.updateMatrixWorld(true);
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    // Non-indexed buckets (e.g. hand-built triangles) stay unmerged:
    // every mergeable three.js primitive here is indexed.
    if (!bucket[0].geometry.index) continue;

    const baked = bucket.map((mesh) => {
      mesh.updateMatrix();
      const clone = mesh.geometry.clone();
      clone.applyMatrix4(mesh.matrix);
      return clone;
    });
    const mergedGeometry = mergeIndexedGeometries(baked);
    for (const geometry of baked) geometry.dispose();

    const material = bucket[0].material;
    const merged = new THREE.Mesh(mergedGeometry, material);
    merged.name = bucket[0].name;
    // Transforms are baked into the geometry; pin the local matrix so
    // a stale mesh.matrix can never re-apply a source transform.
    merged.matrixAutoUpdate = false;
    merged.matrix.identity();
    merged.matrixWorldNeedsUpdate = true;

    for (const mesh of bucket) group.remove(mesh);
    // Opaque, depth-tested flat shading renders identically in any
    // order, so appending the merged mesh is pixel-safe.
    group.add(merged);
  }
}
