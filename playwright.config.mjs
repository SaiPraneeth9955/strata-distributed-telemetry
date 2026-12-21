import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'tests/browser',workers:1,timeout:45000,reporter:'list',
  use:{baseURL:process.env.STRATA_URL??'http://127.0.0.1:8080',viewport:{width:1440,height:1000},screenshot:'only-on-failure',
    trace:'retain-on-failure',launchOptions:{args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}}
});
