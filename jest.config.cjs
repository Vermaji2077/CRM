/** @type {import('jest').Config} */
const tsJestEsmTransform = {
  '^.+\\.tsx?$': [
    'ts-jest',
    {
      useESM: true,
      diagnostics: {
        ignoreCodes: [1343, 151002],
      },
      tsconfig: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        jsx: 'react-jsx',
        esModuleInterop: true,
        allowSyntheticDefaultImports: true,
        isolatedModules: true,
        skipLibCheck: true,
        types: ['node', 'jest'],
      },
    },
  ],
};

module.exports = {
  coverageDirectory: 'coverage',
  coverageProvider: 'v8',
  collectCoverageFrom: [
    'src/utils/**/*.{ts,tsx}',
    'src/services/**/*.ts',
    'src/components/**/*.{ts,tsx}',
    'server/utils/**/*.ts',
    'server/validators/**/*.ts',
    'server/routes/**/*.ts',
    'server/middleware/**/*.ts',
  ],
  testTimeout: 20000,
  projects: [
    {
      displayName: 'node',
      testEnvironment: 'node',
      roots: ['<rootDir>/jest'],
      testMatch: [
        '<rootDir>/jest/unit/**/*.test.ts',
        '<rootDir>/jest/modules/**/*.test.ts',
        '<rootDir>/jest/api/**/*.test.ts',
        '<rootDir>/jest/security/**/*.test.ts',
        '<rootDir>/jest/load/**/*.test.ts',
      ],
      extensionsToTreatAsEsm: ['.ts'],
      setupFiles: ['<rootDir>/jest/setup.node.ts'],
      transform: tsJestEsmTransform,
      moduleNameMapper: {
        '^(\\.{1,2}/.*)\\.js$': '$1',
      },
    },
    {
      displayName: 'jsdom',
      testEnvironment: 'jsdom',
      roots: ['<rootDir>/jest'],
      testMatch: ['<rootDir>/jest/components/**/*.test.tsx'],
      extensionsToTreatAsEsm: ['.ts', '.tsx'],
      setupFiles: ['<rootDir>/jest/setup.node.ts'],
      setupFilesAfterEnv: ['<rootDir>/jest/setup.dom.ts'],
      transform: tsJestEsmTransform,
      moduleNameMapper: {
        '^(\\.{1,2}/.*)\\.js$': '$1',
        '\\.(css|less|scss|sass)$': '<rootDir>/jest/mocks/styleMock.cjs',
      },
    },
  ],
};
