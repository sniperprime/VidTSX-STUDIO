import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { trayClickOpensWindow, trayIconFile } from './tray-icon';

const resources = path.resolve(__dirname, '../../../resources');

/** Width, height and colour type from a PNG's IHDR chunk; throws when it is not a PNG. */
function pngHeader(file: string): { width: number; height: number; colorType: number } {
  const data = readFileSync(path.join(resources, file));
  if (data.toString('latin1', 1, 4) !== 'PNG') throw new Error(`${file} is not a PNG`);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data[25] };
}

const RGBA = 6;

describe('trayIconFile', () => {
  it('uses the template image on macOS', () => {
    expect(trayIconFile('darwin')).toBe('icons/trayTemplate.png');
  });

  it('keeps the .ico on Windows and the .png elsewhere', () => {
    expect(trayIconFile('win32')).toBe('icon.ico');
    expect(trayIconFile('linux')).toBe('icon.png');
  });

  it('ships the macOS template at 16px and 32px with alpha', () => {
    expect(pngHeader(trayIconFile('darwin'))).toEqual({ width: 16, height: 16, colorType: RGBA });
    expect(pngHeader('icons/trayTemplate@2x.png')).toEqual({ width: 32, height: 32, colorType: RGBA });
  });

  it('fails loudly when a template file is missing', () => {
    expect(() => pngHeader('icons/missing.png')).toThrow();
  });
});

describe('trayClickOpensWindow', () => {
  it('leaves a macOS click to the menu', () => {
    expect(trayClickOpensWindow('darwin')).toBe(false);
  });

  it('opens the window on a Windows click', () => {
    expect(trayClickOpensWindow('win32')).toBe(true);
  });
});
