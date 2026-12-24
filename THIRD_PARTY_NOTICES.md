# Third-party notices

IZ2 includes the following component adaptations and assets. This index points
to retained notices; the full licence texts govern their respective material.
It is not an exhaustive dependency or source-data licence audit.

## Interface components and assets

| Material                               | Use in IZ2                                           | Retained notice                                                                                                                                                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React Bits                             | Counting numbers (`CountUp`)                         | [MIT + Commons Clause](frontend/licenses/react-bits.txt); [adaptation record](frontend/licenses/text-motion-sources.txt)                                                                                                                                               |
| OGL                                    | Installed, not used since the December 2026 redesign | [Unlicense, OGL 1.0.11](frontend/licenses/ogl.txt)                                                                                                                                                                                                                     |
| Onest, Space Grotesk and IBM Plex Mono | Self-hosted interface fonts                          | SIL Open Font License 1.1 in the [distributed notices](frontend/public/third-party-notices.txt); API font copies retain [Onest](static/fonts/Onest-OFL.txt), [Space Grotesk](static/fonts/Space-Grotesk-OFL.txt) and [IBM Plex](static/fonts/IBM-Plex-OFL.txt) notices |
| Radix UI                               | Dialogs and supporting interface primitives          | MIT texts in the [distributed notices](frontend/public/third-party-notices.txt)                                                                                                                                                                                        |
| Lucide                                 | Interface icons (`lucide-react`)                     | ISC (with MIT for icons derived from Feather) in the [distributed notices](frontend/public/third-party-notices.txt)                                                                                                                                                    |
| React, React Router, Motion and D3     | Interface, navigation, motion and graph rendering    | Package-specific texts in the [distributed notices](frontend/public/third-party-notices.txt)                                                                                                                                                                           |

React Bits includes an additional Commons Clause condition. Its components must
not be described as unrestricted MIT material. The linked adaptation records
identify the upstream sources and local changes. Notices of effects used before the
December 2026 redesign (Particles, Border Glow, Magic UI, Lightswind UI) stay in
`frontend/licenses/` for the earlier versions in the Git history.

Coss UI and UILib informed composition and interaction choices; their source code
was not copied into IZ2. Original interface artwork, the IZ2 mark and Deepo
are separate from the third-party assets listed above.

## API reference and dependency packages

Swagger UI is supplied by `drf-spectacular-sidecar` under Apache License 2.0.
Its `swagger-ui-dist/LICENSE` and `swagger-ui-bundle.js.LICENSE.txt` accompany the
installed and collected static assets. The sidecar package retains its own
licence separately.

The [frontend notice bundle](frontend/public/third-party-notices.txt) also retains
notices for supporting packages. Backend, build and runtime dependencies carry
their own notices in their distributions. This index does not replace those
files or certify every transitive dependency.

## Project code and source data

IZ2's original code and documentation are available under the [MIT licence](LICENSE).
Third-party components and assets retain their respective terms described above;
the project's MIT licence does not replace those terms. The project author's
contact is in the [README](README.md).

Procurement records and other collected source data are separate from software
licensing. Their availability through an integration does not grant redistribution
rights or transfer rights to the underlying sources.
