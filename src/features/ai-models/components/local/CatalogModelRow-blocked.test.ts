// A model whose engine cannot be had on this computer is not offered for
// download. Vitest runs in Node with no DOM, so the row renders to static markup.
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CatalogRowData } from '../../types';
import { CatalogModelRow } from './CatalogModelRow';

const row: CatalogRowData = { id: 'm', name: 'Model', family: 'moss', sizeLabel: '3.3 GB', hasDownload: true };
const noop = vi.fn();

function download(downloadBlocked?: boolean): string {
  const html = renderToStaticMarkup(
    createElement(CatalogModelRow, { row, downloadBlocked, onDownload: noop, onPause: noop, onResume: noop, onCancel: noop }),
  );
  return /<button[^>]*>Download<\/button>/.exec(html)![0];
}

describe('CatalogModelRow without its engine', () => {
  it('offers the download as before', () => {
    expect(download()).not.toContain('disabled=""');
  });

  it('switches the download off', () => {
    expect(download(true)).toContain('disabled=""');
  });
});
