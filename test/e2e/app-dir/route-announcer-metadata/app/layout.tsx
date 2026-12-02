import { Suspense, type ReactNode } from 'react'
import { LinkAccordion } from './link-accordion'

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html>
      <body>
        <header>
          <h1>Site Name</h1>
        </header>
        <nav>
          <LinkAccordion href="/refresh" prefetch={false}>
            Refresh page
          </LinkAccordion>
          <LinkAccordion href="/streamed" prefetch={false}>
            Streamed page
          </LinkAccordion>
          <LinkAccordion href="/static" prefetch={false}>
            Static page
          </LinkAccordion>
          <LinkAccordion href="/titleless" prefetch={false}>
            Titleless page
          </LinkAccordion>
        </nav>
        <Suspense fallback={<p>Loading page</p>}>{children}</Suspense>
      </body>
    </html>
  )
}
