# @gwenjs/renderer-three

Three.js renderer plugin for GWEN: one WebGL canvas, one draw per active camera, and three.js objects that follow their actors.

```sh
gwen add renderer-three
```

## Usage

```ts
import { defineActor, definePrefab, useTransform3D } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { BoxGeometry, Mesh, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Crate = defineActor("Crate", definePrefab([]), () => {
  const transform = useTransform3D();
  useThree().attach(new Mesh(new BoxGeometry(1, 1, 1), new MeshNormalMaterial()));
  return { transform };
});
```

The module registers the plugin and auto-imports `useThree` and `useThreeObject`. The object follows the `transform:3d` pose of the actor; `useThree({ pose: "transform2d" })` follows the 2D node and a function sets the pose itself. Guide, API and errors: https://gwenjs.github.io/renderer-three/

## Peers

| Package | Range |
|---|---|
| `@gwenjs/core` | `^1.0.0-alpha.0` |
| `@gwenjs/kit` | `^1.0.0-alpha.0` |
| `@gwenjs/renderer-core` | `^1.0.0-alpha.0` |
| `@gwenjs/schema` | `^1.0.0-alpha.0` |

## Surface

`ThreeRendererPlugin`, `useThree`, `useThreeObject`, `RendererThreeErrorCodes`,
`GwenRendererThreeError`; types `RendererThreeErrorCode`, `RendererLike`, `ThreeActorHandle`,
`ThreeActorOptions`, `ThreeObjectHandle`, `ThreeObjectOptions`, `ThreeRendererModuleOptions`,
`ThreeRendererOptions`, `ThreeRendererProvides`, `ThreeRendererService`. The `./module` entry exports `default` and the type `ThreeRendererModuleOptions`. The `./three` entry re-exports
`three`. The `./visual` entry exports `useBox`, `useImage`, `preloadImage` and the types `AssetRef`, `BoxLook`, `HexColor`, `ImageLook`, `VisualHandle`, `VisualStyle`. The `./backdrop` entry exports `useScenery`, `useTiles` and the types `AssetRef`, `BackdropHandle`, `BackdropStyle`, `SceneryLook`, `TileGrid`, `TilesHandle`, `TilesLook`.

## Maintaining

`bundle-budget.json` holds the measured size of the plugin bundle and the budget the `bundle` test enforces. Every bump of `three` re-runs the measurement in the same PR: `node scripts/measure-bundle.mjs --write`, after `pnpm build`. A bump also changes the names of the `three` entry: run `pnpm exec gwen-conformance check --profile plugin --write` to rewrite `public-api.snap.json`, then `node scripts/readme-three-names.mjs --write` to regenerate the block below.

`pnpm bench`, after `pnpm build`, measures a frame with 1,000 moving boxes against one mesh for all and one mesh for each. The CI runs it too. It reads a clock, so each of its 32 rounds plays the ways one after the other, and each limit reads the median of 32 ratios: at most 1.7 times one mesh for all, and less than 8.8 % of the way from one mesh for all to one mesh for each. `pnpm test:e2e` counts the draw calls.

`pnpm test:drawing` runs the [drawing suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#drawing-suite-drawing) that all the renderers of GWEN share. It needs the latest stack and `@gwenjs/cli`, which is not in `package.json`. Take `scripts/stack` of gwenjs/gwen and the `stack-tarballs` of its latest green run, then work in a copy of this repository: `package.json` and `pnpm-lock.yaml` change there, and those changes are not to be committed.

```sh
node <gwen>/scripts/stack/registry.mjs run --out <stack-tarballs> --satellite <copy> \
  --publish https://github.com/gwenjs/cli \
  --cmd "pnpm build" --cmd "pnpm add -D @gwenjs/cli" --cmd "pnpm test:drawing"
```

`pnpm test:backdrop` runs the [backdrop suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#backdrop) in the same way, in Chromium, Firefox and WebKit.

## The three entry

`@gwenjs/renderer-three/three` re-exports `three` at the pinned version (one copy of three.js for the game and the plugin). Names, regenerated at each `three` bump:

<details>
<summary>Names of `three`</summary>

`ACESFilmicToneMapping` `AddEquation` `AddOperation` `AdditiveAnimationBlendMode`
`AdditiveBlending` `AgXToneMapping` `AlphaFormat` `AlwaysCompare` `AlwaysDepth`
`AlwaysStencilFunc` `AmbientLight` `AnimationAction` `AnimationActionLoopStyles`
`AnimationBlendMode` `AnimationClip` `AnimationClipJSON` `AnimationLoader` `AnimationMixer`
`AnimationMixerEventMap` `AnimationMixerStats` `AnimationObjectGroup` `AnimationUtils`
`AnyMapping` `AnyPixelFormat` `ArcCurve` `ArrayCamera` `ArrowHelper` `AttachedBindMode`
`AttributeGPUType` `Audio` `AudioAnalyser` `AudioContext` `AudioListener` `AudioLoader`
`AxesHelper` `BackSide` `BaseEvent` `BasicDepthPacking` `BasicShadowMap` `BatchedMesh`
`BatchedMeshGeometryRange` `BezierInterpolant` `BindMode` `Blending` `BlendingDstFactor`
`BlendingEquation` `BlendingSrcFactor` `Bone` `BooleanKeyframeTrack` `Box2` `Box3` `Box3Helper`
`Box3JSON` `BoxGeometry` `BoxHelper` `BufferAttribute` `BufferAttributeEventMap`
`BufferAttributeJSON` `BufferGeometry` `BufferGeometryEventMap` `BufferGeometryJSON`
`BufferGeometryLoader` `ByteType` `Cache` `Camera` `CameraHelper` `CanvasTexture`
`CapsuleGeometry` `CatmullRomCurve3` `CineonToneMapping` `CircleGeometry` `ClampToEdgeWrapping`
`Clock` `Color` `ColorKeyframeTrack` `ColorManagement` `ColorRepresentation` `ColorSpace`
`ColorSpaceDefinition` `ColorSpaceTransfer` `Combine` `Compatibility` `CompressedArrayTexture`
`CompressedArrayTextureImageData` `CompressedCubeTexture` `CompressedPixelFormat`
`CompressedTexture` `CompressedTextureImageData` `CompressedTextureLoader`
`CompressedTextureMipmap` `ConeGeometry` `ConstantAlphaFactor` `ConstantColorFactor` `Controls`
`ControlsEventMap` `CoordinateSystem` `CubeCamera` `CubeCameraRenderer` `CubeDepthTexture`
`CubeDepthTextureImageData` `CubeReflectionMapping` `CubeRefractionMapping` `CubeTexture`
`CubeTextureLoader` `CubeTextureMapping` `CubeUVReflectionMapping` `CubicBezierCurve`
`CubicBezierCurve3` `CubicInterpolant` `CubicInterpolantSettings` `CullFace` `CullFaceBack`
`CullFaceFront` `CullFaceFrontBack` `CullFaceNone` `Curve` `CurveJSON` `CurvePath`
`CurvePathJSON` `CurveType` `CustomBlending` `CustomToneMapping` `CylinderGeometry`
`Cylindrical` `Data3DTexture` `Data3DTextureImageData` `DataArrayTexture`
`DataArrayTextureImageData` `DataTexture` `DataTextureImageData` `DataTextureLoader`
`DataTextureLoaderTexData` `DataUtils` `DecrementStencilOp` `DecrementWrapStencilOp`
`DefaultLoadingManager` `DepthFormat` `DepthModes` `DepthPackingStrategies` `DepthStencilFormat`
`DepthTexture` `DepthTextureImageData` `DepthTexturePixelFormat` `DetachedBindMode`
`DirectionalLight` `DirectionalLightHelper` `DirectionalLightJSON` `DirectionalLightShadow`
`DiscreteInterpolant` `DodecahedronGeometry` `DoubleSide` `DstAlphaFactor` `DstColorFactor`
`DynamicCopyUsage` `DynamicDrawUsage` `DynamicReadUsage` `EdgesGeometry` `Effect` `EllipseCurve`
`EqualCompare` `EqualDepth` `EqualStencilFunc` `EquirectangularReflectionMapping`
`EquirectangularRefractionMapping` `Euler` `EulerOrder` `EulerTuple` `Event` `EventDispatcher`
`EventListener` `ExternalTexture` `ExtrudeGeometry` `ExtrudeGeometryOptions` `Face` `FileLoader`
`Float16BufferAttribute` `Float32BufferAttribute` `FloatType` `Fog` `FogExp2` `FogExp2JSON`
`FogJSON` `FramebufferTexture` `FramebufferTextureImageData` `FrontSide` `Frustum`
`FrustumArray` `GLBufferAttribute` `GLSL1` `GLSL3` `GLSLVersion` `GeometryGroup`
`GreaterCompare` `GreaterDepth` `GreaterEqualCompare` `GreaterEqualDepth`
`GreaterEqualStencilFunc` `GreaterStencilFunc` `GridHelper` `Group` `HSL` `HTMLTexture`
`HalfFloatType` `HemisphereLight` `HemisphereLightHelper` `HemisphereLightJSON` `IUniform`
`IcosahedronGeometry` `ImageBitmapLoader` `ImageLoader` `ImageUtils` `IncrementStencilOp`
`IncrementWrapStencilOp` `InstancedBufferAttribute` `InstancedBufferGeometry`
`InstancedInterleavedBuffer` `InstancedMesh` `InstancedMeshJSON` `InstancedMeshJSONObject`
`Int16BufferAttribute` `Int32BufferAttribute` `Int8BufferAttribute` `IntType`
`InterleavedBuffer` `InterleavedBufferAttribute` `Interpolant` `InterpolateBezier`
`InterpolateDiscrete` `InterpolateLinear` `InterpolateSmooth` `InterpolationEndingModes`
`InterpolationModes` `InterpolationSamplingMode` `InterpolationSamplingType` `Intersection`
`InvertStencilOp` `JSONMeta` `KeepStencilOp` `KeyframeTrack` `KeyframeTrackJSON`
`KeyframeTrackSettings` `LOD` `LODJSON` `LODJSONObject` `LatheGeometry` `Layers` `LessCompare`
`LessDepth` `LessEqualCompare` `LessEqualDepth` `LessEqualStencilFunc` `LessStencilFunc` `Light`
`LightJSON` `LightProbe` `LightProbeJSON` `LightShadow` `LightShadowJSON` `Line` `Line3`
`LineBasicMaterial` `LineBasicMaterialParameters` `LineBasicMaterialProperties` `LineCurve`
`LineCurve3` `LineDashedMaterial` `LineDashedMaterialParameters` `LineDashedMaterialProperties`
`LineLoop` `LineSegments` `LinearFilter` `LinearInterpolant` `LinearMipMapLinearFilter`
`LinearMipMapNearestFilter` `LinearMipmapLinearFilter` `LinearMipmapNearestFilter`
`LinearSRGBColorSpace` `LinearToneMapping` `LinearTransfer` `Loader` `LoaderUtils`
`LoadingManager` `LoopOnce` `LoopPingPong` `LoopRepeat` `MOUSE` `MagnificationTextureFilter`
`MapColorPropertiesToColorRepresentations` `Mapping` `Material` `MaterialBlending`
`MaterialEventMap` `MaterialJSON` `MaterialLoader` `MaterialParameters` `MaterialProperties`
`MathUtils` `Matrix2` `Matrix2Tuple` `Matrix3` `Matrix3Tuple` `Matrix4` `Matrix4Tuple`
`MaxEquation` `Mesh` `MeshBasicMaterial` `MeshBasicMaterialParameters`
`MeshBasicMaterialProperties` `MeshDepthMaterial` `MeshDepthMaterialParameters`
`MeshDepthMaterialProperties` `MeshDistanceMaterial` `MeshDistanceMaterialParameters`
`MeshDistanceMaterialProperties` `MeshJSON` `MeshJSONObject` `MeshLambertMaterial`
`MeshLambertMaterialParameters` `MeshLambertMaterialProperties` `MeshMatcapMaterial`
`MeshMatcapMaterialParameters` `MeshMatcapMaterialProperties` `MeshNormalMaterial`
`MeshNormalMaterialParameters` `MeshNormalMaterialProperties` `MeshPhongMaterial`
`MeshPhongMaterialParameters` `MeshPhongMaterialProperties` `MeshPhysicalMaterial`
`MeshPhysicalMaterialParameters` `MeshPhysicalMaterialProperties` `MeshStandardMaterial`
`MeshStandardMaterialParameters` `MeshStandardMaterialProperties` `MeshToonMaterial`
`MeshToonMaterialParameters` `MeshToonMaterialProperties` `MinEquation`
`MinificationTextureFilter` `MirroredRepeatWrapping` `MixOperation` `MixerControlInterpolant`
`MorphTarget` `MultiplyBlending` `MultiplyOperation` `NearestFilter` `NearestMipMapLinearFilter`
`NearestMipMapNearestFilter` `NearestMipmapLinearFilter` `NearestMipmapNearestFilter`
`NeutralToneMapping` `NeverCompare` `NeverDepth` `NeverStencilFunc` `NoBlending` `NoColorSpace`
`NoNormalPacking` `NoToneMapping` `NodesHandler` `NormalAnimationBlendMode` `NormalBlending`
`NormalBufferAttributes` `NormalGAPacking` `NormalMapTypes` `NormalOrGLBufferAttributes`
`NormalPacking` `NormalRGPacking` `NotEqualCompare` `NotEqualDepth` `NotEqualStencilFunc`
`NumberKeyframeTrack` `Object3D` `Object3DEventMap` `Object3DJSON` `Object3DJSONObject`
`ObjectLoader` `ObjectSpaceNormalMap` `OctahedronGeometry` `OffscreenCanvas` `OneFactor`
`OneMinusConstantAlphaFactor` `OneMinusConstantColorFactor` `OneMinusDstAlphaFactor`
`OneMinusDstColorFactor` `OneMinusSrcAlphaFactor` `OneMinusSrcColorFactor` `OrthographicCamera`
`OrthographicCameraJSON` `OrthographicCameraJSONObject` `PCFShadowMap` `PCFSoftShadowMap`
`PMREMGenerator` `PMREMGeneratorOptions` `ParseTrackNameResults` `Path` `PathJSON`
`PerspectiveCamera` `PerspectiveCameraJSON` `PerspectiveCameraJSONObject` `PixelFormat`
`PixelFormatGPU` `Plane` `PlaneGeometry` `PlaneHelper` `PlaneJSON` `PointLight`
`PointLightHelper` `PointLightJSON` `PointLightShadow` `Points` `PointsMaterial`
`PointsMaterialParameters` `PointsMaterialProperties` `PolarGridHelper` `PolyhedronGeometry`
`PositionalAudio` `PropertyBinding` `PropertyMixer` `QuadraticBezierCurve`
`QuadraticBezierCurve3` `Quaternion` `QuaternionKeyframeTrack` `QuaternionLike`
`QuaternionLinearInterpolant` `QuaternionTuple` `R11_EAC_Format` `RED_GREEN_RGTC2_Format`
`RED_RGTC1_Format` `REVISION` `RG11_EAC_Format` `RGB` `RGBADepthPacking` `RGBAFormat`
`RGBAIntegerFormat` `RGBA_ASTC_10x10_Format` `RGBA_ASTC_10x5_Format` `RGBA_ASTC_10x6_Format`
`RGBA_ASTC_10x8_Format` `RGBA_ASTC_12x10_Format` `RGBA_ASTC_12x12_Format` `RGBA_ASTC_4x4_Format`
`RGBA_ASTC_5x4_Format` `RGBA_ASTC_5x5_Format` `RGBA_ASTC_6x5_Format` `RGBA_ASTC_6x6_Format`
`RGBA_ASTC_8x5_Format` `RGBA_ASTC_8x6_Format` `RGBA_ASTC_8x8_Format` `RGBA_BPTC_Format`
`RGBA_ETC2_EAC_Format` `RGBA_PVRTC_2BPPV1_Format` `RGBA_PVRTC_4BPPV1_Format`
`RGBA_S3TC_DXT1_Format` `RGBA_S3TC_DXT3_Format` `RGBA_S3TC_DXT5_Format` `RGBDepthPacking`
`RGBFormat` `RGBIntegerFormat` `RGB_BPTC_SIGNED_Format` `RGB_BPTC_UNSIGNED_Format`
`RGB_ETC1_Format` `RGB_ETC2_Format` `RGB_PVRTC_2BPPV1_Format` `RGB_PVRTC_4BPPV1_Format`
`RGB_S3TC_DXT1_Format` `RGDepthPacking` `RGFormat` `RGIntegerFormat` `RawShaderMaterial` `Ray`
`Raycaster` `RaycasterParameters` `RectAreaLight` `RedFormat` `RedIntegerFormat`
`ReinhardToneMapping` `RenderItem` `RenderObjectRefreshType` `RenderTarget` `RenderTarget3D`
`RenderTargetEventMap` `RenderTargetOptions` `RepeatWrapping` `ReplaceStencilOp`
`ReverseSubtractEquation` `RingGeometry` `SIGNED_R11_EAC_Format` `SIGNED_RED_GREEN_RGTC2_Format`
`SIGNED_RED_RGTC1_Format` `SIGNED_RG11_EAC_Format` `SRGBColorSpace` `SRGBToLinear`
`SRGBTransfer` `Scene` `SceneJSON` `SceneJSONObject` `SerializedImage` `ShaderChunk` `ShaderLib`
`ShaderLibShader` `ShaderMaterial` `ShaderMaterialJSON` `ShaderMaterialParameters`
`ShaderMaterialProperties` `ShaderMaterialUniformJSON` `ShadowMapType` `ShadowMaterial`
`ShadowMaterialParameters` `ShadowMaterialProperties` `Shape` `ShapeGeometry` `ShapeJSON`
`ShapePath` `ShapeUtils` `ShortType` `Side` `Skeleton` `SkeletonHelper` `SkeletonJSON`
`SkinnedMesh` `SkinnedMeshJSON` `SkinnedMeshJSONObject` `Source` `Sphere` `SphereGeometry`
`SphereJSON` `Spherical` `SphericalHarmonics3` `SplineCurve` `SpotLight` `SpotLightHelper`
`SpotLightJSON` `SpotLightShadow` `SpotLightShadowJSON` `Sprite` `SpriteMaterial`
`SpriteMaterialParameters` `SpriteMaterialProperties` `SrcAlphaFactor` `SrcAlphaSaturateFactor`
`SrcColorFactor` `StaticCopyUsage` `StaticDrawUsage` `StaticReadUsage` `StencilFunc` `StencilOp`
`StereoCamera` `StreamCopyUsage` `StreamDrawUsage` `StreamReadUsage` `StringKeyframeTrack`
`SubtractEquation` `SubtractiveBlending` `TOUCH` `TangentSpaceNormalMap` `TetrahedronGeometry`
`Texture` `TextureComparisonFunction` `TextureDataType` `TextureEventMap` `TextureFilter`
`TextureJSON` `TextureLoader` `TextureParameters` `TextureSource` `TextureSourceJSON`
`TextureUtils` `Timer` `TimestampQuery` `ToneMapping` `TorusGeometry` `TorusGeometryJSON`
`TorusKnotGeometry` `Triangle` `TriangleFanDrawMode` `TriangleStripDrawMode` `TrianglesDrawMode`
`TrianglesDrawModes` `TubeGeometry` `TypedArray` `TypedArrayConstructor` `UVGenerator`
`UVMapping` `Uint16BufferAttribute` `Uint32BufferAttribute` `Uint8BufferAttribute`
`Uint8ClampedBufferAttribute` `Uniform` `UniformsGroup` `UniformsGroupEventMap` `UniformsLib`
`UniformsUtils` `UnsignedByteType` `UnsignedInt101111Type` `UnsignedInt248Type`
`UnsignedInt5999Type` `UnsignedIntType` `UnsignedShort4444Type` `UnsignedShort5551Type`
`UnsignedShortType` `Usage` `VSMShadowMap` `Vector2` `Vector2Like` `Vector2Tuple` `Vector3`
`Vector3Like` `Vector3Tuple` `Vector4` `Vector4Like` `Vector4Tuple` `VectorKeyframeTrack`
`VideoFrameTexture` `VideoTexture` `WebGL3DRenderTarget` `WebGLArrayRenderTarget`
`WebGLAttributes` `WebGLBindingStates` `WebGLBufferRenderer` `WebGLCapabilities`
`WebGLCapabilitiesParameters` `WebGLClipping` `WebGLColorBuffer` `WebGLCoordinateSystem`
`WebGLCubeRenderTarget` `WebGLDebug` `WebGLDepthBuffer` `WebGLEnvironments` `WebGLExtensions`
`WebGLGeometries` `WebGLIndexedBufferRenderer` `WebGLInfo` `WebGLLights` `WebGLLightsState`
`WebGLObjects` `WebGLProgram` `WebGLProgramParameters` `WebGLProgramParametersWithUniforms`
`WebGLPrograms` `WebGLProperties` `WebGLRenderList` `WebGLRenderLists` `WebGLRenderTarget`
`WebGLRenderer` `WebGLRendererParameters` `WebGLShader` `WebGLShadowMap` `WebGLState`
`WebGLStencilBuffer` `WebGLTextures` `WebGLUniforms` `WebGLUtils` `WebGPUCoordinateSystem`
`WebXRArrayCamera` `WebXRCamera` `WebXRController` `WebXRDepthSensing` `WebXRManager`
`WebXRManagerEventMap` `WebXRSpaceEventMap` `WireframeGeometry` `WrapAroundEnding` `Wrapping`
`XRControllerEventType` `XRGripSpace` `XRHandInputState` `XRHandJoints` `XRHandSpace`
`XRJointSpace` `XRTargetRaySpace` `ZeroCurvatureEnding` `ZeroFactor` `ZeroSlopeEnding`
`ZeroStencilOp` `createCanvasElement` `error` `getConsoleFunction` `log` `setConsoleFunction`
`warn` `warnOnce`

</details>
