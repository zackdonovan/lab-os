"use client";

import type { SectionType, ProjectSectionRecord } from "@/lib/labframe/types";

type SectionDef = {
  type: SectionType;
  title: string;
  description: string;
  icon: string;
  defaultTitle: string;
};

const SECTION_LIBRARY: SectionDef[] = [
  {
    type: "data-log",
    title: "Experiment Log",
    description: "Log individual runs or experiments with timestamps, file attachments, and AI analysis.",
    icon: "🧪",
    defaultTitle: "Experiment Log",
  },
  {
    type: "corpus",
    title: "Data & Files",
    description: "Drag-and-drop large datasets (CSV, JSON, ROS bags, HDF5, Parquet, images up to 5 GB).",
    icon: "📦",
    defaultTitle: "Data Corpus",
  },
  {
    type: "analysis",
    title: "AI Analysis",
    description: "An AI workspace that reads your project context and runs to surface patterns and insights.",
    icon: "🤖",
    defaultTitle: "AI Analysis",
  },
  {
    type: "objective",
    title: "Objectives",
    description: "Goals, success criteria, and constraints for this project.",
    icon: "🎯",
    defaultTitle: "Project Objectives",
  },
  {
    type: "protocol",
    title: "Protocol",
    description: "Step-by-step SOP: defined inputs, reagents, conditions, and expected outputs.",
    icon: "📋",
    defaultTitle: "Protocol",
  },
  {
    type: "results",
    title: "Results",
    description: "Key metrics, outcomes, and conclusions from completed runs.",
    icon: "📊",
    defaultTitle: "Results",
  },
  {
    type: "timeline",
    title: "Timeline",
    description: "Milestones, checkpoints, and deadlines for the project.",
    icon: "📅",
    defaultTitle: "Timeline",
  },
  {
    type: "notes",
    title: "Notes",
    description: "Free-form notes, observations, and scratch space.",
    icon: "📝",
    defaultTitle: "Notes",
  },
  {
    type: "literature",
    title: "Literature",
    description: "Papers, references, and reading list relevant to this project.",
    icon: "📚",
    defaultTitle: "Literature & References",
  },
];

type SectionLibraryProps = {
  onAdd: (section: ProjectSectionRecord) => void;
  onClose: () => void;
  existingTypes: SectionType[];
};

export function SectionLibrary({ onAdd, onClose, existingTypes }: SectionLibraryProps) {
  function addSection(def: SectionDef) {
    const section: ProjectSectionRecord = {
      id: Math.random().toString(36).slice(2),
      title: def.defaultTitle,
      sectionType: def.type,
      summary: "",
      items: [],
      entries: [],
    };
    onAdd(section);
    onClose();
  }

  return (
    <div className="sl-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sl-modal">
        <div className="sl-header">
          <strong>Add a section</strong>
          <button className="ghost-link" onClick={onClose}>✕</button>
        </div>
        <p className="sl-sub">Choose the type of section to add to your project.</p>
        <div className="sl-grid">
          {SECTION_LIBRARY.map(def => {
            const alreadyAdded = existingTypes.filter(t => t === def.type).length >=
              (def.type === "notes" || def.type === "results" ? 999 : 1);
            return (
              <button
                key={def.type}
                className={`sl-card ${alreadyAdded ? "sl-card-added" : ""}`}
                onClick={() => addSection(def)}
                disabled={alreadyAdded}
              >
                <span className="sl-icon">{def.icon}</span>
                <div>
                  <strong>{def.title}</strong>
                  <span>{def.description}</span>
                </div>
                {alreadyAdded && <span className="sl-added-badge">Added</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
