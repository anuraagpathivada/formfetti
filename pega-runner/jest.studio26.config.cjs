// The same runner tests (src/studio) against the Pega 26.1 packages in ./sdk26 (React 19, Cosmos 9, react-sdk 26.1).
// Run: npx jest -c jest.studio26.config.cjs  (npm run test:runner runs both).
const base = require('./jest.studio.config.cjs');
const sdk26 = '<rootDir>/sdk26/node_modules';
module.exports = {
  ...base,
  moduleNameMapper: {
    // Pega's SDK components import their .css (AssignmentCard → ActionButtonsForFileUtil); Jest cannot parse it.
    '\\.css$': '<rootDir>/tests/styleStub.js',
    '\\.woff2$': '<rootDir>/tests/fontStub.js',
    '^shortcuts$': `${sdk26}/shortcuts/dist/index.js`,
    '^shortcuts/(.*)$': `${sdk26}/shortcuts/dist/$1.js`,
    '^(react|react-dom)$': `${sdk26}/$1`,
    '^(react|react-dom)/(.*)$': `${sdk26}/$1/$2`,
    '^@pega/(.*)$': `${sdk26}/@pega/$1`,
    // React 19 needs @testing-library/react 16; jest-dom (any React) stays the shared one.
    '^@testing-library/(react|dom)$': `${sdk26}/@testing-library/$1`
  }
};
