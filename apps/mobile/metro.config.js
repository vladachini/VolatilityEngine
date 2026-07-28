// Learn more: https://docs.expo.dev/guides/monorepo/
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Metro must watch the whole workspace, or edits to @volatility/core and
// @volatility/theme won't trigger a reload.
config.watchFolders = [workspaceRoot];

// Resolve from both the app and the workspace root. Hierarchical lookup stays
// ENABLED on purpose: with the hoisted node-linker (see the root .npmrc) Metro
// needs to walk up to the workspace root for Expo's transitive dependencies, and
// disabling it breaks that walk.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

module.exports = config;
