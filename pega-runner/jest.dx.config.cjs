// Runs the demo.test.tsx files of Studio-generated DX components (see scripts/verify-dx.ts in the studio).
// Babel instead of ts-jest: generated tests are checked for behaviour; the DXCB bundle type-checks the sources.
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src/components/custom-constellation'],
  testMatch: ['**/StudioVerify_*/demo.test.tsx'],
  transform: {
    '^.+\\.(t|j)sx?$': ['babel-jest', { presets: [['@babel/preset-env', { targets: { node: 'current' } }], ['@babel/preset-react', { runtime: 'automatic' }], '@babel/preset-typescript'] }]
  },
  // cosmos-react-core depends on the ESM-only "shortcuts" package.
  transformIgnorePatterns: ['/node_modules/(?!(@pega|shortcuts)/)'],
  moduleNameMapper: {
    // Pega's SDK components import their .css (AssignmentCard → ActionButtonsForFileUtil); Jest cannot parse it.
    '\\.css$': '<rootDir>/tests/styleStub.js',
    '^shortcuts$': '<rootDir>/node_modules/shortcuts/dist/index.js',
    '^shortcuts/(.*)$': '<rootDir>/node_modules/shortcuts/dist/$1.js'
  },
  // jsdom gaps Cosmos relies on (matchMedia: cosmos-react-work loads Pega's rich text editor at import).
  setupFiles: ['<rootDir>/tests/studioSetup.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setUpTests.js'],
  // The first render of a big Cosmos form can take over 5 s while all suites run in parallel (seen on 26.1 with
  // 11 suites: Form/DataForm timed out, then passed alone). Only slows a real failure, never hides one.
  testTimeout: 30000
};
