# dmgbuild settings for the Zentaker download: the window with its background, the app on the left and the
# link to Programme (Applications) on the right. Called by scripts/release.sh with -D app=<path to Zentaker.app>.
import os.path

app = defines.get("app", "build/release/Zentaker.app")  # noqa: F821 (dmgbuild provides defines)
# dmgbuild runs this file without __file__; release.sh works from the repository root.
here = defines.get("dir", os.path.join("mac", "dmg"))  # noqa: F821

volume_name = "Zentaker"
format = "UDZO"
filesystem = "HFS+"
files = [app]
symlinks = {"Applications": "/Applications"}
icon = os.path.join(here, "..", "AppIcon.icns")
background = os.path.join(here, "background.tiff")

window_rect = ((200, 120), (640, 400))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
icon_size = 128
text_size = 12
icon_locations = {"Zentaker.app": (160, 196), "Applications": (480, 196)}
