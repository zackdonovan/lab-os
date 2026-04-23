import type { ProjectSectionRecord } from "@/lib/labframe/types";

export type LabDomainTag =
  | "general"
  | "wet-lab"
  | "qpcr-pcr"
  | "flow-cytometry"
  | "microscopy"
  | "robotics-automation"
  | "analytical-chemistry"
  | "informatics"
  | "ops-compliance";

export type IntegrationPlatformShape =
  | "section-workspace"
  | "file-import"
  | "connector"
  | "notification"
  | "webhook";

export type IntegrationFieldDefinition = {
  key: string;
  label: string;
  inputType: "text" | "number" | "select";
  placeholder?: string;
  options?: string[];
  helpText?: string;
};

export type IntegrationCatalogEntry = {
  slug: string;
  label: string;
  category: string;
  description: string;
  recommendedFor: string;
  labTags: LabDomainTag[];
  platformShape: IntegrationPlatformShape;
  launchWave: boolean;
  demandScore: number;
  effortScore: number;
  differentiationScore: number;
  runLabel: string;
  runLabelPlural: string;
  defaultTitle: string;
  defaultSummary: string;
  focusAreas: string[];
  acceptedData: string[];
  suggestedFields: IntegrationFieldDefinition[];
};

export type DerivedLabProfile = {
  primaryTags: LabDomainTag[];
  evidence: string[];
};

const INTEGRATION_KEYWORDS: Array<{ tag: LabDomainTag; patterns: RegExp[] }> = [
  {
    tag: "qpcr-pcr",
    patterns: [/\bqpcr\b/i, /\bpcr\b/i, /\bprimer/i, /\bthermocycl/i, /\bct value/i, /\bmelt curve/i],
  },
  {
    tag: "flow-cytometry",
    patterns: [/\bflow\b/i, /\bcytometry\b/i, /\bfcs\b/i, /\bcytoflex\b/i, /\bflowjo\b/i],
  },
  {
    tag: "microscopy",
    patterns: [/\bconfocal\b/i, /\bmicroscop/i, /\bomero\b/i, /\bfiji\b/i, /\bimagej\b/i, /\bimaging\b/i],
  },
  {
    tag: "robotics-automation",
    patterns: [/\brobot/i, /\bopentrons\b/i, /\bhamilton\b/i, /\btecan\b/i, /\bros\b/i, /\bros bag\b/i, /\bautomation\b/i],
  },
  {
    tag: "analytical-chemistry",
    patterns: [/\bmass spec/i, /\bchromat/i, /\belectrochem/i, /\bplate reader/i, /\bsweep\b/i, /\bdaq\b/i],
  },
  {
    tag: "wet-lab",
    patterns: [/\bcell culture\b/i, /\bstain/i, /\bassay\b/i, /\breagent/i, /\bdonor\b/i, /\bbsl-2\b/i, /\birb\b/i],
  },
  {
    tag: "informatics",
    patterns: [/\bdataset/i, /\bjupyter/i, /\bdatabricks\b/i, /\bbigquery\b/i, /\bsnowflake\b/i, /\bwarehouse\b/i],
  },
  {
    tag: "ops-compliance",
    patterns: [/\bbarcode\b/i, /\bfreezer\b/i, /\binventory\b/i, /\baudit\b/i, /\btraceability\b/i, /\bcompliance\b/i],
  },
];

export const INTEGRATION_CATALOG: IntegrationCatalogEntry[] = [
  {
    slug: "mqtt-instrument-bridge",
    label: "MQTT Instrument Bridge",
    category: "Instrument streaming",
    description: "Capture live instrument telemetry and snapshots from MQTT topics into a project-specific tool workspace.",
    recommendedFor: "Labs with connected instruments, telemetry brokers, or edge collectors.",
    labTags: ["robotics-automation", "analytical-chemistry", "wet-lab", "general"],
    platformShape: "connector",
    launchWave: true,
    demandScore: 10,
    effortScore: 8,
    differentiationScore: 10,
    runLabel: "snapshot",
    runLabelPlural: "snapshots",
    defaultTitle: "MQTT Instrument Bridge",
    defaultSummary: "Record live connector snapshots, sync health, and ingestion events for this project.",
    focusAreas: ["Topic health", "Connector sync windows", "Run-linked telemetry snapshots"],
    acceptedData: ["MQTT messages", "JSON telemetry", "CSV exports", "binary captures"],
    suggestedFields: [
      { key: "topic", label: "MQTT topic", inputType: "text", placeholder: "lab/rigol/ch1" },
      { key: "instrument", label: "Instrument", inputType: "text", placeholder: "Rigol scope" },
      { key: "syncStatus", label: "Sync status", inputType: "select", options: ["healthy", "attention", "offline"] },
    ],
  },
  {
    slug: "generic-rest-ingest",
    label: "REST Ingest Endpoint",
    category: "Instrument streaming",
    description: "Attach external pipelines that push run records and event payloads into Labframe over HTTP.",
    recommendedFor: "Labs with scripts, ETL jobs, or edge services that already emit run metadata.",
    labTags: ["general", "informatics", "robotics-automation"],
    platformShape: "webhook",
    launchWave: true,
    demandScore: 9,
    effortScore: 5,
    differentiationScore: 8,
    runLabel: "ingest event",
    runLabelPlural: "ingest events",
    defaultTitle: "REST Ingest Endpoint",
    defaultSummary: "Track payloads, retries, and imported runs arriving from external services.",
    focusAreas: ["Payload validation", "Run creation status", "Retry and error notes"],
    acceptedData: ["JSON", "JSONL", "CSV pointers", "signed URLs"],
    suggestedFields: [
      { key: "sourceSystem", label: "Source system", inputType: "text", placeholder: "robot-hub" },
      { key: "payloadType", label: "Payload type", inputType: "text", placeholder: "run.created" },
      { key: "statusCode", label: "HTTP status", inputType: "number", placeholder: "200" },
    ],
  },
  {
    slug: "scpi-bench-instruments",
    label: "SCPI Bench Instruments",
    category: "Instrument streaming",
    description: "Track bench-instrument runs from SCPI-capable scopes, source meters, and analyzers.",
    recommendedFor: "Electrical, electrochemistry, and hardware labs using standard bench equipment.",
    labTags: ["analytical-chemistry", "robotics-automation", "general"],
    platformShape: "connector",
    launchWave: false,
    demandScore: 7,
    effortScore: 7,
    differentiationScore: 8,
    runLabel: "sweep",
    runLabelPlural: "sweeps",
    defaultTitle: "SCPI Bench Instruments",
    defaultSummary: "Log instrument sweeps, captures, and exported traces from SCPI devices.",
    focusAreas: ["Instrument settings", "Sweep exports", "Baseline comparison"],
    acceptedData: ["CSV traces", "screenshots", "JSON telemetry"],
    suggestedFields: [
      { key: "instrumentModel", label: "Instrument model", inputType: "text", placeholder: "Keithley 2400" },
      { key: "channel", label: "Channel", inputType: "text", placeholder: "CH1" },
      { key: "range", label: "Range / mode", inputType: "text", placeholder: "0-10 V sweep" },
    ],
  },
  {
    slug: "ni-daq",
    label: "NI DAQ",
    category: "Instrument streaming",
    description: "Create section-scoped DAQ capture records and attach raw acquisition outputs.",
    recommendedFor: "Labs capturing analog or digital acquisition runs from National Instruments hardware.",
    labTags: ["robotics-automation", "analytical-chemistry", "general"],
    platformShape: "connector",
    launchWave: false,
    demandScore: 6,
    effortScore: 8,
    differentiationScore: 7,
    runLabel: "capture",
    runLabelPlural: "captures",
    defaultTitle: "NI DAQ",
    defaultSummary: "Store acquisition sessions, channel metadata, and attached output files.",
    focusAreas: ["Channel mapping", "Sample rates", "Acquisition provenance"],
    acceptedData: ["CSV", "TDMS exports", "binary acquisition files"],
    suggestedFields: [
      { key: "device", label: "DAQ device", inputType: "text", placeholder: "PXIe-6363" },
      { key: "sampleRateHz", label: "Sample rate (Hz)", inputType: "number", placeholder: "1000" },
      { key: "channels", label: "Channels", inputType: "text", placeholder: "ai0, ai1, ao0" },
    ],
  },
  {
    slug: "labjack",
    label: "LabJack",
    category: "Instrument streaming",
    description: "Track sensor captures and light automation runs from LabJack devices.",
    recommendedFor: "Prototype-heavy labs with lightweight sensing and edge-device instrumentation.",
    labTags: ["robotics-automation", "general"],
    platformShape: "connector",
    launchWave: false,
    demandScore: 5,
    effortScore: 6,
    differentiationScore: 6,
    runLabel: "capture",
    runLabelPlural: "captures",
    defaultTitle: "LabJack",
    defaultSummary: "Record LabJack sensor captures, manual notes, and exported data files.",
    focusAreas: ["Sensor context", "Sampling window", "Edge capture notes"],
    acceptedData: ["CSV", "JSON", "images"],
    suggestedFields: [
      { key: "deviceId", label: "Device ID", inputType: "text", placeholder: "T7-Pro" },
      { key: "sensorSuite", label: "Sensor suite", inputType: "text", placeholder: "temp + pressure" },
      { key: "samplingWindow", label: "Sampling window", inputType: "text", placeholder: "5 min baseline" },
    ],
  },
  {
    slug: "google-drive",
    label: "Google Drive",
    category: "File sources",
    description: "Bring Drive-hosted artifacts into the project and keep external file lineage visible.",
    recommendedFor: "Labs that already manage instrument exports or reports in shared folders.",
    labTags: ["general", "wet-lab", "informatics"],
    platformShape: "file-import",
    launchWave: true,
    demandScore: 10,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "import",
    runLabelPlural: "imports",
    defaultTitle: "Google Drive",
    defaultSummary: "Track imported files, folder links, and shared-drive context for this project.",
    focusAreas: ["Folder lineage", "Imported artifacts", "Shared ownership"],
    acceptedData: ["Docs exports", "CSV", "images", "PDF", "slides"],
    suggestedFields: [
      { key: "driveFolder", label: "Drive folder", inputType: "text", placeholder: "drive.google.com/..." },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "Lab operations" },
      { key: "importMode", label: "Import mode", inputType: "select", options: ["manual", "folder watcher"] },
    ],
  },
  {
    slug: "onedrive-sharepoint",
    label: "OneDrive / SharePoint",
    category: "File sources",
    description: "Mirror files and procedural artifacts from Microsoft storage into a dedicated project tool section.",
    recommendedFor: "Institutional labs standardized on Microsoft 365.",
    labTags: ["general", "informatics"],
    platformShape: "file-import",
    launchWave: false,
    demandScore: 7,
    effortScore: 5,
    differentiationScore: 5,
    runLabel: "import",
    runLabelPlural: "imports",
    defaultTitle: "OneDrive / SharePoint",
    defaultSummary: "Keep SharePoint artifacts linked to project runs and summaries.",
    focusAreas: ["Document lineage", "Team sharing", "Institutional storage"],
    acceptedData: ["Excel", "CSV", "PDF", "PowerPoint", "images"],
    suggestedFields: [
      { key: "siteName", label: "Site / team", inputType: "text", placeholder: "Stem Cell Program" },
      { key: "folderPath", label: "Folder path", inputType: "text", placeholder: "/Shared Documents/..." },
      { key: "syncMode", label: "Sync mode", inputType: "select", options: ["manual", "scheduled"] },
    ],
  },
  {
    slug: "dropbox-box",
    label: "Dropbox / Box",
    category: "File sources",
    description: "Capture external file imports from researcher-managed storage and keep them attached to project history.",
    recommendedFor: "Cross-institution collaborations that already exchange data through Box or Dropbox.",
    labTags: ["general", "informatics"],
    platformShape: "file-import",
    launchWave: true,
    demandScore: 8,
    effortScore: 4,
    differentiationScore: 5,
    runLabel: "import",
    runLabelPlural: "imports",
    defaultTitle: "Dropbox / Box",
    defaultSummary: "Track imported files and cross-team file lineage from Box or Dropbox.",
    focusAreas: ["Shared-folder provenance", "External collaborator handoffs", "Imported datasets"],
    acceptedData: ["CSV", "ZIP", "images", "reports"],
    suggestedFields: [
      { key: "provider", label: "Provider", inputType: "select", options: ["Dropbox", "Box"] },
      { key: "sharedFolder", label: "Shared folder", inputType: "text", placeholder: "Collaboration exports" },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "External collaborator" },
    ],
  },
  {
    slug: "s3-gcs-archive",
    label: "S3 / GCS Archive Sync",
    category: "File sources",
    description: "Use a project section as the lineage surface for object-storage imports and archive bundles.",
    recommendedFor: "Data-heavy labs that store exports, media, or derived results in cloud buckets.",
    labTags: ["informatics", "robotics-automation", "microscopy", "general"],
    platformShape: "file-import",
    launchWave: true,
    demandScore: 9,
    effortScore: 5,
    differentiationScore: 7,
    runLabel: "archive import",
    runLabelPlural: "archive imports",
    defaultTitle: "S3 / GCS Archive Sync",
    defaultSummary: "Track bucket imports, storage paths, and archive lineage for project artifacts.",
    focusAreas: ["Bucket path lineage", "Dataset versions", "Archive backfills"],
    acceptedData: ["Parquet", "HDF5", "CSV", "images", "video", "ZIP"],
    suggestedFields: [
      { key: "bucket", label: "Bucket", inputType: "text", placeholder: "labframe-exports" },
      { key: "prefix", label: "Prefix", inputType: "text", placeholder: "projects/run-42/" },
      { key: "provider", label: "Provider", inputType: "select", options: ["S3", "GCS", "Supabase Storage"] },
    ],
  },
  {
    slug: "benchling",
    label: "Benchling",
    category: "Research artifact sync",
    description: "Use Benchling as an experiment context surface for linked sequences, constructs, and notebook exports.",
    recommendedFor: "Wet labs that already manage constructs, samples, or notes in Benchling.",
    labTags: ["wet-lab", "qpcr-pcr", "general"],
    platformShape: "section-workspace",
    launchWave: true,
    demandScore: 10,
    effortScore: 5,
    differentiationScore: 8,
    runLabel: "record",
    runLabelPlural: "records",
    defaultTitle: "Benchling",
    defaultSummary: "Attach Benchling records, notebook exports, and sequence context to this project.",
    focusAreas: ["Sequence lineage", "Notebook exports", "Construct references"],
    acceptedData: ["CSV", "PDF", "sequence exports", "notebook snapshots"],
    suggestedFields: [
      { key: "entryType", label: "Benchling object", inputType: "select", options: ["Notebook entry", "Sequence", "Registry item", "Custom entity"] },
      { key: "benchlingId", label: "Benchling ID", inputType: "text", placeholder: "seq_12345" },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "Research associate" },
    ],
  },
  {
    slug: "notion-lab-notes",
    label: "Notion Lab Notes",
    category: "Research artifact sync",
    description: "Keep Notion-based operating notes and experiment summaries linked to project activity.",
    recommendedFor: "Labs organizing procedures, checklists, or reading lists in Notion.",
    labTags: ["general", "informatics"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 6,
    effortScore: 3,
    differentiationScore: 4,
    runLabel: "page snapshot",
    runLabelPlural: "page snapshots",
    defaultTitle: "Notion Lab Notes",
    defaultSummary: "Store page references, exports, and operational notes from Notion in one project section.",
    focusAreas: ["Linked notes", "Operating checklists", "Meeting context"],
    acceptedData: ["markdown exports", "PDF", "images"],
    suggestedFields: [
      { key: "pageTitle", label: "Page title", inputType: "text", placeholder: "Weekly experiment review" },
      { key: "database", label: "Database", inputType: "text", placeholder: "Lab knowledge base" },
      { key: "status", label: "Sync status", inputType: "select", options: ["linked", "snapshot", "stale"] },
    ],
  },
  {
    slug: "airtable-coda",
    label: "Airtable / Coda",
    category: "Research artifact sync",
    description: "Track operational bases and lightweight data tables already used by the lab.",
    recommendedFor: "Labs using flexible operational tables before formal LIMS adoption.",
    labTags: ["general", "ops-compliance", "informatics"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 5,
    effortScore: 3,
    differentiationScore: 4,
    runLabel: "table sync",
    runLabelPlural: "table syncs",
    defaultTitle: "Airtable / Coda",
    defaultSummary: "Keep lightweight operational records attached to the relevant project.",
    focusAreas: ["Ops tables", "Low-friction records", "Shared editing context"],
    acceptedData: ["CSV exports", "table snapshots", "attachments"],
    suggestedFields: [
      { key: "baseName", label: "Base / doc", inputType: "text", placeholder: "Sample inventory" },
      { key: "tableName", label: "Table", inputType: "text", placeholder: "Incoming samples" },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "Lab manager" },
    ],
  },
  {
    slug: "confluence",
    label: "Confluence",
    category: "Research artifact sync",
    description: "Link SOPs, onboarding notes, and operational documentation to project work.",
    recommendedFor: "Enterprise or institutional teams with documentation already in Atlassian.",
    labTags: ["general", "ops-compliance"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 4,
    effortScore: 3,
    differentiationScore: 3,
    runLabel: "doc snapshot",
    runLabelPlural: "doc snapshots",
    defaultTitle: "Confluence",
    defaultSummary: "Keep SOP pages and operational docs in view alongside project-specific runs.",
    focusAreas: ["SOP references", "Institutional documentation", "Review history"],
    acceptedData: ["PDF", "HTML export", "images"],
    suggestedFields: [
      { key: "space", label: "Space", inputType: "text", placeholder: "Research Ops" },
      { key: "page", label: "Page", inputType: "text", placeholder: "Flow cytometry SOP" },
      { key: "reviewState", label: "Review state", inputType: "select", options: ["draft", "approved", "needs update"] },
    ],
  },
  {
    slug: "slack",
    label: "Slack",
    category: "Notifications",
    description: "Capture notification history and run-to-channel handoffs for the project.",
    recommendedFor: "Labs coordinating troubleshooting, run handoff, or connector alerts in Slack.",
    labTags: ["general", "wet-lab", "robotics-automation"],
    platformShape: "notification",
    launchWave: true,
    demandScore: 10,
    effortScore: 3,
    differentiationScore: 6,
    runLabel: "alert",
    runLabelPlural: "alerts",
    defaultTitle: "Slack",
    defaultSummary: "Track notifications, escalation notes, and channel routing for this project.",
    focusAreas: ["Run complete alerts", "Connector failures", "Team handoffs"],
    acceptedData: ["message transcripts", "images", "thread exports"],
    suggestedFields: [
      { key: "channel", label: "Channel", inputType: "text", placeholder: "#lab-alerts" },
      { key: "alertType", label: "Alert type", inputType: "select", options: ["run complete", "sync attention", "analysis ready", "handoff"] },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "Postdoc on duty" },
    ],
  },
  {
    slug: "microsoft-teams",
    label: "Microsoft Teams",
    category: "Notifications",
    description: "Log delivery status and handoff notes for Teams-based alerts.",
    recommendedFor: "Institutional labs operating primarily in Microsoft communication tools.",
    labTags: ["general", "informatics"],
    platformShape: "notification",
    launchWave: false,
    demandScore: 6,
    effortScore: 4,
    differentiationScore: 4,
    runLabel: "alert",
    runLabelPlural: "alerts",
    defaultTitle: "Microsoft Teams",
    defaultSummary: "Keep Teams notifications and operational follow-through in the project timeline.",
    focusAreas: ["Alert routing", "Message delivery", "Ops acknowledgements"],
    acceptedData: ["message transcripts", "image attachments"],
    suggestedFields: [
      { key: "team", label: "Team", inputType: "text", placeholder: "Shared Lab Ops" },
      { key: "channel", label: "Channel", inputType: "text", placeholder: "Daily Runs" },
      { key: "alertType", label: "Alert type", inputType: "select", options: ["run complete", "attention", "summary ready"] },
    ],
  },
  {
    slug: "email-notifications",
    label: "Email Notifications",
    category: "Notifications",
    description: "Use email delivery as a project-linked handoff and notification surface.",
    recommendedFor: "Teams that still rely on email for PI updates, summaries, and external collaborators.",
    labTags: ["general", "ops-compliance"],
    platformShape: "notification",
    launchWave: true,
    demandScore: 9,
    effortScore: 2,
    differentiationScore: 4,
    runLabel: "delivery",
    runLabelPlural: "deliveries",
    defaultTitle: "Email Notifications",
    defaultSummary: "Track summary deliveries, handoff emails, and external notifications tied to this project.",
    focusAreas: ["PI updates", "External collaborator handoffs", "Notification history"],
    acceptedData: ["PDF summaries", "CSV attachments", "email notes"],
    suggestedFields: [
      { key: "recipient", label: "Recipient", inputType: "text", placeholder: "pi@lab.edu" },
      { key: "emailType", label: "Email type", inputType: "select", options: ["summary", "alert", "handoff", "report"] },
      { key: "deliveryStatus", label: "Delivery status", inputType: "select", options: ["queued", "sent", "opened"] },
    ],
  },
  {
    slug: "webhooks",
    label: "Outbound Webhooks",
    category: "Webhooks / API",
    description: "Use a section as the visible operational history for outbound events triggered by this project.",
    recommendedFor: "Teams orchestrating custom automations and downstream run processing.",
    labTags: ["general", "informatics", "robotics-automation"],
    platformShape: "webhook",
    launchWave: true,
    demandScore: 10,
    effortScore: 3,
    differentiationScore: 7,
    runLabel: "event",
    runLabelPlural: "events",
    defaultTitle: "Outbound Webhooks",
    defaultSummary: "Track event deliveries, retries, and webhook consumers linked to this project.",
    focusAreas: ["Event delivery status", "Consumer targets", "Retry notes"],
    acceptedData: ["JSON payloads", "response logs", "delivery notes"],
    suggestedFields: [
      { key: "eventName", label: "Event name", inputType: "text", placeholder: "run.completed" },
      { key: "destination", label: "Destination", inputType: "text", placeholder: "https://example.com/webhook" },
      { key: "deliveryStatus", label: "Delivery status", inputType: "select", options: ["delivered", "retrying", "failed"] },
    ],
  },
  {
    slug: "benchling-lims",
    label: "Benchling / ELN",
    category: "ELN / LIMS",
    description: "Track ELN-linked experiment records, notebook references, and structured sample context.",
    recommendedFor: "Biology labs expecting formal ELN or sample lineage support.",
    labTags: ["wet-lab", "qpcr-pcr", "flow-cytometry"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 9,
    effortScore: 6,
    differentiationScore: 8,
    runLabel: "entry",
    runLabelPlural: "entries",
    defaultTitle: "Benchling / ELN",
    defaultSummary: "Keep formal ELN context and linked experiment records attached to this project.",
    focusAreas: ["ELN lineage", "Sample context", "Notebook cross-reference"],
    acceptedData: ["notebook exports", "CSV", "PDF"],
    suggestedFields: [
      { key: "recordType", label: "Record type", inputType: "select", options: ["notebook", "sample", "entry", "assay"] },
      { key: "recordId", label: "Record ID", inputType: "text", placeholder: "entry_123" },
      { key: "status", label: "Status", inputType: "select", options: ["linked", "needs sync", "archived"] },
    ],
  },
  {
    slug: "labguru-elabnext-scinote",
    label: "Labguru / eLabNext / SciNote",
    category: "ELN / LIMS",
    description: "Use a single section workspace pattern for mainstream mid-market ELN/LIMS systems.",
    recommendedFor: "Labs evaluating or already using general-purpose lab informatics tools.",
    labTags: ["wet-lab", "ops-compliance", "general"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 6,
    effortScore: 6,
    differentiationScore: 5,
    runLabel: "record",
    runLabelPlural: "records",
    defaultTitle: "Labguru / eLabNext / SciNote",
    defaultSummary: "Track structured ELN/LIMS references without forcing a full migration inside the project.",
    focusAreas: ["Task handoff", "Inventory references", "Experiment record pointers"],
    acceptedData: ["CSV", "PDF", "images"],
    suggestedFields: [
      { key: "provider", label: "Provider", inputType: "select", options: ["Labguru", "eLabNext", "SciNote"] },
      { key: "recordName", label: "Record name", inputType: "text", placeholder: "Week 3 assay entry" },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "Lab manager" },
    ],
  },
  {
    slug: "labarchives-quartzy",
    label: "LabArchives / Quartzy",
    category: "ELN / LIMS",
    description: "Capture notebook or purchasing-linked context from older but still common lab systems.",
    recommendedFor: "Academic labs with incumbent notebook or operations tools.",
    labTags: ["wet-lab", "ops-compliance"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 4,
    effortScore: 4,
    differentiationScore: 3,
    runLabel: "entry",
    runLabelPlural: "entries",
    defaultTitle: "LabArchives / Quartzy",
    defaultSummary: "Keep legacy notebook and inventory records in the project context layer.",
    focusAreas: ["Notebook legacy", "Inventory references", "Procurement context"],
    acceptedData: ["PDF", "CSV", "images"],
    suggestedFields: [
      { key: "provider", label: "Provider", inputType: "select", options: ["LabArchives", "Quartzy"] },
      { key: "record", label: "Record", inputType: "text", placeholder: "Plate order / notebook entry" },
      { key: "status", label: "Status", inputType: "select", options: ["linked", "fulfilled", "needs review"] },
    ],
  },
  {
    slug: "jupyterhub",
    label: "JupyterHub",
    category: "Analysis environments",
    description: "Use a project section as the place to log notebook runs, dataset inputs, and result snapshots.",
    recommendedFor: "Labs doing notebook-based analysis but needing more context and run lineage.",
    labTags: ["informatics", "general", "robotics-automation", "microscopy"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 8,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "notebook run",
    runLabelPlural: "notebook runs",
    defaultTitle: "JupyterHub",
    defaultSummary: "Track notebooks, datasets, and analysis outputs tied to this project.",
    focusAreas: ["Notebook lineage", "Dataset context", "Analysis snapshots"],
    acceptedData: ["ipynb", "HTML exports", "CSV", "images"],
    suggestedFields: [
      { key: "notebook", label: "Notebook", inputType: "text", placeholder: "analysis/drift_review.ipynb" },
      { key: "kernel", label: "Kernel / env", inputType: "text", placeholder: "python3.11" },
      { key: "resultType", label: "Result type", inputType: "select", options: ["exploratory", "figure", "summary", "model output"] },
    ],
  },
  {
    slug: "hex-deepnote-databricks",
    label: "Hex / Deepnote / Databricks",
    category: "Analysis environments",
    description: "Track collaborative analysis sessions and warehouse-backed data work alongside experimental context.",
    recommendedFor: "Larger teams mixing lab data with heavier analytical workflows.",
    labTags: ["informatics", "general"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 6,
    effortScore: 5,
    differentiationScore: 5,
    runLabel: "analysis session",
    runLabelPlural: "analysis sessions",
    defaultTitle: "Hex / Deepnote / Databricks",
    defaultSummary: "Capture collaborative analytics runs without losing the experimental context they depend on.",
    focusAreas: ["Query lineage", "Notebook results", "Derived datasets"],
    acceptedData: ["SQL exports", "CSV", "Parquet", "dashboard snapshots"],
    suggestedFields: [
      { key: "provider", label: "Provider", inputType: "select", options: ["Hex", "Deepnote", "Databricks"] },
      { key: "workspace", label: "Workspace / project", inputType: "text", placeholder: "cell-drift-review" },
      { key: "jobStatus", label: "Job status", inputType: "select", options: ["queued", "running", "complete", "failed"] },
    ],
  },
  {
    slug: "snowflake-bigquery-postgres-redshift",
    label: "Snowflake / BigQuery / Postgres / Redshift",
    category: "Data warehouses",
    description: "Use a project-linked warehouse section to track extracts, queries, and dataset handoffs.",
    recommendedFor: "Programs aggregating large experimental datasets across systems.",
    labTags: ["informatics", "general"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 6,
    effortScore: 5,
    differentiationScore: 5,
    runLabel: "query run",
    runLabelPlural: "query runs",
    defaultTitle: "Warehouse Queries",
    defaultSummary: "Keep warehouse query lineage and derived dataset snapshots inside the project.",
    focusAreas: ["Query provenance", "Derived datasets", "Cross-system joins"],
    acceptedData: ["SQL", "CSV", "Parquet", "dashboard exports"],
    suggestedFields: [
      { key: "warehouse", label: "Warehouse", inputType: "select", options: ["Snowflake", "BigQuery", "Postgres", "Redshift"] },
      { key: "dataset", label: "Dataset / schema", inputType: "text", placeholder: "lab_metrics.raw_runs" },
      { key: "costTier", label: "Cost / effort", inputType: "select", options: ["low", "medium", "high"] },
    ],
  },
  {
    slug: "omero",
    label: "OMERO",
    category: "Microscopy / imaging",
    description: "Track microscopy image sets, annotations, and review cycles within a project-specific section.",
    recommendedFor: "Imaging-heavy groups that need image lineage and human review context.",
    labTags: ["microscopy"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 7,
    effortScore: 6,
    differentiationScore: 8,
    runLabel: "image set",
    runLabelPlural: "image sets",
    defaultTitle: "OMERO",
    defaultSummary: "Attach microscopy image sets, annotations, and review status to this project.",
    focusAreas: ["Image-set lineage", "Annotation review", "Segmentation handoff"],
    acceptedData: ["OME-TIFF", "images", "CSV", "annotations"],
    suggestedFields: [
      { key: "datasetName", label: "Dataset", inputType: "text", placeholder: "Week 2 confocal panel" },
      { key: "magnification", label: "Magnification", inputType: "text", placeholder: "40x" },
      { key: "reviewState", label: "Review state", inputType: "select", options: ["raw", "annotated", "reviewed"] },
    ],
  },
  {
    slug: "imagej-fiji",
    label: "ImageJ / Fiji",
    category: "Microscopy / imaging",
    description: "Keep exported measurements, macros, and analysis snapshots connected to imaging runs.",
    recommendedFor: "Microscopy labs with ImageJ or Fiji still in the core analysis loop.",
    labTags: ["microscopy"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 8,
    effortScore: 3,
    differentiationScore: 6,
    runLabel: "analysis pass",
    runLabelPlural: "analysis passes",
    defaultTitle: "ImageJ / Fiji",
    defaultSummary: "Store ImageJ/Fiji outputs and manual interpretation alongside imaging context.",
    focusAreas: ["Macro lineage", "Measurement exports", "Interpretation notes"],
    acceptedData: ["CSV", "images", "macros", "ROI exports"],
    suggestedFields: [
      { key: "macro", label: "Macro / pipeline", inputType: "text", placeholder: "cell_count.ijm" },
      { key: "measurementSet", label: "Measurement set", inputType: "text", placeholder: "nucleus area" },
      { key: "reviewState", label: "Review state", inputType: "select", options: ["raw", "processed", "validated"] },
    ],
  },
  {
    slug: "confocal-export-watcher",
    label: "Confocal Export Watcher",
    category: "Microscopy / imaging",
    description: "Track exported image batches from confocal systems inside an imaging-specific workspace.",
    recommendedFor: "Labs manually moving confocal exports through folder-based workflows.",
    labTags: ["microscopy"],
    platformShape: "file-import",
    launchWave: false,
    demandScore: 7,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "export batch",
    runLabelPlural: "export batches",
    defaultTitle: "Confocal Export Watcher",
    defaultSummary: "Keep confocal export batches and derived image artifacts attached to this project.",
    focusAreas: ["Export lineage", "Batch review", "Derived artifact tracking"],
    acceptedData: ["images", "ZIP", "metadata CSV"],
    suggestedFields: [
      { key: "instrument", label: "Instrument", inputType: "text", placeholder: "Zeiss LSM" },
      { key: "batch", label: "Export batch", inputType: "text", placeholder: "2026-04-22 imaging set" },
      { key: "channels", label: "Channels", inputType: "text", placeholder: "DAPI, GFP" },
    ],
  },
  {
    slug: "fcs-ingestion",
    label: "FCS File Ingestion",
    category: "Flow cytometry",
    description: "Use a flow-specific workspace to organize FCS files, acquisition notes, and run comparisons.",
    recommendedFor: "Flow labs that need run-by-run acquisition context and attached file lineage.",
    labTags: ["flow-cytometry", "wet-lab"],
    platformShape: "file-import",
    launchWave: false,
    demandScore: 9,
    effortScore: 3,
    differentiationScore: 8,
    runLabel: "acquisition",
    runLabelPlural: "acquisitions",
    defaultTitle: "FCS File Ingestion",
    defaultSummary: "Track cytometry acquisitions, attached FCS files, and gating-ready context.",
    focusAreas: ["FCS lineage", "Acquisition notes", "Panel comparisons"],
    acceptedData: ["FCS", "CSV", "images"],
    suggestedFields: [
      { key: "panel", label: "Panel", inputType: "text", placeholder: "CD4 activation panel" },
      { key: "donor", label: "Donor / sample", inputType: "text", placeholder: "Donor 2" },
      { key: "cytometer", label: "Cytometer", inputType: "text", placeholder: "CytoFLEX" },
    ],
  },
  {
    slug: "flowjo",
    label: "FlowJo",
    category: "Flow cytometry",
    description: "Keep gating exports, analysis notes, and FlowJo-derived summaries beside the raw acquisitions.",
    recommendedFor: "Flow cytometry teams that analyze outside Labframe but need context continuity inside it.",
    labTags: ["flow-cytometry"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 8,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "gating review",
    runLabelPlural: "gating reviews",
    defaultTitle: "FlowJo",
    defaultSummary: "Track gating exports and interpretation notes as part of the project record.",
    focusAreas: ["Gating snapshots", "Population shifts", "Reviewer notes"],
    acceptedData: ["CSV exports", "workspace files", "images"],
    suggestedFields: [
      { key: "workspaceFile", label: "Workspace file", inputType: "text", placeholder: "activation_panel.wsp" },
      { key: "population", label: "Population", inputType: "text", placeholder: "CD4+ IFNg+" },
      { key: "reviewer", label: "Reviewer", inputType: "text", placeholder: "Postdoc A" },
    ],
  },
  {
    slug: "cytoflex-export-watcher",
    label: "CytoFLEX Export Watcher",
    category: "Flow cytometry",
    description: "Create a dedicated workspace for CytoFLEX exports and acquisition troubleshooting.",
    recommendedFor: "Labs specifically using CytoFLEX in recurring acquisition workflows.",
    labTags: ["flow-cytometry"],
    platformShape: "file-import",
    launchWave: false,
    demandScore: 7,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "export batch",
    runLabelPlural: "export batches",
    defaultTitle: "CytoFLEX Export Watcher",
    defaultSummary: "Keep CytoFLEX export batches and troubleshooting notes close to the experiment record.",
    focusAreas: ["Export health", "Instrument troubleshooting", "Batch lineage"],
    acceptedData: ["FCS", "CSV", "screenshots"],
    suggestedFields: [
      { key: "batchName", label: "Batch name", inputType: "text", placeholder: "2026-04-21 donor panel" },
      { key: "instrument", label: "Instrument", inputType: "text", placeholder: "CytoFLEX S" },
      { key: "status", label: "Status", inputType: "select", options: ["complete", "attention", "failed"] },
    ],
  },
  {
    slug: "qpcr-export-watcher",
    label: "qPCR Export Watcher",
    category: "qPCR / PCR",
    description: "Track plate runs, Ct exports, and troubleshooting notes for qPCR-heavy projects.",
    recommendedFor: "Labs routinely exporting qPCR plate data and comparing runs over time.",
    labTags: ["qpcr-pcr", "wet-lab"],
    platformShape: "file-import",
    launchWave: false,
    demandScore: 9,
    effortScore: 3,
    differentiationScore: 8,
    runLabel: "plate run",
    runLabelPlural: "plate runs",
    defaultTitle: "qPCR Export Watcher",
    defaultSummary: "Keep qPCR plates, Ct exports, and failed-run notes in one project section.",
    focusAreas: ["Ct comparisons", "Plate lineage", "Failure diagnosis"],
    acceptedData: ["CSV", "XLSX", "PDF", "images"],
    suggestedFields: [
      { key: "plateId", label: "Plate ID", inputType: "text", placeholder: "Plate 17" },
      { key: "target", label: "Primary target", inputType: "text", placeholder: "GAPDH" },
      { key: "machine", label: "Machine", inputType: "text", placeholder: "QuantStudio 5" },
    ],
  },
  {
    slug: "quantstudio-biorad",
    label: "QuantStudio / Bio-Rad CFX",
    category: "qPCR / PCR",
    description: "Use a thermocycler-specific section workspace for runs, machine settings, and export provenance.",
    recommendedFor: "qPCR teams on QuantStudio or Bio-Rad CFX platforms.",
    labTags: ["qpcr-pcr"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 7,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "thermocycler run",
    runLabelPlural: "thermocycler runs",
    defaultTitle: "QuantStudio / Bio-Rad CFX",
    defaultSummary: "Track machine-specific run settings and export lineage for qPCR workflows.",
    focusAreas: ["Machine settings", "Run provenance", "Operator notes"],
    acceptedData: ["CSV", "XLSX", "PDF"],
    suggestedFields: [
      { key: "provider", label: "Machine", inputType: "select", options: ["QuantStudio", "Bio-Rad CFX"] },
      { key: "plateId", label: "Plate ID", inputType: "text", placeholder: "Plate 5B" },
      { key: "operator", label: "Operator", inputType: "text", placeholder: "Technician 1" },
    ],
  },
  {
    slug: "opentrons",
    label: "Opentrons",
    category: "Robotics / automation",
    description: "Track protocol runs, attached logs, and failure points for liquid-handling workflows.",
    recommendedFor: "Labs automating sample prep or assay setup with Opentrons robots.",
    labTags: ["robotics-automation", "wet-lab"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 8,
    effortScore: 5,
    differentiationScore: 8,
    runLabel: "protocol run",
    runLabelPlural: "protocol runs",
    defaultTitle: "Opentrons",
    defaultSummary: "Keep robot protocol runs, logs, and attached outputs aligned with experimental context.",
    focusAreas: ["Protocol versions", "Robot-run logs", "Failure checkpoints"],
    acceptedData: ["CSV", "JSON logs", "images", "protocol files"],
    suggestedFields: [
      { key: "protocolName", label: "Protocol", inputType: "text", placeholder: "plate_prep_v3" },
      { key: "deckSetup", label: "Deck setup", inputType: "text", placeholder: "2x reagent blocks + 96-well plate" },
      { key: "robotStatus", label: "Robot status", inputType: "select", options: ["complete", "paused", "failed"] },
    ],
  },
  {
    slug: "hamilton-tecan",
    label: "Hamilton / Tecan",
    category: "Robotics / automation",
    description: "Use an automation-specific project section for larger liquid-handling systems and exported run logs.",
    recommendedFor: "Automation-heavy core facilities or larger translational labs.",
    labTags: ["robotics-automation", "wet-lab"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 6,
    effortScore: 6,
    differentiationScore: 7,
    runLabel: "automation run",
    runLabelPlural: "automation runs",
    defaultTitle: "Hamilton / Tecan",
    defaultSummary: "Track automation runs, method files, and incident notes for larger robotic systems.",
    focusAreas: ["Method versions", "Run logs", "Troubleshooting incidents"],
    acceptedData: ["CSV", "method exports", "images", "PDF"],
    suggestedFields: [
      { key: "provider", label: "System", inputType: "select", options: ["Hamilton", "Tecan"] },
      { key: "method", label: "Method", inputType: "text", placeholder: "sample_prep_03" },
      { key: "operator", label: "Operator", inputType: "text", placeholder: "Automation specialist" },
    ],
  },
  {
    slug: "ros-bag-intake",
    label: "ROS Bag Intake",
    category: "Robotics / automation",
    description: "Create a robotics section for ROS bag captures, eval runs, and downstream analysis attachments.",
    recommendedFor: "Robotics teams needing experiment context around bag recordings and replay analysis.",
    labTags: ["robotics-automation"],
    platformShape: "file-import",
    launchWave: false,
    demandScore: 8,
    effortScore: 4,
    differentiationScore: 9,
    runLabel: "robot run",
    runLabelPlural: "robot runs",
    defaultTitle: "ROS Bag Intake",
    defaultSummary: "Store robot runs, ROS bag captures, and evaluation notes in one project section.",
    focusAreas: ["Bag lineage", "Hardware context", "Eval comparisons"],
    acceptedData: ["ROS bag", "CSV", "video", "JSON"],
    suggestedFields: [
      { key: "robot", label: "Robot", inputType: "text", placeholder: "Dexterous Hand v2" },
      { key: "scenario", label: "Scenario", inputType: "text", placeholder: "pick-and-place long sweep" },
      { key: "successRate", label: "Success rate (%)", inputType: "number", placeholder: "84" },
    ],
  },
  {
    slug: "barcode-sample-tracking",
    label: "Barcode Sample Tracking",
    category: "Sample / compliance",
    description: "Track sample IDs, handoffs, and custody notes inside the project memory layer.",
    recommendedFor: "Labs with donor traceability, freezer handoffs, or sample-chain requirements.",
    labTags: ["ops-compliance", "wet-lab", "qpcr-pcr"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 7,
    effortScore: 4,
    differentiationScore: 7,
    runLabel: "sample event",
    runLabelPlural: "sample events",
    defaultTitle: "Barcode Sample Tracking",
    defaultSummary: "Keep barcode events and traceability notes attached to the project timeline.",
    focusAreas: ["Chain of custody", "Sample identifiers", "Storage handoffs"],
    acceptedData: ["CSV", "barcode logs", "images"],
    suggestedFields: [
      { key: "sampleId", label: "Sample ID", inputType: "text", placeholder: "DNR-2026-014" },
      { key: "eventType", label: "Event", inputType: "select", options: ["received", "aliquoted", "stored", "discarded"] },
      { key: "storageLocation", label: "Storage location", inputType: "text", placeholder: "Freezer B / Rack 4" },
    ],
  },
  {
    slug: "freezer-inventory",
    label: "Freezer / Inventory Systems",
    category: "Sample / compliance",
    description: "Use a project section for storage location history, inventory snapshots, and sample availability notes.",
    recommendedFor: "Labs coordinating samples across freezers, fridges, or distributed storage.",
    labTags: ["ops-compliance", "wet-lab"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 6,
    effortScore: 4,
    differentiationScore: 6,
    runLabel: "inventory check",
    runLabelPlural: "inventory checks",
    defaultTitle: "Freezer / Inventory Systems",
    defaultSummary: "Track inventory snapshots and sample availability as part of the project record.",
    focusAreas: ["Inventory availability", "Storage history", "Missing-sample alerts"],
    acceptedData: ["CSV", "PDF", "images"],
    suggestedFields: [
      { key: "location", label: "Location", inputType: "text", placeholder: "Freezer C" },
      { key: "inventoryStatus", label: "Inventory status", inputType: "select", options: ["in stock", "low", "missing"] },
      { key: "owner", label: "Owner", inputType: "text", placeholder: "Sample coordinator" },
    ],
  },
  {
    slug: "audit-log-export",
    label: "Audit Log Export",
    category: "Sample / compliance",
    description: "Maintain a project-facing record of operational events, approvals, and compliance exports.",
    recommendedFor: "Projects where traceability and audit review matter to the workflow.",
    labTags: ["ops-compliance", "general"],
    platformShape: "section-workspace",
    launchWave: false,
    demandScore: 5,
    effortScore: 3,
    differentiationScore: 6,
    runLabel: "audit event",
    runLabelPlural: "audit events",
    defaultTitle: "Audit Log Export",
    defaultSummary: "Keep audit exports and review notes attached to a project without cluttering the main flow.",
    focusAreas: ["Approval history", "Compliance review", "Operational traceability"],
    acceptedData: ["CSV", "PDF", "JSON"],
    suggestedFields: [
      { key: "reviewType", label: "Review type", inputType: "select", options: ["IRB", "BSL", "quality", "handoff"] },
      { key: "reviewer", label: "Reviewer", inputType: "text", placeholder: "Compliance lead" },
      { key: "outcome", label: "Outcome", inputType: "select", options: ["approved", "flagged", "follow-up required"] },
    ],
  },
];

function scoreEntry(entry: IntegrationCatalogEntry) {
  return entry.demandScore * 2 + entry.differentiationScore - entry.effortScore;
}

function collectText(values: Array<string | undefined>) {
  return values.filter(Boolean).join("\n").toLowerCase();
}

export function deriveLabProfile(values: {
  workspaceContext?: string;
  experimentType?: string;
  intakeAnswers?: Record<string, string>;
  suggestedSlugs?: string[];
}): DerivedLabProfile {
  const text = collectText([
    values.workspaceContext,
    values.experimentType,
    ...(Object.values(values.intakeAnswers ?? {}) as string[]),
  ]);

  const matches = INTEGRATION_KEYWORDS.flatMap(({ tag, patterns }) =>
    patterns.some((pattern) => pattern.test(text)) ? [tag] : []
  );

  const primaryTags = [...new Set(matches)];
  return {
    primaryTags: primaryTags.length > 0 ? primaryTags : ["general"],
    evidence: values.suggestedSlugs ?? [],
  };
}

export function getCatalogEntriesForProject(values: {
  workspaceContext?: string;
  experimentType?: string;
  intakeAnswers?: Record<string, string>;
  suggestedSlugs?: string[];
}) {
  const profile = deriveLabProfile(values);
  const suggested = new Set(values.suggestedSlugs ?? []);

  return [...INTEGRATION_CATALOG]
    .filter((entry) =>
      profile.primaryTags.includes("general") ||
      entry.labTags.includes("general") ||
      entry.labTags.some((tag) => profile.primaryTags.includes(tag))
    )
    .sort((left, right) => {
      const leftPriority =
        (suggested.has(left.slug) ? 100 : 0) +
        (left.launchWave ? 25 : 0) +
        scoreEntry(left);
      const rightPriority =
        (suggested.has(right.slug) ? 100 : 0) +
        (right.launchWave ? 25 : 0) +
        scoreEntry(right);
      return rightPriority - leftPriority;
    });
}

export function getSuggestedIntegrationSlugs(values: {
  workspaceContext?: string;
  experimentType?: string;
  intakeAnswers?: Record<string, string>;
}) {
  return getCatalogEntriesForProject(values)
    .slice(0, 8)
    .map((entry) => entry.slug);
}

export function getIntegrationBySlug(slug?: string | null) {
  if (!slug) return null;
  return INTEGRATION_CATALOG.find((entry) => entry.slug === slug) ?? null;
}

export function buildIntegrationSection(entry: IntegrationCatalogEntry): ProjectSectionRecord {
  return {
    id: Math.random().toString(36).slice(2),
    title: entry.defaultTitle,
    sectionType: "integration",
    summary: entry.defaultSummary,
    items: entry.focusAreas,
    entries: [],
    integrationSlug: entry.slug,
    integrationCategory: entry.category,
    config: {
      platformShape: entry.platformShape,
      runLabel: entry.runLabel,
      runLabelPlural: entry.runLabelPlural,
      acceptedData: entry.acceptedData,
      suggestedFieldKeys: entry.suggestedFields.map((field) => field.key),
    },
  };
}

