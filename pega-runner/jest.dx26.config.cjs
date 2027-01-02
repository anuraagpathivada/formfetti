// verify:dx for Pega 26.1: the generated components' demo tests against React 19 / Cosmos 9 from ./sdk26.
const base = require('./jest.dx.config.cjs');
const { moduleNameMapper } = require('./jest.studio26.config.cjs');
module.exports = { ...base, moduleNameMapper, setupFiles: ['<rootDir>/tests/studioSetup.js'] };
