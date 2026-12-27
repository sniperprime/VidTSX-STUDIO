import { describe, expect, it } from 'vitest';
import type { Configuration } from 'webpack';
import { makeWebpackOverride } from '../services/bundle-webpack-override';
import { webpackResolveRoots } from './webpack-roots';

const APP_PATH = '/Apps/Studio.app/Contents/Resources/app.asar';
const base = (): Configuration => ({ resolve: { roots: ['/Apps/Studio.app/Contents/Resources'] } });

describe('webpackResolveRoots', () => {
  it('turns the root lookup off on darwin', () => {
    expect(webpackResolveRoots('darwin')).toEqual([]);
  });

  it('keeps the webpack default on win32 and other platforms', () => {
    expect(webpackResolveRoots('win32')).toBeUndefined();
    expect(webpackResolveRoots('linux')).toBeUndefined();
  });
});

describe('makeWebpackOverride roots', () => {
  it('empties the roots of a render bundle on darwin', () => {
    const config = makeWebpackOverride({ appPath: APP_PATH, platform: 'darwin' })(base());
    expect(config.resolve?.roots).toEqual([]);
  });

  it('empties the roots of a confined bundle on darwin too', () => {
    const confine = { files: [], packageRoots: [APP_PATH] };
    const config = makeWebpackOverride({ appPath: APP_PATH, confine, platform: 'darwin' })(base());
    expect(config.resolve?.roots).toEqual([]);
  });

  it('leaves the roots alone on win32', () => {
    const config = makeWebpackOverride({ appPath: APP_PATH, platform: 'win32' })(base());
    expect(config.resolve?.roots).toEqual(['/Apps/Studio.app/Contents/Resources']);
  });
});
