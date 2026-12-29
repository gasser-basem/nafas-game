// نَفَس — service worker
// النسخة تتغير لوحدها مع أي نشر جديد، والكاش القديم بيتشال لوحده
const VERSION = 'v58d304ca';
const CACHE = 'nafas-code-' + VERSION;      // code: replaced on every deploy
const STATIC = 'nafas-static-v1';           // models, textures, sounds: downloaded once, kept
const PACK = 'nafas-pack-v1';               // the optional high-resolution pack
const CORE = ['/', '/index.html', '/style.css', '/hudgrid.css', '/game.js', '/actors.js', '/district.js',
  '/world.js', '/car.js', '/phone.js', '/phone.css', '/phone-ingame.css', '/manifest.webmanifest',
  '/offline-manifest.json'];
const ALL = ["actors.js", "assets/LICENSES.md", "assets/README.md", "assets/ac_unit.glb", "assets/alexprops/ac_unit.glb", "assets/alexprops/balcony.glb", "assets/alexprops/clothesline.glb", "assets/alexprops/dish.glb", "assets/alexprops/fire_escape.glb", "assets/alexprops/sign_clinic.glb", "assets/alexprops/sign_estate.glb", "assets/alexprops/sign_lawyer.glb", "assets/alexprops/sign_xray.glb", "assets/alexprops/water_tank.glb", "assets/alexprops/window_ac.glb", "assets/alexprops/window_grille.glb", "assets/balcony.glb", "assets/cast/Construction_Male_02.glb", "assets/cast/Construction_Male_05.glb", "assets/cast/Female_Adult_05.glb", "assets/cast/Female_Adult_06.glb", "assets/cast/Female_Adult_16.glb", "assets/cast/Male_Adult_08.glb", "assets/cast/Male_Adult_09.glb", "assets/cast/Male_Adult_12.glb", "assets/cast/Male_Adult_19.glb", "assets/cast/Male_Adult_21.glb", "assets/cast/Male_Child_01.glb", "assets/cast/Male_Child_02.glb", "assets/cast/animations_bip01.glb", "assets/clothesline.glb", "assets/cockpit/cab_frame_wide.png", "assets/cockpit/cab_frame_wide.webp", "assets/cockpit/wheel.png", "assets/cockpit/wheel.webp", "assets/dish.glb", "assets/facades/blue_washed.webp", "assets/facades/blue_washed_lit.webp", "assets/facades/blue_washed_n.webp", "assets/facades/blue_washed_r.webp", "assets/facades/brick_red.webp", "assets/facades/brick_red_lit.webp", "assets/facades/brick_red_n.webp", "assets/facades/brick_red_r.webp", "assets/facades/concrete_grey.webp", "assets/facades/concrete_grey_lit.webp", "assets/facades/concrete_grey_n.webp", "assets/facades/concrete_grey_r.webp", "assets/facades/plaster_beige.webp", "assets/facades/plaster_beige_lit.webp", "assets/facades/plaster_beige_n.webp", "assets/facades/plaster_beige_r.webp", "assets/facades/render_cracked.webp", "assets/facades/render_cracked_lit.webp", "assets/facades/render_cracked_n.webp", "assets/facades/render_cracked_r.webp", "assets/facades/tile_facade.webp", "assets/facades/tile_facade_lit.webp", "assets/facades/tile_facade_n.webp", "assets/facades/tile_facade_r.webp", "assets/ground/blue_washed_shop.webp", "assets/ground/brick_red_shop.webp", "assets/ground/concrete_grey_shop.webp", "assets/ground/plaster_beige_shop.webp", "assets/ground/render_cracked_shop.webp", "assets/ground/tile_facade_shop.webp", "assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr", "assets/hdri/qwantani_dusk_2_puresky_2k.hdr", "assets/hdri/syferfontein_18d_clear_puresky_2k.hdr", "assets/menu_bg.jpg", "assets/models/people/Textures/texture-a.png", "assets/models/people/Textures/texture-b.png", "assets/models/people/Textures/texture-c.png", "assets/models/people/Textures/texture-d.png", "assets/models/people/Textures/texture-e.png", "assets/models/people/Textures/texture-f.png", "assets/models/people/Textures/texture-g.png", "assets/models/people/Textures/texture-h.png", "assets/models/people/Textures/texture-i.png", "assets/models/people/Textures/texture-j.png", "assets/models/people/Textures/texture-k.png", "assets/models/people/Textures/texture-l.png", "assets/models/people/Textures/texture-m.png", "assets/models/people/Textures/texture-n.png", "assets/models/people/Textures/texture-o.png", "assets/models/people/Textures/texture-p.png", "assets/models/people/Textures/texture-q.png", "assets/models/people/Textures/texture-r.png", "assets/models/people/character-a.glb", "assets/models/people/character-b.glb", "assets/models/people/character-c.glb", "assets/models/people/character-d.glb", "assets/models/people/character-e.glb", "assets/models/people/character-f.glb", "assets/models/people/character-g.glb", "assets/models/people/character-h.glb", "assets/models/people/character-i.glb", "assets/models/people/character-j.glb", "assets/models/people/character-k.glb", "assets/models/people/character-l.glb", "assets/models/people/character-m.glb", "assets/models/people/character-n.glb", "assets/models/people/character-o.glb", "assets/models/people/character-p.glb", "assets/models/people/character-q.glb", "assets/models/people/character-r.glb", "assets/models/props/WetFloorSign_01.glb", "assets/models/props/bench.glb", "assets/models/props/bench_vice_01.glb", "assets/models/props/chair.glb", "assets/models/props/chairModernCushion.glb", "assets/models/props/concrete_road_barrier.glb", "assets/models/props/construction-barrier.glb", "assets/models/props/construction-cone.glb", "assets/models/props/construction-fence.glb", "assets/models/props/covered_car.glb", "assets/models/props/detail-awning-wide.glb", "assets/models/props/detail-awning.glb", "assets/models/props/detail-overhang.glb", "assets/models/props/detail-parasol-a.glb", "assets/models/props/detail-parasol-b.glb", "assets/models/props/dumpster.glb", "assets/models/props/electricity-pole.glb", "assets/models/props/electricity-side.glb", "assets/models/props/flower_purpleA.glb", "assets/models/props/flower_purpleB.glb", "assets/models/props/flower_purpleC.glb", "assets/models/props/flower_redA.glb", "assets/models/props/flower_redB.glb", "assets/models/props/flower_redC.glb", "assets/models/props/flower_yellowA.glb", "assets/models/props/flower_yellowB.glb", "assets/models/props/flower_yellowC.glb", "assets/models/props/grass.glb", "assets/models/props/grass_large.glb", "assets/models/props/grass_leafs.glb", "assets/models/props/grass_leafsLarge.glb", "assets/models/props/light-curved.glb", "assets/models/props/light-square.glb", "assets/models/props/old_tyre.glb", "assets/models/props/plant_bush.glb", "assets/models/props/road-side.glb", "assets/models/props/rusted_wheel_rim_01.glb", "assets/models/props/street_lamp_01.glb", "assets/models/props/street_lamp_02.glb", "assets/models/props/table.glb", "assets/models/props/tableRound.glb", "assets/models/props2/Barrel_01.glb", "assets/models/props2/can_rusted.glb", "assets/models/props2/dead_tree_trunk.glb", "assets/models/props2/fire_hydrant.glb", "assets/models/props2/hand_truck.glb", "assets/models/props2/plastic_crate_01.glb", "assets/models/props2/wooden_crate_01.glb", "assets/models/vehicles/LICENSES.md", "assets/models/vehicles/README.md", "assets/models/vehicles/Textures/colormap.png", "assets/models/vehicles/ambulance.glb", "assets/models/vehicles/assets/hatchback_grey.glb", "assets/models/vehicles/assets/hatchback_white.glb", "assets/models/vehicles/assets/minibus_blue.glb", "assets/models/vehicles/assets/minibus_private.glb", "assets/models/vehicles/assets/minibus_red.glb", "assets/models/vehicles/assets/minibus_striped.glb", "assets/models/vehicles/assets/minibus_white.glb", "assets/models/vehicles/assets/minibus_worn.glb", "assets/models/vehicles/assets/sedan_blue.glb", "assets/models/vehicles/assets/sedan_red.glb", "assets/models/vehicles/assets/sedan_white.glb", "assets/models/vehicles/assets/tuktuk_blue.glb", "assets/models/vehicles/assets/tuktuk_green.glb", "assets/models/vehicles/delivery.glb", "assets/models/vehicles/demo.html", "assets/models/vehicles/export_all.mjs", "assets/models/vehicles/export_minibus.mjs", "assets/models/vehicles/garbage-truck.glb", "assets/models/vehicles/hatchback-sports.glb", "assets/models/vehicles/minibus.js", "assets/models/vehicles/police.glb", "assets/models/vehicles/sedan-sports.glb", "assets/models/vehicles/sedan.glb", "assets/models/vehicles/sheet.html", "assets/models/vehicles/streetcars.js", "assets/models/vehicles/suv-luxury.glb", "assets/models/vehicles/suv.glb", "assets/models/vehicles/taxi.glb", "assets/models/vehicles/truck.glb", "assets/models/vehicles/van.glb", "assets/models/vehicles/wheel-default.glb", "assets/modelsheet.html", "assets/previews/blocky-characters.png", "assets/previews/car-kit.png", "assets/previews/city-kit-commercial.png", "assets/previews/city-kit-roads.png", "assets/previews/furniture-kit.png", "assets/previews/nature-kit.png", "assets/sheet.html", "assets/shops/bakery.png", "assets/shops/cafe.png", "assets/shops/grocery.png", "assets/shops/pharmacy.png", "assets/shops/spares.png", "assets/texsheet.html", "assets/textures/buildings/beige_wall_001.webp", "assets/textures/buildings/beige_wall_001_n.webp", "assets/textures/buildings/beige_wall_001_r.webp", "assets/textures/buildings/blue_plaster_weathered.webp", "assets/textures/buildings/blue_plaster_weathered_n.webp", "assets/textures/buildings/blue_plaster_weathered_r.webp", "assets/textures/buildings/brick_wall_001.webp", "assets/textures/buildings/brick_wall_001_n.webp", "assets/textures/buildings/brick_wall_001_r.webp", "assets/textures/buildings/chipped_concrete.webp", "assets/textures/buildings/chipped_concrete_n.webp", "assets/textures/buildings/chipped_concrete_r.webp", "assets/textures/buildings/clay_roof_tiles.webp", "assets/textures/buildings/clay_roof_tiles_n.webp", "assets/textures/buildings/clay_roof_tiles_r.webp", "assets/textures/buildings/concrete_wall_006.webp", "assets/textures/buildings/concrete_wall_006_n.webp", "assets/textures/buildings/concrete_wall_006_r.webp", "assets/textures/buildings/rectangular_facade_tiles.webp", "assets/textures/buildings/rectangular_facade_tiles_n.webp", "assets/textures/buildings/rectangular_facade_tiles_r.webp", "assets/textures/buildings/white_stucco_02.webp", "assets/textures/buildings/white_stucco_02_n.webp", "assets/textures/buildings/white_stucco_02_r.webp", "assets/textures/ground/asphalt_02.webp", "assets/textures/ground/asphalt_02_n.webp", "assets/textures/ground/asphalt_02_r.webp", "assets/textures/ground/asphalt_04.webp", "assets/textures/ground/asphalt_04_n.webp", "assets/textures/ground/asphalt_04_r.webp", "assets/textures/ground/brick_pavement_03.webp", "assets/textures/ground/brick_pavement_03_n.webp", "assets/textures/ground/brick_pavement_03_r.webp", "assets/textures/ground/concrete_pavement.webp", "assets/textures/ground/concrete_pavement_n.webp", "assets/textures/ground/concrete_pavement_r.webp", "assets/textures/ground/concrete_pavers_02.webp", "assets/textures/ground/concrete_pavers_02_n.webp", "assets/textures/ground/concrete_pavers_02_r.webp", "assets/textures/shops/corrugated_iron.webp", "assets/textures/shops/corrugated_iron_n.webp", "assets/textures/shops/corrugated_iron_r.webp", "assets/textures/shops/metal_grate_rusty.webp", "assets/textures/shops/metal_grate_rusty_n.webp", "assets/textures/shops/metal_grate_rusty_r.webp", "assets/textures/shops/painted_metal_shutter.webp", "assets/textures/shops/painted_metal_shutter_n.webp", "assets/textures/shops/painted_metal_shutter_r.webp", "assets/water_tank.glb", "assets/window_grille.glb", "car.js", "cast.js", "district.js", "fleet.js", "fonts/cairo-ar.woff2", "game.js", "hudgrid.css", "index.html", "kit/assets/textures/awning_stripes/awning_stripes_albedo.webp", "kit/assets/textures/awning_stripes/awning_stripes_green_albedo.webp", "kit/assets/textures/bld_beige/bld_beige_albedo.webp", "kit/assets/textures/bld_beige/bld_beige_normal.webp", "kit/assets/textures/bld_beige/bld_beige_rough.webp", "kit/assets/textures/bld_blue/bld_blue_albedo.webp", "kit/assets/textures/bld_blue/bld_blue_normal.webp", "kit/assets/textures/bld_blue/bld_blue_rough.webp", "kit/assets/textures/bld_brick/bld_brick_albedo.webp", "kit/assets/textures/bld_brick/bld_brick_normal.webp", "kit/assets/textures/bld_brick/bld_brick_rough.webp", "kit/assets/textures/bld_chipped/bld_chipped_albedo.webp", "kit/assets/textures/bld_chipped/bld_chipped_normal.webp", "kit/assets/textures/bld_chipped/bld_chipped_rough.webp", "kit/assets/textures/bld_concrete/bld_concrete_albedo.webp", "kit/assets/textures/bld_concrete/bld_concrete_normal.webp", "kit/assets/textures/bld_concrete/bld_concrete_rough.webp", "kit/assets/textures/bld_roof/bld_roof_albedo.webp", "kit/assets/textures/bld_roof/bld_roof_normal.webp", "kit/assets/textures/bld_roof/bld_roof_rough.webp", "kit/assets/textures/bld_tile/bld_tile_albedo.webp", "kit/assets/textures/bld_tile/bld_tile_normal.webp", "kit/assets/textures/bld_tile/bld_tile_rough.webp", "kit/assets/textures/bld_white/bld_white_albedo.webp", "kit/assets/textures/bld_white/bld_white_normal.webp", "kit/assets/textures/bld_white/bld_white_rough.webp", "kit/assets/textures/brick_clean/brick_clean_albedo.webp", "kit/assets/textures/brick_clean/brick_clean_normal.webp", "kit/assets/textures/brick_clean/brick_clean_rough.webp", "kit/assets/textures/brick_red/brick_red_albedo.webp", "kit/assets/textures/brick_red/brick_red_normal.webp", "kit/assets/textures/brick_red/brick_red_rough.webp", "kit/assets/textures/concrete_worn/concrete_worn_albedo.webp", "kit/assets/textures/concrete_worn/concrete_worn_normal.webp", "kit/assets/textures/concrete_worn/concrete_worn_rough.webp", "kit/assets/textures/decals/crack.webp", "kit/assets/textures/decals/damp.webp", "kit/assets/textures/decals/dust.webp", "kit/assets/textures/decals/oil.webp", "kit/assets/textures/decals/patch.webp", "kit/assets/textures/decals/peel.webp", "kit/assets/textures/decals/pothole.webp", "kit/assets/textures/decals/rust.webp", "kit/assets/textures/decals/streak_a.webp", "kit/assets/textures/decals/streak_b.webp", "kit/assets/textures/facade_concrete_panel/facade_concrete_panel_albedo.webp", "kit/assets/textures/facade_concrete_panel/facade_concrete_panel_normal.webp", "kit/assets/textures/facade_concrete_panel/facade_concrete_panel_rough.webp", "kit/assets/textures/facade_cracked/facade_cracked_albedo.webp", "kit/assets/textures/facade_cracked/facade_cracked_normal.webp", "kit/assets/textures/facade_cracked/facade_cracked_rough.webp", "kit/assets/textures/facade_plaster_brick/facade_plaster_brick_albedo.webp", "kit/assets/textures/facade_plaster_brick/facade_plaster_brick_normal.webp", "kit/assets/textures/facade_plaster_brick/facade_plaster_brick_rough.webp", "kit/assets/textures/facade_tile_modern/facade_tile_modern_albedo.webp", "kit/assets/textures/facade_tile_modern/facade_tile_modern_normal.webp", "kit/assets/textures/facade_tile_modern/facade_tile_modern_rough.webp", "kit/assets/textures/foliage/frond.webp", "kit/assets/textures/foliage/leaf_cluster.webp", "kit/assets/textures/metal_corrugated/metal_corrugated_albedo.webp", "kit/assets/textures/metal_corrugated/metal_corrugated_normal.webp", "kit/assets/textures/metal_corrugated/metal_corrugated_rough.webp", "kit/assets/textures/metal_grate/metal_grate_albedo.webp", "kit/assets/textures/metal_grate/metal_grate_normal.webp", "kit/assets/textures/metal_grate/metal_grate_rough.webp", "kit/assets/textures/metal_shutter/metal_shutter_albedo.webp", "kit/assets/textures/metal_shutter/metal_shutter_normal.webp", "kit/assets/textures/metal_shutter/metal_shutter_rough.webp", "kit/assets/textures/paint_blue_weathered/paint_blue_weathered_albedo.webp", "kit/assets/textures/paint_blue_weathered/paint_blue_weathered_normal.webp", "kit/assets/textures/paint_blue_weathered/paint_blue_weathered_rough.webp", "kit/assets/textures/paver_brick/paver_brick_albedo.webp", "kit/assets/textures/paver_brick/paver_brick_normal.webp", "kit/assets/textures/paver_brick/paver_brick_rough.webp", "kit/assets/textures/plaster_beige/plaster_beige_albedo.webp", "kit/assets/textures/plaster_beige/plaster_beige_normal.webp", "kit/assets/textures/plaster_beige/plaster_beige_rough.webp", "kit/assets/textures/plaster_clay/plaster_clay_albedo.webp", "kit/assets/textures/plaster_clay/plaster_clay_normal.webp", "kit/assets/textures/plaster_clay/plaster_clay_rough.webp", "kit/assets/textures/plaster_grey/plaster_grey_albedo.webp", "kit/assets/textures/plaster_grey/plaster_grey_normal.webp", "kit/assets/textures/plaster_grey/plaster_grey_rough.webp", "kit/assets/textures/plaster_weathered/plaster_weathered_albedo.webp", "kit/assets/textures/plaster_weathered/plaster_weathered_normal.webp", "kit/assets/textures/plaster_weathered/plaster_weathered_rough.webp", "kit/assets/textures/road_asphalt/road_asphalt_albedo.webp", "kit/assets/textures/road_asphalt/road_asphalt_normal.webp", "kit/assets/textures/road_asphalt/road_asphalt_rough.webp", "kit/assets/textures/road_asphalt_new/road_asphalt_new_albedo.webp", "kit/assets/textures/road_asphalt_new/road_asphalt_new_normal.webp", "kit/assets/textures/road_asphalt_new/road_asphalt_new_rough.webp", "kit/assets/textures/road_asphalt_worn/road_asphalt_worn_albedo.webp", "kit/assets/textures/road_asphalt_worn/road_asphalt_worn_normal.webp", "kit/assets/textures/road_asphalt_worn/road_asphalt_worn_rough.webp", "kit/assets/textures/shutter_painted/shutter_painted_albedo.webp", "kit/assets/textures/shutter_painted/shutter_painted_normal.webp", "kit/assets/textures/shutter_painted/shutter_painted_rough.webp", "kit/assets/textures/sidewalk_brick/sidewalk_brick_albedo.webp", "kit/assets/textures/sidewalk_brick/sidewalk_brick_normal.webp", "kit/assets/textures/sidewalk_brick/sidewalk_brick_rough.webp", "kit/assets/textures/sidewalk_concrete/sidewalk_concrete_albedo.webp", "kit/assets/textures/sidewalk_concrete/sidewalk_concrete_normal.webp", "kit/assets/textures/sidewalk_concrete/sidewalk_concrete_rough.webp", "kit/assets/textures/sidewalk_pavers/sidewalk_pavers_albedo.webp", "kit/assets/textures/sidewalk_pavers/sidewalk_pavers_normal.webp", "kit/assets/textures/sidewalk_pavers/sidewalk_pavers_rough.webp", "kit/assets/textures/sidewalk_paving/sidewalk_paving_albedo.webp", "kit/assets/textures/sidewalk_paving/sidewalk_paving_normal.webp", "kit/assets/textures/sidewalk_paving/sidewalk_paving_rough.webp", "kit/assets/textures/stone_granite/stone_granite_albedo.webp", "kit/assets/textures/stone_granite/stone_granite_normal.webp", "kit/assets/textures/stone_granite/stone_granite_rough.webp", "kit/buildings.js", "kit/loader.js", "kit/props_alex.js", "kit/street.js", "kit/vendor/three/jsm/controls/OrbitControls.js", "kit/vendor/three/jsm/geometries/RoundedBoxGeometry.js", "kit/vendor/three/jsm/loaders/GLTFLoader.js", "kit/vendor/three/jsm/loaders/RGBELoader.js", "kit/vendor/three/jsm/utils/BufferGeometryUtils.js", "kitcity.js", "landmarks.js", "lib/three.module.min.js", "mapdata.json", "pack/assets/env/sky_alex_day_1k.hdr", "pack/assets/env/sky_alex_day_preview.webp", "pack/assets/models/mikrobus.glb", "pack/assets/textures/awning_stripes/awning_stripes_albedo.webp", "pack/assets/textures/awning_stripes/awning_stripes_green_albedo.webp", "pack/assets/textures/brick_red/brick_red_albedo.webp", "pack/assets/textures/brick_red/brick_red_normal.webp", "pack/assets/textures/brick_red/brick_red_rough.webp", "pack/assets/textures/concrete_worn/concrete_worn_albedo.webp", "pack/assets/textures/concrete_worn/concrete_worn_normal.webp", "pack/assets/textures/concrete_worn/concrete_worn_rough.webp", "pack/assets/textures/metal_shutter/metal_shutter_albedo.webp", "pack/assets/textures/metal_shutter/metal_shutter_normal.webp", "pack/assets/textures/metal_shutter/metal_shutter_rough.webp", "pack/assets/textures/paint_blue_weathered/paint_blue_weathered_albedo.webp", "pack/assets/textures/paint_blue_weathered/paint_blue_weathered_normal.webp", "pack/assets/textures/paint_blue_weathered/paint_blue_weathered_rough.webp", "pack/assets/textures/paver_brick/paver_brick_albedo.webp", "pack/assets/textures/paver_brick/paver_brick_normal.webp", "pack/assets/textures/paver_brick/paver_brick_rough.webp", "pack/assets/textures/plaster_beige/plaster_beige_albedo.webp", "pack/assets/textures/plaster_beige/plaster_beige_normal.webp", "pack/assets/textures/plaster_beige/plaster_beige_rough.webp", "pack/assets/textures/plaster_clay/plaster_clay_albedo.webp", "pack/assets/textures/plaster_clay/plaster_clay_normal.webp", "pack/assets/textures/plaster_clay/plaster_clay_rough.webp", "pack/assets/textures/plaster_grey/plaster_grey_albedo.webp", "pack/assets/textures/plaster_grey/plaster_grey_normal.webp", "pack/assets/textures/plaster_grey/plaster_grey_rough.webp", "pack/assets/textures/plaster_weathered/plaster_weathered_albedo.webp", "pack/assets/textures/plaster_weathered/plaster_weathered_normal.webp", "pack/assets/textures/plaster_weathered/plaster_weathered_rough.webp", "pack/assets/textures/road_asphalt/road_asphalt_albedo.webp", "pack/assets/textures/road_asphalt/road_asphalt_normal.webp", "pack/assets/textures/road_asphalt/road_asphalt_rough.webp", "pack/assets/textures/sidewalk_paving/sidewalk_paving_albedo.webp", "pack/assets/textures/sidewalk_paving/sidewalk_paving_normal.webp", "pack/assets/textures/sidewalk_paving/sidewalk_paving_rough.webp", "pack/loader.js", "pack/vendor/three/jsm/controls/OrbitControls.js", "pack/vendor/three/jsm/geometries/RoundedBoxGeometry.js", "pack/vendor/three/jsm/loaders/GLTFLoader.js", "pack/vendor/three/jsm/loaders/RGBELoader.js", "pack/vendor/three/jsm/utils/BufferGeometryUtils.js", "pack/vendor/three/three.core.js", "pack/vendor/three/three.module.js", "paxb/assets/passengers/child_idle.png", "paxb/assets/passengers/child_sit.png", "paxb/assets/passengers/child_walk.png", "paxb/assets/passengers/elder_idle.png", "paxb/assets/passengers/elder_sit.png", "paxb/assets/passengers/elder_walk.png", "paxb/assets/passengers/student_idle.png", "paxb/assets/passengers/student_sit.png", "paxb/assets/passengers/student_walk.png", "paxb/assets/passengers/woman_idle.png", "paxb/assets/passengers/woman_sit.png", "paxb/assets/passengers/woman_walk.png", "paxb/assets/passengers/worker_idle.png", "paxb/assets/passengers/worker_sit.png", "paxb/assets/passengers/worker_walk.png", "paxb/assets/passengers/youth_idle.png", "paxb/assets/passengers/youth_sit.png", "paxb/assets/passengers/youth_walk.png", "paxb/loader.js", "paxchar.js", "people.js", "phone-ingame.css", "phone.css", "phone.js", "props.js", "props_alex3d.js", "signs/baqala.png", "signs/barber.png", "signs/ful.png", "signs/juice.png", "signs/koshary.png", "signs/library.png", "signs/loader.js", "signs/pharmacy.png", "snd/pack.js", "snd/pack/LICENSES.md", "snd/pack/music/desert_city.mp3", "snd/pack/music/ibn_al_noor.mp3", "snd/pack/music/tabuk.mp3", "snd/pack/sfx/adhan/adhan_30s_low.mp3", "snd/pack/sfx/brake/brake_456764.mp3", "snd/pack/sfx/brake/brake_58150.mp3", "snd/pack/sfx/door/door_387983.mp3", "snd/pack/sfx/door/door_556689.mp3", "snd/pack/sfx/engine/engine_186935.mp3", "snd/pack/sfx/engine/engine_187564.mp3", "snd/pack/sfx/engine/engine_54909.mp3", "snd/pack/sfx/horn/horn_212444.mp3", "snd/pack/sfx/horn/horn_869031.mp3", "snd/pack/sfx/indicator/indicator_384405.mp3", "snd/pack/sfx/indicator/indicator_544640.mp3", "snd/pack/sfx/rain/rain_212580.mp3", "snd/pack/sfx/sea/sea_468751.mp3", "snd/pack/sfx/traffic/traffic_811787.mp3", "snd/sounds.js", "snd/sounds/door_close.ogg", "snd/sounds/door_open.ogg", "snd/sounds/engine_idle.ogg", "snd/sounds/engine_loop.ogg", "snd/sounds/footstep_1.ogg", "snd/sounds/footstep_2.ogg", "snd/sounds/footstep_3.ogg", "snd/sounds/footstep_4.ogg", "snd/sounds/horn.ogg", "snd/sounds/horn_far.ogg", "snd/sounds/indicator_tick.ogg", "snd/sounds/radio.ogg", "snd/sounds/street_alex.ogg", "streetdemo.js", "style.css", "world.js"];

// files the loading screen needs before anything else (13 MB): cached at install,
// so the game still opens offline even if the big download never finished
const BOOT = ['assets/models/people/man-lite.glb', 'assets/models/people/nilda.glb', 'assets/models/people/ankit.glb', 'assets/models/people/jane.glb', 'lib/meshopt_decoder.module.js', 'kit/vendor/three/jsm/utils/SkeletonUtils.js', 'pedglb.js', 'realcars.js', 'assets/models/vehicles/real/sedan.glb', 'assets/models/vehicles/real/olds.glb', 'assets/models/vehicles/real/sprinter.glb', 'actors.js', 'assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr', 'assets/menu_bg.jpg', 'assets/models/vehicles/assets/minibus_blue.glb', 'assets/models/vehicles/demo.html', 'assets/models/vehicles/minibus.js', 'assets/models/vehicles/sheet.html', 'assets/models/vehicles/streetcars.js', 'assets/modelsheet.html', 'assets/sheet.html', 'assets/texsheet.html', 'car.js', 'cast.js', 'district.js', 'fleet.js', 'fonts/cairo-ar.woff2', 'game.js', 'hudgrid.css', 'index.html', 'kit/buildings.js', 'kit/loader.js', 'kit/props_alex.js', 'kit/street.js', 'kit/vendor/three/jsm/controls/OrbitControls.js', 'kit/vendor/three/jsm/geometries/RoundedBoxGeometry.js', 'kit/vendor/three/jsm/loaders/GLTFLoader.js', 'kit/vendor/three/jsm/loaders/RGBELoader.js', 'kit/vendor/three/jsm/utils/BufferGeometryUtils.js', 'kitcity.js', 'landmarks.js', 'lib/three.module.min.js', 'mapdata.json', 'pack/assets/env/sky_alex_day_1k.hdr', 'pack/loader.js', 'pack/vendor/three/jsm/controls/OrbitControls.js', 'pack/vendor/three/jsm/geometries/RoundedBoxGeometry.js', 'pack/vendor/three/jsm/loaders/GLTFLoader.js', 'pack/vendor/three/jsm/loaders/RGBELoader.js', 'pack/vendor/three/jsm/utils/BufferGeometryUtils.js', 'pack/vendor/three/three.core.js', 'pack/vendor/three/three.module.js', 'paxb/loader.js', 'paxchar.js', 'people.js', 'phone-ingame.css', 'phone.css', 'phone.js', 'props.js', 'props_alex3d.js', 'signs/loader.js', 'snd/pack.js', 'snd/sounds.js', 'streetdemo.js', 'style.css', 'world.js', 'cornicheprops.js', 'assets/models/street/palm.glb', 'assets/models/street/lamp.glb', 'assets/models/street/bench.glb', 'assets/textures/paving/paving_color.webp', 'assets/textures/paving/paving_normal.webp', 'assets/textures/paving/paving_rough.webp', 'assets/textures/asphalt/asphalt_color.webp', 'assets/textures/asphalt/asphalt_normal.webp', 'assets/textures/asphalt/asphalt_rough.webp'];

const CODE_RE = /\.(js|json|css|html|webmanifest)$/i;
const cacheFor = (u) => (CODE_RE.test(u) || u === '/' || u === '') ? CACHE : STATIC;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // the shell and the boot files first, so the next open always starts even with no network
    const first = [...CORE, ...BOOT];
    for (let i = 0; i < first.length; i += 12) {
      const slice = first.slice(i, i + 12);
      await Promise.all(slice.map(async (u) => {
        const c = await caches.open(cacheFor(u));
        for (let tryN = 0; tryN < 2; tryN++) {
          try { await c.add(new Request(u, { cache: 'reload' })); break; } catch (err) {}
        }
      }));
    }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // the big asset pack and the static cache are downloaded once and must survive every deploy
    // (a previous build was wiping the pack on every update, so it re-downloaded from scratch)
    const codeCaches = keys.filter((k) => k.startsWith('nafas-code-') && k !== CACHE);
    const keepPrev = new Set(codeCaches.slice(-1));   // keep the last build as a safety net for offline
    await Promise.all(codeCaches.filter((k) => !keepPrev.has(k)).map((k) => caches.delete(k)));
    await Promise.all(keys.filter((k) => k.startsWith('nafas-') && !k.startsWith('nafas-code-')
      && k !== STATIC && k !== CACHE && k !== PACK).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// the page asks for the rest of the files once it is up, in small batches
let MAN = null;
async function manifest() {
  if (MAN) return MAN;
  try {
    const r = await fetch('/offline-manifest.json', { cache: 'reload' });
    MAN = await r.json();
  } catch (err) { MAN = { total: ALL.length, bytes: 0, mb: 0, cum: [] }; }
  return MAN;
}

async function say(msg) {
  const cls = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  for (const cl of cls) { try { cl.postMessage(msg); } catch (e) {} }
}

async function warmAll(from) {
  const man = await manifest();
  let i = Math.max(0, from || 0);
  while (i < ALL.length) {
    const slice = ALL.slice(i, i + 25);
    await Promise.all(slice.map(async (u) => {
      try {
        const c = await caches.open(cacheFor(u));
        if (!(await c.match(u, { ignoreSearch: true }))) await c.add(new Request(u, { cache: 'reload' }));
      } catch (err) {}
    }));
    i = Math.min(ALL.length, i + 25);
    const bytes = (man.cum && man.cum[i - 1]) || 0;
    await say({ type: 'warm-progress', from: i, total: ALL.length, bytes, totalBytes: man.bytes || 0, done: i >= ALL.length });
  }
}

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'warm') {
    // the worker keeps going on its own, even if the app is closed mid-download
    e.waitUntil(warmAll(d.from || 0));
  }
  if (d.type === 'warm-state') {
    e.waitUntil((async () => {
      const man = await manifest();
      let n = 0;
      for (const u of ALL) { const c = await caches.open(cacheFor(u)); if (await c.match(u, { ignoreSearch: true })) n++; }
      const bytes = (man.cum && man.cum[n - 1]) || 0;
      await say({ type: 'warm-progress', state: true, from: n, total: ALL.length, bytes, totalBytes: man.bytes || 0, done: n >= ALL.length });
    })());
  }
  if (d.type === 'wipe') {
    e.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await say({ type: 'wiped' });
    })());
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cc = await caches.open(CACHE);
    const sc = await caches.open(STATIC);
    const pc = await caches.open(PACK);
    const anyHit = async (r, o) => {
      // a file cached by an earlier build still counts: offline must never depend on the newest cache being complete
      const ks = await caches.keys();
      for (const k of ks) { const kc = await caches.open(k); const h = await kc.match(r, o); if (h) return h; }
      return null;
    };
    const c = { match: async (r, o) => (await cc.match(r, o)) || (await sc.match(r, o)) || (await pc.match(r, o)) || (await anyHit(r, o)),
      put: async (u, res) => { const t = await caches.open(cacheFor(typeof u === 'string' ? u : req.url)); return t.put(u, res); } };
    // the optional resource pack is owned by its own cache: never duplicate it here
    if (url.pathname.startsWith('/pack2/')) {
      const hit = await pc.match(req, { ignoreSearch: true });
      if (hit) return hit;
      return fetch(req);
    }
    // code goes to the network first so a deploy lands on the very next open;
    // models, textures and sounds stay cache-first (they never change)
    if (CODE_RE.test(url.pathname) || url.pathname === '/') {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) { await cc.put(req, fresh.clone()); return fresh; }
      } catch (err) {}
    }
    // page loads go to the network first, so a new build lands as soon as there is internet;
    // offline falls back to the cached shell below
    if (req.mode === 'navigate') {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) { c.put('/index.html', fresh.clone()); return fresh; }
      } catch (err) {}
      const shell = await c.match('/index.html', { ignoreSearch: true });
      if (shell) return shell;
    }
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      // offline and not cached: fall back to the shell for page loads
      if (req.mode === 'navigate') {
        const shell = await c.match('/index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
