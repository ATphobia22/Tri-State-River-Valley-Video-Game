# Dev container

Matches primary CI runtimes: **Node 22** and **Python 3.12**.

After the container finishes `postCreateCommand`:

```bash
npm --prefix game run build
npm --prefix game test
python game/tools/build_pages.py --output _site
```

Optional: install Playwright Chromium for browser smokes (`python -m playwright install --with-deps chromium`). GPU/WebGL behavior in the cloud container is not proof of device performance.
