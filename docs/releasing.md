# Releasing

Nothing is published automatically. A release to PyPI happens only when a maintainer decides to, by hand.

## Check the package

```bash
pip install build twine
python -m build                 # writes dist/labframe-<version>.tar.gz and .whl
twine check dist/*
pip install dist/labframe-*.whl && labframe demo --store /tmp/check --quiet
```

The name `labframe` was unclaimed on PyPI as of 2026-12-15.

## Release

1. Set the version in `pyproject.toml` and `labframe/__init__.py`, and date the `CHANGELOG.md` entry.
2. Before uploading, change the README's image links to absolute `https://raw.githubusercontent.com/zackdonovan/lab-os/main/...` URLs. PyPI can't show relative images.
3. Merge to `main`, tag `vX.Y.Z`, and create the GitHub release from the changelog entry.
4. Optionally, upload with `twine upload dist/*` using a PyPI API token, or set up PyPI trusted publishing for this repository.
