# TrackToken starter overlay

This archive is an overlay, not a standalone Next.js application. It intentionally contains no package.json, package-lock.json, .git, dependencies, credentials or deployed application. The copied planning documents remain drafts, and pricing / benchmark gaps must be resolved before enabling the relevant recommendations.

1. Create a new project using `npx create-next-app@latest tracktoken --typescript --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*"`.
2. From that project root, install `npm install zod zustand decimal.js lucide-react` and `npm install -D vitest @playwright/test`.
3. Run `npx shadcn@latest init` (neutral base if prompted).
4. Extract all contents of this archive into the project root (including hidden files).
5. Run `npm pkg set 'scripts.type-check=tsc --noEmit' 'scripts.test=vitest run' 'scripts.test:watch=vitest' 'scripts.lint=eslint .'`.
6. Add `!.env.example` to the END of `.gitignore`. Keep real env files ignored. No credentials are needed yet.
7. Run `npm run lint`, `npm run type-check`, `npm test`, `npm run build`. Fix failures rather than bypassing them. Run `npm run dev` to view the app.
8. Fill the build log with your actual work. Inspect `git status` and commit only after reviewing files and ensuring credentials are excluded.

SQL migration is a draft, not executed; do not run against a production database. Reconcile migration ownership with Drizzle when implementing database access. Proposed CI is unrun. The archive does not implement MVP features. The landing page remains the generated Next.js page until you build it.

Remaining mandatory docs to write from actual work: README.md (replace scaffold), RETRO.md, PROMPTS.md, GTM.md, UNIT_ECONOMICS.md, CUSTOMER_CONVERSATIONS.md, METRICS.md. Complete all required content and verify filenames before submission.
