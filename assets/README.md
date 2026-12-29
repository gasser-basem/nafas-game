# Photoreal CC0 props (Poly Haven)

These are photoreal scanned/painted props, not low-poly. Poly Haven models are all CC0.

| model | size | triangles | what it is |
| --- | --- | --- | --- |
| street_lamp_01 | 2.4 MB | 30,610 | cast-iron lamp post, full height |
| street_lamp_02 | 2.1 MB | 20,338 | wall-mounted lantern |
| concrete_road_barrier | 3.6 MB | 60,928 | painted concrete barrier with worn stripes |
| bench_vice_01 | 2.3 MB | 2,864 | heavy workbench, works as a street bench |
| covered_car | 2.2 MB | 12,592 | a car under a tarpaulin |
| old_tyre | 2.1 MB | 2,880 | dumped tyre, street clutter |
| rusted_wheel_rim_01 | 2.5 MB | 16,440 | rusted rim |
| WetFloorSign_01 | 0.25 MB | 228 | yellow caution sign, good for a shop entrance |

Every file is GLB with textures embedded, so it drops straight into `GLTFLoader`.
Source page for each: `https://polyhaven.com/a/<name>` (for example
https://polyhaven.com/a/street_lamp_01). Licence CC0 1.0.

## Performance warning

The concrete barrier is 61k triangles and the lamp post 30k. Those are fine once each on a
street, but do not scatter hundreds of copies: instance them (`THREE.InstancedMesh`) or
keep the count low. Everything else is under 17k.
