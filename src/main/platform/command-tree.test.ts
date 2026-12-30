import { describe, expect, it } from 'vitest';
import { endCommandTree, type CommandTreeDeps } from './command-tree';

// 100 is the program; 102 opened its own group; 103 is below it; 200 is a stranger.
const PS = ['  100     1 node', '  101   100 esbuild', '  102   100 chrome', '  103   102 chrome', '  200     1 other'].join('\n');

function deps(list: () => string): CommandTreeDeps & { sent: string[] } {
  const sent: string[] = [];
  return { sent, list, signal: (pid, signal) => void sent.push(`${signal} ${pid}`) };
}

describe('endCommandTree', () => {
  it('stops the group, then ends it and everything below the program', () => {
    const d = deps(() => PS);
    endCommandTree(100, d);
    expect(d.sent).toEqual(['SIGSTOP -100', 'SIGKILL -100', 'SIGKILL 101', 'SIGKILL 102', 'SIGKILL 103']);
  });

  it('still ends the group when the processes cannot be listed', () => {
    const d = deps(() => {
      throw new Error('ps failed');
    });
    endCommandTree(100, d);
    expect(d.sent).toEqual(['SIGSTOP -100', 'SIGKILL -100']);
  });

  it('carries on past a process that is already gone', () => {
    const d = deps(() => PS);
    const signal = d.signal;
    d.signal = (pid, sig) => {
      signal(pid, sig);
      if (pid === 101) throw new Error('ESRCH');
    };
    endCommandTree(100, d);
    expect(d.sent).toContain('SIGKILL 103');
  });
});
