# hub/api.py
from fastapi import FastAPI, Body
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import glob, json, os, time, subprocess, pathlib, signal, threading, logging
from collections import deque
from typing import Dict, List
from pathlib import Path

from .discovery import visa_scan, quick_lan_sweep
from .ai_dashboard import ai_dashboard
from .lab_assistant import lab_assistant
from .product_bridge import publish_connector_event
import yaml

logger = logging.getLogger(__name__)

# Import workbench API
from workbench.api import router as workbench_router

app = FastAPI()

# Include workbench router
app.include_router(workbench_router)

@app.get("/health")
async def health():
    return {"status": "healthy", "message": "Lab-OS API is running"}

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins
    allow_credentials=True,
    allow_methods=["*"],  # Allows all methods
    allow_headers=["*"],  # Allows all headers
)

DATA_DIR = "data"

# --- simple in-process registry of launched sidecars
_started: Dict[str, subprocess.Popen] = {}
_registry_lock = threading.Lock()

def _latest_file(device: str) -> str | None:
    files = sorted(glob.glob(os.path.join(DATA_DIR, "*", f"{device}.ndjson")))
    return files[-1] if files else None

def latest_record(device: str = "scope1") -> dict:
    path = _latest_file(device)
    if not path:
        return {}
    last_line = ""
    with open(path, "r") as f:
        for last_line in f:
            pass
    return json.loads(last_line) if last_line else {}

def last_n_records(device: str = "scope1", n: int = 200) -> List[dict]:
    path = _latest_file(device)
    if not path:
        return []
    out: List[dict] = []
    with open(path, "r", encoding="utf-8") as f:
        for line in deque(f, maxlen=n):
            line = line.strip()
            if not line:
                continue
            try:
                out.append(json.loads(line))
            except Exception:
                continue
    return out

def _abs(p: str) -> str:
    return str(pathlib.Path(p).resolve())

def _launch_sidecar(cfg_path: str) -> bool:
    """Start generic sidecar for config; track process by device name."""
    cfg = yaml.safe_load(open(cfg_path, "r"))
    name = cfg["name"]
    with _registry_lock:
        if name in _started and _started[name].poll() is None:
            # already running
            return True
        cmd = ["python", "sidecars/generic_sidecar.py", cfg_path]
        env = os.environ.copy()
        proc = subprocess.Popen(cmd, env=env)
        _started[name] = proc
    return True

def _stop_sidecar(name: str) -> bool:
    with _registry_lock:
        proc = _started.get(name)
        if not proc:
            return False
        if proc.poll() is None:
            try:
                proc.send_signal(signal.SIGTERM)
            except Exception:
                pass
        _started.pop(name, None)
    return True

@app.get("/latest")
def latest(device: str = "scope1"):
    return latest_record(device)

@app.get("/history")
def history(n: int = 200, device: str = "scope1"):
    return JSONResponse(last_n_records(device, n))

# ---------- AI Dashboard Endpoints ----------
@app.get("/ai/dashboard")
def ai_dashboard_endpoint():
    """Get real-time AI dashboard data"""
    return ai_dashboard.get_dashboard()

@app.get("/ai/insights")
def ai_insights():
    """Get AI insights and recommendations"""
    return ai_dashboard.get_ai_insights()

@app.get("/ai/alerts")
def ai_alerts(limit: int = 20):
    """Get recent AI alerts"""
    dashboard_data = ai_dashboard.get_dashboard()
    alerts = dashboard_data.get('alerts', [])
    return alerts[-limit:] if limit > 0 else alerts

@app.get("/ai/health")
def ai_health():
    """Get system health assessment"""
    insights = ai_dashboard.get_ai_insights()
    return insights.get('system_health', {})

# ---------- Lab Assistant Chat Endpoints ----------
@app.post("/chat")
def chat(message: dict = Body(...)):
    """Chat with the lab assistant"""
    user_message = message.get("message", "")
    if not user_message:
        return {"error": "No message provided"}
    
    response = lab_assistant.chat(user_message)
    return {"response": response}

@app.post("/chat/action")
def execute_action(action: dict = Body(...)):
    """Execute an action suggested by the assistant"""
    action_name = action.get("action", "")
    parameters = action.get("parameters", {})
    
    if not action_name:
        return {"error": "No action specified"}
    
    result = lab_assistant.execute_action(action_name, parameters)
    return {"result": result}

@app.post("/parse-params")
def parse_params(params_text: dict = Body(...)):
    """Parse natural language parameters into JSON format using AI"""
    import re
    text = params_text.get("text", "").strip()
    if not text:
        return {"params": {}}
    
    # Use AI to parse natural language to JSON
    prompt = f"""Convert the following natural language description of experiment parameters into a valid JSON object. 
Extract all numeric values, units, and parameter names. Return ONLY valid JSON, no explanation.

Examples:
- "voltage set to 5 volts, temperature at 25 degrees" -> {{"voltage": 5.0, "temperature": 25}}
- "current limit 0.1 amps, voltage 3.3V" -> {{"current_limit": 0.1, "voltage": 3.3}}
- "5V, 25C, 100mA" -> {{"voltage": 5.0, "temperature": 25, "current": 0.1}}

User input: {text}

Return only the JSON object:"""
    
    try:
        parsed_json_str = lab_assistant.chat_with_custom_prompt(
            "Parse these parameters to JSON",
            prompt
        )
        # Try to extract JSON from response (AI might add explanation)
        # Look for JSON object in the response
        json_match = re.search(r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', parsed_json_str)
        if json_match:
            parsed_json_str = json_match.group(0)
        params = json.loads(parsed_json_str)
        return {"params": params, "raw_response": parsed_json_str}
    except Exception as e:
        logger.error(f"Error parsing parameters: {e}")
        return {"params": {}, "error": str(e)}

# ---------- Discovery & onboarding ----------
@app.get("/discover/visa")
def discover_visa():
    return visa_scan()

@app.get("/discover/lan")
def discover_lan(subnet: str = "192.168.1.0/24"):
    return quick_lan_sweep(subnet)

@app.get("/devices/running")
def devices_running():
    with _registry_lock:
        out = []
        for name, proc in _started.items():
            out.append({"name": name, "pid": proc.pid, "alive": proc.poll() is None})
        return out

@app.post("/onboard")
def onboard(device: dict = Body(...)):
    """
    Example JSON body:

    # Hardware (SCPI over TCP)
    {
      "name": "scope1",
      "driver": "drivers.rigol.mso_basic",
      "resource": "TCPIP0::192.168.1.50::5025::SOCKET",
      "poll_hz": 0.5,
      "mqtt_host": "localhost",
      "mqtt_port": 1883
    }

    # Demo (no hardware)
    {
      "name": "demo1",
      "driver": "drivers.demo.random_meter",
      "poll_hz": 1.0,
      "mqtt_host": "localhost",
      "mqtt_port": 1883
    }
    """
    os.makedirs("config", exist_ok=True)
    cfg_path = f"config/{device['name']}.yaml"
    with open(cfg_path, "w") as f:
        yaml.safe_dump(device, f, sort_keys=False)
    ok = _launch_sidecar(_abs(cfg_path))
    publish_connector_event(
        {
            "connectorId": device["name"],
            "status": "connected" if ok else "offline",
            "driver": device.get("driver"),
            "resource": device.get("resource"),
        }
    )
    return {"ok": ok, "config": _abs(cfg_path)}


@app.post("/devices/stop")
def stop_device(body: dict = Body(...)):
    """
    { "name": "scope1" }
    """
    name = body["name"]
    ok = _stop_sidecar(name)
    publish_connector_event(
        {
            "connectorId": name,
            "status": "offline" if ok else "attention",
        }
    )
    return {"ok": ok, "name": name}

# ---------- Enhanced Main Page with AI ----------
# ---------- Simple Working Version with AI Dashboard Only ---------- # NEW
@app.get("/", response_class=HTMLResponse)
def index():
    return HTMLResponse("""
<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Lab-OS Live</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { 
      background: #000000; 
      color: #ffffff; 
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; 
      margin: 0; 
      padding: 20px; 
    }
    .wrap { max-width: 1200px; margin: 0 auto; }
    .card { 
      background: #111111; 
      border: 1px solid #333333; 
      border-radius: 8px; 
      padding: 20px; 
      margin: 20px 0; 
      box-shadow: 0 2px 4px rgba(255,255,255,0.1); 
    }
    .ai-card { 
      background: #111111; 
      border: 1px solid #333333; 
      border-radius: 8px; 
      box-shadow: 0 2px 4px rgba(255,255,255,0.1); 
    }
    .chart-container { 
      width: 100%; 
      height: 400px; 
      margin: 20px 0; 
      border: 1px solid #333333; 
      border-radius: 8px; 
      padding: 10px; 
    }
    canvas { width: 100% !important; height: 100% !important; }
    h1 { color: #ffffff; margin-bottom: 10px; font-size: 28px; font-weight: 600; }
    h3 { color: #ffffff; font-size: 18px; font-weight: 600; }
    .status { color: #999999; font-size: 14px; }
    pre { 
      background: #111111; 
      padding: 15px; 
      border: 1px solid #333333; 
      border-radius: 8px; 
      overflow: auto; 
      max-height: 200px; 
      font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace; 
      color: #ffffff;
    }
    .row { display: flex; gap: 20px; flex-wrap: wrap; }
    .col { flex: 1; min-width: 300px; }
    .health-score { font-size: 24px; font-weight: bold; }
    .health-excellent { color: #22c55e; }
    .health-good { color: #eab308; }
    .health-fair { color: #f97316; }
    .health-poor { color: #ef4444; }
    .alert { padding: 12px; margin: 8px 0; border-radius: 8px; font-size: 14px; }
    .alert.critical { background: #fef2f2; border: 1px solid #fecaca; color: #dc2626; }
    .alert.warning { background: #fffbeb; border: 1px solid #fed7aa; color: #d97706; }
    .alert.info { background: #f0f9ff; border: 1px solid #bae6fd; color: #0284c7; }
    .nav { margin-bottom: 20px; text-align: center; }
    .nav a { 
      color: #999999; 
      text-decoration: none; 
      padding: 8px 16px; 
      margin: 0 8px; 
      font-size: 14px;
    }
    .nav a:hover { color: #ffffff; }
  </style>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js"></script>
</head>
<body>
<div class="wrap">
  <h1>Lab-OS Live</h1>
  <div class="status">device: scope1 • updates every 1s</div>
  
  <div class="nav">
    <a href="/">Dashboard</a>
    <a href="/ai">AI Assistant</a>
    <a href="/devices">Devices</a>
    <a href="/workbench">Experiments</a>
  </div>
  
  <div class="card">
    <h3>Voltage</h3>
    <div class="chart-container">
      <canvas id="voltage"></canvas>
    </div>
  </div>
  
  <div class="card">
    <h3>Current</h3>
    <div class="chart-container">
      <canvas id="current"></canvas>
    </div>
  </div>
  
  <div class="row">
    <div class="col">
      <div class="card ai-card">
        <h3>AI Dashboard</h3>
        <div id="ai-summary">Loading AI insights...</div>
        <div id="ai-alerts"></div>
      </div>
    </div>
    <div class="col">
      <div class="card ai-card">
        <h3> System Health</h3>
        <div id="health-score" class="health-score">--</div>
        <div id="health-details"></div>
      </div>
    </div>
  </div>
  
  <div class="card" style="text-align: center;">
    <button onclick="showExperimentModal()" style="background: #4a9eff; color: #fff; border: none; border-radius: 8px; padding: 15px 30px; font-size: 16px; font-weight: 600; cursor: pointer;">
      Start Experiment
    </button>
    <p style="color: #999; margin-top: 10px; font-size: 14px;">Capture current device data as an experiment run</p>
  </div>
</div>

<!-- Step 3: Modal with Form Fields -->
<div id="experiment-modal" style="display: none; position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.8); z-index: 1000; align-items: center; justify-content: center;" onclick="if(event.target === this) hideExperimentModal()">
  <div style="background: #111; border: 1px solid #333; border-radius: 8px; padding: 30px; max-width: 600px; max-height: 90vh; overflow-y: auto; width: 90%;" onclick="event.stopPropagation()">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
      <h2 style="margin: 0; color: #fff;">Start New Experiment</h2>
      <button onclick="hideExperimentModal()" style="background: transparent; border: 1px solid #666; color: #fff; border-radius: 6px; padding: 8px 16px; cursor: pointer;">Close</button>
    </div>
    
    <div style="margin-bottom: 15px;">
      <label style="display: block; margin-bottom: 5px; color: #fff; font-weight: 600;">Experiment Type</label>
      <div style="display: flex; gap: 10px;">
        <select id="exp-type-select" style="flex: 1; padding: 10px; background: #0a0a0a; border: 1px solid #333; border-radius: 6px; color: #fff; font-family: inherit; box-sizing: border-box;">
          <option value="">Select or create new...</option>
        </select>
        <button onclick="showCreateExperimentType()" style="background: #333; color: #fff; border: 1px solid #555; border-radius: 6px; padding: 10px 15px; cursor: pointer; white-space: nowrap;">+ New</button>
      </div>
    </div>
    
    <!-- Create New Experiment Type Form (hidden by default) -->
    <div id="new-exp-type-form" style="display: none; margin-bottom: 15px; padding: 15px; background: #0a0a0a; border: 1px solid #333; border-radius: 6px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
        <label style="color: #fff; font-weight: 600;">Create New Experiment Type</label>
        <button onclick="hideCreateExperimentType()" style="background: transparent; border: none; color: #999; cursor: pointer; font-size: 18px;">×</button>
      </div>
      <input type="text" id="new-exp-type-name" placeholder="e.g., voltage_sweep, temperature_test" style="width: 100%; padding: 8px; background: #111; border: 1px solid #444; border-radius: 4px; color: #fff; font-family: inherit; box-sizing: border-box; margin-bottom: 8px;" />
      <textarea id="new-exp-type-desc" placeholder="Brief description (optional)" rows="2" style="width: 100%; padding: 8px; background: #111; border: 1px solid #444; border-radius: 4px; color: #fff; font-family: inherit; box-sizing: border-box; margin-bottom: 8px;"></textarea>
      <button onclick="createNewExperimentType()" style="width: 100%; background: #4a9eff; color: #fff; border: none; border-radius: 4px; padding: 8px; cursor: pointer; font-weight: 600;">Create & Use</button>
    </div>
    
    <div style="margin-bottom: 15px;">
      <label style="display: block; margin-bottom: 5px; color: #fff; font-weight: 600;">Notes</label>
      <textarea id="exp-notes" placeholder="Describe what you're testing..." rows="3" style="width: 100%; padding: 10px; background: #0a0a0a; border: 1px solid #333; border-radius: 6px; color: #fff; font-family: inherit; box-sizing: border-box;"></textarea>
    </div>
    
    <div style="margin-bottom: 15px;">
      <label style="display: block; margin-bottom: 5px; color: #fff; font-weight: 600;">Parameters (Natural Language)</label>
      <textarea id="exp-params-nl" placeholder="e.g., voltage set to 5 volts, temperature at 25 degrees" rows="3" style="width: 100%; padding: 10px; background: #0a0a0a; border: 1px solid #333; border-radius: 6px; color: #fff; font-family: inherit; box-sizing: border-box;"></textarea>
      <small style="color: #999; font-size: 12px;">Just describe your parameters naturally - AI will format them correctly</small>
    </div>
    
    <button onclick="handleExperimentSubmit()" style="width: 100%; background: #4a9eff; color: #fff; border: none; border-radius: 6px; padding: 12px; font-size: 16px; font-weight: 600; cursor: pointer; margin-top: 10px;">
      Create Experiment Run
    </button>
  </div>
</div>

<script>
console.log('Lab-OS starting...');

const device = "esp32_sensor";
const maxPoints = 100;
let vChart, cChart;

// Format timestamp to readable time (HH:MM:SS)
function formatTime(ts) {
  if (!ts) return "";
  const date = new Date(ts * 1000); // Convert Unix timestamp (seconds) to milliseconds
  return date.toLocaleTimeString('en-US', { 
    hour12: false, 
    hour: '2-digit', 
    minute: '2-digit', 
    second: '2-digit' 
  });
}

function addPoint(d) {
  console.log('Adding point:', d);
  // Use actual timestamp from ESP32 data, formatted as time
  const label = formatTime(d.ts);
  
  vChart.data.labels.push(label);
  vChart.data.datasets[0].data.push(d.voltage || 0);
  
  cChart.data.labels.push(label);
  cChart.data.datasets[0].data.push(d.current || 0);
  
  // Keep only last maxPoints
  if (vChart.data.labels.length > maxPoints) {
    vChart.data.labels.shift();
    vChart.data.datasets[0].data.shift();
  }
  if (cChart.data.labels.length > maxPoints) {
    cChart.data.labels.shift();
    cChart.data.datasets[0].data.shift();
  }
  
  vChart.update();
  cChart.update();
}

async function loadHistory() {
  try {
    console.log('Loading history...');
    const res = await fetch(`/history?n=50&device=${device}`);
    const data = await res.json();
    console.log('Loaded', data.length, 'points');
    
    data.forEach(addPoint);
  } catch(e) {
    console.error('History error:', e);
  }
}

async function poll() {
  try {
    const res = await fetch(`/latest?device=${device}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.ts) {
        addPoint(data);
      }
    }
  } catch(e) {
    console.error('Poll error:', e);
  }
}

// AI Dashboard Functions
async function updateAIDashboard() {
  try {
    console.log('Updating AI dashboard...');
    const res = await fetch('/ai/insights');
    if (res.ok) {
      const insights = await res.json();
      console.log('AI insights:', insights);
      
      // Update health score
      const healthScore = insights.system_health.overall_score;
      const healthEl = document.getElementById('health-score');
      if (healthEl) {
        healthEl.textContent = Math.round(healthScore * 100) + '%';
        healthEl.className = 'health-score health-' + insights.system_health.status;
      }
      
      // Update health details
      const healthDetailsEl = document.getElementById('health-details');
      if (healthDetailsEl) {
        healthDetailsEl.innerHTML = `
          <div>Status: ${insights.system_health.status}</div>
          <div>Healthy devices: ${insights.system_health.devices_healthy}</div>
          <div>Devices at risk: ${insights.system_health.devices_at_risk}</div>
        `;
      }
      
      // Update AI summary
      const aiSummaryEl = document.getElementById('ai-summary');
      if (aiSummaryEl) {
        aiSummaryEl.innerHTML = `
          <div>System Status: ${insights.system_health.status}</div>
          <div>Overall Health: ${Math.round(healthScore * 100)}%</div>
        `;
      }
      
      // Update recommendations
      const alertsEl = document.getElementById('ai-alerts');
      if (alertsEl) {
        alertsEl.innerHTML = insights.recommendations.map(rec => 
          `<div class="alert ${rec.type}">
            <strong>${rec.type.toUpperCase()}:</strong> ${rec.message}<br>
            <em>${rec.action}</em>
          </div>`
        ).join('');
      }
    }
  } catch(e) { 
    console.error('AI dashboard update failed:', e);
  }
}

// Wait for DOM to be ready
document.addEventListener('DOMContentLoaded', function() {
  console.log('DOM loaded, initializing dashboard...');
  
  // Create charts
  vChart = new Chart(document.getElementById('voltage').getContext('2d'), {
    type: 'line',
    data: { 
      labels: [], 
      datasets: [{ 
        label: 'Voltage', 
        data: [], 
        borderColor: '#9fd1ff',
        backgroundColor: 'rgba(159, 209, 255, 0.1)',
        borderWidth: 2,
        fill: false
      }] 
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: { 
        x: { 
          grid: { color: 'rgba(255,255,255,0.1)' },
          ticks: { color: '#e7e7e7', maxRotation: 45, minRotation: 45 } // Show timestamps, rotate for readability
        }, 
        y: { 
          grid: { color: 'rgba(255,255,255,0.1)' },
          ticks: { color: '#e7e7e7' }
        } 
      },
      plugins: { 
        legend: { 
          labels: { color: '#e7e7e7' }
        } 
      }
    }
  });

  cChart = new Chart(document.getElementById('current').getContext('2d'), {
    type: 'line',
    data: { 
      labels: [], 
      datasets: [{ 
        label: 'Current', 
        data: [], 
        borderColor: '#ff6b6b',
        backgroundColor: 'rgba(255, 107, 107, 0.1)',
        borderWidth: 2,
        fill: false
      }] 
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: { 
        x: { 
          grid: { color: 'rgba(255,255,255,0.1)' },
          ticks: { color: '#e7e7e7', maxRotation: 45, minRotation: 45 } // Show timestamps, rotate for readability
        }, 
        y: { 
          grid: { color: 'rgba(255,255,255,0.1)' },
          ticks: { color: '#e7e7e7' }
        } 
      },
      plugins: { 
        legend: { 
          labels: { color: '#e7e7e7' }
        } 
      }
    }
  });

  console.log('Charts created');

  // Start everything
  loadHistory().then(() => {
    console.log('Starting polling...');
    setInterval(poll, 1000);
    setInterval(updateAIDashboard, 5000);
    updateAIDashboard();
  });
});

// Capture current chart data as JSON
function captureChartData() {
  if (!vChart || !cChart) return null;
  
  const data = {
    device: device,
    captured_at: new Date().toISOString(),
    data_points: []
  };
  
  // Get all data points from both charts
  const labels = vChart.data.labels || [];
  const voltages = vChart.data.datasets[0].data || [];
  const currents = cChart.data.datasets[0].data || [];
  
  for (let i = 0; i < labels.length; i++) {
    data.data_points.push({
      timestamp: labels[i],
      voltage: voltages[i] || 0,
      current: currents[i] || 0
    });
  }
  
  return data;
}

// Step 3: Modal functions with form loading
function showExperimentModal() {
  const modal = document.getElementById('experiment-modal');
  if (modal) {
    modal.style.display = 'flex';
    console.log('Modal opened');
    loadExperimentTypes(); // Load experiment types when modal opens
  }
}

function hideExperimentModal() {
  const modal = document.getElementById('experiment-modal');
  if (modal) {
    modal.style.display = 'none';
    console.log('Modal closed');
  }
}

// Load experiment types into dropdown
async function loadExperimentTypes() {
  try {
    const res = await fetch('/workbench/experiment-types');
    const data = await res.json();
    const select = document.getElementById('exp-type-select');
    if (!select) return;
    
    select.innerHTML = '<option value="">Select or create new...</option>';
    (data.names || data.experiment_types || []).forEach(type => {
      const option = document.createElement('option');
      option.value = typeof type === 'string' ? type : type.name;
      option.textContent = typeof type === 'string' ? type : (type.name + (type.description ? ` - ${type.description}` : ''));
      select.appendChild(option);
    });
  } catch (e) {
    console.error('Error loading experiment types:', e);
    const select = document.getElementById('exp-type-select');
    if (select) {
      select.innerHTML = '<option value="">Error loading types</option>';
    }
  }
}

// Show/hide create new experiment type form
function showCreateExperimentType() {
  const form = document.getElementById('new-exp-type-form');
  const select = document.getElementById('exp-type-select');
  if (form) form.style.display = 'block';
  if (select) select.value = ''; // Clear selection
}

function hideCreateExperimentType() {
  const form = document.getElementById('new-exp-type-form');
  if (form) form.style.display = 'none';
  // Clear form fields
  const nameInput = document.getElementById('new-exp-type-name');
  const descInput = document.getElementById('new-exp-type-desc');
  if (nameInput) nameInput.value = '';
  if (descInput) descInput.value = '';
}

// Create new experiment type and use it
async function createNewExperimentType() {
  const nameInput = document.getElementById('new-exp-type-name');
  const descInput = document.getElementById('new-exp-type-desc');
  const select = document.getElementById('exp-type-select');
  
  if (!nameInput || !select) return;
  
  const name = nameInput.value.trim();
  if (!name) {
    alert('Please enter an experiment type name');
    return;
  }
  
  // Validate name (alphanumeric and underscores only)
  if (!/^[a-zA-Z0-9_]+$/.test(name)) {
    alert('Experiment type name can only contain letters, numbers, and underscores');
    return;
  }
  
  try {
    const response = await fetch('/workbench/experiment-types', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        description: descInput?.value.trim() || '',
        default_params: {},
        param_schema: {},
        notes: ''
      })
    });
    
    if (!response.ok) {
      const error = await response.text();
      throw new Error(error || 'Failed to create experiment type');
    }
    
    const result = await response.json();
    console.log('Experiment type created:', result);
    
    // Add to dropdown and select it
    const option = document.createElement('option');
    option.value = result.name;
    option.textContent = result.name + (result.description ? ` - ${result.description}` : '');
    option.selected = true;
    select.appendChild(option);
    
    // Hide the form
    hideCreateExperimentType();
    
  } catch (e) {
    console.error('Error creating experiment type:', e);
    alert('Error: ' + e.message);
  }
}

// Step 4: Parse parameters with AI and create experiment
async function parseParamsWithAI(nlText) {
  if (!nlText || !nlText.trim()) return {};
  
  try {
    const res = await fetch('/parse-params', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: nlText })
    });
    const data = await res.json();
    return data.params || {};
  } catch (e) {
    console.error('Error parsing parameters:', e);
    return {};
  }
}

// Handle form submission (Step 4 - actually creates experiment)
async function handleExperimentSubmit() {
  const expTypeEl = document.getElementById('exp-type-select');
  const notesEl = document.getElementById('exp-notes');
  const paramsNLEl = document.getElementById('exp-params-nl');
  const submitBtn = event.target;
  
  if (!expTypeEl || !notesEl || !paramsNLEl) {
    alert('Error: Form elements not found');
    return;
  }
  
  const expType = expTypeEl.value;
  const notes = notesEl.value.trim();
  const paramsNL = paramsNLEl.value.trim();
  
  if (!expType) {
    alert('Please select an experiment type');
    return;
  }
  
  // Disable button and show loading
  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating...';
  
  try {
    // Step 4a: Parse natural language parameters with AI
    console.log('Parsing parameters:', paramsNL);
    const params = await parseParamsWithAI(paramsNL);
    
    // Add device context
    params.device = device;
    params.captured_at = new Date().toISOString();
    
    console.log('Parsed params:', params);
    
    // Step 4b: Capture current chart data as JSON
    const chartData = captureChartData();
    let dataJson = null;
    let dataFilename = null;
    
    if (chartData && chartData.data_points.length > 0) {
      dataJson = JSON.stringify(chartData, null, 2);
      dataFilename = `dashboard_data_${device}_${Date.now()}.json`;
      console.log(`Captured ${chartData.data_points.length} data points`);
    } else {
      console.log('No chart data to capture');
    }
    
    // Step 4c: Create experiment via API with data
    const requestBody = {
      experiment_type: expType,
      device: device,
      notes: notes,
      params: params
    };
    
    // Add data if we captured it
    if (dataJson && dataFilename) {
      // Encode JSON as base64
      const base64Data = btoa(unescape(encodeURIComponent(dataJson)));
      requestBody.data_json = base64Data;
      requestBody.data_filename = dataFilename;
    }
    
    const response = await fetch('/workbench/runs/create-from-dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
      const error = await response.text();
      throw new Error(error || 'Failed to create experiment');
    }
    
    const result = await response.json();
    console.log('Experiment created:', result);
    
    // Success!
    alert(`✅ Experiment created! Run ID: ${result.run_id}`);
    hideExperimentModal();
    
    // Clear form
    notesEl.value = '';
    paramsNLEl.value = '';
    
  } catch (e) {
    console.error('Error creating experiment:', e);
    alert('Error: ' + e.message);
  } finally {
    // Re-enable button
    submitBtn.disabled = false;
    submitBtn.textContent = 'Create Experiment Run';
  }
}

// Close modal on ESC key
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    const modal = document.getElementById('experiment-modal');
    if (modal && modal.style.display === 'flex') {
      hideExperimentModal();
    }
  }
});
</script>
</body>
</html>
""")

# ---------- Separate AI Chat Page ---------- # NEW
@app.get("/ai", response_class=HTMLResponse)
def ai_chat():
    return HTMLResponse("""
<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Lab-OS AI Assistant</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { 
      background: #000000; 
      color: #ffffff; 
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; 
      margin: 0; 
      padding: 0; 
    }
    .wrap { max-width: 768px; margin: 0 auto; padding: 20px; }
    .card { 
      background: transparent; 
      border: none; 
      padding: 0; 
      margin: 0; 
    }
    h1 { 
      color: #ffffff; 
      margin-bottom: 20px; 
      font-size: 24px; 
      font-weight: 600; 
      text-align: center; 
    }
    h3 { color: #ffffff; font-size: 18px; font-weight: 600; margin-bottom: 16px; }
    .nav { 
      margin-bottom: 30px; 
      text-align: center; 
    }
    .nav a { 
      color: #999999; 
      text-decoration: none; 
      padding: 8px 16px; 
      margin: 0 8px; 
      font-size: 14px;
    }
    .nav a:hover { color: #ffffff; }
    .chat-input { 
      width: 100%; 
      padding: 16px 20px; 
      border: 1px solid #333333; 
      border-radius: 12px; 
      background: #111111; 
      color: #ffffff; 
      font-size: 16px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      resize: none;
      outline: none;
      box-sizing: border-box;
    }
    .chat-input:focus { 
      border-color: #ffffff; 
    }
    .chat-button { 
      padding: 12px 24px; 
      border: 1px solid #ffffff; 
      border-radius: 8px; 
      background: #ffffff; 
      color: #000000; 
      cursor: pointer; 
      font-size: 14px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      margin-top: 12px;
    }
    .chat-button:hover { 
      background: #cccccc; 
      border-color: #cccccc; 
    }
    .chat-messages { 
      max-height: 500px; 
      overflow-y: auto; 
      background: transparent; 
      padding: 0; 
      margin: 20px 0; 
    }
    .chat-message { 
      padding: 16px 0; 
      margin: 0; 
      border: none; 
      line-height: 1.6;
      border-bottom: 1px solid #333333;
    }
    .chat-message:last-child { 
      border-bottom: none; 
    }
    .chat-user { 
      background: transparent; 
      color: #ffffff; 
    }
    .chat-assistant { 
      background: transparent; 
      color: #ffffff; 
    }
    .status { 
      color: #999999; 
      font-size: 14px; 
      margin-bottom: 20px; 
      text-align: center; 
    }
    .input-container {
      position: sticky;
      bottom: 0;
      background: #000000;
      padding: 20px 0;
      border-top: 1px solid #333333;
    }
  </style>
</head>
<body>
<div class="wrap">
  <h1>Lab-OS AI Assistant</h1>
  <div class="status">Ask me anything about your lab experiments, data, or instruments!</div>
  
  <div class="nav">
    <a href="/">Dashboard</a>
    <a href="/ai">AI Assistant</a>
    <a href="/devices">Devices</a>
    <a href="/workbench">Experiments</a>
  </div>
  
  <div id="chat-messages" class="chat-messages"></div>
  
  <div class="input-container">
    <div>
      <textarea id="chat-input" class="chat-input" placeholder="Message Lab-OS AI Assistant..." rows="1"></textarea>
      <button class="chat-button">Send</button>
    </div>
  </div>
</div>

<script>
console.log('AI Assistant starting...');

// Chat Functions - Define addChatMessage first
function addChatMessage(role, content, id = null) {
  const messagesEl = document.getElementById('chat-messages');
  if (!messagesEl) return;
  
  const messageEl = document.createElement('div');
  messageEl.className = `chat-message chat-${role}`;
  if (id) {
    messageEl.id = id;
  }
  messageEl.textContent = content;
  messagesEl.appendChild(messageEl);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

async function sendChatMessage() {
  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  if (!message) return;
  
  console.log('Sending chat message:', message);
  
  // Add user message
  addChatMessage('user', message);
  input.value = '';
  
  // Show typing indicator
  const typingId = 'typing-' + Date.now();
  addChatMessage('assistant', 'Thinking...', typingId);
  
  try {
    const response = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: message })
    });
    
    console.log('Chat response status:', response.status);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('Chat error response:', errorText);
      removeMessage(typingId);
      addChatMessage('assistant', 'Sorry, I encountered an error: ' + response.status + '. Please try again.');
      return;
    }
    
    const data = await response.json();
    console.log('Chat response:', data);
    
    removeMessage(typingId);
    
    if (data.error) {
      addChatMessage('assistant', 'Error: ' + data.error);
    } else if (data.response) {
      addChatMessage('assistant', data.response);
    } else {
      addChatMessage('assistant', 'Sorry, I received an unexpected response. Please try again.');
    }
  } catch(e) {
    console.error('Chat error:', e);
    removeMessage(typingId);
    addChatMessage('assistant', 'Sorry, I encountered an error: ' + e.message + '. Please check the console for details.');
  }
}

function removeMessage(id) {
  const messagesEl = document.getElementById('chat-messages');
  const msgEl = document.getElementById(id);
  if (msgEl) {
    msgEl.remove();
  }
}

// Wait for DOM to be ready
document.addEventListener('DOMContentLoaded', function() {
  console.log('DOM loaded, setting up chat interface...');
  
  const chatInput = document.getElementById('chat-input');
  const sendButton = document.querySelector('.chat-button');
  
  if (!chatInput) {
    console.error('chat-input element not found!');
    return;
  }
  
  if (!sendButton) {
    console.error('send button not found!');
    return;
  }
  
  // Add Enter key support (Shift+Enter for new line, Enter to send)
  chatInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });
  
  // Make sure button click works
  sendButton.addEventListener('click', function(e) {
    e.preventDefault();
    console.log('Send button clicked');
    sendChatMessage();
  });
  
  console.log('Chat interface setup complete');
  
  // Welcome message - now addChatMessage is defined
  addChatMessage('assistant', 'Hello! I am your lab assistant. Ask me anything about your experiments, data, or instruments!');
});
    </script>
</body>
</html>
""")

@app.get("/workbench")
async def workbench_page():
    """Serve the experiment runs workbench UI"""
    ui_path = Path("workbench/ui.html")
    if ui_path.exists():
        with open(ui_path, "r") as f:
            return HTMLResponse(f.read())
    return HTMLResponse("<h1>Workbench UI not found</h1>")

@app.get("/devices")
async def devices_page():
    return HTMLResponse("""
<!DOCTYPE html>
<html>
<head>
    <title>Device Management - Lab-OS</title>
    <style>
        body { 
            background: #000000; 
            color: #ffffff; 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; 
            margin: 0; 
            padding: 20px; 
        }
        .wrap { max-width: 1200px; margin: 0 auto; }
        .card { 
            background: #111111; 
            border: 1px solid #333333; 
            border-radius: 8px; 
            padding: 20px; 
            margin: 20px 0; 
            box-shadow: 0 2px 4px rgba(255,255,255,0.1); 
        }
        h1 { color: #ffffff; margin-bottom: 10px; font-size: 28px; font-weight: 600; }
        h3 { color: #ffffff; font-size: 18px; font-weight: 600; }
        .nav { margin-bottom: 20px; text-align: center; }
        .nav a { 
            color: #999999; 
            text-decoration: none; 
            padding: 8px 16px; 
            margin: 0 8px; 
            font-size: 14px;
        }
        .nav a:hover { color: #ffffff; }
        .button { 
            background: #ffffff; 
            color: #000000; 
            border: 1px solid #ffffff; 
            border-radius: 6px; 
            padding: 8px 16px; 
            cursor: pointer; 
            margin: 0.5rem; 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 14px;
        }
        .button:hover { background: #cccccc; border-color: #cccccc; }
        .button.danger { background: #ef4444; color: #ffffff; border-color: #ef4444; }
        .button.danger:hover { background: #dc2626; border-color: #dc2626; }
        .form-group { margin: 1rem 0; }
        .form-group label { display: block; margin-bottom: 0.5rem; font-weight: 600; color: #ffffff; }
        .form-group input, .form-group select, .form-group textarea { 
            width: 100%; 
            padding: 12px; 
            border: 1px solid #333333; 
            border-radius: 6px; 
            box-sizing: border-box; 
            background: #111111; 
            color: #ffffff; 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 14px;
        }
        .form-group small { color: #999999; font-size: 0.9em; }
        .device-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 1rem; }
        .device-card { 
            background: #111111; 
            padding: 1rem; 
            border: 1px solid #333333; 
            border-radius: 6px; 
        }
        .device-card h3 { margin: 0 0 0.5rem 0; color: #ffffff; font-size: 16px; font-weight: 600; }
        .device-card p { margin: 0.25rem 0; color: #999999; font-size: 14px; }
        .status { display: inline-block; padding: 4px 8px; font-size: 12px; font-weight: 600; border-radius: 4px; }
        .status.running { background: #dcfce7; color: #166534; border: 1px solid #bbf7d0; }
        .status.stopped { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
        .hidden { display: none; }
        .message { padding: 1rem; margin: 1rem 0; border-radius: 6px; }
        .message.success { background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd; }
        .message.error { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
    </style>
</head>
<body>
    <div class="wrap">
        <h1>Lab-OS Device Management</h1>
        <div class="nav">
            <a href="/">Dashboard</a>
            <a href="/ai">AI Assistant</a>
            <a href="/devices">Devices</a>
            <a href="/workbench">Experiments</a>
        </div>

        <div class="card">
            <h3>Device Discovery</h3>
            <button class="button" onclick="discoverVISA()">Scan USB/GPIB Devices</button>
            <button class="button" onclick="discoverLAN()">Scan Network Devices</button>
            <button class="button" onclick="discoverSoftware()">Scan Software Services</button>
            
            <div id="discovery-results" class="hidden">
                <h3>Discovery Results</h3>
                <div id="discovery-list"></div>
            </div>
        </div>

        <div class="card">
            <h3>Currently Connected Devices</h3>
            <button class="button" onclick="refreshDevices()">Refresh</button>
            <div id="devices-list" class="device-list"></div>
        </div>

        <div class="card">
            <h3>Add New Device</h3>
            <form id="add-device-form">
                <div class="form-group">
                    <label>Device Name:</label>
                    <input type="text" id="device-name" placeholder="my_device" required />
                </div>
                
                <div class="form-group">
                    <label>Connection Type:</label>
                    <select id="connection-type" onchange="updateConnectionForm()">
                        <option value="demo">Demo Device</option>
                        <option value="tcp">TCP/IP</option>
                        <option value="usb">USB</option>
                        <option value="gpib">GPIB</option>
                        <option value="system">System Monitor</option>
                        <option value="api">API Poller</option>
                        <option value="database">Database Reader</option>
                        <option value="log">Log Monitor</option>
                        <option value="github">GitHub Monitor</option>
                        <option value="slack">Slack Monitor</option>
                        <option value="aws">AWS Monitor</option>
                        <option value="docker">Docker Monitor</option>
                        <option value="website">Website Monitor</option>
                    </select>
                </div>
                
                <div id="connection-form"></div>
                
                <button type="button" class="button" onclick="addDevice()">Add Device</button>
            </form>
            
            <div id="add-message" class="hidden"></div>
        </div>
    </div>

    <script>
        console.log('Devices page JavaScript loading...');
        
        function updateConnectionForm() {
            const type = document.getElementById('connection-type').value;
            const formEl = document.getElementById('connection-form');
            console.log('updateConnectionForm called with type:', type);
            
            if (type === 'demo') {
                formEl.innerHTML = '';
            } else if (type === 'tcp') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>IP Address:</label>' +
                    '<input type="text" id="device-ip" placeholder="192.168.1.50" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Port:</label>' +
                    '<input type="number" id="device-port" placeholder="5025" value="5025" />' +
                  '</div>';
            } else if (type === 'usb') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>USB Resource:</label>' +
                    '<input type="text" id="device-resource" placeholder="USB0::0x1234::0x5678::INSTR" />' +
                  '</div>';
            } else if (type === 'gpib') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>GPIB Resource:</label>' +
                    '<input type="text" id="device-resource" placeholder="GPIB0::1::INSTR" />' +
                  '</div>';
            } else if (type === 'system') {
                formEl.innerHTML = '';
            } else if (type === 'api') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>API URL:</label>' +
                    '<input type="text" id="device-resource" placeholder="https://api.example.com/metrics" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Polling Interval (seconds):</label>' +
                    '<input type="number" id="poll-interval" placeholder="30" value="30" />' +
                  '</div>';
            } else if (type === 'database') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>Database Connection String:</label>' +
                    '<input type="text" id="device-resource" placeholder="sqlite:///data.db" />' +
                    '<small>Examples: sqlite:///data.db, postgresql://user:pass@localhost/db, mysql://user:pass@localhost/db</small>' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>SQL Query:</label>' +
                    '<textarea id="sql-query" placeholder="SELECT COUNT(*) as count FROM table_name" rows="3"></textarea>' +
                  '</div>';
            } else if (type === 'log') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>Log File Path:</label>' +
                    '<input type="text" id="device-resource" placeholder="/var/log/app.log" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Error Pattern (regex):</label>' +
                    '<input type="text" id="error-pattern" placeholder="ERROR|FATAL|CRITICAL" value="ERROR|FATAL|CRITICAL" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Warning Pattern (regex):</label>' +
                    '<input type="text" id="warning-pattern" placeholder="WARN|WARNING" value="WARN|WARNING" />' +
                  '</div>';
            } else if (type === 'github') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>GitHub Token:</label>' +
                    '<input type="password" id="github-token" placeholder="ghp_xxxxxxxxxxxx" />' +
                    '<small>Create a personal access token at github.com/settings/tokens</small>' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Repository (owner/repo):</label>' +
                    '<input type="text" id="github-repo" placeholder="microsoft/vscode" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>API Base URL:</label>' +
                    '<input type="text" id="device-resource" placeholder="https://api.github.com" value="https://api.github.com" />' +
                  '</div>';
            } else if (type === 'slack') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>Slack Bot Token:</label>' +
                    '<input type="password" id="slack-token" placeholder="xoxb-xxxxxxxxxxxx" />' +
                    '<small>Create a bot token at api.slack.com/apps</small>' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Channel ID or Name (optional):</label>' +
                    '<input type="text" id="slack-channel" placeholder="#general" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>API Base URL:</label>' +
                    '<input type="text" id="device-resource" placeholder="https://slack.com/api" value="https://slack.com/api" />' +
                  '</div>';
            } else if (type === 'aws') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>AWS Access Key ID:</label>' +
                    '<input type="text" id="aws-access-key" placeholder="AKIAIOSFODNN7EXAMPLE" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>AWS Secret Access Key:</label>' +
                    '<input type="password" id="aws-secret-key" placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>AWS Region:</label>' +
                    '<input type="text" id="device-resource" placeholder="us-east-1" value="us-east-1" />' +
                  '</div>';
            } else if (type === 'docker') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>Docker Daemon URL (optional):</label>' +
                    '<input type="text" id="device-resource" placeholder="unix:///var/run/docker.sock" value="unix:///var/run/docker.sock" />' +
                    '<small>Leave empty for default Docker socket</small>' +
                  '</div>';
            } else if (type === 'website') {
                formEl.innerHTML = 
                  '<div class="form-group">' +
                    '<label>Website URL:</label>' +
                    '<input type="text" id="device-resource" placeholder="https://example.com" />' +
                    '<small>Enter the full URL including https://</small>' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Timeout (seconds):</label>' +
                    '<input type="number" id="website-timeout" placeholder="10" value="10" />' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Check Content Changes:</label>' +
                    '<input type="checkbox" id="check-content" />' +
                    '<small>Monitor for content changes (uses more bandwidth)</small>' +
                  '</div>' +
                  '<div class="form-group">' +
                    '<label>Expected Status Code:</label>' +
                    '<input type="number" id="expected-status" placeholder="200" value="200" />' +
                    '<small>HTTP status code to consider as "available"</small>' +
                  '</div>';
            }
        }

        async function addDevice() {
            const name = document.getElementById('device-name').value;
            const type = document.getElementById('connection-type').value;
            
            if (!name) {
                showMessage('Please enter a device name', 'error');
                return;
            }
            
            let config = { name: name, driver: '', resource: null };
            
            if (type === 'demo') {
                config.driver = 'drivers.demo.random_meter';
            } else if (type === 'tcp') {
                const ip = document.getElementById('device-ip').value;
                const port = document.getElementById('device-port').value;
                if (!ip) {
                    showMessage('Please enter an IP address', 'error');
                    return;
                }
                config.driver = 'drivers.rigol';
                config.resource = 'TCPIP0::' + ip + '::' + port + '::SOCKET';
            } else if (type === 'usb') {
                const resource = document.getElementById('device-resource').value;
                if (!resource) {
                    showMessage('Please enter a USB resource', 'error');
                    return;
                }
                config.driver = 'drivers.rigol';
                config.resource = resource;
            } else if (type === 'gpib') {
                const resource = document.getElementById('device-resource').value;
                if (!resource) {
                    showMessage('Please enter a GPIB resource', 'error');
                    return;
                }
                config.driver = 'drivers.rigol';
                config.resource = resource;
            } else if (type === 'system') {
                config.driver = 'drivers.software.system_monitor';
            } else if (type === 'api') {
                const url = document.getElementById('device-resource').value;
                const interval = document.getElementById('poll-interval').value;
                if (!url) {
                    showMessage('Please enter an API URL', 'error');
                    return;
                }
                config.driver = 'drivers.software.api_poller';
                config.resource = url;
                config.poll_interval = parseInt(interval) || 30;
            } else if (type === 'database') {
                const conn = document.getElementById('device-resource').value;
                const query = document.getElementById('sql-query').value;
                if (!conn || !query) {
                    showMessage('Please enter database connection and SQL query', 'error');
                    return;
                }
                config.driver = 'drivers.software.database_reader';
                config.resource = conn;
                config.sql_query = query;
            } else if (type === 'log') {
                const path = document.getElementById('device-resource').value;
                const errorPattern = document.getElementById('error-pattern').value;
                const warningPattern = document.getElementById('warning-pattern').value;
                if (!path) {
                    showMessage('Please enter a log file path', 'error');
                    return;
                }
                config.driver = 'drivers.software.log_monitor';
                config.resource = path;
                config.error_pattern = errorPattern;
                config.warning_pattern = warningPattern;
            } else if (type === 'github') {
                const token = document.getElementById('github-token').value;
                const repo = document.getElementById('github-repo').value;
                const baseUrl = document.getElementById('device-resource').value;
                if (!token || !repo) {
                    showMessage('Please enter GitHub token and repository', 'error');
                    return;
                }
                config.driver = 'drivers.software.github_monitor';
                config.resource = baseUrl;
                config.github_token = token;
                config.github_repo = repo;
            } else if (type === 'slack') {
                const token = document.getElementById('slack-token').value;
                const channel = document.getElementById('slack-channel').value;
                const baseUrl = document.getElementById('device-resource').value;
                if (!token) {
                    showMessage('Please enter Slack bot token', 'error');
                    return;
                }
                config.driver = 'drivers.software.slack_monitor';
                config.resource = baseUrl;
                config.slack_token = token;
                config.slack_channel = channel;
            } else if (type === 'aws') {
                const accessKey = document.getElementById('aws-access-key').value;
                const secretKey = document.getElementById('aws-secret-key').value;
                const region = document.getElementById('device-resource').value;
                if (!accessKey || !secretKey) {
                    showMessage('Please enter AWS credentials', 'error');
                    return;
                }
                config.driver = 'drivers.software.aws_monitor';
                config.resource = region;
                config.aws_access_key = accessKey;
                config.aws_secret_key = secretKey;
            } else if (type === 'docker') {
                const daemonUrl = document.getElementById('device-resource').value;
                config.driver = 'drivers.software.docker_monitor';
                config.resource = daemonUrl || 'unix:///var/run/docker.sock';
            } else if (type === 'website') {
                const url = document.getElementById('device-resource').value;
                const timeout = document.getElementById('website-timeout').value;
                const checkContent = document.getElementById('check-content').checked;
                const expectedStatus = document.getElementById('expected-status').value;
                if (!url) {
                    showMessage('Please enter a website URL', 'error');
                    return;
                }
                config.driver = 'drivers.software.website_monitor';
                config.resource = url;
                config.timeout = parseInt(timeout) || 10;
                config.check_content = checkContent;
                config.expected_status = parseInt(expectedStatus) || 200;
            }
            
            try {
                showMessage('Adding device...', 'success');
                const response = await fetch('/onboard', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(config)
                });
                
                if (response.ok) {
                    showMessage('Device added successfully!', 'success');
                    document.getElementById('add-device-form').reset();
                    document.getElementById('connection-form').innerHTML = '';
                    refreshDevices();
                } else {
                    const error = await response.text();
                    showMessage('Error: ' + error, 'error');
                }
            } catch (error) {
                showMessage('Error: ' + error.message, 'error');
            }
        }

        function showMessage(text, type) {
            const msgEl = document.getElementById('add-message');
            msgEl.textContent = text;
            msgEl.className = 'message ' + type;
            msgEl.classList.remove('hidden');
            setTimeout(() => msgEl.classList.add('hidden'), 5000);
        }

        async function discoverVISA() {
            try {
                const response = await fetch('/discover/visa');
                const devices = await response.json();
                displayDiscoveryResults('VISA Devices', devices);
            } catch (error) {
                showMessage('Discovery error: ' + error.message, 'error');
            }
        }

        async function discoverLAN() {
            try {
                const response = await fetch('/discover/lan');
                const devices = await response.json();
                displayDiscoveryResults('Network Devices', devices);
            } catch (error) {
                showMessage('Discovery error: ' + error.message, 'error');
            }
        }

        async function discoverSoftware() {
            try {
                const services = [
                    { name: 'System Monitor', type: 'system', description: 'Monitor CPU, memory, and disk usage' },
                    { name: 'API Poller', type: 'api', description: 'Poll REST APIs for data' },
                    { name: 'Database Reader', type: 'database', description: 'Read data from databases' },
                    { name: 'Log Monitor', type: 'log', description: 'Monitor log files for errors' },
                    { name: 'GitHub Monitor', type: 'github', description: 'Monitor GitHub repositories' },
                    { name: 'Slack Monitor', type: 'slack', description: 'Monitor Slack workspace' },
                    { name: 'AWS Monitor', type: 'aws', description: 'Monitor AWS resources' },
                    { name: 'Docker Monitor', type: 'docker', description: 'Monitor Docker containers' },
                    { name: 'Website Monitor', type: 'website', description: 'Monitor website availability' }
                ];
                displayDiscoveryResults('Software Services', services);
            } catch (error) {
                showMessage('Discovery error: ' + error.message, 'error');
            }
        }

        function displayDiscoveryResults(title, items) {
            const resultsEl = document.getElementById('discovery-results');
            const listEl = document.getElementById('discovery-list');
            
            listEl.innerHTML = '<h3>' + title + '</h3>';
            
            if (items.length === 0) {
                listEl.innerHTML += '<p>No devices found.</p>';
            } else {
                items.forEach(item => {
                    const div = document.createElement('div');
                    div.className = 'device-card';
                    div.innerHTML = 
                      '<h3>' + (item.name || item.idn || item) + '</h3>' +
                      '<p>' + (item.description || item.resource || '') + '</p>' +
                      '<button class="button" onclick="addDiscoveredDevice(\'' + 
                      (item.resource || item.type || item) + '\', \'' + 
                      (item.type || 'tcp') + '\')">Add Device</button>';
                    listEl.appendChild(div);
                });
            }
            
            resultsEl.classList.remove('hidden');
        }

        function addDiscoveredDevice(resource, type) {
            document.getElementById('device-name').value = resource.split('::')[0] || 'discovered_device';
            document.getElementById('connection-type').value = type;
            updateConnectionForm();
            
            if (type === 'tcp' && resource.includes('::')) {
                const parts = resource.split('::');
                document.getElementById('device-ip').value = parts[1] || '';
                document.getElementById('device-port').value = parts[2] || '5025';
            } else if (type !== 'demo' && type !== 'system') {
                document.getElementById('device-resource').value = resource;
            }
        }

        function addNetworkDevice(ip, port) {
            document.getElementById('device-name').value = 'device_' + ip.replace(/\./g, '_');
            document.getElementById('connection-type').value = 'tcp';
            updateConnectionForm();
            document.getElementById('device-ip').value = ip;
            document.getElementById('device-port').value = port;
        }

        function addSoftwareService(type, name) {
            document.getElementById('device-name').value = name.toLowerCase().replace(/\s+/g, '_');
            document.getElementById('connection-type').value = type;
            updateConnectionForm();
        }

        async function refreshDevices() {
            try {
                const response = await fetch('/devices/running');
                const devices = await response.json();
                displayDevices(devices);
            } catch (error) {
                console.error('Error refreshing devices:', error);
            }
        }

        function displayDevices(devices) {
            const listEl = document.getElementById('devices-list');
            listEl.innerHTML = '';
            
            if (Object.keys(devices).length === 0) {
                listEl.innerHTML = '<p>No devices currently running.</p>';
                return;
            }
            
            Object.entries(devices).forEach(([name, info]) => {
                const div = document.createElement('div');
                div.className = 'device-card';
                div.innerHTML = 
                  '<h3>' + name + '</h3>' +
                  '<p><strong>Driver:</strong> ' + (info.driver || 'Unknown') + '</p>' +
                  '<p><strong>Resource:</strong> ' + (info.resource || 'N/A') + '</p>' +
                  '<p><strong>Status:</strong> <span class="status running">Running</span></p>' +
                  '<button class="button danger" onclick="stopDevice(\'' + name + '\')">Stop</button>';
                listEl.appendChild(div);
            });
        }

        async function stopDevice(name) {
            if (!confirm('Are you sure you want to stop ' + name + '?')) {
                return;
            }
            
            try {
                const response = await fetch('/devices/' + name + '/stop', { method: 'POST' });
                if (response.ok) {
                    showMessage('Device stopped successfully', 'success');
                    refreshDevices();
                } else {
                    showMessage('Error stopping device', 'error');
                }
            } catch (error) {
                showMessage('Error: ' + error.message, 'error');
            }
        }

        // Initialize the page
        console.log('Initializing devices page...');
        updateConnectionForm();
        refreshDevices();
    </script>
</body>
</html>
""")
