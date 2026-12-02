#!/usr/bin/env python3
"""Generate EggDive.rbxlx (a Roblox XML place file) from the Luau sources.

Open the result in Roblox Studio: File > Open from File > EggDive.rbxlx,
then press Play.  Everything is scripted — the ocean, boat, eggs, guardians
and UI are all built at runtime, so the place stays tiny and editable.
"""
import html
import os
from xml.sax.saxutils import escape as esc

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'src')

with open(os.path.join(SRC, 'Config.lua'), encoding='utf-8') as f:
    config = f.read()
with open(os.path.join(SRC, 'SharedUtil.lua'), encoding='utf-8') as f:
    shared_util = f.read()
with open(os.path.join(SRC, 'Economy.lua'), encoding='utf-8') as f:
    economy = f.read()
with open(os.path.join(SRC, 'ServerScriptService_Main.server.lua'), encoding='utf-8') as f:
    server_main = f.read()
with open(os.path.join(SRC, 'StarterPlayerScripts_Client.client.lua'), encoding='utf-8') as f:
    client_main = f.read()


def protected_string(source: str) -> str:
    """Roblox stores script source in <ProtectedString>; escape as XML text."""
    return esc(source)


def item(class_name, name, ref, extra_props="", children=""):
    return f"""  <Item class="{class_name}" referent="{ref}">
    <Properties>
      <string name="Name">{esc(name)}</string>{extra_props}
    </Properties>
{children}  </Item>
"""


def module_script(name, ref, source):
    source_prop = (
        f'      <ProtectedString name="Source">{protected_string(source)}</ProtectedString>\n'
    )
    return item("ModuleScript", name, ref, "\n", source_prop)


def script_item(name, ref, source, is_local=False, disabled=False):
    source_prop = f'      <ProtectedString name="Source">{protected_string(source)}</ProtectedString>\n'
    disabled_prop = '      <bool name="Disabled">true</bool>\n' if disabled else ''
    cls = "LocalScript" if is_local else "Script"
    return item(cls, name, ref, "\n", disabled_prop + source_prop)


# shared modules live in ReplicatedStorage.EggDiveShared
shared_children = "".join([
    module_script("Config", "RBX_CONFIG", config),
    module_script("SharedUtil", "RBX_SHARED", shared_util),
    module_script("Economy", "RBX_ECONOMY", economy),
])

refs = {}

xml_items = []

# ---------------------------------------------------------------- Workspace
xml_items.append(item("Workspace", "Workspace", "RBX_WORKSPACE",
                      '\n      <bool name="FilteringEnabled">true</bool>\n'))
xml_items.append(item("Lighting", "Lighting", "RBX_LIGHTING"))
xml_items.append(item("Players", "Players", "RBX_PLAYERS"))

# ReplicatedStorage with the shared modules folder
xml_items.append(item("ReplicatedStorage", "ReplicatedStorage", "RBX_REPL",
                      "\n",
                      item("Folder", "EggDiveShared", "RBX_SHARED_FOLDER", "\n", shared_children)))

# ServerScriptService with the main server script
xml_items.append(item("ServerScriptService", "ServerScriptService", "RBX_SSS",
                      "\n", script_item("EggDive_Main", "RBX_SERVER_MAIN", server_main)))

# StarterPlayer > StarterPlayerScripts > client LocalScript
client = script_item("EggDive_Client", "RBX_CLIENT", client_main, is_local=True)
xml_items.append(item("StarterPlayer", "StarterPlayer", "RBX_STARTERPLAYER",
                      "\n",
                      item("StarterPlayerScripts", "StarterPlayerScripts", "RBX_SPS", "\n", client)))

xml = f"""<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <External>nil</External>
{''.join(xml_items)}</roblox>
"""

out = os.path.join(HERE, '..', 'EggDive.rbxlx')
out = os.path.normpath(out)
with open(out, 'w', encoding='utf-8') as f:
    f.write(xml)

size_kb = os.path.getsize(out) / 1024
print(f"✔ wrote {out} ({size_kb:.0f} KB)")
