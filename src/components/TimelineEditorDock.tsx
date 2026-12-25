import { Film, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { generateId, getActiveScene } from '../engine/commandDispatcher';
import {
  ANIMATABLE_PROPERTIES,
  evaluateAnimationTrack,
  readEntityProperty,
} from '../runtime/AnimationRuntime';
import { useEngineStore } from '../store/useEngineStore';
import type {
  AnimatableProperty,
  AnimationClip,
  AnimationKeyframe,
  AnimationPlayerComponent,
  KeyframeEasing,
} from '../types/components';

export function TimelineEditorDock() {
  const project = useEngineStore((s) => s.runtimeProject ?? s.project);
  const selectedEntityId = useEngineStore((s) => s.selectedEntityId);
  const selectEntity = useEngineStore((s) => s.selectEntity);
  const executeCommands = useEngineStore((s) => s.executeCommands);

  const scene = getActiveScene(project);
  const animEntities = Object.values(scene.entities).filter((e) =>
    e.components.some((c) => c.type === 'AnimationPlayer')
  );

  const selectedEntity = selectedEntityId
    ? scene.entities[selectedEntityId] ?? null
    : null;
  const targetEntity =
    (selectedEntity?.components.some((c) => c.type === 'AnimationPlayer')
      ? selectedEntity
      : animEntities[0]) ?? null;

  const animComp = targetEntity?.components.find(
    (c): c is AnimationPlayerComponent => c.type === 'AnimationPlayer'
  );

  const [playhead, setPlayhead] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [newTrackProp, setNewTrackProp] =
    useState<AnimatableProperty>('position.x');
  const [selectedKf, setSelectedKf] = useState<{
    trackId: string;
    kfId: string;
  } | null>(null);

  const activeClip: AnimationClip | null = animComp
    ? animComp.clips.find((c) => c.id === animComp.activeClipId) ??
      animComp.clips[0] ??
      null
    : null;

  const duration = Math.max(0.1, activeClip?.duration ?? 2);

  useEffect(() => {
    if (!previewPlaying || !activeClip) return;
    let rafId = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setPlayhead((prev) => {
        const next = prev + dt * (animComp?.speed || 1);
        if (next >= duration) {
          if (activeClip.loop) return next % duration;
          setPreviewPlaying(false);
          return duration;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [previewPlaying, activeClip, duration, animComp?.speed]);

  if (!targetEntity || !animComp || !activeClip) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 p-4 bg-[#121318]/60 text-xs text-[#76767d]">
        <Film className="w-6 h-6 text-[#e07a42]/70" />
        <p>
          Select an entity and attach an{' '}
          <span className="text-[#ffb692] font-semibold">AnimationPlayer</span>{' '}
          to animate transforms, opacity, or lights on a keyframe timeline.
        </p>
        {selectedEntity && (
          <button
            type="button"
            onClick={() =>
              executeCommands(
                [
                  {
                    type: 'ADD_COMPONENT',
                    entityId: selectedEntity.id,
                    componentType: 'AnimationPlayer',
                  },
                ],
                `Added AnimationPlayer to "${selectedEntity.name}".`
              )
            }
            className="px-3 py-1.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add AnimationPlayer to {selectedEntity.name}</span>
          </button>
        )}
      </div>
    );
  }

  const updateClips = (
    nextClips: AnimationClip[],
    nextActiveId?: string | null,
    label = 'Updated animation timeline.'
  ) => {
    executeCommands(
      [
        {
          type: 'UPDATE_COMPONENT',
          entityId: targetEntity.id,
          componentId: animComp.id,
          patch: {
            clips: nextClips,
            ...(nextActiveId !== undefined ? { activeClipId: nextActiveId } : {}),
          },
        },
      ],
      label
    );
  };

  const patchActiveClip = (
    updater: (clip: AnimationClip) => AnimationClip,
    label?: string
  ) => {
    const nextClips = animComp.clips.map((c) =>
      c.id === activeClip.id ? updater(c) : c
    );
    updateClips(nextClips, undefined, label);
  };

  const applyPoseAtPlayhead = () => {
    const pos = [...targetEntity.transform.position] as [number, number, number];
    const rot = [...targetEntity.transform.rotation] as [number, number, number];
    const scl = [...targetEntity.transform.scale] as [number, number, number];
    let transformChanged = false;

    for (const tr of activeClip.tracks) {
      const v = evaluateAnimationTrack(tr, playhead);
      if (v === null) continue;
      if (tr.property === 'position.x') { pos[0] = v; transformChanged = true; }
      else if (tr.property === 'position.y') { pos[1] = v; transformChanged = true; }
      else if (tr.property === 'position.z') { pos[2] = v; transformChanged = true; }
      else if (tr.property === 'rotation.x') { rot[0] = v; transformChanged = true; }
      else if (tr.property === 'rotation.y') { rot[1] = v; transformChanged = true; }
      else if (tr.property === 'rotation.z') { rot[2] = v; transformChanged = true; }
      else if (tr.property === 'scale.x') { scl[0] = Math.max(0.01, v); transformChanged = true; }
      else if (tr.property === 'scale.y') { scl[1] = Math.max(0.01, v); transformChanged = true; }
      else if (tr.property === 'scale.z') { scl[2] = Math.max(0.01, v); transformChanged = true; }
    }

    if (transformChanged) {
      executeCommands(
        [
          {
            type: 'UPDATE_TRANSFORM',
            entityId: targetEntity.id,
            transform: { position: pos, rotation: rot, scale: scl },
          },
        ],
        `Applied animation pose at ${playhead.toFixed(2)}s.`
      );
    }
  };

  const recordKeyframeOnTrack = (trackId: string, property: AnimatableProperty) => {
    const roundedTime = Math.round(playhead * 100) / 100;
    const currentVal = Math.round(readEntityProperty(targetEntity, property) * 1000) / 1000;
    const newKfId = generateId('kf');
    patchActiveClip(
      (clip) => ({
        ...clip,
        tracks: clip.tracks.map((t) => {
          if (t.id !== trackId) return t;
          const filtered = t.keyframes.filter(
            (k) => Math.abs(k.time - roundedTime) > 0.02
          );
          const nextKfs: AnimationKeyframe[] = [
            ...filtered,
            {
              id: newKfId,
              time: roundedTime,
              value: currentVal,
              easing: 'easeInOut' as KeyframeEasing,
            },
          ].sort((a, b) => a.time - b.time);
          return { ...t, keyframes: nextKfs };
        }),
      }),
      `Recorded ${property} keyframe at ${roundedTime}s.`
    );
    setSelectedKf({ trackId, kfId: newKfId });
  };

  const activeSelectedTrack = selectedKf
    ? activeClip.tracks.find((t) => t.id === selectedKf.trackId) ?? null
    : null;
  const activeSelectedKf =
    activeSelectedTrack && selectedKf
      ? activeSelectedTrack.keyframes.find((k) => k.id === selectedKf.kfId) ?? null
      : null;

  return (
    <div className="flex-1 flex flex-col bg-[#121318]/80 overflow-hidden text-xs">
      {/* Top Timeline Controls */}
      <div className="px-2.5 py-1.5 border-b border-[#2f3035] bg-[#1a1b20] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <select
            value={targetEntity.id}
            onChange={(e) => selectEntity(e.target.value)}
            className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-0.5 text-[11px] text-[#ffb692]"
          >
            {animEntities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          <select
            value={activeClip.id}
            onChange={(e) =>
              updateClips(animComp.clips, e.target.value, 'Selected animation clip.')
            }
            className="bg-[#0d0e13] border border-[#2f3035] rounded px-2 py-0.5 text-[11px] text-[#e3e2e8]"
          >
            {animComp.clips.map((cl) => (
              <option key={cl.id} value={cl.id}>
                Clip: {cl.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              const id = generateId('clip');
              const newClip: AnimationClip = {
                id,
                name: `Clip ${animComp.clips.length + 1}`,
                duration: 2.0,
                loop: true,
                tracks: [],
              };
              updateClips([...animComp.clips, newClip], id, `Created clip "${newClip.name}".`);
            }}
            className="px-2 py-0.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[10px] text-[#5cd6ed] cursor-pointer"
          >
            + Clip
          </button>

          <button
            type="button"
            onClick={() => setPreviewPlaying((p) => !p)}
            className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
              previewPlaying
                ? 'bg-[#e07a42] text-[#1a0a00] border-[#ffb692] font-semibold'
                : 'bg-[#292a2f] text-[#e3e2e8] border-[#3f4149]'
            }`}
          >
            {previewPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span className="font-mono">{playhead.toFixed(2)}s</span>
          </button>

          <button
            type="button"
            onClick={applyPoseAtPlayhead}
            title="Apply interpolated keyframe values at playhead to entity transform"
            className="px-2 py-0.5 rounded bg-[#004e5a]/70 hover:bg-[#5cd6ed] text-[#5cd6ed] hover:text-[#1a0a00] border border-[#5cd6ed]/60 text-[10px] font-medium cursor-pointer"
          >
            Preview Pose
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 font-mono text-[10px] text-[#b4b3bc]">
            <span>Dur</span>
            <input
              type="number"
              min={0.2}
              step={0.25}
              value={activeClip.duration}
              onChange={(e) =>
                patchActiveClip((c) => ({
                  ...c,
                  duration: Math.max(0.2, parseFloat(e.target.value) || 1),
                }))
              }
              className="w-14 bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[10px] text-[#e3e2e8]"
            />
            <span>s</span>
          </label>

          <label className="flex items-center gap-1 text-[10px] text-[#b4b3bc] cursor-pointer">
            <input
              type="checkbox"
              checked={activeClip.loop}
              onChange={(e) =>
                patchActiveClip((c) => ({ ...c, loop: e.target.checked }))
              }
              className="accent-[#e07a42]"
            />
            <span>Loop</span>
          </label>

          <select
            value={newTrackProp}
            onChange={(e) => setNewTrackProp(e.target.value as AnimatableProperty)}
            className="bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[10px] text-[#e3e2e8]"
          >
            {ANIMATABLE_PROPERTIES.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              if (activeClip.tracks.some((t) => t.property === newTrackProp)) return;
              const startVal =
                Math.round(readEntityProperty(targetEntity, newTrackProp) * 1000) /
                1000;
              patchActiveClip(
                (c) => ({
                  ...c,
                  tracks: [
                    ...c.tracks,
                    {
                      id: generateId('trk'),
                      property: newTrackProp,
                      keyframes: [
                        {
                          id: generateId('kf'),
                          time: 0,
                          value: startVal,
                          easing: 'easeInOut',
                        },
                      ],
                    },
                  ],
                }),
                `Added ${newTrackProp} animation track.`
              );
            }}
            className="px-2 py-0.5 rounded bg-[#3d2d25] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] border border-[#e07a42]/60 text-[10px] font-semibold cursor-pointer"
          >
            + Track
          </button>
        </div>
      </div>

      {/* Playhead Scrubber Ruler */}
      <div className="px-2.5 py-1 border-b border-[#2f3035] flex items-center gap-2 bg-[#0d0e13]">
        <span className="w-40 shrink-0 font-mono text-[10px] text-[#76767d]">
          Playhead ({((playhead / duration) * 100).toFixed(0)}%)
        </span>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.02}
          value={Math.min(duration, playhead)}
          onChange={(e) => setPlayhead(parseFloat(e.target.value) || 0)}
          className="flex-1 accent-[#e07a42]"
        />
      </div>

      {/* Track Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#2f3035]/60">
        {activeClip.tracks.length === 0 ? (
          <div className="p-3 text-[11px] text-[#76767d]">
            No tracks in this clip yet — pick a property above and click{' '}
            <span className="text-[#ffb692]">+ Track</span>.
          </div>
        ) : (
          activeClip.tracks.map((track) => {
            const evalVal = evaluateAnimationTrack(track, playhead);
            return (
              <div
                key={track.id}
                className="flex items-center px-2.5 py-1.5 gap-2 hover:bg-[#1a1b20]/60"
              >
                <div className="w-40 shrink-0 flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] text-[#e3e2e8] truncate">
                      {track.property}
                    </div>
                    <div className="font-mono text-[9px] text-[#5cd6ed]">
                      val: {evalVal !== null ? evalVal.toFixed(2) : '—'}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => recordKeyframeOnTrack(track.id, track.property)}
                      title="Record current entity value at Playhead"
                      className="px-1.5 py-0.5 rounded bg-[#292a2f] hover:bg-[#e07a42] text-[#ffb692] hover:text-[#1a0a00] font-mono text-[9px] cursor-pointer"
                    >
                      +KF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patchActiveClip((c) => ({
                          ...c,
                          tracks: c.tracks.filter((t) => t.id !== track.id),
                        }))
                      }
                      title="Remove Track"
                      className="p-0.5 text-[#76767d] hover:text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Keyframe Lane */}
                <div className="relative flex-1 h-6 bg-[#0d0e13] border border-[#2f3035] rounded">
                  {/* Playhead Line */}
                  <div
                    style={{ left: `${Math.min(100, (playhead / duration) * 100)}%` }}
                    className="absolute inset-y-0 w-px bg-[#e07a42] pointer-events-none"
                  />
                  {track.keyframes.map((kf) => {
                    const pct = Math.max(0, Math.min(100, (kf.time / duration) * 100));
                    const isSel =
                      selectedKf?.trackId === track.id && selectedKf?.kfId === kf.id;
                    return (
                      <button
                        key={kf.id}
                        type="button"
                        onClick={() => {
                          setSelectedKf({ trackId: track.id, kfId: kf.id });
                          setPlayhead(kf.time);
                        }}
                        style={{ left: `${pct}%` }}
                        title={`${track.property} @ ${kf.time}s = ${kf.value} (${kf.easing})`}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border cursor-pointer ${
                          isSel
                            ? 'bg-[#5cd6ed] border-white scale-125'
                            : 'bg-[#ffb692] border-[#1a0a00] hover:bg-[#5cd6ed]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Selected Keyframe Inline Editor */}
      {activeSelectedTrack && activeSelectedKf && (
        <div className="px-2.5 py-1 border-t border-[#2f3035] bg-[#1e1f24] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
          <span className="text-[#5cd6ed] font-bold">
            KF: {activeSelectedTrack.property}
          </span>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1">
              <span className="text-[#76767d]">t(s)</span>
              <input
                type="number"
                step={0.05}
                min={0}
                max={duration}
                value={activeSelectedKf.time}
                onChange={(e) => {
                  const nextT = Math.max(
                    0,
                    Math.min(duration, parseFloat(e.target.value) || 0)
                  );
                  patchActiveClip((c) => ({
                    ...c,
                    tracks: c.tracks.map((t) =>
                      t.id === activeSelectedTrack.id
                        ? {
                            ...t,
                            keyframes: t.keyframes
                              .map((k) =>
                                k.id === activeSelectedKf.id
                                  ? { ...k, time: nextT }
                                  : k
                              )
                              .sort((a, b) => a.time - b.time),
                          }
                        : t
                    ),
                  }));
                }}
                className="w-14 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 text-[#e3e2e8]"
              />
            </label>
            <label className="flex items-center gap-1">
              <span className="text-[#76767d]">val</span>
              <input
                type="number"
                step={0.1}
                value={activeSelectedKf.value}
                onChange={(e) => {
                  const nextV = parseFloat(e.target.value) || 0;
                  patchActiveClip((c) => ({
                    ...c,
                    tracks: c.tracks.map((t) =>
                      t.id === activeSelectedTrack.id
                        ? {
                            ...t,
                            keyframes: t.keyframes.map((k) =>
                              k.id === activeSelectedKf.id
                                ? { ...k, value: nextV }
                                : k
                            ),
                          }
                        : t
                    ),
                  }));
                }}
                className="w-16 bg-[#0d0e13] border border-[#2f3035] rounded px-1 py-0.5 text-[#ffb692]"
              />
            </label>
            <select
              value={activeSelectedKf.easing}
              onChange={(e) => {
                const nextEase = e.target.value as KeyframeEasing;
                patchActiveClip((c) => ({
                  ...c,
                  tracks: c.tracks.map((t) =>
                    t.id === activeSelectedTrack.id
                      ? {
                          ...t,
                          keyframes: t.keyframes.map((k) =>
                            k.id === activeSelectedKf.id
                              ? { ...k, easing: nextEase }
                              : k
                          ),
                        }
                      : t
                  ),
                }));
              }}
              className="bg-[#0d0e13] border border-[#2f3035] rounded px-1.5 py-0.5 text-[#e3e2e8]"
            >
              <option value="linear">Linear</option>
              <option value="easeInOut">Ease In-Out</option>
              <option value="easeOut">Ease Out</option>
              <option value="step">Step</option>
            </select>
            <button
              type="button"
              onClick={() => {
                patchActiveClip((c) => ({
                  ...c,
                  tracks: c.tracks.map((t) =>
                    t.id === activeSelectedTrack.id
                      ? {
                          ...t,
                          keyframes: t.keyframes.filter(
                            (k) => k.id !== activeSelectedKf.id
                          ),
                        }
                      : t
                  ),
                }));
                setSelectedKf(null);
              }}
              className="px-1.5 py-0.5 rounded bg-[#3d2022] text-[#f87171] hover:bg-[#f87171] hover:text-[#1a0a00] cursor-pointer"
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
