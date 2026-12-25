import { FilePlus2, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import {
  createProjectFromTemplate,
  PROJECT_TEMPLATES,
  type ProjectTemplateId,
} from '../engine/projectTemplates';
import { useEngineStore } from '../store/useEngineStore';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
}

export function NewProjectModal({ open, onClose }: NewProjectModalProps) {
  const loadProject = useEngineStore((s) => s.loadProject);
  const [selected, setSelected] = useState<ProjectTemplateId>('hd2d_platformer');
  const [customName, setCustomName] = useState('');

  if (!open) return null;

  const handleCreate = () => {
    const project = createProjectFromTemplate(selected, customName);
    loadProject(project, `Created project from template "${selected}".`);
    setCustomName('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#1a1b20] border border-[#3f4149] rounded-lg shadow-2xl overflow-hidden">
        <div className="h-10 px-3.5 bg-[#1e1f24] border-b border-[#2f3035] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-[#e07a42]" />
            <span className="font-headline text-xs font-bold uppercase tracking-wider text-[#e3e2e8]">
              New Project from Template
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#292a2f] text-[#b4b3bc] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PROJECT_TEMPLATES.map((tpl) => {
              const active = selected === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSelected(tpl.id)}
                  className={`text-left rounded-md border p-3 space-y-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3d2d25]/60 border-[#e07a42] ring-1 ring-[#ffb692]/50'
                      : 'bg-[#121318] border-[#2f3035] hover:border-[#5cd6ed]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-xs font-bold text-[#e3e2e8]">
                      {tpl.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#0d0e13] border border-[#2f3035] font-mono text-[9px] text-[#5cd6ed] shrink-0">
                      {tpl.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#b4b3bc] leading-relaxed">
                    {tpl.description}
                  </p>
                </button>
              );
            })}
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] text-[#b4b3bc]">
              Custom Project Name (optional)
            </span>
            <input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Leave blank to use template default name"
              className="w-full bg-[#0d0e13] border border-[#2f3035] focus:border-[#e07a42] rounded px-2.5 py-1.5 text-xs outline-none"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2f3035]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded bg-[#292a2f] hover:bg-[#34343a] border border-[#3f4149] text-[#e3e2e8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreate}
              className="px-4 py-1.5 rounded bg-[#e07a42] hover:bg-[#ffb692] text-[#1a0a00] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Create Project</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
