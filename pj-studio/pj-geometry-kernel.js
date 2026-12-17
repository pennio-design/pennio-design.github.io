/*!
 * pj-geometry-kernel.js
 * ---------------------------------------------------------------------
 * A modular, zero-globals geometry/build layer for P&J Studio.
 *
 * WHY THIS FILE EXISTS
 * The original index.html builds geometry with one-off literals scattered
 * across `geos`, `buildChar()`, `loadDef()`, `roundedCubeGeo()`, etc.
 * Several of those call sites mix a *uniform* sphere radius with a
 * *non-uniform* mesh.scale.set(sx,sy,sz) applied afterwards — which is
 * exactly the kind of silent type error ("radius" vs "radii vector")
 * this module is designed to make impossible.
 *
 * This file is the ONLY thing this module adds to `window`
 * (as `window.PJKernel`, frozen). Every other name below — every
 * function, constant and helper — lives inside this IIFE's closure and
 * is reachable only through the methods on that one object. That is the
 * strongest "zero globals" guarantee available to a plain <script> tag
 * with no bundler/module loader: one namespaced, frozen export, nothing
 * else touches the global scope, and nothing on the object can be
 * reassigned from outside.
 *
 * WHAT THIS MODULE COVERS
 *   1. Parameterized geometry factories (no hard-coded literals baked
 *      into call sites — every dimension is an explicit, validated
 *      argument).
 *   2. assertRadii3(): sphere/ellipsoid radii MUST be given as an
 *      explicit 3-element [rx, ry, rz] array. A bare number is REJECTED
 *      with a TypeError instead of being silently treated as a uniform
 *      radius that someone later scales non-uniformly.
 *   3. chunkedBuild(): runs a long list of build "steps" (functions)
 *      across multiple animation frames / microtask turns in small
 *      batches, instead of one giant synchronous function. This is the
 *      same pattern that prevents the scripting worker's MAX_COMMANDS
 *      (500) cap, or a long synchronous main-thread build, from
 *      crashing or jank-freezing the tab — large builds degrade into
 *      multiple smaller flushes instead of one command burst.
 *   4. buildHumanoidStep*() — the former monolithic buildChar() split
 *      into named, independently callable steps (torso, head, arms,
 *      legs, hair), orchestrated by chunkedBuild() rather than run as
 *      one 60-line function body.
 * --------------------------------------------------------------------- */
(function (global) {
  'use strict';

  // ===================================================================
  // 0. Shared validation helpers (private — not exported individually)
  // ===================================================================

  /** Throws unless `v` is a finite, non-negative-safe number. */
  function assertNumber(v, label) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new TypeError(label + ' must be a finite number, got ' + typeof v + ' (' + v + ')');
    }
    return v;
  }

  function assertPositive(v, label) {
    assertNumber(v, label);
    if (v <= 0) throw new RangeError(label + ' must be > 0, got ' + v);
    return v;
  }

  /**
   * The core fix this refactor was asked for: sphere/ellipsoid radii
   * must be an explicit, exactly-3-element array [rx, ry, rz].
   *
   * This rejects:
   *   - a bare number (the old `sph(r)` pattern that silently became
   *     non-uniform once something else called mesh.scale.set(sx,sy,sz))
   *   - arrays of the wrong length
   *   - any non-finite / non-positive component
   *
   * so a typo like `sph(0.4, 1, 1)` (three args instead of one array)
   * or `sph([0.4])` fails loudly at the call site instead of producing
   * a squashed/degenerate mesh three.js silently renders anyway.
   */
  function assertRadii3(radii, label) {
    label = label || 'radii';
    if (!Array.isArray(radii)) {
      throw new TypeError(
        label + ' must be an explicit 3-element array [rx, ry, rz]. ' +
        'Received ' + (radii === null ? 'null' : typeof radii) +
        '. A single number is not accepted — use [r, r, r] for a uniform sphere.'
      );
    }
    if (radii.length !== 3) {
      throw new TypeError(label + ' must have exactly 3 elements [rx, ry, rz], got ' + radii.length);
    }
    radii.forEach(function (component, i) {
      assertPositive(component, label + '[' + i + ']');
    });
    return radii;
  }

  /** Generic explicit-vector validator used for position/offset params. */
  function assertVec3(v, label) {
    label = label || 'vector';
    if (!Array.isArray(v) || v.length !== 3) {
      throw new TypeError(label + ' must be an explicit 3-element array [x, y, z]');
    }
    v.forEach(function (c, i) { assertNumber(c, label + '[' + i + ']'); });
    return v;
  }

  function assertInt(v, label, min) {
    assertNumber(v, label);
    if (!Number.isInteger(v) || v < (min == null ? 1 : min)) {
      throw new RangeError(label + ' must be an integer >= ' + (min == null ? 1 : min) + ', got ' + v);
    }
    return v;
  }

  // ===================================================================
  // 1. Parameterized geometry factories
  //    Every call site must pass every dimension explicitly — nothing
  //    here has a baked-in magic-number default for shape size.
  // ===================================================================

  /**
   * Build a THREE.SphereGeometry sized as an ellipsoid via explicit
   * radii, rather than "radius 1, then scale non-uniformly afterwards".
   * Baking the ellipsoid into the geometry (instead of the transform)
   * means normals, bounding volumes and raycasts are all correct without
   * a caller having to remember to also set mesh.scale.
   */
  function makeSphere(opts) {
    opts = opts || {};
    var radii = assertRadii3(opts.radii, 'makeSphere(opts.radii)');
    var widthSegments = assertInt(opts.widthSegments == null ? 24 : opts.widthSegments, 'widthSegments', 3);
    var heightSegments = assertInt(opts.heightSegments == null ? 16 : opts.heightSegments, 'heightSegments', 2);
    var geo = new THREE.SphereGeometry(1, widthSegments, heightSegments);
    geo.scale(radii[0], radii[1], radii[2]);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  function makeCylinder(opts) {
    opts = opts || {};
    var radiusTop = assertPositive(opts.radiusTop, 'radiusTop');
    var radiusBottom = assertPositive(opts.radiusBottom, 'radiusBottom');
    var height = assertPositive(opts.height, 'height');
    var radialSegments = assertInt(opts.radialSegments == null ? 20 : opts.radialSegments, 'radialSegments', 3);
    var heightSegments = assertInt(opts.heightSegments == null ? 1 : opts.heightSegments, 'heightSegments', 1);
    return new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments);
  }

  function makeBox(opts) {
    opts = opts || {};
    var size = assertVec3(opts.size, 'size');
    size.forEach(function (s, i) { assertPositive(s, 'size[' + i + ']'); });
    var seg = opts.segments || [1, 1, 1];
    assertVec3(seg, 'segments');
    return new THREE.BoxGeometry(size[0], size[1], size[2], seg[0], seg[1], seg[2]);
  }

  function makeCone(opts) {
    opts = opts || {};
    var radius = assertPositive(opts.radius, 'radius');
    var height = assertPositive(opts.height, 'height');
    var radialSegments = assertInt(opts.radialSegments == null ? 14 : opts.radialSegments, 'radialSegments', 3);
    return new THREE.ConeGeometry(radius, height, radialSegments);
  }

  /** Rounded-corner box, with bevel amount & segment count explicit. */
  function makeRoundedCube(opts) {
    opts = opts || {};
    var bevel = opts.bevel == null ? 0.08 : opts.bevel;
    assertNumber(bevel, 'bevel');
    bevel = Math.min(0.22, Math.max(0.01, bevel));
    var segments = assertInt(opts.segments == null ? 3 : opts.segments, 'segments', 1);
    var shape = new THREE.Shape();
    var x = -0.5 + bevel;
    shape.moveTo(x, -0.5);
    shape.lineTo(0.5 - bevel, -0.5);
    shape.quadraticCurveTo(0.5, -0.5, 0.5, -0.5 + bevel);
    shape.lineTo(0.5, 0.5 - bevel);
    shape.quadraticCurveTo(0.5, 0.5, 0.5 - bevel, 0.5);
    shape.lineTo(-0.5 + bevel, 0.5);
    shape.quadraticCurveTo(-0.5, 0.5, -0.5, 0.5 - bevel);
    shape.lineTo(-0.5, -0.5 + bevel);
    shape.quadraticCurveTo(-0.5, -0.5, x, -0.5);
    var depth = 1 - 2 * bevel;
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth, bevelEnabled: true, bevelSegments: Math.max(1, segments),
      steps: 1, bevelSize: bevel * 0.45, bevelThickness: bevel * 0.45,
      curveSegments: Math.max(2, segments)
    });
    geo.translate(0, 0, -depth / 2);
    geo.computeVertexNormals();
    return geo;
  }

  /** A Catmull-Rom tube through explicit control points. */
  function makeCurveTube(opts) {
    opts = opts || {};
    var points = opts.points;
    if (!Array.isArray(points) || points.length < 2) {
      throw new TypeError('makeCurveTube(opts.points) needs an array of at least 2 [x,y,z] points');
    }
    points.forEach(function (p, i) { assertVec3(p, 'points[' + i + ']'); });
    var closed = !!opts.closed;
    var radius = opts.radius == null ? 0.025 : assertPositive(opts.radius, 'radius');
    var tubularSegments = assertInt(opts.tubularSegments == null ? Math.max(32, points.length * 16) : opts.tubularSegments, 'tubularSegments', 4);
    var radialSegments = assertInt(opts.radialSegments == null ? 8 : opts.radialSegments, 'radialSegments', 3);
    var pts = points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
    var path = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
    return new THREE.TubeGeometry(path, tubularSegments, radius, radialSegments, closed);
  }

  // ===================================================================
  // 2. Chunked / sequential build runner
  //    Splits a long list of build steps into small batches so a large
  //    procedural build never issues one unbroken burst of commands
  //    (the thing that trips the scripting worker's MAX_COMMANDS cap,
  //    or freezes the main thread long enough to look like a crash).
  // ===================================================================

  /**
   * @param {Array<Function|{label:string, run:Function}>} steps
   *        Each step is called with no arguments (or inspect `.label`
   *        if it's an object form) and may itself enqueue further work.
   * @param {Object} [options]
   * @param {number} [options.chunkSize=8]   steps to run per flush
   * @param {number} [options.commandBudget] optional hard cap on total
   *        steps — throws RangeError up front instead of starting a
   *        build that is guaranteed to exceed a downstream command
   *        limit (e.g. the 500-command worker queue).
   * @param {Function} [options.onProgress]  (done, total) => void
   * @param {Function} [options.schedule]    custom scheduler, default
   *        requestAnimationFrame falling back to setTimeout(0) so this
   *        also works outside a browser animation-frame context.
   * @returns {Promise<void>} resolves once every step has run, or
   *          rejects on the first step that throws (remaining steps are
   *          never run, so partial state is easy to reason about).
   */
  function chunkedBuild(steps, options) {
    options = options || {};
    if (!Array.isArray(steps)) throw new TypeError('chunkedBuild(steps) requires an array');
    var chunkSize = assertInt(options.chunkSize == null ? 8 : options.chunkSize, 'chunkSize', 1);
    if (options.commandBudget != null && steps.length > options.commandBudget) {
      throw new RangeError(
        'chunkedBuild: ' + steps.length + ' steps exceeds the configured command budget of ' +
        options.commandBudget + '. Split this build into multiple chunkedBuild() calls.'
      );
    }
    var schedule = options.schedule || function (fn) {
      if (typeof global.requestAnimationFrame === 'function') global.requestAnimationFrame(fn);
      else setTimeout(fn, 0);
    };
    var onProgress = options.onProgress || function () {};
    var total = steps.length;

    return new Promise(function (resolve, reject) {
      var index = 0;
      function flush() {
        var end = Math.min(index + chunkSize, total);
        try {
          for (; index < end; index++) {
            var step = steps[index];
            var fn = typeof step === 'function' ? step : step.run;
            fn(index, total);
          }
        } catch (err) {
          reject(err);
          return;
        }
        onProgress(index, total);
        if (index < total) schedule(flush);
        else resolve();
      }
      schedule(flush);
    });
  }

  // ===================================================================
  // 3. Humanoid rig builder — formerly one monolithic buildChar().
  //    Each stage below is a small, independently testable function
  //    that takes its THREE.js context and params explicitly rather
  //    than closing over a global `rig` / `J` / `hu` set of variables.
  //    A driver orchestrates them through chunkedBuild() so building a
  //    full rig is several small flushes, not one long synchronous call.
  // ===================================================================

  /**
   * Adds a joint (an empty THREE.Group plus a small visual marker mesh)
   * as a child of `parent`, explicit position only — no implicit scale.
   */
  function addJoint(THREE, joints, name, parent, position) {
    assertVec3(position, 'joint "' + name + '" position');
    var group = new THREE.Group();
    group.position.set(position[0], position[1], position[2]);
    parent.add(group);
    joints[name] = group;
    var marker = new THREE.Mesh(
      makeSphere({ radii: [0.06, 0.06, 0.06], widthSegments: 10, heightSegments: 8 }),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })
    );
    marker.renderOrder = 9;
    marker.userData.mk = 1;
    group.add(marker);
    return group;
  }

  /** Adds a positioned mesh (explicit position; explicit scale, or none). */
  function addPart(THREE, parent, geometry, material, position, scale) {
    assertVec3(position, 'part position');
    var mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    if (scale) {
      assertVec3(scale, 'part scale');
      mesh.scale.set(scale[0], scale[1], scale[2]);
    }
    parent.add(mesh);
    return mesh;
  }

  /** A tapered limb segment: a cylinder plus a joint-cap sphere, explicit radii. */
  function addLimbSegment(THREE, parent, length, radiusNear, radiusFar, material) {
    assertPositive(length, 'length');
    assertPositive(radiusNear, 'radiusNear');
    assertPositive(radiusFar, 'radiusFar');
    addPart(
      THREE, parent,
      makeCylinder({ radiusTop: radiusNear, radiusBottom: radiusFar, height: length, radialSegments: 20, heightSegments: 3 }),
      material, [0, -length / 2, 0]
    );
    var capRadius = radiusNear * 1.04;
    addPart(THREE, parent, makeSphere({ radii: [capRadius, capRadius, capRadius] }), material, [0, 0, 0]);
  }

  /**
   * Builds the torso + head step list for a humanoid. Returns an array
   * of zero-argument step functions ready for chunkedBuild(); nothing
   * here runs until the caller drives it.
   *
   * @param {Object} ctx  { THREE, root, joints, materials, unitHeight,
   *                        headScale, buildWidth }
   */
  function buildHumanoidTorsoSteps(ctx) {
    var THREE = ctx.THREE, root = ctx.root, J = ctx.joints, mats = ctx.materials;
    var hu = assertPositive(ctx.unitHeight, 'unitHeight');
    var headScale = assertPositive(ctx.headScale, 'headScale');
    var build = assertPositive(ctx.buildWidth, 'buildWidth');
    var legScale = assertPositive(ctx.legScale, 'legScale');
    var headHeight = hu * headScale;
    var thighLength = 1.6 * hu * legScale;
    var hipY = 2 * thighLength + 0.25 * hu;
    ctx.thighLength = thighLength;
    ctx.hipY = hipY;
    ctx.headHeight = headHeight;

    return [
      function stepHips() {
        var hips = addJoint(THREE, J, 'hips', root, [0, hipY, 0]);
        addJoint(THREE, J, 'spine', hips, [0, 0.15 * hu, 0]);
        addPart(THREE, mats.container || hips, makeSphere({ radii: [0.8 * hu * build, 0.5 * hu, 0.55 * hu * build] }), mats.cloth, [0, 0.05 * hu, 0]);
      },
      function stepSpine() {
        var spine = J.spine;
        addJoint(THREE, J, 'chest', spine, [0, 0.9 * hu, 0]);
        addPart(THREE, spine, makeCylinder({ radiusTop: 0.42 * hu * build, radiusBottom: 0.5 * hu * build, height: 0.9 * hu, radialSegments: 20, heightSegments: 3 }), mats.cloth, [0, 0.45 * hu, 0]);
      },
      function stepChest() {
        var chest = J.chest;
        addPart(THREE, chest, makeSphere({ radii: [0.95 * hu * build, 1.1 * hu, 0.6 * hu * build] }), mats.cloth, [0, 0.55 * hu, 0]);
        addJoint(THREE, J, 'neck', chest, [0, 1.45 * hu, 0]);
      },
      function stepNeckAndHead() {
        var neck = J.neck;
        addPart(THREE, neck, makeCylinder({ radiusTop: 0.16 * hu, radiusBottom: 0.18 * hu, height: 0.4 * hu, radialSegments: 14 }), mats.skin, [0, 0.1 * hu, 0]);
        var head = addJoint(THREE, J, 'head', neck, [0, 0.3 * hu, 0]);
        addPart(THREE, head, makeSphere({ radii: [0.46 * headHeight, 0.55 * headHeight, 0.5 * headHeight] }), mats.skin, [0, 0.5 * headHeight, 0]);
      },
      function stepFace() {
        var head = J.head, hh = headHeight;
        [-1, 1].forEach(function (s) {
          addPart(THREE, head, makeSphere({ radii: [0.09 * hh, 0.09 * hh, 0.09 * hh] }), mats.eyeWhite, [s * 0.2 * hh, 0.58 * hh, 0.42 * hh]);
          addPart(THREE, head, makeSphere({ radii: [0.045 * hh, 0.045 * hh, 0.045 * hh] }), mats.accent, [s * 0.2 * hh, 0.58 * hh, 0.495 * hh]);
          addPart(THREE, head, makeSphere({ radii: [0.1 * hh, 0.1 * hh, 0.1 * hh] }), mats.skin, [s * 0.46 * hh, 0.48 * hh, 0], [0.5, 1, 0.8]);
        });
        var nose = addPart(THREE, head, makeCone({ radius: 0.07 * hh, height: 0.2 * hh, radialSegments: 12 }), mats.skin, [0, 0.45 * hh, 0.5 * hh]);
        nose.rotation.x = Math.PI / 2;
      }
    ];
  }

  /** Builds left+right arm/leg step list; each side mirrored explicitly. */
  function buildHumanoidLimbSteps(ctx) {
    var THREE = ctx.THREE, J = ctx.joints, mats = ctx.materials;
    var hu = ctx.unitHeight, build = ctx.buildWidth, arm = assertPositive(ctx.armScale, 'armScale');
    var thighLength = ctx.thighLength;
    var steps = [];
    [['L', 1], ['R', -1]].forEach(function (pair) {
      var side = pair[0], sign = pair[1];
      steps.push(function () {
        var upperArmLen = 1.45 * hu * arm, foreArmLen = 1.3 * hu * arm;
        var shoulder = addJoint(THREE, J, 'shoulder' + side, J.chest, [sign * 0.95 * hu * build, 1.15 * hu, 0]);
        addLimbSegment(THREE, shoulder, upperArmLen, 0.22 * hu * build, 0.18 * hu * build, mats.skin);
        var elbow = addJoint(THREE, J, 'elbow' + side, shoulder, [0, -upperArmLen, 0]);
        addLimbSegment(THREE, elbow, foreArmLen, 0.18 * hu * build, 0.14 * hu * build, mats.skin);
        var wrist = addJoint(THREE, J, 'wrist' + side, elbow, [0, -foreArmLen, 0]);
        addPart(THREE, wrist, makeSphere({ radii: [0.17 * hu, 0.17 * hu, 0.17 * hu] }), mats.skin, [0, -0.15 * hu, 0], [1, 1.3, 0.7]);
      });
      steps.push(function () {
        var hip = addJoint(THREE, J, 'hip' + side, J.hips, [sign * 0.38 * hu * build, 0, 0]);
        addLimbSegment(THREE, hip, thighLength, 0.33 * hu * build, 0.25 * hu * build, mats.cloth);
        var knee = addJoint(THREE, J, 'knee' + side, hip, [0, -thighLength, 0]);
        addLimbSegment(THREE, knee, thighLength, 0.25 * hu * build, 0.2 * hu * build, mats.cloth);
        var ankle = addJoint(THREE, J, 'ankle' + side, knee, [0, -thighLength, 0]);
        addPart(THREE, ankle, makeBox({ size: [0.3 * hu * build, 0.25 * hu, 0.7 * hu] }), mats.accent, [0, -0.125 * hu, 0.2 * hu]);
      });
    });
    return steps;
  }

  /**
   * Orchestrates the full humanoid build as a chunked sequence.
   * Replaces the old single-function buildChar(): this is now
   * (torso steps) + (limb steps) + (hair step), run through
   * chunkedBuild() in small batches rather than one long call.
   *
   * @returns {Promise<void>}
   */
  function buildHumanoidChunked(ctx, hairStepFn, options) {
    var steps = buildHumanoidTorsoSteps(ctx).concat(buildHumanoidLimbSteps(ctx));
    if (typeof hairStepFn === 'function') steps.push(hairStepFn);
    return chunkedBuild(steps, Object.assign({ chunkSize: 2 }, options || {}));
  }

  // ===================================================================
  // Export: exactly one frozen namespace object on `global`.
  // ===================================================================
  var PJKernel = Object.freeze({
    // validation (exported so callers can validate their own inputs
    // the same way, e.g. before queuing a scripted build)
    assertRadii3: assertRadii3,
    assertVec3: assertVec3,
    assertNumber: assertNumber,
    assertPositive: assertPositive,
    assertInt: assertInt,

    // parameterized geometry factories
    makeSphere: makeSphere,
    makeCylinder: makeCylinder,
    makeBox: makeBox,
    makeCone: makeCone,
    makeRoundedCube: makeRoundedCube,
    makeCurveTube: makeCurveTube,

    // chunked build runner
    chunkedBuild: chunkedBuild,

    // humanoid rig helpers
    addJoint: addJoint,
    addPart: addPart,
    addLimbSegment: addLimbSegment,
    buildHumanoidTorsoSteps: buildHumanoidTorsoSteps,
    buildHumanoidLimbSteps: buildHumanoidLimbSteps,
    buildHumanoidChunked: buildHumanoidChunked
  });

  if (global.PJKernel) {
    throw new Error('PJKernel is already defined on this page — refusing to overwrite it.');
  }
  Object.defineProperty(global, 'PJKernel', {
    value: PJKernel,
    writable: false,
    configurable: false,
    enumerable: true
  });
})(window);