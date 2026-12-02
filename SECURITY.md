# Security policy

## Supported production surfaces

- The Babylon.js game served from GitHub Pages.
- The downloadable offline game package produced by the Pages build.
- The local browser runtime, save data, and user-selected media inputs.

## Reporting a vulnerability

Do not publish exploit details in a public issue. Report suspected vulnerabilities privately through GitHub Security Advisories if enabled, or by private contact with the repository owner.

Include:
- affected URL, file, or commit SHA;
- browser/runtime and reproduction steps;
- impact and prerequisites;
- whether the issue affects hosted gameplay, offline packaging, save data, or build/deployment automation.

## Project-specific security requirements

- Never commit credentials, tokens, signing keys, or private user data.
- Do not expose build secrets in client-side JavaScript, HTML, source maps, or Pages artifacts.
- Validate imported asset paths and reject traversal outside approved asset roots.
- Treat uploaded/imported assets as untrusted until format, size, provenance, and license checks pass.
- Keep user-selected local audio and files local; do not silently upload them.
- Keep save data local unless a separately reviewed synchronization feature is introduced.
- Do not add remote runtime dependencies to the offline game package.
- Do not describe fictional game geography as a real-world navigation or surveying product.

## Scope

Security reports should identify a reproducible impact in this repository or its published game. Purely theoretical upstream dependency concerns without an exploitable path in the game may be tracked separately.
