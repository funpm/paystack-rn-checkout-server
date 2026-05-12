const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const libraryRoot = path.resolve(projectRoot, '..');
const librarySrc = path.join(libraryRoot, 'src');

const config = getDefaultConfig(projectRoot);

// Watch only the library src/ — not the whole root (avoids root node_modules conflicts)
config.watchFolders = [librarySrc];

// Resolve 'paystack-rn-checkout' to the local src/
config.resolver.extraNodeModules = {
  'paystack-rn-checkout': librarySrc,
};

// All module resolution comes from the example's node_modules only
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
];

// Belt-and-suspenders: block root node_modules from ever being resolved
const rootNodeModules = path.join(libraryRoot, 'node_modules');
config.resolver.blockList = new RegExp(
  `^${rootNodeModules.replace(/[/\\]/g, '[/\\\\]')}.*`
);

module.exports = config;
