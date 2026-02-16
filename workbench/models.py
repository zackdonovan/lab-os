"""
Run data model for experiment tracking
"""
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Any
import shutil


class Run:
    """Represents a single experiment run"""
    
    def __init__(
        self,
        run_id: Optional[str] = None,
        timestamp: Optional[float] = None,
        experiment_type: str = "default",
        raw_data_paths: Optional[List[str]] = None,
        derived_data_paths: Optional[List[str]] = None,
        params: Optional[Dict[str, Any]] = None,
        notes: str = "",
        tags: Optional[List[str]] = None,
        schema_version: str = "1.0",
        analysis_version: Optional[str] = None,
        parent_run_id: Optional[str] = None,
        comparison_group_id: Optional[str] = None,
        results: Optional[Dict[str, Any]] = None,
    ):
        self.run_id = run_id or str(uuid.uuid4())
        self.timestamp = timestamp or datetime.now().timestamp()
        self.experiment_type = experiment_type
        self.raw_data_paths = raw_data_paths or []
        self.derived_data_paths = derived_data_paths or []
        self.params = params or {}
        self.notes = notes
        self.tags = tags or []
        self.schema_version = schema_version
        self.analysis_version = analysis_version
        self.parent_run_id = parent_run_id
        self.comparison_group_id = comparison_group_id
        self.project_id = None  # Will be added via setter for backward compatibility
        self.results = results or {}
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert Run to dictionary"""
        return {
            "run_id": self.run_id,
            "timestamp": self.timestamp,
            "experiment_type": self.experiment_type,
            "raw_data_paths": self.raw_data_paths,
            "derived_data_paths": self.derived_data_paths,
            "params": self.params,
            "notes": self.notes,
            "tags": self.tags,
            "schema_version": self.schema_version,
            "analysis_version": self.analysis_version,
            "parent_run_id": self.parent_run_id,
            "comparison_group_id": self.comparison_group_id,
            "project_id": getattr(self, 'project_id', None),
            "results": self.results,
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Run":
        """Create Run from dictionary"""
        return cls(**data)
    
    def save(self, base_path: Path) -> Path:
        """Save run metadata to run.json in its directory"""
        run_dir = base_path / self.experiment_type / "runs" / self.run_id
        run_dir.mkdir(parents=True, exist_ok=True)
        
        # Ensure raw/ and derived/ directories exist
        (run_dir / "raw").mkdir(exist_ok=True)
        (run_dir / "derived").mkdir(exist_ok=True)
        
        # Save metadata
        metadata_path = run_dir / "run.json"
        with open(metadata_path, "w") as f:
            json.dump(self.to_dict(), f, indent=2)
        
        return run_dir
    
    @classmethod
    def load(cls, run_path: Path) -> "Run":
        """Load run from directory"""
        metadata_path = run_path / "run.json"
        if not metadata_path.exists():
            raise FileNotFoundError(f"run.json not found in {run_path}")
        
        with open(metadata_path, "r") as f:
            data = json.load(f)
        
        return cls.from_dict(data)
    
    def get_run_dir(self, base_path: Path) -> Path:
        """Get the directory path for this run"""
        return base_path / self.experiment_type / "runs" / self.run_id


class RunManager:
    """Manages experiment runs"""
    
    def __init__(self, base_path: Path = Path("workbench/experiments")):
        self.base_path = Path(base_path)
        self.base_path.mkdir(parents=True, exist_ok=True)
    
    def create_run(
        self,
        experiment_type: str,
        raw_files: List[str],
        params: Dict[str, Any],
        notes: str = "",
        tags: Optional[List[str]] = None,
        parent_run_id: Optional[str] = None,
        project_id: Optional[str] = None,
    ) -> Run:
        """Create a new run and copy raw files"""
        run = Run(
            experiment_type=experiment_type,
            params=params,
            notes=notes,
            tags=tags or [],
            parent_run_id=parent_run_id,
        )
        if project_id:
            run.project_id = project_id
        
        run_dir = run.save(self.base_path)
        raw_dir = run_dir / "raw"
        
        # Copy raw files
        copied_paths = []
        for src_file in raw_files:
            src_path = Path(src_file)
            if not src_path.exists():
                continue
            
            dst_path = raw_dir / src_path.name
            shutil.copy2(src_path, dst_path)
            copied_paths.append(str(dst_path.relative_to(run_dir)))
        
        # Update run with actual copied paths
        run.raw_data_paths = copied_paths
        run.save(self.base_path)
        
        return run
    
    def list_runs(self, experiment_type: Optional[str] = None) -> List[Run]:
        """List all runs, optionally filtered by experiment type"""
        runs = []
        
        if experiment_type:
            experiment_dir = self.base_path / experiment_type / "runs"
            if experiment_dir.exists():
                for run_dir in experiment_dir.iterdir():
                    if run_dir.is_dir():
                        try:
                            runs.append(Run.load(run_dir))
                        except Exception as e:
                            print(f"Error loading run {run_dir}: {e}")
        else:
            # List all experiment types
            for exp_dir in self.base_path.iterdir():
                if exp_dir.is_dir():
                    runs_dir = exp_dir / "runs"
                    if runs_dir.exists():
                        for run_dir in runs_dir.iterdir():
                            if run_dir.is_dir():
                                try:
                                    runs.append(Run.load(run_dir))
                                except Exception as e:
                                    print(f"Error loading run {run_dir}: {e}")
        
        # Sort by timestamp (newest first)
        runs.sort(key=lambda r: r.timestamp, reverse=True)
        return runs
    
    def get_run(self, run_id: str, experiment_type: str) -> Optional[Run]:
        """Get a specific run by ID"""
        run_dir = self.base_path / experiment_type / "runs" / run_id
        if not run_dir.exists():
            return None
        
        try:
            return Run.load(run_dir)
        except Exception as e:
            print(f"Error loading run {run_id}: {e}")
            return None
    
    def update_run(self, run: Run) -> bool:
        """Update an existing run"""
        try:
            run.save(self.base_path)
            return True
        except Exception as e:
            print(f"Error updating run {run.run_id}: {e}")
            return False
    
    def list_runs_by_project(self, project_id: str) -> List[Run]:
        """List all runs in a project"""
        all_runs = self.list_runs()
        return [run for run in all_runs if getattr(run, 'project_id', None) == project_id]


class Project:
    """Represents a project containing multiple experiment runs"""
    
    def __init__(
        self,
        project_id: Optional[str] = None,
        name: str = "",
        description: str = "",
        timestamp: Optional[float] = None,
        tags: Optional[List[str]] = None,
    ):
        self.project_id = project_id or str(uuid.uuid4())
        self.name = name
        self.description = description
        self.timestamp = timestamp or datetime.now().timestamp()
        self.tags = tags or []
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert Project to dictionary"""
        return {
            "project_id": self.project_id,
            "name": self.name,
            "description": self.description,
            "timestamp": self.timestamp,
            "tags": self.tags,
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Project":
        """Create Project from dictionary"""
        return cls(**data)
    
    def save(self, base_path: Path) -> Path:
        """Save project metadata to project.json"""
        projects_dir = base_path / "projects"
        projects_dir.mkdir(parents=True, exist_ok=True)
        
        project_file = projects_dir / f"{self.project_id}.json"
        with open(project_file, "w") as f:
            json.dump(self.to_dict(), f, indent=2)
        
        return project_file
    
    @classmethod
    def load(cls, project_file: Path) -> "Project":
        """Load project from file"""
        with open(project_file, "r") as f:
            data = json.load(f)
        return cls.from_dict(data)


class ProjectManager:
    """Manages projects"""
    
    def __init__(self, base_path: Path = Path("workbench/experiments")):
        self.base_path = Path(base_path)
        self.base_path.mkdir(parents=True, exist_ok=True)
    
    def create_project(
        self,
        name: str,
        description: str = "",
        tags: Optional[List[str]] = None,
    ) -> Project:
        """Create a new project"""
        project = Project(
            name=name,
            description=description,
            tags=tags or [],
        )
        project.save(self.base_path)
        return project
    
    def list_projects(self) -> List[Project]:
        """List all projects"""
        projects = []
        projects_dir = self.base_path / "projects"
        
        if not projects_dir.exists():
            return projects
        
        for project_file in projects_dir.glob("*.json"):
            try:
                projects.append(Project.load(project_file))
            except Exception as e:
                print(f"Error loading project {project_file}: {e}")
        
        # Sort by timestamp (newest first)
        projects.sort(key=lambda p: p.timestamp, reverse=True)
        return projects
    
    def get_project(self, project_id: str) -> Optional[Project]:
        """Get a specific project by ID"""
        project_file = self.base_path / "projects" / f"{project_id}.json"
        if not project_file.exists():
            return None
        
        try:
            return Project.load(project_file)
        except Exception as e:
            print(f"Error loading project {project_id}: {e}")
            return None
    
    def update_project(self, project: Project) -> bool:
        """Update an existing project"""
        try:
            project.save(self.base_path)
            return True
        except Exception as e:
            print(f"Error updating project {project.project_id}: {e}")
            return False
    
    def delete_project(self, project_id: str) -> bool:
        """Delete a project"""
        project_file = self.base_path / "projects" / f"{project_id}.json"
        if not project_file.exists():
            return False
        
        try:
            project_file.unlink()
            return True
        except Exception as e:
            print(f"Error deleting project {project_id}: {e}")
            return False

