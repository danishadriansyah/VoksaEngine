import { Dice5, Languages, Plus, ScrollText, Sword, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { createDefaultHud, generateId } from '../engine/commandDispatcher';
import { getEffectiveDataTables, rollLootTable } from '../engine/dataTables';
import {
  getEffectiveLocalization,
  LOCALE_ORDER,
} from '../engine/localization';
import { useEngineStore } from '../store/useEngineStore';
import type {
  DataItemRecord,
  DataLootTableRecord,
  DataQuestRecord,
  InventorySlot,
  LocaleCode,
} from '../types/project';

type SubTab = 'items' | 'quests' | 'loot' | 'i18n';

export function DataTablesDock() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const executeCommands = useEngineStore((s) => s.executeCommands);
  const showToast = useEngineStore((s) => s.showToast);
  const [subTab, setSubTab] = useState<SubTab>('items');

  const tables = getEffectiveDataTables(project.dataTables);
  const localization = getEffectiveLocalization(project.localization);

  const commitTables = (
    patch: Partial<typeof tables>,
    label?: string
  ) => {
    executeCommands([{ type: 'UPDATE_DATA_TABLES', patch }], label);
  };

  const commitLoc = (
    patch: Partial<typeof localization>,
    label?: string
  ) => {
    executeCommands([{ type: 'UPDATE_LOCALIZATION', patch }], label);
  };

  const addLocaleEntry = () => {
    const key = `ui.key_${localization.entries.length + 1}`;
    commitLoc(
      {
        entries: [
          ...localization.entries,
          { key, en: 'New Text', id: 'Teks Baru', jp: '新しいテキスト' },
        ],
      },
      `Added localization key "${key}".`
    );
  };

  const addItem = () => {
    const nextItem: DataItemRecord = {
      id: generateId('item'),
      name: `New Item ${tables.items.length + 1}`,
      icon: 'gem',
      category: 'consumable',
      rarity: 'common',
      value: 10,
      effect: 'heal',
      effectValue: 20,
      description: 'Offline item resource.',
    };
    commitTables({ items: [...tables.items, nextItem] }, `Added item "${nextItem.name}".`);
  };

  const addQuest = () => {
    const nextQuest: DataQuestRecord = {
      id: generateId('quest'),
      title: `Quest ${tables.quests.length + 1}`,
      description: 'Complete this objective to earn rewards.',
      objective: 'Collect Relics',
      targetCount: 3,
      rewardScore: 150,
      rewardItemId: tables.items[0]?.id ?? null,
      completed: false,
    };
    commitTables({ quests: [...tables.quests, nextQuest] }, `Added quest "${nextQuest.title}".`);
  };

  const addLootTable = () => {
    const nextLoot: DataLootTableRecord = {
      id: generateId('loot'),
      name: `Loot Table ${tables.lootTables.length + 1}`,
      entries: tables.items[0]
        ? [{ itemId: tables.items[0].id, weight: 100, minQty: 1, maxQty: 1 }]
        : [],
    };
    commitTables(
      { lootTables: [...tables.lootTables, nextLoot] },
      `Added loot table "${nextLoot.name}".`
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-[#121318] overflow-hidden min-h-0">
      <div className="h-8 px-2.5 border-b border-[#2f3035] bg-[#1a1b20] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1">
          {(
            [
              ['items', 'Items', Sword, tables.items.length],
              ['quests', 'Quests', ScrollText, tables.quests.length],
              ['loot', 'Loot Tables', Dice5, tables.lootTables.length],
              ['i18n', 'Localization (EN/ID/JP)', Languages, localization.entries.length],
            ] as const
          ).map(([id, label, Icon, count]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                subTab === id
                  ? 'bg-[#3d2d25] text-[#ffb692] border border-[#e07a42]/60'
                  : 'text-[#b4b3bc] hover:text-[#e3e2e8]'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{label}</span>
              <span className="font-mono text-[9px] text-[#76767d]">({count})</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'i18n' && (
            <div className="flex items-center gap-1 bg-[#0d0e13] border border-[#2f3035] rounded p-0.5 font-mono text-[10px]">
              {LOCALE_ORDER.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() =>
                    commitLoc({ activeLocale: loc as LocaleCode }, `Switched locale to ${loc.toUpperCase()}.`)
                  }
                  className={`px-1.5 py-0.5 rounded uppercase cursor-pointer ${
                    localization.activeLocale === loc
                      ? 'bg-[#5cd6ed] text-[#1a0a00] font-bold'
                      : 'text-[#b4b3bc] hover:text-white'
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={
              subTab === 'items'
                ? addItem
                : subTab === 'quests'
                  ? addQuest
                  : subTab === 'loot'
                    ? addLootTable
                    : addLocaleEntry
            }
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-[10px] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>
              {subTab === 'items'
                ? 'New Item'
                : subTab === 'quests'
                  ? 'New Quest'
                  : subTab === 'loot'
                    ? 'New Loot Table'
                    : 'New Key'}
            </span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5 text-[11px]">
        {subTab === 'items' &&
          tables.items.map((item) => (
            <div
              key={item.id}
              className="grid grid-cols-12 gap-1.5 items-center bg-[#1a1b20] border border-[#2f3035] rounded px-2 py-1"
            >
              <input
                value={item.name}
                onChange={(e) =>
                  commitTables({
                    items: tables.items.map((i) =>
                      i.id === item.id ? { ...i, name: e.target.value } : i
                    ),
                  })
                }
                className="col-span-3 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[11px]"
              />
              <select
                value={item.icon}
                onChange={(e) =>
                  commitTables({
                    items: tables.items.map((i) =>
                      i.id === item.id
                        ? { ...i, icon: e.target.value as InventorySlot['icon'] }
                        : i
                    ),
                  })
                }
                className="col-span-2 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 text-[10px]"
              >
                <option value="potion">Potion</option>
                <option value="sword">Sword</option>
                <option value="key">Key</option>
                <option value="gem">Gem</option>
                <option value="fireball">Fireball</option>
                <option value="shield">Shield</option>
              </select>
              <select
                value={item.effect}
                onChange={(e) =>
                  commitTables({
                    items: tables.items.map((i) =>
                      i.id === item.id
                        ? { ...i, effect: e.target.value as DataItemRecord['effect'] }
                        : i
                    ),
                  })
                }
                className="col-span-2 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 text-[10px]"
              >
                <option value="heal">Heal HP</option>
                <option value="score">Add Score</option>
                <option value="projectile">Cast Bolt</option>
                <option value="none">Passive</option>
              </select>
              <input
                type="number"
                value={item.effectValue}
                onChange={(e) =>
                  commitTables({
                    items: tables.items.map((i) =>
                      i.id === item.id
                        ? { ...i, effectValue: parseFloat(e.target.value) || 0 }
                        : i
                    ),
                  })
                }
                title="Effect Value"
                className="col-span-1 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono text-[10px]"
              />
              <select
                value={item.rarity}
                onChange={(e) =>
                  commitTables({
                    items: tables.items.map((i) =>
                      i.id === item.id
                        ? { ...i, rarity: e.target.value as DataItemRecord['rarity'] }
                        : i
                    ),
                  })
                }
                className="col-span-2 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 text-[10px] text-[#5cd6ed]"
              >
                <option value="common">Common</option>
                <option value="rare">Rare</option>
                <option value="epic">Epic</option>
                <option value="legendary">Legendary</option>
              </select>
              <div className="col-span-2 flex items-center justify-end gap-1">
                <button
                  type="button"
                  title="Send Item to HUD Hotbar"
                  onClick={() => {
                    const hud = project.hud ?? createDefaultHud();
                    const slots = [...(hud.hotbarSlots ?? [])];
                    slots.push({
                      id: generateId('slot'),
                      name: item.name,
                      icon: item.icon,
                      count: 1,
                      effect: item.effect,
                      effectValue: item.effectValue,
                    });
                    executeCommands(
                      [
                        {
                          type: 'UPDATE_HUD',
                          patch: { showHotbar: true, hotbarSlots: slots.slice(-5) },
                        },
                      ],
                      `Added "${item.name}" to HUD Hotbar.`
                    );
                    showToast(`Sent "${item.name}" to Hotbar`);
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#004e5a]/70 hover:bg-[#5cd6ed] text-[#5cd6ed] hover:text-[#1a0a00] font-mono text-[9px] cursor-pointer"
                >
                  +Hotbar
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitTables({
                      items: tables.items.filter((i) => i.id !== item.id),
                    })
                  }
                  className="p-0.5 rounded hover:bg-[#3d2022] text-[#76767d] hover:text-[#f87171] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}

        {subTab === 'quests' &&
          tables.quests.map((q) => (
            <div
              key={q.id}
              className="grid grid-cols-12 gap-1.5 items-center bg-[#1a1b20] border border-[#2f3035] rounded px-2 py-1"
            >
              <input
                value={q.title}
                onChange={(e) =>
                  commitTables({
                    quests: tables.quests.map((x) =>
                      x.id === q.id ? { ...x, title: e.target.value } : x
                    ),
                  })
                }
                className="col-span-3 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[11px]"
              />
              <input
                value={q.objective}
                onChange={(e) =>
                  commitTables({
                    quests: tables.quests.map((x) =>
                      x.id === q.id ? { ...x, objective: e.target.value } : x
                    ),
                  })
                }
                className="col-span-3 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[11px]"
              />
              <input
                type="number"
                min={1}
                value={q.targetCount}
                onChange={(e) =>
                  commitTables({
                    quests: tables.quests.map((x) =>
                      x.id === q.id
                        ? { ...x, targetCount: Math.max(1, parseInt(e.target.value, 10) || 1) }
                        : x
                    ),
                  })
                }
                title="Target Count"
                className="col-span-1 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono text-[10px]"
              />
              <input
                type="number"
                min={0}
                value={q.rewardScore}
                onChange={(e) =>
                  commitTables({
                    quests: tables.quests.map((x) =>
                      x.id === q.id
                        ? { ...x, rewardScore: Math.max(0, parseInt(e.target.value, 10) || 0) }
                        : x
                    ),
                  })
                }
                title="Reward Score"
                className="col-span-2 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono text-[10px] text-[#ffb692]"
              />
              <select
                value={q.rewardItemId ?? ''}
                onChange={(e) =>
                  commitTables({
                    quests: tables.quests.map((x) =>
                      x.id === q.id ? { ...x, rewardItemId: e.target.value || null } : x
                    ),
                  })
                }
                className="col-span-2 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 text-[10px]"
              >
                <option value="">No Item Reward</option>
                {tables.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
              <div className="col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    commitTables({
                      quests: tables.quests.filter((x) => x.id !== q.id),
                    })
                  }
                  className="p-0.5 rounded hover:bg-[#3d2022] text-[#76767d] hover:text-[#f87171] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}

        {subTab === 'loot' &&
          tables.lootTables.map((lt) => (
            <div
              key={lt.id}
              className="bg-[#1a1b20] border border-[#2f3035] rounded p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  value={lt.name}
                  onChange={(e) =>
                    commitTables({
                      lootTables: tables.lootTables.map((x) =>
                        x.id === lt.id ? { ...x, name: e.target.value } : x
                      ),
                    })
                  }
                  className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-0.5 text-[11px] font-medium"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const rolled = rollLootTable(tables, lt.id);
                      showToast(
                        rolled
                          ? `Test Roll: ${rolled.item.name} ×${rolled.quantity}`
                          : 'No drop (add an item entry)'
                      );
                    }}
                    className="px-2 py-0.5 rounded bg-[#292a2f] hover:bg-[#35373e] border border-[#2f3035] text-[#5cd6ed] font-mono text-[9px] cursor-pointer"
                  >
                    Test Roll
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitTables({
                        lootTables: tables.lootTables.map((x) =>
                          x.id === lt.id && tables.items[0]
                            ? {
                                ...x,
                                entries: [
                                  ...x.entries,
                                  {
                                    itemId: tables.items[0].id,
                                    weight: 50,
                                    minQty: 1,
                                    maxQty: 1,
                                  },
                                ],
                              }
                            : x
                        ),
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-[#3d2d25] text-[#ffb692] text-[10px] cursor-pointer"
                  >
                    + Entry
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitTables({
                        lootTables: tables.lootTables.filter((x) => x.id !== lt.id),
                      })
                    }
                    className="p-0.5 rounded hover:bg-[#3d2022] text-[#76767d] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                {lt.entries.map((entry, idx) => (
                  <div key={idx} className="flex items-center gap-1.5 text-[10px]">
                    <select
                      value={entry.itemId}
                      onChange={(e) =>
                        commitTables({
                          lootTables: tables.lootTables.map((x) =>
                            x.id === lt.id
                              ? {
                                  ...x,
                                  entries: x.entries.map((en, i) =>
                                    i === idx ? { ...en, itemId: e.target.value } : en
                                  ),
                                }
                              : x
                          ),
                        })
                      }
                      className="flex-1 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5"
                    >
                      {tables.items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                    <span className="text-[#76767d]">Wt</span>
                    <input
                      type="number"
                      min={1}
                      value={entry.weight}
                      onChange={(e) =>
                        commitTables({
                          lootTables: tables.lootTables.map((x) =>
                            x.id === lt.id
                              ? {
                                  ...x,
                                  entries: x.entries.map((en, i) =>
                                    i === idx
                                      ? {
                                          ...en,
                                          weight: Math.max(1, parseInt(e.target.value, 10) || 1),
                                        }
                                      : en
                                  ),
                                }
                              : x
                          ),
                        })
                      }
                      className="w-12 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono"
                    />
                    <span className="text-[#76767d]">Qty</span>
                    <input
                      type="number"
                      min={1}
                      value={entry.minQty}
                      onChange={(e) =>
                        commitTables({
                          lootTables: tables.lootTables.map((x) =>
                            x.id === lt.id
                              ? {
                                  ...x,
                                  entries: x.entries.map((en, i) =>
                                    i === idx
                                      ? {
                                          ...en,
                                          minQty: Math.max(1, parseInt(e.target.value, 10) || 1),
                                        }
                                      : en
                                  ),
                                }
                              : x
                          ),
                        })
                      }
                      className="w-10 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono"
                    />
                    <span>–</span>
                    <input
                      type="number"
                      min={entry.minQty}
                      value={entry.maxQty}
                      onChange={(e) =>
                        commitTables({
                          lootTables: tables.lootTables.map((x) =>
                            x.id === lt.id
                              ? {
                                  ...x,
                                  entries: x.entries.map((en, i) =>
                                    i === idx
                                      ? {
                                          ...en,
                                          maxQty: Math.max(
                                            en.minQty,
                                            parseInt(e.target.value, 10) || en.minQty
                                          ),
                                        }
                                      : en
                                  ),
                                }
                              : x
                          ),
                        })
                      }
                      className="w-10 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}

        {subTab === 'i18n' && (
          <div className="space-y-1.5">
            <div className="text-[10px] text-[#76767d] px-1">
              Use <span className="font-mono text-[#5cd6ed]">@key</span> in HUD Banner, Labels, Cutscenes, or Dialogue nodes to auto-translate offline.
            </div>
            {localization.entries.map((entry, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-1.5 items-center bg-[#1a1b20] border border-[#2f3035] rounded px-2 py-1"
              >
                <input
                  value={entry.key}
                  onChange={(e) =>
                    commitLoc({
                      entries: localization.entries.map((x, i) =>
                        i === idx ? { ...x, key: e.target.value } : x
                      ),
                    })
                  }
                  className="col-span-2 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 font-mono text-[10px] text-[#5cd6ed]"
                />
                <input
                  value={entry.en}
                  placeholder="English"
                  onChange={(e) =>
                    commitLoc({
                      entries: localization.entries.map((x, i) =>
                        i === idx ? { ...x, en: e.target.value } : x
                      ),
                    })
                  }
                  className="col-span-3 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[11px]"
                />
                <input
                  value={entry.id}
                  placeholder="Indonesia"
                  onChange={(e) =>
                    commitLoc({
                      entries: localization.entries.map((x, i) =>
                        i === idx ? { ...x, id: e.target.value } : x
                      ),
                    })
                  }
                  className="col-span-3 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[11px]"
                />
                <input
                  value={entry.jp}
                  placeholder="日本語"
                  onChange={(e) =>
                    commitLoc({
                      entries: localization.entries.map((x, i) =>
                        i === idx ? { ...x, jp: e.target.value } : x
                      ),
                    })
                  }
                  className="col-span-3 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[11px]"
                />
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      commitLoc({
                        entries: localization.entries.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-0.5 rounded hover:bg-[#3d2022] text-[#76767d] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
