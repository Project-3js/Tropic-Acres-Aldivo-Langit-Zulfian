import { Canvas, useThree } from '@react-three/fiber';
import { memo, useEffect } from 'react';
import { FARM_MOTOR, FARM_MOTOR_HEADING } from '../data/catalog';
import { selectActiveFarm, useGameStore } from '../store/useGameStore';
import { screenProjector } from '../systems/ScreenProject';
import { prewarmCropGeometries } from './AssetRegistry';
import { BlobShadows } from './BlobShadows';
import { CameraRig } from './CameraRig';
import { CropsAndObstacles } from './CropsAndObstacles';
import { FarmStructures } from './FarmStructures';
import { MarketNPCs } from './MarketNPCs';
import { Motorbike } from './Motorbike';
import { ParticleSystem } from './Particles';
import { BASE_DPR, PerfMonitor } from './PerfMonitor';
import { FrameDriver } from '../systems/FrameBus';
import { PakTani, PlayerCharacter } from './PlayerCharacter';
import { FarmGround, SceneEnvironment } from './SceneEnvironment';
import { ShiftingFence } from './ShiftingFence';
import { FarmSpriteLabels } from './SpriteLabels';
import { TownScene } from './TownScene';
import { FarmWorkers } from './FarmWorkers';
import { PakTaniDistrictScene } from './PakTaniDistrictScene';
import { Umbrellas } from './Umbrellas';
import { WeatherEffects3D } from './WeatherEffects3D';
import { TutorialArrow3D, TutorialCompassArrow } from './TutorialArrow3D';


/** Mencatat kamera & ukuran kanvas untuk proyeksi teks mengambang (sekali per perubahan, bukan per frame) */
const ProjectorBinder = () => {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    screenProjector.camera = camera;
    screenProjector.width = size.width;
    screenProjector.height = size.height;
  }, [camera, size]);
  return null;
};

/** Scene kebun — berlangganan potongan data yang granular saja */
const FarmScene = memo(() => {
  const visible = useGameStore((s) => s.screen === 'MAIN_MENU' || s.location === 'farm');
  const gridObjects = useGameStore((s) => selectActiveFarm(s).gridObjects);
  const wilderness = useGameStore((s) => selectActiveFarm(s).wilderness);
  const fenceLevel = useGameStore((s) => selectActiveFarm(s).fenceLevel);
  const farmId = useGameStore((s) => selectActiveFarm(s).farmId);
  const farmName = useGameStore((s) => selectActiveFarm(s).farmName);
  const canopy = useGameStore((s) => selectActiveFarm(s).marketZone.canopyColorHex);
  const decorTools = useGameStore((s) => s.screen === 'PLAYING' && s.mode === 'decor');
  const pakTani = useGameStore((s) => s.screen === 'PLAYING' && s.mode === 'play' && s.tutorial.active);
  return (
    <group visible={visible}>
      <FarmGround fenceLevel={fenceLevel} decor={decorTools} />
      <ShiftingFence fenceLevel={fenceLevel} farmId={farmId} />
      <FarmStructures farmName={farmName} canopyColorHex={canopy} fenceLevel={fenceLevel} />
      <CropsAndObstacles gridObjects={gridObjects} wilderness={wilderness} fenceLevel={fenceLevel} showDecorTools={decorTools} />
      <MarketNPCs />
      <FarmWorkers />
      <Motorbike scene="farm" x={FARM_MOTOR.x} z={FARM_MOTOR.z} heading={FARM_MOTOR_HEADING} />
      {pakTani && <PakTani />}
      <FarmSpriteLabels />
    </group>
  );
});
FarmScene.displayName = 'FarmScene';

const TownGroup = memo(() => {
  const visible = useGameStore((s) => s.screen === 'PLAYING' && s.location === 'town');
  return (
    <group visible={visible}>
      <TownScene />
    </group>
  );
});
TownGroup.displayName = 'TownGroup';

/** Distrik Pertanian Pak Tani — grup di Canvas yang sama; dipasang setelah terbuka (Lv. 5) */
const DistrictGroup = memo(() => {
  const unlocked = useGameStore((s) => s.progress.level >= 5 || s.location === 'district');
  const visible = useGameStore((s) => s.screen === 'PLAYING' && s.location === 'district');
  if (!unlocked) return null;
  return (
    <group visible={visible}>
      <PakTaniDistrictScene />
    </group>
  );
});
DistrictGroup.displayName = 'DistrictGroup';

/** Canvas tunggal — tidak pernah di-unmount; Kebun ↔ Pasar Kota ↔ Distrik Pak Tani cukup menukar grup */
export const GameWorld = () => {
  const quality = useGameStore((s) => s.settings.quality);
  useEffect(() => {
    const ric = window.requestIdleCallback as ((cb: () => void) => number) | undefined;
    if (ric) ric(() => prewarmCropGeometries());
    else window.setTimeout(prewarmCropGeometries, 300);
  }, []);
  return (
    <Canvas
      // antialias & presisi shader hanya bisa ditetapkan saat konteks dibuat → buat ulang hanya saat kualitas diganti
      key={quality}
      className="game-canvas"
      orthographic
      shadows={quality === 'high' ? 'percentage' : false}
      dpr={BASE_DPR[quality]}
      camera={{ position: [50, 37, 70], zoom: 30, near: 0.1, far: 400 }}
      gl={{
        antialias: quality === 'high',
        powerPreference: 'high-performance',
        stencil: false,
        depth: true,
        alpha: false,
        precision: quality === 'low' ? 'mediump' : 'highp',
      }}
    >
      <FrameDriver />
      <SceneEnvironment />
      <CameraRig />
      <ProjectorBinder />
      <FarmScene />
      <TownGroup />
      <DistrictGroup />
      <PlayerCharacter />
      <BlobShadows />
      <TutorialArrow3D />
      <TutorialCompassArrow />
      <ParticleSystem />
      <Umbrellas />
      <WeatherEffects3D />
      <PerfMonitor />
    </Canvas>
  );
};
