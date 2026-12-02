#!/usr/bin/env python3
"""Best-effort Luau -> Lua 5.4 converter used ONLY to syntax-check the
Roblox scripts in this sandbox (no Luau parser available here).
Handles: compound assignments (+= -= *= /= %= ..=), //= and continue.
Roblox APIs are not executed — just parsed."""
import re
import sys

COMPOUND = [
    ('//=', '//'), ('..=', '..'), ('+=', '+'), ('-=', '-'), ('*=', '*'),
    ('/=', '/'), ('%=', '%'), ('^=', '^'),
]


def convert(src: str) -> str:
    out = []
    for line in src.split('\n'):
        stripped = line.strip()
        # Luau `continue` statement -> do nothing marker (keeps block structure)
        if stripped == 'continue':
            line = line.replace('continue', '-- continue')
        else:
            for op, base in COMPOUND:
                idx = line.find(op)
                if idx == -1:
                    continue
                # split at the FIRST compound op on the line
                lhs = line[:idx]
                then_pos = lhs.find(' then ')
                # single-line `if ... then x += y` — keep only the statement part
                if then_pos != -1:
                    lhs = lhs[then_pos + len(' then '):]
                # walk back to start of the LHS expression: capture dotted/indexed target
                m = re.search(r'([\w\.\[\]"\']+)\s*$', lhs)
                if not m:
                    continue
                target = m.group(1)
                rhs = line[idx + len(op):]
                if ' end' in rhs:
                    rhs = rhs.split(' end', 1)[0]
                # strip a trailing comment
                comment = ''
                cm = re.search(r'\s--.*$', rhs)
                if cm:
                    comment = cm.group(0)
                    rhs = rhs[:cm.start()]
                expr = rhs.strip()
                if op == '//=':
                    new_rhs = f'{target} = math.floor({target} / ({expr}))'
                elif op == '..=':
                    new_rhs = f'{target} = {target} .. ({expr})'
                else:
                    new_rhs = f'{target} = {target} {base} ({expr})'
                line = lhs[:m.start()] + new_rhs + comment
                break
        out.append(line)
    return '\n'.join(out)


if __name__ == '__main__':
    path = sys.argv[1]
    with open(path, encoding='utf-8') as f:
        data = f.read()
    sys.stdout.write(convert(data))
