const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Only watch mobile + shared core + root node_modules (avoid scanning other workspace symlinks on Windows).
config.watchFolders = [
  path.resolve(workspaceRoot, 'packages/core'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.blockList = [
  /[/\\]apps[/\\]web[/\\]/,
  /[/\\]apps[/\\]signaling[/\\]/,
  /[/\\]node_modules[/\\]@localdrop[/\\]web[/\\]/,
];

module.exports = config;
