import { describe, expect, it } from 'vitest';
import { bundledClaudeSegments } from './claude-bundled-path';

describe('bundledClaudeSegments', () => {
  it('win32 x64: claude.exe of the Windows package', () => {
    expect(bundledClaudeSegments('win32', 'x64')).toEqual([
      'node_modules', '@anthropic-ai', 'claude-agent-sdk-win32-x64', 'claude.exe',
    ]);
  });

  it('darwin arm64: claude of the Mac package', () => {
    expect(bundledClaudeSegments('darwin', 'arm64')).toEqual([
      'node_modules', '@anthropic-ai', 'claude-agent-sdk-darwin-arm64', 'claude',
    ]);
  });

  it('null for targets the app is not built for', () => {
    expect(bundledClaudeSegments('darwin', 'x64')).toBeNull();
    expect(bundledClaudeSegments('win32', 'arm64')).toBeNull();
    expect(bundledClaudeSegments('linux', 'x64')).toBeNull();
  });
});
