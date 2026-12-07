import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
FOOTER = "Code written with Junie, JetBrains' AI coding agent (the Junie CLI, then in JetBrains Air, alongside PyCharm), and Claude Code."


def nav(page):
    block = re.search(r'<nav class="nav"[^>]*>(.*?)</nav>', (WEB / page).read_text(), re.S).group(1)
    return re.findall(r'href="[^"]*#(\w+)"[^>]*>([^<]+)<', block)


def test_linter_is_first_screen_in_the_nav_on_every_page():
    wanted = [("lint", "Linter"), ("proof", "Proof")]
    for page in ("index.html", "built.html", "404.html"):
        assert nav(page) == wanted, page


def test_every_page_presents_one_product_with_the_linter_tagline():
    tagline = ("Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "
               "and how many champions each player has left.")
    for page in ("index.html", "built.html", "404.html"):
        html = (WEB / page).read_text()
        assert re.search(r'class="brand"><a [^>]*>Fearless Forecast: Draft Linter</a>', html), page
        assert f'<span class="strap-long">{tagline}</span>' in html, page
    assert '<a class="skip" href="#main">Skip to the board</a>' in (WEB / "index.html").read_text()


def test_linter_is_the_default_route_and_the_only_screen_shown_before_the_router_runs():
    html = (WEB / "index.html").read_text()
    sections = re.findall(r'<section class="screen" data-screen="(\w+)"[^>]*?( hidden)?>', html)
    assert sections[0] == ("lint", "") and all(hidden for name, hidden in sections[1:])
    assert 'return SCREENS[route] ? route : "lint";' in (WEB / "js" / "app.js").read_text()


def test_footer_names_pycharm_and_jetbrains_air_and_keeps_the_rest():
    for page in ("index.html", "built.html", "404.html"):
        footer = re.search(r'<footer class="footer">(.*?)</footer>', (WEB / page).read_text(), re.S).group(1)
        if page == "404.html":
            assert "Built with Junie (the Junie CLI, then in JetBrains Air, alongside PyCharm) and Claude Code." in footer
            assert footer.count("Built with Junie (the Junie CLI, then in JetBrains Air, alongside PyCharm) and Claude Code.") == 1
        else:
            assert FOOTER in footer and footer.count(FOOTER) == 1
            assert "Built with Junie (the Junie CLI, then in JetBrains Air, alongside PyCharm) and Claude Code." not in footer
        if page != "404.html":
            assert "Built by Touko Ursin with AI agents (Claude)." in footer
            assert "isn't endorsed by Riot Games" in footer and "GRID esports data" in footer
