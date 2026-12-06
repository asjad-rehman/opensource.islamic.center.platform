# Dependency and lint maintenance

Base revision: `82a4df7d`.

## Applicability review

- The baseline Next.js advisory set includes App Router, rendering/cache, image optimization, server-action, development-server and host-specific findings. The application uses App Router, static generation/ISR and a configured image surface, so the family cannot be dismissed as development-only. Deployment-side reachability was not established. The checked-in build uses webpack and the config does not set a single-locale i18n entry, so the checked-in path does not meet the prerequisites of [GHSA-6gpp-xcg3-4w24](https://github.com/advisories/GHSA-6gpp-xcg3-4w24).
- Server Actions, Edge runtime, Windows hosting and custom-server findings are conditional on those features or deployment conditions. Source inspection did not identify Server Action or Edge markers. Managed hosting behavior was outside local testing.
- The production lockfile also contained affected image and CSS tooling and other transitive packages. Their inclusion establishes dependency exposure, while reachability depends on input paths and deployment behavior. Development dependencies were updated within compatible ranges as well.

## Validation

- Clean lockfile installation with `npm ci --ignore-scripts --no-audit --no-fund`.
- `npm run lint -- --max-warnings 0` passed.
- `npm run build` passed, including Next.js TypeScript checking and 19 static page generation steps.
- `npm audit` returned zero advisories for the full updated dependency graph.
- The build used no remote storage credentials. Production deployment, production transactions and live dependencies were outside this validation.
