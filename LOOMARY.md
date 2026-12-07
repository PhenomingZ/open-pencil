# Loomary Design editor

`loomary-design-test` builds the fork's `develop` branch from the repository root. In Vercel, use `develop` as the Production Branch and keep Preview Deployments disabled for this project.

The fork is based on OpenPencil v0.18.0. Loomary's embedded workspace lives in `src` and activates when the editor is framed by a host with an `embedder` origin. The host opens and saves each project's design file. The deployed editor allows framing by `https://app.test.loomary.net`.

Run `sh vercel-build.sh` to build the same `dist` output locally. When updating OpenPencil, update the HTML engine release and SHA-256 in the build script alongside the source release. Verify that the host can open a saved design, refresh it in place, and save a new edit.
