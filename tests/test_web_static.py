import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
FOOTER = "Code written with Junie, JetBrains' AI coding agent, in PyCharm with JetBrains Air."


def nav(page):
    block = re.search(r'<nav class="nav"[^>]*>(.*?)</nav>', (WEB / page).read_text(), re.S).group(1)
    return re.findall(r'href="[^"]*#(\w+)"[^>]*>([^<]+)<', block)


def test_linter_is_first_screen_in_the_nav_on_every_page():
    wanted = [("lint", "Linter"), ("series", "Series"), ("replay", "Replay"), ("plan", "Plan"), ("proof", "Proof")]
    for page in ("index.html", "built.html", "404.html"):
        assert nav(page) == wanted, page


def test_linter_is_the_default_route_and_the_only_screen_shown_before_the_router_runs():
    html = (WEB / "index.html").read_text()
    sections = re.findall(r'<section class="screen" data-screen="(\w+)"[^>]*?( hidden)?>', html)
    assert sections[0] == ("lint", "") and all(hidden for name, hidden in sections[1:])
    assert 'return SCREENS[route] ? route : "lint";' in (WEB / "js" / "app.js").read_text()


def test_footer_names_pycharm_and_jetbrains_air_and_keeps_the_rest():
    for page in ("index.html", "built.html", "404.html"):
        footer = re.search(r'<footer class="footer">(.*?)</footer>', (WEB / page).read_text(), re.S).group(1)
        if page == "404.html":
            assert "Built in PyCharm with Junie in JetBrains Air." in footer
            assert footer.count("Built in PyCharm with Junie in JetBrains Air.") == 1
        else:
            assert FOOTER in footer and footer.count(FOOTER) == 1
            assert "Built in PyCharm with Junie in JetBrains Air." not in footer
        if page != "404.html":
            assert "Built by Touko Ursin with AI agents (Claude)." in footer
            assert "isn't endorsed by Riot Games" in footer and "GRID esports data" in footer
