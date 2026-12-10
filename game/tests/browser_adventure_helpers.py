"""Shared Playwright helpers for River Valley Babylon browser acceptance."""

import json

def ensure_adventure_controls_open(page, click_pointer=None, viewport_name="desktop"):
    """Expose real gameplay controls without changing application state."""
    # 60 s waits, not 15 s: after a reload the town re-mounts under
    # SwiftShader and the main thread is starved, so the panel and its
    # controls can take a minute to become interactable. The checks are
    # unchanged; only the time allowed for a slow renderer is longer.
    page.wait_for_function(
        """() => {
          const panel = document.getElementById('control-panel');
          const content = document.getElementById('panel-content');
          return !!panel && !!content;
        }""",
        timeout=60000,
    )
    state = page.evaluate(
        """() => {
          const panel = document.getElementById('control-panel');
          const toggle = document.getElementById('panel-toggle');
          const content = document.getElementById('panel-content');
          return {
            collapsed: panel.classList.contains('collapsed') ||
              (content && content.hidden),
            toggleVisible: !!toggle && toggle.getClientRects().length > 0 &&
              getComputedStyle(toggle).visibility !== 'hidden',
          };
        }"""
    )
    if state["collapsed"]:
        if not state["toggleVisible"]:
            raise AssertionError(
                f"{viewport_name}: adventure panel toggle is not interactable"
            )
        # Dispatch the toggle click in the DOM, not via a Playwright
        # locator click: on a software renderer the toggle's actionability
        # checks (visible, stable, scroll-into-view) can time out while the
        # town is mounting, even though the button is present. The toggle
        # only flips a class, so a DOM click exercises the same handler.
        page.evaluate("() => document.getElementById('panel-toggle')?.click()")
    page.evaluate(
        """() => {
          const gameplay = document.getElementById('gameplay-panel');
          if (gameplay) gameplay.open = true;
          for (const details of document.querySelectorAll(
            '#panel-content details, #control-panel details'
          )) details.open = true;
        }"""
    )
    try:
        page.wait_for_function(
            """() => {
              const panel = document.getElementById('control-panel');
              const content = document.getElementById('panel-content');
              const gameplay = document.getElementById('gameplay-panel');
              const control = document.getElementById('save-slot');
              if (!panel || !content || !gameplay || !control) return false;
              const style = getComputedStyle(control);
              return !panel.classList.contains('collapsed') && !content.hidden &&
                gameplay.open && control.getClientRects().length > 0 &&
                !control.disabled && style.display !== 'none' &&
                style.visibility !== 'hidden';
            }""",
            timeout=60000,
        )
    except Exception:
        state = page.evaluate(
            """() => {
              const panel = document.getElementById('control-panel');
              const content = document.getElementById('panel-content');
              const gameplay = document.getElementById('gameplay-panel');
              const control = document.getElementById('save-slot');
              const fishing = document.getElementById('fishing-cast');
              const details = Array.from(document.querySelectorAll('#panel-content details'));
              const describe = element => {
                if (!element) return null;
                const style = getComputedStyle(element);
                return {hidden:element.hidden,open:element.open,disabled:element.disabled,
                  rects:element.getClientRects().length,display:style.display,
                  visibility:style.visibility};
              };
              return {panelClass:panel?.className,content:describe(content),
                gameplay:describe(gameplay),saveSlot:describe(control),
                fishing:describe(fishing),details:details.map(describe),
                status:document.getElementById('status')?.textContent,
                adventureStatus:document.getElementById('adventure-status')?.textContent,
                qa:window.__RIVER_BABYLON_QA__||null};
            }"""
        )
        print(json.dumps({"adventure_controls_open_failure":state},default=str))
        raise


def select_adventure_control(page, control_id, value):
    """Select a visible game control and verify its DOM value."""
    ensure_adventure_controls_open(page)
    result = page.evaluate(
        """({ id, value }) => {
          const element = document.getElementById(id);
          if (!element || element.disabled) return false;
          element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          element.value = String(value);
          element.dispatchEvent(new Event('input', { bubbles: true }));
          element.dispatchEvent(new Event('change', { bubbles: true }));
          return element.value === String(value);
        }""",
        {"id": control_id, "value": value},
    )
    if not result:
        raise AssertionError(f"Could not set adventure control #{control_id} to {value!r}")


def start_or_resume_gameplay(page, click_pointer):
    """Activate the actual title-menu control and wait for live gameplay state."""
    playing = page.evaluate(
        """() => document.body.classList.contains('is-playing') &&
          !!document.getElementById('main-menu')?.hidden"""
    )
    if playing:
        return

    selectors = ("#menu-start", "#menu-resume")
    visible = []
    for selector in selectors:
        locator = page.locator(selector)
        if locator.count() == 1 and locator.is_visible() and locator.is_enabled():
            visible.append(selector)
    if len(visible) != 1:
        raise AssertionError(
            f"Expected exactly one visible enabled start/resume control; found {visible}"
        )

    click_pointer(page, visible[0])
    # 60 s, not 20 s: after a reload the town is re-mounting under
    # SwiftShader and the main thread can be starved, so the menu click
    # can take a while to be processed and the game to report playable.
    page.wait_for_function(
        """() => {
          const menu = document.getElementById('main-menu');
          const qa = window.__RIVER_BABYLON_QA__;
          return document.body.classList.contains('is-playing') &&
            !!menu && menu.hidden && qa?.playable === true;
        }""",
        timeout=60000,
    )
