# .NET Job Match Board

An interactive shortlist for senior engineering roles. Add and review roles, score requirements against an experience profile, filter by UK remote, Midlands or hybrid, and sort by application priority or experience match. Stage changes record your decisions locally.

## Run locally

Use Node.js 22 or later.

```sh
nvm use
npm ci
npm run dev
```

`npm run build` type-checks the source and writes the static site to `dist/`. Run `npm run preview` to serve that build locally. Hosting requires no API, database, secrets or ChatGPT subscription.

## Set up your board

Use **Add a role** or **Import job board data**. A private board data file can supply roles and the experience profile in one step. After import, choose **Match profile** to review the experience evidence. For any role, you can set or override a requirement's match level in **Review role**. Changing a role to **Ready to apply** moves it ahead of vacancies to verify.

Roles, notes and profiles are stored in this browser for the current site address. Different site addresses, devices and browsers have their own data. Export a JSON backup to move your board or preserve a copy before clearing site data. Import preserves conflicting local edits. The importer also accepts existing roles exported as a JSON object with a `roles` array.

The repository contains the application code. Keep personal import files, CVs and backups outside Git.

## Deploy privately on AWS Amplify Hosting

1. Create an Amplify Hosting app, select GitHub, authorise the Amplify GitHub App for this repository, and select the branch to deploy.
2. Use the checked-in `amplify.yml`. It installs the locked dependencies, runs the type check and build, and publishes `dist/`.
3. Enable **Password protect my site** in advanced deployment settings if offered. In an existing Amplify app, choose **Hosting → Access control → Manage access**, then **Restricted-password required** for each branch you want to protect.
4. Verify the Amplify URL prompts for credentials in an unauthenticated browser and loads after signing in.

Amplify access control applies to the hosted site. Personal data imported into the board stays in the browser and is outside the deployment.

- [Connect GitHub to Amplify](https://docs.aws.amazon.com/amplify/latest/userguide/setting-up-GitHub-access.html)
- [Amplify build settings](https://docs.aws.amazon.com/amplify/latest/userguide/build-settings.html)
- [Amplify branch access control](https://docs.aws.amazon.com/amplify/latest/userguide/access-control.html)

## Source layout

- `src/board.tsx` and `src/role-editor.tsx` render the shortlist and review form.
- `src/match.ts` implements experience matching, filters and ranking.
- `src/role-store.ts` validates records and handles browser storage and backups.
