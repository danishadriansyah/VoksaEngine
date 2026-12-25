import type {
  DataItemRecord,
  DataLootTableRecord,
  DataQuestRecord,
  ProjectDataTables,
} from '../types/project';

export function createDefaultDataTables(): ProjectDataTables {
  return {
    items: [
      {
        id: 'item_ember_potion',
        name: 'Ember Potion',
        icon: 'potion',
        category: 'consumable',
        rarity: 'common',
        value: 25,
        effect: 'heal',
        effectValue: 35,
        description: 'Restores 35 HP in the heat of battle.',
      },
      {
        id: 'item_forge_blade',
        name: 'Forge Blade',
        icon: 'sword',
        category: 'weapon',
        rarity: 'rare',
        value: 140,
        effect: 'none',
        effectValue: 0,
        description: 'Tempered obsidian edge forged in the Sanctum.',
      },
      {
        id: 'item_sanctum_key',
        name: 'Sanctum Key',
        icon: 'key',
        category: 'key',
        rarity: 'epic',
        value: 0,
        effect: 'score',
        effectValue: 100,
        description: 'Opens sealed boss chambers.',
      },
      {
        id: 'item_ember_gem',
        name: 'Ember Gem',
        icon: 'gem',
        category: 'material',
        rarity: 'rare',
        value: 60,
        effect: 'score',
        effectValue: 50,
        description: 'Radiant shard dropped by Shadow Slimes.',
      },
    ],
    quests: [
      {
        id: 'quest_clear_sanctum',
        title: 'Cleanse the Forge Sanctum',
        description: 'Defeat the Shadow Slimes guarding the inner portal.',
        objective: 'Defeat Slimes',
        targetCount: 3,
        rewardScore: 250,
        rewardItemId: 'item_sanctum_key',
        completed: false,
      },
    ],
    lootTables: [
      {
        id: 'loot_shadow_slime',
        name: 'Shadow Slime Drop',
        entries: [
          { itemId: 'item_ember_gem', weight: 65, minQty: 1, maxQty: 2 },
          { itemId: 'item_ember_potion', weight: 35, minQty: 1, maxQty: 1 },
        ],
      },
    ],
  };
}

export function getEffectiveDataTables(
  tables?: ProjectDataTables
): ProjectDataTables {
  if (!tables) return createDefaultDataTables();
  return {
    items: Array.isArray(tables.items) ? tables.items : [],
    quests: Array.isArray(tables.quests) ? tables.quests : [],
    lootTables: Array.isArray(tables.lootTables) ? tables.lootTables : [],
  };
}

export function findDataItem(
  tables: ProjectDataTables | undefined,
  idOrName: string
): DataItemRecord | undefined {
  const eff = getEffectiveDataTables(tables);
  const q = idOrName.trim().toLowerCase();
  return eff.items.find(
    (it) => it.id === idOrName || it.name.toLowerCase() === q
  );
}

export function findDataQuest(
  tables: ProjectDataTables | undefined,
  idOrTitle: string
): DataQuestRecord | undefined {
  const eff = getEffectiveDataTables(tables);
  const q = idOrTitle.trim().toLowerCase();
  return eff.quests.find(
    (qt) => qt.id === idOrTitle || qt.title.toLowerCase() === q
  );
}

export function rollLootTable(
  tables: ProjectDataTables | undefined,
  lootTableIdOrName: string,
  rng: () => number = Math.random
): { item: DataItemRecord; quantity: number } | null {
  const eff = getEffectiveDataTables(tables);
  const q = lootTableIdOrName.trim().toLowerCase();
  const table: DataLootTableRecord | undefined = eff.lootTables.find(
    (t) => t.id === lootTableIdOrName || t.name.toLowerCase() === q
  );
  if (!table || table.entries.length === 0) return null;

  const totalWeight = table.entries.reduce(
    (sum, e) => sum + Math.max(0, e.weight),
    0
  );
  if (totalWeight <= 0) return null;

  let pick = Math.max(0, Math.min(0.999999, rng())) * totalWeight;
  let chosen = table.entries[table.entries.length - 1];
  for (const entry of table.entries) {
    const w = Math.max(0, entry.weight);
    if (pick < w) {
      chosen = entry;
      break;
    }
    pick -= w;
  }

  const item = eff.items.find((i) => i.id === chosen.itemId);
  if (!item) return null;
  const minQ = Math.max(1, Math.trunc(chosen.minQty || 1));
  const maxQ = Math.max(minQ, Math.trunc(chosen.maxQty || minQ));
  const quantity =
    minQ === maxQ ? minQ : minQ + Math.floor(Math.max(0, Math.min(0.999999, rng())) * (maxQ - minQ + 1));
  return { item, quantity };
}
