import type { ComponentType, EntityComponent } from './components';
import type {
  AssetRecord,
  CameraMode,
  DayNightCycleConfig,
  EntityPreset,
  HudConfig,
  LocalizationConfig,
  PostProcessingConfig,
  ProjectDataTables,
  ProjectSettings,
  Transform,
  VoksaProject,
} from './project';

export interface TilePaintCell {
  x: number;
  y: number;
  z?: number;
  tileId: number | null;
}

export type SceneCommand =
  | {
      type: 'CREATE_ENTITY';
      entityId?: string;
      name: string;
      parentId?: string | null;
      prefabId?: string | null;
      preset?: EntityPreset;
      transform?: Partial<Transform>;
      components?: EntityComponent[];
      assetId?: string;
    }
  | {
      type: 'DELETE_ENTITY';
      entityId: string;
    }
  | {
      type: 'UPDATE_ENTITY';
      entityId: string;
      patch: {
        name?: string;
        visible?: boolean;
        locked?: boolean;
        prefabId?: string | null;
      };
    }
  | {
      type: 'REPARENT_ENTITY';
      entityId: string;
      newParentId: string | null;
      index?: number;
    }
  | {
      type: 'UPDATE_TRANSFORM';
      entityId: string;
      transform: Partial<Transform>;
    }
  | {
      type: 'ADD_COMPONENT';
      entityId: string;
      componentType?: ComponentType;
      component?: EntityComponent;
    }
  | {
      type: 'UPDATE_COMPONENT';
      entityId: string;
      componentId: string;
      patch: Record<string, unknown>;
    }
  | {
      type: 'REMOVE_COMPONENT';
      entityId: string;
      componentId: string;
    }
  | {
      type: 'PAINT_TILES';
      entityId: string;
      layerId?: string;
      cells: TilePaintCell[];
    }
  | {
      type: 'IMPORT_ASSET';
      asset: AssetRecord;
    }
  | {
      type: 'UPDATE_ASSET';
      assetId: string;
      patch: Record<string, unknown>;
    }
  | {
      type: 'DELETE_ASSET';
      assetId: string;
    }
  | {
      type: 'CREATE_SCENE';
      sceneId?: string;
      name: string;
      cameraMode?: CameraMode;
    }
  | {
      type: 'SWITCH_SCENE';
      sceneId: string;
    }
  | {
      type: 'UPDATE_SCENE';
      sceneId?: string;
      patch: {
        name?: string;
        cameraMode?: CameraMode;
        backgroundColor?: string;
        ambientLightColor?: string;
        ambientLightIntensity?: number;
        fogEnabled?: boolean;
        fogColor?: string;
        fogNear?: number;
        fogFar?: number;
        dayNightCycle?: Partial<DayNightCycleConfig>;
        postProcessing?: Partial<PostProcessingConfig>;
      };
    }
  | {
      type: 'UPDATE_HUD';
      patch: Partial<HudConfig>;
    }
  | {
      type: 'SYNC_PREFAB_INSTANCES';
      prefabId: string;
      /** If provided, first copies this entity's components & scale back into the PrefabAsset template before syncing all linked instances */
      sourceEntityId?: string;
    }
  | {
      type: 'UPDATE_PROJECT_SETTINGS';
      name?: string;
      patch?: Partial<ProjectSettings>;
    }
  | {
      type: 'UPDATE_DATA_TABLES';
      patch: Partial<ProjectDataTables>;
    }
  | {
      type: 'UPDATE_LOCALIZATION';
      patch: Partial<LocalizationConfig>;
    };

export interface SceneCommandResult {
  project: VoksaProject;
  changed: boolean;
  createdEntityIds: string[];
  createdSceneId?: string;
  createdAssetIds: string[];
  selectedEntityIdOverride?: string | null;
  errors: string[];
}
