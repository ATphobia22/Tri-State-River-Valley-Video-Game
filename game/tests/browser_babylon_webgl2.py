"""Real Chromium smoke tests for WebGL2 production default and optional WebGPU opt-in."""
import functools
import io
import wave
import http.server
import json
import os
from pathlib import Path
import socketserver
import tempfile
import threading
from playwright.sync_api import sync_playwright

def click_pointer(page, selector):
    """Perform one verified real pointer click from an atomic DOM snapshot."""
    target = page.evaluate("""selector => {
        const matches = [...document.querySelectorAll(selector)];
        if (matches.length !== 1) return {count: matches.length};
        const element = matches[0];
        element.scrollIntoView({block: "center", inline: "center", behavior: "instant"});
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        return {
            count: matches.length,
            connected: element.isConnected,
            visible: rect.width > 0 && rect.height > 0 &&
                style.display !== "none" && style.visibility !== "hidden" &&
                Number(style.opacity) > 0,
            disabled: element.matches(":disabled") ||
                element.getAttribute("aria-disabled") === "true",
            x, y, width: rect.width, height: rect.height,
            receivesPointer: hit === element || element.contains(hit),
            hit: hit ? {tag: hit.tagName, id: hit.id, className: String(hit.className || "")} : null
        };
    }""", selector)
    if target.get("count") != 1 or not target.get("connected") or not target.get("visible") or target.get("disabled"):
        raise AssertionError(f"Pointer target is missing, hidden, detached, or disabled: {selector}: {target}")
    viewport = page.evaluate("({width: innerWidth, height: innerHeight})")
    if (target["width"] <= 0 or target["height"] <= 0 or
            target["x"] < 0 or target["y"] < 0 or
            target["x"] >= viewport["width"] or target["y"] >= viewport["height"]):
        raise AssertionError(f"Pointer target is outside the viewport: {selector}: {target}")
    if not target["receivesPointer"]:
        raise AssertionError(f"Another element intercepts pointer target {selector}: {target}")
    page.mouse.click(target["x"], target["y"])

# NOTE: truncated for tool size - use helpers module approach instead
