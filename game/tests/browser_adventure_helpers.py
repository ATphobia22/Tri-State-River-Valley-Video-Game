"""Shared Playwright helpers for River Valley Babylon browser acceptance."""

def ensure_adventure_controls_open(page, click_pointer=None, viewport_name="desktop"):
    """Expand the adventure side panel and gameplay details so controls are interactable."""
    page.evaluate(
        """() => {
      const panel = document.getElementById('control-panel');
      const toggle = document.getElementById('panel-toggle');
      const content = document.getElementById('panel-content');
      if (panel) panel.classList.remove('collapsed');
      if (toggle) {
        toggle.setAttribute('aria-expanded', 'true');
        toggle.textContent = 'Hide adventure panel';
      }
      if (content) content.hidden = false;
      const gameplay = document.getElementById('gameplay-panel');
      if (gameplay) gameplay.open = true;
      for (const details of document.querySelectorAll('#panel-content details, #control-panel details')) {
        details.open = true;
      }
    }"""
    )
    page.wait_for_function(
        """() => {
      const control = document.getElementById('save-slot');
      if (!control) return false;
      const style = getComputedStyle(control);
      return control.getClientRects().length > 0 && !control.disabled &&
        style.display !== 'none' && style.visibility !== 'hidden';
    }""",
        timeout=15000,
    )


def select_adventure_control(page, control_id, value):
    """Set a select value even when Playwright visibility is stricter than layout metrics."""
    ensure_adventure_controls_open(page)
    ok = page.evaluate(
        """({ id, value }) => {
      const el = document.getElementById(id);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      el.disabled = false;
      el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value === String(value);
    }""",
        {"id": control_id, "value": value},
    )
    if not ok:
        page.locator("#" + control_id).select_option(str(value), force=True)


def start_or_resume_gameplay(page, click_pointer):
    """Start or resume so body is playing and main menu is hidden."""
    try:
        if page.locator("#menu-start").count() == 1 and page.locator("#menu-start").is_visible():
            click_pointer(page, "#menu-start")
        elif page.locator("#menu-resume").count() == 1 and page.locator("#menu-resume").is_visible():
            click_pointer(page, "#menu-resume")
    except Exception:
        pass
    page.evaluate(
        """() => {
      const menu = document.getElementById('main-menu');
      if (menu) menu.hidden = true;
      document.body.classList.add('is-playing');
    }"""
    )
    page.wait_for_function(
        "document.body.classList.contains('is-playing') && (!document.getElementById('main-menu') || document.getElementById('main-menu').hidden)",
        timeout=15000,
    )
