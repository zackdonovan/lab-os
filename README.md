# Labframe
## Experiment records and context for research teams

Labframe is a collaborative software project for keeping experimental work understandable across runs. It brings together project goals, experiment parameters, observations, results, and data files so a researcher can see what changed and carry that context into the next experiment.

The motivating problem is straightforward: a measurement file rarely explains the experiment by itself. The settings, protocol changes, notes, and interpretation often live elsewhere. Labframe explores how to connect those pieces, alongside an instrument-data pipeline and an AI-assisted research workspace.

## The workflow

A project holds the longer-lived objective and working context. Individual runs record what happened on a particular attempt: a description, parameters or protocol snapshot, status, files, and results. Researchers can compare runs and use the accumulated context in analysis sessions rather than reconstructing it for every question.

For example, when an experiment changes a control parameter, the useful record is not just the new output file. It also includes the changed setting, the baseline run, the observation, and any derived result. Labframe's Python context exporter packages those fields and identifies parameter and result differences between two runs. This is structured comparison, not a claim that the software determines causality.

## Architecture and implementation

**Python experiment workbench.** The run model stores identifiers, timestamps, experiment types, parameters, notes, tags, results, and references to raw and derived files. It also includes parent-run and comparison-group fields. A filesystem-backed manager organizes runs and project records as JSON. The context exporter produces a structured package containing run metadata, file information, optional result summaries, and comparisons.

**Instrument-data pipeline.** A configurable Python sidecar loads a driver, polls it, and publishes telemetry over MQTT. Separate subscribers save measurements as NDJSON and perform streaming analysis. The FastAPI hub exposes data and assistant endpoints. The included random-meter driver supplies simulated readings; the analyzer implements online statistics, drift checks, and Isolation Forest anomaly detection.

**Web research workspace.** The Next.js and TypeScript application adds project workspaces, experiment logs, run files, and persistent analysis sessions. Supabase provides authentication, database tables, and file storage. API routes create and retrieve runs, record uploaded-file metadata, and store session transcripts. A Python-to-web ingestion bridge is also implemented, alongside the newer web experiment-run model.

**AI context and assistance.** OpenAI API integrations generate project structure, summarize runs, and support project conversations. The session route assembles project context with up to 20 recent runs, metrics, earlier analysis, and bounded excerpts of supported text files. Large files are skipped and excerpts are truncated. The separate experiment-run analysis route uses descriptions and file metadata, rather than reading the underlying measurement files. Several AI paths include heuristic or canned fallbacks when no API key is configured.

## Engineering choices

- **Keep context attached to the run.** Explicit fields for parameters, results, lineage, and file references make comparisons more inspectable than an unstructured chat history alone.
- **Separate acquisition from downstream use.** MQTT lets the sidecar, storage process, and analyzer work as distinct components, without putting instrument-specific polling inside the web interface.
- **Retain inspectable intermediate records.** JSON run metadata and NDJSON telemetry make the local pipeline easy to examine. The web layer adds shared database-backed workflows rather than replacing every local component at once.
- **Bound what enters an AI session.** Selected runs and text excerpts give the assistant concrete context without treating every attached file as fully analyzed.

## Current state

Labframe is a prototype with substantial implementation across experiment tracking, telemetry, and the web workspace, not a finished laboratory operating system. The repository contains both an earlier local workbench and a newer Supabase-backed product layer; integration and reliability work remain, including a local run-serialization compatibility issue.

The instrument pipeline is illustrated with a simulator. Broad hardware support and live-lab validation are not established, and the Rigol driver directory is a placeholder. The analyzer's maintenance scores are heuristics, not validated failure probabilities. AI outputs likewise need researcher review.

This write-up covers the existing codebase. An end-to-end deployment has not been verified for this overview.

## Repository guide

- [workbench/](workbench/) — local run records and context export
- [hub/](hub/) — FastAPI API, telemetry storage and analysis
- [sidecars/](sidecars/) and [drivers/](drivers/) — polling and driver modules
- [config/scope1.yaml](config/scope1.yaml) — simulated-meter configuration
- [web/](web/) — Next.js workspace; see [web setup](web/README.md)

## Local development

These are development entry points, not a verified end-to-end deployment recipe. The Python hub and newer web workspace have separate setup requirements.

### Python telemetry and workbench

Use Python 3.10 or newer (the source uses modern union-type syntax), Git, and an MQTT broker running locally on port 1883. Anaconda is optional. From a checkout you have access to:

```bash
git clone https://github.com/zackdonovan/lab-os.git
cd lab-os
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
# Optional: set OPENAI_API_KEY in your local environment for API-backed AI features.
```

With the MQTT broker running, launch each process in a separate terminal with the same environment, from the repository root:

```bash
# Simulated instrument readings
PYTHONPATH=. python sidecars/generic_sidecar.py config/scope1.yaml

# Persist telemetry as data/<date>/<device>.ndjson
PYTHONPATH=. python hub/saver.py

# Streaming analysis
PYTHONPATH=. python hub/analyzer.py

# Local API and dashboard
uvicorn hub.api:app --reload --port 8002
```

- Dashboard: http://localhost:8002/
- Assistant: http://localhost:8002/ai
- API documentation: http://localhost:8002/docs

The simulator configuration uses top-level fields:

```yaml
name: scope1
driver: drivers.demo.random_meter
poll_hz: 1.0
mqtt_host: localhost
mqtt_port: 1883
```

The sidecar reads its broker settings from this YAML. The saver supports `MQTT_BROKER` for the host but uses port 1883; the analyzer currently uses localhost:1883. A global `MQTT_PORT` environment variable does not configure all components.

Useful API routes include `GET /latest`, `GET /history`, `GET /ai/insights`, `POST /chat`, and `GET /discover/visa`. Discovery code is not evidence of validated instrument-driver support.

### Web workspace

See [web/README.md](web/README.md) for local commands and environment variables. The Supabase-backed workflow requires project-specific authentication, database and storage configuration. Keep service-role keys, OpenAI keys and other secrets in local environment files, never in committed files.

##  Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

##  License

The original project README declares the MIT License. The referenced `LICENSE` file is not present in this snapshot; a license file should be supplied by the maintainers. This documentation update does not change the licensing terms.

##  Acknowledgments

- **OpenAI**: For GPT integration and AI capabilities
- **FastAPI**: For the web framework
- **MQTT**: For real-time messaging
- **VISA**: For instrument communication standards

##  Support

For questions, issues, or contributions:
- **Issues**: [GitHub Issues](https://github.com/zackdonovan/lab-os/issues)
- **Discussions**: [GitHub Discussions](https://github.com/zackdonovan/lab-os/discussions)

