import { describe, expect, it } from 'vitest';

import { macErrorMessage, macKeystrokeScript, windowsKeyCodes } from '../src/keys';
import { normalizePairingCode, socketUrl, threadLink } from '../src/t3/local';
import { describeCause } from '../src/t3/rpc';

describe('describeCause', () => {
  it('reads a typed failure', () => {
    const cause = [
      {
        _tag: 'Fail',
        error: { _tag: 'EnvironmentAuthorizationError', message: 'missing scope', requiredScope: 'orchestration:operate' },
      },
    ];
    expect(describeCause(cause)).toEqual({ message: 'missing scope', tag: 'EnvironmentAuthorizationError' });
  });

  it('reads a defect string', () => {
    expect(describeCause([{ _tag: 'Die', defect: 'boom' }])).toEqual({ message: 'boom', tag: 'Die' });
  });

  it('falls back to a generic message', () => {
    expect(describeCause(undefined).message).toBe('RPC failed');
  });
});

describe('pairing helpers', () => {
  it('normalises codes and pair links', () => {
    expect(normalizePairingCode('abcd-efgh 2345')).toBe('ABCDEFGH2345');
    expect(normalizePairingCode('http://127.0.0.1:3773/pair#token=WXYZ23456789')).toBe('WXYZ23456789');
  });

  it('builds the socket url with protocol version and ticket', () => {
    expect(socketUrl('http://127.0.0.1:3773', 'a b')).toBe('ws://127.0.0.1:3773/ws?orchestrationProtocol=2&wsTicket=a%20b');
  });

  it('builds a thread deep link', () => {
    expect(threadLink('env', 'import:claude:1')).toBe('t3code://threads/env/import%3Aclaude%3A1');
  });
});

describe('windowsKeyCodes', () => {
  it('maps mod+shift+d to Ctrl, Shift, D', () => {
    expect(windowsKeyCodes('mod+shift+d')).toEqual([0x11, 0x10, 0x44]);
  });

  it('supports function keys and punctuation', () => {
    expect(windowsKeyCodes('alt+f9')).toEqual([0x12, 0x78]);
    expect(windowsKeyCodes('mod+.')).toEqual([0x11, 0xbe]);
  });

  it('rejects unknown keys', () => {
    expect(() => windowsKeyCodes('mod+hyper')).toThrow(/unsupported/);
  });
});

describe('macKeystrokeScript', () => {
  it('sends mod+shift+d as Cmd+Shift+D once T3 Code is in front', () => {
    const script = macKeystrokeScript('mod+shift+d');
    expect(script).toContain('    set frontId to bundle identifier of (first application process whose frontmost is true)');
    expect(script).toContain('  if frontId is not "com.t3tools.t3code" then error "T3 Code did not come to the front" number 9001');
    expect(script).toContain('  keystroke "d" using {command down, shift down}');
  });

  it('uses key codes for named keys', () => {
    expect(macKeystrokeScript('ctrl+space')).toContain('  key code 49 using {control down}');
    expect(macKeystrokeScript('alt+f9')).toContain('  key code 101 using {option down}');
  });

  it('escapes quotes and rejects unknown keys', () => {
    expect(macKeystrokeScript("mod+'")).toContain(`  keystroke "'" using {command down}`);
    expect(() => macKeystrokeScript('mod+hyper')).toThrow(/unsupported/);
    expect(() => macKeystrokeScript('hyper+d')).toThrow(/unsupported/);
  });
});

describe('macErrorMessage', () => {
  it('maps osascript failures to key-sized messages', () => {
    expect(macErrorMessage('execution error: Not authorized to send Apple events to System Events. (-1743)')).toBe('Allow access');
    expect(macErrorMessage('System Events got an error: osascript is not allowed to send keystrokes. (1002)')).toBe('Allow access');
    expect(macErrorMessage('execution error: T3 Code did not come to the front (9001)')).toBe('App not in front');
    expect(macErrorMessage("execution error: Can't get application id \"com.t3tools.t3code\". (-1728)")).toBe('App not found');
    expect(macErrorMessage('something else')).toBe('Failed');
  });
});
