# Publishing @opencollective/token-factory

This document explains how to publish and update the `@opencollective/token-factory` npm package.

## Prerequisites

1. **NPM Account**: You need an npm account with publish access to the `@opencollective` organization
2. **Authentication**: Log in to npm on your local machine
   ```bash
   npm login
   ```
3. **Node.js**: Ensure you have Node.js 18+ installed

## First-Time Setup

If this is your first time publishing the package:

1. **Request access** to the `@opencollective` organization on npm
2. **Verify organization membership**:
   ```bash
   npm org ls opencollective
   ```

## Publishing Workflow

### 1. Prepare the Release

Before publishing, ensure all changes are committed and the code is ready:

```bash
# Make sure you're on the main branch
git checkout main
git pull origin main

# Install dependencies
npm install

# Build the package
npm run build

# Verify the build output
ls -la dist/
```

### 2. Update the Version

Follow [Semantic Versioning](https://semver.org/):
- **Patch** (0.1.0 → 0.1.1): Bug fixes, minor changes
- **Minor** (0.1.0 → 0.2.0): New features, backwards compatible
- **Major** (0.1.0 → 1.0.0): Breaking changes

```bash
# For a patch release
npm version patch

# For a minor release
npm version minor

# For a major release
npm version major

# Or manually set version
npm version 1.2.3
```

This command will:
- Update the version in `package.json`
- Create a git commit with the version change
- Create a git tag (e.g., `v1.2.3`)

### 3. Publish to NPM

```bash
# Dry run first (see what will be published)
npm publish --dry-run --access public

# If everything looks good, publish
npm publish --access public
```

The `--access public` flag is required for scoped packages (@opencollective/*) if they should be publicly available.

### 4. Push Changes to Git

```bash
# Push the version commit and tag
git push origin main --follow-tags
```

## Quick Update Process

For regular updates, use this streamlined workflow:

```bash
# 1. Ensure clean working directory
git status

# 2. Build and test
npm run build

# 3. Update version (choose one)
npm version patch  # or minor, or major

# 4. Publish
npm publish --access public

# 5. Push to git
git push origin main --follow-tags
```

## Verify Publication

After publishing, verify the package is available:

```bash
# View package info
npm info @opencollective/token-factory

# Install in a test project
mkdir test-install && cd test-install
npm init -y
npm install @opencollective/token-factory
```

## Troubleshooting

### "You do not have permission to publish"

Make sure you're logged in and have access to the @opencollective organization:
```bash
npm whoami
npm org ls opencollective
```

### "Version already exists"

You're trying to publish a version that already exists. Update the version number:
```bash
npm version patch
```

### Build Errors

If TypeScript compilation fails:
1. Check `tsconfig.json` configuration
2. Ensure all dependencies are installed
3. Fix any type errors in the source code

### Files Missing from Package

Check `.npmignore` to ensure you're not excluding necessary files. You can see what will be included:
```bash
npm publish --dry-run
```

## Beta/Alpha Releases

For pre-releases, use version tags:

```bash
# Create a beta version
npm version 1.0.0-beta.1

# Publish with a dist-tag
npm publish --tag beta --access public

# Users can install with:
# npm install @opencollective/token-factory@beta
```

## Unpublishing (Use with Caution)

You can unpublish within 72 hours of publication:

```bash
# Unpublish a specific version
npm unpublish @opencollective/token-factory@1.2.3

# Deprecate instead (recommended)
npm deprecate @opencollective/token-factory@1.2.3 "Please upgrade to 1.2.4"
```

## Automated Publishing with GitHub Actions

Consider setting up automated publishing with GitHub Actions for a more robust workflow. Create `.github/workflows/publish.yml`:

```yaml
name: Publish to NPM

on:
  release:
    types: [created]

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
          registry-url: 'https://registry.npmjs.org'
      - run: npm ci
      - run: npm run build
      - run: npm publish --access public
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

## Release Checklist

- [ ] All tests pass
- [ ] Code is built successfully (`npm run build`)
- [ ] Version is updated appropriately
- [ ] CHANGELOG is updated (if you maintain one)
- [ ] Package is published (`npm publish`)
- [ ] Git tags are pushed
- [ ] GitHub release is created (optional)
- [ ] Package is verified on npmjs.com

## Resources

- [npm Documentation](https://docs.npmjs.com/)
- [Semantic Versioning](https://semver.org/)
- [npm Organizations](https://docs.npmjs.com/organizations)
