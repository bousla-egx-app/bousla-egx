import asyncio, os
from playwright.async_api import async_playwright

OUT = "/downloads/shots4"
BASE = "https://bousla-egx.onrender.com/"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        page = await b.new_page(viewport={"width": 1440, "height": 900})
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto(BASE, wait_until="networkidle", timeout=90000)
        await page.wait_for_timeout(3000)
        await page.screenshot(path=f"{OUT}/live-desktop.png", full_page=True)
        await page.locator("nav").get_by_role("button", name="ماسح الأسهم").click()
        await page.wait_for_timeout(700)
        await page.locator("tbody tr").first.click()
        await page.wait_for_timeout(2500)
        await page.screenshot(path=f"{OUT}/live-stock.png", full_page=False)

        m = await b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        m.on("pageerror", lambda e: errs.append("m:" + str(e)))
        await m.goto(BASE, wait_until="networkidle", timeout=90000)
        await m.wait_for_timeout(2500)
        await m.screenshot(path=f"{OUT}/live-mobile.png", full_page=False)
        await m.locator("nav").get_by_role("button", name="ماسح الأسهم").click()
        await m.wait_for_timeout(600)
        await m.locator("tbody tr").first.click()
        await m.wait_for_timeout(2500)
        await m.screenshot(path=f"{OUT}/live-mobile-stock.png", full_page=False)
        print("ERRORS", errs[:5])
        print("overflow", await m.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"))
        await b.close()

asyncio.run(main())
