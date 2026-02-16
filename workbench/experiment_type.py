"""
Experiment Type definitions and management
"""
import json
from pathlib import Path
from typing import Dict, Any, Optional, List
from datetime import datetime


class ExperimentType:
    """Represents an experiment type definition"""
    
    def __init__(
        self,
        name: str,
        description: str = "",
        default_params: Optional[Dict[str, Any]] = None,
        param_schema: Optional[Dict[str, Any]] = None,  # JSON schema for params
        notes: str = "",
        created_at: Optional[float] = None,
        updated_at: Optional[float] = None,
    ):
        self.name = name
        self.description = description
        self.default_params = default_params or {}
        self.param_schema = param_schema or {}
        self.notes = notes
        self.created_at = created_at or datetime.now().timestamp()
        self.updated_at = updated_at or datetime.now().timestamp()
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary"""
        return {
            "name": self.name,
            "description": self.description,
            "default_params": self.default_params,
            "param_schema": self.param_schema,
            "notes": self.notes,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "ExperimentType":
        """Create from dictionary"""
        return cls(
            name=data["name"],
            description=data.get("description", ""),
            default_params=data.get("default_params", {}),
            param_schema=data.get("param_schema", {}),
            notes=data.get("notes", ""),
            created_at=data.get("created_at"),
            updated_at=data.get("updated_at"),
        )
    
    def save(self, base_path: Path) -> Path:
        """Save experiment type definition to file"""
        exp_dir = base_path / self.name
        exp_dir.mkdir(parents=True, exist_ok=True)
        
        metadata_path = exp_dir / "experiment_type.json"
        with open(metadata_path, "w") as f:
            json.dump(self.to_dict(), f, indent=2)
        
        return metadata_path
    
    @classmethod
    def load(cls, base_path: Path, name: str) -> Optional["ExperimentType"]:
        """Load experiment type definition from file"""
        metadata_path = base_path / name / "experiment_type.json"
        if not metadata_path.exists():
            return None
        
        with open(metadata_path, "r") as f:
            data = json.load(f)
        
        return cls.from_dict(data)


class ExperimentTypeManager:
    """Manages experiment type definitions"""
    
    def __init__(self, base_path: Path = None):
        if base_path is None:
            base_path = Path("workbench/experiments")
        self.base_path = Path(base_path)
        self.base_path.mkdir(parents=True, exist_ok=True)
    
    def create_experiment_type(
        self,
        name: str,
        description: str = "",
        default_params: Optional[Dict[str, Any]] = None,
        param_schema: Optional[Dict[str, Any]] = None,
        notes: str = "",
    ) -> ExperimentType:
        """Create a new experiment type"""
        exp_type = ExperimentType(
            name=name,
            description=description,
            default_params=default_params or {},
            param_schema=param_schema or {},
            notes=notes,
        )
        exp_type.save(self.base_path)
        return exp_type
    
    def get_experiment_type(self, name: str) -> Optional[ExperimentType]:
        """Get experiment type by name"""
        return ExperimentType.load(self.base_path, name)
    
    def list_experiment_types(self) -> List[ExperimentType]:
        """List all experiment types"""
        types = []
        
        if not self.base_path.exists():
            return types
        
        for exp_dir in self.base_path.iterdir():
            if exp_dir.is_dir():
                exp_type = ExperimentType.load(self.base_path, exp_dir.name)
                if exp_type:
                    types.append(exp_type)
                else:
                    # Auto-create from directory if no metadata exists
                    exp_type = ExperimentType(
                        name=exp_dir.name,
                        description=f"Auto-created experiment type: {exp_dir.name}",
                    )
                    types.append(exp_type)
        
        return sorted(types, key=lambda x: x.name)
    
    def update_experiment_type(
        self,
        name: str,
        description: Optional[str] = None,
        default_params: Optional[Dict[str, Any]] = None,
        param_schema: Optional[Dict[str, Any]] = None,
        notes: Optional[str] = None,
    ) -> Optional[ExperimentType]:
        """Update an existing experiment type"""
        exp_type = self.get_experiment_type(name)
        if not exp_type:
            return None
        
        if description is not None:
            exp_type.description = description
        if default_params is not None:
            exp_type.default_params = default_params
        if param_schema is not None:
            exp_type.param_schema = param_schema
        if notes is not None:
            exp_type.notes = notes
        
        exp_type.updated_at = datetime.now().timestamp()
        exp_type.save(self.base_path)
        return exp_type
    
    def delete_experiment_type(self, name: str) -> bool:
        """Delete an experiment type (only if no runs exist)"""
        from .models import RunManager
        run_manager = RunManager(self.base_path)
        runs = run_manager.list_runs(experiment_type=name)
        
        if len(runs) > 0:
            return False  # Can't delete if runs exist
        
        exp_dir = self.base_path / name
        if exp_dir.exists():
            # Only delete metadata, keep directory structure
            metadata_path = exp_dir / "experiment_type.json"
            if metadata_path.exists():
                metadata_path.unlink()
        
        return True

