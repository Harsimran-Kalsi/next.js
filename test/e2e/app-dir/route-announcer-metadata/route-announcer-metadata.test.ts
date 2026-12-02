import { nextTestSetup } from 'e2e-utils'
import type { Page } from 'playwright'
import { retry } from 'next-test-utils'
import { createRouterAct } from 'router-act'

async function recordAnnouncements(page: Page) {
  await page.evaluate(() => {
    const node = document.querySelector('next-route-announcer')!.shadowRoot!
    const announcements: string[] = []
    const observer = new MutationObserver(() => {
      if (node.textContent) announcements.push(node.textContent)
    })
    observer.observe(node, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    Object.assign(window, { announcements })
  })
}

const announcerContent = `document.querySelector('next-route-announcer').shadowRoot.textContent`

describe.each([false, true])(
  'route-announcer-metadata (parallel: %s)',
  (parallelRouteMetadata) => {
    const { next } = nextTestSetup({
      files: __dirname,
      nextConfig: { experimental: { parallelRouteMetadata } },
    })

    it('announces the streamed title without announcing the shared layout heading', async () => {
      let page!: Page
      const browser = await next.browser('/', {
        beforePageLoad(p) {
          page = p
        },
      })
      const act = createRouterAct(page)

      expect(await browser.eval(announcerContent)).toBe('')

      await browser.eval(`(() => {
      const node = document.querySelector('next-route-announcer').shadowRoot;
      window.announcements = [];
      window.announcementObserver = new MutationObserver(() => {
        if (node.textContent) window.announcements.push(node.textContent);
      });
      window.announcementObserver.observe(node, { childList: true, subtree: true, characterData: true });
    })()`)

      await act(async () => {
        await browser
          .elementByCss('input[data-link-accordion="/streamed"]')
          .click()
        await browser.elementByCss('a[href="/streamed"]').click()
      })

      await retry(async () => {
        expect(await browser.eval('document.title')).toBe('Streamed page')
        expect(await browser.eval(announcerContent)).toBe('Streamed page')
      })
      expect(await browser.eval('window.announcements')).toEqual([
        'Streamed page',
      ])
      await browser.eval('window.announcementObserver.disconnect()')
    })

    it('does not announce the initial streamed title', async () => {
      const browser = await next.browser('/streamed')
      await retry(async () => {
        expect(await browser.eval('document.title')).toBe('Streamed page')
      })
      expect(await browser.eval(announcerContent)).toBe('')
    })

    it.each([
      ['/static', 'Static page'],
      ['/titleless', 'Site Name'],
    ])(
      'announces %s after its metadata resolves',
      async (href, announcement) => {
        let page!: Page
        const browser = await next.browser('/', {
          beforePageLoad(p) {
            page = p
          },
        })
        const act = createRouterAct(page)
        await act(async () => {
          await browser
            .elementByCss(`input[data-link-accordion="${href}"]`)
            .click()
          await browser.elementByCss(`a[href="${href}"]`).click()
        })
        await retry(async () => {
          expect(await browser.eval(announcerContent)).toBe(announcement)
        })
      }
    )

    it('announces the latest destination when a pending navigation is superseded', async () => {
      let page!: Page
      const browser = await next.browser('/', {
        beforePageLoad(p) {
          page = p
        },
      })
      const act = createRouterAct(page)
      await recordAnnouncements(page)
      await act(async () => {
        await browser
          .elementByCss('input[data-link-accordion="/streamed"]')
          .click()
        await browser.elementByCss('a[href="/streamed"]').click()
        await browser
          .elementByCss('input[data-link-accordion="/static"]')
          .click()
        await browser.elementByCss('a[href="/static"]').click()
      })
      await retry(async () => {
        expect(await browser.eval('document.title')).toBe('Static page')
        expect(await browser.eval(announcerContent)).toBe('Static page')
      })
      expect(await page.evaluate('window.announcements')).toEqual([
        'Static page',
      ])
    })
    it('announces navigation away from an initial page whose metadata is still pending', async () => {
      let page!: Page
      await next.browser('/initial-pending', {
        waitUntil: 'commit',
        waitHydration: false,
        beforePageLoad(p) {
          page = p
        },
      })
      expect(await page.evaluate(() => document.title)).toBe('')
      const act = createRouterAct(page)
      await act(async () => {
        await page.locator('input[data-link-accordion="/static"]').click()
        await page.locator('a[href="/static"]').click()
      })
      await retry(async () => {
        expect(await page.evaluate(announcerContent)).toBe('Static page')
      })
    })
    it('announces refreshed metadata on the same route', async () => {
      let page!: Page
      await next.browser('/', {
        beforePageLoad(p) {
          page = p
        },
      })
      const act = createRouterAct(page)
      await act(async () => {
        await page.locator('input[data-link-accordion="/refresh"]').click()
        await page.locator('a[href="/refresh"]').click()
      })
      const original = await page.title()
      await retry(async () => {
        expect(await page.evaluate(announcerContent)).toBe(original)
      })
      await recordAnnouncements(page)
      await act(async () => {
        await page.locator('#refresh').click()
      })
      const refreshed = await page.title()
      expect(refreshed).not.toBe(original)
      await retry(async () => {
        expect(await page.evaluate(announcerContent)).toBe(refreshed)
      })
      expect(await page.evaluate('window.announcements')).toEqual([refreshed])
    })

    it('announces restored pages when navigating back and forward', async () => {
      let page!: Page
      await next.browser('/', {
        beforePageLoad(p) {
          page = p
        },
      })
      const act = createRouterAct(page)
      await act(async () => {
        await page.locator('input[data-link-accordion="/static"]').click()
        await page.locator('a[href="/static"]').click()
      })
      await retry(async () => {
        expect(await page.evaluate(announcerContent)).toBe('Static page')
      })
      // Close the accordion before restoring this layout through browser history.
      await page.locator('input[data-link-accordion="/static"]').uncheck()
      await recordAnnouncements(page)
      await page.goBack()
      await retry(async () => {
        expect(await page.evaluate(announcerContent)).toBe('Initial page')
      })
      await page.goForward()
      await retry(async () => {
        expect(await page.evaluate(announcerContent)).toBe('Static page')
      })
      expect(await page.evaluate('window.announcements')).toEqual([
        'Initial page',
        'Static page',
      ])
    })
  }
)
