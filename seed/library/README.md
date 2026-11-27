# Private arrangements

The GitHub repository contains application code, not licensed sheet music or
recordings. Restore prepared arrangement folders here before building or running
the app. Each folder contains `song.json` and its referenced `assets/` files; its
name must match the arrangement ID. `../catalog.json` chooses the default edition.

The existing Windows installation already has these folders. The deployment
helper transfers them directly over SSH without committing them to GitHub.
A fresh clone needs a private copy from the owner or a new preparation using
`scripts/prepare_musescore_edition.py`. Tests that use the current arrangement also
need those files. `examples/arrangement-template` documents the manifest structure.
