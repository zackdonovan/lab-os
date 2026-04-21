"use client";

import { useState, useRef } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type DataFile = { name: string; size: number; path: string; uploaded: boolean };

const CONNECTOR_OPTIONS = [
  { id: "csv", label: "CSV / Excel", desc: "Tabular data from spreadsheets or instruments" },
  { id: "json", label: "JSON / JSONL", desc: "Structured logs, API exports, telemetry" },
  { id: "rosbag", label: "ROS Bag", desc: "Robot sensor recordings (.bag files)" },
  { id: "binary", label: "Binary / HDF5", desc: "Raw sensor data, numpy arrays, HDF5" },
  { id: "images", label: "Images / Video", desc: "Camera frames, microscopy, annotated images" },
  { id: "parquet", label: "Parquet / Arrow", desc: "Columnar ML training data" },
];

type DataConnectorsSectionProps = {
  projectId: string;
  workspaceId: string;
  sectionId: string;
};

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function DataConnectorsSection({ projectId, workspaceId, sectionId }: DataConnectorsSectionProps) {
  const [files, setFiles] = useState<DataFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  function onDragOver(e: React.DragEvent) { e.preventDefault(); }

  async function handleFiles(picked: File[]) {
    if (picked.length === 0) return;
    setUploading(true);
    const supabase = getSupabaseBrowserClient();

    for (const file of picked) {
      setUploadStatus(`Uploading ${file.name}…`);
      const path = `${workspaceId}/${projectId}/corpus/${sectionId}/${file.name}`;
      let uploaded = false;
      if (supabase) {
        const { error } = await supabase.storage.from("run-data").upload(path, file, { upsert: true });
        uploaded = !error;
      } else {
        uploaded = true; // dev mode
      }
      setFiles(prev => [...prev, { name: file.name, size: file.size, path, uploaded }]);
    }

    setUploadStatus("");
    setUploading(false);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    handleFiles(Array.from(e.dataTransfer.files));
  }

  return (
    <div className="dcs-shell">
      {/* Drop zone */}
      <div
        className={`els-drop-zone ${uploading ? "els-drop-zone-active" : ""}`}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <span className="els-drop-icon">⬆</span>
        <span>Drop data files or click to upload</span>
        <span className="els-drop-hint">CSV, JSON, ROS bags, HDF5, Parquet, images — up to 5 GB per file</span>
      </div>
      <input ref={fileInputRef} type="file" multiple style={{ display: "none" }} onChange={e => handleFiles(Array.from(e.target.files ?? []))} />

      {uploadStatus && <p className="els-upload-progress">{uploadStatus}</p>}

      {/* Uploaded files */}
      {files.length > 0 && (
        <div className="dcs-files">
          <span className="dcs-files-label">Uploaded datasets</span>
          {files.map((f, i) => (
            <div key={i} className="els-file-item">
              <span className="els-file-icon">📦</span>
              <span className="els-file-name">{f.name}</span>
              <span className="els-file-size">{formatBytes(f.size)}</span>
              {f.uploaded && <span className="els-upload-ok">✓</span>}
            </div>
          ))}
        </div>
      )}

      {/* Connector types */}
      <div className="dcs-connectors">
        <span className="dcs-connectors-label">Supported data types</span>
        <div className="dcs-connector-grid">
          {CONNECTOR_OPTIONS.map(c => (
            <div key={c.id} className="dcs-connector-card">
              <strong>{c.label}</strong>
              <span>{c.desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
