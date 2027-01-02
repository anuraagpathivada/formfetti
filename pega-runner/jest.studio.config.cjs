// Tests for the studio runner additions (src/studio). Run: npx jest -c jest.studio.config.cjs
const base = require('./jest.dx.config.cjs');
// A font file import (src/studio/studio-fonts.ts) is an address once webpack emits it: a fixed one here.
// One React also for the studio's own runtime files (../src/runtime), which would find the studio's copy.
module.exports = { ...base, roots: ['<rootDir>/src/studio'], testMatch: ['**/*.test.tsx'], setupFiles: ['<rootDir>/tests/studioSetup.js'], moduleNameMapper: { ...base.moduleNameMapper, '^react$': require.resolve('react'), '^react/jsx-runtime$': require.resolve('react/jsx-runtime'), '\\.woff2$': '<rootDir>/tests/fontStub.js' } };
