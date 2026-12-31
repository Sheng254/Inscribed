import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  // Without a graphics chip, as on GitHub, 3D is drawn by the processor: one test at a time, and patiently.
  timeout: process.env.SOFTWARE_GL ? 120_000 : 40_000,
  expect: { timeout: process.env.SOFTWARE_GL ? 20_000 : 5_000 },
  workers: process.env.SOFTWARE_GL ? 1 : 2,
  // Map tiles come from outside services; on GitHub one slow answer shouldn't hold up a release.
  retries: process.env.CI ? 2 : 0,
  fullyParallel: true,
  // On GitHub, a failing test is named on the run's page.
  reporter: process.env.CI ? [['github'], ['line']] : 'line',
  use: {
    baseURL: `http://localhost:${process.env.PORT ?? 5199}/inscribed/`,
    channel: 'chrome',
    reducedMotion: 'reduce',
    launchOptions: {
      args: process.env.SOFTWARE_GL
        ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
        : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
    },
  } as any,
  webServer: {
    command: 'node tests/serve.mjs',
    url: `http://localhost:${process.env.PORT ?? 5199}/inscribed/`,
    reuseExistingServer: true,
  },
});
